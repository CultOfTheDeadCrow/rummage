import type { Dexie } from 'dexie';

// The Dexie schema as an append-only list (RESEARCH Open Question 6, T-02-13). A later phase adds an
// entry with the next version number, listing only the stores that change, and never edits an entry
// that has shipped: phones hold databases created from it. Dexie upgrades a stored database by
// running the entries above its stored version when it opens.
export interface DexieVersion {
  version: number;
  stores: Record<string, string>;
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
];

/** Declares every version on a Dexie instance, in order. */
export function applyVersions(db: Dexie, versions: DexieVersion[]): void {
  for (const { version, stores } of versions) {
    db.version(version).stores(stores);
  }
}
