import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard } from './helpers';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

const WHY_LINE = "In a normal Safari tab, iOS deletes this app's data after 7 days without use.";
const HEADING = 'Add Rummage to your Home Screen';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Defines navigator.maxTouchPoints, which Chromium otherwise derives from its touch emulation. */
async function setTouchPoints(page: Page, points: number) {
  await page.addInitScript((n) => {
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => n });
  }, points);
}

/** Stores a dismissal time only when the app has not written its own, so a reload keeps the app's. */
async function seedDismissal(page: Page, agoMs: number) {
  await page.addInitScript((ago) => {
    const key = 'rummage.installTipDismissedAt';
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(key, String(Date.now() - ago));
    }
  }, agoMs);
}

test.describe('iPhone Safari tab', () => {
  test.use({
    userAgent: IPHONE_UA,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('an iPhone Safari tab shows the install tip', async ({ page }) => {
    await page.goto('/');
    const heading = page.getByRole('heading', { name: HEADING });
    await expect(heading).toBeVisible();
    await expect(page.getByText(WHY_LINE, { exact: true })).toBeVisible();
    await expect(page.getByText(/1\. Tap Share\s*at the bottom of the screen\./)).toBeVisible();
    await expect(page.getByText('2. Choose “Add to Home Screen”.', { exact: true })).toBeVisible();

    // The banner sits between the "Rummage" title and the "Your sets" heading.
    const title = await page.getByText('Rummage', { exact: true }).first().boundingBox();
    const banner = await page.getByTestId('install-banner').boundingBox();
    const yourSets = await page.getByText('Your sets', { exact: true }).boundingBox();
    expect(title && banner && yourSets).toBeTruthy();
    expect(banner!.y).toBeGreaterThanOrEqual(title!.y + title!.height - 1);
    expect(banner!.y + banner!.height).toBeLessThanOrEqual(yourSets!.y);
  });

  test('dismissing it hides it and it stays hidden after a reload', async ({ page }) => {
    await page.goto('/');
    const heading = page.getByRole('heading', { name: HEADING });
    await expect(heading).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss install tip' }).click();
    await expect(heading).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
    await expect(heading).toHaveCount(0);
  });

  test('the installed app (navigator.standalone) shows no banner', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true });
    });
    await page.goto('/');
    await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });

  test('dismissed 8 days ago the banner is back', async ({ page }) => {
    await seedDismissal(page, 8 * DAY_MS);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: HEADING })).toBeVisible();
  });

  test('dismissed 6 days ago the banner stays away', async ({ page }) => {
    await seedDismissal(page, 6 * DAY_MS);
    await page.goto('/');
    await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });

  test('unreadable storage: the banner shows, dismissing hides it, no error text', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const fail = () => {
        throw new Error('storage blocked');
      };
      Storage.prototype.getItem = fail;
      Storage.prototype.setItem = fail;
    });
    await page.goto('/');
    const heading = page.getByRole('heading', { name: HEADING });
    await expect(heading).toBeVisible();
    await page.getByRole('button', { name: 'Dismiss install tip' }).click();
    await expect(heading).toHaveCount(0);
    await expect(page.getByText(/error|couldn't|failed/i)).toHaveCount(0);
  });

  test('the banner is only on the Sets tab', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: HEADING })).toBeVisible();
    await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
    await expect(page.getByText('Racing Leopard', { exact: true })).toBeVisible();

    await openSetCard(page, /^Racing Leopard, 1403-1/);
    await expect(page).toHaveURL(/\/set\/1403-1$/);
    await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);

    await page.goto('/settings');
    await expect(page.getByText('Build', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);

    await page.getByRole('tab', { name: 'Shopping list' }).click();
    await expect(page).toHaveURL(/\/shopping$/);
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);

    await page.goto('/add');
    await expect(page.getByLabel('Search sets')).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });

  test('at 320 px the dismiss control keeps 44 px and clears the title', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    const heading = page.getByRole('heading', { name: HEADING });
    await expect(heading).toBeVisible();
    const dismiss = await page.getByRole('button', { name: 'Dismiss install tip' }).boundingBox();
    const title = await heading.boundingBox();
    const banner = await page.getByTestId('install-banner').boundingBox();
    const yourSets = await page.getByText('Your sets', { exact: true }).boundingBox();
    expect(dismiss && title && banner && yourSets).toBeTruthy();
    expect(dismiss!.width).toBeGreaterThanOrEqual(44);
    expect(dismiss!.height).toBeGreaterThanOrEqual(44);
    // The title ends before the dismiss control starts.
    expect(title!.x + title!.width).toBeLessThanOrEqual(dismiss!.x + 1);
    expect(banner!.y + banner!.height).toBeLessThanOrEqual(yourSets!.y);
  });
});

test.describe('iPad', () => {
  test.use({ userAgent: MAC_UA, viewport: { width: 1024, height: 1366 }, hasTouch: true });

  test('an iPad (Mac user agent with touch) gets the top right steps', async ({ page }) => {
    await setTouchPoints(page, 5);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: HEADING })).toBeVisible();
    await expect(page.getByText(/1\. Tap Share\s*at the top right of the screen\./)).toBeVisible();
    await expect(page.getByText(WHY_LINE, { exact: true })).toBeVisible();
  });
});

test.describe('Mac desktop', () => {
  test.use({ userAgent: MAC_UA });

  test('a Mac with no touch points shows no banner', async ({ page }) => {
    await setTouchPoints(page, 0);
    await page.goto('/');
    await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });
});

test.describe('Android Chrome', () => {
  test.use({
    userAgent: ANDROID_UA,
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    isMobile: true,
  });

  test('another mobile browser gets the generic variant without a why line', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Install Rummage on this device' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Open your browser's menu and choose “Install app” or “Add to Home Screen”, so your sets and counts are kept.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(page.getByText(WHY_LINE, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });
});

test.describe('desktop', () => {
  test('desktop shows no install tip', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Your sets', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: HEADING })).toHaveCount(0);
  });
});
