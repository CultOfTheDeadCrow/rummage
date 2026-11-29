import type { Catalog, SetFile, SetPartRecord, SetRecord, SyncState } from './types';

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

export interface Repositories {
  sets: SetsRepository;
  progress: ProgressRepository;
  syncState: SyncStateRepository;
  catalog: CatalogRepository;
}
