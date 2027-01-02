import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

// The box symbols: off at first, switched on in Settings for every set, kept across a reload, shown
// on the tile and with the box name in the part detail.

const TILE = 'part-tile-32174|72'; // a Technic connector

async function openDarkGrays(page: Page): Promise<void> {
  await openSetCard(page, /^Bionicle Value Pack, 65415-1/);
  await page.getByRole('button', { name: /^Dark grays, \d+ left/ }).click();
  await expect(page.getByTestId(TILE)).toBeVisible();
}

test('the switch shows the box of each part on the tile and in the detail', async ({ page }) => {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await openDarkGrays(page);
  await expect(page.locator('[data-testid^="box-symbol-"]')).toHaveCount(0);

  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: 'Show box symbols' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();

  await page.goto('/');
  await openDarkGrays(page);
  const tile = page.getByTestId(TILE);
  await expect(tile.getByTestId('box-symbol-connectors').locator('svg')).toBeVisible();

  await tile.getByRole('button', { name: /, box Verbinder, details$/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('box-symbol-connectors')).toBeVisible();
  await expect(dialog.getByText('Verbinder', { exact: true })).toBeVisible();
});

for (const width of [320, 390, 1180]) {
  test(`the symbol fits beside the picture at ${width} px`, async ({ page }, info) => {
    await page.addInitScript(() => localStorage.setItem('rummage.boxSymbols', '1'));
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
    await openDarkGrays(page);

    const tile = (await page.getByTestId(TILE).boundingBox())!;
    const symbol = (await page
      .getByTestId(TILE)
      .getByTestId(/^box-symbol-/)
      .boundingBox())!;
    expect(symbol.width).toBe(48);
    expect(symbol.x).toBeGreaterThan(tile.x + 50);
    expect(symbol.x + symbol.width).toBeLessThanOrEqual(tile.x + tile.width);
    await info.attach('pile', { body: await page.screenshot(), contentType: 'image/png' });
    await page.screenshot({ path: info.outputPath(`pile-${width}.png`) });
  });
}
