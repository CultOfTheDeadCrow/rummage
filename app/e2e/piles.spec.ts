import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

// Plan 03-04: moving between piles. The rail of family chips, the footer's Next button and the pile
// the set reopens on (SORT-02, SORT-03, SORT-07). Racing Leopard (1403-1) has one part in each of
// Yellows and tans (sortOrder 3), Blues (5) and Blacks (11), so its rail starts as [Yellows and
// tans, Blues, Blacks] and it opens on Yellows and tans.

const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';
const BLUES_PART = 'Duplo Brick 1 x 2 x 2 with Checkered Flag Print';
const BLACKS_PART = 'Duplo Car with Yellow Wheels and Eyes, with Leopard Face Print';

async function openRacingLeopard(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);
}

/** The pile (family id) stored on the set row in IndexedDB, read straight from the `rummage` database. */
async function readStoredCurrentPile(page: Page, setNum: string): Promise<string | null> {
  return page.evaluate(async (set) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rummage');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const row = await new Promise<{ currentPile: string | null } | undefined>(
        (resolve, reject) => {
          const request = db.transaction('sets').objectStore('sets').get(set);
          request.onsuccess = () => resolve(request.result as { currentPile: string | null });
          request.onerror = () => reject(request.error);
        },
      );
      return row ? row.currentPile : null;
    } finally {
      db.close();
    }
  }, setNum);
}

