import { expect, test, type Page } from '@playwright/test';

import { addSetFromSearch, openSetCard, readStoredCount } from './helpers';

// Plan 03-07 (gap 1, CR-01, D-02): a count that failed to save stays listed, with its banner on
// screen, until that very change is stored. Another part's stored write never clears it.

const FAILING_PART = '3004';

/**
 * Makes every IndexedDB write of one part of `set_parts` throw a QuotaExceededError while
 * `window.__failPart` holds that part number: how a full disk fails a write. It is not a lost
 * connection, so the engine's guarded() does not retry it.
 */
async function injectWriteFailure(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __failPart: string | null };
    w.__failPart = null;
    const fails = (storeName: string | undefined, value: unknown): boolean =>
      w.__failPart !== null &&
      storeName === 'set_parts' &&
      typeof value === 'object' &&
      value !== null &&
      (value as { partNum?: string }).partNum === w.__failPart;
    const quota = () => new DOMException('The disk is full.', 'QuotaExceededError');

    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (fails(this.name, value)) throw quota();
      return put.call(this, value, key);
    };
    const update = IDBCursor.prototype.update;
    IDBCursor.prototype.update = function (this: IDBCursor, value: unknown) {
      const source = this.source;
      const storeName = source instanceof IDBObjectStore ? source.name : source.objectStore.name;
      if (fails(storeName, value)) throw quota();
      return update.call(this, value);
    };
  });
}

async function setFailingPart(page: Page, partNum: string | null): Promise<void> {
  await page.evaluate((value) => {
    (window as unknown as { __failPart: string | null }).__failPart = value;
  }, partNum);
}

test('a failed count survives another part being stored, and one tap on the banner stores it', async ({
  page,
}) => {
  await page.goto('/');
  await addSetFromSearch(page, '4535', /^LEGO Express Deluxe/);
  await openSetCard(page, /^LEGO Express Deluxe, 4535-1/);

  // The Blacks pile opens first; Brick 1 x 2 in Black (29 needed) is its first tile.
  const plus = page.getByRole('button', { name: 'Found one more Brick 1 x 2, Black', exact: true });
  await expect(plus).toBeVisible();
  await expect(page.getByText('0 / 29', { exact: true })).toBeVisible();

  await injectWriteFailure(page);
  await setFailingPart(page, FAILING_PART);

  // The write fails: the tile goes back to the stored count and the banner shows.
  await plus.click();
  const banner = page.getByRole('button', { name: "Couldn't save. Tap to retry." });
  await expect(banner).toBeVisible();
  await expect(page.getByText('0 / 29', { exact: true })).toBeVisible();

  // Store another Blacks part: the first test id that is not the failing part.
  const otherId = await page
    .getByTestId(/^part-tile-/)
    .evaluateAll(
      (nodes, failing) =>
        nodes
          .map((n) => n.getAttribute('data-testid') ?? '')
          .find((id) => id !== `part-tile-${failing}|0`) ?? '',
      FAILING_PART,
    );
  expect(otherId).toMatch(/^part-tile-.+\|\d+$/);
  const [otherPart, otherColor] = otherId.replace('part-tile-', '').split('|');
  await page
    .getByTestId(otherId)
    .getByRole('button', { name: /^Found one more / })
    .click();
  await expect.poll(() => readStoredCount(page, '4535-1', otherPart, Number(otherColor))).toBe(1);

  // Another part's stored write must not clear the failure or its banner.
  await expect(banner).toBeVisible();
  await expect(page.getByText('0 / 29', { exact: true })).toBeVisible();

  // The failure goes away (disk has space again); one tap on the banner stores the count.
  await setFailingPart(page, null);
  await banner.click();
  await expect.poll(() => readStoredCount(page, '4535-1', FAILING_PART, 0)).toBe(1);
  await expect(page.getByRole('button', { name: "Couldn't save. Tap to retry." })).toHaveCount(0);
  await expect(page.getByText('1 / 29', { exact: true })).toBeVisible();
});
