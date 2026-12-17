import { expect, test, type Browser, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';
import { formatKey } from '../src/sync/key';
import { createFakeSyncServer, installSyncFake } from './syncFake';

// SYNC-03 (plan 06-13, D-04 to D-07): a key is typed or pasted into the in-app entry screen, checked
// with the server first, and only then saved. The device's own sets are kept and joined with the
// saved progress; a wrong key changes nothing.

const KEY_TEXT = /^[0-7][0-9A-HJKMNP-TV-Z]{3}(-[0-9A-HJKMNP-TV-Z]{4}){5}-[0-9A-HJKMNP-TV-Z]{2}$/;
const LEOPARD = '1403-1';
const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';
const BIONICLE = '65415-1';
const OFFER = 'Using Rummage on another device? Enter your sync key';
const UNKNOWN_KEY = '7K3MQX9P4D2RW8NBT5VH6JCEZA';

/** Opens Settings with a full load (like opening the app on it) and returns the device's key. */
async function openSettings(page: Page): Promise<string> {
  await page.goto('/settings');
  const key = page.getByTestId('sync-key');
  await expect(key).toHaveText(KEY_TEXT);
  return ((await key.textContent()) ?? '').replaceAll('-', '');
}

/** What a person might type for a key: lower case, groups apart, 0 as o and 1 as l. */
function sloppy(key: string): string {
  return (key.match(/.{1,4}/g) ?? [])
    .join(' ')
    .toLowerCase()
    .replaceAll('0', 'o')
    .replaceAll('1', 'l');
}

/** Device A of the key-adoption specs: Racing Leopard with the helmet counted once, synced. */
async function syncedLeopardWithOneCount(
  page: Page,
  server: ReturnType<typeof createFakeSyncServer>,
): Promise<string> {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, new RegExp(`^Racing Leopard, ${LEOPARD}`));
  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();
  await expect.poll(() => readStoredCount(page, LEOPARD, '75729pr0007', 14)).toBe(1);
  const key = await openSettings(page);
  await expect
    .poll(() => server.doc(key)?.sets[LEOPARD]?.found, { timeout: 15_000 })
    .toEqual([['75729pr0007', 14, 1]]);
  return key;
}

/**
 * CR-01: device A has counted Racing Leopard and synced. Device B then adds the same set (a newer
 * stamp, no counts), optionally opens it without counting, and only then enters A's key. B must end
 * with A's counts and the server document under A's key must still hold them.
 */
async function adoptKeyAfterAddingSet(
  browser: Browser,
  baseURL: string | undefined,
  openFirst: boolean,
): Promise<void> {
  const server = createFakeSyncServer();
  const a = await browser.newContext({ baseURL });
  const b = await browser.newContext({ baseURL });
  await installSyncFake(a, server);
  await installSyncFake(b, server);
  const pageA = await a.newPage();
  const pageB = await b.newPage();
  await pageB.route('**/img/**', () => {});

  const keyA = await syncedLeopardWithOneCount(pageA, server);
  const savedAt = server.doc(keyA)?.sets[LEOPARD]?.updatedAt ?? '';

  // Device B adds the set after A's count, so its entry is the newer one and has no counts.
  await pageB.goto('/');
  await addSetFromSearch(pageB, 'leopard', /^Racing Leopard/);
  const card = pageB.getByRole('button', { name: /^Racing Leopard, 1403-1, 0 percent found/ });
  await expect(card).toBeVisible();
  if (openFirst) {
    await openSetCard(pageB, new RegExp(`^Racing Leopard, ${LEOPARD}`));
    await expect(
      pageB.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }),
    ).toBeVisible();
    await pageB.getByRole('button', { name: 'Back' }).click();
    await expect(card).toBeVisible();
  }
  const keyB = await openSettings(pageB);
  await expect.poll(() => server.doc(keyB)?.sets[LEOPARD]?.found, { timeout: 15_000 }).toEqual([]);
  // The precondition of CR-01: B's empty entry is newer than A's counted one.
  expect((server.doc(keyB)?.sets[LEOPARD]?.updatedAt ?? '') > savedAt).toBe(true);

  await pageB.getByRole('button', { name: 'Use an existing sync key' }).click();
  await pageB.getByRole('textbox', { name: 'Sync key' }).fill(keyA);
  await pageB.getByRole('button', { name: 'Use this key' }).click();
  await expect(pageB.getByRole('heading', { name: 'Use an existing sync key' })).toHaveCount(0);

  await expect
    .poll(() => readStoredCount(pageB, LEOPARD, '75729pr0007', 14), { timeout: 15_000 })
    .toBe(1);
  await pageB.getByRole('tab', { name: 'Sets' }).click();
  await expect(
    pageB.getByRole('button', { name: /^Racing Leopard, 1403-1, 33 percent found/ }),
  ).toBeVisible();
  expect(server.doc(keyA)?.sets[LEOPARD]?.found).toEqual([['75729pr0007', 14, 1]]);

  await a.close();
  await b.close();
}

