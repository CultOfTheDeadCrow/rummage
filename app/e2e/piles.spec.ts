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
