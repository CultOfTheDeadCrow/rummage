// Wire types: exactly the camelCase JSON the pipeline writes (server/pipeline/src/output.rs:39-76).
// Option fields are `null` in the JSON.
export interface IndexEntry {
  setNum: string;
  name: string;
  year: number;
  numParts: number;
  imgUrl: string | null;
}

export interface SetFilePart {
  partNum: string;
  name: string;
  colorId: number;
  colorName: string;
  colorHex: string; // 6 hex digits, no '#'
  isTrans: boolean;
  familyId: string;
  categoryId: number;
  elementId: string | null;
  sizeKey: number | null;
  quantity: number;
  imgUrl: string | null;
}

export interface SetFile {
  setNum: string;
  name: string;
  year: number;
  imgUrl: string | null;
  dataVersion: string;
  parts: SetFilePart[];
  spares: SetFilePart[];
}

// Local records. Timestamps are ISO-8601 UTC strings: they match the sync document, sort
// lexicographically and need no conversion in Phase 6.
export interface SetRecord {
  setNum: string;
  name: string;
  year: number;
  imgUrl: string | null;
  dataVersion: string;
  addedAt: string;
  updatedAt: string;
  deletedAt: string | null;
  onShoppingList: boolean;
  currentPile: string | null;
  // Denormalised sums so the Sets list needs no part scan.
  partsRequired: number;
  partsFound: number;
}

// Key: (setNum, partNum, colorId). Spares are not stored locally (RESEARCH A12).
export interface SetPartRecord {
  setNum: string;
  partNum: string;
  colorId: number;
  required: number;
  found: number;
  name: string;
  colorName: string;
  colorHex: string;
  isTrans: boolean;
  familyId: string;
  categoryId: number;
  elementId: string | null;
  sizeKey: number | null;
  imgUrl: string | null;
}

export interface SyncState {
  syncKey: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}
