import type { IndexEntry } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { checkIndex } from './guards';

export const INDEX_URL = '/data/v1/sets/index.json';

let cached: Promise<IndexEntry[]> | null = null;

// The index (about 2.4 MB raw) is fetched once per session. A failure clears the memo so Retry
// fetches again instead of replaying the rejection.
export function loadIndex(): Promise<IndexEntry[]> {
  if (!cached) {
    const pending = fetchJson(INDEX_URL).then((json) => {
      const problem = checkIndex(json);
      if (problem) {
        throw new CatalogError('bad-data', INDEX_URL, `${INDEX_URL}: ${problem}`);
      }
      return json as IndexEntry[];
    });
    cached = pending;
    pending.catch(() => {
      if (cached === pending) cached = null;
    });
  }
  return cached;
}

export function resetIndexCache(): void {
  cached = null;
}
