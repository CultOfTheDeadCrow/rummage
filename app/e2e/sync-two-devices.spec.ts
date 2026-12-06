import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type Route,
} from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';
import { createFakeSyncServer, installSyncFake, type FakeSyncServer } from './syncFake';

// SYNC-06, SYNC-08, SYNC-12 and D-14, D-15 (plan 06-14): two browser contexts on one shared fake
// server stand for an iPhone and an iPad on one key. The open set follows the other device live, a
// merge leaves one "Synced from another device" line, and a tap is never reverted by a merge.

const SET = '65415-1';
const CARD = /^Bionicle Value Pack, 65415-1/;
const CONNECTOR_TILE = 'part-tile-32174|72';
const CONNECTOR_PLUS =
  'Found one more Technic Axle Connector 2 x 3 with Ball Socket, Open Sides, Dark Bluish Gray';

/** Pretends the app went to the background or came back: sets document.visibilityState and fires the event. */
async function setVisibility(page: Page, state: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((next) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

interface Device {
  context: BrowserContext;
  page: Page;
}

async function newDevice(browser: Browser, server: FakeSyncServer): Promise<Device> {
  const context = await browser.newContext();
  await installSyncFake(context, server);
  const page = await context.newPage();
  return { context, page };
}

const putsOf = (server: FakeSyncServer) => server.requests.filter((r) => r.method === 'PUT');

const BLACK_TILE = 'part-tile-32062|0';
const BLACK_PLUS = 'Found one more Technic Axle 2 Notched, Black';

/** The count text of the black axle tile (Blacks pile), for example "1 / 2". */
function blackCount(page: Page) {
  return page.getByTestId(BLACK_TILE).getByTestId('stepper-count');
}

/** The chip of a pile in the rail, pressed or not. */
function pileChip(page: Page, name: RegExp, pressed?: boolean) {
  return page.getByRole('button', { name, ...(pressed === undefined ? {} : { pressed }) });
}

/** The count text of the connector tile on a page, for example "2 / 12". */
function connectorCount(page: Page) {
  return page.getByTestId(CONNECTOR_TILE).getByTestId('stepper-count');
}

/**
 * Device A adds the set and syncs it, device B comes up empty and resumes so the set restores on it,
 * then both open the set (the Dark grays pile is the biggest, so it is the one that opens).
 */
async function bothOpenTheSet(a: Device, b: Device, server: FakeSyncServer): Promise<void> {
  await a.page.goto('/');
  await addSetFromSearch(a.page, '65415', /^Bionicle Value Pack/);
  await expect(a.page.getByRole('button', { name: CARD })).toBeVisible();
  await expect.poll(() => putsOf(server).length, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect
    .poll(() => putsOf(server).some((r) => (r.body ?? '').includes(`"${SET}"`)), {
      timeout: 15_000,
    })
    .toBe(true);

  await b.page.goto('/');
  await setVisibility(b.page, 'visible');
  await expect(b.page.getByRole('button', { name: CARD })).toBeVisible({ timeout: 20_000 });

  await openSetCard(a.page, CARD);
  await openSetCard(b.page, CARD);
  await expect(connectorCount(a.page)).toHaveText('0 / 12');
  await expect(connectorCount(b.page)).toHaveText('0 / 12');
}

/** Taps + on the connector part `times` times and waits until the count is stored. */
async function tapConnector(page: Page, times: number, expected: number): Promise<void> {
  const plus = page.getByRole('button', { name: CONNECTOR_PLUS, exact: true });
  for (let i = 0; i < times; i++) await plus.click();
  await expect.poll(() => readStoredCount(page, SET, '32174', 72)).toBe(expected);
}

test('the open set updates live from the other device', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);

    // A counts two connectors and goes to the background, which pushes at once.
    await tapConnector(a.page, 2, 2);
    await setVisibility(a.page, 'hidden');
    await expect
      .poll(() => server.doc('shared')?.sets[SET]?.found, { timeout: 5000 })
      .toEqual([['32174', 72, 2]]);

    // B comes back to the front: its open set shows the counts with no reload.
    const marker = await b.page.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
      return true;
    });
    expect(marker).toBe(true);
    await setVisibility(b.page, 'visible');
    await expect(connectorCount(b.page)).toHaveText('2 / 12', { timeout: 5000 });
    expect(
      await b.page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true);
    await expect(b.page.getByText('Counts updated from another device.')).toHaveCount(1);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('a merge adds one Synced from another device line', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);
    const history = b.page.getByRole('button', { name: 'Recent changes', exact: true });
    const sheetTitle = b.page.getByRole('heading', { name: 'Recent changes', level: 2 });
    const close = b.page.getByRole('button', { name: 'Close recent changes', exact: true });

    await tapConnector(a.page, 2, 2);
    await setVisibility(a.page, 'hidden');
    await expect.poll(() => server.doc('shared')?.sets[SET]?.found).toEqual([['32174', 72, 2]]);
    await setVisibility(b.page, 'visible');
    await expect(connectorCount(b.page)).toHaveText('2 / 12', { timeout: 5000 });

    // The newest row says so, has no Undo button and no empty slot for one.
    await history.click();
    await expect(sheetTitle).toBeVisible();
    const lines = b.page.getByText('Synced from another device', { exact: true });
    await expect(lines).toHaveCount(1);
    const row = b.page.locator('[data-testid^="change-row-"]').first();
    await expect(row.getByText('Synced from another device', { exact: true })).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(0);
    await expect(b.page.getByRole('button', { name: /^Undo: / })).toHaveCount(0);
    await close.click();
    await expect(sheetTitle).toHaveCount(0);

    // A second remote change and a resume: still one such row at the top, not two.
    await tapConnector(a.page, 1, 3);
    await setVisibility(a.page, 'hidden');
    await expect.poll(() => server.doc('shared')?.sets[SET]?.found).toEqual([['32174', 72, 3]]);
    await setVisibility(b.page, 'visible');
    await expect(connectorCount(b.page)).toHaveText('3 / 12', { timeout: 5000 });
    await history.click();
    await expect(sheetTitle).toBeVisible();
    await expect(lines).toHaveCount(1);
    await expect(b.page.getByRole('button', { name: /^Undo: / })).toHaveCount(0);
    await close.click();
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('a local tap is never reverted by a merge', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);

    // A has changes B does not know yet.
    await tapConnector(a.page, 2, 2);
    await setVisibility(a.page, 'hidden');
    await expect.poll(() => server.doc('shared')?.sets[SET]?.found).toEqual([['32174', 72, 2]]);

    // B comes back and starts to sync; its request is held while B taps in the Blacks pile, so the
    // tap is made during the request and is not in what B uploaded.
    const held: Route[] = [];
    await b.page.route('**/api/v1/progress', async (route) => {
      if (route.request().method() === 'PUT') held.push(route);
      else await route.fallback();
    });
    await pileChip(b.page, /^Blacks, \d+ left/).click();
    await setVisibility(b.page, 'visible');
    await expect.poll(() => held.length, { timeout: 10_000 }).toBeGreaterThan(0);
    await b.page.getByRole('button', { name: BLACK_PLUS, exact: true }).click();
    await expect(blackCount(b.page)).toHaveText('1 / 2');
    await expect.poll(() => readStoredCount(b.page, SET, '32062', 0)).toBe(1);

    // The reply arrives with A's set, older than the tap: the tap stays, on screen and in storage.
    // The tile's text is sampled inside the page every 50 ms, so a slow test runner cannot skip over
    // a moment where the count dropped.
    await b.page.evaluate((testId) => {
      const w = window as unknown as { __samples: (string | null)[]; __sampler: number };
      w.__samples = [];
      w.__sampler = window.setInterval(() => {
        const node = document.querySelector(
          `[data-testid="${testId}"] [data-testid="stepper-count"]`,
        );
        w.__samples.push(node ? node.textContent : null);
      }, 50);
    }, BLACK_TILE);
    await Promise.all(held.splice(0).map((route) => route.fallback()));
    await b.page.waitForTimeout(3000);
    const seen = await b.page.evaluate(() => {
      const w = window as unknown as { __samples: (string | null)[]; __sampler: number };
      window.clearInterval(w.__sampler);
      return w.__samples;
    });
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.filter((text) => text !== '1 / 2' && text !== '2 / 2')).toEqual([]);
    expect(await readStoredCount(b.page, SET, '32062', 0)).toBeGreaterThanOrEqual(1);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('the selected pile does not move', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);
    await expect(pileChip(b.page, /^Dark grays, /, true)).toBeVisible();

    // A moves to the Blacks pile, counts there and goes to the background.
    await pileChip(a.page, /^Blacks, \d+ left/).click();
    await a.page.getByRole('button', { name: BLACK_PLUS, exact: true }).click();
    await expect.poll(() => readStoredCount(a.page, SET, '32062', 0)).toBe(1);
    await setVisibility(a.page, 'hidden');
    await expect.poll(() => server.doc('shared')?.sets[SET]?.found).toEqual([['32062', 0, 1]]);

    // B merges it: its Blacks chip counts one less, the chip that is selected on B stays Dark
    // grays, and the grid is still the Dark grays grid.
    await setVisibility(b.page, 'visible');
    await expect(pileChip(b.page, /^Blacks, 5 left/)).toBeVisible({ timeout: 5000 });
    await expect(pileChip(b.page, /^Dark grays, /, true)).toBeVisible();
    await expect(pileChip(b.page, /^Blacks, /, true)).toHaveCount(0);
    await expect(connectorCount(b.page)).toBeVisible();
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('both devices end with the same counts', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);

    // A counts a connector, B counts a black axle, one after the other.
    await tapConnector(a.page, 1, 1);
    await pileChip(b.page, /^Blacks, \d+ left/).click();
    await b.page.getByRole('button', { name: BLACK_PLUS, exact: true }).click();
    await expect.poll(() => readStoredCount(b.page, SET, '32062', 0)).toBe(1);

    // Both go to the background and come back, twice.
    for (let round = 0; round < 2; round++) {
      await setVisibility(a.page, 'hidden');
      await setVisibility(b.page, 'hidden');
      await expect.poll(() => putsOf(server).length).toBeGreaterThan(0);
      await setVisibility(a.page, 'visible');
      await setVisibility(b.page, 'visible');
      await a.page.waitForTimeout(800);
    }

    const counts = async (page: Page) => [
      await readStoredCount(page, SET, '32174', 72),
      await readStoredCount(page, SET, '32062', 0),
    ];
    await expect
      .poll(async () => JSON.stringify(await counts(a.page)), { timeout: 15_000 })
      .toBe(JSON.stringify(await counts(b.page)));
    const final = await counts(a.page);
    expect(final).toEqual(await counts(b.page));
    // One whole set entry won, never a mix that lost both taps.
    expect(final[0] === 1 || final[1] === 1).toBe(true);
  } finally {
    await a.context.close();
    await b.context.close();
  }
});

