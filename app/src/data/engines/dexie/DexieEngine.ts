import { Dexie, type EntityTable, type Table } from 'dexie';

import {
  assertChange,
  isEntryOfPart,
  nextCount,
  nextUpdatedAt,
  toEntryWithoutId,
} from '../../changes';
import {
  imageUrlsOf,
  pileTotals,
  toPartRecords,
  toSetRecord,
  toTombstone,
  unusedUrls,
} from '../../fromSetFile';
import { clampTimestamps, foundTriples, planRemote, restoredRows } from '../../remoteApply';
import {
  HISTORY_KEEP,
  HISTORY_PAGE,
  type ApplyRemoteResult,
  type RemovedSet,
  type Repositories,
  type SyncSetRow,
} from '../../repositories';
import type {
  Catalog,
  ChangeEntry,
  PileSort,
  SetFile,
  SetPartRecord,
  SetRecord,
  SyncSetEntry,
  SyncState,
} from '../../types';
import type { SpikeEngine } from '../types';
import { applyVersions, DEXIE_VERSIONS } from './schema';

// The Dexie engine (the storage pick, APP-03): the spike variant and the app's repositories.
// The schema is the spec's data model: ui_state holds the per-set Hide found flag; sync_state stays empty until a later phase.
type PartKey = [string, string, number];
// A row stored before the Sync switch existed has no syncEnabled: that reads as on (D-11). A row
// stored before the invite code existed has no inviteCode: that reads as null.
type SyncRow = Omit<SyncState, 'syncEnabled' | 'inviteCode'> & {
  id: number;
  syncEnabled?: boolean;
  inviteCode?: string | null;
};

const SYNC_ROW_ID = 1;
const CATALOG_KEY = 'catalog';
const EMPTY_SYNC: SyncState = {
  syncKey: null,
  lastSyncedAt: null,
  lastError: null,
  syncEnabled: true,
  inviteCode: null,
};

export class RummageDexie extends Dexie {
  sets!: Table<SetRecord, string>;
  set_parts!: Table<SetPartRecord, PartKey>;
  ui_state!: Table<{ setNum: string; hideFound?: boolean; pileSort?: PileSort }, string>;
  sync_state!: Table<SyncRow, number>;
  catalog!: Table<{ key: string } & Catalog, string>;
  change_log!: EntityTable<ChangeEntry, 'id'>;
  image_gone!: Table<{ url: string; at: string }, string>;

  constructor(name: string) {
    super(name);
    applyVersions(this, DEXIE_VERSIONS);
  }
}

// WebKit drops the IndexedDB connection after backgrounding (RESEARCH Pitfall 6). It is a
// recoverable state: close, reopen and retry once; a second failure is the caller's problem.
function isLostConnection(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.name === 'DatabaseClosedError') return true;
  return e.name === 'UnknownError' && /connection.*lost/i.test(e.message);
}

// Dexie.maxKey is one shared array ([[]]); the same array twice inside one key counts as a cycle and
// is an invalid key, so every slot of the upper bound gets its own copy.
function maxKey(): typeof Dexie.maxKey {
  return Array.isArray(Dexie.maxKey) ? [[]] : Dexie.maxKey;
}

function toSyncState(row: SyncRow): SyncState {
  return {
    syncKey: row.syncKey,
    lastSyncedAt: row.lastSyncedAt,
    lastError: row.lastError,
    syncEnabled: row.syncEnabled ?? true,
    inviteCode: row.inviteCode ?? null,
  };
}

// addedAt descending, then setNum ascending (plain code-unit comparison, like the other engines).
function bySetListOrder(a: SetRecord, b: SetRecord): number {
  if (a.addedAt !== b.addedAt) return a.addedAt < b.addedAt ? 1 : -1;
  if (a.setNum === b.setNum) return 0;
  return a.setNum < b.setNum ? -1 : 1;
}

export type DexieEngine = SpikeEngine & { readonly db: RummageDexie };

