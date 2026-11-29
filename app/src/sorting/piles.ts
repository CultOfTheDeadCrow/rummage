import type { PileTotal, SetRecord } from '../data/types';
import type { CatalogLookup } from './catalogLookup';

// Pile rules for the Sets card and the sorting screen. Pure and framework-free, with plain
// comparisons (never localeCompare), so every device orders alike.

/** Pieces still to find in a pile (never negative). */
export function piecesLeft(p: PileTotal): number {
  return Math.max(0, p.required - p.found);
}

function compare<T extends string | number>(a: T, b: T): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The rail order: families with pieces left by `orderOf` (then familyId), followed by finished
 * families in the same order.
 */
export function railOrder(
  piles: readonly PileTotal[],
  orderOf: (familyId: string) => number,
): string[] {
  const byOrder = (a: PileTotal, b: PileTotal) =>
    compare(orderOf(a.familyId), orderOf(b.familyId)) || compare(a.familyId, b.familyId);
  const open = piles.filter((p) => piecesLeft(p) > 0).sort(byOrder);
  const done = piles.filter((p) => piecesLeft(p) === 0).sort(byOrder);
  return [...open, ...done].map((p) => p.familyId);
}

/**
 * The pile to open first: the remembered one when this set has that family, otherwise the family
 * with the most pieces left (ties by `orderOf`, then familyId). Null for a set with no piles.
 */
export function initialPile(
  piles: readonly PileTotal[],
  currentPile: string | null,
  orderOf: (familyId: string) => number,
): string | null {
  if (currentPile !== null && piles.some((p) => p.familyId === currentPile)) return currentPile;
  const sorted = [...piles].sort(
    (a, b) =>
      compare(piecesLeft(b), piecesLeft(a)) ||
      compare(orderOf(a.familyId), orderOf(b.familyId)) ||
      compare(a.familyId, b.familyId),
  );
  return sorted.length > 0 ? sorted[0].familyId : null;
}

/**
 * The first family after `current` in `order`, wrapping, that still has pieces left. `current`
 * itself is excluded. Null when no other pile has pieces left.
 */
export function nextPile(
  order: readonly string[],
  current: string,
  piles: readonly PileTotal[],
): string | null {
  const start = order.indexOf(current);
  for (let step = 1; step <= order.length; step++) {
    const id = order[(start + step) % order.length];
    if (id === current) continue;
    const pile = piles.find((p) => p.familyId === id);
    if (pile && piecesLeft(pile) > 0) return id;
  }
  return null;
}

export interface CardSwatch {
  familyId: string;
  swatchHex: string;
}

export type CardState =
  | { kind: 'not-started' }
  | { kind: 'none' }
  | { kind: 'sorting'; familyId: string; name: string; left: number; swatches: CardSwatch[] }
  | { kind: 'ready' };

const MAX_SWATCHES = 3;

/**
 * What a Sets card says about its set (D-16). Never a guess: with no catalog or no per-family
 * totals the card says 'Not started' (nothing found) or nothing at all.
 */
export function cardState(set: SetRecord, lookup: CatalogLookup | null): CardState {
  if (set.partsRequired > 0 && set.partsFound >= set.partsRequired) return { kind: 'ready' };
  if (set.partsFound === 0) return { kind: 'not-started' };
  if (!lookup || !lookup.known || !set.piles || set.piles.length === 0) return { kind: 'none' };

  const orderOf = lookup.familyOrder;
  const order = railOrder(set.piles, orderOf);
  const remembered = set.piles.find((p) => p.familyId === set.currentPile);

  let familyId: string | null;
  if (remembered && piecesLeft(remembered) > 0) {
    familyId = remembered.familyId;
  } else if (remembered) {
    familyId = nextPile(order, remembered.familyId, set.piles);
  } else {
    familyId = initialPile(set.piles, null, orderOf);
  }
  const pile = set.piles.find((p) => p.familyId === familyId);
  if (!pile || piecesLeft(pile) === 0) return { kind: 'none' };

  const swatches: CardSwatch[] = [];
  for (const id of order) {
    const entry = set.piles.find((p) => p.familyId === id);
    const hex = lookup.familySwatchHex(id);
    if (entry && piecesLeft(entry) > 0 && hex !== null) {
      swatches.push({ familyId: id, swatchHex: hex });
    }
    if (swatches.length === MAX_SWATCHES) break;
  }

  return {
    kind: 'sorting',
    familyId: pile.familyId,
    name: lookup.familyName(pile.familyId),
    left: piecesLeft(pile),
    swatches,
  };
}
