import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';
import { createFakeSyncServer, installSyncFake, type FakeSyncServer } from './syncFake';

// SYNC-08 and D-21 (plan 06-08): the app syncs by itself about 5 s after the last change, when it goes
// to the background (with keepalive), when it comes back (a pull) and when the device comes back online.

const SET = '65415-1';
const FOUND_ONE = [['32174', 72, 1]];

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