export function createDexieEngine(name: string): DexieEngine {
  const db = new RummageDexie(name);

  // The reopen is single-flight. When the connection drops, every operation in flight fails together;
  // if each one called close() and open() itself, the second close() would cancel the first open() and
  // every write would be lost. `generation` counts successful reopens, so an operation that failed
  // before someone else's reopen finished just retries instead of closing the fresh connection.
  let reopening: Promise<void> | null = null;
  let generation = 0;

  function reopen(seen: number): Promise<void> {
    if (generation !== seen) return Promise.resolve();
    if (!reopening) {
      reopening = (async () => {
        db.close();
        await db.open();
        generation++;
      })().finally(() => {
        reopening = null;
      });
    }
    return reopening;
  }

  async function guarded<T>(op: () => Promise<T>): Promise<T> {
    const seen = generation;
    try {
      return await op();
    } catch (e) {
      if (!isLostConnection(e)) throw e;
      await reopen(seen);
      return op();
    }
  }

  // The tables a removal touches; every transaction that removes a set opens all of them.
  const REMOVE_TABLES = [db.sets, db.set_parts, db.change_log, db.ui_state, db.image_gone] as const;

  // The body of a removal, run inside a transaction over REMOVE_TABLES and shared by removeSet and
  // the remote tombstone of applyRemoteSet, so the two cannot drift. The set's part rows are read
  // before they are deleted, and the other live sets' images are read in the same transaction, so
  // the reference check (D-09) sees one consistent state.
  async function tombstoneInTx(row: SetRecord, tombstone: SetRecord): Promise<RemovedSet> {
    const setNum = row.setNum;
    const ownParts = await db.set_parts.where('setNum').equals(setNum).toArray();
    const removed = imageUrlsOf(row, ownParts);

    const used = new Set<string>();
    const liveSets = await db.sets
      .filter((s) => s.deletedAt === null && s.setNum !== setNum)
      .toArray();
    for (const live of liveSets) {
      const liveParts = await db.set_parts.where('setNum').equals(live.setNum).toArray();
      for (const url of imageUrlsOf(live, liveParts)) used.add(url);
    }

    await db.set_parts.where('setNum').equals(setNum).delete();
    await db.change_log.where('setNum').equals(setNum).delete();
    await db.ui_state.delete(setNum);
    await db.sets.put(tombstone);
    // The "no image" marks of the unused URLs go with the tombstone (D-09); a mark of a URL
    // another live set uses stays.
    const unusedImageUrls = unusedUrls(removed, used);
    await db.image_gone.bulkDelete(unusedImageUrls);
    return { setNum, unusedImageUrls };
  }

  // Keeps the newest HISTORY_KEEP entries of a set: primary keys of the set's entries ascend by id.
  // The count is a cheap index read; the keys are fetched only when something must go.
  async function pruneHistory(setNum: string): Promise<void> {
    const kept = await db.change_log.where('setNum').equals(setNum).count();
    if (kept > HISTORY_KEEP) {
      const keys = await db.change_log.where('setNum').equals(setNum).primaryKeys();
      await db.change_log.bulkDelete(keys.slice(0, keys.length - HISTORY_KEEP));
    }
  }

  // The one "Synced from another device" line of a merge that changed counts (D-15), written in the
  // merge's own transaction. While the newest entry already is a sync entry the merge updates that
  // entry's time and end count instead of adding a row. It names no part, so Undo has nothing to undo.
  async function recordSyncEntry(
    setNum: string,
    from: number,
    to: number,
    nowIso: string,
  ): Promise<void> {
    const newest = await db.change_log.where('setNum').equals(setNum).last();
    if (newest && newest.kind === 'sync') {
      await db.change_log.update(newest.id, { at: nowIso, to });
      return;
    }
    const fields: Omit<ChangeEntry, 'id'> = {
      setNum,
      partNum: '',
      colorId: 0,
      partName: '',
      colorName: '',
      from,
      to,
      kind: 'sync',
      at: nowIso,
    };
    await db.change_log.add(fields as ChangeEntry);
    await pruneHistory(setNum);
  }

  // The decision and write of one remote entry, run inside a transaction over REMOVE_TABLES and
  // shared by applyRemoteSet and restoreSet (D-14).
  async function applyRemoteInTx(
    setNum: string,
    remote: SyncSetEntry,
    nowIso: string,
  ): Promise<ApplyRemoteResult> {
    const row = await db.sets.get(setNum);
    const parts =
      row && row.deletedAt === null
        ? await db.set_parts.where('setNum').equals(setNum).toArray()
        : [];
    const plan = planRemote(row, parts, remote);
    if (plan.kind === 'remove') {
      const removed = await tombstoneInTx(row as SetRecord, plan.tombstone);
      return { kind: 'removed', unusedImageUrls: removed.unusedImageUrls };
    }
    if (plan.kind !== 'apply') return { kind: plan.kind };
    const before = row?.partsFound ?? 0;
    for (const c of plan.changed) {
      await db.set_parts.update([setNum, c.partNum, c.colorId], { found: c.found });
    }
    await db.sets.put(plan.next);
    // Only a merge that changed counts leaves a history line; a changed shopping flag or pile does not.
    if (plan.changed.length > 0)
      await recordSyncEntry(setNum, before, plan.next.partsFound, nowIso);
    return {
      kind: 'applied',
      changed: plan.changed,
      partsFoundBefore: before,
      partsFoundAfter: plan.next.partsFound,
    };
  }

  return {
    label: 'Dexie (IndexedDB)',
    db,

    sets: {
      // A scan, not an index lookup: the Sets list is a family's sets, not thousands of rows.
      listSets: () =>
        guarded(async () => {
          const rows = await db.sets.filter((s) => s.deletedAt === null).toArray();
          return rows.sort(bySetListOrder);
        }),

      // A removed set (tombstone row) is invisible to the app (D-08).
      getSet: (setNum) =>
        guarded(async () => {
          const row = await db.sets.get(setNum);
          return row && row.deletedAt === null ? row : null;
        }),

      addSet: (file: SetFile, nowIso: string) =>
        guarded(() =>
          db.transaction('rw', db.sets, db.set_parts, async () => {
            const existing = await db.sets.get(file.setNum);
            if (existing && existing.deletedAt === null) return 'already-present' as const;
            // Any failure aborts the whole transaction, so no set row is left without its parts.
            if (existing) {
              // A removed set is stored again from scratch: the tombstone is replaced (D-08).
              await db.set_parts.where('setNum').equals(file.setNum).delete();
              await db.sets.put({
                ...toSetRecord(file, nowIso),
                updatedAt: nextUpdatedAt(nowIso, existing.updatedAt),
              });
            } else {
              await db.sets.add(toSetRecord(file, nowIso));
            }
            await db.set_parts.bulkAdd(toPartRecords(file));
            return 'added' as const;
          }),
        ),

      // A single-field update: it touches no other field of the row (updatedAt included) and does
      // nothing for an unknown set. A live set that has never been counted (no count, no stored
      // pile) stores nothing either, so its sync entry stays blank and cannot replace saved counts
      // on another device (CR-01); its first count stores the pile instead (setFound, applyChange).
      setCurrentPile: (setNum, familyId) =>
        guarded(() =>
          db.transaction('rw', db.sets, async () => {
            const row = await db.sets.get(setNum);
            if (!row) return;
            if (row.deletedAt === null && row.partsFound === 0 && row.currentPile === null) return;
            await db.sets.update(setNum, { currentPile: familyId });
          }),
        ),

      // One transaction: the tombstone, the part rows, the history and the Hide found flag go
      // together or not at all (D-08). See tombstoneInTx.
      removeSet: (setNum, nowIso) =>
        guarded(() =>
          db.transaction('rw', ...REMOVE_TABLES, async () => {
            const row = await db.sets.get(setNum);
            if (!row || row.deletedAt !== null) return null;
            return tombstoneInTx(row, {
              ...toTombstone(row, nowIso),
              updatedAt: nextUpdatedAt(nowIso, row.updatedAt),
            });
          }),
        ),

      // Key order is partNum, then colorId (plain code-unit comparison, like SQLite BINARY).
      loadParts: (setNum) =>
        guarded(() =>
          db.set_parts
            .where('[setNum+partNum+colorId]')
            .between([setNum, Dexie.minKey, Dexie.minKey], [setNum, maxKey(), maxKey()])
            .toArray(),
        ),
    },

    progress: {
      setFound: (setNum, partNum, colorId, found, nowIso) => {
        // Checked at the repository boundary, before durable storage: a NaN would poison partsFound.
        if (!Number.isFinite(found)) {
          return Promise.reject(new RangeError(`setFound: ${found} is not a finite count`));
        }
        return guarded(() =>
          db.transaction('rw', db.set_parts, db.sets, async () => {
            const part = await db.set_parts.get([setNum, partNum, colorId]);
            if (!part) return null;
            const next = Math.max(0, Math.min(part.required, Math.trunc(found)));
            if (next === part.found) return next;
            await db.set_parts.update([setNum, partNum, colorId], { found: next });
            const set = await db.sets.get(setNum);
            if (set) {
              const delta = next - part.found;
              const entry = set.piles?.find((p) => p.familyId === part.familyId);
              // A set row with no entry for this family cannot be moved by a delta: recompute from
              // the part rows (already updated above), inside the same transaction.
              const piles = entry
                ? set.piles.map((p) => (p === entry ? { ...p, found: p.found + delta } : p))
                : pileTotals(await db.set_parts.where('setNum').equals(setNum).toArray());
              await db.sets.update(setNum, {
                partsFound: set.partsFound + delta,
                updatedAt: nextUpdatedAt(nowIso, set.updatedAt),
                piles,
                // The first count of a set stores the counted part's pile (CR-01).
                currentPile: set.currentPile ?? part.familyId,
              });
            }
            return next;
          }),
        );
      },

      applyChange: (setNum, partNum, colorId, change, nowIso) => {
        // Validated first: nothing reaches durable storage for a change that cannot be stored.
        try {
          assertChange(change);
        } catch (e) {
          return Promise.reject(e);
        }
        return guarded(() =>
          db.transaction('rw', db.set_parts, db.sets, db.change_log, async () => {
            const part = await db.set_parts.get([setNum, partNum, colorId]);
            if (!part) return null;
            const set = await db.sets.get(setNum);
            if (!set) return null;

            // An undo deletes the entry it undoes in this same transaction (D-16). An entry that is
            // gone, or that belongs to another part, changes nothing: no step is undone twice.
            let undone: number | null = null;
            if (change.kind === 'undo') {
              const original = await db.change_log.get(change.entryId);
              if (!isEntryOfPart(original, setNum, partNum, colorId)) {
                return { found: part.found, entry: null };
              }
              undone = original.id;
            }

            const to = nextCount(change, part.found, part.required);
            if (to === part.found) {
              if (undone !== null) await db.change_log.delete(undone);
              return { found: to, entry: null };
            }

            await db.set_parts.update([setNum, partNum, colorId], { found: to });
            const delta = to - part.found;
            const pile = set.piles?.find((p) => p.familyId === part.familyId);
            // Same missing-entry recompute as setFound (the part row above is already updated).
            const piles = pile
              ? set.piles.map((p) => (p === pile ? { ...p, found: p.found + delta } : p))
              : pileTotals(await db.set_parts.where('setNum').equals(setNum).toArray());
            await db.sets.update(setNum, {
              partsFound: set.partsFound + delta,
              updatedAt: nextUpdatedAt(nowIso, set.updatedAt),
              piles,
              // The first count of a set stores the counted part's pile (CR-01).
              currentPile: set.currentPile ?? part.familyId,
            });

            if (undone !== null) {
              await db.change_log.delete(undone);
              return { found: to, entry: null };
            }

            const fields = toEntryWithoutId(part, part.found, to, change.kind, nowIso);
            const id = await db.change_log.add(fields as ChangeEntry);
            await pruneHistory(setNum);
            return { found: to, entry: { ...fields, id } };
          }),
        );
      },

      // Newest first by id. A reverse walk of the setNum index that skips legacy undo rows and rows
      // at or after beforeId, and stops as soon as the page is full.
      listChanges: (setNum, options) => {
        const limit = options?.limit ?? HISTORY_PAGE;
        const beforeId = options?.beforeId;
        return guarded(() =>
          db.change_log
            .where('setNum')
            .equals(setNum)
            .reverse()
            .filter((e) => e.kind !== 'undo' && (beforeId === undefined || e.id < beforeId))
            .limit(limit)
            .toArray(),
        );
      },
    },

    syncState: {
      get: () =>
        guarded(async () => {
          const row = await db.sync_state.get(SYNC_ROW_ID);
          return row ? toSyncState(row) : { ...EMPTY_SYNC };
        }),

      update: (patch) =>
        guarded(() =>
          db.transaction('rw', db.sync_state, async () => {
            const row = await db.sync_state.get(SYNC_ROW_ID);
            const next: SyncState = { ...(row ? toSyncState(row) : EMPTY_SYNC), ...patch };
            await db.sync_state.put({ id: SYNC_ROW_ID, ...next });
            return next;
          }),
        ),

      // One transaction, so two start-up runs at once cannot store two different keys.
      ensureSyncKey: (candidate) =>
        guarded(() =>
          db.transaction('rw', db.sync_state, async () => {
            const row = await db.sync_state.get(SYNC_ROW_ID);
            if (row?.syncKey) return row.syncKey;
            const next: SyncState = {
              ...(row ? toSyncState(row) : EMPTY_SYNC),
              syncKey: candidate,
            };
            await db.sync_state.put({ id: SYNC_ROW_ID, ...next });
            return candidate;
          }),
        ),
    },

    sync: {
      // One transaction: clamps a timestamp later than now (D-21) and stores the clamp with it.
      readForSync: (nowIso) =>
        guarded(() =>
          db.transaction('rw', db.sets, db.set_parts, async () => {
            const rows = await db.sets.toArray();
            rows.sort((a, b) => (a.setNum < b.setNum ? -1 : a.setNum > b.setNum ? 1 : 0));
            const out: SyncSetRow[] = [];
            for (let set of rows) {
              const clamped = clampTimestamps(set, nowIso);
              if (clamped) {
                set = clamped;
                await db.sets.put(set);
              }
              const parts =
                set.deletedAt === null
                  ? await db.set_parts.where('setNum').equals(set.setNum).toArray()
                  : [];
              out.push({ set, found: foundTriples(parts) });
            }
            return out;
          }),
        ),

      // One transaction: the row and its parts are read here, so the decision is made against what
      // is stored now, not against anything read before the network call (D-14).
      applyRemoteSet: (setNum, remote, nowIso) =>
        guarded(() =>
          db.transaction('rw', ...REMOVE_TABLES, () => applyRemoteInTx(setNum, remote, nowIso)),
        ),

      // One transaction over the set row and its parts: the row and its counts land together or not
      // at all, so no sync can push a half-restored set (SYNC-07). A live row runs the applyRemoteSet
      // decision instead.
      restoreSet: (file, remote, nowIso) =>
        guarded(() =>
          db.transaction('rw', ...REMOVE_TABLES, async () => {
            const row = await db.sets.get(file.setNum);
            if (row && row.deletedAt === null) return applyRemoteInTx(file.setNum, remote, nowIso);
            // No live row: only a remote that is not beaten by a local tombstone restores the set.
            const plan = planRemote(row, [], remote);
            if (plan.kind === 'kept-local' || plan.kind === 'unchanged') {
              return { kind: plan.kind } as ApplyRemoteResult;
            }
            const { set, parts } = restoredRows(file, remote, nowIso);
            await db.set_parts.where('setNum').equals(file.setNum).delete();
            await db.sets.put(set);
            await db.set_parts.bulkAdd(parts);
            return 'restored' as const;
          }),
        ),
    },

    catalog: {
      get: () =>
        guarded(async () => {
          const row = await db.catalog.get(CATALOG_KEY);
          return row
            ? { families: row.families, categories: row.categories, fetchedAt: row.fetchedAt }
            : null;
        }),

      put: (catalog) =>
        guarded(async () => {
          await db.catalog.put({ key: CATALOG_KEY, ...catalog });
        }),
    },

    ui: {
      getHideFound: (setNum) =>
        guarded(async () => (await db.ui_state.get(setNum))?.hideFound ?? false),

      // Read, merge, write in one transaction: the row holds two independent view settings and a
      // whole-row put of one would erase the other (RESEARCH Pitfall 10).
      setHideFound: (setNum, hide) =>
        guarded(() =>
          db.transaction('rw', db.ui_state, async () => {
            const row = await db.ui_state.get(setNum);
            await db.ui_state.put({ ...row, setNum, hideFound: hide });
          }),
        ),

      getPileSort: (setNum) =>
        guarded(async () => (await db.ui_state.get(setNum))?.pileSort ?? 'catalog'),

      setPileSort: (setNum, sort) =>
        guarded(() =>
          db.transaction('rw', db.ui_state, async () => {
            const row = await db.ui_state.get(setNum);
            await db.ui_state.put({ ...row, setNum, pileSort: sort });
          }),
        ),
    },

    images: {
      listGone: (urls) =>
        guarded(async () => {
          const rows = await db.image_gone.bulkGet([...urls]);
          const found = rows.flatMap((row) => (row ? [row.url] : []));
          return [...new Set(found)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        }),

      markGone: (urls, nowIso) =>
        guarded(async () => {
          await db.image_gone.bulkPut([...new Set(urls)].map((url) => ({ url, at: nowIso })));
        }),

      forget: (urls) =>
        guarded(async () => {
          await db.image_gone.bulkDelete([...urls]);
        }),
    },

    open: async () => {
      await db.open();
    },
    close: async () => {
      db.close();
    },
    destroy: async () => {
      db.close();
      await db.delete();
    },
  };
}

/** The app's storage: the repositories on the Dexie database `name` (default `rummage`, D-05). */
export async function createDexieRepositories(name = 'rummage'): Promise<Repositories> {
  const engine = createDexieEngine(name);
  // Opened now so a blocked or broken database reaches the provider's error screen, not a tap.
  await engine.open();
  return {
    sets: engine.sets,
    progress: engine.progress,
    syncState: engine.syncState,
    sync: engine.sync,
    catalog: engine.catalog,
    ui: engine.ui,
    images: engine.images,
  };
}
