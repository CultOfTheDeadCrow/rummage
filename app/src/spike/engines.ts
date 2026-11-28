import { Dexie } from 'dexie';

import { createDexieEngine } from '../data/engines/dexie/DexieEngine';
import { createSqliteEngine } from '../data/engines/sqlite/SqliteEngine';
import type { SpikeEngine } from '../data/engines/types';

// The variants the benchmark compares, in the one fixed order used by the page, the scorecard and
// the Markdown export (so runs from different devices line up row for row).
//  - bench:    a database that every benchmark run destroys and recreates
//  - survival: the database whose contents must outlive an app close or a reboot (D-07), or null
//              for a variant that is only benchmarked
// Benchmark runs never touch the survival databases (rummage-spike*, separate from the future
// `rummage` database).
export interface SpikeVariant {
  id: string;
  label: string;
  bench: () => SpikeEngine;
  /** A database for one contract case, named by the caller (the SQLite variants add `.db`). */
  contract: (name: string) => SpikeEngine;
  survival: (() => SpikeEngine) | null;
}

export const SPIKE_VARIANTS: SpikeVariant[] = [
  {
    id: 'dexie',
    label: 'Dexie (IndexedDB)',
    bench: () => createDexieEngine('rummage-spike-bench'),
    contract: (name) => createDexieEngine(name),
    survival: () => createDexieEngine('rummage-spike'),
  },
  {
    id: 'sqlite-default',
    label: 'expo-sqlite (default journal)',
    bench: () => createSqliteEngine('rummage-spike-bench-default.db', { journal: 'default' }),
    contract: (name) => createSqliteEngine(`${name}.db`, { journal: 'default' }),
    survival: () => createSqliteEngine('rummage-spike.db', { journal: 'default' }),
  },
  {
    id: 'sqlite-memory',
    label: 'expo-sqlite (journal_mode=MEMORY)',
    bench: () => createSqliteEngine('rummage-spike-bench-memory.db', { journal: 'memory' }),
    contract: (name) => createSqliteEngine(`${name}.db`, { journal: 'memory' }),
    survival: null,
  },
];

const SPIKE_DB_PREFIX = 'rummage-spike';

/**
 * Clear all data (D-14): deletes every survival, benchmark and contract database of every variant.
 * contractCount is how many contract databases the page created, so leftovers of an interrupted
 * contract run go too. Dexie databases are found by name; SQLite files are deleted by their names.
 */
export async function destroyAllSpikeData(contractCount: number): Promise<void> {
  for (const variant of SPIKE_VARIANTS) {
    await variant.bench().destroy();
    await variant.survival?.().destroy();
    for (let i = 0; i < contractCount; i++) {
      await variant.contract(`rummage-spike-contract-${variant.id}-${i}`).destroy();
    }
  }
  for (const name of await Dexie.getDatabaseNames()) {
    if (name.startsWith(SPIKE_DB_PREFIX)) await Dexie.delete(name);
  }
}
