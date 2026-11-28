import { expect, test, type Page } from '@playwright/test';

async function addRacingLeopard(page: Page) {
  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill('leopard');
  await page.getByRole('button', { name: /^Racing Leopard/ }).click();
}

test('an empty Sets tab says so', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByText('No sets yet. Add one to start sorting.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add set' })).toBeVisible();
});

test('a stored set shows as a card with its part count, state line and ring', async ({ page }) => {
  await page.goto('/');
  await addRacingLeopard(page);

  await expect(page.getByText('Racing Leopard', { exact: true })).toBeVisible();
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();
  await expect(page.getByText('Not started', { exact: true })).toBeVisible();
  await expect(page.getByText('0%', { exact: true })).toBeVisible();
  await expect(page.getByLabel('0 percent found', { exact: true })).toBeVisible();
});
