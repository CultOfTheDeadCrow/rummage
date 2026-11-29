import { toPartRecords, toSetRecord } from '../fromSetFile';
import type { Repositories } from '../repositories';
import type { SetPartRecord, SetRecord, SyncState } from '../types';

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

export function createMemoryRepositories(): Repositories {
  const sets = new Map<string, SetRecord>();
  const parts = new Map<string, SetPartRecord[]>(); // kept sorted by (partNum, colorId)
  let syncState: SyncState = { syncKey: null, lastSyncedAt: null, lastError: null };

  return {
    sets: {
      async listSets() {
        return [...sets.values()]
          .filter((s) => s.deletedAt === null)
          .sort((a, b) => compare(b.addedAt, a.addedAt) || compare(a.setNum, b.setNum))
          .map((s) => ({ ...s }));
      },

      async getSet(setNum) {
        const set = sets.get(setNum);
        return set ? { ...set } : null;
      },

      async addSet(file, nowIso) {
        if (sets.has(file.setNum)) return 'already-present';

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
        const record = toSetRecord(file, nowIso);

        sets.set(file.setNum, record);
        parts.set(file.setNum, rows.sort(byPartThenColor));
        return 'added';
      },

      async loadParts(setNum) {
        return (parts.get(setNum) ?? []).map((p) => ({ ...p }));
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
        set.partsFound += next - row.found;
        set.updatedAt = nowIso;
        row.found = next;
        return next;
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
    },
  };
}
