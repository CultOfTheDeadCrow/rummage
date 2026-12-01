import type { Dexie, Transaction } from 'dexie';

import { pileTotals } from '../../fromSetFile';
import type { SetPartRecord } from '../../types';

// The Dexie schema as an append-only list (RESEARCH Open Question 6, T-02-13). A later phase adds an
// entry with the next version number, listing only the stores that change, and never edits an entry
// that has shipped: phones hold databases created from it. Dexie upgrades a stored database by
// running the entries above its stored version when it opens.
export interface DexieVersion {
  version: number;
  stores: Record<string, string>;
  /** Runs once, inside the upgrade transaction, when a stored database moves up to this version. */
  upgrade?: (tx: Transaction) => Promise<void>;
}

// Version 2: every set row gains `piles`, derived from its part rows. Only awaited reads and
// updates, no synchronous modify callback (RESEARCH Pitfall 5): Dexie's upgrade transaction commits
// as soon as no request is pending, so an await on anything but the transaction's own tables would
// let it close early. No found count is touched; the upgrade only adds `piles`.
async function backfillPiles(tx: Transaction): Promise<void> {
  const setNums = (await tx.table('sets').toCollection().primaryKeys()) as string[];
  for (const setNum of setNums) {
    const parts = (await tx
      .table('set_parts')
      .where('setNum')
      .equals(setNum)
      .toArray()) as SetPartRecord[];
    await tx.table('sets').update(setNum, { piles: pileTotals(parts) });
  }
}

export const DEXIE_VERSIONS: DexieVersion[] = [
  {
    version: 1,
    stores: {
      sets: 'setNum',
      set_parts: '[setNum+partNum+colorId],setNum',
      ui_state: 'setNum',
      sync_state: 'id',
    },
  },
  {
    // change_log is first written by plan 03-02 (history, D-06); it is declared here so the phase
    // ships exactly one new version. catalog holds the one cached families/categories row.
    version: 2,
    stores: { change_log: '++id,setNum', catalog: 'key' },
    upgrade: backfillPiles,
  },
  {
    // image_gone holds one row `{ url, at }` per image the proxy permanently does not have (a 404,
    // D-02): the start-up resume never asks for it again. `url` is the image's imgUrl as the set
    // rows store it. No upgrade function: an older database simply gains an empty store.
    version: 3,
    stores: { image_gone: 'url' },
  },
];

/** Declares every version on a Dexie instance, in order. */
export function applyVersions(db: Dexie, versions: DexieVersion[]): void {
  for (const { version, stores, upgrade } of versions) {
    const declared = db.version(version).stores(stores);
    if (upgrade) declared.upgrade(upgrade);
  }
}
