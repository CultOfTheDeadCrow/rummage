import { isValidSetNum } from './setNum';

// Shape checks for downloaded JSON (T-02-03). Each returns null when the value is valid and
// otherwise a short problem naming the field, such as `parts[12].colorId is not an integer`.
// Nothing unchecked reaches addSet.

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isStrOrNull = (x: unknown): boolean => x === null || isStr(x);

function checkPart(part: unknown, where: string): string | null {
  if (!isObj(part)) return `${where} is not an object`;
  for (const key of ['partNum', 'name', 'colorName', 'colorHex', 'familyId']) {
    if (!isStr(part[key])) return `${where}.${key} is not a string`;
  }
  if (part.partNum === '') return `${where}.partNum is empty`;
  // Stored permanently and later used for colour swatches, so only plain hex digits get through.
  if (!/^[0-9A-Fa-f]{6}$/.test(part.colorHex as string)) {
    return `${where}.colorHex is not 6 hex digits`;
  }
  if (!isInt(part.colorId)) return `${where}.colorId is not an integer`;
  if (!isInt(part.categoryId)) return `${where}.categoryId is not an integer`;
  if (!isInt(part.quantity) || part.quantity < 1) {
    return `${where}.quantity is not an integer of at least 1`;
  }
  if (typeof part.isTrans !== 'boolean') return `${where}.isTrans is not a boolean`;
  if (!isStrOrNull(part.elementId)) return `${where}.elementId is not a string or null`;
  if (!isStrOrNull(part.imgUrl)) return `${where}.imgUrl is not a string or null`;
  if (
    part.sizeKey !== null &&
    !(typeof part.sizeKey === 'number' && Number.isFinite(part.sizeKey))
  ) {
    return `${where}.sizeKey is not a finite number or null`;
  }
  return null;
}

export function checkSetFile(x: unknown): string | null {
  if (!isObj(x)) return 'set file is not an object';
  if (!isValidSetNum(x.setNum)) return 'setNum is not a valid set number';
  if (!isStr(x.name)) return 'name is not a string';
  if (!isInt(x.year)) return 'year is not an integer';
  if (!isStrOrNull(x.imgUrl)) return 'imgUrl is not a string or null';
  if (!isStr(x.dataVersion)) return 'dataVersion is not a string';

  if (!Array.isArray(x.parts) || x.parts.length === 0) return 'parts is not a non-empty array';
  const seen = new Set<string>();
  for (let i = 0; i < x.parts.length; i++) {
    const problem = checkPart(x.parts[i], `parts[${i}]`);
    if (problem) return problem;
    const part = x.parts[i] as Obj;
    const key = `${part.partNum as string}\u0000${part.colorId as number}`;
    if (seen.has(key)) return `parts[${i}] repeats the (partNum, colorId) key of an earlier part`;
    seen.add(key);
  }

  if (!Array.isArray(x.spares)) return 'spares is not an array';
  for (let i = 0; i < x.spares.length; i++) {
    const problem = checkPart(x.spares[i], `spares[${i}]`);
    if (problem) return problem;
  }
  return null;
}

export function checkFamilies(x: unknown): string | null {
  if (!Array.isArray(x) || x.length === 0) return 'families is not a non-empty array';
  const seen = new Set<string>();
  for (let i = 0; i < x.length; i++) {
    const entry: unknown = x[i];
    const where = `families[${i}]`;
    if (!isObj(entry)) return `${where} is not an object`;
    if (!isStr(entry.id) || entry.id === '') return `${where}.id is not a non-empty string`;
    if (!isStr(entry.name)) return `${where}.name is not a string`;
    // Used later for colour swatches, so only plain hex digits get through.
    if (!isStr(entry.swatchHex) || !/^[0-9A-Fa-f]{6}$/.test(entry.swatchHex)) {
      return `${where}.swatchHex is not 6 hex digits`;
    }
    if (!isInt(entry.sortOrder)) return `${where}.sortOrder is not an integer`;
    if (seen.has(entry.id)) return `${where}.id repeats an earlier family id`;
    seen.add(entry.id);
  }
  return null;
}

export function checkCategories(x: unknown): string | null {
  if (!Array.isArray(x)) return 'categories is not an array';
  const seen = new Set<number>();
  for (let i = 0; i < x.length; i++) {
    const entry: unknown = x[i];
    const where = `categories[${i}]`;
    if (!isObj(entry)) return `${where} is not an object`;
    if (!isInt(entry.id)) return `${where}.id is not an integer`;
    if (!isStr(entry.name)) return `${where}.name is not a string`;
    if (!isInt(entry.sortOrder)) return `${where}.sortOrder is not an integer`;
    if (seen.has(entry.id)) return `${where}.id repeats an earlier category id`;
    seen.add(entry.id);
  }
  return null;
}

export function checkIndex(x: unknown): string | null {
  if (!Array.isArray(x)) return 'index is not an array';
  for (let i = 0; i < x.length; i++) {
    const entry: unknown = x[i];
    const where = `index[${i}]`;
    if (!isObj(entry)) return `${where} is not an object`;
    if (!isValidSetNum(entry.setNum)) return `${where}.setNum is not a valid set number`;
    if (!isStr(entry.name)) return `${where}.name is not a string`;
    if (!isInt(entry.year)) return `${where}.year is not an integer`;
    if (!isInt(entry.numParts)) return `${where}.numParts is not an integer`;
    if (!isStrOrNull(entry.imgUrl)) return `${where}.imgUrl is not a string or null`;
  }
  return null;
}

// meta.json is a served file whose text reaches Settings (T-06-28): only its dataVersion is read.
export function checkMeta(x: unknown): string | null {
  if (!isObj(x)) return 'meta is not an object';
  if (!isStr(x.dataVersion) || !/^\d{4}-\d{2}-\d{2}$/.test(x.dataVersion)) {
    return 'dataVersion is not a YYYY-MM-DD date';
  }
  return null;
}
