import { isValidSetNum } from '../catalog/setNum';
import type { SyncSetRow } from '../data/repositories';
import type { SyncDocument, SyncSetEntry } from '../data/types';

// Building the outgoing sync document and checking the server's reply (T-06-14). Nothing unchecked
// from the network reaches storage.

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The sync entry of one stored row: a tombstone carries an empty found list. */
export function entryFromRow(row: SyncSetRow): SyncSetEntry {
  const { set } = row;
  return {
    updatedAt: set.updatedAt,
    deletedAt: set.deletedAt,
    dataVersion: set.dataVersion,
    onShoppingList: set.onShoppingList,
    currentPile: set.currentPile,
    found: set.deletedAt === null ? row.found.map((t) => [t[0], t[1], t[2]]) : [],
  };
}

/** The full document: every row, tombstones included, set keys in plain code-unit order. */
export function buildDocument(rows: readonly SyncSetRow[]): SyncDocument {
  const sets: Record<string, SyncSetEntry> = {};
  const ordered = [...rows].sort((a, b) => cmp(a.set.setNum, b.set.setNum));
  for (const row of ordered) sets[row.set.setNum] = entryFromRow(row);
  return { schemaVersion: 1, sets };
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const isIso = (x: unknown): x is string => typeof x === 'string' && ISO_RE.test(x);

function hasExactKeys(o: Obj, keys: readonly string[]): boolean {
  const own = Object.keys(o);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(o, k));
}

function checkEntry(x: unknown, where: string): string | null {
  if (!isObj(x)) return `${where} is not an object`;
  const keys = ['updatedAt', 'deletedAt', 'dataVersion', 'onShoppingList', 'currentPile', 'found'];
  if (!hasExactKeys(x, keys)) return `${where} has missing or unknown fields`;
  if (!isIso(x.updatedAt)) return `${where}.updatedAt is not a timestamp`;
  if (x.deletedAt !== null && !isIso(x.deletedAt)) return `${where}.deletedAt is not a timestamp`;
  if (typeof x.dataVersion !== 'string') return `${where}.dataVersion is not a string`;
  if (typeof x.onShoppingList !== 'boolean') return `${where}.onShoppingList is not a boolean`;
  if (x.currentPile !== null && typeof x.currentPile !== 'string') {
    return `${where}.currentPile is not a string or null`;
  }
  if (!Array.isArray(x.found)) return `${where}.found is not an array`;
  for (let i = 0; i < x.found.length; i++) {
    const t: unknown = x.found[i];
    if (!Array.isArray(t) || t.length !== 3) return `${where}.found[${i}] is not a triple`;
    if (typeof t[0] !== 'string' || t[0] === '') return `${where}.found[${i}] part is invalid`;
    if (!isInt(t[1])) return `${where}.found[${i}] colour is not an integer`;
    if (!isInt(t[2]) || t[2] < 1) return `${where}.found[${i}] count is not a positive integer`;
  }
  return null;
}

/**
 * Shape check of a reply: exact keys, types, tuple shape and valid set numbers. Null when valid,
 * otherwise a short problem naming the field. The reply of a PUT or GET must pass before any of it
 * is applied.
 */
export function checkDocument(x: unknown): string | null {
  if (!isObj(x)) return 'document is not an object';
  if (!hasExactKeys(x, ['schemaVersion', 'sets'])) return 'document has missing or unknown fields';
  if (x.schemaVersion !== 1) return 'schemaVersion is not 1';
  if (!isObj(x.sets)) return 'sets is not an object';
  for (const setNum of Object.keys(x.sets)) {
    // An all-digit key is no real set number ("65415-1") and a JS object would iterate it first, out
    // of code-unit order.
    if (!isValidSetNum(setNum) || /^\d+$/.test(setNum))
      return `set key ${JSON.stringify(setNum)} is not a set number`;
    const problem = checkEntry(x.sets[setNum], `sets[${setNum}]`);
    if (problem) return problem;
  }
  return null;
}
