import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 06-02 (D-19, UI-SPEC Y11): the tile's body opens a part detail with a large picture, the
// part's facts in text and the same stepper; the tile's own stepper never opens it.

const SET = '65415-1';
const PART = '32174';
const COLOR = 72;
const TILE = `part-tile-${PART}|${COLOR}`;
const NAME = /^Technic Axle Connector 2 x 3/;

/** Adds Bionicle Value Pack, opens it and shows the Dark grays pile (part 32174 needs 12). */
async function openDarkGrays(page: Page): Promise<void> {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
  await page.getByRole('button', { name: /^Dark grays, \d+ left/ }).click();
  await expect(page.getByTestId(TILE)).toBeVisible();
}

function tileBody(page: Page) {
  return page.getByTestId(TILE).getByRole('button', { name: /, details$/ });
}

test('the tile body opens the part detail and its stepper counts', async ({ page }) => {
  await openDarkGrays(page);

  await tileBody(page).click();
  const dialog = page.getByRole('dialog', { name: NAME });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Part number', { exact: true })).toBeVisible();
  // The part number also shows large in the picture's place while there is no picture.
  await expect(dialog.getByText(PART, { exact: true }).last()).toBeVisible();
  await expect(dialog.getByText('Colour', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Dark Bluish Gray', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Technic Connectors', { exact: true })).toBeVisible();
  await expect(dialog.getByText('0 / 12', { exact: true })).toBeVisible();

  await dialog
    .getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ })
    .click();
  await expect(dialog.getByText('1 / 12', { exact: true })).toBeVisible();
  await expect.poll(() => readStoredCount(page, SET, PART, COLOR)).toBe(1);

  await dialog.getByRole('button', { name: 'Close part details' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId(TILE).getByText('1 / 12', { exact: true })).toBeVisible();
});
