// FILE: src/core/layout.js
// Pure layout / collision helpers for the simulation core.
// Vectors are plain [x, y, z] arrays; the ground plane is x/z.
// No three.js, no DOM, no randomness. Inputs are never mutated;
// every public function returns freshly allocated data.

import { angleBetween } from './vec.js';

const T_EPS = 1e-12;                 // degenerate direction component
const SPAN_EPS = 1e-9;               // overlap needed to count as interior crossing
const CONE = (55 * Math.PI) / 180;   // spawn view cone
const MIN_FROM_ORIGIN = 3;           // spawn minimum horizontal distance
const EYE_Y = 1.6;                   // eye height above the frame origin
const HEAD_Y = 1.4;                  // head height above a candidate spot
const RING_FIRST = 1;                // first ring index (radius = idx * 0.5)
const RING_LAST = 40;                // last ring index (radius = 20)
const RING_ANGLES = 32;
const MARGIN = 0.45;                 // steering solid margin
const CORNER_PAD = 0.05;             // extra pad on the steering corners
const AHEAD_NEAR = 3;
const AHEAD_FAR = 30;
const LATERALS = [0, 2, -2, 4, -4];

const blockersOf = (layout) => (layout && layout.blockers) || [];
const floorOf = (layout) => (layout && layout.floor) || [];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const hyp = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

/** Absolute x/z bounds of a box (tolerates reversed corners). */
function bounds(b) {
  return {
    x0: Math.min(b.x0, b.x1),
    x1: Math.max(b.x0, b.x1),
    z0: Math.min(b.z0, b.z1),
    z1: Math.max(b.z0, b.z1),
    h: b.h,
  };
}

/** New box grown by r on all sides in x/z. */
function grown(b, r) {
  const q = bounds(b);
  return { x0: q.x0 - r, x1: q.x1 + r, z0: q.z0 - r, z1: q.z1 + r, h: q.h };
}

/**
 * Slab-clip the ray a + t*d (x/z only) against a rectangle.
 * Returns [tEnter, tExit] with 0 <= tEnter <= tExit <= 1, or null.
 */
