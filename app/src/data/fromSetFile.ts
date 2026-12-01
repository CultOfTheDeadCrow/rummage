import type { PileTotal, SetFile, SetPartRecord, SetRecord } from './types';

// Every repository implementation builds its rows with these functions, so the mapping from
// the wire file to local records cannot drift between engines.

/** Sums required and found per family, sorted by familyId (plain code-unit order). */
export function pileTotals(
  rows: readonly { familyId: string; required: number; found: number }[],
): PileTotal[] {
  const byFamily = new Map<string, PileTotal>();
  for (const row of rows) {
    const total = byFamily.get(row.familyId);
    if (total) {
      total.required += row.required;
      total.found += row.found;
    } else {
      byFamily.set(row.familyId, {
        familyId: row.familyId,
        required: row.required,
        found: row.found,
      });
    }
  }
  return [...byFamily.values()].sort((a, b) =>
    a.familyId < b.familyId ? -1 : a.familyId > b.familyId ? 1 : 0,
  );
}

export function toSetRecord(file: SetFile, nowIso: string): SetRecord {
  return {
    setNum: file.setNum,
    name: file.name,
    year: file.year,
    imgUrl: file.imgUrl,
    dataVersion: file.dataVersion,
    addedAt: nowIso,
    updatedAt: nowIso,
    deletedAt: null,
    onShoppingList: false,
    currentPile: null,
    partsRequired: file.parts.reduce((sum, p) => sum + p.quantity, 0),
    partsFound: 0,
    piles: pileTotals(
      file.parts.map((p) => ({ familyId: p.familyId, required: p.quantity, found: 0 })),
    ),
  };
}

// One row per part, required = quantity, found = 0. Spares are not stored (RESEARCH A12).
export function toPartRecords(file: SetFile): SetPartRecord[] {
  return file.parts.map((p) => ({
    setNum: file.setNum,
    partNum: p.partNum,
    colorId: p.colorId,
    required: p.quantity,
    found: 0,
    name: p.name,
    colorName: p.colorName,
    colorHex: p.colorHex,
    isTrans: p.isTrans,
    familyId: p.familyId,
    categoryId: p.categoryId,
    elementId: p.elementId,
    sizeKey: p.sizeKey,
    imgUrl: p.imgUrl,
  }));
}

/**
 * The row a removed set keeps (D-08): deletedAt and updatedAt set, the progress fields cleared, and
 * identity, addedAt and partsRequired kept so the Phase 6 merge can tell "removed" from "never seen".
 */
export function toTombstone(set: SetRecord, nowIso: string): SetRecord {
  return {
    ...set,
    deletedAt: nowIso,
    updatedAt: nowIso,
    partsFound: 0,
    currentPile: null,
    piles: [],
    onShoppingList: false,
  };
}

/** The non-null image URLs of a set row and its part rows. */
export function imageUrlsOf(
  set: { imgUrl: string | null },
  parts: readonly { imgUrl: string | null }[],
): Set<string> {
  const urls = new Set<string>();
  if (set.imgUrl !== null) urls.add(set.imgUrl);
  for (const p of parts) if (p.imgUrl !== null) urls.add(p.imgUrl);
  return urls;
}

/** `removed` minus `used`, in plain code-unit order (not localeCompare), so every engine orders alike. */
export function unusedUrls(removed: ReadonlySet<string>, used: ReadonlySet<string>): string[] {
  return [...removed].filter((u) => !used.has(u)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
