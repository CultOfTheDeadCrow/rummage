import type { CaseResult } from '../data/contract/cases';
import type { VariantResult } from './bench';
import type { DeviceContext } from './deviceContext';
import type { Fingerprint } from './fingerprint';
import type { LaunchLoad, Score } from './scorecard';

// RED stub: produces nothing. Replaced in the GREEN commit.
export interface ReportInput {
  context: DeviceContext | null;
  deviceLabel: string;
  buildId: string;
  date: string;
  /** The requested set numbers, in request order. */
  sets: string[];
  times: Record<string, { fetchMs: number; parseMs: number }>;
  results: VariantResult[];
  scores: Record<string, Score>;
  launch: Record<string, LaunchLoad[]>;
  survival: Record<string, Fingerprint>;
  contract: Record<string, CaseResult[]>;
}

export function toMarkdown(input: ReportInput): string {
  void input;
  return '';
}