test("a second device takes the first device's key and both sets meet", async ({
  browser,
  baseURL,
}) => {
  const server = createFakeSyncServer();
  const a = await browser.newContext({ baseURL });
  const b = await browser.newContext({ baseURL });
  await installSyncFake(a, server);
  await installSyncFake(b, server);
  const pageA = await a.newPage();
  const pageB = await b.newPage();
  // Images stay on their way, so a restored set stays in the state the spec looks at.
  await pageB.route('**/img/**', () => {});

  // Device A: Racing Leopard with one part found, synced.
  const keyA = await syncedLeopardWithOneCount(pageA, server);

  // Device B (fresh): its own set, then A's key typed the sloppy way.
  await pageB.goto('/');
  await addSetFromSearch(pageB, '65415', /^Bionicle Value Pack/);
  // The card, not the search result of the same name: the set must be stored before the reload.
  await expect(
    pageB.getByRole('button', { name: /^Bionicle Value Pack, 65415-1, \d+ percent found/ }),
  ).toBeVisible();
  const keyB = await openSettings(pageB);
  expect(keyB).not.toBe(keyA);

  await pageB.getByRole('button', { name: 'Use an existing sync key' }).click();
  await expect(pageB.getByRole('heading', { name: 'Use an existing sync key' })).toBeVisible();
  const field = pageB.getByRole('textbox', { name: 'Sync key' });
  await expect(field).toBeFocused();
  await field.fill(sloppy(keyA));
  await expect(pageB.getByText('26 of 26 characters')).toBeVisible();
  await pageB.getByRole('button', { name: 'Use this key' }).click();

  // The screen closes and Settings shows A's key.
  await expect(pageB.getByRole('heading', { name: 'Use an existing sync key' })).toHaveCount(0);
  await expect(pageB.getByTestId('sync-key')).toHaveText(KEY_TEXT);
  expect(((await pageB.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '')).toBe(
    keyA,
  );

  // B's Sets list has A's set (restored) and its own set.
  await pageB.getByRole('tab', { name: 'Sets' }).click();
  await expect(pageB.getByRole('button', { name: /^Bionicle Value Pack, 65415-1/ })).toBeVisible();
  await expect(pageB.getByRole('button', { name: /^Racing Leopard, 1403-1/ })).toBeVisible();

  // The document under A's key holds both sets, and nothing was ever sent in a URL.
  await expect
    .poll(() => Object.keys(server.doc(keyA)?.sets ?? {}).sort(), { timeout: 15_000 })
    .toEqual([LEOPARD, BIONICLE]);
  for (const request of server.requests) expect(request.search).toBe('');

  await a.close();
  await b.close();
});

test('a set added here before the key is entered gets the saved counts, not zeros (CR-01)', async ({
  browser,
  baseURL,
}) => {
  await adoptKeyAfterAddingSet(browser, baseURL, false);
});

test('a set opened but not counted before the key is entered also gets the saved counts (CR-01)', async ({
  browser,
  baseURL,
}) => {
  await adoptKeyAfterAddingSet(browser, baseURL, true);
});

test('an unknown key keeps the current one', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  const current = await openSettings(page);
  await expect.poll(() => server.requests.some((r) => r.method === 'PUT')).toBe(true);

  await page.getByRole('button', { name: 'Use an existing sync key' }).click();
  const field = page.getByRole('textbox', { name: 'Sync key' });
  await field.fill(UNKNOWN_KEY);
  await page.getByRole('button', { name: 'Use this key' }).click();

  await expect(
    page.getByText('No saved progress for this key. Check it and try again.'),
  ).toBeVisible();
  // The field keeps its text and focus so a typo can be fixed.
  await expect(field).toHaveValue(UNKNOWN_KEY);
  await expect(field).toBeFocused();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);
  expect(((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '')).toBe(
    current,
  );
  // Nothing was saved under the unknown key: the server never saw a PUT for it.
  expect(
    server.requests.some((r) => r.method === 'PUT' && r.authorization === `Bearer ${UNKNOWN_KEY}`),
  ).toBe(false);
});

