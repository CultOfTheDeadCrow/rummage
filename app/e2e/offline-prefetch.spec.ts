import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Saving a set's images for offline use (SETS-04, OFFL-03, D-01 to D-05). The default project blocks
// service workers, so page.route sees every image request; the page writes to the Cache API itself.

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const BIONICLE = /^Bionicle Value Pack/;
const SAVING = 'Saving for offline';

/** The status to answer an image with; may wait (a held response) before answering. */
type ImageRule = (path: string) => number | Promise<number>;

/**
 * Routes every /img/ request to a 1x1 PNG (or the status `rule` names) and counts the hits per
 * path.
 */
async function routeImages(page: Page, rule: ImageRule = () => 200): Promise<Map<string, number>> {
  const hits = new Map<string, number>();
  await page.route('**/img/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    hits.set(path, (hits.get(path) ?? 0) + 1);
    const status = await rule(path);
    if (status === 200) {
      await route.fulfill({ status, contentType: 'image/png', body: PNG_1X1 });
    } else {
      await route.fulfill({ status, contentType: 'text/plain', body: 'no' });
    }
  });
  return hits;
}

/** A promise that settles when `release()` is called, to hold image responses. */
function gate(): { wait: Promise<void>; release: () => void } {
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

// One part image of Bionicle Value Pack, and every image of Racing Leopard.
const BIONICLE_PART = '/img/parts/elements/4107765.jpg';
const LEOPARD_PATHS = [
  '/img/sets/1403-1.jpg',
  '/img/parts/photos/1/4066pr0044-1-0eb3434c-b371-4ad5-8972-49bcbde602e6.jpg',
  '/img/parts/photos/14/PART-14990-14-bc05162b-9f52-435e-a070-ef0020fdccc3.jpg',
];
const OFFLINE_TEXT = /Saving for offline|Waiting to save for offline|not saved for offline/;

/** The pathnames stored in the offline image cache, sorted. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const cache = await caches.open('rummage-img-v1');
    const keys = await cache.keys();
    return keys.map((request) => new URL(request.url).pathname).sort();
  });
}

test('adding a set saves every image once', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:8100').origin;
  const otherHosts: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) otherHosts.push(request.url());
  });
  const hits = await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);

  const card = page.getByRole('button', { name: /^Bionicle Value Pack/ });
  await expect(page.getByText(SAVING)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: /^Saving images for offline/ })).toBeVisible();

  await expect(card.getByText(SAVING)).toHaveCount(0, { timeout: 30_000 });

  const paths = await cachedPaths(page);
  expect(paths).toHaveLength(19);
  expect(paths).toContain('/img/sets/65415-1.jpg');
  expect(paths.filter((path) => path.startsWith('/img/parts/'))).toHaveLength(18);
  expect(hits.size).toBe(19);
  for (const [path, count] of hits) expect(`${path} ${count}`).toBe(`${path} 1`);
  expect(otherHosts).toEqual([]);
});

test('a 404 counts as no image', async ({ page }) => {
  await routeImages(page, (path) => (path === BIONICLE_PART ? 404 : 200));
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);

  await expect.poll(() => cachedPaths(page), { timeout: 30_000 }).toHaveLength(18);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
  expect(await cachedPaths(page)).not.toContain(BIONICLE_PART);
});

// The failing image answers 500, so it is tried three times (1 s and 2 s backoff) before it counts.
const MISSING_TIMEOUT = 20_000;

test('a failing image shows the missing line and Retry saves it', async ({ page }) => {
  let status = 500;
  await routeImages(page, (path) => (path === BIONICLE_PART ? status : 200));
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);

  await expect(page.getByText('1 image not saved for offline', { exact: true })).toBeVisible({
    timeout: MISSING_TIMEOUT,
  });
  const retry = page.getByRole('button', { name: 'Retry saving images for Bionicle Value Pack' });
  await expect(retry).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1.*1 image not saved/ }),
  ).toBeVisible();

  status = 200;
  await retry.click();
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0, { timeout: MISSING_TIMEOUT });
  // The Retry tap did not open the set.
  await expect(page).toHaveURL(/\/$/);
  expect(await cachedPaths(page)).toHaveLength(19);
});

test('Retry while offline says so and stays available', async ({ page, context }) => {
  await routeImages(page, (path) => (path === BIONICLE_PART ? 500 : 200));
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);
  const retry = page.getByRole('button', { name: 'Retry saving images for Bionicle Value Pack' });
  await expect(retry).toBeVisible({ timeout: MISSING_TIMEOUT });

  await context.setOffline(true);
  await retry.click();
  await expect(page.getByText("No connection. Try again when you're online.")).toBeVisible();
  await expect(page.getByText('1 image not saved for offline', { exact: true })).toBeVisible();
  await expect(retry).toBeEnabled();
  await context.setOffline(false);
});

test('a full device stops the run, says so, and the set still works', async ({ page }) => {
  await page.addInitScript(() => {
    Cache.prototype.put = () => Promise.reject(new DOMException('full', 'QuotaExceededError'));
  });
  await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);

  await expect(
    page.getByText('Not enough storage on this device. Free some space, then tap Retry.'),
  ).toBeVisible({ timeout: MISSING_TIMEOUT });
  await expect(page.getByText('3 images not saved for offline', { exact: true })).toBeVisible();

  await openSetCard(page, /^Racing Leopard, 1403-1/);
  await page
    .getByRole('button', {
      name: 'Found one more Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow',
      exact: true,
    })
    .click();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
});

test('sets download one at a time', async ({ page }) => {
  const held = gate();
  await routeImages(page, async (path) => {
    if (!LEOPARD_PATHS.includes(path)) await held.wait;
    return 200;
  });
  try {
    await page.goto('/');
    await addSetFromSearch(page, '65415', BIONICLE);
    await expect(page.getByText(SAVING)).toBeVisible();
    await addSetFromSearch(page, 'leopard', /^Racing Leopard/);

    const leopard = page.getByRole('button', { name: /^Racing Leopard, 1403-1/ });
    await expect(leopard.getByText('Waiting to save for offline')).toBeVisible();
    await expect(leopard.getByRole('progressbar', { name: /^Saving images/ })).toHaveCount(0);
    await expect(leopard).toHaveAccessibleName(/waiting to save for offline/);
  } finally {
    held.release();
  }
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0, { timeout: 30_000 });
  expect(await cachedPaths(page)).toHaveLength(19 + 3);
});

test('the set opens while its images are saving', async ({ page }) => {
  const held = gate();
  await routeImages(page, async () => {
    await held.wait;
    return 200;
  });
  try {
    await page.goto('/');
    await addSetFromSearch(page, '65415', BIONICLE);
    const card = page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ });
    await expect(card.getByText(SAVING)).toBeVisible();
    await expect(card).toHaveAccessibleName(/saving for offline/);
    await card.click();
    await expect(page.getByText(/^65415-1 ·/)).toBeVisible();
  } finally {
    held.release();
  }
});
