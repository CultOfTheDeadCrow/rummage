import fs from 'node:fs';
import path from 'node:path';

import { catalogLookup } from '../catalogLookup';
import {
  columnsFor,
  compareParts,
  contentWidthFor,
  flatten,
  gridSidePadding,
  type PileItem,
} from '../flatten';
import { sorting } from '../../theme/tokens';

const NO_INSETS = { left: 0, right: 0 };

function columnsAt(windowWidth: number, railOnSide = false, insets = NO_INSETS): number {
  return columnsFor(contentWidthFor(windowWidth, insets, railOnSide));
}

describe('columnsFor over the UI-SPEC window widths', () => {
  it.each([
    [320, 2],
    [390, 2],
    [430, 2],
    [744, 4],
    [820, 4],
    [834, 5],
  ])('window %d with the rail above the grid gives %d columns', (windowWidth, expected) => {
    expect(columnsAt(windowWidth)).toBe(expected);
  });

  it.each([
    [1024, 5],
    [1180, 6],
    [1366, 6],
  ])('window %d with the side rail gives %d columns', (windowWidth, expected) => {
    expect(columnsAt(windowWidth, true)).toBe(expected);
  });

  it('rounds exactly .5 up: content width 799 gives 4 and 800 gives 5', () => {
    expect(columnsFor(799)).toBe(4);
    expect(columnsFor(800)).toBe(5);
  });

  it('gives 2 for a width of 0 or less and 6 for a very wide one', () => {
    expect(columnsFor(0)).toBe(2);
    expect(columnsFor(-40)).toBe(2);
    expect(columnsFor(10_000)).toBe(6);
  });
});

describe('contentWidthFor', () => {
  it('takes 16 px of padding from each side', () => {
    expect(contentWidthFor(390, NO_INSETS, false)).toBe(358);
  });

  it('takes the side rail and only the safe-area inset above 16 on each side', () => {
    expect(contentWidthFor(1024, NO_INSETS, true)).toBe(876);
    expect(contentWidthFor(844, { left: 47, right: 47 }, false)).toBe(750);
    expect(contentWidthFor(844, { left: 10, right: 16 }, false)).toBe(812);
  });
});

describe('gridSidePadding', () => {
  it('is 16 on each side without insets and for insets of 16 or less', () => {
    expect(gridSidePadding({ left: 0, right: 0 })).toEqual({ left: 16, right: 16 });
    expect(gridSidePadding({ left: 16, right: 16 })).toEqual({ left: 16, right: 16 });
  });

  it('becomes the inset when the inset is above 16', () => {
    expect(gridSidePadding({ left: 17, right: 0 })).toEqual({ left: 17, right: 16 });
    expect(gridSidePadding({ left: 47, right: 59 })).toEqual({ left: 47, right: 59 });
  });

  it('follows each side on its own', () => {
    expect(gridSidePadding({ left: 47, right: 0 })).toEqual({ left: 47, right: 16 });
  });

  it.each([320, 390, 430, 744, 820, 834, 844, 1024, 1180, 1366])(
    'content width plus both paddings plus the side rail equals the window width at %d',
    (windowWidth) => {
      const railOnSide = windowWidth >= sorting.railSideMinWidth;
      for (const insets of [
        { left: 0, right: 0 },
        { left: 47, right: 47 },
        { left: 0, right: 59 },
        { left: 10, right: 16 },
      ]) {
        const pad = gridSidePadding(insets);
        const total =
          contentWidthFor(windowWidth, insets, railOnSide) +
          pad.left +
          pad.right +
          (railOnSide ? sorting.railSideWidth : 0);
        expect(total).toBe(windowWidth);
      }
    },
  );
});

function item(name: string, overrides: Partial<PileItem> = {}): PileItem {
  return {
    key: `${name}|1`,
    categoryId: 1,
    sizeKey: null,
    name,
    partNum: name,
    colorName: 'Red',
    colorId: 1,
    complete: false,
    ...overrides,
  };
}

const lookup = catalogLookup(null);

