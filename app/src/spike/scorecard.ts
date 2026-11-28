import type { VariantResult } from './bench';

// The two budgets of APP-04. A budget passes only when the value is strictly below it: 16.0 ms
// and 300.0 ms are failures. Results are shown as the text PASS or FAIL, never by colour alone.
export const BUDGETS = { tapP95Ms: 16, loadMs: 300 } as const;

export type Verdict = 'PASS' | 'FAIL';

/** Time from app launch to the rows of a stored set: open plus the first loadParts. */
export interface LaunchLoad {
  setNum: string;
  ms: number;
}

export interface Score {
  tap: Verdict;
  load: Verdict;
  reasons: string[];
}

const fixed = (n: number) => n.toFixed(1);

export function scoreVariant(result: VariantResult, launch: LaunchLoad[] = []): Score {
  const reasons: string[] = [];
  let tap: Verdict = 'PASS';
  let load: Verdict = 'PASS';

  if (result.sets.length === 0) {
    return { tap: 'FAIL', load: 'FAIL', reasons: ['no set was measured'] };
  }

  for (const set of result.sets) {
    if (set.error) {
      // A set that could not be measured fails both budgets; it is never read as a fast time.
      tap = 'FAIL';
      load = 'FAIL';
      reasons.push(`${set.setNum}: ${set.error}`);
      continue;
    }
    if (!set.tap || set.tap.p95 >= BUDGETS.tapP95Ms) {
      tap = 'FAIL';
      reasons.push(
        set.tap
          ? `${set.setNum}: tap p95 ${fixed(set.tap.p95)} ms is not under ${BUDGETS.tapP95Ms} ms`
          : `${set.setNum}: no tap was measured`,
      );
    }
    const loads: [string, number | undefined][] = [
      ['cold load', set.loadColdMs],
      ['warm load median', set.loadWarm?.median],
    ];
    for (const [name, value] of loads) {
      if (value === undefined || value >= BUDGETS.loadMs) {
        load = 'FAIL';
        reasons.push(
          value === undefined
            ? `${set.setNum}: no ${name} was measured`
            : `${set.setNum}: ${name} ${fixed(value)} ms is not under ${BUDGETS.loadMs} ms`,
        );
      }
    }
  }

  for (const entry of launch) {
    if (entry.ms >= BUDGETS.loadMs) {
      load = 'FAIL';
      reasons.push(
        `${entry.setNum}: since-launch load ${fixed(entry.ms)} ms is not under ${BUDGETS.loadMs} ms`,
      );
    }
  }

  return { tap, load, reasons };
}
