import { CatalogError } from '../catalog/fetchJson';
import { isValidSetNum } from '../catalog/setNum';
import type { Repositories } from '../data/repositories';
import type { SetFile, SyncSetEntry } from '../data/types';
import type { OfflineDownloads } from '../offline/offlineDownloads';
import { releaseRemovedSet } from '../offline/releaseRemovedSet';
import type { RestoreStore } from './restoreStore';
import type { SyncResultBatch } from './syncEngine';

// Restoring sets the device does not have (SYNC-07, D-12) and releasing the ones another device
// removed (SYNC-06). Every sync result is handed to `handle`:
//
// - a 'not-on-device' result with a live remote entry and a valid set number gets a card at once,
//   then its set file is downloaded and `restoreSet` writes the set and its clamped counts in one
//   transaction, and its images go to the offline downloader (which saves one set at a time);
// - at most RESTORE_POOL_SIZE set files are in flight, started in plain code-unit order of setNum;
// - being offline gives the neutral 'waiting' state and the next sync tries again; any other failure
//   gives 'failed', which only the card's Retry runs again;
// - a 'removed' result cancels that set's image downloads, then drops the images no live set uses.
//
// All state is in memory: an app closed mid-restore finds the set missing at the next sync.

/** How many set files are fetched at once (T-06-27). */
export const RESTORE_POOL_SIZE = 2;

export interface RestorerDeps {
  repositories: Pick<Repositories, 'sync'>;
  fetchSetFile(setNum: string): Promise<SetFile>;
  downloads: Pick<OfflineDownloads, 'enqueueSet' | 'cancel' | 'dropImages'>;
  store: RestoreStore;
  /** Makes the Sets list reload. */
  publishRevision(): void;
  /** The current time as a 24-character UTC ISO string. */
  now(): string;
}

export interface Restorer {
  /** Takes one finished sync; returns at once, the work runs in the background and never rejects. */
  handle(batch: SyncResultBatch): void;
  /** Runs a failed restore again; does nothing for any other set. */
  retry(setNum: string): void;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function createRestorer(deps: RestorerDeps): Restorer {
  const { repositories, store } = deps;
  // Sets waiting for a free slot, and sets whose fetch is running: both show 'restoring'.
  const queue: { setNum: string; remote: SyncSetEntry }[] = [];
  const active = new Set<string>();
  // The remote entry of every set that is waiting or failed, for the next try.
  const remotes = new Map<string, SyncSetEntry>();

  async function run(setNum: string, remote: SyncSetEntry): Promise<void> {
    try {
      const file = await deps.fetchSetFile(setNum);
      const result = await repositories.sync.restoreSet(file, remote, deps.now());
      store.clear(setNum);
      remotes.delete(setNum);
      deps.publishRevision();
      // A set that was added by hand meanwhile already queued its own images.
      if (result === 'restored') deps.downloads.enqueueSet(file, file.parts);
    } catch (e) {
      const offline = e instanceof CatalogError && e.kind === 'offline';
      remotes.set(setNum, remote);
      store.publish({ setNum, state: offline ? 'waiting' : 'failed', name: null });
      if (!offline) {
        console.warn(`Could not restore ${setNum}:`, e instanceof Error ? e.name : 'error');
      }
    }
  }

  function pump(): void {
    while (active.size < RESTORE_POOL_SIZE && queue.length > 0) {
      const next = queue.shift();
      if (!next) break;
      active.add(next.setNum);
      void run(next.setNum, next.remote).finally(() => {
        active.delete(next.setNum);
        pump();
      });
    }
  }

  function start(setNum: string, remote: SyncSetEntry): void {
    store.publish({ setNum, state: 'restoring', name: null });
    queue.push({ setNum, remote });
  }

  async function release(setNum: string, unusedImageUrls: string[]): Promise<void> {
    await releaseRemovedSet(setNum, unusedImageUrls, deps.downloads);
    deps.publishRevision();
  }

  return {
    handle(batch) {
      const missing: string[] = [];
      for (const setNum of Object.keys(batch.results).sort(byCodeUnit)) {
        const result = batch.results[setNum];
        const remote = batch.remote.sets[setNum];
        if (result.kind === 'removed') {
          void release(setNum, result.unusedImageUrls);
        } else if (result.kind === 'not-on-device' && remote && remote.deletedAt === null) {
          if (isValidSetNum(setNum)) missing.push(setNum);
        }
      }

      // A waiting or failed set the sync no longer reports as missing (it was added by hand, or
      // another device removed it) has nothing left to restore.
      for (const entry of store.list()) {
        if (entry.state !== 'restoring' && !missing.includes(entry.setNum)) {
          store.clear(entry.setNum);
          remotes.delete(entry.setNum);
        }
      }

      for (const setNum of missing) {
        const remote = batch.remote.sets[setNum];
        const current = store.get(setNum);
        if (active.has(setNum) || current?.state === 'restoring') continue;
        if (current?.state === 'failed') {
          // Only Retry runs it again, but Retry should use the newest remote entry.
          remotes.set(setNum, remote);
          continue;
        }
        start(setNum, remote);
      }
      pump();
    },

    retry(setNum) {
      const remote = remotes.get(setNum);
      if (store.get(setNum)?.state !== 'failed' || !remote) return;
      start(setNum, remote);
      pump();
    },
  };
}

// The app's restorer, set by SyncStartup so the Sets list's Retry button can reach it.
let appRestorer: Restorer | null = null;

export function registerAppRestorer(restorer: Restorer | null): void {
  appRestorer = restorer;
}

/** Runs a failed restore again (the card's Retry button). */
export function retryRestore(setNum: string): void {
  appRestorer?.retry(setNum);
}
