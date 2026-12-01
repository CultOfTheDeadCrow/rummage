import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from '../helpers';

// OFFL-02: the exported app under its service worker with the network cut. Runs in the `pwa`
// project (workers allowed, COOP/COEP on, /img/ stubbed). Each test has its own context, so each
// installs the worker afresh.

const PART_IMG = '/img/parts/elements/367826.jpg';
const MISSING_IMG = '/img/parts/missing-1.jpg';
const HELMET =
  'Duplo Figure, Early, Helmet Black, Yellow Legs, Green Suspenders and Black Bear Head Print, Yellow';

/** Loads the app and waits until the service worker is active and controlling this page. */
async function controlled(page: Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('an offline reload shows the Sets screen', async ({ page, context }) => {
  await controlled(page);
  await context.setOffline(true);
  await page.reload();

  await expect(page.getByText('Rummage', { exact: true })).toBeVisible();
  await expect(
    page.getByText('No sets yet. Add one to start sorting.', { exact: true }),
  ).toBeVisible();
  // The COOP/COEP headers of the 02-07 test server pass through the cached shell.
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);
});

test('the first install does not reload the page', async ({ page }) => {
  // `load` fires once per document load; framenavigated also counts the router's own pushState.
  let loads = 0;
  page.on('load', () => {
    loads += 1;
  });
  await controlled(page);
  // Give a stray reload on controllerchange time to show itself.
  await page.waitForTimeout(500);
  expect(loads).toBe(1);
});

test('a set added online opens offline and a tap is stored', async ({ page, context }) => {
  await controlled(page);
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await openSetCard(page, /^Racing Leopard, 1403-1/);
  await expect(page.getByText('1403-1 · 3 parts still to find', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: `Found one more ${HELMET}`, exact: true }).click();
  await expect.poll(() => readStoredCount(page, '1403-1', '75729pr0007', 14)).toBe(1);
});

test('route boundaries: set files cache-first, the search index network-first', async ({
  page,
}) => {
  await controlled(page);
  await page.evaluate(async () => {
    await fetch('/data/v1/sets/1403-1.json');
    await fetch('/data/v1/sets/index.json');
    await fetch('/data/v1/meta.json');
  });

  const cached = await page.evaluate(async () => {
    const keys = async (name: string) =>
      (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
    return {
      data: await keys('rummage-data-v1'),
      index: await keys('rummage-index-v1'),
      meta: await keys('rummage-data-meta-v1'),
    };
  });
  expect(cached.data).toContain('/data/v1/sets/1403-1.json');
  expect(cached.data).not.toContain('/data/v1/sets/index.json');
  expect(cached.index).toContain('/data/v1/sets/index.json');
  expect(cached.meta).toContain('/data/v1/meta.json');
});

test('a cached image is served offline and a 404 is never cached', async ({ page, context }) => {
  await controlled(page);
  const statuses = await page.evaluate(
    async ([ok, missing]) => [(await fetch(ok)).status, (await fetch(missing)).status],
    [PART_IMG, MISSING_IMG],
  );
  expect(statuses).toEqual([200, 404]);

  await context.setOffline(true);
  expect(await page.evaluate(async (url) => (await fetch(url)).status, PART_IMG)).toBe(200);

  const cached = await page.evaluate(async () =>
    (await (await caches.open('rummage-img-v1')).keys()).map((r) => new URL(r.url).pathname),
  );
  expect(cached).toContain(PART_IMG);
  expect(cached).not.toContain(MISSING_IMG);
});
