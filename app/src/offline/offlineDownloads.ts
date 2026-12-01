import type { ImagesRepository, Repositories } from '../data/repositories';
import { createImageDownloader, type ImageDownloader } from './imageDownloader';
import { openImageStore, type ImageStore } from './imageCache';
import { runOfflineBootstrap } from './offlineBootstrap';
import { publishOfflineStatus } from './offlineStore';
import { imageKeyOf, resolveImageUrl, setImageUrls } from './imageUrls';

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
  /**
   * Stops the set's download (running or queued) and forgets its remembered URL list. The set
   * counts as removed for the session: resume and retry ignore it until it is added again (WR-03).
   */
  cancel(setNum: string): Promise<void>;
  /**
   * Undoes cancel() for a removal that failed (WR-05): the set is still on the device, so its
   * download is queued again from the URL list it had (or a start-up resume handed in meanwhile).
   */
  restore(setNum: string): void;
  /**
   * Start-up resume of one set (D-02, D-03): remembers its URL list for Retry. Online it queues the
   * list; offline it fetches nothing and only publishes the missing count. Ignored for a set
   * cancelled for removal in this session (WR-03).
   */
  resume(setNum: string, urls: readonly string[], missing: number, online: boolean): void;
  /**
   * True for an absolute image URL of a set added in this session (enqueueSet): the start-up sweep
   * must not delete it, as the set was not in the list the sweep was computed from (WR-04).
   */
  claimed(url: string): boolean;
  /**
   * Deletes the given images (a removed set's unused imgUrl values, D-09) from the image store, one
   * at a time. A failure is logged and the rest still run; it never rejects.
   */
  dropImages(urls: readonly string[]): Promise<void>;
}

function isOnline(): boolean {
  return !(typeof navigator !== 'undefined' && navigator.onLine === false);
}

let sharedStore: ImageStore | null = null;

function getStore(): ImageStore {
  return (sharedStore ??= openImageStore());
}

// The "no image" marks live in the images repository once it is attached; before that nothing is
// remembered and nothing is known to be gone. Marks are keyed by the imgUrl as the set rows store
// it ('/img/...'), so removing a set can forget them; the downloader and the bootstrap speak in
// absolute URLs, the same as the cache keys.
let imageRepository: ImagesRepository | null = null;

/** Gives the downloader its persisted "no image" marks. Safe to call more than once. */
export function attachImageRepository(images: ImagesRepository): void {
  imageRepository = images;
}

const goneMarks = {
  async list(urls: readonly string[]): Promise<string[]> {
    if (!imageRepository || urls.length === 0) return [];
    const { origin } = getStore();
    const keyed = new Map(urls.map((url) => [imageKeyOf(url, origin), url]));
    const gone = await imageRepository.listGone([...keyed.keys()]);
    return gone.flatMap((key) => {
      const url = keyed.get(key);
      return url === undefined ? [] : [url];
    });
  },
  async mark(urls: readonly string[]): Promise<void> {
    if (!imageRepository) return;
    const { origin } = getStore();
    await imageRepository.markGone(
      urls.map((url) => imageKeyOf(url, origin)),
      new Date().toISOString(),
    );
  },
};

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

/** The parts tests replace; the app uses the real Cache API store and downloader. */
export interface OfflineDownloadsParts {
  store?: ImageStore;
  downloader?: ImageDownloader;
}

export function createOfflineDownloads(inject: OfflineDownloadsParts = {}): OfflineDownloads {
  const store = inject.store ?? getStore();
  const downloader: ImageDownloader =
    inject.downloader ??
    createImageDownloader({
      store,
      fetch: (url, signal) => fetch(url, { signal }),
      now: () => Date.now(),
      sleep,
      online: isOnline,
      onStatus: publishOfflineStatus,
      gone: goneMarks,
    });
  // The URL list of each set added or resumed in this session, for Retry.
  const remembered = new Map<string, readonly string[]>();
  // Sets cancelled for removal in this session. The start-up resume lists the sets once and then
  // works through them for seconds; a set removed meanwhile must not be downloaded again (WR-03).
  // The value is the URL list the set had, kept for restore() when the removal fails (WR-05).
  const removed = new Map<string, readonly string[] | null>();
  // Every image URL of the sets added in this session, for the start-up sweep (WR-04).
  const added = new Set<string>();

  return {
    enqueueSet(set, parts) {
      try {
        if (!store.supported) return;
        const urls = setImageUrls(set.imgUrl, parts, store.origin);
        removed.delete(set.setNum);
        for (const url of urls) added.add(url);
        remembered.set(set.setNum, urls);
        downloader.enqueue(set.setNum, urls);
      } catch (e) {
        console.warn(`Could not start saving images for ${set.setNum}:`, e);
      }
    },
    retry(setNum) {
      try {
        const urls = remembered.get(setNum);
        if (urls && !removed.has(setNum)) downloader.enqueue(setNum, urls);
      } catch (e) {
        console.warn(`Could not retry saving images for ${setNum}:`, e);
      }
    },
    resume(setNum, urls, missing, online) {
      try {
        if (removed.has(setNum)) {
          // Not downloaded, only kept in case the removal fails and the set stays.
          removed.set(setNum, urls);
          return;
        }
        remembered.set(setNum, urls);
        if (online) {
          downloader.enqueue(setNum, urls);
        } else if (!downloader.has(setNum)) {
          // Offline: no request is made, the card only says how many images are missing.
          publishOfflineStatus(setNum, { kind: 'missing', missing, problem: null });
        }
      } catch (e) {
        console.warn(`Could not resume saving images for ${setNum}:`, e);
      }
    },
    cancel(setNum) {
      removed.set(setNum, remembered.get(setNum) ?? removed.get(setNum) ?? null);
      remembered.delete(setNum);
      return downloader.cancel(setNum).catch((e: unknown) => {
        console.warn(`Could not stop saving images for ${setNum}:`, e);
      });
    },
    restore(setNum) {
      try {
        if (!removed.has(setNum)) return;
        const urls = removed.get(setNum) ?? null;
        removed.delete(setNum);
        if (!urls) return;
        remembered.set(setNum, urls);
        // Like Retry: the downloader skips what is saved and says why when it cannot fetch.
        downloader.enqueue(setNum, urls);
      } catch (e) {
        console.warn(`Could not restart saving images for ${setNum}:`, e);
      }
    },
    claimed: (url) => added.has(url),
    async dropImages(urls) {
      if (!store.supported) return;
      for (const value of urls) {
        try {
          const url = resolveImageUrl(value, store.origin);
          if (url) await store.delete(url);
        } catch (e) {
          console.warn(`Could not delete the saved image ${value}:`, e);
        }
      }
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
export function startOfflineBootstrap(repositories: Pick<Repositories, 'sets' | 'images'>): void {
  attachImageRepository(repositories.images);
  const downloads = getOfflineDownloads();
  runOfflineBootstrap({
    sets: repositories.sets,
    store: getStore(),
    gone: { listGone: (urls) => goneMarks.list(urls) },
    online: isOnline,
    resume: (setNum, urls, missing, online) => downloads.resume(setNum, urls, missing, online),
    claimed: (url) => downloads.claimed(url),
  }).catch((e: unknown) => console.warn('Could not resume saving images:', e));
}
