export interface Summary {
  n: number;
  median: number;
  p95: number;
  max: number;
}

// median of an even count is the mean of the two middle values; p95 is nearest-rank, the
// ceil(0.95 * n)-th smallest sample.
export function summarize(samples: number[]): Summary {
  if (samples.length === 0) throw new Error('summarize needs at least one sample');
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  const median = n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  // Integer arithmetic: ceil(0.95 * n) can drift by one on a float product.
  const p95 = sorted[Math.ceil((n * 95) / 100) - 1];
  return { n, median, p95, max: sorted[n - 1] };
}
