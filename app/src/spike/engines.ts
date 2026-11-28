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