describe('flatten', () => {
  const seven = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => item(n));

  it.each([
    [2, [2, 2, 2, 1]],
    [4, [4, 3]],
    [5, [5, 2]],
    [6, [6, 1]],
  ])('chunks 7 parts into rows of at most %d tiles and ends with the spacer', (columns, sizes) => {
    const rows = flatten(seven, columns, { lookup });
    const tileRows = rows.filter((r) => r.kind === 'tiles');
    expect(tileRows.map((r) => r.keys.length)).toEqual(sizes);
    expect(rows[rows.length - 1]).toEqual({ kind: 'spacer', key: 'end' });
    expect(rows).toHaveLength(tileRows.length + 1);
  });

  it("keys each tile row 'r-' plus its first part key", () => {
    const rows = flatten(seven, 4, { lookup });
    expect(rows[0]).toEqual({ kind: 'tiles', key: 'r-A|1', keys: ['A|1', 'B|1', 'C|1', 'D|1'] });
    expect(rows[1]).toEqual({ kind: 'tiles', key: 'r-E|1', keys: ['E|1', 'F|1', 'G|1'] });
  });

  it('is just the spacer for a pile with no parts', () => {
    expect(flatten([], 4, { lookup })).toEqual([{ kind: 'spacer', key: 'end' }]);
  });

  it('keeps two colours of one part number as separate tiles', () => {
    const rows = flatten(
      [
        item('3001', { key: '3001|5', colorId: 5, colorName: 'Blue' }),
        item('3001', { key: '3001|1' }),
      ],
      4,
      { lookup },
    );
    expect(rows[0]).toMatchObject({ kind: 'tiles', keys: ['3001|5', '3001|1'] });
  });
});

describe('compareParts', () => {
  const catalog = catalogLookup({
    families: [],
    categories: [
      { id: 5, name: 'Plates', sortOrder: 1 },
      { id: 2, name: 'Bricks', sortOrder: 2 },
    ],
    fetchedAt: '2026-11-29T00:00:00.000Z',
  });
  const sorted = (items: PileItem[]) =>
    [...items].sort((a, b) => compareParts(a, b, catalog)).map((i) => i.key);

  it('orders categories by the catalog sort order, unknown ones last by id', () => {
    const items = [
      item('a', { key: 'unknown-9', categoryId: 9 }),
      item('b', { key: 'bricks', categoryId: 2 }),
      item('c', { key: 'plates', categoryId: 5 }),
      item('d', { key: 'unknown-7', categoryId: 7 }),
    ];
    expect(sorted(items)).toEqual(['plates', 'bricks', 'unknown-7', 'unknown-9']);
  });

  it('orders by size ascending with a missing size last, then natural name order', () => {
    const items = [
      item('Brick 10', { key: 'ten' }),
      item('Brick 2', { key: 'two' }),
      item('Brick', { key: 'no-size', sizeKey: null }),
      item('Brick', { key: 'big', sizeKey: 8 }),
      item('Brick', { key: 'small', sizeKey: 2 }),
    ];
    expect(sorted(items)).toEqual(['small', 'big', 'no-size', 'two', 'ten']);
  });

  it('breaks ties by part number, colour name and colour id', () => {
    const items = [
      item('Brick', { key: 'c', partNum: '3002' }),
      item('Brick', { key: 'b2', partNum: '3001', colorName: 'Red', colorId: 2 }),
      item('Brick', { key: 'b1', partNum: '3001', colorName: 'Red', colorId: 1 }),
      item('Brick', { key: 'a', partNum: '3001', colorName: 'Blue', colorId: 9 }),
    ];
    expect(sorted(items)).toEqual(['a', 'b1', 'b2', 'c']);
  });
});

// A small catalog: Bricks before Plates before Tiles, like the real one (ids differ on purpose).
const catalog = catalogLookup({
  families: [],
  categories: [
    { id: 11, name: 'Bricks', sortOrder: 1 },
    { id: 14, name: 'Plates', sortOrder: 2 },
    { id: 19, name: 'Tiles', sortOrder: 3 },
  ],
  fetchedAt: '2026-11-29T00:00:00.000Z',
});

const BRICKS = 11;
const PLATES = 14;
const TILES = 19;

function part(key: string, categoryId: number, overrides: Partial<PileItem> = {}): PileItem {
  return item(key, { key, categoryId, ...overrides });
}

// 13 open parts: 6 bricks, 4 plates, 3 tiles, listed out of order on purpose.
function thirteen(): PileItem[] {
  const bricks = Array.from({ length: 6 }, (_, i) => part(`b${i}`, BRICKS, { sizeKey: i + 1 }));
  const plates = Array.from({ length: 4 }, (_, i) => part(`p${i}`, PLATES, { sizeKey: i + 1 }));
  const tiles = Array.from({ length: 3 }, (_, i) => part(`t${i}`, TILES, { sizeKey: i + 1 }));
  return [...tiles, ...plates, ...bricks];
}

