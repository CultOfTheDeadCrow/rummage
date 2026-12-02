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
