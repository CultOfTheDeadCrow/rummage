import type { Repositories } from '../data/repositories';
import { createImageDownloader, type ImageDownloader } from './imageDownloader';
import { openImageStore, type ImageStore } from './imageCache';
import { runOfflineBootstrap } from './offlineBootstrap';
import { publishOfflineStatus } from './offlineStore';
import { setImageUrls } from './imageUrls';

// The app's one offline downloader (D-01): wires the paced downloader to the Cache API store, fetch,
// the clock and the status store the cards read. Nothing here throws into the UI.

export interface OfflineDownloads {
  /** Starts saving the images of a set that was just added; not awaited by the caller. */
  enqueueSet(
    set: { setNum: string; imgUrl: string | null },
    parts: readonly { imgUrl: string | null }[],
  ): void;
  /** Saves the images that were missing again, from the list remembered for this session. */
  retry(setNum: string): void;
  cancel(setNum: string): Promise<void>;
  /**
   * Start-up resume of one set (D-02, D-03): remembers its URL list for Retry and, when online,
   * queues it. `missing` is how many of `urls` are not saved yet.
   */
  resume(setNum: string, urls: readonly string[], missing: number, online: boolean): void;
}

function isOnline(): boolean {
  return !(typeof navigator !== 'undefined' && navigator.onLine === false);
}

let sharedStore: ImageStore | null = null;

function getStore(): ImageStore {
  return (sharedStore ??= openImageStore());
}
// Resolves after `ms`, or at once when the signal aborts.
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish);
  });
}

function createOfflineDownloads(): OfflineDownloads {
  const store = getStore();
  const downloader: ImageDownloader = createImageDownloader({
    store,
    fetch: (url, signal) => fetch(url, { signal }),
    now: () => Date.now(),
    sleep,
    online: isOnline,
    onStatus: publishOfflineStatus,
  });
  // The URL list of each set added in this session, for Retry.
  const remembered = new Map<string, readonly string[]>();

  return {
    enqueueSet(set, parts) {
      try {
        if (!store.supported) return;
        const urls = setImageUrls(set.imgUrl, parts, store.origin);
        remembered.set(set.setNum, urls);
        downloader.enqueue(set.setNum, urls);
      } catch (e) {
        console.warn(`Could not start saving images for ${set.setNum}:`, e);
      }
    },
    retry(setNum) {
      try {
        const urls = remembered.get(setNum);
        if (urls) downloader.enqueue(setNum, urls);
      } catch (e) {
        console.warn(`Could not retry saving images for ${setNum}:`, e);
      }
    },
    resume(setNum, urls, _missing, online) {
      try {
        remembered.set(setNum, urls);
        if (online) downloader.enqueue(setNum, urls);
      } catch (e) {
        console.warn(`Could not resume saving images for ${setNum}:`, e);
      }
    },
    cancel(setNum) {
      return downloader.cancel(setNum).catch((e: unknown) => {
        console.warn(`Could not stop saving images for ${setNum}:`, e);
      });
    },
  };
}

let instance: OfflineDownloads | null = null;

export function getOfflineDownloads(): OfflineDownloads {
  return (instance ??= createOfflineDownloads());
}

/**
 * Runs the start-up resume and backfill (D-02, D-03) over the sets in `repositories`. Never
 * throws; a failure is logged and the next start tries again.
 */
export function startOfflineBootstrap(repositories: Pick<Repositories, 'sets'>): void {
  const downloads = getOfflineDownloads();
  runOfflineBootstrap({
    sets: repositories.sets,
    store: getStore(),
    online: isOnline,
    resume: (setNum, urls, missing, online) => downloads.resume(setNum, urls, missing, online),
  }).catch((e: unknown) => console.warn('Could not resume saving images:', e));
}
