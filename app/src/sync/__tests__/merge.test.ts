import fs from 'node:fs';
import path from 'node:path';

import type { SyncDocument, SyncSetEntry } from '../../data/types';
import { compareFound, entriesEqual, mergeDocuments, remoteWins, sortFound } from '../merge';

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
