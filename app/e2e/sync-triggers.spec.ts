import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';
import { createFakeSyncServer, installSyncFake, type FakeSyncServer } from './syncFake';
import type { SyncDocument } from '../src/data/types';

// SYNC-08 and D-21 (plan 06-08): the app syncs by itself about 5 s after the last change, when it goes
// to the background (with keepalive), when it comes back (a pull) and when the device comes back online.

const SET = '65415-1';
const FOUND_ONE = [['32174', 72, 1]];

interface RecordedFetch {
  url: string;
  keepalive: boolean | null;
}

/** Records the URL and `keepalive` of every fetch of the page into window.__syncFetches. */
async function recordFetches(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __syncFetches: RecordedFetch[] };
    w.__syncFetches = [];
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      w.__syncFetches.push({ url, keepalive: init?.keepalive ?? null });
      return original(input, init);
    };
  });
}

async function recordedFetches(page: Page): Promise<RecordedFetch[]> {
  return page.evaluate(
    () => (window as unknown as { __syncFetches: RecordedFetch[] }).__syncFetches,
  );
}

/** Pretends the app went to the background or came back: sets document.visibilityState and fires the event. */
async function setVisibility(page: Page, state: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((next) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

const putsOf = (server: FakeSyncServer) => server.requests.filter((r) => r.method === 'PUT');

function foundOf(body: string | null): unknown {
  if (!body) return null;
  return (JSON.parse(body) as SyncDocument).sets[SET]?.found ?? null;
}

async function addBionicle(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
}

/** Adds the set and waits for the start sync (about a second after load) to have uploaded it. */
async function startedWithSet(page: Page, server: FakeSyncServer): Promise<void> {
  await addBionicle(page);
  await expect
    .poll(() => server.requests.filter((r) => r.method === 'PUT').length, { timeout: 15_000 })
    .toBeGreaterThan(0);
}

async function tapAxleConnector(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Dark grays, \d+ left/ }).click();
  await page.getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ }).click();
  await expect.poll(() => readStoredCount(page, SET, '32174', 72)).toBe(1);
}

test('a tap is backed up about 5 s after the last change', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await startedWithSet(page, server);

  const before = server.requests.filter((r) => r.method === 'PUT').length;
  await tapAxleConnector(page);

  // No reload: the debounce alone carries the tap to the server within a few seconds.
  await expect
    .poll(
      () => {
        const put = server.requests
          .filter((r) => r.method === 'PUT')
          .slice(before)
          .at(-1);
        if (!put?.body) return null;
        return (JSON.parse(put.body) as { sets: Record<string, { found: unknown }> }).sets[SET]
          ?.found;
      },
      { timeout: 9000 },
    )
    .toEqual(FOUND_ONE);
});

test('going to the background pushes at once with keepalive', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await recordFetches(page);
  await startedWithSet(page, server);

  const before = putsOf(server).length;
  await tapAxleConnector(page);
  await setVisibility(page, 'hidden');

  // Well before the 5 s debounce would fire.
  await expect
    .poll(() => foundOf(putsOf(server).slice(before).at(-1)?.body ?? null), { timeout: 2000 })
    .toEqual(FOUND_ONE);
  const pushes = (await recordedFetches(page)).filter((f) => f.url.endsWith('/api/v1/progress'));
  expect(pushes.at(-1)?.keepalive).toBe(true);
});

test("coming back to the app pulls the other device's counts", async ({ page, context }) => {
  // One shared document, so the key this device made is the key the seed below is stored under.
  const server = createFakeSyncServer({ shared: true });
  await installSyncFake(context, server);
  await startedWithSet(page, server);

  // Going to the background syncs once; wait for that so the seed below is the only change.
  const beforeHidden = putsOf(server).length;
  await setVisibility(page, 'hidden');
  await expect.poll(() => putsOf(server).length, { timeout: 2000 }).toBeGreaterThan(beforeHidden);
  const afterHidden = putsOf(server).length;

  // The other device counted a second later.
  const stored = server.doc('any')?.sets[SET];
  if (!stored) throw new Error('the set never reached the fake');
  const newer = new Date(Date.parse(stored.updatedAt) + 1000).toISOString();
  server.seed('any', {
    schemaVersion: 1,
    sets: { [SET]: { ...stored, updatedAt: newer, found: [['32174', 72, 5]] } },
  });

  await setVisibility(page, 'visible');
  await expect.poll(() => readStoredCount(page, SET, '32174', 72)).toBe(5);
  expect(putsOf(server).length).toBeGreaterThan(afterHidden);
});

test('coming back online syncs, and being offline is no error', async ({ page, context }) => {
  const server = createFakeSyncServer({ shared: true });
  await installSyncFake(context, server);
  await startedWithSet(page, server);
  // Client-side navigation only: the page cannot be reloaded while offline.
  await page.getByRole('button', { name: 'Back to sets', exact: true }).click();
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByTestId('sync-status')).toHaveText(/^(Synced|Not synced yet)/);
  await page.getByRole('tab', { name: 'Sets' }).click();
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);

  // Playwright routes answer before the browser's offline emulation, so the fake drops its requests
  // too: the debounced push is tried (and fails) while offline, and nothing reaches the stored document.
  const storedFound = () => server.doc('any')?.sets[SET]?.found;
  // The added set reaches the server by the debounce (the start sync may have run before it was added).
  await expect.poll(storedFound, { timeout: 9000 }).toEqual([]);
  await context.setOffline(true);
  server.setOffline(true);
  await tapAxleConnector(page);
  await page.waitForTimeout(7000);
  expect(storedFound()).toEqual([]);

  await page.getByRole('button', { name: 'Back to sets', exact: true }).click();
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByTestId('sync-status')).toHaveText(/^(Synced|Not synced yet)/);
  await expect(page.getByText(/server|refused|clock/i)).toHaveCount(0);

  await context.setOffline(false);
  server.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(storedFound, { timeout: 5000 }).toEqual(FOUND_ONE);
});
