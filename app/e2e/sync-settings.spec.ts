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
  return ((await key.textContent()) ?? '').replaceAll('-', '');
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
  expect(((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '')).toBe(key);
});

// Plan 06-09: Settings' Sync & backup card tells the sync state in words and lets the switch turn
// sync off and on (D-11, D-13, SYNC-08).

const DESC_ON = 'Saves your counts under your sync key and shares them with your other devices.';
const DESC_OFF = 'Your counts stay on this device until you turn sync on.';
const CLOCK_AHEAD =
  "Your device's clock is more than 5 minutes ahead, so the server refused your changes. Fix the date and time on this device, then tap Sync now.";

function progressRequests(server: ReturnType<typeof createFakeSyncServer>, method: string) {
  return server.requests.filter((r) => r.path === '/api/v1/progress' && r.method === method);
}

test('the sync switch, status and Sync now', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await page.goto('/settings');

  const status = page.getByTestId('sync-status');
  await expect(status).toHaveText('Synced just now');
  await expect(page.getByText(DESC_ON)).toBeVisible();

  // Off: the description and status change, the key stays, and nothing more is sent.
  const toggle = page.getByRole('switch', { name: 'Sync' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText(DESC_OFF)).toBeVisible();
  await expect(status).toHaveText('Last synced just now');
  await expect(page.getByRole('button', { name: 'Sync now' })).toHaveCount(0);
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Sync' })).toHaveAttribute('aria-checked', 'false');
  await expect(status).toHaveText('Last synced just now');
  const before = server.requests.length;
  await page.waitForTimeout(3000);
  expect(server.requests.length).toBe(before);

  // On: a sync starts at once.
  const putsBefore = progressRequests(server, 'PUT').length;
  await page.getByRole('switch', { name: 'Sync' }).click();
  await expect.poll(() => progressRequests(server, 'PUT').length).toBeGreaterThan(putsBefore);
  await expect(page.getByText(DESC_ON)).toBeVisible();
  await expect(status).toHaveText('Synced just now');

  // An error says what to do and keeps the last sync time under it; Sync now clears it once fixed.
  server.failNext(422, { error: 'clock_ahead', serverTime: new Date().toISOString() });
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(status).toHaveText(CLOCK_AHEAD);
  await expect(page.getByTestId('sync-status-sub')).toHaveText('Last synced just now.');

  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(status).toHaveText('Synced just now');
  await expect(page.getByTestId('sync-status-sub')).toHaveCount(0);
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

test('Copy key copies the grouped key', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await page.goto('/settings');

  const box = page.getByTestId('sync-key');
  await expect(box).toHaveText(KEY_TEXT);
  const shown = (await box.textContent()) ?? '';
  // One text node per group, so a line can only break between groups.
  await expect(box.getByTestId('sync-key-group')).toHaveCount(7);

  await page.getByRole('button', { name: 'Copy key' }).click();
  await expect(page.getByRole('button', { name: 'Copy key' })).toHaveText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
  await expect(page.getByText("Couldn't copy the key.")).toHaveCount(0);
  // The label goes back after 2 s.
  await expect(page.getByRole('button', { name: 'Copy key' })).toHaveText('Copy key', {
    timeout: 4000,
  });

  // The key is always shown as text and has its spoken form as the label (below).
  await expect(box).toHaveAttribute(
    'aria-label',
    /^Sync key: [0-9A-Z] [0-9A-Z] [0-9A-Z] [0-9A-Z], /,
  );
});

// The Sets screen shows only the two errors the user must act on (D-13) and keeps up with syncs.

const KEY_REJECTED_COPY =
  "The server didn't accept your sync key. Check the key above, or generate a new one.";
const NOTICE_SENTENCE = "Sync can't use your sync key.";

test('a rejected key shows the Sets notice until a sync works', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  server.failNext(401, { error: 'bad_key' });
  await page.goto('/');

  const notice = page.getByRole('button', { name: `${NOTICE_SENTENCE} Open Settings.` });
  await expect(notice).toBeVisible();
  await expect(page.getByText('Open Settings', { exact: true })).toBeVisible();

  await notice.click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByTestId('sync-status')).toHaveText(KEY_REJECTED_COPY);

  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.getByTestId('sync-status')).toHaveText('Synced just now');

  await page.getByRole('tab', { name: 'Sets' }).click();
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
  await expect(page.getByText(NOTICE_SENTENCE)).toHaveCount(0);
  await expect(page.getByText('Open Settings', { exact: true })).toHaveCount(0);
});

test('offline never shows the notice', async ({ page, context }) => {
  const server = createFakeSyncServer();
  server.setOffline(true);
  await installSyncFake(context, server);
  await page.goto('/');

  // The start sync is tried (and dropped as offline), and nothing about it reaches the Sets screen.
  await expect.poll(() => progressRequests(server, 'PUT').length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
  await expect(page.getByText('Open Settings', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Sync is paused|Sync can't use|offline/i)).toHaveCount(0);
});

test('a sync that changes counts updates the Sets card in place', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await addBionicle(page);
  const key = await openSettings(page);
  await page.reload();
  await expect.poll(() => server.doc(key)?.sets[SET]).toBeTruthy();
  const stored = server.doc(key)?.sets[SET];
  if (!stored) throw new Error('the set never reached the fake');

  // The other device counted later; the next start sync brings its counts while Sets is open.
  const newer = new Date(Date.parse(stored.updatedAt) + 60_000).toISOString();
  server.seed(key, {
    schemaVersion: 1,
    sets: { [SET]: { ...stored, updatedAt: newer, found: [['32174', 72, 12]] } },
  });
  await page.goto('/');

  const card = page.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ });
  await expect(card).toHaveAccessibleName(/, 0 percent found/);
  await expect(card).toHaveAccessibleName(/, [1-9]\d* percent found/);
});
