import type { Repositories } from '../data/repositories';
import { getProgress, type SyncApiResult } from './api';
import { cleanKey, generateKey, keyProblem } from './key';
import { getSyncEngine, type SyncEngine } from './syncEngine';

// The two ways a device changes its sync key by hand (SYNC-03, SYNC-04). A key is only ever typed
// into the in-app entry screen: never a link or URL (D-04). The candidate key is checked with a GET
// before anything is saved, so a mistyped or unknown key changes nothing (D-07). The key goes only
// to the api module (its Authorization header); nothing here logs it.

/** What `checkEnteredKey` found in what the user typed or pasted. */
export type EnteredKeyCheck =
  | { kind: 'ok'; key: string }
  /** Not 26 characters after cleaning; `count` is the true cleaned length (a long paste is not cut). */
  | { kind: 'length'; count: number }
  /** A character outside the Crockford alphabet, such as U or a symbol. */
  | { kind: 'character' }
  /** The cleaned key is the one this device already uses. */
  | { kind: 'same' };

/**
 * Cleans what the user entered (Crockford-lenient, D-06) and says whether it can be tried: a bad
 * character is reported before the length, and the key this device already uses is `same`.
 */
export function checkEnteredKey(raw: string, currentKey: string | null): EnteredKeyCheck {
  const cleaned = cleanKey(raw);
  const problem = keyProblem(cleaned);
  if (problem === 'character') return { kind: 'character' };
  if (problem === 'length') return { kind: 'length', count: cleaned.length };
  if (cleaned === currentKey) return { kind: 'same' };
  return { kind: 'ok', key: cleaned };
}

/** What the flows need from the network and the engine; tests pass fakes. */
export interface KeyFlowDeps {
  getProgress(key: string): Promise<SyncApiResult>;
  engine(): Pick<SyncEngine, 'reload' | 'sync'>;
  newKey(): string;
}

const defaultDeps: KeyFlowDeps = {
  getProgress: (key) => getProgress(key),
  engine: () => getSyncEngine(),
  newKey: () => generateKey(),
};

/** Publishes the stored key and starts a sync under it without waiting for the sync. */
async function adopt(engine: Pick<SyncEngine, 'reload' | 'sync'>): Promise<void> {
  try {
    await engine.reload();
  } catch (e) {
    // The key is stored; the screens catch up on the next reload.
    console.warn('Could not reload the sync state:', e instanceof Error ? e.name : 'error');
  }
  void engine.sync('key');
}

export type UseExistingKeyResult = 'saved' | 'unknown' | 'offline' | 'error' | 'cancelled';

/**
 * Asks the server for the candidate key first (D-07). Only an existing document saves the key,
 * clears the last-synced time and last error, and starts a sync whose PUT merges this device's sets
 * into that key's document and applies the reply (D-05): nothing local is dropped. A 404, no
 * connection, a bad reply, a failed local save or a Cancel (an aborted `signal`) saves nothing and
 * leaves the current key as it was. Offline is not recorded as a sync error.
 */
export async function useExistingKey(
  repositories: Repositories,
  key: string,
  signal?: AbortSignal,
  deps: KeyFlowDeps = defaultDeps,
): Promise<UseExistingKeyResult> {
  const answer = await deps.getProgress(key);
  if (signal?.aborted) return 'cancelled';
  if (answer.kind === 'unknown-key') return 'unknown';
  if (answer.kind === 'offline') return 'offline';
  if (answer.kind !== 'ok') return 'error';

  try {
    await repositories.syncState.update({ syncKey: key, lastSyncedAt: null, lastError: null });
  } catch (e) {
    console.warn('Could not save the sync key:', e instanceof Error ? e.name : 'error');
    return 'error';
  }
  await adopt(deps.engine());
  return 'saved';
}

/**
 * Replaces this device's key with a new random one in one write (D-08). Every set stays on the
 * device, the old key's server document is left alone (D-10: there is no delete), and the first push
 * under the new key is started without waiting for it, so an offline or failed push never undoes the
 * new key. Rejects when the local save fails, with the old key still in place.
 */
export async function generateNewKey(
  repositories: Repositories,
  deps: KeyFlowDeps = defaultDeps,
): Promise<void> {
  const key = deps.newKey();
  await repositories.syncState.update({ syncKey: key, lastSyncedAt: null, lastError: null });
  await adopt(deps.engine());
}
