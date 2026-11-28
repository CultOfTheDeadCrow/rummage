import { isValidSetNum } from '../catalog/setNum';

// T-02-08: the address bar is untrusted. Set numbers must pass isValidSetNum, taps and warm are
// capped, and anything unreadable falls back to the default.
export const DEFAULT_SETS = ['31388-1', 'SYNTH1500-1'];
export const DEFAULT_TAPS = 100;
export const MAX_TAPS = 1000;
export const DEFAULT_WARM = 10;
export const MAX_WARM = 100;

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Valid, de-duplicated set numbers in request order; the default pair when none is usable. */
export function parseSets(raw: string | undefined): string[] {
  if (raw === undefined) return DEFAULT_SETS;
  const requested = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => isValidSetNum(s));
  const unique = [...new Set(requested)];
  return unique.length > 0 ? unique : DEFAULT_SETS;
}

/** A positive integer capped at `max`; `fallback` for anything else. */
export function parseCount(raw: string | undefined, fallback: number, max: number): number {
  if (raw === undefined || !/^\d{1,6}$/.test(raw)) return fallback;
  const n = Number(raw);
  return n >= 1 ? Math.min(n, max) : fallback;
}