function tileKeys(rows: ReturnType<typeof flatten>): string[] {
  return rows.flatMap((r) => (r.kind === 'tiles' ? r.keys : []));
}

function headings(rows: ReturnType<typeof flatten>): string[] {
  return rows.flatMap((r) => (r.kind === 'heading' ? [r.title] : []));
}

describe('flatten headings and rows', () => {
  it('gives only the spacer for no items and heading, tile row and spacer for one', () => {
    expect(flatten([], 4, { lookup: catalog })).toEqual([{ kind: 'spacer', key: 'end' }]);
    expect(flatten([part('a', BRICKS)], 4, { lookup: catalog })).toEqual([
      { kind: 'heading', key: 'h-11', title: 'Bricks' },
      { kind: 'tiles', key: 'r-a', keys: ['a'] },
      { kind: 'spacer', key: 'end' },
    ]);
  });

  it.each([2, 4, 5, 6])(
    'at %d columns rows hold at most that many keys and never mix two categories',
    (columns) => {
      const items = thirteen();
      const rows = flatten(items, columns, { lookup: catalog });
      const category = new Map(items.map((i) => [i.key, i.categoryId]));

      let current: number | null = null;
      for (const row of rows) {
        if (row.kind === 'heading') current = Number(row.key.slice(2));
        if (row.kind !== 'tiles') continue;
        expect(row.keys.length).toBeGreaterThan(0);
        expect(row.keys.length).toBeLessThanOrEqual(columns);
        expect(new Set(row.keys.map((k) => category.get(k)))).toEqual(new Set([current]));
      }
      expect(tileKeys(rows)).toHaveLength(13);
      expect(headings(rows)).toEqual(['Bricks', 'Plates', 'Tiles']);
    },
  );

  it('orders categories by the catalog, unknown ones last by id and without a heading', () => {
    const rows = flatten(
      [part('x9', 9), part('t', TILES), part('x7', 7), part('b', BRICKS), part('p', PLATES)],
      4,
      { lookup: catalog },
    );
    expect(tileKeys(rows)).toEqual(['b', 'p', 't', 'x7', 'x9']);
    expect(headings(rows)).toEqual(['Bricks', 'Plates', 'Tiles']);
  });

  it('puts size 1 before 2 before 24 and a missing size last within a category', () => {
    const rows = flatten(
      [
        part('none', BRICKS, { name: 'Brick', sizeKey: null }),
        part('s24', BRICKS, { name: 'Brick', sizeKey: 24 }),
        part('s1', BRICKS, { name: 'Brick', sizeKey: 1 }),
        part('s2', BRICKS, { name: 'Brick', sizeKey: 2 }),
      ],
      6,
      { lookup: catalog },
    );
    expect(tileKeys(rows)).toEqual(['s1', 's2', 's24', 'none']);
  });

  it("breaks ties by name, then part number naturally ('3001' < '3001a' < '30010'), colour name, colour id", () => {
    const same = { sizeKey: 2, name: 'Brick' };
    const rows = flatten(
      [
        part('30010', BRICKS, { ...same, partNum: '30010' }),
        part('3001a', BRICKS, { ...same, partNum: '3001a' }),
        part('3001-blue-9', BRICKS, { ...same, partNum: '3001', colorName: 'Blue', colorId: 9 }),
        part('3001-red-2', BRICKS, { ...same, partNum: '3001', colorName: 'Red', colorId: 2 }),
        part('3001-red-1', BRICKS, { ...same, partNum: '3001', colorName: 'Red', colorId: 1 }),
        part('aardvark', BRICKS, { ...same, name: 'Aardvark', partNum: '9999' }),
      ],
      6,
      { lookup: catalog },
    );
    expect(tileKeys(rows)).toEqual([
      'aardvark',
      '3001-blue-9',
      '3001-red-1',
      '3001-red-2',
      '3001a',
      '30010',
    ]);
  });

  it('orders Bricks, Plates, Tiles with the real fixture categories', () => {
    const file = path.resolve(
      __dirname,
      '../../../../server/pipeline/tests/fixtures/expected/categories.json',
    );
    const categories = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      id: number;
      name: string;
      sortOrder: number;
    }[];
    const real = catalogLookup({ families: [], categories, fetchedAt: '2026-11-29T00:00:00.000Z' });
    const id = (name: string) => categories.find((c) => c.name === name)!.id;
    const rows = flatten(
      [part('tile', id('Tiles')), part('plate', id('Plates')), part('brick', id('Bricks'))],
      4,
      { lookup: real },
    );
    expect(headings(rows)).toEqual(['Bricks', 'Plates', 'Tiles']);
  });
});

