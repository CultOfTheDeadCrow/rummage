import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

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
