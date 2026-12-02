import { expect, test, type Page, type Route } from '@playwright/test';

import { readStoredCount } from './helpers';
import { createFakeSyncServer, installSyncFake, type FakeSyncServer } from './syncFake';
import type { SyncSetEntry } from '../src/data/types';

// SYNC-07 and D-12 (plan 06-10): a set the server has and this device does not appears in the Sets list
// at once, downloads, gets its counts (clamped to what the set needs) and saves its images for offline.

const SET = '65415-1';
const LEOPARD = '1403-1';
const SET_FILE = `**/data/v1/sets/${SET}.json`;

/** Pretends the app went to the background or came back: sets document.visibilityState and fires the event. */
async function setVisibility(page: Page, state: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((next) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

/** Loads the empty app and returns the sync key it made, read from the recorded Authorization. */
async function startEmptyApp(page: Page, server: FakeSyncServer): Promise<string> {
  await page.goto('/');
  await expect(page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
  await expect
    .poll(() => server.requests.some((r) => r.method === 'PUT'), { timeout: 15_000 })
    .toBe(true);
  const auth = server.requests.find((r) => r.method === 'PUT')?.authorization ?? '';
  return auth.replace('Bearer ', '');
}

function entry(over: Partial<SyncSetEntry> = {}): SyncSetEntry {
  return {
    updatedAt: new Date().toISOString(),
    deletedAt: null,
    dataVersion: '2026-11-28',
    onShoppingList: false,
    currentPile: null,
    found: [],
    ...over,
  };
}

/** Holds every request of a route until release() is called; the held requests are then continued. */
async function holdRoute(page: Page, pattern: string) {
  const held: Route[] = [];
  let holding = true;
  await page.route(pattern, async (route) => {
    if (holding) held.push(route);
    else await route.fallback();
  });
  return {
    async release() {
      holding = false;
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
  };
}

// Images are held, so a set saving for offline stays in that state while a spec looks at it.
async function holdImages(page: Page): Promise<void> {
  await page.route('**/img/**', () => {});
}

test('a set from the server is restored with clamped counts', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await holdImages(page);
  const key = await startEmptyApp(page, server);

  // The other device has two sets: 65415-1 with a too-large count and a part this device does not
  // know, and 1403-1 with nothing found.
  server.seed(key, {
    schemaVersion: 1,
    sets: {
      [SET]: entry({
        currentPile: 'blacks',
        found: [
          ['32062', 0, 1],
          ['32174', 72, 20],
          ['99999', 1, 3],
        ],
      }),
      [LEOPARD]: entry({ found: [] }),
    },
  });
  const setFile = await holdRoute(page, SET_FILE);
  await setVisibility(page, 'visible');

  // At once: a card with the set number, a words-only state line, no percent and not openable.
  const restoring = page.getByRole('button', { name: `${SET}, restoring from sync` });
  await expect(restoring).toBeVisible();
  await expect(restoring).toBeDisabled();
  await expect(restoring.getByText('Restoring your counts…')).toBeVisible();
  await expect(restoring.getByText(/%/)).toHaveCount(0);
  await expect(restoring.getByText('Not started')).toHaveCount(0);

  await setFile.release();

  // 13 of 54 pieces: 12 (clamped from 20) + 1.
  const card = page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ });
  await expect(card).toBeVisible();
  await expect(card.getByText('24%')).toBeVisible();
  expect(await readStoredCount(page, SET, '32174', 72)).toBe(12);
  expect(await readStoredCount(page, SET, '32062', 0)).toBe(1);
  expect(await readStoredCount(page, SET, '99999', 1)).toBeNull();

  const leopard = page.getByRole('button', { name: /^Racing Leopard, 1403-1/ });
  await expect(leopard).toBeVisible();
  await expect(leopard.getByText('Not started')).toBeVisible();

  // Images go one set at a time in set-number order: 1403-1 is saving, 65415-1 waits its turn.
  await expect(leopard.getByText(/^Saving for offline/)).toBeVisible();
  await expect(card.getByText('Waiting to save for offline')).toBeVisible();
});

const WAITING = 'Waiting for a connection to restore this set';
const FAILED = "Couldn't restore this set";
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('offline waits and restores later', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await holdImages(page);
  const key = await startEmptyApp(page, server);
  server.seed(key, { schemaVersion: 1, sets: { [SET]: entry({ found: [['32174', 72, 3]] }) } });

  // The set file cannot be fetched: the card waits, in plain words and without an error.
  await page.route(SET_FILE, (route) => route.abort('failed'));
  await setVisibility(page, 'visible');
  const waiting = page.getByRole('button', {
    name: `${SET}, waiting for a connection to restore from sync`,
  });
  await expect(waiting).toBeVisible();
  await expect(waiting.getByText(WAITING)).toBeVisible();
  await expect(page.getByText(FAILED)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Retry restoring/ })).toHaveCount(0);

  // Back online: the next sync tries again and the normal card appears.
  await page.unroute(SET_FILE);
  await setVisibility(page, 'visible');
  await expect(page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })).toBeVisible();
  await expect(page.getByText(WAITING)).toHaveCount(0);
  expect(await readStoredCount(page, SET, '32174', 72)).toBe(3);
});

