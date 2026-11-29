// Worst-case synthetic set for the storage spike (D-04): N distinct (partNum, colorId) rows drawn
// from real parts. Pure and seeded, so the same inputs give byte-identical JSON.
//
// This file is also imported by Node (app/scripts/build-spike-data.mjs) through built-in type
// stripping, so it uses erasable TypeScript only: no enums, namespaces or parameter properties,
// `import type` for types, and no value imports.
import type { SetFile, SetFilePart } from '../data/types';

export interface SyntheticOptions {
  count: number;
  seed: number;
  setNum: string;
  name: string;
  year: number;
  dataVersion: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const keyOf = (partNum: string, colorId: number): string => `${partNum}:${colorId}`;

// Fields in the pipeline's order (server/pipeline/src/output.rs).
function makeRow(
  part: SetFilePart,
  color: SetFilePart,
  quantity: number,
  imgUrl: null,
): SetFilePart {
  return {
    partNum: part.partNum,
    name: part.name,
    colorId: color.colorId,
    colorName: color.colorName,
    colorHex: color.colorHex,
    isTrans: color.isTrans,
    familyId: color.familyId,
    categoryId: part.categoryId,
    elementId: part === color ? part.elementId : null,
    sizeKey: part.sizeKey,
    quantity,
    imgUrl,
  };
}

export function buildSyntheticSet(pool: SetFilePart[], opts: SyntheticOptions): SetFile {
  const { count, seed } = opts;
  const rng = mulberry32(seed);

  // Dedupe, first occurrence wins.
  const seen = new Set<string>();
  const distinct: SetFilePart[] = [];
  const firstByPart = new Map<string, SetFilePart>();
  const firstByColor = new Map<number, SetFilePart>();
  for (const row of pool) {
    if (!firstByPart.has(row.partNum)) firstByPart.set(row.partNum, row);
    if (!firstByColor.has(row.colorId)) firstByColor.set(row.colorId, row);
    const key = keyOf(row.partNum, row.colorId);
    if (seen.has(key)) continue;
    seen.add(key);
    distinct.push(row);
  }

  // Fisher-Yates with the seeded generator.
  const shuffled = distinct.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }

  const chosen: { part: SetFilePart; color: SetFilePart }[] = shuffled
    .slice(0, count)
    .map((row) => ({ part: row, color: row }));

  if (chosen.length < count) {
    const have = new Set(chosen.map((c) => keyOf(c.part.partNum, c.color.colorId)));
    const partNums = Array.from(firstByPart.keys()).sort();
    const colorIds = Array.from(firstByColor.keys()).sort((a, b) => a - b);
    outer: for (const partNum of partNums) {
      for (const colorId of colorIds) {
        if (chosen.length >= count) break outer;
        const key = keyOf(partNum, colorId);
        if (have.has(key)) continue;
        have.add(key);
        chosen.push({ part: firstByPart.get(partNum)!, color: firstByColor.get(colorId)! });
      }
    }
  }
  if (chosen.length < count) {
    throw new Error(`pool gives ${chosen.length} distinct rows, ${count} needed`);
  }

  const parts = chosen.map(({ part, color }) =>
    makeRow(part, color, 1 + Math.floor(rng() * 20), null),
  );
  parts.sort((a, b) => {
    if (a.partNum !== b.partNum) return a.partNum < b.partNum ? -1 : 1;
    return a.colorId - b.colorId;
  });

  return {
    setNum: opts.setNum,
    name: opts.name,
    year: opts.year,
    imgUrl: null,
    dataVersion: opts.dataVersion,
    parts,
    spares: [],
  };
}
