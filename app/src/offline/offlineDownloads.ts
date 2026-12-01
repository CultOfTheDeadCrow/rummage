import { createImageDownloader, type ImageDownloader } from './imageDownloader';
import { openImageStore } from './imageCache';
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
  const store = openImageStore();
  const downloader: ImageDownloader = createImageDownloader({
    store,
    fetch: (url, signal) => fetch(url, { signal }),
    now: () => Date.now(),
    sleep,
    online: () => !(typeof navigator !== 'undefined' && navigator.onLine === false),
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
