import type { SetPartRecord } from '../../data/types';
import type { SetResult, VariantResult } from '../bench';
import type { DeviceContext } from '../deviceContext';
import { fingerprint } from '../fingerprint';
import { DEFAULT_SETS, parseCount, parseSets } from '../params';
import { mulberry32 } from '../rng';
import { toMarkdown, type ReportInput } from '../report';
import { BUDGETS, scoreVariant } from '../scorecard';
import { summarize } from '../stats';

describe('stats.summarize', () => {
  it('gives median, nearest-rank p95 and max', () => {
    expect(summarize([3, 1, 2])).toEqual({ n: 3, median: 2, p95: 3, max: 3 });
  });

  it('takes the mean of the two middle values for an even count', () => {
    expect(summarize([1, 2, 3, 4]).median).toBe(2.5);
  });

  it('has p95 of 1..100 equal to 95', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(summarize(samples).p95).toBe(95);
  });

  it('does not depend on the order of the samples', () => {
    expect(summarize([5, 1, 4, 2, 3])).toEqual(summarize([1, 2, 3, 4, 5]));
  });

  it('throws on an empty array', () => {
    expect(() => summarize([])).toThrow();
  });
});

describe('mulberry32', () => {
  it('repeats the same sequence for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const first = Array.from({ length: 50 }, () => a());
    expect(first).toEqual(Array.from({ length: 50 }, () => b()));
    expect(first.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(8)()).not.toBe(first[0]);
  });
});

function setResult(setNum: string, over: Partial<SetResult> = {}): SetResult {
  return {
    setNum,
    rows: 100,
    writeMs: 20,
    loadColdMs: 10,
    loadWarm: { n: 10, median: 5, p95: 6, max: 7 },
    tap: { n: 100, median: 2, p95: 4, max: 9 },
    burstMs: 40,
    burstConsistent: true,
    ...over,
  };
}

function variantResult(variant: string, sets: SetResult[]): VariantResult {
  return { variant, openMs: 12, sets };
}

const tapP95 = (p95: number) => ({ n: 100, median: 1, p95, max: p95 + 1 });

describe('scorecard.scoreVariant', () => {
  it('has the budgets 16 ms (tap p95) and 300 ms (load)', () => {
    expect(BUDGETS).toEqual({ tapP95Ms: 16, loadMs: 300 });
  });

  it('passes tap when every set is below 16 ms at p95 and fails at exactly 16.0', () => {
    const under = variantResult('dexie', [
      setResult('A-1', { tap: tapP95(15.9) }),
      setResult('B-1', { tap: tapP95(15.9) }),
    ]);
    expect(scoreVariant(under).tap).toBe('PASS');

    const atBudget = variantResult('dexie', [
      setResult('A-1', { tap: tapP95(15.9) }),
      setResult('B-1', { tap: tapP95(16.0) }),
    ]);
    const score = scoreVariant(atBudget);
    expect(score.tap).toBe('FAIL');
    expect(score.reasons.join('\n')).toContain('B-1');
  });

  it('passes load below 300 ms and fails at exactly 300.0, on cold, warm median or since launch', () => {
    const ok = variantResult('dexie', [
      setResult('A-1', {
        loadColdMs: 299.9,
        loadWarm: { n: 3, median: 299.9, p95: 299.9, max: 299.9 },
      }),
    ]);
    expect(scoreVariant(ok, [{ setNum: 'A-1', ms: 299.9 }]).load).toBe('PASS');

    const cold = variantResult('dexie', [setResult('A-1', { loadColdMs: 300.0 })]);
    expect(scoreVariant(cold).load).toBe('FAIL');

    const warm = variantResult('dexie', [
      setResult('A-1', { loadWarm: { n: 3, median: 300.0, p95: 300.0, max: 300.0 } }),
    ]);
    expect(scoreVariant(warm).load).toBe('FAIL');

    expect(scoreVariant(ok, [{ setNum: 'A-1', ms: 300.0 }]).load).toBe('FAIL');
  });

  it('fails both budgets, with the error as the reason, for a set with an error', () => {
    const broken = variantResult('sqlite-default', [
      setResult('A-1'),
      setResult('B-1', { error: 'load returned 0 rows, expected 58' }),
    ]);
    const score = scoreVariant(broken);
    expect(score.tap).toBe('FAIL');
    expect(score.load).toBe('FAIL');
    expect(score.reasons.join('\n')).toContain('load returned 0 rows, expected 58');
  });

  it('fails when nothing was measured', () => {
    const score = scoreVariant(variantResult('dexie', []));
    expect(score.tap).toBe('FAIL');
    expect(score.load).toBe('FAIL');
  });
});

const CONTEXT: DeviceContext = {
  userAgent: 'TestAgent/1.0',
  standalone: false,
  displayModeStandalone: false,
  crossOriginIsolated: false,
  sharedArrayBuffer: false,
  persisted: false,
  usageBytes: 1000,
  quotaBytes: 5000,
};

