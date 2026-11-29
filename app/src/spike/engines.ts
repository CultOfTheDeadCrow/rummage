import { Dexie } from 'dexie';

import { createDexieEngine } from '../data/engines/dexie/DexieEngine';
import type { SpikeEngine } from '../data/engines/types';

// The variants the benchmark measures, in the one fixed order used by the page, the scorecard and
// the Markdown export. Only the engine the app shipped with is left (Dexie, picked after the
// device rounds); the list stays a list so the page and report need no rewrite for a second one.
//  - bench:    a database that every benchmark run destroys and recreates
//  - survival: the database whose contents must outlive an app close or a reboot (D-07), or null
//              for a variant that is only benchmarked
// Benchmark runs never touch the survival databases (rummage-spike*, separate from the app's
// `rummage` database).
export interface SpikeVariant {
  id: string;
  label: string;
  bench: () => SpikeEngine;
  /** A database for one contract case, named by the caller. */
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
];

const SPIKE_DB_PREFIX = 'rummage-spike';

/**
 * Clear all data (D-14): deletes every survival, benchmark and contract database of every variant.
 * contractCount is how many contract databases the page created, so leftovers of an interrupted
 * contract run go too. Only spike databases are touched, found by their rummage-spike prefix, so
 * the app's own `rummage` database is never deleted from here.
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