test('a set removed on another device closes here', async ({ browser }) => {
  const server = createFakeSyncServer({ shared: true });
  const a = await newDevice(browser, server);
  const b = await newDevice(browser, server);
  try {
    await bothOpenTheSet(a, b, server);

    // A removes the set (More actions, Remove set, confirm) and goes to the background.
    await a.page.getByRole('button', { name: 'More actions', exact: true }).click();
    await a.page.getByRole('menuitem', { name: 'Remove set', exact: true }).click();
    await expect(a.page.locator('[role="dialog"]')).toHaveCount(1);
    await a.page.getByRole('button', { name: 'Remove set', exact: true }).click();
    await expect(a.page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
    await setVisibility(a.page, 'hidden');
    await expect
      .poll(() => server.doc('shared')?.sets[SET]?.deletedAt ?? null, { timeout: 5000 })
      .not.toBeNull();

    // B resumes: the open set is replaced by the message and a Back control; nothing can be counted.
    await setVisibility(b.page, 'visible');
    await expect(
      b.page.getByText('This set was removed on another device.', { exact: true }),
    ).toBeVisible({ timeout: 5000 });
    await expect(b.page.getByRole('button', { name: /^Back/ })).toBeVisible();
    await expect(b.page.getByRole('button', { name: /^Found one more / })).toHaveCount(0);
    expect(await readStoredCount(b.page, SET, '32174', 72)).toBeNull();

    await b.page.getByRole('button', { name: /^Back/ }).click();
    await expect(b.page.getByText('No sets yet. Add one to start sorting.')).toBeVisible();
  } finally {
    await a.context.close();
    await b.context.close();
  }
});
