import { expect, test, type Page, type Route } from '@playwright/test';

import { addSetFromSearch } from './helpers';

// Opening the app again finishes saving a set's images (SETS-04, D-02, D-03). The default project
// blocks service workers, so page.route sees every image request; the page writes to the Cache API
// itself, and the start-up bootstrap runs 1.5 s after the app opens.

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const BIONICLE = /^Bionicle Value Pack/;
const LEOPARD = /^Racing Leopard/;
const OFFLINE_TEXT = /Saving for offline|Waiting to save for offline|not saved for offline/;
const CACHE_TIMEOUT = 30_000;

interface Images {
  hits: Map<string, number>;
  /** 'ok' answers with a 1x1 PNG, 'hold' keeps the request open until abortHeld(). */
  mode: 'ok' | 'hold';
  /** What a path answers in 'ok' mode when it is not 200. */
  status: (path: string) => number;
  abortHeld(): Promise<void>;
  total(): number;
}

async function routeImages(page: Page, status: (path: string) => number = () => 200) {
  const held: Route[] = [];
  const images: Images = {
    hits: new Map(),
    mode: 'ok',
    status,
    async abortHeld() {
      const routes = held.splice(0);
      await Promise.all(routes.map((route) => route.abort().catch(() => {})));
    },
    total() {
      let sum = 0;
      for (const count of images.hits.values()) sum += count;
      return sum;
    },
  };
  await page.route('**/img/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    images.hits.set(path, (images.hits.get(path) ?? 0) + 1);
    if (images.mode === 'hold') {
      held.push(route);
      return;
    }
    const code = images.status(path);
    if (code === 200) {
      await route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 });
    } else {
      await route.fulfill({ status: code, contentType: 'text/plain', body: 'no' });
    }
  });
  return images;
}

/** The pathnames stored in the offline image cache, sorted. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const cache = await caches.open('rummage-img-v1');
    const keys = await cache.keys();
    return keys.map((request) => new URL(request.url).pathname).sort();
  });
}

const LEOPARD_SET_IMAGE = '/img/sets/1403-1.jpg';

test('closing the app mid-download finishes saving on the next start', async ({ page }) => {
  const images = await routeImages(page);
  images.mode = 'hold';
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);
  await expect(page.getByText('Saving for offline')).toBeVisible();

  // The app is closed with the download cut short.
  images.mode = 'ok';
  await images.abortHeld();
  await page.reload();

  await expect(page.getByRole('progressbar', { name: /^Saving images for offline/ })).toBeVisible({
    timeout: CACHE_TIMEOUT,
  });
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0, { timeout: CACHE_TIMEOUT });
  const paths = await cachedPaths(page);
  expect(paths).toHaveLength(19);
  expect(paths).toContain('/img/sets/65415-1.jpg');
});

test('a set saved before this phase is backfilled on start', async ({ page }) => {
  await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', LEOPARD);
  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toHaveLength(3);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);

  // As if the set had been added before images were saved at all.
  await page.evaluate(() => caches.delete('rummage-img-v1'));
  await page.reload();

  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toHaveLength(3);
  expect(await cachedPaths(page)).toContain(LEOPARD_SET_IMAGE);
});

test('a fully saved set starts nothing on start', async ({ page }) => {
  const images = await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', LEOPARD);
  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toHaveLength(3);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);

  images.hits.clear();
  await page.reload();
  await expect(page.getByRole('button', { name: /^Racing Leopard, 1403-1/ })).toBeVisible();
  await page.waitForTimeout(4000);

  expect(images.total()).toBe(0);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
});

const BIONICLE_PART = '/img/parts/elements/4107765.jpg';

/** The urls stored in the `image_gone` store of the `rummage` database, sorted. */
async function goneUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rummage');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('image_gone')) return [];
      const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
        const request = db.transaction('image_gone').objectStore('image_gone').getAllKeys();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return keys.map(String).sort();
    } finally {
      db.close();
    }
  });
}

test('a 404 is remembered and never fetched again', async ({ page }) => {
  const images = await routeImages(page, (path) => (path === BIONICLE_PART ? 404 : 200));
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);

  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toHaveLength(18);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
  await expect.poll(() => goneUrls(page)).toEqual([BIONICLE_PART]);
  expect(images.hits.get(BIONICLE_PART)).toBe(1);

  await page.reload();
  await expect(page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })).toBeVisible();
  await page.waitForTimeout(4000);

  expect(images.hits.get(BIONICLE_PART)).toBe(1);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);
});

test('started offline: the missing line and Retry, never Saving', async ({ page }) => {
  const images = await routeImages(page);
  images.mode = 'hold';
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);
  await expect(page.getByText('Saving for offline')).toBeVisible();
  await images.abortHeld();

  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false, configurable: true });
  });
  await page.reload();

  await expect(page.getByText('19 images not saved for offline', { exact: true })).toBeVisible({
    timeout: CACHE_TIMEOUT,
  });
  await expect(
    page.getByRole('button', { name: 'Retry saving images for Bionicle Value Pack' }),
  ).toBeVisible();

  const before = images.total();
  await page.waitForTimeout(4000);
  expect(images.total()).toBe(before);
  await expect(page.getByText('Saving for offline')).toHaveCount(0);
  await expect(page.getByText('19 images not saved for offline', { exact: true })).toBeVisible();
});
