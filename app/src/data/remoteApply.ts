import { entryFromRow } from '../sync/document';
import { entriesEqual, remoteWins, sortFound } from '../sync/merge';
import { pileTotals, toPartRecords, toSetRecord, toTombstone } from './fromSetFile';
import type { FoundTriple, SetFile, SetPartRecord, SetRecord, SyncSetEntry } from './types';

// The decision of SyncRepository.applyRemoteSet, as pure functions both engines call inside their
// own transaction, so the rules cannot drift between Dexie and memory. The caller reads the current
// row and parts inside the transaction and performs the write the plan names.

/** The found triples (count > 0) of a set's part rows, sorted by (partNum, colorId). */
export function foundTriples(parts: readonly SetPartRecord[]): FoundTriple[] {
  return sortFound(
    parts.filter((p) => p.found > 0).map((p): FoundTriple => [p.partNum, p.colorId, p.found]),
  );
}

/** `row` with updatedAt and deletedAt no later than `nowIso`, or null when nothing is later (D-21). */
export function clampTimestamps(row: SetRecord, nowIso: string): SetRecord | null {
  const updatedLate = row.updatedAt > nowIso;
  const deletedLate = row.deletedAt !== null && row.deletedAt > nowIso;
  if (!updatedLate && !deletedLate) return null;
  return {
    ...row,
    updatedAt: updatedLate ? nowIso : row.updatedAt,
    deletedAt: deletedLate ? nowIso : row.deletedAt,
  };
}

export type RemotePlan =
  | { kind: 'not-on-device' | 'kept-local' | 'unchanged' }
  | { kind: 'remove'; tombstone: SetRecord }
  | {
      kind: 'apply';
      /** Only the parts whose count changes, with the new count. */
      changed: { partNum: string; colorId: number; found: number }[];
      /** The row to store: counts, piles and the remote's updatedAt, onShoppingList, currentPile. */
      next: SetRecord;
    };

/**
 * Decides what one remote entry does to the local row. `row` and `parts` are what the caller just
 * read inside its transaction (D-14); `row` is undefined for a set that was never stored.
 */
export function planRemote(
  row: SetRecord | undefined,
  parts: readonly SetPartRecord[],
  remoteIn: SyncSetEntry,
): RemotePlan {
  const remote: SyncSetEntry = { ...remoteIn, found: sortFound(remoteIn.found) };
  const remoteIsTombstone = remote.deletedAt !== null;

  if (!row) return { kind: remoteIsTombstone ? 'unchanged' : 'not-on-device' };

  if (row.deletedAt !== null) {
    // A removed set stays removed unless the remote is newer (plan 06-10 restores that case); an
    // older remote live entry must not bring a deliberately removed set back.
    if (remoteIsTombstone) return { kind: 'unchanged' };
    const local = entryFromRow({ set: row, found: [] });
    return { kind: remoteWins(remote, local) ? 'not-on-device' : 'kept-local' };
  }

  const local = entryFromRow({ set: row, found: foundTriples(parts) });
  if (!remoteWins(remote, local)) {
    return { kind: entriesEqual(remote, local) ? 'unchanged' : 'kept-local' };
  }

  if (remoteIsTombstone) {
    const deletedAt = remote.deletedAt as string;
    return {
      kind: 'remove',
      tombstone: { ...toTombstone(row, deletedAt), updatedAt: remote.updatedAt },
    };
  }

  const counts = new Map<string, number>();
  for (const [partNum, colorId, count] of remote.found)
    counts.set(`${partNum}\u0000${colorId}`, count);

  const changed: { partNum: string; colorId: number; found: number }[] = [];
  const nextParts = parts.map((p) => {
    const next = Math.max(
      0,
      Math.min(p.required, counts.get(`${p.partNum}\u0000${p.colorId}`) ?? 0),
    );
    if (next !== p.found) changed.push({ partNum: p.partNum, colorId: p.colorId, found: next });
    return { ...p, found: next };
  });
  const next: SetRecord = {
    ...row,
    updatedAt: remote.updatedAt,
    onShoppingList: remote.onShoppingList,
    currentPile: remote.currentPile,
    partsFound: nextParts.reduce((sum, p) => sum + p.found, 0),
    piles: pileTotals(nextParts),
  };
  const same =
    changed.length === 0 &&
    JSON.stringify([
      next.updatedAt,
      next.onShoppingList,
      next.currentPile,
      next.partsFound,
      next.piles,
    ]) ===
      JSON.stringify([
        row.updatedAt,
        row.onShoppingList,
        row.currentPile,
        row.partsFound,
        row.piles,
      ]);
  return same ? { kind: 'unchanged' } : { kind: 'apply', changed, next };
}

/**
 * The rows SyncRepository.restoreSet writes for a set the device does not have (SYNC-07): the set row
 * and part rows of the downloaded file, each count min(remote count, required) (a part the remote
 * does not list is 0, a remote part the file does not know is ignored), partsFound and piles from
 * those rows, the remote's updatedAt verbatim, onShoppingList and currentPile from the remote,
 * addedAt `nowIso`. Both engines write exactly this inside their transaction.
 */
export function restoredRows(
  file: SetFile,
  remote: SyncSetEntry,
  nowIso: string,
): { set: SetRecord; parts: SetPartRecord[] } {
  const counts = new Map<string, number>();
  for (const [partNum, colorId, count] of remote.found)
    counts.set(`${partNum}\u0000${colorId}`, count);
  const parts = toPartRecords(file).map((p) => ({
    ...p,
    found: Math.max(0, Math.min(p.required, counts.get(`${p.partNum}\u0000${p.colorId}`) ?? 0)),
  }));
  const set: SetRecord = {
    ...toSetRecord(file, nowIso),
    updatedAt: remote.updatedAt,
    onShoppingList: remote.onShoppingList,
    currentPile: remote.currentPile,
    partsFound: parts.reduce((sum, p) => sum + p.found, 0),
    piles: pileTotals(parts),
  };
  return { set, parts };
}
