import { expect, test } from '@playwright/test';

// The spike page runs against the fixture sets (4535-1: 167 parts, 4186868-1: 58 parts). It is a
// desktop run, so the numbers are not device data; the tests only check shape, not speed.
const QUICK = '/spike?sets=4535-1,4186868-1&taps=20&warm=3';
const NUMBER = /^\d+\.\d ms$/;

test('the benchmark runs on the fixture sets and shows numeric timings', async ({ page }) => {
  await page.goto(QUICK);
  await page.getByRole('button', { name: 'Run benchmark' }).click();
  await expect(page.getByText('Benchmark finished', { exact: true })).toBeVisible({
    timeout: 120_000,
  });

  await expect(page.getByTestId('result-dexie-4535-1-tapMedian')).toHaveText(NUMBER);
  await expect(page.getByTestId('result-dexie-4186868-1-loadCold')).toHaveText(NUMBER);
});