test('the rail lists the piles, Next and a chip change the pile, and the set reopens on it', async ({
  page,
}) => {
  await openRacingLeopard(page);

  // One chip per family, unfinished piles by family order; the first is the selected one.
  const chips = page.locator('[aria-pressed]');
  await expect(chips).toHaveCount(3);
  await expect(chips.nth(0)).toHaveAttribute('aria-label', 'Yellows and tans, 1 left');
  await expect(chips.nth(1)).toHaveAttribute('aria-label', 'Blues, 1 left');
  await expect(chips.nth(2)).toHaveAttribute('aria-label', 'Blacks, 1 left');
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }),
  ).toBeVisible();

  await expect(page.getByText('1 left in yellows and tans', { exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next: Blues', exact: true });
  await expect(next).toBeVisible();

  // Next selects the next pile with parts left and shows its tile.
  await next.click();
  await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  await expect(page.getByText(BLUES_PART, { exact: true })).toBeVisible();
  await expect(page.getByText('1 left in blues', { exact: true })).toBeVisible();

  // Finding a part makes the Sets card name a pile (a set with nothing found says "Not started").
  await page
    .getByRole('button', { name: `Found one more ${BLUES_PART}, Blue`, exact: true })
    .click();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();

  // A chip selects its pile directly.
  await page.getByRole('button', { name: 'Blacks, 1 left', exact: true }).click();
  await expect(page.getByText(BLACKS_PART, { exact: true })).toBeVisible();
  await expect(page.getByText('1 left in blacks', { exact: true })).toBeVisible();
  await expect.poll(() => readStoredCurrentPile(page, '1403-1')).toBe('blacks');

  // The Sets card names the pile last viewed, and the set reopens on it.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByText('Sorting blacks · 1 left', { exact: true })).toBeVisible();
  await openSetCard(page, /^Racing Leopard, 1403-1/);
  await expect(page.getByText(BLACKS_PART, { exact: true })).toBeVisible();
  await expect(page.locator('[aria-pressed="true"]')).toHaveAttribute(
    'aria-label',
    'Blacks, 1 left',
  );
});

test('a finished pile stays on screen and says so; Next ends as "Last pile" and "All piles done"', async ({
  page,
}) => {
  // Narrower than the side-rail width, so the footer's full-width button can be measured.
  await page.setViewportSize({ width: 600, height: 900 });
  await openRacingLeopard(page);

  const chips = page.locator('[aria-pressed]');
  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();

  // The pile is done: the banner, the footer title and a full-width Next button. Nothing jumps away.
  await expect(page.getByText('Yellows and tans done', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Everything in this pile is found. Tap Next for the next pile.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText('Nothing left in yellows and tans', { exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: 'Next: Blues', exact: true });
  const nextBox = await next.boundingBox();
  expect(nextBox?.width ?? 0).toBeGreaterThan(600 * 0.58);

  // The chip says Done, keeps its place (first) and stays the selected one; no other pile is selected.
  await expect(chips.nth(0)).toHaveAttribute('aria-label', 'Yellows and tans, done');
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
  // Wait past the move timer: still on the same pile.
  await page.waitForTimeout(1500);
  await expect(page.getByText('Yellows and tans done', { exact: true })).toBeVisible();
  await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'true');

  // Blues through Next, then Blacks through Next: with nothing else left, Next is "Last pile".
  await next.click();
  await page
    .getByRole('button', { name: `Found one more ${BLUES_PART}, Blue`, exact: true })
    .click();
  await expect(page.getByText('Blues done', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next: Blacks', exact: true }).click();
  await expect(page.getByText(BLACKS_PART, { exact: true })).toBeVisible();
  const last = page.getByRole('button', { name: 'Last pile', exact: true });
  await expect(last).toBeVisible();
  await expect(last).toBeDisabled();

  // Everything found: "All piles done", disabled; still on Blacks.
  await page
    .getByRole('button', { name: `Found one more ${BLACKS_PART}, Black`, exact: true })
    .click();
  const all = page.getByRole('button', { name: 'All piles done', exact: true });
  await expect(all).toBeVisible();
  await expect(all).toBeDisabled();
  await expect(page.getByText('Blacks done', { exact: true })).toBeVisible();
  await expect(page.getByText('1403-1 · All parts found', { exact: true })).toBeVisible();
});

test('the rail is a side column from 1000 px wide and a scroller below, switching live', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await openRacingLeopard(page);
  const chips = page.locator('[aria-pressed]');
  await expect(chips).toHaveCount(3);

  const boxes = async () => {
    const result = [];
    for (let i = 0; i < 3; i++) {
      const box = await chips.nth(i).boundingBox();
      if (!box) throw new Error('A chip has no box');
      result.push(box);
    }
    return result;
  };

  // Wide: one x position, rising y.
  const side = await boxes();
  expect(side[1].x).toBeCloseTo(side[0].x, 0);
  expect(side[2].x).toBeCloseTo(side[0].x, 0);
  expect(side[1].y).toBeGreaterThan(side[0].y);
  expect(side[2].y).toBeGreaterThan(side[1].y);

  // The boundary: 1000 px is still the side column.
  await page.setViewportSize({ width: 1000, height: 820 });
  await expect
    .poll(async () => {
      const b = await boxes();
      return b[1].y > b[0].y && Math.abs(b[1].x - b[0].x) < 1;
    })
    .toBe(true);

  // 999 px: one y position, rising x, switched without a reload.
  await page.setViewportSize({ width: 999, height: 820 });
  await expect
    .poll(async () => {
      const b = await boxes();
      return b[1].x > b[0].x && Math.abs(b[1].y - b[0].y) < 1;
    })
    .toBe(true);
  const top = await boxes();
  expect(top[2].x).toBeGreaterThan(top[1].x);
  expect(top[2].y).toBeCloseTo(top[0].y, 0);
});

// Plan 06-06 (D-18): the sort menu orders the rail. Bionicle Value Pack (65415-1) has six piles:
// Dark grays 22 left (family order 10), Blues 16 (5), Blacks 6 (11), Greens 4 (4), Metallic and
// special 4 (13) and Transparent 2 (12). It opens on Dark grays, the pile with the most left.

async function openBionicle(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
  await expect(page.locator('[aria-pressed]')).toHaveCount(6);
}

/** The accessible names of the rail chips, in rail order. */
async function railNames(page: Page): Promise<string[]> {
  return page
    .locator('[aria-pressed]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label') ?? ''));
}

async function chooseOrder(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitemradio', { name: label, exact: true }).click();
}

const CATALOG_ORDER = [
  'Greens, 4 left',
  'Blues, 16 left',
  'Dark grays, 22 left',
  'Blacks, 6 left',
  'Transparent, 2 left',
  'Metallic and special, 4 left',
];

const FEWEST_FIRST = [
  'Transparent, 2 left',
  'Greens, 4 left',
  'Metallic and special, 4 left',
  'Blacks, 6 left',
  'Blues, 16 left',
  'Dark grays, 22 left',
];

test('Fewest left first orders the rail and Next pile and is remembered for the set', async ({
  page,
}) => {
  await openBionicle(page);

  // The default is the catalog order.
  expect(await railNames(page)).toEqual(CATALOG_ORDER);

  await chooseOrder(page, 'Fewest left first');
  await expect.poll(() => railNames(page)).toEqual(FEWEST_FIRST);

  // The selected pile did not change, and Next follows the new order (wrapping from the last chip).
  await expect(page.locator('[aria-pressed="true"]')).toHaveAttribute(
    'aria-label',
    'Dark grays, 22 left',
  );
  await expect(page.getByRole('button', { name: 'Next: Transparent', exact: true })).toBeVisible();

  // Leave to the Sets tab and reopen: the menu still shows the order and the rail keeps it.
  await page.getByRole('button', { name: 'Back' }).click();
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
  await expect.poll(() => railNames(page)).toEqual(FEWEST_FIRST);
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(
    page.getByRole('menuitemradio', { name: 'Fewest left first', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
});

test('the sort menu reads as radios and keeps focus rules', async ({ page }) => {
  await openBionicle(page);
  const trigger = page.getByRole('button', { name: 'More actions' });
  const radios = page.getByRole('menuitemradio');

  // The heading, four radios with exactly one checked, then Remove set; focus starts on the first row.
  await trigger.click();
  await expect(page.getByText('Sort piles', { exact: true })).toBeVisible();
  await expect(radios).toHaveCount(4);
  await expect(page.locator('[role="menuitemradio"][aria-checked="true"]')).toHaveCount(1);
  await expect(
    page.getByRole('menuitemradio', { name: 'Catalog order', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('menuitem', { name: 'Remove set', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitemradio', { name: 'Most left first' })).toBeFocused();

  // Choosing A to Z closes the menu, puts focus back on the trigger and orders the chips by name.
  await page.getByRole('menuitemradio', { name: 'A to Z', exact: true }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect
    .poll(() => railNames(page))
    .toEqual([
      'Blacks, 6 left',
      'Blues, 16 left',
      'Dark grays, 22 left',
      'Greens, 4 left',
      'Metallic and special, 4 left',
      'Transparent, 2 left',
    ]);

  // A finished pile comes last in every order: finish Transparent, then ask for Fewest left first,
  // which would otherwise list it first. The chip keeps its place until the order is chosen again.
  await page.getByRole('button', { name: 'Transparent, 2 left', exact: true }).click();
  await page.getByRole('button', { name: /^Found one more .*Trans-Red$/ }).click();
  await page.getByRole('button', { name: /^Found one more .*Trans-Neon Orange$/ }).click();
  await expect(page.locator('[aria-pressed="true"]')).toHaveAttribute(
    'aria-label',
    'Transparent, done',
  );
  await chooseOrder(page, 'Fewest left first');
  await expect
    .poll(() => railNames(page))
    .toEqual([
      'Greens, 4 left',
      'Metallic and special, 4 left',
      'Blacks, 6 left',
      'Blues, 16 left',
      'Dark grays, 22 left',
      'Transparent, done',
    ]);
  // The selected pile is still Transparent.
  await expect(page.locator('[aria-pressed="true"]')).toHaveAttribute(
    'aria-label',
    'Transparent, done',
  );
});

test('a failed save keeps the chosen order', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => warnings.push(message.text()));
  await openBionicle(page);

  // Every write to the ui_state store now throws, as a full disk does.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (this.name === 'ui_state')
        throw new DOMException('The disk is full.', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });

  await chooseOrder(page, 'Most left first');
  await expect
    .poll(() => railNames(page))
    .toEqual([
      'Dark grays, 22 left',
      'Blues, 16 left',
      'Blacks, 6 left',
      'Greens, 4 left',
      'Metallic and special, 4 left',
      'Transparent, 2 left',
    ]);

  // No banner; the failure is only logged; the order stays applied for the session.
  await expect
    .poll(() => warnings.some((w) => w.includes('Could not store the pile order')))
    .toBe(true);
  await expect(page.getByText("Couldn't save. Tap to retry.")).toHaveCount(0);
  await page.getByRole('button', { name: 'More actions' }).click();
  await expect(
    page.getByRole('menuitemradio', { name: 'Most left first', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
});
