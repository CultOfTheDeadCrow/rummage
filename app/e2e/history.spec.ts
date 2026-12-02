import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 03-05: the "Recent changes" sheet (D-05 to D-07): the steps of a set, newest first, each with
// Undo, stored on the device so they survive a reload. Plan 06-03 (D-16, D-17): Undo removes the step
// it undoes instead of adding an entry, and older steps are reached with "Show older".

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

const BIONICLE = /^Bionicle Value Pack/;
const BIONICLE_CARD = /^Bionicle Value Pack, 65415-1/;

async function openBionicle(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);
  await openSetCard(page, BIONICLE_CARD);
}

/** Every row of the `change_log` store of the `rummage` database, read straight from IndexedDB. */
async function readChangeLog(page: Page): Promise<{ kind: string }[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rummage');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<{ kind: string }[]>((resolve, reject) => {
        const request = db.transaction('change_log').objectStore('change_log').getAll();
        request.onsuccess = () => resolve(request.result as { kind: string }[]);
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}

/** The accessible labels of the Undo buttons, top to bottom: one per row, naming the entry. */
async function undoLabels(page: Page): Promise<(string | null)[]> {
  return page
    .getByRole('button', { name: /^Undo: / })
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')));
}

test('the sheet lists the last taps, Undo removes the step, and the list survives a reload', async ({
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

  // Undo the fill: the opposite delta is applied and the fill's row leaves the list (D-16).
  await page
    .getByRole('button', { name: `Undo: Filled 0→20 ${ROUND} · Black`, exact: true })
    .click();
  await expect
    .poll(() => undoLabels(page))
    .toEqual(['Undo: +1 Brick 1 x 2 · Black', 'Undo: +1 Brick 1 x 2 · Black']);
  await expect(page.getByTestId('part-tile-3062b|0')).toContainText('0 / 20');

  // Wait for the stored undo, reload: the two rows are still there, read from storage.
  await expect.poll(() => readStoredCount(page, '4535-1', '3062b', 0)).toBe(0);
  await page.reload();
  await historyButton(page).click();
  await expect.poll(() => undoLabels(page)).toHaveLength(2);

  // Escape closes the sheet; so does the Close button.
  await page.keyboard.press('Escape');
  await expect(sheetTitle(page)).toHaveCount(0);
  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await page.getByRole('button', { name: 'Close recent changes', exact: true }).click();
  await expect(sheetTitle(page)).toHaveCount(0);
});

test('undo removes the step and adds none', async ({ page }) => {
  await openBionicle(page);

  // Dark Bluish Gray is the biggest pile (22 left), so it opens first.
  const plus = page.getByRole('button', {
    name: 'Found one more Technic Axle Connector 2 x 3 with Ball Socket, Open Sides, Dark Bluish Gray',
    exact: true,
  });
  await expect(plus).toBeVisible();
  await plus.click();
  await plus.click();
  await expect.poll(() => readStoredCount(page, '65415-1', '32174', 72)).toBe(2);

  await historyButton(page).click();
  await expect.poll(() => undoLabels(page)).toHaveLength(2);

  // Undo the newest row: one row is left, one step less is stored, and nothing new was written.
  await page
    .getByRole('button', { name: /^Undo: / })
    .first()
    .click();
  await expect.poll(() => undoLabels(page)).toHaveLength(1);
  await expect.poll(() => readStoredCount(page, '65415-1', '32174', 72)).toBe(1);

  await page.getByRole('button', { name: 'Close recent changes', exact: true }).click();
  await expect(sheetTitle(page)).toHaveCount(0);
  await historyButton(page).click();
  await expect.poll(() => undoLabels(page)).toHaveLength(1);

  const log = await readChangeLog(page);
  expect(log).toHaveLength(1);
  expect(log.some((row) => row.kind === 'undo')).toBe(false);
});

test('a set with no changes says so', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await openSetCard(page, /^Racing Leopard, 1403-1/);

  await historyButton(page).click();
  await expect(sheetTitle(page)).toBeVisible();
  await expect(page.getByText('No changes yet.', { exact: true })).toBeVisible();
  await expect(page.getByText('History stays on this device.')).toHaveCount(0);
});

test('twelve taps show the newest ten rows, Show older and the footnote', async ({ page }) => {
  await openExpress(page);

  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  for (let i = 0; i < 12; i++) await plus.click({ noWaitAfter: true });
  await expect.poll(() => readStoredCount(page, '4535-1', '3004', 0)).toBe(12);

  await historyButton(page).click();
  await expect(page.getByText('History stays on this device.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo: / })).toHaveCount(10);
  await expect(page.getByRole('button', { name: 'Show older changes', exact: true })).toBeVisible();
});

test('every step is reachable with Show older', async ({ page }) => {
  await openBionicle(page);

  // 25 steps across three parts of the Dark Bluish Gray pile, none of them completing a part (a
  // finished tile would move into the Found section). Entry 1 is the first + on 32174.
  const connector = page.getByTestId('part-tile-32174|72');
  const limb = page.getByTestId('part-tile-47300|72');
  const head = page.getByTestId('part-tile-32553|72');
  await expect(connector).toBeVisible();
  const tap = async (tile: typeof connector, label: RegExp, times: number) => {
    const button = tile.getByRole('button', { name: label });
    for (let i = 0; i < times; i++) await button.click({ noWaitAfter: true });
  };
  await tap(connector, /^Found one more /, 11);
  await tap(limb, /^Found one more /, 7);
  await tap(head, /^Found one more /, 1);
  await tap(connector, /^One fewer /, 3);
  await tap(connector, /^Found one more /, 3);
  await expect.poll(() => readStoredCount(page, '65415-1', '32174', 72)).toBe(11);
  await expect.poll(() => readStoredCount(page, '65415-1', '47300', 72)).toBe(7);

  await historyButton(page).click();
  const undoRows = page.getByRole('button', { name: /^Undo: / });
  await expect(undoRows).toHaveCount(10);
  const older = page.getByRole('button', { name: /^Show (10 )?older changes$/ });
  await expect(older).toHaveAccessibleName('Show 10 older changes');

  await older.click();
  await expect(undoRows).toHaveCount(20);
  await expect(older).toHaveAccessibleName('Show older changes'); // 5 left, fewer than 10
  await expect(older).toBeFocused(); // focus stays on the button

  await older.click();
  await expect(undoRows).toHaveCount(25);
  await expect(older).toHaveCount(0);
  await expect(page.getByText('History stays on this device.')).toBeVisible();

  // Undo the oldest step (the first + on 32174): its row goes and the stored count drops by 1.
  await undoRows.last().click();
  await expect(undoRows).toHaveCount(24);
  await expect.poll(() => readStoredCount(page, '65415-1', '32174', 72)).toBe(10);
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
