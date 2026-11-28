import type { VariantResult } from './bench';

// RED stub: accepts everything. Replaced in the GREEN commit.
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

export function scoreVariant(result: VariantResult, launch?: LaunchLoad[]): Score {
  void result;
  void launch;
  return { tap: 'PASS', load: 'PASS', reasons: [] };
}
