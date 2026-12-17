import fs from 'node:fs';
import path from 'node:path';

import type { SyncDocument, SyncSetEntry } from '../../data/types';
import {
  compareFound,
  entriesEqual,
  isBlank,
  mergeDocuments,
  remoteWins,
  sortFound,
} from '../merge';

// The TypeScript merge must give exactly the answers of the Rust merge on the fixtures both read.
const FIXTURES = path.join(__dirname, '../../../../server/sync/tests/fixtures/merge');
const MIN_CASES = 18;

interface Fixture {
  name: string;
  now: string;
  stored: SyncDocument;
  incoming: SyncDocument;
  expected?: SyncDocument;
  error?: string;
}

const files = fs.existsSync(FIXTURES)
  ? fs
      .readdirSync(FIXTURES)
      .filter((f) => f.endsWith('.json'))
      .sort()
  : [];

describe('shared merge fixtures', () => {
  it(`finds at least ${MIN_CASES} fixture files`, () => {
    expect(files.length).toBeGreaterThanOrEqual(MIN_CASES);
  });

  it.each(files)('%s', (file) => {
    const fixture = JSON.parse(fs.readFileSync(path.join(FIXTURES, file), 'utf8')) as Fixture;
    const result = mergeDocuments(fixture.stored, fixture.incoming, fixture.now);
    if (fixture.error !== undefined) {
      expect(fixture.error).toBe('clock_ahead');
      expect(result).toEqual({ error: 'clock_ahead' });
    } else {
      expect(result).toEqual({ ok: fixture.expected });
    }
  });
});

const entry = (over: Partial<SyncSetEntry> = {}): SyncSetEntry => ({
  updatedAt: '2026-12-01T10:00:00.000Z',
  deletedAt: null,
  dataVersion: '2026-11-28',
  onShoppingList: false,
  currentPile: null,
  found: [],
  ...over,
});

describe('remoteWins', () => {
  it('compares timestamps as strings: the fixed form sorts like time', () => {
    expect(remoteWins(entry({ updatedAt: '2026-12-01T10:00:00.001Z' }), entry())).toBe(true);
    expect(remoteWins(entry(), entry({ updatedAt: '2026-12-01T10:00:00.001Z' }))).toBe(false);
  });

  it('breaks an equal time: tombstone, then found, then shopping list, then pile', () => {
    const t = '2026-12-01T10:00:00.000Z';
    expect(remoteWins(entry({ deletedAt: t }), entry())).toBe(true);
    expect(remoteWins(entry(), entry({ deletedAt: t }))).toBe(false);
    expect(remoteWins(entry({ found: [['1', 1, 2]] }), entry({ found: [['1', 1, 1]] }))).toBe(true);
    expect(remoteWins(entry({ onShoppingList: true }), entry())).toBe(true);
    expect(remoteWins(entry({ currentPile: 'reds' }), entry())).toBe(true);
    expect(remoteWins(entry({ currentPile: 'blues' }), entry({ currentPile: 'reds' }))).toBe(false);
  });

  it('keeps local on a full tie and ignores dataVersion', () => {
    expect(remoteWins(entry({ dataVersion: '2099-01-01' }), entry())).toBe(false);
  });
});

describe('found order', () => {
  it('sorts by part number in code-unit order, then colour numerically', () => {
    expect(
      sortFound([
        ['9', 1, 1],
        ['3001', 5, 1],
        ['10', 1, 1],
        ['3001', 1, 1],
        ['3001', 10, 1],
      ]),
    ).toEqual([
      ['10', 1, 1],
      ['3001', 1, 1],
      ['3001', 5, 1],
      ['3001', 10, 1],
      ['9', 1, 1],
    ]);
  });

  it('compares element-wise with a shorter prefix smaller', () => {
    expect(
      compareFound(
        [['1', 1, 1]],
        [
          ['1', 1, 1],
          ['2', 1, 1],
        ],
      ),
    ).toBe(-1);
    expect(
      compareFound(
        [['1', 1, 2]],
        [
          ['1', 1, 1],
          ['2', 1, 1],
        ],
      ),
    ).toBe(1);
    expect(compareFound([['1', 1, 1]], [['1', 1, 1]])).toBe(0);
  });

  it('entriesEqual ignores dataVersion only', () => {
    expect(entriesEqual(entry({ dataVersion: 'a' }), entry({ dataVersion: 'b' }))).toBe(true);
    expect(entriesEqual(entry({ onShoppingList: true }), entry())).toBe(false);
  });
});

