import type {
  ApplyResult,
  Catalog,
  Change,
  ChangeEntry,
  FoundTriple,
  PileSort,
  SetFile,
  SetPartRecord,
  SetRecord,
  SyncSetEntry,
  SyncState,
} from './types';

/** How many history entries are kept per set (D-17). Older ones are pruned as new ones are stored. */
export const HISTORY_KEEP = 200;

/** How many history entries one page of the Recent changes sheet shows (D-17). */
export const HISTORY_PAGE = 10;

/** Which page of a set's history listChanges reads. */
export interface ChangePage {
  /** At most this many entries; HISTORY_PAGE when omitted. */
  limit?: number;
  /** Only entries older than this id (the id of the last entry already shown). */
  beforeId?: number;
}

/** What removeSet reports: the removed set and the cached images no other live set still uses (D-09). */
export interface RemovedSet {
  setNum: string;
  /** Distinct part and set image URLs of the removed set that no live set uses, in plain code-unit order. */
  unusedImageUrls: string[];
}

// The only way screens and catalog code reach storage (APP-02). Engines implement these in plainly
// named files; createRepositories is the single platform-split file. Later phases add methods
// (shopping-list switch, refresh) when they need them.

export interface SetsRepository {
  /** Sets with deletedAt null, ordered by addedAt descending, then setNum ascending. */
  listSets(): Promise<SetRecord[]>;

  /** One set, or null when it is not stored or has been removed (a tombstone is invisible). */
  getSet(setNum: string): Promise<SetRecord | null>;

  /**
   * Stores the set row and every part row in one write, so a failure leaves neither behind.
   * A set that is already stored is left unchanged and gives 'already-present'. A removed set (a
   * tombstone row) is stored again from scratch: 'added', 0 found, a new addedAt (D-08).
   */
  addSet(file: SetFile, nowIso: string): Promise<'added' | 'already-present'>;

  /** Part rows of one set ordered by partNum, then colorId, ascending. [] for an unknown set. */
  loadParts(setNum: string): Promise<SetPartRecord[]>;

  /**
   * Stores the pile (colour family id) the user is viewing, or null to clear it (D-14). Changes
   * nothing else: the set's updatedAt and every count stay as they are, because looking at a pile
   * is not progress. An unknown set changes nothing and resolves. A live set that has never been
   * counted (partsFound 0 and no stored pile) stores nothing, so its sync entry stays blank and
   * cannot replace saved counts elsewhere (CR-01); the set's first count stores the pile instead
   * (see ProgressRepository.setFound and applyChange).
   */
  setCurrentPile(setNum: string, familyId: string | null): Promise<void>;

  /**
   * Removes a set (D-06 to D-09). One write tombstones the row (deletedAt = updatedAt = nowIso,
   * partsFound 0, currentPile null, piles [], onShoppingList false; setNum, name, year, imgUrl,
   * dataVersion, addedAt and partsRequired are kept for sync) and deletes the set's part rows, its
   * history entries and its Hide found flag. Returns the set's image URLs that no other live set
   * uses (D-09), or null for an unknown or already removed set, which changes nothing. In the same
   * write the "no image" marks (ImagesRepository) of those unused URLs are deleted; a mark of a URL
   * another live set uses stays.
   */
  removeSet(setNum: string, nowIso: string): Promise<RemovedSet | null>;
}

export interface ProgressRepository {
  /**
   * Stores a found count: fractions are truncated, then the value is clamped to 0..required. In the
   * same write the set's partsFound moves by the delta, the set's `piles` entry for the part's
   * family moves by the same delta and its updatedAt becomes nowIso. A count
   * equal to the stored one changes nothing (updatedAt stays). When the set has no stored pile, the
   * same write stores the counted part's familyId as currentPile (CR-01). Returns the stored value, or null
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
   * plus or minus 1; fill: required; undo: found plus delta). For a step or a fill, when the count
   * differs from the stored one, the part row, the set's partsFound, its `piles` entry, its
   * updatedAt and a new ChangeEntry (partName and colorName copied from the part row, `at` = nowIso)
   * are written, and the set's entries are pruned to the newest HISTORY_KEEP, all in one write. An
   * unchanged count writes nothing and returns `{ found, entry: null }`.
   *
   * An undo applies the clamped delta and deletes the entry `entryId` (only when it belongs to the
   * same set, part and colour) in the same write, and writes no entry of its own (D-16). When that
   * entry no longer exists, or belongs to another part, nothing changes and the result is
   * `{ found: <stored count>, entry: null }`, so a step can never be undone twice.
   *
   * When the set has no stored pile, the write that changes a count also stores the counted part's
   * familyId as currentPile (CR-01); a stored pile is kept, also when the set is counted back to 0.
   *
   * An unknown set or part returns null. A step delta other than 1 or -1, an undo delta that is not
   * a finite integer, or an undo entryId that is not a positive integer rejects with a RangeError
   * before anything is stored.
   */
  applyChange(
    setNum: string,
    partNum: string,
    colorId: number,
    change: Change,
    nowIso: string,
  ): Promise<ApplyResult | null>;

  /**
   * The set's history, newest first by id: at most `limit` entries (default HISTORY_PAGE), and only
   * entries with an id lower than `beforeId` when it is given, which is how the next page is read.
   * Rows of kind 'undo' (written before D-16) are skipped and do not count toward the limit; rows
   * of kind 'sync' (a merge from another device, D-15) are listed like any other.
   * [] for an unknown set.
   */
  listChanges(setNum: string, options?: ChangePage): Promise<ChangeEntry[]>;
}

export interface SyncStateRepository {
  /** The stored sync state; every field null when nothing is stored. */
  get(): Promise<SyncState>;

