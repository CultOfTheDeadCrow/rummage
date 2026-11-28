const countFormat = new Intl.NumberFormat('en-US');

/** Part counts with thousands grouping: 1536 -> "1,536". */
export function formatCount(n: number): string {
  return countFormat.format(n);
}

/**
 * Whole percent found, rounded down so only a complete set reads 100: 1,499 of 1,500 is 99.
 * A set with no parts to find (required 0) is 0, never NaN. Clamped to 0..100.
 */
export function percentFound(found: number, required: number): number {
  if (!(required > 0)) return 0;
  const percent = Math.floor((100 * found) / required);
  return Math.min(100, Math.max(0, percent));
}