// CR-01: a live entry with no progress never replaces one with progress. The checks below hold for
// every pair of these entries, in both directions.
describe('blank and progress (CR-01)', () => {
  const T1 = '2026-12-01T09:00:00.000Z';
  const T2 = '2026-12-01T10:00:00.000Z';
  const T3 = '2026-12-01T11:00:00.000Z';
  const NOW = '2026-12-02T10:00:00.000Z';

  const samples: Record<string, SyncSetEntry> = {
    blank1: entry({ updatedAt: T1 }),
    blank2: entry({ updatedAt: T2 }),
    blank3: entry({ updatedAt: T3 }),
    counts1: entry({ updatedAt: T1, currentPile: 'reds', found: [['3023', 71, 8]] }),
    counts2: entry({ updatedAt: T2, found: [['3001', 4, 1]] }),
    counts3: entry({ updatedAt: T3, currentPile: 'reds', found: [['3023', 71, 2]] }),
    tombstone2: entry({ updatedAt: T2, deletedAt: T2 }),
    shopping2: entry({ updatedAt: T2, onShoppingList: true }),
    pile2: entry({ updatedAt: T2, currentPile: 'blues' }),
  };
  const names = Object.keys(samples);
  const pairs = names.flatMap((a) => names.filter((b) => b !== a).map((b) => [a, b] as const));

  const docOf = (e: SyncSetEntry): SyncDocument => ({ schemaVersion: 1, sets: { 'S-1': e } });
  const mergedEntry = (stored: SyncSetEntry, incoming: SyncSetEntry): SyncSetEntry => {
    const result = mergeDocuments(docOf(stored), docOf(incoming), NOW);
    if (!('ok' in result)) throw new Error('merge rejected');
    return result.ok.sets['S-1'];
  };

  it('isBlank is true only for a live entry with no counts, shopping flag or pile', () => {
    expect(isBlank(samples.blank1)).toBe(true);
    expect(isBlank(samples.pile2)).toBe(false);
    expect(isBlank(samples.shopping2)).toBe(false);
    expect(isBlank(samples.tombstone2)).toBe(false);
    expect(isBlank(samples.counts1)).toBe(false);
  });

  it('for every pair of different entries exactly one side wins, whichever is stored', () => {
    for (const [a, b] of pairs) {
      expect(remoteWins(samples[a], samples[b])).not.toBe(remoteWins(samples[b], samples[a]));
    }
  });

  it('an entry never replaces itself', () => {
    for (const name of names) expect(remoteWins(samples[name], { ...samples[name] })).toBe(false);
  });

  it('merging two documents gives the same entry whichever one is stored', () => {
    for (const [a, b] of pairs) {
      expect(mergedEntry(samples[a], samples[b])).toEqual(mergedEntry(samples[b], samples[a]));
    }
  });

  it('merging a document with itself keeps it', () => {
    for (const name of names) {
      const doc = docOf(samples[name]);
      expect(mergeDocuments(doc, doc, NOW)).toEqual({ ok: doc });
    }
  });

  it('a blank entry never replaces counts at any time pairing, and counts replace a blank one', () => {
    expect(remoteWins(samples.blank3, samples.counts1)).toBe(false);
    expect(remoteWins(samples.counts1, samples.blank3)).toBe(true);
  });

  it('a device ends with the merged entry whichever side it held', () => {
    for (const [local, remote] of pairs) {
      const winner = mergedEntry(samples[remote], samples[local]);
      for (const held of [samples[local], samples[remote]]) {
        expect(entriesEqual(winner, held) || remoteWins(winner, held)).toBe(true);
      }
    }
  });

  it('the known three-way pattern is not transitive (see the header of merge.ts)', () => {
    // A removal beats the counts it followed, a blank re-add beats the removal, and the counts beat
    // the blank re-add. All three legs are required by the rule.
    expect(remoteWins(samples.tombstone2, samples.counts1)).toBe(true);
    expect(remoteWins(samples.blank3, samples.tombstone2)).toBe(true);
    expect(remoteWins(samples.counts1, samples.blank3)).toBe(true);
  });
});
