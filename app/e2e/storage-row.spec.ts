import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch } from './helpers';

declare global {
  interface Window {
    __persisted: boolean;
    __persistCalls: number;
    __grant: boolean;
  }
}

interface StorageStub {
  /** What persisted() answers: a boolean, 'never' (never settles) or 'reject'. */
  persisted: boolean | 'never' | 'reject';
  /** What persist() answers (and the new value of persisted()). */
  grant?: boolean;
  /** navigator.storage is undefined (an old or locked-down browser). */
  missing?: boolean;
  /** navigator.standalone is true (the installed app). */
  standalone?: boolean;
}

/** Replaces navigator.storage with a stub whose answers and persist() calls the test controls. */
async function stubStorage(page: Page, stub: StorageStub) {
  await page.addInitScript((s) => {
    window.__persisted = s.persisted === true;
    window.__persistCalls = 0;
    window.__grant = s.grant === true;
    Object.defineProperty(Navigator.prototype, 'storage', {
      configurable: true,
      get: () =>
        s.missing
          ? undefined
          : {
              persisted: () => {
                if (s.persisted === 'never') return new Promise<boolean>(() => {});
                if (s.persisted === 'reject') return Promise.reject(new Error('blocked'));
                return Promise.resolve(window.__persisted);
              },
              persist: () => {
                window.__persistCalls += 1;
                window.__persisted = window.__grant;
                return Promise.resolve(window.__grant);
              },
            },
    });
    if (s.standalone) {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true });
    }
  }, stub);
}

const calls = (page: Page) => page.evaluate(() => window.__persistCalls);

test('not protected in a Safari tab: asks once on start, never from Settings', async ({ page }) => {
  await stubStorage(page, { persisted: false, grant: false });
  await page.goto('/settings');
  await expect(page.getByText('Not protected', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Installing to the Home Screen helps.', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => calls(page)).toBe(1);

  await page.getByRole('tab', { name: 'Sets' }).click();
  await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByText('Not protected', { exact: true })).toBeVisible();
  expect(await calls(page)).toBe(1);
});

test('already protected: shows Protected and never asks', async ({ page }) => {
  await stubStorage(page, { persisted: true });
  await page.goto('/settings');
  await expect(page.getByText('Protected', { exact: true })).toBeVisible();
  await expect(
    page.getByText("Kept by the browser, won't be cleared when space runs low.", { exact: true }),
  ).toBeVisible();
  expect(await calls(page)).toBe(0);
});

test('a grant on start shows Protected', async ({ page }) => {
  await stubStorage(page, { persisted: false, grant: true });
  await page.goto('/');
  await expect.poll(() => calls(page)).toBe(1);
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByText('Protected', { exact: true })).toBeVisible();
});

test('not protected in the installed app words the hint differently', async ({ page }) => {
  await stubStorage(page, { persisted: false, grant: false, standalone: true });
  await page.goto('/settings');
  await expect(page.getByText('Not protected', { exact: true })).toBeVisible();
  await expect(
    page.getByText("Your browser hasn't granted protected storage.", { exact: true }),
  ).toBeVisible();
});

test('a missing storage API shows Unknown, not an error', async ({ page }) => {
  await stubStorage(page, { persisted: false, missing: true });
  await page.goto('/settings');
  // The Storage used row reads Unknown too without the estimate API, so scope to the Storage row.
  await expect(page.getByRole('group', { name: /^Storage, Unknown/ })).toBeVisible();
  await expect(
    page.getByText("This browser can't say whether your data is protected.", { exact: true }),
  ).toBeVisible();
});

test('Checking… shows until the first answer', async ({ page }) => {
  await stubStorage(page, { persisted: 'never' });
  await page.goto('/settings');
  await expect(page.getByText('Checking…', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Checking whether your data is protected.', { exact: true }),
  ).toBeVisible();
});

test('a rejecting persisted() shows Unknown', async ({ page }) => {
  await stubStorage(page, { persisted: 'reject' });
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: /^Storage, Unknown/ })).toBeVisible();
});

test('the rows read Build, Storage, Set data from top to bottom', async ({ page }) => {
  await stubStorage(page, { persisted: true });
  await page.goto('/settings');
  await expect(page.getByText('Protected', { exact: true })).toBeVisible();
  const build = await page.getByText('Build', { exact: true }).boundingBox();
  const storage = await page.getByText('Storage', { exact: true }).boundingBox();
  const setData = await page.getByText('Set data', { exact: true }).boundingBox();
  expect(build && storage && setData).toBeTruthy();
  expect(build!.y).toBeLessThan(storage!.y);
  expect(storage!.y).toBeLessThan(setData!.y);
});

test('Settings shows Storage used and Data version', async ({ page }) => {
  await page.goto('/settings');
  // Chromium has the estimate API, so the value is a size in decimal units.
  await expect(page.getByRole('group', { name: /^Storage used, .+ (MB|GB)$/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Data version, 2026-11-28' })).toBeVisible();
  await expect(page.getByText('Set and part data from Rebrickable')).toBeVisible();
});

test('Data version falls back to the stored sets when meta.json is unreachable', async ({
  page,
}) => {
  await page.goto('/');
  await addSetFromSearch(page, '65415', /^Bionicle Value Pack/);
  await expect(page.getByText('Bionicle Value Pack', { exact: true })).toBeVisible();

  await page.route('**/data/v1/meta.json', (route) => route.abort());
  await page.getByRole('tab', { name: 'Settings' }).click();
  await expect(page.getByRole('group', { name: 'Data version, 2026-11-28' })).toBeVisible();
});

test('at 320 px the value stays inside the card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await stubStorage(page, { persisted: false, grant: false });
  await page.goto('/settings');
  const value = await page.getByText('Not protected', { exact: true }).boundingBox();
  const card = await page.getByTestId('settings-card').boundingBox();
  expect(value && card).toBeTruthy();
  expect(value!.x).toBeGreaterThanOrEqual(card!.x);
  expect(value!.x + value!.width).toBeLessThanOrEqual(card!.x + card!.width);
  expect(value!.y).toBeGreaterThanOrEqual(card!.y);
  expect(value!.y + value!.height).toBeLessThanOrEqual(card!.y + card!.height);
});
