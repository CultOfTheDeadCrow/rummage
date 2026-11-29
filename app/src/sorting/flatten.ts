import { sorting, space } from '../theme/tokens';
import type { CatalogLookup } from './catalogLookup';

// The pure layout rules of the pile view (UI-SPEC "Grid, rows and virtualisation"): how many
// columns fit, and how the parts of one pile become the rows of one virtualised list. No React, so
// the column count can be tested at many widths.

/**
 * Tiles per row: clamp(round((W + gap) / (target + gap)), 2, max) over the pile-view content width
 * W. Exactly .5 rounds up (W 799 gives 4, W 800 gives 5 at the defaults).
 */
export function columnsFor(
  contentWidth: number,
  gap: number = space.m,
  target: number = sorting.tileTarget,
  max: number = sorting.maxColumns,
): number {
  if (Number.isNaN(contentWidth)) return 2;
  const raw = Math.round((contentWidth + gap) / (target + gap));
  return Math.max(2, Math.min(max, raw));
}

/**
 * The width of the pile view's content: the window minus the side padding on both sides, minus the
 * side rail when it sits beside the grid, minus any left and right safe-area inset above 16.
 */
export function contentWidthFor(
  windowWidth: number,
  insets: { left: number; right: number },
  railOnSide: boolean,
): number {
  return (
    windowWidth -
    2 * space.xxl -
    (railOnSide ? sorting.railSideWidth : 0) -
    Math.max(0, insets.left - 16) -
    Math.max(0, insets.right - 16)
  );
}

/** What flatten needs to know about one part of the pile. */
export interface PileItem {
  key: string;
  categoryId: number;
  sizeKey: number | null;
  name: string;
  partNum: string;
  colorName: string;
  colorId: number;
  /** From the store, not from props: found >= required. */
  complete: boolean;
}

export type Row =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'tiles'; key: string; keys: string[] }
  | { kind: 'foundHeading'; key: string; title: string }
  | { kind: 'spacer'; key: string };

export interface FlattenOptions {
  lookup: CatalogLookup;
  /** Plan 03-03: hide the Found section. */
  hideFound?: boolean;
  /** Plan 03-03: complete parts that have not moved to the Found section yet. */
  pendingIds?: ReadonlySet<string>;
}

// One collator for every comparison: numeric, so '3001' sorts before '30000' and 'Brick 2' before
// 'Brick 10'.
const collator = new Intl.Collator('en', { numeric: true });

function byNumber(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The order of parts in a pile (D-10): category by the catalog's curated order (then id), size key
 * ascending with a missing size last, then name, part number, colour name and colour id.
 */
export function compareParts(a: PileItem, b: PileItem, lookup: CatalogLookup): number {
  const byCategory =
    byNumber(lookup.categoryOrder(a.categoryId), lookup.categoryOrder(b.categoryId)) ||
    byNumber(a.categoryId, b.categoryId);
  if (byCategory !== 0) return byCategory;
  if (a.sizeKey !== b.sizeKey) {
    if (a.sizeKey === null) return 1;
    if (b.sizeKey === null) return -1;
    return byNumber(a.sizeKey, b.sizeKey);
  }
  return (
    collator.compare(a.name, b.name) ||
    collator.compare(a.partNum, b.partNum) ||
    collator.compare(a.colorName, b.colorName) ||
    byNumber(a.colorId, b.colorId)
  );
}

/**
 * The rows of one pile's list. In this plan every part is an open tile in the order above, in rows
 * of at most `columns` keys, then a trailing spacer; plan 03-03 adds the category headings, the
 * Found section, hideFound and pendingIds through the same options object.
 */
export function flatten(
  items: readonly PileItem[],
  columns: number,
  options: FlattenOptions,
): Row[] {
  const sorted = [...items].sort((a, b) => compareParts(a, b, options.lookup));
  const rows: Row[] = [];
  for (let i = 0; i < sorted.length; i += columns) {
    const keys = sorted.slice(i, i + columns).map((item) => item.key);
    rows.push({ kind: 'tiles', key: `r-${keys[0]}`, keys });
  }
  rows.push({ kind: 'spacer', key: 'end' });
  return rows;
}
