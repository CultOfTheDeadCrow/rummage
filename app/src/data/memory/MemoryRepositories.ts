import {
  assertChange,
  isEntryOfPart,
  nextCount,
  nextUpdatedAt,
  toEntryWithoutId,
} from '../changes';
import {
  imageUrlsOf,
  pileTotals,
  toPartRecords,
  toSetRecord,
  toTombstone,
  unusedUrls,
} from '../fromSetFile';
import { clampTimestamps, foundTriples, planRemote, restoredRows } from '../remoteApply';
import {
  HISTORY_KEEP,
  HISTORY_PAGE,
  type ApplyRemoteResult,
  type RemovedSet,
  type Repositories,
} from '../repositories';
import type { Catalog, ChangeEntry, PileSort, SetPartRecord, SetRecord, SyncState } from '../types';

// In-memory implementation of all three repositories. It backs the app until the user picks a
// storage engine (plan 02-07), and it backs UI tests. Rows are returned as copies, so callers can
// never mutate what is stored.

// Plain code-unit comparison (not localeCompare), so every implementation orders alike.
function compare<T extends string | number>(a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byPartThenColor(a: SetPartRecord, b: SetPartRecord): number {
  return compare(a.partNum, b.partNum) || compare(a.colorId, b.colorId);
}

// A copy of a stored set row, so callers cannot mutate the stored `piles` entries.
function copySet(set: SetRecord): SetRecord {
  return { ...set, piles: set.piles.map((p) => ({ ...p })) };
}

function copyCatalog(catalog: Catalog): Catalog {
  return {
    families: catalog.families.map((f) => ({ ...f })),
    categories: catalog.categories.map((c) => ({ ...c })),
    fetchedAt: catalog.fetchedAt,
  };
}

export function createMemoryRepositories(): Repositories {
  const sets = new Map<string, SetRecord>();
  const parts = new Map<string, SetPartRecord[]>(); // kept sorted by (partNum, colorId)
  let syncState: SyncState = {
    syncKey: null,
    lastSyncedAt: null,
    lastError: null,
    syncEnabled: true,
    inviteCode: null,
  };
  let catalog: Catalog | null = null;
  // The per-set view settings, one row per set like the ui_state store.
  const uiRows = new Map<string, { hideFound?: boolean; pileSort?: PileSort }>();
  const gone = new Map<string, string>(); // url -> when it was marked "no image"
  const changes = new Map<string, ChangeEntry[]>(); // per set, oldest first
  let nextEntryId = 1; // one counter for the whole store, like an auto-increment key

  // The body of a removal, shared by removeSet and the remote tombstone of applyRemoteSet, so the
  // two cannot drift: the set's rows, history and Hide found flag go, the row becomes `tombstone`.
  function tombstoneSet(row: SetRecord, tombstone: SetRecord): RemovedSet {
    const setNum = row.setNum;
    const removed = imageUrlsOf(row, parts.get(setNum) ?? []);
    const used = new Set<string>();
    for (const live of sets.values()) {
      if (live.deletedAt !== null || live.setNum === setNum) continue;
      for (const url of imageUrlsOf(live, parts.get(live.setNum) ?? [])) used.add(url);
    }

    sets.set(setNum, tombstone);
    parts.delete(setNum);
    changes.delete(setNum);
    uiRows.delete(setNum);
    const unusedImageUrls = unusedUrls(removed, used);
    for (const url of unusedImageUrls) gone.delete(url);
    return { setNum, unusedImageUrls };
  }

  // The one "Synced from another device" line of a merge that changed counts (D-15). While the newest
  // entry already is a sync entry it gets the merge's time and end count instead of a new row. It
  // names no part, so Undo has nothing to undo.
  function recordSyncEntry(setNum: string, from: number, to: number, nowIso: string): void {
    const log = changes.get(setNum) ?? [];
    const newest = log[log.length - 1];
    if (newest && newest.kind === 'sync') {
      newest.at = nowIso;
      newest.to = to;
      return;
    }
    log.push({
      id: nextEntryId++,
      setNum,
      partNum: '',
      colorId: 0,
      partName: '',
      colorName: '',
      from,
      to,
      kind: 'sync',
      at: nowIso,
    });
    if (log.length > HISTORY_KEEP) log.splice(0, log.length - HISTORY_KEEP);
    changes.set(setNum, log);
  }

  // The decision and write of one remote entry (D-14), shared by applyRemoteSet and restoreSet.
  function applyRemote(
    setNum: string,
    remote: Parameters<typeof planRemote>[2],
    nowIso: string,
  ): ApplyRemoteResult {
    const row = sets.get(setNum);
    const rows = row && row.deletedAt === null ? (parts.get(setNum) ?? []) : [];
    const plan = planRemote(row, rows, remote);
    if (plan.kind === 'remove') {
      const removed = tombstoneSet(row as SetRecord, plan.tombstone);
      return { kind: 'removed', unusedImageUrls: removed.unusedImageUrls };
    }
    if (plan.kind !== 'apply') return { kind: plan.kind };
    const before = row?.partsFound ?? 0;
    for (const c of plan.changed) {
      const part = rows.find((p) => p.partNum === c.partNum && p.colorId === c.colorId);
      if (part) part.found = c.found;
    }
    sets.set(setNum, copySet(plan.next));
    // Only a merge that changed counts leaves a history line; a changed shopping flag or pile does not.
    if (plan.changed.length > 0) recordSyncEntry(setNum, before, plan.next.partsFound, nowIso);
    return {
      kind: 'applied',
      changed: plan.changed,
      partsFoundBefore: before,
      partsFoundAfter: plan.next.partsFound,
    };
  }

  return {
    sets: {
      async listSets() {
        return [...sets.values()]
          .filter((s) => s.deletedAt === null)
          .sort((a, b) => compare(b.addedAt, a.addedAt) || compare(a.setNum, b.setNum))
          .map(copySet);
      },

      async getSet(setNum) {
        const set = sets.get(setNum);
        return set && set.deletedAt === null ? copySet(set) : null;
      },

      // A live set that has never been counted stores no pile (CR-01); see the Dexie engine.
      async setCurrentPile(setNum, familyId) {
        const set = sets.get(setNum);
        if (!set) return;
        if (set.deletedAt === null && set.partsFound === 0 && set.currentPile === null) return;
        sets.set(setNum, { ...set, currentPile: familyId });
      },

      async addSet(file, nowIso) {
        // A removed set (tombstone row) is stored again from scratch below (D-08).
        if (sets.get(file.setNum)?.deletedAt === null) return 'already-present';

        // Build and check every row before storing anything, so a bad row leaves no trace.
        const rows = toPartRecords(file);
        const seen = new Set<string>();
        rows.forEach((row, index) => {
          if (
            typeof row.partNum !== 'string' ||
            row.partNum === '' ||
            !Number.isInteger(row.colorId)
          ) {
            throw new Error(`addSet ${file.setNum}: part ${index} has an invalid key`);
          }
          const key = `${row.partNum}\u0000${row.colorId}`;
          if (seen.has(key)) {
            throw new Error(`addSet ${file.setNum}: part ${index} repeats an earlier key`);
          }
          seen.add(key);
        });
        const previous = sets.get(file.setNum);
        const record = toSetRecord(file, nowIso);
        if (previous) record.updatedAt = nextUpdatedAt(nowIso, previous.updatedAt);

        sets.set(file.setNum, record);
        parts.set(file.setNum, rows.sort(byPartThenColor));
        return 'added';
      },

      async loadParts(setNum) {
        return (parts.get(setNum) ?? []).map((p) => ({ ...p }));
      },

      async removeSet(setNum, nowIso) {
        const row = sets.get(setNum);
        if (!row || row.deletedAt !== null) return null;
        return tombstoneSet(row, {
          ...toTombstone(row, nowIso),
          updatedAt: nextUpdatedAt(nowIso, row.updatedAt),
        });
      },
    },

    progress: {
      async setFound(setNum, partNum, colorId, found, nowIso) {
        if (!Number.isFinite(found)) {
          throw new RangeError(`setFound: ${found} is not a finite count`);
        }
        const set = sets.get(setNum);
        const row = parts.get(setNum)?.find((p) => p.partNum === partNum && p.colorId === colorId);
        if (!set || !row) return null;

        const next = Math.max(0, Math.min(row.required, Math.trunc(found)));
        if (next === row.found) return next;
        const delta = next - row.found;
        set.partsFound += delta;
        set.updatedAt = nextUpdatedAt(nowIso, set.updatedAt);
        set.currentPile ??= row.familyId; // the first count stores the pile (CR-01)
        row.found = next;
        const entry = set.piles.find((p) => p.familyId === row.familyId);
        if (entry) entry.found += delta;
        else set.piles = pileTotals(parts.get(setNum) ?? []);
        return next;
      },

      async applyChange(setNum, partNum, colorId, change, nowIso) {
        assertChange(change);
        const set = sets.get(setNum);
        const row = parts.get(setNum)?.find((p) => p.partNum === partNum && p.colorId === colorId);
        if (!set || !row) return null;

        // An undo deletes the entry it undoes together with the count change (D-16). An entry that is
        // gone, or that belongs to another part, changes nothing: no step is undone twice.
        const log = changes.get(setNum) ?? [];
        let undoneAt = -1;
        if (change.kind === 'undo') {
          undoneAt = log.findIndex((e) => e.id === change.entryId);
          if (!isEntryOfPart(log[undoneAt], setNum, partNum, colorId)) {
            return { found: row.found, entry: null };
          }
        }

        const to = nextCount(change, row.found, row.required);
        if (to === row.found) {
          if (undoneAt >= 0) log.splice(undoneAt, 1);
          return { found: to, entry: null };
        }

        const from = row.found;
        const delta = to - from;
        set.partsFound += delta;
        set.updatedAt = nextUpdatedAt(nowIso, set.updatedAt);
        set.currentPile ??= row.familyId; // the first count stores the pile (CR-01)
        row.found = to;
        const pile = set.piles.find((p) => p.familyId === row.familyId);
        if (pile) pile.found += delta;
        else set.piles = pileTotals(parts.get(setNum) ?? []);

        if (undoneAt >= 0) {
          log.splice(undoneAt, 1);
          return { found: to, entry: null };
        }

        const entry: ChangeEntry = {
          ...toEntryWithoutId(row, from, to, change.kind, nowIso),
          id: nextEntryId++,
        };
        log.push(entry);
        if (log.length > HISTORY_KEEP) log.splice(0, log.length - HISTORY_KEEP);
        changes.set(setNum, log);
        return { found: to, entry: { ...entry } };
      },

      // Newest first by id; legacy undo rows are skipped (D-16).
      async listChanges(setNum, options) {
        const limit = options?.limit ?? HISTORY_PAGE;
        const beforeId = options?.beforeId;
        return [...(changes.get(setNum) ?? [])]
          .reverse()
          .filter((e) => e.kind !== 'undo' && (beforeId === undefined || e.id < beforeId))
          .slice(0, limit)
          .map((e) => ({ ...e }));
      },
    },

    catalog: {
      async get() {
        return catalog ? copyCatalog(catalog) : null;
      },

      async put(next) {
        catalog = copyCatalog(next);
      },
    },

    ui: {
      async getHideFound(setNum) {
        return uiRows.get(setNum)?.hideFound ?? false;
      },

      async setHideFound(setNum, hide) {
        uiRows.set(setNum, { ...uiRows.get(setNum), hideFound: hide });
      },

      async getPileSort(setNum) {
        return uiRows.get(setNum)?.pileSort ?? 'catalog';
      },

      async setPileSort(setNum, sort) {
        uiRows.set(setNum, { ...uiRows.get(setNum), pileSort: sort });
      },
    },

    images: {
      async listGone(urls) {
        return [...new Set(urls)].filter((url) => gone.has(url)).sort(compare);
      },

      async markGone(urls, nowIso) {
        for (const url of urls) gone.set(url, nowIso);
      },

      async forget(urls) {
        for (const url of urls) gone.delete(url);
      },
    },

    syncState: {
      async get() {
        return { ...syncState };
      },

      async update(patch) {
        syncState = { ...syncState, ...patch };
        return { ...syncState };
      },

      // Check and set with no await in between, so two calls at once store one key.
      async ensureSyncKey(candidate) {
        if (syncState.syncKey) return syncState.syncKey;
        syncState = { ...syncState, syncKey: candidate };
        return candidate;
      },
    },

    sync: {
      // Clamps a timestamp later than now and stores the clamp (D-21).
      async readForSync(nowIso) {
        return [...sets.values()]
          .sort((a, b) => compare(a.setNum, b.setNum))
          .map((stored) => {
            const clamped = clampTimestamps(stored, nowIso);
            if (clamped) sets.set(stored.setNum, clamped);
            const set = clamped ?? stored;
            return {
              set: copySet(set),
              found: set.deletedAt === null ? foundTriples(parts.get(set.setNum) ?? []) : [],
            };
          });
      },

      // Synchronous from the read to the write: nothing can change the row in between (D-14).
      async applyRemoteSet(setNum, remote, nowIso) {
        return applyRemote(setNum, remote, nowIso);
      },

      // Synchronous from the read to the write, so the set row and its counts land together (SYNC-07).
      async restoreSet(file, remote, nowIso) {
        const row = sets.get(file.setNum);
        if (row?.deletedAt === null) return applyRemote(file.setNum, remote, nowIso);
        // No live row: only a remote that is not beaten by a local tombstone restores the set.
        const plan = planRemote(row, [], remote);
        if (plan.kind === 'kept-local' || plan.kind === 'unchanged') return { kind: plan.kind };
        const { set, parts: rows } = restoredRows(file, remote, nowIso);
        sets.set(file.setNum, set);
        parts.set(file.setNum, rows.sort(byPartThenColor));
        return 'restored';
      },
    },
  };
}
