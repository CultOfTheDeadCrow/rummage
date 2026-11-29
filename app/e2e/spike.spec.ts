import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import type { SetFile } from '../src/data/types';
import { buildSyntheticSet } from '../src/spike/syntheticSet';

// The spike page runs against the fixture sets (4535-1: 167 parts, 4186868-1: 58 parts). It is a
// desktop run, so the numbers are not device data; the tests only check shape, not speed.
const QUICK = '/spike?sets=4535-1,4186868-1&taps=20&warm=3';
const NUMBER = /^\d+\.\d ms$/;
const VARIANTS = ['dexie', 'sqlite-default', 'sqlite-memory'];
const SURVIVAL = ['dexie', 'sqlite-default'];

// The page measures loads since launch when it opens and disables every button meanwhile.
async function ready(page: Page) {
  await expect(page.getByRole('button', { name: 'Record taps' })).toBeEnabled({
    timeout: 60_000,
  });
}

async function recordTaps(page: Page) {
  await ready(page);
  await page.getByRole('button', { name: 'Record taps' }).click();
  for (const variant of SURVIVAL) {
    await expect(page.getByTestId(`survival-${variant}-found`)).toHaveText('20', {
      timeout: 60_000,
    });
  }
}

test('the benchmark runs every variant on the fixture sets and shows numeric timings', async ({
  page,
}) => {
  await page.goto(QUICK);
  await ready(page);
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });

  for (const variant of VARIANTS) {
    await expect(page.getByTestId(`result-${variant}-4535-1-tapMedian`)).toHaveText(NUMBER);
    await expect(page.getByTestId(`result-${variant}-4186868-1-loadCold`)).toHaveText(NUMBER);
    await expect(page.getByTestId(`result-${variant}-4535-1-burst`)).toHaveText(NUMBER);
    // After the 20-tap burst partsFound equals the sum of found over loadParts.
    await expect(page.getByTestId(`result-${variant}-4535-1-consistent`)).toHaveText('yes');
    await expect(page.getByTestId(`scorecard-${variant}-tap`)).toContainText(/PASS|FAIL/);
    await expect(page.getByTestId(`scorecard-${variant}-load`)).toContainText(/PASS|FAIL/);
  }
  await expect(page.getByTestId('result-sqlite-memory-4535-1-error')).toHaveCount(0);
});

test('running the benchmark twice gives two independent results and disables every button meanwhile', async ({
  page,
}) => {
  await page.goto('/spike?sets=4535-1&taps=1000&warm=100');
  await ready(page);
  await page.getByRole('button', { name: 'Run benchmark' }).click();

  for (const name of [
    'Run benchmark',
    'Run contract checks',
    'Record taps',
    'Offline check',
    'Copy as Markdown',
    'Clear all data',
    'Request persistent storage',
  ]) {
    await expect(page.getByRole('button', { name })).toBeDisabled();
  }
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.getByRole('button', { name: 'Run benchmark' })).toBeEnabled();

  // A second run starts from a recreated database: the same rows and a consistent burst, no
  // "already present" shortcut that would skip the write.
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });
  for (const variant of VARIANTS) {
    await expect(page.getByTestId(`result-${variant}-4535-1-write`)).toHaveText(NUMBER);
    await expect(page.getByTestId(`result-${variant}-4535-1-consistent`)).toHaveText('yes');
  }
});

test('every variant passes the same subset contract cases in a real browser', async ({ page }) => {
  await page.goto(QUICK);
  await ready(page);
  await page.getByRole('button', { name: 'Run contract checks' }).click();
  for (const variant of VARIANTS) {
    await expect(page.getByTestId(`contract-${variant}`)).toHaveText(/^\S+: \d+\/\d+ passed$/, {
      timeout: 120_000,
    });
    const text = (await page.getByTestId(`contract-${variant}`).textContent()) ?? '';
    const match = /: (\d+)\/(\d+) passed$/.exec(text);
    expect(match, `${variant} line: ${text}`).not.toBeNull();
    expect(match![1], `${variant} failed some cases: ${text}`).toBe(match![2]);
    expect(Number(match![2])).toBeGreaterThanOrEqual(7);
  }
  await expect(page.getByText(/^FAIL /)).toHaveCount(0);
});

test('Settings opens the Storage spike page', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Storage spike' }).click();
  await expect(page).toHaveURL(/\/spike$/);
  await expect(page.getByRole('button', { name: 'Run benchmark' })).toBeVisible();
  await expect(page.getByText('Data: Rebrickable', { exact: true })).toBeVisible();
  await expect(page.getByText(/never moves to the real app/).first()).toBeVisible();
});

