import { catalogLookup } from '../catalogLookup';
import { columnsFor, compareParts, contentWidthFor, flatten, type PileItem } from '../flatten';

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
