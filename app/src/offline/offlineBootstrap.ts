import type { SetsRepository } from '../data/repositories';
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
  online(): boolean;
  /** Takes the set's full URL list and how many of them are not saved yet. */
  resume(setNum: string, urls: readonly string[], missing: number, online: boolean): void;
}

// Plain code-unit comparison, so two starts over the same data queue the sets in the same order.
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export async function runOfflineBootstrap(deps: OfflineBootstrapDeps): Promise<void> {
  const { sets, store } = deps;
  if (!store.supported) return;

  // The cache is read before the sets: an image saved for a set added while this runs is never
  // judged against a list that did not know about it.
  const cached = await store.keys();
  const all = await sets.listSets();
  const ordered = [...all].sort(
    (a, b) => compare(a.addedAt, b.addedAt) || compare(a.setNum, b.setNum),
  );

  for (const set of ordered) {
    try {
      const parts = await sets.loadParts(set.setNum);
      const urls = setImageUrls(set.imgUrl, parts, store.origin);
      const missing = urls.filter((url) => !cached.has(url)).length;
      if (missing > 0 && deps.online()) deps.resume(set.setNum, urls, missing, true);
    } catch (e) {
      console.warn(`Could not check the saved images of ${set.setNum}:`, e);
    }
  }
}
