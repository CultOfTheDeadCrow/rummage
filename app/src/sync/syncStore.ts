import { useSyncExternalStore } from 'react';

// What the screens know about sync: the key, the switch, the last result and whether the latest
// attempt could not reach the server. The engine publishes; Settings and the Sets list subscribe.
// The state object is the same until something changes, so useSyncExternalStore does not loop.

export interface SyncStatus {
  /** True once the stored sync state has been read. */
  loaded: boolean;
  key: string | null;
  /** No key could be created on this device (storage refused it); sync stays off. */
  keyFailed: boolean;
  enabled: boolean;
  running: boolean;
  lastSyncedAt: string | null;
  /** A stored short code ('key-rejected', 'clock-ahead', ...), or null. */
  lastError: string | null;
  /** The invite code the user entered for the sync server, or null. */
  inviteCode: string | null;
  /** The latest attempt failed at the network level (never shown as an error). */
  offlineNow: boolean;
  /** Counts up after every sync that applied or removed a set, so lists know to reload. */
  revision: number;
}

export interface SyncStore {
  get(): SyncStatus;
  publish(patch: Partial<SyncStatus>): void;
  subscribe(cb: () => void): () => void;
}

const INITIAL: SyncStatus = {
  loaded: false,
  key: null,
  keyFailed: false,
  enabled: true,
  running: false,
  lastSyncedAt: null,
  lastError: null,
  inviteCode: null,
  offlineNow: false,
  revision: 0,
};

export function createSyncStore(): SyncStore {
  let state: SyncStatus = { ...INITIAL };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    publish(patch) {
      const next = { ...state, ...patch };
      const changed = (Object.keys(next) as (keyof SyncStatus)[]).some((k) => next[k] !== state[k]);
      if (!changed) return;
      state = next;
      listeners.forEach((cb) => cb());
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/** The app's store. */
export const syncStore = createSyncStore();

export function useSyncState(): SyncStatus {
  return useSyncExternalStore(syncStore.subscribe, syncStore.get, syncStore.get);
}
