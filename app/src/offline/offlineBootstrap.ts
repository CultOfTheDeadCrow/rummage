import type { SetsRepository } from '../data/repositories';
import type { SetRecord } from '../data/types';
import type { ImageStore } from './imageCache';
import { setImageUrls } from './imageUrls';

// The offline layer's start-up work (D-02, D-03): every live set whose images are not all saved is
// handed back to the downloader, oldest added first. A set added before images were saved at all is
// handled by the same path (backfill, no separate migration). Platform-neutral and free of DOM
// globals: the store, the repositories and the online check are injected.

/** Start-up work begins this long after the app opens, so the first screen and an opened set load first. */
export const BOOTSTRAP_DELAY_MS = 1500;

export interface OfflineBootstrapDeps {
  sets: Pick<SetsRepository, 'listSets' | 'loadParts'>;
  store: ImageStore;
  /** The persisted "no image" marks: which of these absolute URLs the proxy does not have (D-02). */
  gone: { listGone(urls: readonly string[]): Promise<string[]> };
  online(): boolean;
  /** Takes the set's full URL list and how many of them are not saved yet. */
  resume(setNum: string, urls: readonly string[], missing: number, online: boolean): void;
  /**
   * True for an image URL a set added in this session is saving (WR-04). Checked right before each
   * delete, so a set added or re-added while the bootstrap runs never loses an image it counted as
   * saved. Left out, nothing is claimed.
   */
  claimed?(url: string): boolean;
}

// Plain code-unit comparison, so two starts over the same data queue the sets in the same order.
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Resumes every set with images that are neither saved nor marked "no image", then deletes cached
 * images no live set uses (the sweep that retries a removal's failed cleanup, D-09). Never rejects.
 */
export async function runOfflineBootstrap(deps: OfflineBootstrapDeps): Promise<void> {
  const { sets, store } = deps;
  if (!store.supported) return;

  // The cache is read before the sets: an image saved for a set added while this runs is not in
  // `cached`, so the sweep below can never delete it, and a failed read skips everything.
  let cached: Set<string>;
  let ordered: SetRecord[];
  try {
    cached = await store.keys();
    const all = await sets.listSets();
    ordered = [...all].sort((a, b) => compare(a.addedAt, b.addedAt) || compare(a.setNum, b.setNum));
  } catch (e) {
    console.warn('Could not read the saved images or the sets:', e);
    return;
  }

  // Every URL some live set uses; the sweep deletes nothing in it. Incomplete knowledge of any set
  // skips the sweep (never delete on partial knowledge).
  const referenced = new Set<string>();
  let complete = true;

  for (const set of ordered) {
    let urls: string[];
    try {
      const parts = await sets.loadParts(set.setNum);
      urls = setImageUrls(set.imgUrl, parts, store.origin);
    } catch (e) {
      complete = false;
      console.warn(`Could not read the parts of ${set.setNum}:`, e);
      continue;
    }
    for (const url of urls) referenced.add(url);

    try {
      // Saved, or known not to exist at the proxy: neither is missing.
      const notSaved = urls.filter((url) => !cached.has(url));
      const gone = notSaved.length > 0 ? new Set(await deps.gone.listGone(notSaved)) : new Set();
      const missing = notSaved.filter((url) => !gone.has(url)).length;
      // Offline nothing is fetched (RESEARCH Pattern 3 rule 8); resume still reports the count.
      if (missing > 0) deps.resume(set.setNum, urls, missing, deps.online());
    } catch (e) {
      console.warn(`Could not check the saved images of ${set.setNum}:`, e);
    }
  }

  if (complete) await sweep(store, cached, referenced, deps.claimed ?? (() => false));
}

// Deletes the cached /img/ images no live set references, one at a time; a failed delete is logged
// and the rest still run. Anything outside /img/ is never touched. `referenced` only knows the sets
// listed at the start, so an image a set added since then claims is kept too (WR-04).
async function sweep(
  store: ImageStore,
  cached: ReadonlySet<string>,
  referenced: ReadonlySet<string>,
  claimed: (url: string) => boolean,
): Promise<void> {
  for (const key of cached) {
    if (referenced.has(key) || claimed(key) || !isImageKey(key)) continue;
    try {
      await store.delete(key);
    } catch (e) {
      console.warn(`Could not delete the unused image ${key}:`, e);
    }
  }
}

function isImageKey(key: string): boolean {
  try {
    return new URL(key).pathname.startsWith('/img/');
  } catch {
    return false;
  }
}
