import { expect, test, type Page } from '@playwright/test';

import {
  addSetFromSearch,
  injectWriteFailure,
  openSetCard,
  readStoredCount,
  setFailingPart,
} from './helpers';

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

test('a stepper tap on the tile never opens the detail', async ({ page }) => {
  await openDarkGrays(page);

  await page
    .getByTestId(TILE)
    .getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ })
    .click();
  await expect(page.getByTestId(TILE).getByText('1 / 12', { exact: true })).toBeVisible();
  await expect.poll(() => readStoredCount(page, SET, PART, COLOR)).toBe(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // And the body never counts: opening and closing leaves the stored count where it was.
  await tileBody(page).click();
  await expect(page.getByRole('dialog', { name: NAME })).toBeVisible();
  await page.getByRole('button', { name: 'Close part details' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await readStoredCount(page, SET, PART, COLOR)).toBe(1);
});

test('the detail closes with Escape and the scrim and gives focus back', async ({ page }) => {
  await openDarkGrays(page);

  await tileBody(page).click();
  const dialog = page.getByRole('dialog', { name: NAME });
  await expect(dialog).toBeVisible();
  // Focus moves to the part name on open.
  await expect(dialog.getByRole('heading', { name: NAME })).toBeFocused();

  // Retried: react-native-web registers the Modal's Escape listener one effect after it shows the
  // Modal, so a key pressed in that instant is lost.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(tileBody(page)).toBeFocused();

  await tileBody(page).click();
  await expect(dialog).toBeVisible();
  await page.getByTestId('part-detail-scrim').click({ position: { x: 5, y: 5 } });
  await expect(dialog).toHaveCount(0);
  await expect(tileBody(page)).toBeFocused();
});

test('a failed save shows inside the detail', async ({ page }) => {
  await openDarkGrays(page);
  await injectWriteFailure(page);
  await setFailingPart(page, PART);

  await tileBody(page).click();
  const dialog = page.getByRole('dialog', { name: NAME });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ })
    .click();
  await expect(dialog.getByRole('button', { name: "Couldn't save. Tap to retry." })).toBeVisible();
  // The count on screen is the stored one again.
  await expect(dialog.getByText('0 / 12', { exact: true })).toBeVisible();
});

test('phone landscape keeps the picture small', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openDarkGrays(page);

  await tileBody(page).click();
  const dialog = page.getByRole('dialog', { name: NAME });
  await expect(dialog).toBeVisible();

  // 30% of 390 is 117, raised to the 120 floor.
  const box = await dialog.getByTestId('part-detail-picture').boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.height - 120)).toBeLessThanOrEqual(1);

  // The rest scrolls inside the dialog: the Stepper is reachable.
  const plus = dialog.getByRole('button', { name: /^Found one more Technic Axle Connector 2 x 3/ });
  await plus.scrollIntoViewIfNeeded();
  await plus.click();
  await expect(dialog.getByText('1 / 12', { exact: true })).toBeVisible();
});
