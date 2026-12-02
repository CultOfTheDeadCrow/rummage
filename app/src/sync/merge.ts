import type { FoundTriple, SyncDocument, SyncSetEntry } from '../data/types';

// The sync merge, the same rules as server/sync/src/merge.rs and checked against the same JSON
// fixtures (server/sync/tests/fixtures/merge/). Pure: no I/O and no clock read, the caller passes
// `nowIso`. Timestamps are the fixed 24-character UTC form, so they are compared as plain strings
// (never as Date objects); only the two cutoffs below are computed with Date arithmetic and
// formatted back with toISOString. Comparisons are plain code-unit comparisons, never the
// locale-aware kind, so every device and the server order alike.

/** Tombstones whose deletedAt is older than this many days are dropped from a merge result. */
export const TOMBSTONE_DAYS = 90;

/** How far ahead of the server's clock an incoming timestamp may be, in seconds. */
export const CLOCK_SKEW_SECONDS = 300;

const DAY_MS = 24 * 60 * 60 * 1000;

const cmp = <T extends string | number | boolean>(a: T, b: T): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** Sorts by (partNum, colorId), partNum in plain code-unit order, colorId numerically. */
export function sortFound(found: readonly FoundTriple[]): FoundTriple[] {
  return found
    .map((t): FoundTriple => [t[0], t[1], t[2]])
    .sort((a, b) => cmp(a[0], b[0]) || cmp(a[1], b[1]));
}

/** Element-wise by (partNum, colorId, count); a shorter prefix is smaller. */
export function compareFound(a: readonly FoundTriple[], b: readonly FoundTriple[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const order = cmp(a[i][0], b[i][0]) || cmp(a[i][1], b[i][1]) || cmp(a[i][2], b[i][2]);
    if (order !== 0) return order;
  }
  return cmp(a.length, b.length);
}

// found, then onShoppingList (false < true), then currentPile (null smallest, then string order).
function compareTail(a: SyncSetEntry, b: SyncSetEntry): number {
  const found = compareFound(a.found, b.found);
  if (found !== 0) return found;
  const shopping = cmp(a.onShoppingList, b.onShoppingList);
  if (shopping !== 0) return shopping;
  if (a.currentPile === b.currentPile) return 0;
  if (a.currentPile === null) return -1;
  if (b.currentPile === null) return 1;
  return cmp(a.currentPile, b.currentPile);
}

/**
 * Does `remote` replace `local`? The newer updatedAt wins. On equal updatedAt there is one total
 * order, so two devices always converge: a tombstone beats a live entry, then found, then
 * onShoppingList (true wins), then currentPile (null smallest). dataVersion is never compared. A
 * full tie keeps `local`. Both found lists must already be sorted.
 */
export function remoteWins(remote: SyncSetEntry, local: SyncSetEntry): boolean {
  if (remote.updatedAt !== local.updatedAt) return remote.updatedAt > local.updatedAt;
  if ((remote.deletedAt !== null) !== (local.deletedAt !== null)) return remote.deletedAt !== null;
  return compareTail(remote, local) > 0;
}

/** The same sync-relevant content (everything except dataVersion); found lists must be sorted. */
export function entriesEqual(a: SyncSetEntry, b: SyncSetEntry): boolean {
  return a.updatedAt === b.updatedAt && a.deletedAt === b.deletedAt && compareTail(a, b) === 0;
}

function sorted(entry: SyncSetEntry): SyncSetEntry {
  return { ...entry, found: sortFound(entry.found) };
}

/**
 * Merges the incoming document into the stored one: the newer entry per set wins completely (see
 * remoteWins; on a full tie the stored entry stays), a set on one side only is kept, found lists are
 * sorted, and tombstones older than 90 days are dropped from the whole result. An incoming document
 * with any updatedAt or deletedAt later than now + 300 s is rejected as clock_ahead before anything
 * is merged.
 */
export function mergeDocuments(
  stored: SyncDocument,
  incoming: SyncDocument,
  nowIso: string,
): { ok: SyncDocument } | { error: 'clock_ahead' } {
  const nowMs = new Date(nowIso).getTime();
  const limit = new Date(nowMs + CLOCK_SKEW_SECONDS * 1000).toISOString();
  for (const entry of Object.values(incoming.sets)) {
    if (entry.updatedAt > limit) return { error: 'clock_ahead' };
    if (entry.deletedAt !== null && entry.deletedAt > limit) return { error: 'clock_ahead' };
  }

  const merged = new Map<string, SyncSetEntry>();
  for (const setNum of Object.keys(stored.sets)) merged.set(setNum, sorted(stored.sets[setNum]));
  for (const setNum of Object.keys(incoming.sets)) {
    const entry = sorted(incoming.sets[setNum]);
    const current = merged.get(setNum);
    if (!current || remoteWins(entry, current)) merged.set(setNum, entry);
  }

  const cutoff = new Date(nowMs - TOMBSTONE_DAYS * DAY_MS).toISOString();
  const sets: Record<string, SyncSetEntry> = {};
  for (const setNum of [...merged.keys()].sort(cmp)) {
    const entry = merged.get(setNum) as SyncSetEntry;
    if (entry.deletedAt !== null && entry.deletedAt < cutoff) continue;
    sets[setNum] = entry;
  }
  return { ok: { schemaVersion: 1, sets } };
}
