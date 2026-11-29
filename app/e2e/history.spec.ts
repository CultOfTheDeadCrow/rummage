import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 03-05: the "Recent changes" sheet (D-05 to D-07): the last 10 steps of a set, newest first,
// each with Undo, stored on the device so they survive a reload.

const ROUND = 'Brick Round 1 x 1 Open Stud';

async function openExpress(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);
}

function historyButton(page: Page) {
  return page.getByRole('button', { name: 'Recent changes', exact: true });
}

function sheetTitle(page: Page) {
  return page.getByRole('heading', { name: 'Recent changes', level: 2 });
}

/** The accessible labels of the Undo buttons, top to bottom: one per row, naming the entry. */
async function undoLabels(page: Page): Promise<(string | null)[]> {
  return page
    .getByRole('button', { name: /^Undo: / })
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')));
}

test('the sheet lists the last taps, Undo adds an entry, and the list survives a reload', async ({
  page,
}) => {
  await openExpress(page);

  // Two single steps and a fill. The Blacks pile opens first; Brick 1 x 2 needs 29, the round brick 20.
  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  await plus.click();
  await plus.click();
  await expect.poll(() => readStoredCount(page, '4535-1', '3004', 0)).toBe(2);
  await page
    .getByRole('button', { name: `Mark all 20 ${ROUND}, Black found`, exact: true })
    .click();
  await expect.poll(() => readStoredCount(page, '4535-1', '3062b', 0)).toBe(20);

  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await expect
    .poll(() => undoLabels(page))
    .toEqual([
      `Undo: Filled 0→20 ${ROUND} · Black`,
      'Undo: +1 Brick 1 x 2 · Black',
      'Undo: +1 Brick 1 x 2 · Black',
    ]);
  await expect(page.getByText('Just now', { exact: true })).toHaveCount(3);

  // Undo the fill: the opposite delta is applied and recorded as a new top row.
  await page
    .getByRole('button', { name: `Undo: Filled 0→20 ${ROUND} · Black`, exact: true })
    .click();
  await expect
    .poll(() => undoLabels(page))
    .toEqual([
      `Undo: −20 ${ROUND} · Black`,
      `Undo: Filled 0→20 ${ROUND} · Black`,
      'Undo: +1 Brick 1 x 2 · Black',
      'Undo: +1 Brick 1 x 2 · Black',
    ]);
  await expect(page.getByTestId('part-tile-3062b|0')).toContainText('0 / 20');

  // Wait for the stored undo, reload: the four rows are still there, read from storage.
  await expect.poll(() => readStoredCount(page, '4535-1', '3062b', 0)).toBe(0);
  await page.reload();
  await historyButton(page).click();
  await expect.poll(() => undoLabels(page)).toHaveLength(4);
  expect((await undoLabels(page))[0]).toBe(`Undo: −20 ${ROUND} · Black`);

  // Escape closes the sheet; so does the Close button.
  await page.keyboard.press('Escape');
  await expect(sheetTitle(page)).toHaveCount(0);
  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await page.getByRole('button', { name: 'Close recent changes', exact: true }).click();
  await expect(sheetTitle(page)).toHaveCount(0);
});

test('a set with no changes says so', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);

  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await expect(page.getByText('No changes yet.', { exact: true })).toBeVisible();
  await expect(page.getByText('Showing the last 10 changes for this set.')).toHaveCount(0);
});

test('twelve taps show the newest ten rows and the footnote', async ({ page }) => {
  await openExpress(page);

  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  for (let i = 0; i < 12; i++) await plus.click({ noWaitAfter: true });
  await expect.poll(() => readStoredCount(page, '4535-1', '3004', 0)).toBe(12);

  await historyButton(page).click();
  await expect(page.getByText('Showing the last 10 changes for this set.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo: / })).toHaveCount(10);
});

test('focus moves to the sheet title on open and back to the history button on close', async ({
  page,
}) => {
  await openExpress(page);

  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeFocused();

  await page.getByRole('button', { name: 'Close recent changes', exact: true }).click();
  await expect(sheetTitle(page)).toHaveCount(0);
  await expect(historyButton(page)).toBeFocused();

  // The system back gesture is Escape on the web; focus returns the same way.
  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheetTitle(page)).toHaveCount(0);
  await expect(historyButton(page)).toBeFocused();

  // A tap on the scrim closes it too.
  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await page.getByTestId('recent-changes-scrim').click({ position: { x: 20, y: 20 } });
  await expect(sheetTitle(page)).toHaveCount(0);
});
