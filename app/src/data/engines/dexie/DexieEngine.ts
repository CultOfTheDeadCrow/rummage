import { Dexie, type Table } from 'dexie';

import { toPartRecords, toSetRecord } from '../../fromSetFile';
import type { SetFile, SetPartRecord, SetRecord, SyncState } from '../../types';
import type { SpikeEngine } from '../types';

// The Dexie candidate for the storage pick (APP-03), implementing only the spike subset (D-05).
// The schema is the spec's data model: ui_state and sync_state stay empty in Phase 2.
type PartKey = [string, string, number];

export class RummageDexie extends Dexie {
  sets!: Table<SetRecord, string>;
  set_parts!: Table<SetPartRecord, PartKey>;
  ui_state!: Table<{ setNum: string; hideFound: boolean }, string>;
  sync_state!: Table<SyncState & { id: number }, number>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      sets: 'setNum',
      set_parts: '[setNum+partNum+colorId],setNum',
      ui_state: 'setNum',
      sync_state: 'id',
    });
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

export type DexieEngine = SpikeEngine & { readonly db: RummageDexie };

export function createDexieEngine(name: string): DexieEngine {
  const db = new RummageDexie(name);

  async function guarded<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (e) {
      if (!isLostConnection(e)) throw e;
      db.close();
      await db.open();
      return op();
    }
  }

  return {
    label: 'Dexie (IndexedDB)',
    db,

    sets: {
      getSet: (setNum) => guarded(async () => (await db.sets.get(setNum)) ?? null),

      addSet: (file: SetFile, nowIso: string) =>
        guarded(() =>
          db.transaction('rw', db.sets, db.set_parts, async () => {
            if (await db.sets.get(file.setNum)) return 'already-present' as const;
            // Any failure aborts the whole transaction, so no set row is left without its parts.
            await db.sets.add(toSetRecord(file, nowIso));
            await db.set_parts.bulkAdd(toPartRecords(file));
            return 'added' as const;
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
      setFound: (setNum, partNum, colorId, found, nowIso) =>
        guarded(() =>
          db.transaction('rw', db.set_parts, db.sets, async () => {
            const part = await db.set_parts.get([setNum, partNum, colorId]);
            if (!part) return null;
            const next = Math.max(0, Math.min(part.required, found));
            if (next === part.found) return next;
            await db.set_parts.update([setNum, partNum, colorId], { found: next });
            await db.sets
              .where('setNum')
              .equals(setNum)
              .modify((s) => {
                s.partsFound += next - part.found;
                s.updatedAt = nowIso;
              });
            return next;
          }),
        ),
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
