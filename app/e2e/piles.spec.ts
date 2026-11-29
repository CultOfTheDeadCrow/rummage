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
