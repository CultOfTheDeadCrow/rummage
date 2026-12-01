import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 05-02 (SETS-05, D-06 to D-08): remove a set from the "More actions" menu, with a confirm
// dialog that names the set and the counts that will be lost; a removed set can be added again
// from scratch. Racing Leopard (1403-1) has three parts of one each.

const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';
const EMPTY_SETS = 'No sets yet. Add one to start sorting.';
const TITLE = 'Remove 1403-1 Racing Leopard?';

async function openRacingLeopard(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);
}

function moreActions(page: Page) {
  return page.getByRole('button', { name: 'More actions', exact: true });
}

async function openRemoveDialog(page: Page): Promise<void> {
  await moreActions(page).click();
  await page.getByRole('menuitem', { name: 'Remove set', exact: true }).click();
  await expect(page.getByRole('heading', { name: TITLE, level: 2 })).toBeVisible();
}

test('remove a set from the More actions menu: it is gone from the list, after a reload and at its URL', async ({
  page,
}) => {
  await openRacingLeopard(page);
  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);

  await openRemoveDialog(page);
  await expect(
    page.getByText(
      "Your found counts (1 of 3) will be deleted from this device. This can't be undone.",
      { exact: true },
    ),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Remove set', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(EMPTY_SETS, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(EMPTY_SETS, { exact: true })).toBeVisible();

  await page.goto('/set/1403-1');
  await expect(page.getByText("This set isn't on this device.", { exact: true })).toBeVisible();
});

test('a removed set can be added again and starts from zero', async ({ page }) => {
  await openRacingLeopard(page);
  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);

  await openRemoveDialog(page);
  await page.getByRole('button', { name: 'Remove set', exact: true }).click();
  await expect(page.getByText(EMPTY_SETS, { exact: true })).toBeVisible();

  // The Add set screen no longer shows it as added.
  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill('leopard');
  const row = page.getByRole('button', { name: /^Racing Leopard/ });
  await expect(row).toBeVisible();
  await expect(page.getByText('Added', { exact: true })).toHaveCount(0);

  await row.click();
  await openSetCard(page, /^Racing Leopard, 1403-1/);
  await expect(
    page.getByText('1403-1 · 3 parts still to find', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole('progressbar', { name: '0 percent found' }).first()).toBeVisible();
});
