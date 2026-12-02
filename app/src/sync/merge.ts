import type { FoundTriple, SyncDocument, SyncSetEntry } from '../data/types';

// The sync merge, the same rules as server/sync/src/merge.rs (checked against the shared fixtures
// in server/sync/tests/fixtures/merge/). Pure: no I/O and no clock read. Timestamps are the fixed
// 24-character UTC form and are compared as plain strings, never as Date objects.

const cmp = <T extends string | number>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);

/** Sorts by (partNum, colorId), partNum in plain code-unit order, colorId numerically. */
export function sortFound(found: readonly FoundTriple[]): FoundTriple[] {
  return found
    .map((t): FoundTriple => [t[0], t[1], t[2]])
    .sort((a, b) => cmp(a[0], b[0]) || cmp(a[1], b[1]));
}

/**
 * Does `remote` replace `local`? The newer updatedAt wins; anything else keeps `local`. (The
 * tie-break on equal updatedAt follows with the shared fixtures.)
 */
export function remoteWins(remote: SyncSetEntry, local: SyncSetEntry): boolean {
  return remote.updatedAt > local.updatedAt;
}

/** The same sync-relevant content, found lists sorted. */
export function entriesEqual(a: SyncSetEntry, b: SyncSetEntry): boolean {
  return (
    JSON.stringify([a.updatedAt, a.deletedAt, a.onShoppingList, a.currentPile, a.found]) ===
    JSON.stringify([b.updatedAt, b.deletedAt, b.onShoppingList, b.currentPile, b.found])
  );
}

/** Union of both documents; per set the newer updatedAt wins completely. */
export function mergeDocuments(
  stored: SyncDocument,
  incoming: SyncDocument,
  nowIso: string,
): { ok: SyncDocument } | { error: 'clock_ahead' } {
  void nowIso;
  const sets: Record<string, SyncSetEntry> = { ...stored.sets };
  for (const setNum of Object.keys(incoming.sets)) {
    const entry = incoming.sets[setNum];
    const current = sets[setNum];
    if (!current || remoteWins(entry, current)) sets[setNum] = entry;
  }
  return { ok: { schemaVersion: 1, sets } };
}
