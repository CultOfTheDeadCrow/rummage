import { expect, test } from '@playwright/test';

// The spike page runs against the fixture sets (4535-1: 167 parts, 4186868-1: 58 parts). It is a
// desktop run, so the numbers are not device data; the tests only check shape, not speed.
const QUICK = '/spike?sets=4535-1,4186868-1&taps=20&warm=3';
const NUMBER = /^\d+\.\d ms$/;

test('the benchmark runs every variant on the fixture sets and shows numeric timings', async ({
  page,
}) => {
  await page.goto(QUICK);
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });

  for (const variant of ['dexie', 'sqlite-default', 'sqlite-memory']) {
    await expect(page.getByTestId(`result-${variant}-4535-1-tapMedian`)).toHaveText(NUMBER);
    await expect(page.getByTestId(`result-${variant}-4186868-1-loadCold`)).toHaveText(NUMBER);
  }
});

test('every variant passes the same subset contract cases in a real browser', async ({ page }) => {
  await page.goto(QUICK);
  await page.getByRole('button', { name: 'Run contract checks' }).click();
  for (const variant of ['dexie', 'sqlite-default', 'sqlite-memory']) {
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
