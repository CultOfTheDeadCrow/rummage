import type { Catalog } from '../data/types';

// Names, orders and swatches for colour families and part categories. Built from the cached
// catalog; with no catalog (offline, never fetched) every lookup has a safe fallback, so a screen
// never shows a guessed name or colour.
export interface CatalogLookup {
  /** False when there is no catalog: callers show no state line instead of a guess. */
  known: boolean;
  familyName(id: string): string;
  /** Six hex digits without '#', or null for an unknown family. */
  familySwatchHex(id: string): string | null;
  familyOrder(id: string): number;
  /** Null for an unknown category: no heading is drawn. */
  categoryName(id: number): string | null;
  categoryOrder(id: number): number;
}

const UNKNOWN_ORDER = Number.MAX_SAFE_INTEGER;

/** 'yellows-tans' gives 'Yellows tans': hyphens become spaces, the first letter is upper-cased. */
export function familyNameFromId(id: string): string {
  const spaced = id.replace(/-/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function catalogLookup(catalog: Catalog | null): CatalogLookup {
  const families = new Map((catalog?.families ?? []).map((f) => [f.id, f]));
  const categories = new Map((catalog?.categories ?? []).map((c) => [c.id, c]));

  return {
    known: catalog !== null,
    familyName: (id) => families.get(id)?.name ?? familyNameFromId(id),
    familySwatchHex: (id) => families.get(id)?.swatchHex ?? null,
    familyOrder: (id) => families.get(id)?.sortOrder ?? UNKNOWN_ORDER,
    categoryName: (id) => categories.get(id)?.name ?? null,
    categoryOrder: (id) => categories.get(id)?.sortOrder ?? UNKNOWN_ORDER,
  };
}