  /**
   * Merges the given fields into the stored state and returns the result. A stored row that has no
   * `syncEnabled` reads as true, and a stored false survives every later update.
   */
  update(patch: Partial<SyncState>): Promise<SyncState>;

  /**
   * Makes sure a sync key exists (SYNC-01) in one storage transaction: a stored key is kept and
   * returned, otherwise `candidate` is stored and returned. Two calls at once (React StrictMode runs
   * start-up effects twice) therefore resolve to one and the same key.
   */
  ensureSyncKey(candidate: string): Promise<string>;
}

/** One set as sync reads it: the row (tombstones included) and its found counts. */
export interface SyncSetRow {
  set: SetRecord;
  /** Triples with count > 0, sorted by (partNum, colorId) in plain code-unit order. */
  found: FoundTriple[];
}

/** What applying one remote entry did. */
export type ApplyRemoteResult =
  | {
      kind: 'applied';
      /** The parts whose stored count changed, with the new count. */
      changed: { partNum: string; colorId: number; found: number }[];
      partsFoundBefore: number;
      partsFoundAfter: number;
    }
  | { kind: 'kept-local' }
  | { kind: 'unchanged' }
  | { kind: 'removed'; unusedImageUrls: string[] }
  | { kind: 'not-on-device' };

export interface SyncRepository {
  /**
   * Every set row, tombstones included (listSets and getSet hide them), with its found triples. A
   * row whose updatedAt or deletedAt is later than `nowIso` is clamped to `nowIso` and the clamp is
   * stored in the same transaction, so a once-fast clock never wedges sync (D-21); earlier
   * timestamps stay untouched. Ordered by setNum in plain code-unit order.
   */
  readForSync(nowIso: string): Promise<SyncSetRow[]>;

  /**
   * Applies one entry of the server's reply. One transaction re-reads the current row and parts and
   * decides with the shared merge rule (remote wins only when it is newer, D-14), never from a
   * snapshot taken before the network call: a tap made meanwhile is newer and gives 'kept-local'.
   *
   * No live local row: 'not-on-device', nothing written (a remote tombstone for an unknown set is
   * 'unchanged'). A remote live entry that wins: each local part's count becomes
   * min(remote count, required), a part missing from the remote list becomes 0, remote parts unknown
   * locally are ignored; partsFound and the pile totals are recomputed from the part rows; the row's
   * updatedAt becomes the remote updatedAt verbatim; onShoppingList and currentPile come from the
   * remote; dataVersion and addedAt stay local. A remote tombstone that wins removes the set exactly
   * as removeSet does, with the remote deletedAt and updatedAt, and reports the unused image URLs.
   * The same entry applied twice gives 'unchanged' the second time.
   *
   * A winning entry that changed at least one count also writes one history entry of kind 'sync' in
   * the same transaction (D-15): partNum '', colorId 0, empty partName and colorName, `from` and `to`
   * the set's partsFound before and after, `at` = nowIso. While the set's newest entry already is a
   * sync entry it is updated (`at` = nowIso, `to` = partsFound after) instead of adding a row, and
   * the set's entries are pruned to the newest HISTORY_KEEP. Any other result, and an apply that
   * changed no count, writes no entry. History is local: readForSync never carries it.
   */
  applyRemoteSet(setNum: string, remote: SyncSetEntry, nowIso: string): Promise<ApplyRemoteResult>;

  /**
   * Restores a set the device does not have (SYNC-07, D-12) in ONE transaction, so a half-restored
   * set (a row with zero counts that a sync could push) never exists. With no live row (none, or a
   * tombstone) it writes the set row from `toSetRecord(file, nowIso)` and the part rows from
   * `toPartRecords(file)` with each found = min(remote count for that (partNum, colorId), required)
   * (absent = 0, remote parts the file does not know are ignored); partsFound and piles come from
   * those part rows; updatedAt = remote.updatedAt; onShoppingList and currentPile come from the
   * remote; addedAt = nowIso; dataVersion = file.dataVersion. It replaces a tombstone the way addSet
   * does and gives 'restored'. When a live row is already there it runs the applyRemoteSet decision
   * inside the same transaction and gives that result, writing the file's rows nowhere.
   */
  restoreSet(
    file: SetFile,
    remote: SyncSetEntry,
    nowIso: string,
  ): Promise<'restored' | ApplyRemoteResult>;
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

  /** The stored pile order of a set (`pileSort` of its ui_state row); 'catalog' when nothing is stored (D-18). */
  getPileSort(setNum: string): Promise<PileSort>;

  /**
   * Stores the pile order of a set. Changes nothing else: the set row, its updatedAt included,
   * and the "Hide found" flag stay as they are. Local view state, never synced.
   */
  setPileSort(setNum: string, sort: PileSort): Promise<void>;
}

export interface ImagesRepository {
  /**
   * The given URLs that are marked "no image" (the proxy answered 404, D-02), each once, in plain
   * code-unit order. [] when none is marked or `urls` is empty.
   */
  listGone(urls: readonly string[]): Promise<string[]>;

  /** Marks each URL "no image" at `nowIso`. Marking a URL again keeps one mark. */
  markGone(urls: readonly string[], nowIso: string): Promise<void>;

  /** Deletes the marks of the given URLs. An unmarked URL changes nothing. */
  forget(urls: readonly string[]): Promise<void>;
}

export interface Repositories {
  sets: SetsRepository;
  progress: ProgressRepository;
  syncState: SyncStateRepository;
  sync: SyncRepository;
  catalog: CatalogRepository;
  ui: UiStateRepository;
  images: ImagesRepository;
}
