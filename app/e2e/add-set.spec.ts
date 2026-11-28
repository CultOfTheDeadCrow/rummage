import { expect, test } from '@playwright/test';

test('search, add Racing Leopard and see it on the Sets tab', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add set' }).click();

  // RESEARCH A2: the fullScreenModal presentation covers the tab bar, so 'modal' is not needed.
  await expect(page.getByRole('tab', { name: 'Sets' })).toBeHidden();

  const field = page.getByLabel('Search sets');
  await expect(field).toBeFocused();
  await field.fill('leopard');
  await page.getByRole('button', { name: /^Racing Leopard/ }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Racing Leopard', { exact: true })).toBeVisible();
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();
});
