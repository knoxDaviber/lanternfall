export function frameStats(ms) {
  const arr = Array.isArray(ms) ? ms : [];
  const n = arr.length;
  if (n === 0) {
    return { n: 0, median: 0, p95: 0, max: 0, over34: 0, over50: 0 };
  }
  const sorted = arr.slice().sort((a, b) => a - b);
  let over34 = 0;
  let over50 = 0;
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (v > 34) over34++;
    if (v > 50) over50++;
  }
  const medianIdx = Math.max(0, Math.ceil(0.5 * n) - 1);
  const p95Idx = Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1));
  return {
    n,
    median: sorted[medianIdx],
    p95: sorted[p95Idx],
    max: sorted[n - 1],
    over34,
    over50,
  };
}

export function pickQuality(costs) {
  if (!Array.isArray(costs)) return 0;
  for (let i = costs.length - 1; i >= 0; i--) {
    const c = costs[i];
    if (typeof c === 'number' && Number.isFinite(c) && c <= 24) {
      return Math.min(i, 2);
    }
  }
  return 0;
}
