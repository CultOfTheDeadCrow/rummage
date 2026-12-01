import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page, type Route } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

// Removing a set cleans up its saved images (SETS-05, D-09): the running download is cancelled, the
// images no other set uses are deleted, shared ones stay, and an image a failed cleanup left behind
// is removed on the next start. The default project blocks service workers, so page.route sees
// every image request; the page writes to the Cache API itself.

const FIXTURE_DIR = path.resolve(__dirname, '../../server/pipeline/tests/fixtures/expected');

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const BIONICLE = /^Bionicle Value Pack/;
const LEOPARD = /^Racing Leopard/;
const EMPTY_SETS = 'No sets yet. Add one to start sorting.';
const OFFLINE_TEXT = /Saving for offline|Waiting to save for offline|not saved for offline/;
const CACHE_TIMEOUT = 30_000;

/** The distinct /img/ paths of a fixture set: its own image and every part image, sorted. */
function fixturePaths(setNum: string): string[] {
  const file = JSON.parse(
    fs.readFileSync(path.join(FIXTURE_DIR, 'sets', `${setNum}.json`), 'utf8'),
  ) as { imgUrl: string | null; parts: { imgUrl: string | null }[] };
  const paths = new Set<string>();
  if (file.imgUrl) paths.add(file.imgUrl);
  for (const part of file.parts) if (part.imgUrl) paths.add(part.imgUrl);
  return [...paths].sort();
}

interface Images {
  hits: Map<string, number>;
  /** 'ok' answers with a 1x1 PNG, 'hold' keeps the request open until fulfilHeld() or abortHeld(). */
  mode: 'ok' | 'hold';
  fulfilHeld(): Promise<void>;
  total(): number;
}

async function routeImages(page: Page, status: (path: string) => number = () => 200) {
  const held: Route[] = [];
  const images: Images = {
    hits: new Map(),
    mode: 'ok',
    async fulfilHeld() {
      const routes = held.splice(0);
      await Promise.all(
        routes.map((route) =>
          route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 }).catch(() => {}),
        ),
      );
    },
    total() {
      let sum = 0;
      for (const count of images.hits.values()) sum += count;
      return sum;
    },
  };
  await page.route('**/img/**', async (route) => {
    const requestPath = new URL(route.request().url()).pathname;
    images.hits.set(requestPath, (images.hits.get(requestPath) ?? 0) + 1);
    if (images.mode === 'hold') {
      held.push(route);
      return;
    }
    const code = status(requestPath);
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

/** The keys stored in the `image_gone` store of the `rummage` database, sorted. */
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

/** Removes the set whose screen is open: More actions, Remove set, confirm. */
async function removeOpenSet(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Remove set', exact: true }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove set', exact: true })
    .click();
  await expect(page).toHaveURL(/\/$/);
}

/** Waits until a set's card shows no offline status (all saved, or nothing to save). */
async function waitQuiet(page: Page, paths: number): Promise<void> {
  await expect
    .poll(async () => (await cachedPaths(page)).length, { timeout: CACHE_TIMEOUT })
    .toBe(paths);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0, { timeout: CACHE_TIMEOUT });
}

test('removing a set deletes the images no other set uses and keeps shared ones', async ({
  page,
}) => {
  const vhisola = fixturePaths('8608-1');
  const orkahm = fixturePaths('8611-1');
  const union = [...new Set([...vhisola, ...orkahm])].sort();
  expect(union).toHaveLength(20);

  await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, 'vhisola', /^Vhisola/);
  await waitQuiet(page, vhisola.length);
  await addSetFromSearch(page, 'orkahm', /^Orkahm/);
  await waitQuiet(page, union.length);
  expect(await cachedPaths(page)).toEqual(union);

  await openSetCard(page, /^Vhisola, 8608-1/);
  await removeOpenSet(page);

  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toEqual(orkahm);
});

test('removing a set while it downloads cancels the download', async ({ page }) => {
  const images = await routeImages(page);
  images.mode = 'hold';
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);
  await expect(page.getByText('Saving for offline')).toBeVisible();

  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
  await removeOpenSet(page);
  await expect(page.getByText(EMPTY_SETS, { exact: true })).toBeVisible();

  // Late answers to the cancelled requests change nothing: no new request, nothing stored.
  const before = images.total();
  await images.fulfilHeld();
  await page.waitForTimeout(2000);
  expect(images.total()).toBe(before);
  expect(await cachedPaths(page)).toEqual([]);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0);

  // Adding it again downloads from the start (D-08).
  images.mode = 'ok';
  await addSetFromSearch(page, '65415', BIONICLE);
  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toHaveLength(19);
  await expect(page.getByText(OFFLINE_TEXT)).toHaveCount(0, { timeout: CACHE_TIMEOUT });
});

test('an image left behind is removed on the next start', async ({ page }) => {
  await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', LEOPARD);
  await waitQuiet(page, 3);
  const leopard = await cachedPaths(page);

  await page.evaluate(async () => {
    const cache = await caches.open('rummage-img-v1');
    await cache.put('/img/parts/orphan-test.jpg', new Response('x', { status: 200 }));
  });
  expect(await cachedPaths(page)).toContain('/img/parts/orphan-test.jpg');

  await page.reload();
  await expect.poll(() => cachedPaths(page), { timeout: CACHE_TIMEOUT }).toEqual(leopard);
});

test("a removed set's no-image marks are cleared", async ({ page }) => {
  const vhisola = fixturePaths('8608-1');
  const orkahm = new Set(fixturePaths('8611-1'));
  const own = vhisola.find((p) => !orkahm.has(p));
  expect(own).toBeDefined();

  await routeImages(page, (requestPath) => (requestPath === own ? 404 : 200));
  await page.goto('/');
  await addSetFromSearch(page, 'vhisola', /^Vhisola/);
  await waitQuiet(page, vhisola.length - 1);
  await expect.poll(() => goneUrls(page)).toEqual([own]);

  await openSetCard(page, /^Vhisola, 8608-1/);
  await removeOpenSet(page);
  await expect.poll(() => goneUrls(page)).toEqual([]);
});
