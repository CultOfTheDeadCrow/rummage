import type {
  ApplyResult,
  Catalog,
  Change,
  ChangeEntry,
  SetFile,
  SetPartRecord,
  SetRecord,
  SyncState,
} from './types';

/** How many history entries are kept per set (D-05). */
export const HISTORY_LIMIT = 10;

// The only way screens and catalog code reach storage (APP-02). Engines implement these in plainly
// named files; createRepositories is the single platform-split file. Later phases add methods
// (remove, current pile, shopping-list switch, refresh) when they need them.

export interface SetsRepository {
  /** Sets with deletedAt null, ordered by addedAt descending, then setNum ascending. */
  listSets(): Promise<SetRecord[]>;

  /** One set, or null when it is not stored. */
  getSet(setNum: string): Promise<SetRecord | null>;

  /**
   * Stores the set row and every part row in one write, so a failure leaves neither behind.
   * A set that is already stored is left unchanged and gives 'already-present'.
   */
  addSet(file: SetFile, nowIso: string): Promise<'added' | 'already-present'>;

  /** Part rows of one set ordered by partNum, then colorId, ascending. [] for an unknown set. */
  loadParts(setNum: string): Promise<SetPartRecord[]>;

  /**
   * Stores the pile (colour family id) the user is viewing, or null to clear it (D-14). Changes
   * nothing else: the set's updatedAt and every count stay as they are, because looking at a pile
   * is not progress. An unknown set changes nothing and resolves.
   */
  setCurrentPile(setNum: string, familyId: string | null): Promise<void>;
}

export interface ProgressRepository {
  /**
   * Stores a found count: fractions are truncated, then the value is clamped to 0..required. In the
   * same write the set's partsFound moves by the delta, the set's `piles` entry for the part's
   * family moves by the same delta and its updatedAt becomes nowIso. A count
   * equal to the stored one changes nothing (updatedAt stays). Returns the stored value, or null
   * (changing nothing) when the part does not exist. Rejects with a RangeError, storing nothing,
   * when `found` is not a finite number.
   */
  setFound(
    setNum: string,
    partNum: string,
    colorId: number,
    found: number,
    nowIso: string,
  ): Promise<number | null>;

  /**
   * One counting step of the sorting screen. The new count is clamped to 0..required (step: found
   * plus or minus 1; fill: required; undo: found plus delta). When it differs from the stored count,
   * the part row, the set's partsFound, its `piles` entry, its updatedAt and a new ChangeEntry
   * (partName and colorName copied from the part row, `at` = nowIso) are written, and the set's
   * entries are pruned to the newest HISTORY_LIMIT, all in one write. An unchanged count writes
   * nothing and returns `{ found, entry: null }`. An unknown set or part returns null. A step delta
   * other than 1 or -1, or an undo delta that is not a finite integer, rejects with a RangeError
   * before anything is stored.
   */
  applyChange(
    setNum: string,
    partNum: string,
    colorId: number,
    change: Change,
    nowIso: string,
  ): Promise<ApplyResult | null>;

  /** The set's history, newest first, at most HISTORY_LIMIT entries; [] for an unknown set. */
  listChanges(setNum: string): Promise<ChangeEntry[]>;
}

export interface SyncStateRepository {
  /** The stored sync state; every field null when nothing is stored. */
  get(): Promise<SyncState>;

  /** Merges the given fields into the stored state and returns the result. */
  update(patch: Partial<SyncState>): Promise<SyncState>;
}

export interface CatalogRepository {
  /** The cached families and categories, or null when nothing is cached yet. */
  get(): Promise<Catalog | null>;

  /** Replaces the cached catalog in one write. */
  put(catalog: Catalog): Promise<void>;
}

export interface UiStateRepository {
  /** The stored "Hide found" flag of a set; false when nothing is stored for it (D-13). */
  getHideFound(setNum: string): Promise<boolean>;

  /**
   * Stores the "Hide found" flag of a set. Changes nothing else: the set row, its updatedAt
   * included, stays as it is, because a display preference is not progress.
   */
  setHideFound(setNum: string, hide: boolean): Promise<void>;
}

export interface Repositories {
  sets: SetsRepository;
  progress: ProgressRepository;
  syncState: SyncStateRepository;
  catalog: CatalogRepository;
  ui: UiStateRepository;
}
