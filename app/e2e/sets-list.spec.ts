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

test('tapping a card opens the set screen and Back returns to the Sets tab', async ({ page }) => {
  await page.goto('/');
  await addRacingLeopard(page);

  await page.getByRole('button', { name: /^Racing Leopard, 1403-1/ }).click();
  await expect(page).toHaveURL(/\/set\/1403-1$/);
  await expect(
    page.getByText('Racing Leopard', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText('1403-1 · 3 parts', { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
});

test('an unknown or invalid set number says the set is not on this device', async ({ page }) => {
  await page.goto('/set/NOPE-9');
  await expect(page.getByText("This set isn't on this device.", { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
});

test('the Add set button and a set card are at least 44 px high', async ({ page }) => {
  await page.goto('/');
  await addRacingLeopard(page);
  const add = await page.getByRole('button', { name: 'Add set' }).boundingBox();
  const card = await page.getByRole('button', { name: /^Racing Leopard, 1403-1/ }).boundingBox();
  expect(add?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(card?.height ?? 0).toBeGreaterThanOrEqual(44);
});
