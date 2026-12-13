// FILE: src/core/levelgen.js
// Chapter compiler: turns the compact, author-friendly chapter definition into
// the flat level object that src/core/game.js consumes:
//   { id, name, outdoor, speed, points:[[x,y,z]...],
//     stops:[{ u, lookAt, clock, spawns:[{type,pos,path?,delay,count?,stagger?,spread?}],
//               braziers?:[{id,center,radius}] }] }
//
// Pure logic: no three.js, no DOM, no Math.random. Vectors are plain [x,y,z].
//
// Conventions (spec: "Levels" / local frame):
//   * The track starts at [0,0,0] heading -z. Heading angle 0 == [0,0,-1];
//     a POSITIVE `turn` (degrees) rotates toward -x, i.e. left.
//   * Local frame at a stop:
//       origin = the emitted track point at the end of that segment (y included)
//       ahead  = horizontal rail direction of the segment ENDING at that point
//                (unit, y = 0)
//       right  = ahead x up, up = [0,1,0]  (right-handed: ahead=[0,0,-1] -> right=[1,0,0])
//       up     = [0,1,0]
//     world = origin + right*r + up*u + ahead*a   for a local point [r,u,a].
//     `spread` uses the same basis but WITHOUT the origin (it is an offset).
//   * Stop u is the polyline approximation of arc length:
//       u = (cumulative chord distance to the stop point) / (total chord length).

import { add, dist, len, norm, scale, sub } from './vec.js';
import { makeRail } from './rail.js';

const DEG = Math.PI / 180;
const EPS = 1e-9;
const STEP_M = 4;        // metres per emitted track point (spec: ceil(len / 4))
const U_NUDGE = 1e-4;    // keeps stop u strictly ascending when two stops coincide
const START_HEADING = 0; // radians; 0 == direction [0,0,-1]
const UP = [0, 1, 0];

function num(v, dflt = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

function v3(p) {
  return [num(p && p[0]), num(p && p[1]), num(p && p[2])];
}

/** Local cross product (vec.js does not export one; only used for the frame basis). */
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/**
 * frameAt(points, index) → { origin, ahead, right }
 * `ahead` comes from the track segment ENDING at `index` (points[index] - points[index-1]),
 * flattened to the horizontal plane and normalised. If that segment has no horizontal
 * extent we walk backwards to the nearest segment that does; failing that we fall back
 * to the default heading [0,0,-1] (never NaN).
 */
export function frameAt(points, index) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('frameAt: points must be an array of at least 2 [x,y,z]');
  }
  const i = Math.trunc(num(index, -1));
  if (i < 1 || i >= points.length) {
    throw new Error(`frameAt: index ${index} out of range (1..${points.length - 1})`);
  }

  let ahead = null;
  for (let k = i; k >= 1 && !ahead; k--) {
    const d = sub(points[k], points[k - 1]);
    const h = [d[0], 0, d[2]];
    if (len(h) > EPS) ahead = norm(h);
  }
  if (!ahead) ahead = [0, 0, -1];

  const right = norm(cross(ahead, UP));
  return { origin: v3(points[i]), ahead, right: len(right) > EPS ? right : [1, 0, 0] };
}

/**
 * localToWorld(origin, ahead, p) → [x,y,z]
 * p = [right, up, ahead] in local metres. Pass origin [0,0,0] to convert an
 * offset (e.g. a `spread`) instead of a position.
 */
export function localToWorld(origin, ahead, p) {
  const o = v3(origin);
  const a = norm(v3(ahead));
  const dir = len(a) > EPS ? a : [0, 0, -1];
  const r = norm(cross(dir, UP));
  const right = len(r) > EPS ? r : [1, 0, 0];
  const [pr, pu, pa] = v3(p);
  return add(o, add(add(scale(right, pr), scale(UP, pu)), scale(dir, pa)));
}

/**
 * buildTrack(track) → { points, stopPoints:[{ index, def }] }
 * Walks the track: start [0,0,0], heading 0 (-z). Each segment is split into
 * ceil(len/4) steps; per step we rotate the heading by turn/steps, advance
 * len/steps horizontally and climb/steps vertically, then emit a point.
 * Assumption (per spec wording "rotate ... advance ..."): the rotation of a step
 * is applied BEFORE that step's advance, so the last step of a turning segment
 * already carries the full remaining turn.
 */
