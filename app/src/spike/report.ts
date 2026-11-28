import type { CaseResult } from '../data/contract/cases';
import type { SetResult, VariantResult } from './bench';
import type { DeviceContext } from './deviceContext';
import { SPIKE_VARIANTS } from './engines';
import type { Fingerprint } from './fingerprint';
import { BUDGETS, type LaunchLoad, type Score } from './scorecard';

// The Markdown a device run exports for docs/storage-spike.md. Variants are listed in
// SPIKE_VARIANTS order and sets in request order whatever order the inputs arrive in, so runs from
// different devices line up row for row.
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

const ms = (value: number | undefined) => (value === undefined ? '-' : `${value.toFixed(1)} ms`);
const yesNo = (value: boolean | null | undefined) =>
  value === null || value === undefined ? 'unknown' : value ? 'yes' : 'no';
const mb = (bytes: number | null) =>
  bytes === null ? 'unknown' : `${(bytes / 1048576).toFixed(1)} MB`;

const RESULT_HEADER =
  '| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |';
const RESULT_RULE = '|' + ' --- |'.repeat(13);

function resultRow(
  variantId: string,
  result: VariantResult,
  set: SetResult,
  times: { fetchMs: number; parseMs: number } | undefined,
): string {
  const consistent = set.burstConsistent === undefined ? '-' : set.burstConsistent ? 'yes' : 'NO';
  return (
    `| ${variantId} | ${ms(result.openMs)} | ${ms(times?.fetchMs)} | ${ms(times?.parseMs)} | ` +
    `${ms(set.writeMs)} | ${ms(set.loadColdMs)} | ${ms(set.loadWarm?.median)} | ` +
    `${ms(set.loadWarm?.p95)} | ${ms(set.tap?.median)} | ${ms(set.tap?.p95)} | ${ms(set.tap?.max)} | ` +
    `${ms(set.burstMs)} | ${consistent} |`
  );
}

export function toMarkdown(input: ReportInput): string {
  const order = SPIKE_VARIANTS.map((v) => v.id);
  const present = order.filter((id) => input.results.some((r) => r.variant === id));
  const out: string[] = [];

  out.push('## Storage spike run', '');
  out.push(`- Device: ${input.deviceLabel.trim() || '(not entered)'}`);
  out.push(`- Date: ${input.date}`);
  out.push(`- Build: ${input.buildId}`);
  const c = input.context;
  if (c) {
    out.push(`- User agent: ${c.userAgent}`);
    out.push(`- Home-screen app (navigator.standalone): ${yesNo(c.standalone)}`);
    out.push(`- display-mode standalone: ${yesNo(c.displayModeStandalone)}`);
    out.push(`- crossOriginIsolated: ${yesNo(c.crossOriginIsolated)}`);
    out.push(`- SharedArrayBuffer: ${yesNo(c.sharedArrayBuffer)}`);
    out.push(`- Persistent storage granted: ${yesNo(c.persisted)}`);
    out.push(`- Storage estimate: ${mb(c.usageBytes)} used of ${mb(c.quotaBytes)}`);
  } else {
    out.push('- Device context: not available');
  }
  const journals = present
    .map((id) => [id, input.results.find((r) => r.variant === id)?.journalMode] as const)
    .filter(([, mode]) => mode);
  for (const [id, mode] of journals) out.push(`- ${id}: journal mode applied: ${mode}`);
  out.push('');

  out.push('## Results', '');
  for (const setNum of input.sets) {
    const rows: string[] = [];
    const errors: string[] = [];
    for (const id of present) {
      const result = input.results.find((r) => r.variant === id);
      const set = result?.sets.find((s) => s.setNum === setNum);
      if (!result || !set) continue;
      rows.push(resultRow(id, result, set, input.times[setNum]));
      if (set.error) errors.push(`- ${id}: ${set.error}`);
    }
    if (rows.length === 0) continue;
    out.push(`### ${setNum}`, '', RESULT_HEADER, RESULT_RULE, ...rows, '');
    if (errors.length > 0) out.push(...errors, '');
  }

  out.push('## Scorecard', '');
  out.push(
    `| variant | tap < ${BUDGETS.tapP95Ms} ms (p95) | load < ${BUDGETS.loadMs} ms | reasons |`,
    '| --- | --- | --- | --- |',
  );
  for (const id of present) {
    const score = input.scores[id];
    if (!score) continue;
    const reasons = score.reasons.length > 0 ? score.reasons.join('; ') : '-';
    out.push(`| ${id} | ${score.tap} | ${score.load} | ${reasons} |`);
  }
  out.push('');

  const launchIds = order.filter((id) => (input.launch[id]?.length ?? 0) > 0);
  if (launchIds.length > 0) {
    out.push(
      '## Since launch (open plus first load)',
      '',
      '| variant | set | load |',
      '| --- | --- | --- |',
    );
    for (const id of launchIds) {
      for (const setNum of input.sets) {
        const entry = input.launch[id].find((l) => l.setNum === setNum);
        if (entry) out.push(`| ${id} | ${setNum} | ${ms(entry.ms)} |`);
      }
    }
    out.push('');
  }

  const survivalIds = order.filter((id) => input.survival[id]);
  if (survivalIds.length > 0) {
    out.push(
      '## Survival fingerprints',
      '',
      '| variant | sets | found | checksum |',
      '| --- | --- | --- | --- |',
    );
    for (const id of survivalIds) {
      const fp = input.survival[id];
      out.push(`| ${id} | ${fp.sets} | ${fp.found} | ${fp.checksum} |`);
    }
    out.push('');
  }

  const contractIds = order.filter((id) => input.contract[id]);
  if (contractIds.length > 0) {
    out.push('## Contract checks', '');
    for (const id of contractIds) {
      const cases = input.contract[id];
      out.push(`- ${id}: ${cases.filter((x) => x.ok).length}/${cases.length} passed`);
      for (const failed of cases.filter((x) => !x.ok)) {
        out.push(`  - FAIL ${failed.name}: ${failed.error ?? ''}`);
      }
    }
    out.push('');
  }

  out.push('Data: Rebrickable. Desktop or device numbers are measurements only.', '');
  return out.join('\n');
}