test('recorded taps change the fingerprint and survive a reload', async ({ page }) => {
  await page.goto(QUICK);
  await ready(page);
  for (const variant of SURVIVAL) {
    await expect(page.getByTestId(`survival-${variant}-found`)).toHaveText('0');
  }
  const emptyChecksum = await page.getByTestId('survival-dexie-checksum').textContent();

  await recordTaps(page);
  const checksums: Record<string, string> = {};
  for (const variant of SURVIVAL) {
    checksums[variant] =
      (await page.getByTestId(`survival-${variant}-checksum`).textContent()) ?? '';
    expect(checksums[variant]).toMatch(/^[0-9a-f]{8}$/);
    expect(checksums[variant]).not.toBe(emptyChecksum);
  }
  // The same data in both engines gives the same checksum (the fingerprint is engine independent).
  expect(checksums['sqlite-default']).toBe(checksums['dexie']);

  await page.reload();
  await ready(page);
  for (const variant of SURVIVAL) {
    await expect(page.getByTestId(`survival-${variant}-found`)).toHaveText('20');
    await expect(page.getByTestId(`survival-${variant}-checksum`)).toHaveText(checksums[variant]);
    await expect(page.getByTestId(`launch-${variant}-4535-1`)).toHaveText(NUMBER);
  }
});

test('the offline check writes and restores 20 taps with the network off', async ({
  page,
  context,
}) => {
  await page.goto(QUICK);
  await recordTaps(page);
  const before = await page.getByTestId('survival-dexie-checksum').textContent();

  await context.setOffline(true);
  try {
    await page.getByRole('button', { name: 'Offline check' }).click();
    for (const variant of SURVIVAL) {
      await expect(page.getByTestId(`offline-${variant}`)).toContainText('PASS', {
        timeout: 60_000,
      });
    }
  } finally {
    await context.setOffline(false);
  }
  // The taps were restored, so the fingerprint is the one from before.
  await expect(page.getByTestId('survival-dexie-checksum')).toHaveText(before ?? '');
});

test('Copy as Markdown lists dexie before sqlite-default before sqlite-memory', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(QUICK);
  await ready(page);
  await page.getByLabel('Device (model and OS)').fill('Desktop Chromium test');
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });
  await page.getByRole('button', { name: 'Copy as Markdown' }).click();

  let markdown: string;
  if (await page.getByTestId('report-markdown').count()) {
    markdown = (await page.getByTestId('report-markdown').textContent()) ?? '';
  } else {
    await expect(page.getByText('Copied', { exact: true })).toBeVisible();
    markdown = await page.evaluate(() => navigator.clipboard.readText());
  }
  const table = markdown.slice(markdown.indexOf('### 4535-1'));
  const a = table.indexOf('| dexie |');
  const b = table.indexOf('| sqlite-default |');
  const c = table.indexOf('| sqlite-memory |');
  expect(a).toBeGreaterThan(-1);
  expect(a).toBeLessThan(b);
  expect(b).toBeLessThan(c);
  expect(markdown).toContain('Desktop Chromium test');
  expect(markdown).toMatch(/\| (PASS|FAIL) \| (PASS|FAIL) \|/);
  await expect(page.getByText('Data: Rebrickable', { exact: true })).toBeVisible();
});

test('Clear all data needs a second tap and then empties every spike database', async ({
  page,
}) => {
  await page.goto(QUICK);
  await recordTaps(page);

  await page.getByRole('button', { name: 'Clear all data' }).click();
  // One tap only arms the button; nothing is deleted yet.
  await expect(
    page.getByRole('button', { name: 'Tap again to delete all spike data' }),
  ).toBeVisible();
  for (const variant of SURVIVAL) {
    await expect(page.getByTestId(`survival-${variant}-found`)).toHaveText('20');
  }

  await page.getByRole('button', { name: 'Tap again to delete all spike data' }).click();
  for (const variant of SURVIVAL) {
    await expect(page.getByTestId(`survival-${variant}-found`)).toHaveText('0', {
      timeout: 60_000,
    });
  }
  await expect(page.getByText('All spike data deleted', { exact: true })).toBeVisible();
});

test('the Persist button shows what the browser answered', async ({ page }) => {
  await page.goto(QUICK);
  await ready(page);
  await page.getByRole('button', { name: 'Request persistent storage' }).click();
  await expect(page.getByTestId('persist-result')).toHaveText(
    /^persist\(\) returned (true|false)$/,
  );
  await expect(page.getByTestId('ctx-user-agent')).not.toBeEmpty();
});

test('the 1,500-row synthetic set loads cold in the dexie engine without an error', async ({
  page,
}) => {
  // Same generator the spike data uses, fed from the fixture pool, so the test needs no pipeline run.
  const dir = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected/sets');
  const pool = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .flatMap((f) => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as SetFile).parts);
  const synthetic = buildSyntheticSet(pool, {
    count: 1500,
    seed: 20261128,
    setNum: 'SYNTH1500-1',
    name: 'Synthetic worst case, 1,500 rows',
    year: 2026,
    dataVersion: '2026-11-28',
  });
  expect(synthetic.parts).toHaveLength(1500);
  await page.route('**/data/v1/sets/SYNTH1500-1.json', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(synthetic) }),
  );

  await page.goto('/spike?sets=SYNTH1500-1&taps=20&warm=2');
  await ready(page);
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });
  await expect(page.getByTestId('result-dexie-SYNTH1500-1-loadCold')).toHaveText(NUMBER);
  await expect(page.getByTestId('result-dexie-SYNTH1500-1-error')).toHaveCount(0);
  await expect(page.getByTestId('result-dexie-SYNTH1500-1-consistent')).toHaveText('yes');
});
