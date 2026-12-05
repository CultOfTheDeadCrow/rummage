import type { ApplyRemoteResult, Repositories } from '../data/repositories';
import type { SyncDocument } from '../data/types';
import { drainAll as drainAllQueues } from '../sorting/queueRegistry';
import { syncApi, type SyncApi } from './api';
import { buildDocument } from './document';
import { generateKey } from './key';
import { syncStore, type SyncStore } from './syncStore';

// The sync engine (SYNC-01, SYNC-06, SYNC-08, D-11, D-14): one sync at a time. It waits for every
// queued tap to be stored, uploads the whole document, and applies the merged reply set by set with
// a decision made inside storage (applyRemoteSet), so a tap made during the request is never lost.
// A request that cannot reach the server is offline, never an error. The key is only ever handed to
// the api module (its Authorization header); nothing here logs or stores it elsewhere.

export type SyncReason =
  'start' | 'resume' | 'debounce' | 'hidden' | 'online' | 'manual' | 'enabled' | 'key' | 'invite';

/** Syncs the user started, which run even while the server waits for an invite code or has no room. */
const USER_REASONS: readonly SyncReason[] = ['manual', 'enabled', 'key', 'invite'];

/** What one finished sync applied: the server's document and the result per set in it. */
export interface SyncResultBatch {
  remote: SyncDocument;
  results: Record<string, ApplyRemoteResult>;
}

export interface SyncEngineDeps {
  repositories: Repositories;
  api: SyncApi;
  store: SyncStore;
  /** The current time as a 24-character UTC ISO string. */
  now(): string;
  /** Resolves once every queued tap is stored. */
  drainAll(): Promise<boolean>;
  newKey(): string;
}

export interface SyncEngine {
  /** Creates the key when there is none, publishes the stored state and syncs ('start'). */
  start(): Promise<void>;
  /** Syncs now; a call during a running sync makes it run once more afterwards. Never rejects. */
  sync(reason: SyncReason): Promise<void>;
  /** Re-reads the stored sync state into the store (after the key changed). */
  reload(): Promise<void>;
  /** Stores the Sync switch (D-11); turning it on syncs straight away. */
  setEnabled(on: boolean): Promise<void>;
  /** Stores the invite code the server asked for and syncs again. Never logs the code. */
  setInviteCode(code: string): Promise<void>;
  subscribeResults(cb: (batch: SyncResultBatch) => void): () => void;
}

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  const { repositories, api, store, now, newKey } = deps;
  const listeners = new Set<(batch: SyncResultBatch) => void>();
  let starting: Promise<void> | null = null;
  let inFlight: Promise<void> | null = null;
  let dirty = false;
  let latestReason: SyncReason = 'manual';

  async function reload(): Promise<void> {
    const state = await repositories.syncState.get();
    store.publish({
      loaded: true,
      key: state.syncKey,
      enabled: state.syncEnabled,
      lastSyncedAt: state.lastSyncedAt,
      lastError: state.lastError,
      inviteCode: state.inviteCode,
    });
  }

  async function runOnce(reason: SyncReason): Promise<void> {
    const state = await repositories.syncState.get();
    if (!state.syncEnabled || !state.syncKey) return;
    const key = state.syncKey;
    // While the server waits for an invite code or is full, only a sync the user started goes on.
    // Every refused new-key PUT spends the server's per-IP new-key budget, and automatic retries would
    // turn this message into "Too many sync requests" and hide the Invite code field.
    if (
      (state.lastError === 'invite-required' || state.lastError === 'capacity-reached') &&
      !USER_REASONS.includes(reason)
    ) {
      return;
    }

    store.publish({ running: true });
    // Every queued tap is stored before the document is built (D-14). A failed write does not stop
    // the sync: what is stored is still worth backing up.
    await deps.drainAll();
    const rows = await repositories.sync.readForSync(now());
    const result = await api.put(key, buildDocument(rows), {
      keepalive: reason === 'hidden',
      inviteCode: state.inviteCode,
    });

    if (result.kind === 'offline') {
      store.publish({ offlineNow: true });
      return;
    }
    if (result.kind !== 'ok') {
      const code = result.kind === 'error' ? result.code : 'server';
      await repositories.syncState.update({ lastError: code });
      store.publish({ offlineNow: false, lastError: code });
      return;
    }

    const results: Record<string, ApplyRemoteResult> = {};
    const setNums = Object.keys(result.doc.sets).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    let touched = false;
    for (const setNum of setNums) {
      const applied = await repositories.sync.applyRemoteSet(
        setNum,
        result.doc.sets[setNum],
        now(),
      );
      results[setNum] = applied;
      if (applied.kind === 'applied' || applied.kind === 'removed') touched = true;
    }
    const at = now();
    await repositories.syncState.update({ lastSyncedAt: at, lastError: null });
    store.publish({
      offlineNow: false,
      lastSyncedAt: at,
      lastError: null,
      ...(touched ? { revision: store.get().revision + 1 } : {}),
    });
    const batch: SyncResultBatch = { remote: result.doc, results };
    for (const cb of [...listeners]) cb(batch);
  }

  function sync(reason: SyncReason): Promise<void> {
    latestReason = reason;
    if (inFlight) {
      dirty = true;
      return inFlight;
    }
    inFlight = (async () => {
      try {
        do {
          dirty = false;
          try {
            await runOnce(latestReason);
          } catch (e) {
            // A storage failure ends this run quietly; the next trigger tries again.
            console.warn('Sync stopped:', e instanceof Error ? e.name : 'error');
          }
        } while (dirty);
      } finally {
        inFlight = null;
        store.publish({ running: false });
      }
    })();
    return inFlight;
  }

  function start(): Promise<void> {
    starting ??= (async () => {
      try {
        await repositories.syncState.ensureSyncKey(newKey());
      } catch (e) {
        // No key, so no sync: the Settings card says so (UI-SPEC Y2).
        console.warn('Could not create a sync key:', e instanceof Error ? e.name : 'error');
        store.publish({ loaded: true, keyFailed: true });
        return;
      }
      await reload();
      await sync('start');
    })();
    return starting;
  }

  return {
    start,
    sync,
    reload,
    async setEnabled(on) {
      await repositories.syncState.update({ syncEnabled: on });
      store.publish({ enabled: on });
      if (on) await sync('enabled');
    },
    async setInviteCode(code) {
      await repositories.syncState.update({ inviteCode: code });
      store.publish({ inviteCode: code });
      await sync('invite');
    },
    subscribeResults(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

// The app's engine, on the repositories the start-up attaches.
let attached: Repositories | null = null;
let engine: SyncEngine | null = null;

/** Gives the app's engine its storage. Attaching other repositories starts a fresh engine. */
export function attachSyncRepositories(repositories: Repositories): void {
  if (attached === repositories) return;
  attached = repositories;
  engine = null;
}

export function getSyncEngine(): SyncEngine {
  if (!attached) throw new Error('Sync storage is not attached yet');
  engine ??= createSyncEngine({
    repositories: attached,
    api: syncApi,
    store: syncStore,
    now: () => new Date().toISOString(),
    drainAll: drainAllQueues,
    newKey: () => generateKey(),
  });
  return engine;
}
