// Wire types: exactly the camelCase JSON the pipeline writes (server/pipeline/src/output.rs:39-76).
// Option fields are `null` in the JSON.
export interface IndexEntry {
  setNum: string;
  name: string;
  year: number;
  numParts: number;
  imgUrl: string | null;
}

export interface SetFilePart {
  partNum: string;
  name: string;
  colorId: number;
  colorName: string;
  colorHex: string; // 6 hex digits, no '#'
  isTrans: boolean;
  familyId: string;
  categoryId: number;
  elementId: string | null;
  sizeKey: number | null;
  quantity: number;
  imgUrl: string | null;
}

export interface SetFile {
  setNum: string;
  name: string;
  year: number;
  imgUrl: string | null;
  dataVersion: string;
  parts: SetFilePart[];
  spares: SetFilePart[];
}

// Local records. Timestamps are ISO-8601 UTC strings: they match the sync document, sort
// lexicographically and need no conversion in Phase 6.
export interface SetRecord {
  setNum: string;
  name: string;
  year: number;
  imgUrl: string | null;
  dataVersion: string;
  addedAt: string;
  updatedAt: string;
  deletedAt: string | null;
  onShoppingList: boolean;
  currentPile: string | null;
  // Denormalised sums so the Sets list needs no part scan.
  partsRequired: number;
  partsFound: number;
  // Per-family totals, so a set's card and pile rail need no part scan. Derived and local only:
  // kept in step with every found-count write, recomputable from set_parts, and never part of the
  // Phase 6 sync document.
  piles: PileTotal[];
}

/**
 * How the pile rail is ordered (D-18): most pieces left first, fewest left first, the catalog's
 * family order (the default) or by family name. Stored per set on this device only.
 */
export type PileSort = 'most-left' | 'fewest-left' | 'catalog' | 'a-z';

/** One colour pile of a set: how many pieces it needs and how many are found. */
export interface PileTotal {
  familyId: string;
  required: number;
  found: number;
}

// Key: (setNum, partNum, colorId). Spares are not stored locally (RESEARCH A12).
export interface SetPartRecord {
  setNum: string;
  partNum: string;
  colorId: number;
  required: number;
  found: number;
  name: string;
  colorName: string;
  colorHex: string;
  isTrans: boolean;
  familyId: string;
  categoryId: number;
  elementId: string | null;
  sizeKey: number | null;
  imgUrl: string | null;
}

// One counting step, as the sorting screen asks for it. `undo` carries the opposite delta of the
// history entry being undone (applied clamped, never restored as an absolute value) and that
// entry's id: storage deletes the entry in the same write and records no entry of its own (D-16).
// ChangeKind keeps 'undo' because rows of that kind written before D-16 still exist on devices.
// 'sync' is the one summary line of a merge from another device (D-15): it names no part (partNum '',
// colorId 0, empty names), `from` and `to` are the set's found total before and after, and it has no
// Undo. It is never part of a Change, only of a stored entry.
export type ChangeKind = 'step' | 'fill' | 'undo' | 'sync';

export type Change =
  | { kind: 'step'; delta: 1 | -1 }
  | { kind: 'fill' }
  | { kind: 'undo'; delta: number; entryId: number };

// One row of the per-set history (D-05, D-06). partName and colourName are copied from the part row
// so the history needs no join. Local only, never part of the Phase 6 sync document.
export interface ChangeEntry {
  id: number;
  setNum: string;
  partNum: string;
  colorId: number;
  partName: string;
  colorName: string;
  from: number;
  to: number;
  kind: ChangeKind;
  at: string; // ISO-8601 UTC
}

/** What applyChange stored: the part's count after the change and the history entry, if any. */
export interface ApplyResult {
  found: number;
  entry: ChangeEntry | null;
}

export interface SyncState {
  syncKey: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  /** The Sync switch (D-11). A stored row without the field means true. */
  syncEnabled: boolean;
  /**
   * The family invite code the sync server asks for before it saves a new sync key; null until the
   * user enters one. A stored row without the field means null.
   */
  inviteCode: string | null;
}

// The sync document (SYNC-05, SYNC-06): exactly the JSON the sync service stores, one entry per set.
// Timestamps are the fixed 24-character UTC form `YYYY-MM-DDTHH:MM:SS.mmmZ`, so plain string
// comparison is the merge. History, piles and ui state are never part of it.
/** One found count: [partNum, colorId, count], count > 0. */
export type FoundTriple = [string, number, number];

export interface SyncSetEntry {
  updatedAt: string;
  deletedAt: string | null;
  dataVersion: string;
  onShoppingList: boolean;
  currentPile: string | null;
  /** Sorted by (partNum, colorId) in plain code-unit order; a tombstone's list is []. */
  found: FoundTriple[];
}

export interface SyncDocument {
  schemaVersion: 1;
  sets: Record<string, SyncSetEntry>;
}

// The colour-family and part-category lists, fetched once and cached locally so sorting works
// offline once a set has been added.
export interface CatalogFamily {
  id: string;
  name: string;
  swatchHex: string; // 6 hex digits, no '#'
  sortOrder: number;
}

export interface CatalogCategory {
  id: number;
  name: string;
  sortOrder: number;
}

export interface Catalog {
  families: CatalogFamily[];
  categories: CatalogCategory[];
  fetchedAt: string;
}
