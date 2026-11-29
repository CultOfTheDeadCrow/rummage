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
 * The side padding of the pile view and the footer: 16 on each side, or the safe-area inset on that
 * side when it is larger (a landscape notch). It is also the amount contentWidthFor takes off each
 * side, so the tiles exactly fill the space between the paddings (WR-03).
 */
export function gridSidePadding(insets: { left: number; right: number }): {
  left: number;
  right: number;
} {
  return { left: Math.max(space.xxl, insets.left), right: Math.max(space.xxl, insets.right) };
}

/**
 * The width of the pile view's content: the window minus the side padding on both sides (16, or the
 * safe-area inset when larger), minus the side rail when it sits beside the grid.
 */
export function contentWidthFor(
  windowWidth: number,
  insets: { left: number; right: number },
  railOnSide: boolean,
): number {
  const pad = gridSidePadding(insets);
  return windowWidth - pad.left - pad.right - (railOnSide ? sorting.railSideWidth : 0);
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
  /** Leave out the Found section and its heading (D-11). */
  hideFound?: boolean;
  /** Keys whose move between the open and Found sections is still waiting for a flush (D-08). */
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

function tileRows(items: readonly PileItem[], columns: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < items.length; i += columns) {
    const keys = items.slice(i, i + columns).map((item) => item.key);
    rows.push({ kind: 'tiles', key: `r-${keys[0]}`, keys });
  }
  return rows;
}

/**
 * The rows of one pile's list (D-10, D-11). Open parts come first, in the order above, grouped under
 * a heading per category (none for an unknown category) and cut into rows of at most `columns`
 * keys. Unless `hideFound`, the complete parts follow in one 'Found (N)' section in the same order
 * without category headings. A part is in the Found section when `complete` differs from being in
 * `pendingIds`: a complete part that has not moved yet stays open, and a part taken below its count
 * stays in Found, until the store flushes (D-08). The list always ends with a spacer row.
 */
export function flatten(
  items: readonly PileItem[],
  columns: number,
  options: FlattenOptions,
): Row[] {
  const { lookup, hideFound = false, pendingIds } = options;
  const sorted = [...items].sort((a, b) => compareParts(a, b, lookup));
  const open: PileItem[] = [];
  const found: PileItem[] = [];
  for (const item of sorted) {
    const pending = pendingIds?.has(item.key) ?? false;
    (item.complete !== pending ? found : open).push(item);
  }

  const rows: Row[] = [];
  // `open` is sorted by category first, so each category's parts are one run.
  for (let start = 0; start < open.length;) {
    const categoryId = open[start].categoryId;
    let end = start;
    while (end < open.length && open[end].categoryId === categoryId) end++;
    const title = lookup.categoryName(categoryId);
    if (title !== null) rows.push({ kind: 'heading', key: `h-${categoryId}`, title });
    rows.push(...tileRows(open.slice(start, end), columns));
    start = end;
  }

  if (!hideFound && found.length > 0) {
    rows.push({ kind: 'foundHeading', key: 'found', title: `Found (${found.length})` });
    rows.push(...tileRows(found, columns));
  }

  rows.push({ kind: 'spacer', key: 'end' });
  return rows;
}
