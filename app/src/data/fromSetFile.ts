import type { SetFile, SetPartRecord, SetRecord } from './types';

// Every repository implementation builds its rows with these two functions, so the mapping from
// the wire file to local records cannot drift between engines.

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
