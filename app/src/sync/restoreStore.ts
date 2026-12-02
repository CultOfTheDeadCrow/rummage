import { useSyncExternalStore } from 'react';

// What the Sets list knows about sets being restored from sync (D-12): one entry per set that is on
// the server but not on this device. In memory only: an app closed mid-restore finds the set missing
// at the next sync and restores it again. The snapshot is the same array until something changes, so
// useSyncExternalStore does not loop.

export type RestoreState = 'restoring' | 'waiting' | 'failed';

export interface RestoreEntry {
  setNum: string;
  state: RestoreState;
  /** The set's name when it is known before the data arrives; null shows the set number. */
  name: string | null;
}

export interface RestoreStore {
  /** Adds the entry or replaces the one for the same set number. */
  publish(entry: RestoreEntry): void;
  clear(setNum: string): void;
  get(setNum: string): RestoreEntry | null;
  /** Every entry, sorted by setNum in plain code-unit order; the same array until a change. */
  list(): readonly RestoreEntry[];
  subscribe(cb: () => void): () => void;
}

const NONE: readonly RestoreEntry[] = [];

export function createRestoreStore(): RestoreStore {
  const entries = new Map<string, RestoreEntry>();
  let snapshot: readonly RestoreEntry[] = NONE;
  const listeners = new Set<() => void>();

  function changed(): void {
    snapshot = [...entries.values()].sort((a, b) =>
      a.setNum < b.setNum ? -1 : a.setNum > b.setNum ? 1 : 0,
    );
    listeners.forEach((cb) => cb());
  }

  return {
    publish(entry) {
      const current = entries.get(entry.setNum);
      if (current && current.state === entry.state && current.name === entry.name) return;
      entries.set(entry.setNum, { ...entry });
      changed();
    },
    clear(setNum) {
      if (entries.delete(setNum)) changed();
    },
    get: (setNum) => entries.get(setNum) ?? null,
    list: () => snapshot,
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** The app's store. */
export const restoreStore = createRestoreStore();

export function useRestoreEntries(): readonly RestoreEntry[] {
  return useSyncExternalStore(restoreStore.subscribe, restoreStore.list, () => NONE);
}
