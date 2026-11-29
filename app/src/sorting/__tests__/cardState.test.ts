import fs from 'node:fs';
import path from 'node:path';

import type { Catalog, CatalogFamily, PileTotal, SetRecord } from '../../data/types';
import { catalogLookup, familyNameFromId } from '../catalogLookup';
import { cardState, initialPile, nextPile, piecesLeft, railOrder } from '../piles';

const FAMILIES = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../../../server/pipeline/tests/fixtures/expected/families.json'),
    'utf8',
  ),
) as CatalogFamily[];

const catalog: Catalog = { families: FAMILIES, categories: [], fetchedAt: 'test' };
const lookup = catalogLookup(catalog);

function pile(familyId: string, required: number, found: number): PileTotal {
  return { familyId, required, found };
}

// partsRequired and partsFound follow the piles unless overridden.
function setWith(piles: PileTotal[], overrides: Partial<SetRecord> = {}): SetRecord {
  return {
    setNum: 'T-1',
    name: 'Test',
    year: 2020,
    imgUrl: null,
    dataVersion: 'test',
    addedAt: '2026-11-28T10:00:00.000Z',
    updatedAt: '2026-11-28T10:00:00.000Z',
    deletedAt: null,
    onShoppingList: false,
    currentPile: null,
    partsRequired: piles.reduce((sum, p) => sum + p.required, 0),
    partsFound: piles.reduce((sum, p) => sum + p.found, 0),
    piles,
    ...overrides,
  };
}

describe('cardState', () => {
  it('is not-started while nothing is found', () => {
    expect(cardState(setWith([pile('reds', 5, 0)]), lookup)).toEqual({ kind: 'not-started' });
  });

  it('is not-started with no catalog when nothing is found', () => {
    expect(cardState(setWith([pile('reds', 5, 0)]), null)).toEqual({ kind: 'not-started' });
  });

  it('is ready when every part is found, even with no lookup', () => {
    const set = setWith([pile('reds', 5, 5), pile('blues', 2, 2)]);
    expect(cardState(set, null)).toEqual({ kind: 'ready' });
    expect(cardState(set, lookup)).toEqual({ kind: 'ready' });
    expect(cardState({ ...set, piles: [] }, null)).toEqual({ kind: 'ready' });
  });

  it('one piece short is sorting with 1 left', () => {
    const state = cardState(setWith([pile('reds', 5, 4)]), lookup);
    expect(state).toMatchObject({ kind: 'sorting', familyId: 'reds', name: 'Reds', left: 1 });
  });

  it('counts pieces, not part rows, and uses the catalog name', () => {
    const state = cardState(setWith([pile('yellows-tans', 40, 10)]), lookup);
    expect(state).toMatchObject({ kind: 'sorting', name: 'Yellows and tans', left: 30 });
  });

  it('equal pieces left with no remembered pile resolves to the lower family sortOrder', () => {
    // blacks (11) and reds (1) both have 5 left; the order of the piles array must not matter.
    const a = cardState(setWith([pile('blacks', 6, 1), pile('reds', 6, 1)]), lookup);
    const b = cardState(setWith([pile('reds', 6, 1), pile('blacks', 6, 1)]), lookup);
    expect(a).toMatchObject({ familyId: 'reds' });
    expect(b).toMatchObject({ familyId: 'reds' });
  });

  it('the family with the most pieces left wins when nothing is remembered', () => {
    const state = cardState(setWith([pile('reds', 10, 8), pile('blacks', 10, 1)]), lookup);
    expect(state).toMatchObject({ familyId: 'blacks', left: 9 });
  });

  it('the remembered pile is shown while it has pieces left', () => {
    const set = setWith([pile('reds', 10, 8), pile('blacks', 10, 1)], { currentPile: 'reds' });
    expect(cardState(set, lookup)).toMatchObject({ familyId: 'reds', left: 2 });
  });

  it('a finished remembered pile moves to the next unfinished pile, wrapping', () => {
    // Rail order: yellows-tans (3), blacks (11), then the finished blues (5).
    const set = setWith([pile('blues', 1, 1), pile('yellows-tans', 1, 0), pile('blacks', 1, 0)], {
      currentPile: 'blues',
    });
    expect(cardState(set, lookup)).toMatchObject({ familyId: 'yellows-tans', left: 1 });
  });

  it('a remembered pile this set does not have falls back to the biggest pile', () => {
    const set = setWith([pile('reds', 3, 1), pile('blacks', 9, 1)], { currentPile: 'greens' });
    expect(cardState(set, lookup)).toMatchObject({ familyId: 'blacks' });
  });

  it('has no state line with no catalog, an unknown catalog or no per-family totals', () => {
    const set = setWith([pile('reds', 5, 1)]);
    expect(cardState(set, null)).toEqual({ kind: 'none' });
    expect(cardState(set, catalogLookup(null))).toEqual({ kind: 'none' });
    expect(cardState({ ...set, piles: [] }, lookup)).toEqual({ kind: 'none' });
    expect(cardState({ ...set, piles: undefined } as unknown as SetRecord, lookup)).toEqual({
      kind: 'none',
    });
  });

  it('swatches are at most 3, unfinished families only, in sortOrder', () => {
    const set = setWith([
      pile('blacks', 4, 0),
      pile('greens', 4, 0),
      pile('reds', 4, 4),
      pile('blues', 4, 1),
      pile('browns', 4, 0),
    ]);
    const state = cardState(set, lookup);
    expect(state.kind).toBe('sorting');
    if (state.kind !== 'sorting') return;
    expect(state.swatches.map((s) => s.familyId)).toEqual(['greens', 'blues', 'browns']);
    expect(state.swatches[0].swatchHex).toBe('237841');
  });

  it('fewer than 3 unfinished families give only that many swatches', () => {
    const state = cardState(setWith([pile('reds', 4, 1), pile('blues', 4, 4)]), lookup);
    if (state.kind !== 'sorting') throw new Error('expected sorting');
    expect(state.swatches.map((s) => s.familyId)).toEqual(['reds']);
  });

  it('an unknown family has no swatch and a name made from its id', () => {
    const state = cardState(setWith([pile('mystery-color', 4, 1)]), lookup);
    if (state.kind !== 'sorting') throw new Error('expected sorting');
    expect(state.name).toBe('Mystery color');
    expect(state.swatches).toEqual([]);
  });
});

