const countFormat = new Intl.NumberFormat('en-US');

/** Part counts with thousands grouping: 1536 -> "1,536". */
export function formatCount(n: number): string {
  return countFormat.format(n);
}
