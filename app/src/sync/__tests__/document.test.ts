import type { SyncSetRow } from '../../data/repositories';
import type { SetRecord } from '../../data/types';
import { buildDocument, checkDocument, entryFromRow } from '../document';

const T = '2026-12-01T10:00:00.000Z';

function row(setNum: string, over: Partial<SetRecord> = {}, found: SyncSetRow['found'] = []) {
  const set: SetRecord = {
    setNum,
    name: 'Name',
    year: 2020,
    imgUrl: null,
    dataVersion: '2026-11-28',
    addedAt: T,
    updatedAt: T,
    deletedAt: null,
    onShoppingList: false,
    currentPile: null,
    partsRequired: 10,
    partsFound: found.reduce((sum, t) => sum + t[2], 0),
    piles: [],
    ...over,
  };
  return { set, found };
}

describe('buildDocument', () => {
  it('puts a tombstone with an empty found list', () => {
    const doc = buildDocument([row('10-1', { deletedAt: T }, [['3001', 1, 2]])]);
    expect(doc.sets['10-1'].found).toEqual([]);
    expect(doc.sets['10-1'].deletedAt).toBe(T);
  });

  it('orders the set keys in plain code-unit order', () => {
    const doc = buildDocument([row('9-1'), row('10283-1'), row('1000-1'), row('A-1'), row('10-1')]);
    expect(Object.keys(doc.sets)).toEqual(['10-1', '1000-1', '10283-1', '9-1', 'A-1']);
  });

  it('carries the wire fields of a live set and nothing else', () => {
    const doc = buildDocument([
      row('10-1', { onShoppingList: true, currentPile: 'reds' }, [['3001', 1, 2]]),
    ]);
    expect(doc).toEqual({
      schemaVersion: 1,
      sets: {
        '10-1': {
          updatedAt: T,
          deletedAt: null,
          dataVersion: '2026-11-28',
          onShoppingList: true,
          currentPile: 'reds',
          found: [['3001', 1, 2]],
        },
      },
    });
  });

  it('entryFromRow copies the found list', () => {
    const r = row('10-1', {}, [['3001', 1, 2]]);
    const entry = entryFromRow(r);
    entry.found[0][2] = 99;
    expect(r.found[0][2]).toBe(2);
  });
});

describe('checkDocument', () => {
  const entry = () => ({
    updatedAt: T,
    deletedAt: null,
    dataVersion: '2026-11-28',
    onShoppingList: false,
    currentPile: null,
    found: [['3001', 1, 2]],
  });
  const doc = (e: unknown = entry(), key = '10-1') => ({ schemaVersion: 1, sets: { [key]: e } });

  it('accepts a valid document', () => {
    expect(checkDocument(doc())).toBeNull();
    expect(checkDocument({ schemaVersion: 1, sets: {} })).toBeNull();
  });

  it('rejects an unknown field, at the top and in an entry', () => {
    expect(checkDocument({ ...doc(), extra: 1 })).not.toBeNull();
    expect(checkDocument(doc({ ...entry(), extra: 1 }))).not.toBeNull();
  });

  it('rejects a 2-element tuple and a non-positive count', () => {
    expect(checkDocument(doc({ ...entry(), found: [['3001', 1]] }))).not.toBeNull();
    expect(checkDocument(doc({ ...entry(), found: [['3001', 1, 0]] }))).not.toBeNull();
    expect(checkDocument(doc({ ...entry(), found: [['3001', 1.5, 1]] }))).not.toBeNull();
  });

  it('rejects a numeric set key and a malformed one', () => {
    expect(checkDocument(doc(entry(), '123'))).not.toBeNull();
    expect(checkDocument(doc(entry(), '-1'))).not.toBeNull();
    expect(checkDocument(doc(entry(), 'a/b'))).not.toBeNull();
  });

  it('rejects a wrong schema version, a bad timestamp and wrong types', () => {
    expect(checkDocument({ schemaVersion: 2, sets: {} })).not.toBeNull();
    expect(checkDocument(doc({ ...entry(), updatedAt: '2026-12-01T10:00:00Z' }))).not.toBeNull();
    expect(checkDocument(doc({ ...entry(), onShoppingList: 'no' }))).not.toBeNull();
    expect(checkDocument(null)).not.toBeNull();
    expect(checkDocument([])).not.toBeNull();
  });
});
