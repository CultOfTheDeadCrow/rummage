import { isValidSetNum } from '../catalog/setNum';
import type { Repositories } from '../data/repositories';
import type { SetFile, SyncSetEntry } from '../data/types';
import type { OfflineDownloads } from '../offline/offlineDownloads';
import type { SyncResultBatch } from './syncEngine';
import type { RestoreStore } from './restoreStore';

// Restoring sets the device does not have (SYNC-07, D-12). TRACER: the happy path only, one set at a
// time; the pool, the waiting and failed states, Retry and the removal release come with Task 2.

/** How many set files are fetched at once (T-06-27). Not applied yet in the tracer. */
export const RESTORE_POOL_SIZE = 2;

export interface RestorerDeps {
  repositories: Pick<Repositories, 'sync'>;
  fetchSetFile(setNum: string): Promise<SetFile>;
  downloads: Pick<OfflineDownloads, 'enqueueSet'>;
  store: RestoreStore;
  /** Makes the Sets list reload. */
  publishRevision(): void;
  /** The current time as a 24-character UTC ISO string. */
  now(): string;
}

export interface Restorer {
  handle(batch: SyncResultBatch): void;
  retry(setNum: string): void;
}

export function createRestorer(deps: RestorerDeps): Restorer {
  const { repositories, store } = deps;

  async function run(setNum: string, remote: SyncSetEntry): Promise<void> {
    try {
      const file = await deps.fetchSetFile(setNum);
      await repositories.sync.restoreSet(file, remote, deps.now());
      store.clear(setNum);
      deps.downloads.enqueueSet(file, file.parts);
      deps.publishRevision();
    } catch (e) {
      console.warn(`Could not restore ${setNum}:`, e instanceof Error ? e.name : 'error');
      store.clear(setNum);
    }
  }

  return {
    handle(batch) {
      const wanted = Object.keys(batch.results)
        .filter((setNum) => batch.results[setNum].kind === 'not-on-device')
        .filter((setNum) => batch.remote.sets[setNum]?.deletedAt === null)
        .filter((setNum) => isValidSetNum(setNum) && !store.get(setNum))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      for (const setNum of wanted) store.publish({ setNum, state: 'restoring', name: null });
      void (async () => {
        for (const setNum of wanted) await run(setNum, batch.remote.sets[setNum]);
      })();
    },
    retry() {},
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
