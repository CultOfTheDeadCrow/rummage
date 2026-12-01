import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { PWA_DIST_DIR } from './pwaDist';

// OFFL-02, D-10 and D-11: a new sw.js waits, the app says so, and only the user's tap on Reload
// installs it. Runs in the `pwa` project against the copy of dist/ in PWA_DIST_DIR, so a test can
// append to its sw.js to publish a new version.

const BANNER = 'A new version is ready. Reload.';

/** Loads the app and waits until the service worker is active and controlling this page. */
async function controlled(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** A new version: sw.js changes by a comment, so the browser sees a byte-different worker. */
function publishNewVersion(): void {
  fs.appendFileSync(path.join(PWA_DIST_DIR, 'sw.js'), `\n// update test ${Date.now()}\n`);
}

/** Asks the browser to look for a new worker now (it also does so on every resume). */
async function checkForUpdate(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration())!.update();
  });
}

/** Counts document loads: `load` fires once per load, `framenavigated` also counts router pushState. */
function countLoads(page: Page): { count: () => number } {
  let loads = 0;
  page.on('load', () => {
    loads += 1;
  });
  return { count: () => loads };
}

async function waitingWorker(page: Page): Promise<boolean> {
  return page.evaluate(async () =>
    Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
  );
}

test('a new version shows the banner on the Sets tab and one tap reloads into it', async ({
  page,
}) => {
  await controlled(page);
  const loads = countLoads(page);

  publishNewVersion();
  await checkForUpdate(page);
  const banner = page.getByRole('button', { name: BANNER, exact: true });
  await expect(banner).toBeVisible();

  // The strip sits directly above the tab bar.
  const bannerBox = (await banner.boundingBox())!;
  const tabBox = (await page.getByRole('tab', { name: /Sets/ }).boundingBox())!;
  expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(tabBox.y);

  await banner.click();
  await expect.poll(() => loads.count()).toBe(1);
  await expect(page.getByText('Rummage', { exact: true })).toBeVisible();
  await expect.poll(() => waitingWorker(page)).toBe(false);
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);
});

test('the app never reloads by itself', async ({ page }) => {
  await controlled(page);
  const loads = countLoads(page);

  publishNewVersion();
  await checkForUpdate(page);
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toBeVisible();
  await page.waitForTimeout(3000);
  expect(loads.count()).toBe(0);
  expect(await waitingWorker(page)).toBe(true);
});

test('a first install shows no banner', async ({ page }) => {
  await controlled(page);
  await page.waitForTimeout(500);
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);
});