function reportInput(): ReportInput {
  const variants = ['dexie', 'sqlite-default', 'sqlite-memory'];
  const sets = ['S-2', 'S-1'];
  const results = variants.map((v) =>
    variantResult(
      v,
      sets.map((s) => setResult(s)),
    ),
  );
  return {
    context: CONTEXT,
    deviceLabel: 'Test phone, OS 1',
    buildId: 'test',
    date: '2026-11-28T10:00:00.000Z',
    sets,
    times: { 'S-1': { fetchMs: 3, parseMs: 1 }, 'S-2': { fetchMs: 4, parseMs: 2 } },
    results,
    scores: Object.fromEntries(variants.map((v, i) => [v, scoreVariant(results[i])])),
    launch: { dexie: [{ setNum: 'S-1', ms: 20 }] },
    survival: { dexie: { sets: 2, found: 20, checksum: 'abcd0123' } },
    contract: { dexie: [{ name: 'a case', ok: false, error: 'boom' }] },
  };
}

function shuffled<T>(items: T[]): T[] {
  return [...items].reverse();
}

describe('report.toMarkdown', () => {
  it('is byte-identical when the variants and sets of the results arrive in another order', () => {
    const input = reportInput();
    const other: ReportInput = {
      ...input,
      results: shuffled(input.results).map((r) => ({ ...r, sets: shuffled(r.sets) })),
    };
    expect(toMarkdown(other)).toBe(toMarkdown(input));
  });

  it('lists the variants as dexie, sqlite-default, sqlite-memory, sets in request order', () => {
    const md = toMarkdown(reportInput());
    const firstTable = md.slice(md.indexOf('### S-2'), md.indexOf('### S-1'));
    expect(firstTable.indexOf('| dexie |')).toBeGreaterThan(-1);
    expect(firstTable.indexOf('| dexie |')).toBeLessThan(firstTable.indexOf('| sqlite-default |'));
    expect(firstTable.indexOf('| sqlite-default |')).toBeLessThan(
      firstTable.indexOf('| sqlite-memory |'),
    );
    expect(md.indexOf('### S-2')).toBeLessThan(md.indexOf('### S-1'));
  });

  it('has the fixed column order in every table', () => {
    const md = toMarkdown(reportInput());
    const header =
      '| variant | open | fetch | parse | write | load cold | load warm median | load warm p95 | tap median | tap p95 | tap max | burst 20 | consistent |';
    expect(md.split(header).length - 1).toBe(2);
    expect(md).toContain('| variant | tap < 16 ms (p95) | load < 300 ms | reasons |');
  });

  it('shows PASS or FAIL as text and carries the context, the survival and the contract results', () => {
    const md = toMarkdown(reportInput());
    expect(md).toContain('PASS');
    expect(md).toContain('Test phone, OS 1');
    expect(md).toContain('TestAgent/1.0');
    expect(md).toContain('abcd0123');
    expect(md).toContain('dexie: 0/1 passed');
    expect(md).toContain('FAIL a case: boom');
  });
});

function part(partNum: string, colorId: number, found: number): SetPartRecord {
  return {
    setNum: 'S-1',
    partNum,
    colorId,
    required: 5,
    found,
    name: 'n',
    colorName: 'c',
    colorHex: '000000',
    isTrans: false,
    familyId: 'f',
    categoryId: 1,
    elementId: null,
    sizeKey: null,
    imgUrl: null,
  };
}

describe('fingerprint', () => {
  it('gives sets 0 and found 0 for an empty store', () => {
    const fp = fingerprint({});
    expect(fp.sets).toBe(0);
    expect(fp.found).toBe(0);
    expect(fp.checksum).toMatch(/^[0-9a-f]{8}$/);
  });

  it('gives the same checksum in any row order', () => {
    const rows = [part('3001', 1, 2), part('3001', 5, 0), part('10', 1, 1), part('9', 1, 3)];
    const a = fingerprint({ 'S-1': rows });
    const b = fingerprint({ 'S-1': [...rows].reverse() });
    expect(b).toEqual(a);
    expect(a.sets).toBe(1);
    expect(a.found).toBe(6);
  });

  it('changes the checksum and the found total when one found value changes', () => {
    const before = fingerprint({ 'S-1': [part('3001', 1, 2), part('10', 1, 1)] });
    const after = fingerprint({ 'S-1': [part('3001', 1, 3), part('10', 1, 1)] });
    expect(after.checksum).not.toBe(before.checksum);
    expect(after.found).toBe(before.found + 1);
  });
});

describe('params (T-02-08: the address bar is untrusted)', () => {
  it('keeps only valid set numbers, de-duplicated, in request order', () => {
    expect(parseSets('4535-1, 4186868-1,4535-1,../etc/passwd,a b,')).toEqual([
      '4535-1',
      '4186868-1',
    ]);
  });

  it('falls back to the default sets when nothing valid is requested', () => {
    expect(parseSets(undefined)).toEqual(DEFAULT_SETS);
    expect(parseSets('../x,;;')).toEqual(DEFAULT_SETS);
  });

  it('caps taps and warm and ignores anything that is not a positive integer', () => {
    expect(parseCount('5000', 100, 1000)).toBe(1000);
    expect(parseCount('20', 100, 1000)).toBe(20);
    expect(parseCount('0', 100, 1000)).toBe(100);
    expect(parseCount('-5', 100, 1000)).toBe(100);
    expect(parseCount('1e9', 100, 1000)).toBe(100);
    expect(parseCount('99999999999', 100, 1000)).toBe(100);
    expect(parseCount(undefined, 100, 1000)).toBe(100);
  });
});
