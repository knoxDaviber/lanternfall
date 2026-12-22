import { PASS, LOOK_MIN_PITCH, EYE } from './goals.js';
// FILE: src/core/rail.js
// Rail geometry + tram rider state machine.
// Centripetal Catmull-Rom (alpha = 0.5) through every point, with end tangents
// produced by mirroring the first/last segment (phantom points 2*P0-P1 and
// 2*Pn-Pn-1). An arc-length lookup table is built once in makeRail so that
// sampleRail(u) maps u in [0,1] to distance u*length uniformly.
// Pure logic: no three.js, no DOM. Core vectors are plain [x,y,z] arrays.

import { add, dist, len, lerp, norm, scale, sub } from './vec.js';

const ALPHA = 0.5;      // centripetal parameterisation
const PER_SEG = 200;    // arc-length table samples per segment
const EPS = 1e-9;
const LOOK_RANGE = 3;   // metres over which the look target blends onto a stop
const AHEAD = 10;       // metres in front of the camera when not near a stop
const TANGENT_EPS = 1e-3; // finite-difference step, in u units

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function clamp01(v) {
  return clamp(v, 0, 1);
}
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
function v3(p) {
  return [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0];
}
function mirror(end, prev) {
  return [2 * end[0] - prev[0], 2 * end[1] - prev[1], 2 * end[2] - prev[2]];
}
// Guarded division: duplicated control points give a zero knot span, which would
// otherwise produce NaN. Assumption: degenerate spans collapse to weight 0.
function frac(num, den) {
  return Math.abs(den) < EPS ? 0 : num / den;
}

/** Non-uniform knot: t + |b-a|^ALPHA. */
function knot(t, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return t + Math.pow(Math.sqrt(dx * dx + dy * dy + dz * dz), ALPHA);
}

/** Barry-Goldman evaluation of one centripetal Catmull-Rom segment, t in [0,1]. */
function catmullRom(p0, p1, p2, p3, t) {
  const t0 = 0;
  const t1 = knot(t0, p0, p1);
  const t2 = knot(t1, p1, p2);
  const t3 = knot(t2, p2, p3);
  const tt = t1 + (t2 - t1) * clamp01(t);

  const a1 = lerp(p0, p1, frac(tt - t0, t1 - t0));
  const a2 = lerp(p1, p2, frac(tt - t1, t2 - t1));
  const a3 = lerp(p2, p3, frac(tt - t2, t3 - t2));
  const b1 = lerp(a1, a2, frac(tt - t0, t2 - t0));
  const b2 = lerp(a2, a3, frac(tt - t1, t3 - t1));
  return lerp(b1, b2, frac(tt - t1, t2 - t1));
}

/**
 * makeRail(points, stops, speed)
 *  points : >= 2 world-space [x,y,z] control points
 *  stops  : [{ u, lookAt:[x,y,z] }] with u in [0,1] ascending (order preserved)
 *  speed  : tram speed in m/s
 * → { points, stops, speed, length, samples, cum, perSeg, segments }
 */
export function makeRail(points, stops, speed, tail = 0) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('makeRail: points must be an array of at least 2 [x,y,z]');
  }
  const pts = points.map(v3);
  const n = pts.length;

  // Phantom control points mirror the first/last segment.
  const ctrl = [mirror(pts[0], pts[1]), ...pts, mirror(pts[n - 1], pts[n - 2])];

  const segs = n - 1;
  const samples = [];
  for (let i = 0; i < segs; i++) {
    const last = i === segs - 1;
    const steps = last ? PER_SEG : PER_SEG - 1; // skip duplicated joint samples
    for (let j = 0; j <= steps; j++) {
      samples.push(catmullRom(ctrl[i], ctrl[i + 1], ctrl[i + 2], ctrl[i + 3], j / PER_SEG));
    }
  }

  const cum = new Array(samples.length);
  cum[0] = 0;
  for (let i = 1; i < samples.length; i++) {
    cum[i] = cum[i - 1] + dist(samples[i - 1], samples[i]);
  }

  const stopList = Array.isArray(stops)
    ? stops.map((s) => ({
        pass: !!s.pass,
        u: clamp01(Number(s.u) || 0),
        lookAt: s && s.lookAt ? v3(s.lookAt) : [0, 0, 0],
        ...(s && s.fov ? { fov: s.fov } : {}),
      }))
    : [];

  return {
    points: pts,
    stops: stopList,
    speed: Number(speed) || 0,
    length: cum[cum.length - 1],
    tail: Number(tail) || 0,
    samples,
    cum,
    perSeg: PER_SEG,
    segments: segs,
  };
}