test('a failure offers Retry', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await holdImages(page);
  const key = await startEmptyApp(page, server);
  server.seed(key, { schemaVersion: 1, sets: { [SET]: entry({ found: [['32174', 72, 3]] }) } });

  await page.route(SET_FILE, (route) => route.fulfill({ status: 500, body: 'no' }));
  await setVisibility(page, 'visible');
  await expect(page.getByText(FAILED)).toBeVisible();
  const retry = page.getByRole('button', { name: `Retry restoring ${SET}` });
  await expect(retry).toBeVisible();
  // The card itself stays disabled and Retry is not inside it.
  await expect(page.getByRole('button', { name: /restore from sync/ })).toBeDisabled();

  // Another sync does not start it again: only Retry does.
  const requestsBefore = server.requests.length;
  await setVisibility(page, 'visible');
  await expect.poll(() => server.requests.length).toBeGreaterThan(requestsBefore);
  await expect(page.getByText(FAILED)).toBeVisible();

  await page.unroute(SET_FILE);
  await retry.click();
  await expect(page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })).toBeVisible();
  await expect(page.getByText(FAILED)).toHaveCount(0);
  expect(await readStoredCount(page, SET, '32174', 72)).toBe(3);
});

/** The pathnames stored in the offline image cache, sorted. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const cache = await caches.open('rummage-img-v1');
    const keys = await cache.keys();
    return keys.map((request) => new URL(request.url).pathname).sort();
  });
}

test('a set removed on another device leaves this one', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await page.route('**/img/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill('1403');
  await page.getByRole('button', { name: /^Racing Leopard/ }).click();
  const card = page.getByRole('button', { name: /^Racing Leopard, 1403-1/ });
  await expect(card).toBeVisible();
  await expect.poll(() => cachedPaths(page), { timeout: 30_000 }).not.toEqual([]);

  // Let it sync, so the server knows the set and which key this device uses.
  await expect
    .poll(
      () =>
        server.requests.some((r) => r.method === 'PUT' && (r.body ?? '').includes(`"${LEOPARD}"`)),
      { timeout: 15_000 },
    )
    .toBe(true);
  const key = (server.requests.find((r) => r.method === 'PUT')?.authorization ?? '').replace(
    'Bearer ',
    '',
  );

  // Another device removed it a moment later.
  const later = new Date(Date.now() + 5000).toISOString();
  server.seed(key, {
    schemaVersion: 1,
    sets: { [LEOPARD]: entry({ updatedAt: later, deletedAt: later }) },
  });
  await setVisibility(page, 'visible');

  await expect(card).toHaveCount(0);
  await expect(page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
  await expect.poll(() => cachedPaths(page), { timeout: 15_000 }).toEqual([]);
});

test('a half-restored set is never pushed', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await holdImages(page);
  const key = await startEmptyApp(page, server);
  server.seed(key, { schemaVersion: 1, sets: { [SET]: entry({ found: [['32174', 72, 20]] }) } });

  const setFile = await holdRoute(page, SET_FILE);
  await setVisibility(page, 'visible');
  await expect(page.getByRole('button', { name: `${SET}, restoring from sync` })).toBeVisible();

  // The app goes to the background while the set file is still on its way: that pushes. The push
  // carries no entry for the set (it is not stored yet), so the server keeps the other device's counts.
  const putsBefore = server.requests.filter((r) => r.method === 'PUT').length;
  await setVisibility(page, 'hidden');
  await expect
    .poll(() => server.requests.filter((r) => r.method === 'PUT').length, { timeout: 5000 })
    .toBeGreaterThan(putsBefore);
  for (const put of server.requests.filter((r) => r.method === 'PUT').slice(putsBefore)) {
    expect(put.body ?? '').not.toContain(`"${SET}"`);
  }
  expect(server.doc(key)?.sets[SET]?.found).toEqual([['32174', 72, 20]]);

  await setFile.release();
  await expect(page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })).toBeVisible();
  expect(await readStoredCount(page, SET, '32174', 72)).toBe(12);
});
