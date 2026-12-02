import fs from 'node:fs';
import path from 'node:path';

import type { Catalog, CatalogFamily, PileTotal } from '../../data/types';
import { catalogLookup } from '../catalogLookup';
import { initialPile, nextPile, piecesLeft, railOrder } from '../piles';

// Pile rules of the sorting screen (SORT-02, SORT-03, SORT-07): the rail order, the pile a set opens
// on, and the pile Next selects. Orders come from the real family list of the golden fixture.
const FAMILIES = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../../../../server/pipeline/tests/fixtures/expected/families.json'),
    'utf8',
  ),
) as CatalogFamily[];
const lookup = catalogLookup({ families: FAMILIES, categories: [], fetchedAt: 'test' } as Catalog);

function pile(familyId: string, required: number, found: number): PileTotal {
  return { familyId, required, found };
}

// A hand-made order for the cases that must not depend on the catalog.
const ORDER: Record<string, number> = { reds: 1, greens: 2, blues: 3 };
const orderOf = (id: string) => ORDER[id] ?? Number.MAX_SAFE_INTEGER;

describe('railOrder', () => {
  it('puts unfinished piles first by family order, finished piles last', () => {
    const piles = [pile('reds', 10, 7), pile('blues', 4, 4), pile('greens', 6, 1)];
    expect(railOrder(piles, orderOf)).toEqual(['reds', 'greens', 'blues']);
  });

  it('sorts a family the catalog does not know after the known unfinished ones', () => {
    const piles = [pile('zz', 3, 0), pile('blues', 4, 0), pile('reds', 2, 0)];
    expect(railOrder(piles, orderOf)).toEqual(['reds', 'blues', 'zz']);
  });

  it('breaks equal family orders by familyId', () => {
    const piles = [pile('yy', 1, 0), pile('xx', 1, 0), pile('zz', 1, 0)];
    expect(railOrder(piles, orderOf)).toEqual(['xx', 'yy', 'zz']);
  });

  it('keeps unknown families by familyId among the finished piles too', () => {
    const piles = [pile('zz', 1, 1), pile('aa', 1, 1), pile('reds', 1, 1)];
    expect(railOrder(piles, orderOf)).toEqual(['reds', 'aa', 'zz']);
  });

  it('is empty for a set with no piles', () => {
    expect(railOrder([], orderOf)).toEqual([]);
  });

  it('uses the real family order: Racing Leopard starts as Yellows and tans, Blues, Blacks', () => {
    const piles = [pile('blacks', 1, 0), pile('blues', 1, 0), pile('yellows-tans', 1, 0)];
    expect(railOrder(piles, lookup.familyOrder)).toEqual(['yellows-tans', 'blues', 'blacks']);
  });
});

describe('railOrder by pile order (D-18)', () => {
  // Names stand in for the catalog; 'blacks' sorts before 'Blues' only by code units' case rule.
  const NAMES: Record<string, string> = {
    reds: 'Reds',
    greens: 'Greens',
    blues: 'Blues',
    blacks: 'Blacks',
    lowerblacks: 'blacks',
    zz: 'Zzz',
  };
  const nameOf = (id: string) => NAMES[id] ?? id;
  const ORDER6: Record<string, number> = { reds: 1, greens: 2, blues: 3, blacks: 4, zz: 9 };
  const order6 = (id: string) => ORDER6[id] ?? 50;

  const piles = [
    pile('reds', 10, 2), // 8 left
    pile('greens', 6, 0), // 6 left
    pile('blues', 12, 4), // 8 left
    pile('blacks', 3, 3), // done
    pile('zz', 1, 1), // done
  ];

  it('most-left lists pieces left descending, ties by catalog order, finished last', () => {
    expect(railOrder(piles, order6, 'most-left', nameOf)).toEqual([
      'reds',
      'blues',
      'greens',
      'blacks',
      'zz',
    ]);
  });

  it('fewest-left lists pieces left ascending, ties by catalog order, finished last', () => {
    expect(railOrder(piles, order6, 'fewest-left', nameOf)).toEqual([
      'greens',
      'reds',
      'blues',
      'blacks',
      'zz',
    ]);
  });

  it('breaks equal counts by familyId when the catalog orders tie as well', () => {
    const tied = [pile('yy', 4, 0), pile('xx', 4, 0), pile('zz', 4, 0)];
    expect(railOrder(tied, orderOf, 'most-left')).toEqual(['xx', 'yy', 'zz']);
    expect(railOrder(tied, orderOf, 'fewest-left')).toEqual(['xx', 'yy', 'zz']);
  });

  it('catalog is identical to the default call (regression)', () => {
    expect(railOrder(piles, order6, 'catalog', nameOf)).toEqual(railOrder(piles, order6));
    expect(railOrder(piles, order6)).toEqual(['reds', 'greens', 'blues', 'blacks', 'zz']);
  });

  it('a-z compares names with plain code-unit comparison, finished last', () => {
    // 'Blues' < 'Greens' < 'Reds' among the open piles; finished 'Blacks' < 'Zzz'.
    expect(railOrder(piles, order6, 'a-z', nameOf)).toEqual([
      'blues',
      'greens',
      'reds',
      'blacks',
      'zz',
    ]);
    // Upper case sorts before lower case: 'Blacks' < 'Blues' < 'blacks'.
    const mixed = [pile('lowerblacks', 1, 0), pile('blues', 1, 0), pile('blacks', 1, 0)];
    expect(railOrder(mixed, order6, 'a-z', nameOf)).toEqual(['blacks', 'blues', 'lowerblacks']);
  });

  it('a-z breaks equal names by catalog order, then familyId', () => {
    const same = (id: string) => (id === 'zz' ? 'Zzz' : 'Same');
    const tied = [pile('c', 1, 0), pile('a', 1, 0), pile('b', 1, 0)];
    const byId = (id: string) => ({ a: 2, b: 1, c: 2 })[id] ?? 0;
    expect(railOrder(tied, byId, 'a-z', same)).toEqual(['b', 'a', 'c']);
  });

  it('a-z without a name function falls back to the catalog order', () => {
    expect(railOrder(piles, order6, 'a-z')).toEqual(railOrder(piles, order6));
  });

  it('nextPile over each order follows it, wraps and skips finished piles', () => {
    for (const sort of ['most-left', 'fewest-left', 'catalog', 'a-z'] as const) {
      const rail = railOrder(piles, order6, sort, nameOf);
      const open = rail.filter((id) => id !== 'blacks' && id !== 'zz');
      for (let i = 0; i < open.length; i++) {
        expect(nextPile(rail, open[i], piles)).toBe(open[(i + 1) % open.length]);
      }
    }
  });
});

