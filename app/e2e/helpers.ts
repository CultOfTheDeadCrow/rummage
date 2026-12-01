import type { Page } from '@playwright/test';

/** Adds a set through the Add set screen: opens it, searches, picks the result whose name matches. */
export async function addSetFromSearch(page: Page, query: string, name: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Add set' }).click();
  await page.getByLabel('Search sets').fill(query);
  await page.getByRole('button', { name }).click();
}

/** Opens the set screen by tapping the card of a set on the Sets tab. */
export async function openSetCard(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name }).click();
}

/**
 * The found count stored in the browser's IndexedDB for one part, read straight from the `rummage`
 * database (not through the app), or null when the part row is missing. Used to wait until a
 * background write has landed before a reload, so a test never races the write queue.
 */
export async function readStoredCount(
  page: Page,
  setNum: string,
  partNum: string,
  colorId: number,
): Promise<number | null> {
  return page.evaluate(
    async ([set, part, color]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('rummage');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const row = await new Promise<{ found: number } | undefined>((resolve, reject) => {
          const request = db
            .transaction('set_parts')
            .objectStore('set_parts')
            .get([set as string, part as string, color as number]);
          request.onsuccess = () => resolve(request.result as { found: number } | undefined);
          request.onerror = () => reject(request.error);
        });
        return row ? row.found : null;
      } finally {
        db.close();
      }
    },
    [setNum, partNum, colorId] as const,
  );
}

/**
 * The "Hide found" flag stored for a set, read straight from the `ui_state` store of the `rummage`
 * database, or null when nothing is stored for it.
 */
export async function readStoredHideFound(page: Page, setNum: string): Promise<boolean | null> {
  return page.evaluate(async (set) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rummage');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const row = await new Promise<{ hideFound: boolean } | undefined>((resolve, reject) => {
        const request = db.transaction('ui_state').objectStore('ui_state').get(set);
        request.onsuccess = () => resolve(request.result as { hideFound: boolean } | undefined);
        request.onerror = () => reject(request.error);
      });
      return row ? row.hideFound : null;
    } finally {
      db.close();
    }
  }, setNum);
}

/**
 * Makes every IndexedDB write of one part of `set_parts` throw a QuotaExceededError while
 * `window.__failPart` holds that part number: how a full disk fails a write. It is not a lost
 * connection, so the engine's guarded() does not retry it.
 */
export async function injectWriteFailure(page: Page): Promise<void> {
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

export async function setFailingPart(page: Page, partNum: string | null): Promise<void> {
  await page.evaluate((value) => {
    (window as unknown as { __failPart: string | null }).__failPart = value;
  }, partNum);
}