function clipT(ax, az, dx, dz, r) {
  let t0 = 0;
  let t1 = 1;
  if (Math.abs(dx) < T_EPS) {
    if (ax < r.x0 || ax > r.x1) return null;
  } else {
    let ta = (r.x0 - ax) / dx;
    let tb = (r.x1 - ax) / dx;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  if (Math.abs(dz) < T_EPS) {
    if (az < r.z0 || az > r.z1) return null;
  } else {
    let ta = (r.z0 - az) / dz;
    let tb = (r.z1 - az) / dz;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return [t0, t1];
}

/** True when the x/z segment a->b passes through the interior of r. */
function crosses(r, ax, az, bx, bz) {
  const c = clipT(ax, az, bx - ax, bz - az, r);
  if (!c) return false;
  return c[1] - c[0] > SPAN_EPS;
}

/** Horizontal distance from a point to a rectangle (0 when inside). */
function distToRect(r, x, z) {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

/** Nearest blocker (grown box) whose interior the x/z segment a->b crosses. */
function nearestBlocked(rects, ax, az, bx, bz) {
  let best = null;
  let bd = Infinity;
  for (const r of rects) {
    if (!crosses(r, ax, az, bx, bz)) continue;
    const d = distToRect(r, ax, az);
    if (d < bd) { bd = d; best = r; }
  }
  return best;
}

/** The four steering corners of a grown box, padded a little further out. */
function cornersOf(r) {
  const x0 = r.x0 - CORNER_PAD;
  const x1 = r.x1 + CORNER_PAD;
  const z0 = r.z0 - CORNER_PAD;
  const z1 = r.z1 + CORNER_PAD;
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}

/** Neighbouring corner to continue around with, preferring clear sight to target. */
function nextCorner(r, i, tx, tz, cs) {
  const c = cs[i];
  let best = -1;
  let bd = Infinity;
  const order = [(i + 1) % 4, (i + 3) % 4];
  for (const n of order) {
    if (crosses(r, cs[n][0], cs[n][1], tx, tz)) continue;
    const d = hyp(c[0], c[1], cs[n][0], cs[n][1]) + hyp(cs[n][0], cs[n][1], tx, tz);
    if (d < bd) { bd = d; best = n; }
  }
  return best >= 0 ? best : (i + 1) % 4;
}

/** Cost of pos -> corner[i] -> (onward via a neighbour if needed) -> target. */
function cornerCost(r, px, pz, i, tx, tz, cs) {
  const c = cs[i];
  const legC = hyp(c[0], c[1], tx, tz);
  const cost = hyp(px, pz, c[0], c[1]) + legC;
  if (!crosses(r, c[0], c[1], tx, tz)) return cost;
  const n = nextCorner(r, i, tx, tz, cs);
  if (n < 0 || n === i) return cost;
  const detour = hyp(c[0], c[1], cs[n][0], cs[n][1]) + hyp(cs[n][0], cs[n][1], tx, tz);
  return cost + detour - legC;
}

/** Choose the corner index to walk to; relaxes constraints only if all fail. */
function pickCorner(r, px, pz, tx, tz, step) {
  const cs = cornersOf(r);
  const reach = cs.map((c) => hyp(px, pz, c[0], c[1]));
  const valid = cs.map((c) => !crosses(r, px, pz, c[0], c[1]));
  const cost = cs.map((_, i) => cornerCost(r, px, pz, i, tx, tz, cs));
  const passes = [
    (i) => valid[i] && reach[i] > step,
    (i) => valid[i],
    () => true,
  ];
  for (const pass of passes) {
    let best = -1;
    let bc = Infinity;
    for (let i = 0; i < 4; i++) {
      if (!pass(i)) continue;
      if (cost[i] < bc) { bc = cost[i]; best = i; }
    }
    if (best >= 0) return cs[best];
  }
  return cs[0];
}

/** Move at most `step` metres in x/z from (px,pz) toward (hx,hz); y untouched. */
function stepTo(out, px, pz, hx, hz, step) {
  const dx = hx - px;
  const dz = hz - pz;
  const d = Math.hypot(dx, dz);
  if (d < T_EPS) return out;
  const k = Math.min(1, step / d);
  out[0] = px + dx * k;
  out[2] = pz + dz * k;
  return out;
}

/**
 * Floor height under (x, z): the y of the nearest point of the track polyline
 * (projection parameter clamped to 0..1). No points -> 0, one point -> its y.
 */
/** Height of the roof above the track at (x, z), or null where there is none (town, open ground). layout.ceiling = metres above the floor. */
export function ceilingAt(layout, x, z) {
  if (!layout || !(layout.ceiling > 0)) return null;
  return floorAt(layout, x, z) + layout.ceiling;
}

export function floorAt(layout, x, z) {
  const floor = floorOf(layout);
  if (floor.length === 0) return 0;
  if (floor.length === 1) return floor[0][1];
  let best = Infinity;
  let y = 0;
  for (let i = 0; i + 1 < floor.length; i++) {
    const a = floor[i];
    const b = floor[i + 1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const dd = dx * dx + dz * dz;
    let t = 0;
    if (dd > T_EPS) t = clamp01(((x - a[0]) * dx + (z - a[2]) * dz) / dd);
    const ex = x - (a[0] + dx * t);
    const ez = z - (a[2] + dz * t);
    const d2 = ex * ex + ez * ez;
    if (d2 < best) {
      best = d2;
      y = a[1] + (b[1] - a[1]) * t;
    }
  }
  return y;
}

/** Pull (x, z) sideways to within `max` metres of the track polyline (a lurker on the roof must stay under the arch, not in the rock). */
export function pullToTrack(layout, x, z, max) {
  const floor = floorOf(layout);
  let best = Infinity, bx = x, bz = z;
  for (let i = 0; i + 1 < floor.length; i++) {
    const a = floor[i], b = floor[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], dd = dx * dx + dz * dz;
    const t = dd > T_EPS ? clamp01(((x - a[0]) * dx + (z - a[2]) * dz) / dd) : 0;
    const px = a[0] + dx * t, pz = a[2] + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  if (best <= max || best === Infinity) return [x, z];
  const k = max / best;
  return [bx + (x - bx) * k, bz + (z - bz) * k];
}

/** Ground-plane distance from (x, z) to the track polyline. */
function trackDist(layout, x, z) {
  const floor = floorOf(layout);
  let best = Infinity;
  for (let i = 0; i + 1 < floor.length; i++) {
    const a = floor[i];
    const b = floor[i + 1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const dd = dx * dx + dz * dz;
    const t = dd > T_EPS ? clamp01(((x - a[0]) * dx + (z - a[2]) * dz) / dd) : 0;
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t));
  }
  return best;
}

/** True when the 3D segment a->b leaves the corridor or passes under the top of any blocker. */
export function segmentBlocked(layout, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  if (layout && layout.halfWidth) { // tunnel walls / house fronts: sample every half metre
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) * 2));
    for (let i = 0; i <= n; i++) {
      if (trackDist(layout, a[0] + (dx * i) / n, a[2] + (dz * i) / n) > layout.halfWidth) return true;
    }
  }
  for (const bl of blockersOf(layout)) {
    const r = bounds(bl);
    const c = clipT(a[0], a[2], dx, dz, r);
    if (!c) continue;
    const y0 = a[1] + dy * c[0];
    const y1 = a[1] + dy * c[1];
    if (Math.min(y0, y1) < r.h) return true;
  }
  return false;
}

/** True when (x, z) is clear of every blocker grown by r (height ignored). */
export function isFree(layout, x, z, r = 0.4) {
  if (layout && layout.halfWidth && trackDist(layout, x, z) > layout.halfWidth - r) return false;
  for (const bl of blockersOf(layout)) {
    const q = bounds(bl);
    if (x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r) return false;
  }
  return true;
}

/** Candidate spot test; returns a new [x,y,z] or null. */
function spotOk(layout, frame, eye, x, z, h) {
  if (!isFree(layout, x, z)) return null;
  const dx = x - frame.origin[0];
  const dz = z - frame.origin[2];
  const d = Math.hypot(dx, dz);
  if (d < MIN_FROM_ORIGIN) return null;
  if (angleBetween([frame.ahead[0], 0, frame.ahead[2]], [dx, 0, dz]) > CONE) return null;
  const y = floorAt(layout, x, z) + h;
  if (segmentBlocked(layout, eye, [x, y + HEAD_Y, z])) return null;
  return [x, y, z];
}

/**
 * A spawn near pos that is free, far enough from the origin, inside the view
 * cone and visible from the eye, keeping pos' height above the floor.
 */
export function fixSpawn(layout, frame, pos) {
  const h = pos[1] - floorAt(layout, pos[0], pos[2]);
  const eye = [frame.origin[0], frame.origin[1] + EYE_Y, frame.origin[2]];

  const at = spotOk(layout, frame, eye, pos[0], pos[2], h);
  if (at) return [pos[0], pos[1], pos[2]];

  for (let i = RING_FIRST; i <= RING_LAST; i++) {
    const r = i * 0.5;
    for (let k = 0; k < RING_ANGLES; k++) {
      const a = (k * 2 * Math.PI) / RING_ANGLES;
      const p = spotOk(layout, frame, eye, pos[0] + r * Math.cos(a), pos[2] + r * Math.sin(a), h);
      if (p) return p;
    }
  }

  const ax = frame.ahead[0];
  const az = frame.ahead[2];
  const rx = frame.right[0];
  const rz = frame.right[2];
  for (let d = AHEAD_NEAR; d <= AHEAD_FAR; d += 1) {
    for (const off of LATERALS) {
      const p = spotOk(
        layout,
        frame,
        eye,
        frame.origin[0] + ax * d + rx * off,
        frame.origin[2] + az * d + rz * off,
        h,
      );
      if (p) return p;
    }
  }

  return [pos[0], pos[1], pos[2]];
}

/**
 * One stateless movement step of speed*dt metres in x/z toward target,
 * routed around solid blockers (grown by MARGIN). y is unchanged.
 */
export function steer(layout, pos, target, speed, dt) {
  const out = [pos[0], pos[1], pos[2]];
  const step = speed * dt;
  if (!(step > 0)) return out;

  const px = pos[0];
  const pz = pos[2];
  const tx = target[0];
  const tz = target[2];
  const rects = blockersOf(layout).map((b) => grown(b, MARGIN));

  for (const r of rects) {
    if (px > r.x0 && px < r.x1 && pz > r.z0 && pz < r.z1) {
      const edges = [
        { d: px - r.x0, x: r.x0 - px, z: 0 },
        { d: r.x1 - px, x: r.x1 - px, z: 0 },
        { d: pz - r.z0, x: 0, z: r.z0 - pz },
        { d: r.z1 - pz, x: 0, z: r.z1 - pz },
      ].sort((a, b) => a.d - b.d);
      const e = edges[0];
      const l = Math.hypot(e.x, e.z);
      if (l < T_EPS) return out;
      return stepTo(out, px, pz, px + e.x / l, pz + e.z / l, step);
    }
  }

  let hx = tx;
  let hz = tz;
  const bl = nearestBlocked(rects, px, pz, tx, tz);
  if (bl) {
    const c = pickCorner(bl, px, pz, tx, tz, step);
    hx = c[0];
    hz = c[1];
  }
  return stepTo(out, px, pz, hx, hz, step);
}
