import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import {
  addSetFromSearch,
  injectWriteFailure,
  openSetCard,
  readStoredCount,
  setFailingPart,
} from '../helpers';
import { PWA_DIST_DIR } from './pwaDist';

// OFFL-02, D-10 and D-11: a new sw.js waits, the app says so, and only the user's tap on Reload
// installs it. Runs in the `pwa` project against the copy of dist/ in PWA_DIST_DIR, so a test can
// append to its sw.js to publish a new version.

const BANNER = 'A new version is ready. Reload.';
const SAVE_FAILED = "Couldn't save your counts. Retry saving, then reload.";
const TILE_FAILED = "Couldn't save. Tap to retry.";

/** Adds Racing Leopard (1403-1) and opens it; it opens on its first pile. */
async function openRacingLeopard(page: Page): Promise<void> {
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);
}

/** The part number and colour id of the first tile on screen, read from its test id. */
async function firstTile(page: Page): Promise<{ id: string; part: string; color: number }> {
  const tile = page.getByTestId(/^part-tile-/).first();
  await expect(tile).toBeVisible();
  const id = (await tile.getAttribute('data-testid'))!;
  const [part, color] = id.replace('part-tile-', '').split('|');
  return { id, part, color: Number(color) };
}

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

test('an update mid-sorting keeps the count and returns to the same set and pile', async ({
  page,
}) => {
  await controlled(page);
  await openRacingLeopard(page);

  await page.getByRole('button', { name: /^Blues/ }).click();
  const tile = await firstTile(page);
  await page
    .getByTestId(tile.id)
    .getByRole('button', { name: /^Found one more / })
    .click();

  const loads = countLoads(page);
  publishNewVersion();
  await checkForUpdate(page);
  await page.getByRole('button', { name: BANNER, exact: true }).click();
  await expect.poll(() => loads.count()).toBe(1);

  await expect(page).toHaveURL(/\/set\/1403-1$/);
  await expect(page.getByRole('button', { name: /^Blues/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);
  expect(await readStoredCount(page, '1403-1', tile.part, tile.color)).toBe(1);
});

test('a failed save blocks the reload', async ({ page }) => {
  await controlled(page);
  await openRacingLeopard(page);
  const tile = await firstTile(page);

  await injectWriteFailure(page);
  await setFailingPart(page, tile.part);
  await page
    .getByTestId(tile.id)
    .getByRole('button', { name: /^Found one more / })
    .click();
  const failure = page.getByRole('button', { name: TILE_FAILED, exact: true });
  await expect(failure).toBeVisible();

  const loads = countLoads(page);
  publishNewVersion();
  await checkForUpdate(page);
  await page.getByRole('button', { name: BANNER, exact: true }).click();

  const blocked = page.getByRole('button', { name: SAVE_FAILED, exact: true });
  await expect(blocked).toBeVisible();
  await page.waitForTimeout(2000);
  expect(loads.count()).toBe(0);

  // Both banners stack above the footer: the update banner on top, at least 8 px apart.
  await expect(failure).toBeVisible();
  const update = (await blocked.boundingBox())!;
  const fail = (await failure.boundingBox())!;
  const footer = (await page.getByTestId('footer-bar').boundingBox())!;
  expect(update.y + update.height + 8).toBeLessThanOrEqual(fail.y);
  expect(fail.y + fail.height).toBeLessThanOrEqual(footer.y);

  // The disk has room again: the failure banner's retry stores the count, then Reload works.
  await setFailingPart(page, null);
  await failure.click();
  await expect.poll(() => readStoredCount(page, '1403-1', tile.part, tile.color)).toBe(1);
  await blocked.click();
  await expect.poll(() => loads.count()).toBe(1);
  expect(await readStoredCount(page, '1403-1', tile.part, tile.color)).toBe(1);
});

test('dismiss hides it for the session only', async ({ page }) => {
  await controlled(page);
  publishNewVersion();
  await checkForUpdate(page);
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Dismiss update notice' }).click();
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: /Settings/ }).click();
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);

  // Not stored: a later page load shows it again while a worker still waits.
  await page.reload();
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toBeVisible();
});

test('an ignored update applies on the next cold start', async ({ page, context }) => {
  await controlled(page);
  publishNewVersion();
  await checkForUpdate(page);
  await expect(page.getByRole('button', { name: BANNER, exact: true })).toBeVisible();

  // Every page closed, then the app opened again: the waiting worker takes over by itself.
  await page.close();
  const fresh = await context.newPage();
  await fresh.goto('/');
  await expect.poll(() => waitingWorker(fresh)).toBe(false);
  await expect(fresh.getByRole('button', { name: BANNER, exact: true })).toHaveCount(0);
});

test('the banner wraps without clipping on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await controlled(page);
  publishNewVersion();
  await checkForUpdate(page);
  const banner = page.getByRole('button', { name: BANNER, exact: true });
  await expect(banner).toBeVisible();

  const dismiss = (await page
    .getByRole('button', { name: 'Dismiss update notice' })
    .boundingBox())!;
  expect(dismiss.width).toBeGreaterThanOrEqual(44);
  expect(dismiss.height).toBeGreaterThanOrEqual(44);
  const box = (await banner.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width + dismiss.width).toBeLessThanOrEqual(320);
});
