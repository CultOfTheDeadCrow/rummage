import { createDexieEngine } from '../data/engines/dexie/DexieEngine';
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
  survival: (() => SpikeEngine) | null;
}

export const SPIKE_VARIANTS: SpikeVariant[] = [
  {
    id: 'dexie',
    label: 'Dexie (IndexedDB)',
    bench: () => createDexieEngine('rummage-spike-bench'),
    survival: () => createDexieEngine('rummage-spike'),
  },
];
