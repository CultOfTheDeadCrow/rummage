import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';
import { createFakeSyncServer, installSyncFake } from './syncFake';

// SYNC-01 and SYNC-08 (plan 06-05): a fresh app creates one sync key, shows it in Settings, backs its
// sets up to /api/v1/progress at start and applies newer counts from the server, clamped.

const KEY_TEXT = /^[0-7][0-9A-HJKMNP-TV-Z]{3}(-[0-9A-HJKMNP-TV-Z]{4}){5}-[0-9A-HJKMNP-TV-Z]{2}$/;
const SET = '65415-1';

async function addBionicle(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
}

async function openSettings(page: Page): Promise<string> {
  // A full load of /settings, like opening the app on it: the set screen has no tab bar.
  await page.goto('/settings');
  const key = page.getByTestId('sync-key');
  await expect(key).toHaveText(KEY_TEXT);
  return (await key.innerText()).replaceAll('-', '');
}

test('a fresh app creates one sync key and backs up a tap', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await addBionicle(page);

  await page.getByRole('button', { name: /^Dark grays, \d+ left/ }).click();
  await page.getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ }).click();
  await expect.poll(() => readStoredCount(page, SET, '32174', 72)).toBe(1);

  const key = await openSettings(page);

  // A reload starts the app again: it syncs about a second later with the tap stored.
  await page.reload();
  await expect.poll(() => server.doc(key)?.sets[SET]?.found).toEqual([['32174', 72, 1]]);
  expect(server.doc(key)?.sets[SET]?.updatedAt).toHaveLength(24);

  const puts = server.requests.filter((r) => r.method === 'PUT');
  expect(puts.length).toBeGreaterThan(0);
  for (const put of puts) {
    expect(put.path).toBe('/api/v1/progress');
    expect(put.search).toBe('');
    expect(put.authorization).toBe(`Bearer ${key}`);
    expect(put.body ?? '').not.toContain(key);
  }
  await expect(page.getByTestId('sync-status')).toHaveText(/^Synced/);

  // Another start keeps the same key.
  await page.reload();
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);
  expect((await page.getByTestId('sync-key').innerText()).replaceAll('-', '')).toBe(key);
});

test('newer server counts are applied, clamped and unknown parts ignored', async ({
  page,
  context,
}) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await addBionicle(page);
  const key = await openSettings(page);

  await page.reload();
  await expect.poll(() => server.doc(key)?.sets[SET]).toBeTruthy();
  const stored = server.doc(key)?.sets[SET];
  if (!stored) throw new Error('the set never reached the fake');

  // The other device counted later: its entry is one second newer, with too large a count and a
  // part this device does not know.
  const newer = new Date(Date.parse(stored.updatedAt) + 1000).toISOString();
  server.seed(key, {
    schemaVersion: 1,
    sets: {
      [SET]: {
        ...stored,
        updatedAt: newer,
        found: [
          ['32174', 72, 20],
          ['99999', 1, 3],
        ],
      },
    },
  });
  await page.reload();

  await expect.poll(() => readStoredCount(page, SET, '32174', 72)).toBe(12);
  expect(await readStoredCount(page, SET, '99999', 1)).toBeNull();
});