describe('pile helpers', () => {
  const order = (id: string) => lookup.familyOrder(id);

  it('piecesLeft never goes negative', () => {
    expect(piecesLeft(pile('reds', 5, 2))).toBe(3);
    expect(piecesLeft(pile('reds', 5, 9))).toBe(0);
  });

  it('railOrder lists unfinished families by sortOrder, then finished ones', () => {
    const piles = [
      pile('blacks', 2, 0),
      pile('reds', 2, 2),
      pile('blues', 2, 1),
      pile('whites', 2, 2),
    ];
    expect(railOrder(piles, order)).toEqual(['blues', 'blacks', 'reds', 'whites']);
  });

  it('railOrder breaks an order tie by family id', () => {
    const piles = [pile('zzz', 2, 0), pile('aaa', 2, 0)];
    expect(railOrder(piles, order)).toEqual(['aaa', 'zzz']);
  });

  it('initialPile prefers the remembered pile, then the most pieces left, and is null for none', () => {
    const piles = [pile('reds', 10, 0), pile('blacks', 20, 0)];
    expect(initialPile(piles, 'reds', order)).toBe('reds');
    expect(initialPile(piles, null, order)).toBe('blacks');
    expect(initialPile(piles, 'greens', order)).toBe('blacks');
    expect(initialPile([], null, order)).toBeNull();
  });

  it('nextPile skips the current and finished piles, wraps, and is null when none is left', () => {
    const piles = [pile('reds', 2, 0), pile('blues', 2, 2), pile('blacks', 2, 0)];
    const rail = railOrder(piles, order);
    expect(nextPile(rail, 'reds', piles)).toBe('blacks');
    expect(nextPile(rail, 'blacks', piles)).toBe('reds');
    expect(nextPile(rail, 'blues', piles)).toBe('reds');
    expect(nextPile(['reds'], 'reds', [pile('reds', 2, 0)])).toBeNull();
    expect(
      nextPile(['reds', 'blues'], 'reds', [pile('reds', 2, 0), pile('blues', 2, 2)]),
    ).toBeNull();
  });
});

describe('catalogLookup', () => {
  it('gives names, swatches and orders for known families', () => {
    expect(lookup.known).toBe(true);
    expect(lookup.familyName('blacks')).toBe('Blacks');
    expect(lookup.familySwatchHex('blacks')).toBe('05131D');
    expect(lookup.familyOrder('blacks')).toBe(11);
  });

  it('falls back safely with no catalog', () => {
    const none = catalogLookup(null);
    expect(none.known).toBe(false);
    expect(none.familyName('yellows-tans')).toBe('Yellows tans');
    expect(none.familySwatchHex('reds')).toBeNull();
    expect(none.familyOrder('reds')).toBe(Number.MAX_SAFE_INTEGER);
    expect(none.categoryName(11)).toBeNull();
    expect(none.categoryOrder(11)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('knows a category by id and gives no heading for an unknown one', () => {
    const withCategories = catalogLookup({
      ...catalog,
      categories: [{ id: 11, name: 'Bricks', sortOrder: 1 }],
    });
    expect(withCategories.categoryName(11)).toBe('Bricks');
    expect(withCategories.categoryOrder(11)).toBe(1);
    expect(withCategories.categoryName(99)).toBeNull();
  });

  it('familyNameFromId turns hyphens into spaces and upper-cases the first letter', () => {
    expect(familyNameFromId('yellows-tans')).toBe('Yellows tans');
    expect(familyNameFromId('no-color')).toBe('No color');
  });
});
