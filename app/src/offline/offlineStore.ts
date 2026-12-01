import { useSyncExternalStore } from 'react';

import { offline } from '../theme/tokens';
import type { SetDownloadStatus } from './imageDownloader';

// What each set's card shows about saving for offline (D-01). The downloader publishes every
// finished image; the card re-renders at most once per `offline.progressThrottleMs` for a count
// change, so a 1,500-image set does not redraw the Sets screen hundreds of times a second. A change
// of kind (waiting, downloading, missing) and "nothing to show" publish at once.

export interface OfflineStoreOptions {
  now(): number;
  /** Runs `fn` after `ms`; returns a function that cancels it. */
  schedule(fn: () => void, ms: number): () => void;
  throttleMs?: number;
}

export interface OfflineStore {
  publish(setNum: string, status: SetDownloadStatus | null): void;
  subscribe(cb: () => void): () => void;
  /** The same object until the status changes; null when the card shows nothing. */
  get(setNum: string): SetDownloadStatus | null;
}

export function createOfflineStore(options: OfflineStoreOptions): OfflineStore {
  const throttleMs = options.throttleMs ?? offline.progressThrottleMs;
  const statuses = new Map<string, SetDownloadStatus>();
  const lastEmit = new Map<string, number>();
  const pending = new Map<string, SetDownloadStatus>();
  const timers = new Map<string, () => void>();
  const listeners = new Set<() => void>();

  const notify = () => listeners.forEach((cb) => cb());

  function clearPending(setNum: string): void {
    pending.delete(setNum);
    timers.get(setNum)?.();
    timers.delete(setNum);
  }

  function emit(setNum: string, status: SetDownloadStatus | null): void {
    clearPending(setNum);
    if (status === null) {
      lastEmit.delete(setNum);
      if (!statuses.delete(setNum)) return;
    } else {
      statuses.set(setNum, status);
      lastEmit.set(setNum, options.now());
    }
    notify();
  }

  return {
    publish(setNum, status) {
      const current = statuses.get(setNum);
      if (status && status.kind === 'downloading' && current?.kind === 'downloading') {
        if (current.done === status.done && current.total === status.total) {
          clearPending(setNum);
          return;
        }
        const wait = (lastEmit.get(setNum) ?? 0) + throttleMs - options.now();
        if (wait <= 0) {
          emit(setNum, status);
          return;
        }
        // The latest value wins; one trailing flush delivers it.
        pending.set(setNum, status);
        if (!timers.has(setNum)) {
          timers.set(
            setNum,
            options.schedule(() => {
              timers.delete(setNum);
              const latest = pending.get(setNum);
              if (latest) emit(setNum, latest);
            }, wait),
          );
        }
        return;
      }
      emit(setNum, status);
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    get(setNum) {
      return statuses.get(setNum) ?? null;
    },
  };
}

const appStore = createOfflineStore({
  now: () => Date.now(),
  schedule: (fn, ms) => {
    const id = setTimeout(fn, ms);
    return () => clearTimeout(id);
  },
});

export const publishOfflineStatus = appStore.publish;
export const subscribeOffline = appStore.subscribe;
export const getOfflineStatus = appStore.get;

/** The saving-for-offline status of one set; null while the card should show nothing. */
export function useOfflineStatus(setNum: string): SetDownloadStatus | null {
  return useSyncExternalStore(
    subscribeOffline,
    () => getOfflineStatus(setNum),
    () => null,
  );
}
