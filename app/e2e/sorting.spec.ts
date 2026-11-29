import { expect, test } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 03-02: the first pile of a set as tiles, a tap on + stored at once and still there after a
// reload (SORT-05, the core value: fast and never loses a count).

const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';

test('a tap on + fills the only part of the first pile and survives a reload', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);

  // Racing Leopard opens on Yellows and tans, whose only part is the helmet figure.
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
  const plus = page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true });
  await expect(plus).toBeVisible();
  await plus.click();

  await expect(page.getByText('1 / 1', { exact: true })).toBeVisible();
  await expect(page.getByText('All found', { exact: true })).toBeVisible();
  await expect(page.getByText('1403-1 · 2 parts still to find', { exact: true })).toBeVisible();

  // Wait for the background write, then reload. With no remembered pile yet (plan 03-04) the screen
  // opens on the pile with the most parts left, so the finished Yellows and tans pile no longer
  // shows: the stored count and the sub line prove the tap survived.
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
  await page.reload();
  await expect(page.getByText('1403-1 · 2 parts still to find', { exact: true })).toBeVisible();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
});

test('ten fast clicks on + are ten stored steps', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);

  // The Blacks pile opens first (392 left); Brick 1 x 2 in Black (29 needed) is its first tile.
  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  // No waiting between clicks: the count must follow every one of them.
  for (let i = 0; i < 10; i++) await plus.click({ noWaitAfter: true });
  await expect(page.getByText('10 / 29', { exact: true })).toBeVisible();

  // The tap shows at once; the writes follow in the background. Wait for all ten, then reload.
  await expect.poll(() => readStoredCount(page, '4535-1', '3004', 0)).toBe(10);
  await page.reload();
  await expect(page.getByText('10 / 29', { exact: true })).toBeVisible();
});
