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

test('a stored set shows Added and cannot be added again', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill('leopard');
  await page.getByRole('button', { name: /^Racing Leopard/ }).click();
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill('leopard');
  const row = page.getByRole('button', { name: /^Racing Leopard.*already added$/ });
  await expect(row).toBeVisible();
  await expect(row.getByText('Added', { exact: true })).toBeVisible();
  // The row is disabled, so Playwright's actionability wait would never end: force the click.
  await row.click({ force: true });
  await expect(page.getByLabel('Search sets')).toBeVisible();
  await expect(row).toBeVisible();
});

test('shows a hint for an empty query and a message when nothing matches', async ({ page }) => {
  await page.goto('/add');
  await expect(page.getByText('Search by set number or name', { exact: true })).toBeVisible();
  await page.getByLabel('Search sets').fill('zzzzqq');
  await expect(page.getByText('No sets match “zzzzqq”', { exact: true })).toBeVisible();
});

test('Cancel on a deep link with no history lands on the Sets tab', async ({ page }) => {
  await page.goto('/add');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
});

test('a failed download keeps the modal open and names the set', async ({ page }) => {
  await page.route('**/data/v1/sets/1403-1.json', (route) => route.fulfill({ status: 500 }));
  await page.goto('/add');
  await page.getByLabel('Search sets').fill('leopard');
  await page.getByRole('button', { name: /^Racing Leopard/ }).click();

  await expect(page.getByText(/Couldn't download Racing Leopard/)).toBeVisible();
  await expect(page.getByLabel('Search sets')).toBeVisible();
});

test('a damaged index shows a message and Retry loads the list once it is fixed', async ({
  page,
}) => {
  await page.route('**/data/v1/sets/index.json', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<html>captive portal</html>' }),
  );
  await page.goto('/add');
  await expect(page.getByText('The set list looks damaged', { exact: false })).toBeVisible();
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();

  await page.unroute('**/data/v1/sets/index.json');
  await retry.click();
  await page.getByLabel('Search sets').fill('leopard');
  await expect(page.getByRole('button', { name: /^Racing Leopard/ })).toBeVisible();
});

test('an unreachable index shows the connection message', async ({ page }) => {
  await page.route('**/data/v1/sets/index.json', (route) => route.abort());
  await page.goto('/add');
  await expect(page.getByText(/Couldn't load the set list/)).toBeVisible();
});