describe('flatten Found section', () => {
  const mixed = () => [
    part('b-open', BRICKS, { sizeKey: 2 }),
    part('b-done', BRICKS, { sizeKey: 1, complete: true }),
    part('p-done', PLATES, { sizeKey: 1, complete: true }),
    part('t-open', TILES),
  ];

  it("collects complete parts under 'Found (N)' in comparator order, without category headings", () => {
    const rows = flatten(mixed(), 4, { lookup: catalog });
    expect(rows.map((r) => (r.kind === 'tiles' ? r.keys.join(',') : r.kind))).toEqual([
      'heading',
      'b-open',
      'heading',
      't-open',
      'foundHeading',
      'b-done,p-done',
      'spacer',
    ]);
    expect(rows.find((r) => r.kind === 'foundHeading')).toEqual({
      kind: 'foundHeading',
      key: 'found',
      title: 'Found (2)',
    });
  });

  it('has no heading for a category whose parts are all found, and no Found heading with none found', () => {
    expect(headings(flatten(mixed(), 4, { lookup: catalog }))).toEqual(['Bricks', 'Tiles']);
    const none = flatten(thirteen(), 4, { lookup: catalog });
    expect(none.some((r) => r.kind === 'foundHeading')).toBe(false);
  });

  it('counts only tiles that are in the section: a pending complete part is not counted', () => {
    const rows = flatten(mixed(), 4, { lookup: catalog, pendingIds: new Set(['p-done']) });
    expect(rows.find((r) => r.kind === 'foundHeading')).toMatchObject({ title: 'Found (1)' });
    // The pending complete part stays in its category, which therefore keeps its heading.
    expect(headings(rows)).toEqual(['Bricks', 'Plates', 'Tiles']);
  });

  it('keeps an incomplete part that is pending in Found until the flush', () => {
    const items = mixed().map((i) => (i.key === 'b-done' ? { ...i, complete: false } : i));
    const rows = flatten(items, 4, { lookup: catalog, pendingIds: new Set(['b-done']) });
    const foundIndex = rows.findIndex((r) => r.kind === 'foundHeading');
    expect(foundIndex).toBeGreaterThan(-1);
    expect(tileKeys(rows.slice(foundIndex))).toEqual(['b-done', 'p-done']);
    // After the flush (nothing pending) the same part is back under its category.
    const flushed = flatten(items, 4, { lookup: catalog });
    expect(tileKeys(flushed).slice(0, 2)).toEqual(['b-done', 'b-open']);
    expect(flushed.find((r) => r.kind === 'foundHeading')).toMatchObject({ title: 'Found (1)' });
  });

  it('drops the Found heading and its rows with hideFound and keeps everything else identical', () => {
    const shown = flatten(mixed(), 4, { lookup: catalog });
    const hidden = flatten(mixed(), 4, { lookup: catalog, hideFound: true });
    const foundIndex = shown.findIndex((r) => r.kind === 'foundHeading');
    expect(hidden).toEqual([...shown.slice(0, foundIndex), { kind: 'spacer', key: 'end' }]);
  });

  it('flattens a pile whose parts are all found with hideFound to the spacer only', () => {
    const done = [part('a', BRICKS, { complete: true }), part('b', PLATES, { complete: true })];
    expect(flatten(done, 4, { lookup: catalog, hideFound: true })).toEqual([
      { kind: 'spacer', key: 'end' },
    ]);
  });
});

describe('flatten keys', () => {
  it('gives identical rows when the same parts are flattened twice, in any input order', () => {
    const items = thirteen();
    const first = flatten(items, 4, { lookup: catalog });
    const second = flatten([...items].reverse(), 4, { lookup: catalog });
    expect(second).toEqual(first);
    expect(first.map((r) => r.key)).toEqual([...new Set(first.map((r) => r.key))]);
  });

  it("keys headings 'h-' + category id, rows 'r-' + first part key and the section 'found'", () => {
    const rows = flatten([part('a', BRICKS), part('z', PLATES, { complete: true })], 4, {
      lookup: catalog,
    });
    expect(rows.map((r) => r.key)).toEqual(['h-11', 'r-a', 'found', 'r-z', 'end']);
  });
});
