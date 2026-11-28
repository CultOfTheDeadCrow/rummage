import * as SQLite from 'expo-sqlite';

import { toPartRecords, toSetRecord } from '../../fromSetFile';
import type { SetFile, SetPartRecord, SetRecord } from '../../types';
import type { SpikeEngine } from '../types';

// The expo-sqlite (web) candidate for the storage pick (APP-03), implementing only the spike
// subset (D-05). Async API only: every *Sync call needs SharedArrayBuffer and blocks the main
// thread (RESEARCH Anti-Patterns). The schema is the spec's data model.

const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE sets (
  setNum TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  year INTEGER NOT NULL,
  imgUrl TEXT,
  dataVersion TEXT NOT NULL,
  addedAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  deletedAt TEXT,
  onShoppingList INTEGER NOT NULL,
  currentPile TEXT,
  partsRequired INTEGER NOT NULL,
  partsFound INTEGER NOT NULL
);
CREATE TABLE set_parts (
  setNum TEXT NOT NULL,
  partNum TEXT NOT NULL,
  colorId INTEGER NOT NULL,
  required INTEGER NOT NULL,
  found INTEGER NOT NULL,
  name TEXT NOT NULL,
  colorName TEXT NOT NULL,
  colorHex TEXT NOT NULL,
  isTrans INTEGER NOT NULL,
  familyId TEXT NOT NULL,
  categoryId INTEGER NOT NULL,
  elementId TEXT,
  sizeKey REAL,
  imgUrl TEXT,
  PRIMARY KEY (setNum, partNum, colorId)
);
CREATE TABLE ui_state (
  setNum TEXT NOT NULL PRIMARY KEY,
  hideFound INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  syncKey TEXT,
  lastSyncedAt TEXT,
  lastError TEXT
);
`;

type SetRow = Omit<SetRecord, 'onShoppingList'> & { onShoppingList: number };
type PartRow = Omit<SetPartRecord, 'isTrans'> & { isTrans: number };

const toSet = (row: SetRow): SetRecord => ({ ...row, onShoppingList: row.onShoppingList !== 0 });
const toPart = (row: PartRow): SetPartRecord => ({ ...row, isTrans: row.isTrans !== 0 });

export type SqliteEngine = SpikeEngine & {
  /** The journal mode SQLite actually applied after open() ('' before). WAL is ignored on web. */
  journalMode(): string;
};

export function createSqliteEngine(
  fileName: string,
  options: { journal: 'default' | 'memory' },
): SqliteEngine {
  let db: SQLite.SQLiteDatabase | null = null;
  let journal = '';

  function handle(): SQLite.SQLiteDatabase {
    if (!db) throw new Error(`${fileName} is not open`);
    return db;
  }

  // withTransactionAsync is not exclusive on one connection: a second call while one is active
  // would nest, and a read started meanwhile would join the open transaction (RESEARCH Pitfall 13).
  // Every operation therefore goes through this one promise queue, in call order.
  let tail: Promise<unknown> = Promise.resolve();
  function enqueue<T>(op: () => Promise<T>): Promise<T> {
    const run = tail.then(op, op);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async function open(): Promise<void> {
    const opened = await SQLite.openDatabaseAsync(fileName);
    db = opened;
    if (options.journal === 'memory') {
      await opened.getFirstAsync('PRAGMA journal_mode=MEMORY');
    }
    const applied = await opened.getFirstAsync<{ journal_mode: string }>('PRAGMA journal_mode');
    journal = applied?.journal_mode ?? '';

    const version = await opened.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    const current = version?.user_version ?? 0;
    if (current > SCHEMA_VERSION) {
      throw new Error(`${fileName} has schema version ${current}, newer than ${SCHEMA_VERSION}`);
    }
    if (current === 0) {
      await opened.withTransactionAsync(async () => {
        await opened.execAsync(SCHEMA);
        await opened.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
      });
    }
  }

  return {
    label: `expo-sqlite (${options.journal} journal)`,
    journalMode: () => journal,

    sets: {
      getSet: (setNum) =>
        enqueue(async () => {
          const row = await handle().getFirstAsync<SetRow>(
            'SELECT * FROM sets WHERE setNum = ?',
            setNum,
          );
          return row ? toSet(row) : null;
        }),

      addSet: (file: SetFile, nowIso: string) =>
        enqueue(async () => {
          const conn = handle();
          let result: 'added' | 'already-present' = 'added';
          await conn.withTransactionAsync(async () => {
            const existing = await conn.getFirstAsync<{ setNum: string }>(
              'SELECT setNum FROM sets WHERE setNum = ?',
              file.setNum,
            );
            if (existing) {
              result = 'already-present';
              return;
            }
            const set = toSetRecord(file, nowIso);
            await conn.runAsync(
              `INSERT INTO sets (setNum, name, year, imgUrl, dataVersion, addedAt, updatedAt, deletedAt,
                 onShoppingList, currentPile, partsRequired, partsFound)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                set.setNum,
                set.name,
                set.year,
                set.imgUrl,
                set.dataVersion,
                set.addedAt,
                set.updatedAt,
                set.deletedAt,
                set.onShoppingList ? 1 : 0,
                set.currentPile,
                set.partsRequired,
                set.partsFound,
              ],
            );
            // A failing row throws out of the transaction callback, which rolls everything back.
            const statement = await conn.prepareAsync(
              `INSERT INTO set_parts (setNum, partNum, colorId, required, found, name, colorName,
                 colorHex, isTrans, familyId, categoryId, elementId, sizeKey, imgUrl)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            );
            try {
              for (const p of toPartRecords(file)) {
                await statement.executeAsync([
                  p.setNum,
                  p.partNum,
                  p.colorId,
                  p.required,
                  p.found,
                  p.name,
                  p.colorName,
                  p.colorHex,
                  p.isTrans ? 1 : 0,
                  p.familyId,
                  p.categoryId,
                  p.elementId,
                  p.sizeKey,
                  p.imgUrl,
                ]);
              }
            } finally {
              await statement.finalizeAsync();
            }
          });
          return result;
        }),

      loadParts: (setNum) =>
        enqueue(async () => {
          const rows = await handle().getAllAsync<PartRow>(
            'SELECT * FROM set_parts WHERE setNum = ? ORDER BY partNum, colorId',
            setNum,
          );
          return rows.map(toPart);
        }),
    },

    progress: {
      setFound: (setNum, partNum, colorId, found, nowIso) =>
        enqueue(async () => {
          const conn = handle();
          let stored = null as number | null;
          await conn.withTransactionAsync(async () => {
            const part = await conn.getFirstAsync<{ required: number; found: number }>(
              'SELECT required, found FROM set_parts WHERE setNum = ? AND partNum = ? AND colorId = ?',
              setNum,
              partNum,
              colorId,
            );
            if (!part) return;
            const next = Math.max(0, Math.min(part.required, found));
            stored = next;
            if (next === part.found) return;
            await conn.runAsync(
              'UPDATE set_parts SET found = ? WHERE setNum = ? AND partNum = ? AND colorId = ?',
              next,
              setNum,
              partNum,
              colorId,
            );
            await conn.runAsync(
              'UPDATE sets SET partsFound = partsFound + ?, updatedAt = ? WHERE setNum = ?',
              next - part.found,
              nowIso,
              setNum,
            );
          });
          return stored;
        }),
    },

    open,
    close: async () => {
      const conn = db;
      db = null;
      if (conn) await conn.closeAsync();
    },
    destroy: async () => {
      const conn = db;
      db = null;
      if (conn) await conn.closeAsync();
      try {
        await SQLite.deleteDatabaseAsync(fileName);
      } catch {
        // A file that does not exist yet is the normal case for a first run.
      }
    },
  };
}
