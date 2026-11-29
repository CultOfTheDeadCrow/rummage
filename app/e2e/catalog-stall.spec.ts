import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch } from './helpers';

// Plan 03-09 (review WR-01): a catalog download that never answers (stalled Wi-Fi, a captive
// portal) must not keep the sorting screen or Add set waiting. The parts needed to count are
// already on the device, so the screen opens with the no-catalog fallback names.

/** Holds a request open for the rest of the test: the route handler never fulfils or continues. */
async function neverAnswer(page: Page, glob: string): Promise<void> {
  await page.route(glob, () => new Promise<void>(() => undefined));
}

/** Deletes the cached catalog row from the `rummage` database, as if it was never downloaded. */
async function forgetCachedCatalog(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rummage');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('catalog', 'readwrite');
        tx.objectStore('catalog').delete('catalog');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  });
}

test('a stored set opens while the catalog never answers', async ({ page }) => {
  test.setTimeout(60_000);

  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);
  await expect(page.getByText('1403-1 · 3 parts', { exact: true })).toBeVisible();

  await expect.poll(() => forgetCachedCatalog(page)).toBe(true);

  await neverAnswer(page, '**/data/v1/families.json');
  await page.goto('/set/1403-1');

  await expect(page.getByText('1403-1 · 3 parts still to find', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId(/^part-tile-/)).toHaveCount(1);
});

test('Add set finishes while the catalog never answers', async ({ page }) => {
  test.setTimeout(60_000);

  await neverAnswer(page, '**/data/v1/families.json');
  await page.goto('/');
  await addSetFromSearch(page, 'leopard', /^Racing Leopard/);

  // The Sets tab sits under the Add modal and the new card can show through it, so the proof that
  // Add finished is the modal being gone: the URL is back on the Sets tab and the search field is.
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await expect(page.getByLabel('Search sets')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Racing Leopard, 1403-1/ })).toBeVisible();
});
