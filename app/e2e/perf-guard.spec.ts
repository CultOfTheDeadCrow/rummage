import { expect, test, type Page } from '@playwright/test';

import { routeSynthetic1500 } from './synthetic';

// A regression guard on desktop Chromium, not the device criterion: the device budgets are 16 ms per
// tap (p95) and 300 ms to load 1,500 parts (APP-04), measured on the iPhone. These limits are twice
// that, so a slow CI runner does not flake while a real slowdown of the storage code still fails.
const TAP_P95_LIMIT_MS = 32;
const LOAD_LIMIT_MS = 600;
const VARIANT = 'dexie';
const BIG = 'SYNTH1500-1';

async function metric(page: Page, setNum: string, name: string): Promise<number> {
  const text = (await page.getByTestId(`result-${VARIANT}-${setNum}-${name}`).textContent()) ?? '';
  const match = /^(\d+(?:\.\d+)?) ms$/.exec(text);
  expect(match, `${setNum} ${name} was "${text}", not a number of milliseconds`).not.toBeNull();
  return Number(match![1]);
}

test('tap p95 stays under 32 ms and the 1,500-row load under 600 ms', async ({ page }) => {
  await routeSynthetic1500(page);
  await page.goto(`/spike?sets=4535-1,${BIG}&taps=50&warm=5`);
  await expect(page.getByRole('button', { name: 'Record taps' })).toBeEnabled({
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });

  for (const setNum of ['4535-1', BIG]) {
    await expect(page.getByTestId(`result-${VARIANT}-${setNum}-error`)).toHaveCount(0);
    expect(await metric(page, setNum, 'tapP95'), `${setNum} tap p95`).toBeLessThan(
      TAP_P95_LIMIT_MS,
    );
  }
  expect(await metric(page, BIG, 'loadCold'), `${BIG} cold load`).toBeLessThan(LOAD_LIMIT_MS);
  expect(await metric(page, BIG, 'loadWarmMedian'), `${BIG} warm median load`).toBeLessThan(
    LOAD_LIMIT_MS,
  );
});
