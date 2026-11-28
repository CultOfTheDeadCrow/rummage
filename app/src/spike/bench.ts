import type { SpikeEngine } from '../data/engines/types';
import type { SetFile } from '../data/types';
import { mulberry32 } from './rng';
import { summarize, type Summary } from './stats';

// The benchmark of RESEARCH Pattern 5, identical for every engine and variant:
//  - load  = loadParts(setNum) returning the rows, cold (first call after open) and warm (median of N)
//  - tap   = an awaited setFound including the set-row bump, on distinct random parts
//  - write = addSet (the Add set write; fetch and parse are timed by the page)

export interface SetResult {
  setNum: string;
  rows: number;
  writeMs: number;
  loadColdMs: number;
  /** Absent when `error` is set. */
  loadWarm?: Summary;
  tap?: Summary;
  /** 20 un-awaited setFound calls, timed until all resolve. */
  burstMs?: number;
  /** After the burst the set row's partsFound equals the sum of found over loadParts. */
  burstConsistent?: boolean;
  error?: string;
}

export interface VariantResult {
  variant: string;
  openMs: number;
  /** The journal mode SQLite applied (SQLite variants only). */
  journalMode?: string;
  sets: SetResult[];
}

export interface BenchOptions {
  variant: string;
  makeEngine: () => SpikeEngine;
  files: SetFile[];
  /** Sequential awaited taps per set. */
  taps: number;
  /** Warm loads per set, after the cold one. */
  warm: number;
  seed: number;
  onStatus?: (message: string) => void;
}

export const BURST_SIZE = 20;

type JournalReporter = { journalMode(): string };

const now = () => performance.now();

async function timed<T>(op: () => Promise<T>): Promise<[T, number]> {
  const start = now();
  const value = await op();
  return [value, now() - start];
}

// Seeded Fisher-Yates over 0..n-1, so every device taps the same parts in the same order.
function shuffledIndices(n: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export async function runBench(options: BenchOptions): Promise<VariantResult> {
  const { variant, makeEngine, files, taps, warm, seed, onStatus } = options;

  // Every run starts from an empty benchmark database, so two runs are independent results.
  await makeEngine().destroy();
  const engine = makeEngine();

  onStatus?.(`${variant}: opening`);
  const [, openMs] = await timed(() => engine.open());
  const journalMode =
    'journalMode' in engine ? (engine as JournalReporter).journalMode() : undefined;

  const sets: SetResult[] = [];
  for (const file of files) {
    onStatus?.(`${variant}: ${file.setNum} adding`);
    const [, writeMs] = await timed(() => engine.sets.addSet(file, new Date().toISOString()));

    onStatus?.(`${variant}: ${file.setNum} loading`);
    const [cold, loadColdMs] = await timed(() => engine.sets.loadParts(file.setNum));
    const result: SetResult = { setNum: file.setNum, rows: cold.length, writeMs, loadColdMs };
    if (cold.length !== file.parts.length) {
      // A short load is a failure, never a fast time (edge APP-04 empty).
      result.error = `load returned ${cold.length} rows, expected ${file.parts.length}`;
      sets.push(result);
      continue;
    }

    const warmSamples: number[] = [];
    let rows = cold;
    for (let i = 0; i < warm; i++) {
      const [loaded, ms] = await timed(() => engine.sets.loadParts(file.setNum));
      warmSamples.push(ms);
      rows = loaded;
    }
    result.loadWarm = summarize(warmSamples.length > 0 ? warmSamples : [loadColdMs]);

    onStatus?.(`${variant}: ${file.setNum} tapping`);
    // Tap parts in a seeded random order, each raising found by 1. A part that is already complete
    // is skipped, so every sample is a real write (an unchanged value would return early and
    // flatter the engine). A set with fewer incomplete parts than taps gets fewer samples.
    const found = rows.map((r) => r.found);
    const order = shuffledIndices(rows.length, seed);
    const tapSamples: number[] = [];
    for (let k = 0; k < order.length && tapSamples.length < taps; k++) {
      const row = rows[order[k]];
      const current = found[order[k]];
      if (current >= row.required) continue;
      const target = Math.min(current + 1, row.required);
      const [stored, ms] = await timed(() =>
        engine.progress.setFound(
          file.setNum,
          row.partNum,
          row.colorId,
          target,
          new Date().toISOString(),
        ),
      );
      if (stored !== target) {
        result.error = `tap stored ${String(stored)}, expected ${target}`;
        break;
      }
      found[order[k]] = target;
      tapSamples.push(ms);
    }
    if (!result.error) {
      if (tapSamples.length === 0) result.error = 'no part could be tapped';
      else result.tap = summarize(tapSamples);
    }

    if (!result.error) {
      // Burst: BURST_SIZE taps on distinct incomplete parts started without awaiting, timed until
      // the last one resolves. This exposes queueing that sequential taps hide (Pitfall 13).
      onStatus?.(`${variant}: ${file.setNum} burst`);
      const burstIndices = order.filter((i) => found[i] < rows[i].required).slice(0, BURST_SIZE);
      if (burstIndices.length > 0) {
        const start = now();
        const stored = await Promise.all(
          burstIndices.map((i) =>
            engine.progress.setFound(
              file.setNum,
              rows[i].partNum,
              rows[i].colorId,
              found[i] + 1,
              new Date().toISOString(),
            ),
          ),
        );
        result.burstMs = now() - start;

        // Consistency: the set row's partsFound must equal the sum of found over a fresh load.
        const after = await engine.sets.loadParts(file.setNum);
        const sum = after.reduce((total, r) => total + r.found, 0);
        const setRow = await engine.sets.getSet(file.setNum);
        const storedAsAsked = stored.every((value, n) => value === found[burstIndices[n]] + 1);
        result.burstConsistent = setRow?.partsFound === sum && storedAsAsked;
        if (!result.burstConsistent) {
          result.error = `burst left partsFound ${String(setRow?.partsFound)} but the rows sum to ${sum}`;
        }
      }
    }
    sets.push(result);
  }

  await engine.close();
  return { variant, openMs, journalMode, sets };
}