function buildTrack(track) {
  if (!Array.isArray(track) || track.length === 0) {
    throw new Error('compileChapter: def.track must be a non-empty array');
  }

  const points = [[0, 0, 0]];
  const stopPoints = [];
  let pos = [0, 0, 0];
  let heading = START_HEADING;

  for (const seg of track) {
    const segLen = num(seg && seg.len);
    const turn = num(seg && seg.turn) * DEG;
    const climb = num(seg && seg.climb);
    const steps = Math.max(1, Math.ceil(Math.abs(segLen) / STEP_M));
    const dHeading = turn / steps;
    const stepLen = segLen / steps;
    const stepClimb = climb / steps;

    for (let i = 0; i < steps; i++) {
      heading += dHeading;
      const dir = [-Math.sin(heading), 0, -Math.cos(heading)];
      pos = add(pos, scale(dir, stepLen));
      pos = [pos[0], pos[1] + stepClimb, pos[2]];
      points.push([pos[0], pos[1], pos[2]]);
    }

    if (seg && seg.stop) {
      stopPoints.push({ index: points.length - 1, def: seg.stop });
    }
  }

  return { points, stopPoints };
}

/** Cumulative chord distance at every point index. */
function cumulative(points) {
  const cum = new Array(points.length);
  cum[0] = 0;
  for (let i = 1; i < points.length; i++) {
    cum[i] = cum[i - 1] + dist(points[i - 1], points[i]);
  }
  return cum;
}

function compileSpawns(spawns, origin, ahead) {
  if (!Array.isArray(spawns)) return [];
  return spawns.map((s) => {
    const out = {
      type: s && s.type,
      pos: localToWorld(origin, ahead, (s && s.at) || [0, 0, 0]),
      groundY: origin[1], // claude: lets enemies settle onto the floor
      delay: num(s && s.delay),
    };
    if (Array.isArray(s.path)) {
      out.path = s.path.map((p) => localToWorld(origin, ahead, p));
    }
    if (s && s.count !== undefined && s.count !== null) out.count = num(s.count, 1);
    if (s && s.stagger !== undefined && s.stagger !== null) out.stagger = num(s.stagger);
    if (s && s.spread) {
      // Same basis, no origin: `spread` is an offset, not a position.
      out.spread = localToWorld([0, 0, 0], ahead, s.spread);
    }
    return out;
  });
}

function compileBraziers(braziers, origin, ahead) {
  if (!Array.isArray(braziers)) return null;
  const out = braziers.map((b) => ({
    id: b && b.id,
    center: localToWorld(origin, ahead, (b && b.at) || [0, 0, 0]),
    radius: num(b && b.radius),
  }));
  return out.length > 0 ? out : null;
}

/**
 * compileChapter(def) → level (see the header for the level shape).
 * `def.set` is an authoring hint only and is NOT part of the level contract, so it
 * is dropped here. Stops come out in track order with strictly ascending u.
 */
export function compileChapter(def) {
  if (!def || typeof def !== 'object') {
    throw new Error('compileChapter: def must be an object');
  }
  const { points, stopPoints } = buildTrack(def.track);

  // Built per spec so the geometry is validated (makeRail throws on < 2 points)
  // and its arc length is available as a degenerate fallback.
  const rail = makeRail(points, [], num(def.speed));

  const cum = cumulative(points);
  const total = cum[cum.length - 1] > EPS ? cum[cum.length - 1] : rail.length;

  const stops = [];
  let lastU = -1;
  for (const sp of stopPoints) {
    const frame = frameAt(points, sp.index);
    const sdef = sp.def || {};

    let u = total > EPS ? cum[sp.index] / total : 0;
    if (u <= lastU) u = lastU + U_NUDGE; // keep u strictly ascending
    u = Math.min(1, Math.max(0, u));
    lastU = u;

    const look = Array.isArray(sdef.look) ? sdef.look : [0, 1.5, 12]; // spec default
    const stop = {
      u,
      lookAt: localToWorld(frame.origin, frame.ahead, look),
      clock: num(sdef.clock), // Assumption: a missing clock means 0 (no time pressure)
      spawns: compileSpawns(sdef.spawns, frame.origin, frame.ahead),
    };
    const braziers = compileBraziers(sdef.braziers, frame.origin, frame.ahead);
    if (braziers) stop.braziers = braziers;
    if (sdef.boss) stop.boss = { pos: localToWorld(frame.origin, frame.ahead, sdef.boss.at || [0, 0, 14]) };
    stops.push(stop);
  }

  return {
    id: def.id,
    name: def.name,
    outdoor: Boolean(def.outdoor),
    speed: num(def.speed),
    points,
    stops,
  };
}

/**
 * chapterStats(def) → { stops, spawns, length }
 * `spawns` counts every spawn including its `count` (a spawn without a count is 1).
 * `length` is the sum of the segment `len` values in metres.
 */
export function chapterStats(def) {
  const track = def && Array.isArray(def.track) ? def.track : [];
  let stops = 0;
  let spawns = 0;
  let length = 0;

  for (const seg of track) {
    if (!seg) continue;
    length += num(seg.len);
    if (!seg.stop) continue;
    stops++;
    const list = Array.isArray(seg.stop.spawns) ? seg.stop.spawns : [];
    for (const s of list) {
      spawns += s && s.count !== undefined && s.count !== null ? num(s.count, 1) : 1;
    }
  }

  return { stops, spawns, length };
}
