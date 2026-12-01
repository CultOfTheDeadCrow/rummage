import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch } from './helpers';

// Saving a set's images for offline use (SETS-04, OFFL-03, D-01 to D-05). The default project blocks
// service workers, so page.route sees every image request; the page writes to the Cache API itself.

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const BIONICLE = /^Bionicle Value Pack/;
const SAVING = 'Saving for offline';

/** Routes every /img/ request to a 1x1 PNG and counts the hits per path. */
async function routeImages(page: Page): Promise<Map<string, number>> {
  const hits = new Map<string, number>();
  await page.route('**/img/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    hits.set(path, (hits.get(path) ?? 0) + 1);
    await route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1 });
  });
  return hits;
}

/** The pathnames stored in the offline image cache, sorted. */
async function cachedPaths(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const cache = await caches.open('rummage-img-v1');
    const keys = await cache.keys();
    return keys.map((request) => new URL(request.url).pathname).sort();
  });
}

test('adding a set saves every image once', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:8100').origin;
  const otherHosts: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== origin) otherHosts.push(request.url());
  });
  const hits = await routeImages(page);
  await page.goto('/');
  await addSetFromSearch(page, '65415', BIONICLE);

  const card = page.getByRole('button', { name: /^Bionicle Value Pack/ });
  await expect(page.getByText(SAVING)).toBeVisible();
  await expect(page.getByRole('progressbar', { name: /^Saving images for offline/ })).toBeVisible();

  await expect(card.getByText(SAVING)).toHaveCount(0, { timeout: 30_000 });

  const paths = await cachedPaths(page);
  expect(paths).toHaveLength(19);
  expect(paths).toContain('/img/sets/65415-1.jpg');
  expect(paths.filter((path) => path.startsWith('/img/parts/'))).toHaveLength(18);
  expect(hits.size).toBe(19);
  for (const [path, count] of hits) expect(`${path} ${count}`).toBe(`${path} 1`);
  expect(otherHosts).toEqual([]);
});
