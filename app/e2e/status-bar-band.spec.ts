import { expect, test, type Locator, type Page } from '@playwright/test';

import { topClearance } from '../src/theme/tokens';
import { addSetFromSearch } from './helpers';

// G-05-3: in an installed iOS Home Screen web app, iOS 27 draws a darkened, blurred band that
// reaches about 35 px below the top inset. Every screen's first row has to start below it, while a
// browser tab (and a native build) keeps its layout. Chromium has no safe areas and no
// "installed" state, so the spec stubs both: navigator.standalone, and the top inset that
// react-native-safe-area-context reads through getComputedStyle.

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

/** Today's browser-tab layout. Literals on purpose: these numbers must not change (G-05-3). */
export const BROWSER_TAB_FLOOR = 60;
export const BROWSER_HEADER_FLOOR = 54;
export const BROWSER_GAP = 12;
/** The iPhone 14's top inset. */
export const INSET = 47;
/** How far below the inset the iOS band reaches, measured in the G-05-3 diagnosis. */
export const BAND_DEPTH = 35;

test.use({
  userAgent: IPHONE_UA,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

// The two modes are switched through localStorage, not through a fresh init script per mode, so
// that one browser context keeps its IndexedDB (a stored set, which a later spec needs) while a
// navigation changes the mode. The init script runs at every document start and reads the keys.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 });
    let standalone: string | null = null;
    let insetTop: string | null = null;
    try {
      standalone = window.localStorage.getItem('e2e.standalone');
      insetTop = window.localStorage.getItem('e2e.insetTop');
    } catch {
      // No storage: the page stays a plain browser tab.
    }
    if (standalone === '1') {
      Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true });
    }
    if (insetTop !== null && /^\d+$/.test(insetTop)) {
      const inset = Number(insetTop);
      const real = window.getComputedStyle.bind(window);
      window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
        const result = real(element, pseudo);
        if (
          element instanceof HTMLElement &&
          element.style.paddingTop.includes('safe-area-inset-top')
        ) {
          return {
            paddingTop: `${inset}px`,
            paddingBottom: result.paddingBottom,
            paddingLeft: result.paddingLeft,
            paddingRight: result.paddingRight,
          } as CSSStyleDeclaration;
        }
        return result;
      }) as typeof window.getComputedStyle;
    }
  });
});

/** Sets or removes the two mode keys; the next navigation picks them up. */
export async function setMode(
  page: Page,
  mode: { standalone: boolean; insetTop: number | null },
): Promise<void> {
  await page.evaluate((m) => {
    if (m.standalone) window.localStorage.setItem('e2e.standalone', '1');
    else window.localStorage.removeItem('e2e.standalone');
    if (m.insetTop !== null) window.localStorage.setItem('e2e.insetTop', String(m.insetTop));
    else window.localStorage.removeItem('e2e.insetTop');
  }, mode);
}

/**
 * Measures the same element's top in three modes: a browser tab with no inset (y0), a browser tab
 * with a 47 px inset, and the installed app with a 47 px inset. `floor` is the browser-tab floor of
 * the screen's kind (60 for a tab, 54 for a header).
 *
 * `browserReadsInset` is false for screens inside the root Stack (Add set, the set screen): there
 * the web SafeAreaProvider hands out zero insets without measuring, so a browser tab (which has no
 * real inset anyway) keeps the bare floor whatever the stub says. That is today's behaviour and
 * must not change; only the installed app measures env(safe-area-inset-top) itself.
 */
export async function checkScreen(
  page: Page,
  url: string,
  locate: (page: Page) => Locator,
  floor: number,
  browserReadsInset = true,
): Promise<void> {
  // Visit the app origin first so localStorage belongs to it.
  await page.goto('/');

  const top = async (): Promise<number> => {
    const element = locate(page);
    await expect(element).toBeVisible();
    const box = await element.boundingBox();
    expect(box).not.toBeNull();
    // `.first()` must not have picked a tab-bar label at the bottom.
    expect(box!.y).toBeLessThan(200);
    return box!.y;
  };

  // (a) Browser tab, no inset stub.
  await setMode(page, { standalone: false, insetTop: null });
  await page.goto(url);
  const y0 = await top();
  if (floor === BROWSER_TAB_FLOOR) expect(Math.abs(y0 - BROWSER_TAB_FLOOR)).toBeLessThanOrEqual(1);

  // (b) Browser tab with a 47 px inset: today's formula, unchanged.
  await setMode(page, { standalone: false, insetTop: INSET });
  await page.goto(url);
  const browserShift = browserReadsInset ? Math.max(floor, INSET + BROWSER_GAP) - floor : 0;
  await expect
    .poll(async () => Math.abs((await locate(page).boundingBox())!.y - (y0 + browserShift)), {
      message: 'browser tab with an inset keeps max(floor, inset + 12)',
    })
    .toBeLessThanOrEqual(1);

  // (c) Installed with a 47 px inset: the first row clears the band.
  await setMode(page, { standalone: true, insetTop: INSET });
  await page.goto(url);
  const installedShift = Math.max(floor, INSET + topClearance.belowSystemBand) - floor;
  await expect
    .poll(async () => Math.abs((await locate(page).boundingBox())!.y - (y0 + installedShift)), {
      message: 'installed app starts at max(floor, inset + belowSystemBand)',
    })
    .toBeLessThanOrEqual(1);
  expect((await locate(page).boundingBox())!.y).toBeGreaterThanOrEqual(INSET + BAND_DEPTH);
}

test('Sets: the title clears the status-bar band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  await checkScreen(
    page,
    '/',
    (p) => p.getByText('Rummage', { exact: true }).first(),
    BROWSER_TAB_FLOOR,
  );
});

test('Shopping list: the title clears the status-bar band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  await checkScreen(
    page,
    '/shopping',
    (p) => p.getByText('Shopping list', { exact: true }).first(),
    BROWSER_TAB_FLOOR,
  );
});

test('Settings: the title clears the status-bar band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  await checkScreen(
    page,
    '/settings',
    (p) => p.getByText('Settings', { exact: true }).first(),
    BROWSER_TAB_FLOOR,
  );
});

test('Add set: Cancel and the search field clear the band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  await checkScreen(
    page,
    '/add',
    (p) => p.getByRole('button', { name: 'Cancel' }),
    BROWSER_HEADER_FLOOR,
    false,
  );
  await checkScreen(page, '/add', (p) => p.getByLabel('Search sets'), BROWSER_HEADER_FLOOR, false);
});

test('A set not on this device: Back clears the band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  await checkScreen(
    page,
    '/set/NOPE-9',
    (p) => p.getByRole('button', { name: 'Back', exact: true }),
    BROWSER_HEADER_FLOOR,
    false,
  );
});

test('Sorting header: Back to sets and the set name clear the band when installed; a browser tab keeps its layout', async ({
  page,
}) => {
  // The set is stored in browser mode; the context (and its IndexedDB) survives the mode switches.
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  // The set is stored once the modal closes on the Sets tab with its card showing.
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();
  await checkScreen(
    page,
    '/set/1403-1',
    (p) => p.getByRole('button', { name: 'Back to sets', exact: true }),
    BROWSER_HEADER_FLOOR,
    false,
  );
  await checkScreen(
    page,
    '/set/1403-1',
    (p) => p.getByRole('heading', { level: 1, name: 'Racing Leopard' }),
    BROWSER_HEADER_FLOOR,
    false,
  );
});
