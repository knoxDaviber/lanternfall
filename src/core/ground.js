// C1: the ground ribbon as rows of points, one row per rail point, left to right.
export const GROUND_OFFSETS = { town: [-60, -30, -15, 0, 15, 30, 60], other: [-15, 0, 15] };
const CLEAR = 6; // metres from the rail inside which no ground may stand above it

/** `edges[i]` is how far the 15 m row of point i lies under the rail; rows further out lie 0.3 m lower each. */
export function groundRows(points, set, edges) {
  const offs = GROUND_OFFSETS[set] || GROUND_OFFSETS.other;
  return points.map((p, i) => {
    const a = points[Math.min(i, points.length - 2)], b = points[Math.min(i, points.length - 2) + 1];
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
    return offs.map((off) => {
      if (!off) return [p[0], p[1], p[2]];
      const x = p[0] - (dz / l) * off, z = p[2] + (dx / l) * off;
      let y = p[1] - edges[i] - 0.3 * Math.max(0, Math.round(Math.log2(Math.abs(off) / 15)));
      if (offs.length > 3) for (const q of points) if (Math.hypot(q[0] - x, q[2] - z) < CLEAR) y = Math.min(y, q[1] - edges[i]);
      return [x, y, z];
    });
  });
}

/** Triangles of the ribbon as vertex indices (row * width + column); those a bend has turned face down are left out. */
export function groundTriangles(rows) {
  const n = rows[0].length, out = [];
  const at = (k) => rows[Math.floor(k / n)][k % n];
  const push = (a, b, c) => {
    const A = at(a), B = at(b), C = at(c);
    if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) > 0) out.push(a, b, c);
  };
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = i * n + j;
    push(a, a + n + 1, a + n); push(a, a + 1, a + n + 1);
  }
  return out;
}
