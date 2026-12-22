// C2: the chapel's side walls. Pure: flat position arrays for the builder, and where the windows go.
export const NAVE = { wall: 10.5, top: 7, pillar: 6, capTop: 6.8, inside: 10, bay: 7 };

/** A point `off` metres right (+) of rail point i, `y` above it. */
function beside(points, i, off, y) {
  const k = Math.min(i, points.length - 2), a = points[k], b = points[k + 1];
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, p = points[i];
  return [p[0] - (dz / l) * off, p[1] + y, p[2] + (dx / l) * off];
}

/** Both walls (floor to top) and both aisle roofs (wall top to the pillar heads): triangles, 9 numbers each. */
export function naveShell(points) {
  const pos = [];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const s of [-1, 1]) for (let i = 0; i + 1 < points.length; i++) {
    const at = (j, off, y) => beside(points, j, s * off, y);
    quad(at(i, NAVE.wall, 0), at(i + 1, NAVE.wall, 0), at(i + 1, NAVE.wall, NAVE.top), at(i, NAVE.wall, NAVE.top));
    quad(at(i, NAVE.wall, NAVE.top), at(i + 1, NAVE.wall, NAVE.top), at(i + 1, NAVE.pillar, NAVE.capTop), at(i, NAVE.pillar, NAVE.capTop));
  }
  return pos;
}

/** Metres along the rail of the windows: the middle of every second bay between pillars. */
export function naveWindows(total) {
  const out = [];
  for (let d = NAVE.bay * 1.5; d < total - 2; d += NAVE.bay * 2) out.push(d);
  return out;
}
