import fs from 'node:fs';
import path from 'node:path';

import { checkSetFile } from '../../catalog/guards';
import type { SetFile, SetFilePart } from '../../data/types';
import { buildSyntheticSet } from '../syntheticSet';

const FIXTURE_SETS = path.resolve(
  __dirname,
  '../../../../server/pipeline/tests/fixtures/expected/sets',
);

function readSet(name: string): SetFile {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_SETS, name), 'utf8')) as SetFile;
}

const pool: SetFilePart[] = fs
  .readdirSync(FIXTURE_SETS)
  .filter((f) => f.endsWith('.json') && f !== 'index.json')
  .flatMap((f) => readSet(f).parts);

const OPTS = {
  count: 1500,
  seed: 20261128,
  setNum: 'SYNTH1500-1',
  name: 'Synthetic worst case, 1,500 rows',
  year: 2026,
  dataVersion: '2026-11-28',
};

describe('buildSyntheticSet', () => {
  const set = buildSyntheticSet(pool, OPTS);

  it('gives exactly 1,500 distinct (partNum, colorId) rows that pass checkSetFile', () => {
    expect(set.parts).toHaveLength(1500);
    const keys = new Set(set.parts.map((p) => `${p.partNum}:${p.colorId}`));
    expect(keys.size).toBe(1500);
    expect(checkSetFile(set)).toBeNull();
    expect(set.spares).toEqual([]);
    expect(set.imgUrl).toBeNull();
  });

  it('has quantities of 1 to 20', () => {
    for (const p of set.parts) {
      expect(Number.isInteger(p.quantity)).toBe(true);
      expect(p.quantity).toBeGreaterThanOrEqual(1);
      expect(p.quantity).toBeLessThanOrEqual(20);
    }
  });

  it('sorts rows by partNum then colorId', () => {
    for (let i = 1; i < set.parts.length; i++) {
      const a = set.parts[i - 1]!;
      const b = set.parts[i]!;
      const ordered = a.partNum < b.partNum || (a.partNum === b.partNum && a.colorId < b.colorId);
      expect(ordered).toBe(true);
    }
  });

  it('uses the key order of the pipeline output', () => {
    const real = readSet('1403-1.json');
    expect(Object.keys(set)).toEqual(Object.keys(real));
    expect(Object.keys(set.parts[0]!)).toEqual(Object.keys(real.parts[0]!));
  });

  it('is byte-identical for the same seed and different for another seed', () => {
    expect(JSON.stringify(buildSyntheticSet(pool, OPTS))).toBe(JSON.stringify(set));
    expect(JSON.stringify(buildSyntheticSet(pool, { ...OPTS, seed: 1 }))).not.toBe(
      JSON.stringify(set),
    );
  });

  it('throws naming the count when the pool cannot give enough rows', () => {
    expect(() => buildSyntheticSet(pool.slice(0, 2), { ...OPTS, count: 10 })).toThrow(/10/);
  });

  it('extends a small pool by crossing parts with colours', () => {
    const small = buildSyntheticSet(pool.slice(0, 60), { ...OPTS, count: 100 });
    expect(small.parts).toHaveLength(100);
    expect(checkSetFile(small)).toBeNull();
  });
});
