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

function dialog(page: Page) {
  return page.getByRole('alertdialog');
}

async function openRemoveDialog(page: Page): Promise<void> {
  await moreActions(page).click();
  await page.getByRole('menuitem', { name: 'Remove set', exact: true }).click();
  await expect(page.getByRole('heading', { name: TITLE, level: 2 })).toBeVisible();
  // react-native-web gives the Modal its dialog role, and its Escape handling, only once the 250 ms
  // fade-in has ended.
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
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

test('a set with nothing found shows the shorter body', async ({ page }) => {
  await openRacingLeopard(page);
  await openRemoveDialog(page);
  await expect(
    page.getByText("This set will be removed from this device. This can't be undone.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(/found counts/)).toHaveCount(0);
});

test('the dialog opens on Cancel, Escape closes it and focus returns to More actions', async ({
  page,
}) => {
  await openRacingLeopard(page);
  await openRemoveDialog(page);
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();

  // Retried: react-native-web registers the Modal's Escape listener one effect after it sets the
  // dialog role, so a key pressed in that instant is lost.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(moreActions(page)).toBeFocused();

  // Cancel returns focus to the trigger as well, and nothing was removed.
  await openRemoveDialog(page);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(moreActions(page)).toBeFocused();
  await expect(page).toHaveURL(/\/set\/1403-1$/);
});

test('the menu: roles, one item, Escape and an outside click close it without action', async ({
  page,
}) => {
  await openRacingLeopard(page);
  const trigger = moreActions(page);
  await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem')).toHaveCount(1);
  await expect(page.getByRole('menuitem', { name: 'Remove set', exact: true })).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.mouse.click(40, 400);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/set\/1403-1$/);
});

test('at 320 px wide Back, Recent changes, More actions and the ring each keep 44 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openRacingLeopard(page);

  const back = page.getByRole('button', { name: 'Back to sets', exact: true });
  const history = page.getByRole('button', { name: 'Recent changes', exact: true });
  const more = moreActions(page);
  const ring = page.getByRole('progressbar', { name: '0 percent found' }).first();
  for (const control of [back, history, more, ring]) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
  }
});
