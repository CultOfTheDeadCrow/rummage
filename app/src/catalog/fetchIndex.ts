import type { IndexEntry } from '../data/types';
import { CatalogError, fetchJson } from './fetchJson';
import { checkIndex } from './guards';

export const INDEX_URL = '/data/v1/sets/index.json';

/**
 * The deadline over the whole index download, body included (WR-06). The index is about 2.4 MB raw,
 * so it is generous for a slow but working link; a stalled one (connected Wi-Fi with no route, a
 * captive portal) then ends in the 'offline' error and its Retry instead of "Loading sets…" for
 * minutes. With a cached copy the service worker answers from it after 5 s (build-sw.mjs).
 */
export const INDEX_TIMEOUT_MS = 30_000;

let cached: Promise<IndexEntry[]> | null = null;

// The index (about 2.4 MB raw) is fetched once per session. A failure clears the memo so Retry
// fetches again instead of replaying the rejection.
export function loadIndex(): Promise<IndexEntry[]> {
  if (!cached) {
    const pending = fetchJson(INDEX_URL, { timeoutMs: INDEX_TIMEOUT_MS }).then((json) => {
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