test('the entry screen explains a wrong length, a bad character and the same key', async ({
  page,
  context,
}) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  const current = await openSettings(page);
  await page.getByRole('button', { name: 'Use an existing sync key' }).click();
  const field = page.getByRole('textbox', { name: 'Sync key' });
  const press = () => page.getByRole('button', { name: 'Use this key' }).click();

  // Empty: the button stays enabled and reports the length.
  await expect(page.getByText('0 of 26 characters')).toBeVisible();
  await press();
  await expect(
    page.getByText('A sync key has 26 letters and numbers. You entered 0.'),
  ).toBeVisible();

  await field.fill('7K3M-QX9P');
  await expect(page.getByText('8 of 26 characters')).toBeVisible();
  await press();
  await expect(
    page.getByText('A sync key has 26 letters and numbers. You entered 8.'),
  ).toBeVisible();

  await field.fill('U'.repeat(26));
  await press();
  await expect(
    page.getByText('A sync key never contains the letter U or symbols. Check it and try again.'),
  ).toBeVisible();

  await field.fill(sloppy(current));
  await press();
  await expect(page.getByText('This device already uses that key.')).toBeVisible();
});

test('the empty Sets screen offers the key entry', async ({ page, context }) => {
  await installSyncFake(context, createFakeSyncServer());
  await page.goto('/');
  await expect(page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
  const offer = page.getByRole('button', { name: OFFER });
  await expect(offer).toBeVisible();

  await offer.click();
  await expect(page.getByRole('heading', { name: 'Use an existing sync key' })).toBeVisible();
});

// SYNC-04 (plan 06-13, D-08 to D-11): a new key keeps every set on the device, shows the old key one
// last time, and leaves the old key's document on the server. Nothing about keys works while Sync is off.

test('a new key keeps the sets and leaves the old document', async ({ page, context }) => {
  const server = createFakeSyncServer();
  await installSyncFake(context, server);
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await expect(
    page.getByRole('button', { name: /^Racing Leopard, 1403-1, \d+ percent found/ }),
  ).toBeVisible();
  const oldKey = await openSettings(page);
  await expect
    .poll(() => Object.keys(server.doc(oldKey)?.sets ?? {}), { timeout: 15_000 })
    .toEqual([LEOPARD]);

  // The dialog shows the current key and why to keep it, and opens on Cancel.
  await page.getByRole('button', { name: 'Generate a new key' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Generate a new key?', level: 2 })).toBeVisible();
  await expect(dialog.getByTestId('sync-key-old')).toHaveText(KEY_TEXT);
  expect(((await dialog.getByTestId('sync-key-old').textContent()) ?? '').replaceAll('-', '')).toBe(
    oldKey,
  );
  await expect(
    dialog.getByText("You'll need this key to get back to the old progress."),
  ).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy key' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();

  // Cancel changes nothing.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Generate a new key' })).toBeFocused();
  expect(((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '')).toBe(
    oldKey,
  );

  // Confirm: a different key, the sets stay, the first push goes out under the new key.
  await page.getByRole('button', { name: 'Generate a new key' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Generate new key' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect
    .poll(async () =>
      ((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', ''),
    )
    .not.toBe(oldKey);
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);
  const newKey = ((await page.getByTestId('sync-key').textContent()) ?? '').replaceAll('-', '');
  await expect(page.getByText('New sync key created.')).toBeAttached();

  await expect
    .poll(() => Object.keys(server.doc(newKey)?.sets ?? {}), { timeout: 15_000 })
    .toEqual([LEOPARD]);
  // The old key's document is left alone: there is no delete, so the old key still works (D-10).
  expect(Object.keys(server.doc(oldKey)?.sets ?? {})).toEqual([LEOPARD]);
  expect(server.requests.some((r) => r.method === 'DELETE')).toBe(false);

  await page.getByRole('tab', { name: 'Sets' }).click();
  await expect(page.getByRole('button', { name: /^Racing Leopard, 1403-1/ })).toBeVisible();
});

test('key rows are off while Sync is off', async ({ page, context }) => {
  await installSyncFake(context, createFakeSyncServer());
  await openSettings(page);
  const existing = page.getByRole('button', { name: 'Use an existing sync key' });
  const generate = page.getByRole('button', { name: 'Generate a new key' });
  await expect(existing).toBeEnabled();
  await expect(generate).toBeEnabled();
  await expect(page.getByText('Turn sync on to use or change your key.')).toHaveCount(0);

  await page.getByRole('switch', { name: 'Sync' }).click();
  await expect(existing).toBeDisabled();
  await expect(generate).toBeDisabled();
  await expect(page.getByText('Turn sync on to use or change your key.')).toBeVisible();

  // The offer on the empty Sets screen is hidden too.
  await page.getByRole('tab', { name: 'Sets' }).click();
  await expect(page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
  await expect(page.getByRole('button', { name: OFFER })).toHaveCount(0);
});

// SYNC-02 (plan 06-13, D-01, D-02): the key as a QR code another device's camera can read, only on
// request, and never left on screen.

test('the QR stays hidden until asked and hides again', async ({ page, context }) => {
  await installSyncFake(context, createFakeSyncServer());
  const key = await openSettings(page);
  const tile = page.getByRole('img', { name: /QR code of your sync key/ });
  await expect(tile).toHaveCount(0);

  // Show: the tile is drawn, the button says Hide and announces its state, the label never speaks the key.
  await page.getByRole('button', { name: 'Show QR code' }).click();
  await expect(tile).toBeVisible();
  const hide = page.getByRole('button', { name: 'Hide QR code' });
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  const label = (await tile.getAttribute('aria-label')) ?? '';
  expect(label).toBe('QR code of your sync key. The key is also shown as text above.');
  expect(label).not.toContain(key);
  expect(label).not.toContain(formatKey(key));
  await expect(page.getByText(/Point your other device's camera at this code/)).toBeVisible();
  // 200 px square, with the key text still shown above it.
  const box = await tile.boundingBox();
  expect(box?.width).toBe(200);
  expect(box?.height).toBe(200);
  await expect(page.getByTestId('sync-key')).toHaveText(KEY_TEXT);

  // Settings loses focus: hidden again.
  await page.getByRole('tab', { name: 'Sets' }).click();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Show QR code' })).toBeVisible();
  await expect(tile).toHaveCount(0);

  // The app goes to the background: hidden again.
  await page.getByRole('button', { name: 'Show QR code' }).click();
  await expect(tile).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(tile).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show QR code' })).toBeVisible();
});