describe('initialPile', () => {
  it('opens on the remembered pile, even when it is done', () => {
    const piles = [pile('reds', 3, 0), pile('blues', 2, 2)];
    expect(initialPile(piles, 'blues', orderOf)).toBe('blues');
  });

  it('falls back to the pile with the most left when the remembered pile is not in the set', () => {
    const piles = [pile('reds', 3, 0), pile('greens', 9, 1)];
    expect(initialPile(piles, 'gone', orderOf)).toBe('greens');
  });

  it('opens on the pile with the most left when nothing is remembered', () => {
    const piles = [pile('reds', 3, 0), pile('greens', 9, 1), pile('blues', 5, 0)];
    expect(initialPile(piles, null, orderOf)).toBe('greens');
  });

  it('breaks a tie on most left by the lower family order', () => {
    const piles = [pile('blacks', 1, 0), pile('blues', 1, 0), pile('yellows-tans', 1, 0)];
    expect(initialPile(piles, null, lookup.familyOrder)).toBe('yellows-tans');
  });

  it('is null for a set with no piles', () => {
    expect(initialPile([], null, orderOf)).toBeNull();
    expect(initialPile([], 'reds', orderOf)).toBeNull();
  });
});

describe('nextPile', () => {
  const piles = [pile('reds', 3, 0), pile('greens', 6, 6), pile('blues', 4, 1)];
  const order = ['reds', 'greens', 'blues'];

  it('skips finished piles', () => {
    expect(nextPile(order, 'reds', piles)).toBe('blues');
  });

  it('wraps from the last unfinished pile to the first unfinished', () => {
    expect(nextPile(order, 'blues', piles)).toBe('reds');
  });

  it('never returns the current pile', () => {
    expect(nextPile(order, 'reds', [pile('reds', 3, 0)])).toBeNull();
  });

  it('is null when no other pile has pieces left', () => {
    expect(
      nextPile(order, 'blues', [pile('reds', 3, 3), pile('greens', 6, 6), pile('blues', 4, 1)]),
    ).toBeNull();
    expect(
      nextPile(order, 'reds', [pile('reds', 3, 3), pile('greens', 6, 6), pile('blues', 4, 4)]),
    ).toBeNull();
  });

  it('follows the frozen order, not the totals', () => {
    // greens is listed before blues in the frozen order, so it wins when it has pieces left again.
    const live = [pile('reds', 3, 0), pile('greens', 6, 5), pile('blues', 4, 1)];
    expect(nextPile(order, 'reds', live)).toBe('greens');
  });

  it('treats an unknown current pile as the start of the order', () => {
    expect(nextPile(order, 'gone', piles)).toBe('reds');
  });
});

describe('piecesLeft', () => {
  it('is never negative', () => {
    expect(piecesLeft(pile('reds', 3, 5))).toBe(0);
    expect(piecesLeft(pile('reds', 3, 1))).toBe(2);
  });
});