/** Binary search: last table index whose cumulative length is <= target. */
function indexFor(rail, target) {
  const cum = rail.cum;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Position at u in [0,1], uniform in arc length. */
function posAt(rail, u) {
  const { samples, cum } = rail;
  if (samples.length === 0) return [0, 0, 0];
  if (samples.length === 1 || rail.length <= 0) return [samples[0][0], samples[0][1], samples[0][2]];
  const target = clamp01(u) * rail.length;
  const i = indexFor(rail, target);
  const j = Math.min(i + 1, samples.length - 1);
  const span = cum[j] - cum[i];
  const t = span > EPS ? (target - cum[i]) / span : 0;
  return lerp(samples[i], samples[j], t);
}

/** Unit tangent at u by central finite difference (clamped at the ends). */
function tangentAt(rail, u) {
  let a = u - TANGENT_EPS;
  let b = u + TANGENT_EPS;
  if (a < 0) { a = 0; b = Math.min(1, TANGENT_EPS * 2); }
  if (b > 1) { b = 1; a = Math.max(0, 1 - TANGENT_EPS * 2); }
  const d = sub(posAt(rail, b), posAt(rail, a));
  if (len(d) > EPS) return norm(d);
  // Degenerate fallback: bracketing table segment, then a fixed axis (never NaN).
  const i = indexFor(rail, clamp01(u) * rail.length);
  const j = Math.min(i + 1, rail.samples.length - 1);
  const dd = sub(rail.samples[j], rail.samples[i]);
  if (len(dd) > EPS) return norm(dd);
  return [0, 0, 1];
}

/** sampleRail(rail, u) → { pos:[x,y,z], tangent:[x,y,z] (unit) } */
export function sampleRail(rail, u) {
  const uu = clamp01(Number(u) || 0);
  return { pos: posAt(rail, uu), tangent: tangentAt(rail, uu) };
}

/** makeRider(rail) → { u:0, stopIndex:0, state:'moving' } */
export function makeRider(rail) {
  return { u: 0, stopIndex: 0, state: 'moving' };
}

/**
 * updateRider(rail, rider, dt) → NEW rider.
 * While 'moving', u advances by speed*dt/length; if that overshoots the next
 * stop's u the rider is clamped exactly onto it and becomes 'stopped'.
 * At u >= 1 with no stops left the rider becomes 'done'.
 */
export function updateRider(rider, rail, dt) {
  if (rider.state === 'stopped' || rider.state === 'done') return { ...rider };
  if (!(dt > 0)) return { ...rider };

  const stops = rail.stops || [];
  const length = rail.length > 0 ? rail.length : 1;

  // Skip any stops already behind us (defensive; input is expected ascending).
  let stopIndex = rider.stopIndex;
  // B7: a pass stays the current stop until the cart is well past it
  while (stopIndex < stops.length && stops[stopIndex].u + (stops[stopIndex].pass ? PASS.after / length : 0) < rider.u - EPS) stopIndex++;
  const stop = stopIndex < stops.length ? stops[stopIndex] : null;

  const u = rider.u + (rail.speed * dt) / length;

  if (stop && !stop.pass) {
    if (u >= stop.u) return { u: stop.u, stopIndex, state: 'stopped' };
    return { u, stopIndex, state: 'moving' };
  }
  const end = 1 - (rail.tail || 0) / length; // B8: done with ground still ahead
  if (u >= end) return { u: end, stopIndex, state: 'done' };
  return { u, stopIndex, state: 'moving' };
}

/** releaseRider(rider) → NEW rider: 'stopped' → 'moving' with stopIndex+1. */
export function releaseRider(rider) {
  if (rider.state === 'stopped') {
    return { u: rider.u, stopIndex: rider.stopIndex + 1, state: 'moving' };
  }
  return { ...rider };
}

/** B7: rolling through, the view turns at most 35 degrees toward the sight and comes back. */
function passLook(rider, rail, stop, pos, tangent, ahead) {
  if (!stop.lookAt) return ahead;
  const m = (rider.u - stop.u) * rail.length;
  const w = smoothstep(clamp(Math.min((m + PASS.before) / 4, (PASS.after - m) / 3), 0, 1));
  const rest = sampleRail(rail, stop.u).pos; // aimed from the stop's point: passing the sight must not swing the view round
  const to = Math.atan2(stop.lookAt[0] - rest[0], stop.lookAt[2] - rest[2]), along = Math.atan2(tangent[0], tangent[2]);
  const off = Math.atan2(Math.sin(to - along), Math.cos(to - along));
  const a = along + w * clamp(off, -PASS.turn, PASS.turn);
  const flat = Math.hypot(stop.lookAt[0] - rest[0], stop.lookAt[2] - rest[2]);
  const rise = Math.max(Math.tan(LOOK_MIN_PITCH), (stop.lookAt[1] - rest[1] - EYE) / (flat || 1));
  const dy = w * rise * AHEAD + (1 - w) * (ahead[1] - pos[1] - EYE);
  return [pos[0] + Math.sin(a) * AHEAD, pos[1] + EYE + dy, pos[2] + Math.cos(a) * AHEAD];
}

/**
 * cameraLook(rider, rail) → [x,y,z]
 * d = metres along the rail to the nearest stop (current if stopped, next if
 * moving); w = smoothstep(clamp(1 - d/3, 0, 1)); result = lerp(pos + tangent*10, stop.lookAt, w).
 * With no stops left (or state 'done') it returns pos + tangent*10.
 */
export function cameraLook(rider, rail, back = false) {
  const { pos, tangent } = sampleRail(rail, rider.u);
  if (back) { // the Pursuer: look at the track 10 m behind, 1.2 m up
    const b = sampleRail(rail, Math.max(0, rider.u - 10 / rail.length)).pos;
    return [b[0], b[1] + 1.2, b[2]];
  }
  const ahead = add(pos, scale(tangent, AHEAD));

  const stops = rail.stops || [];
  if (rider.state === 'done') return ahead;

  const stop = stops[rider.stopIndex];
  if (!stop) return ahead;

  const d = Math.abs(rider.u - stop.u) * rail.length;
  if (stop.pass) return passLook(rider, rail, stop, pos, tangent, ahead);
  const w = smoothstep(clamp(1 - d / LOOK_RANGE, 0, 1));
  return lerp(ahead, stop.lookAt || pos, w);
}
