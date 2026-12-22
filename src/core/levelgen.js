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

import { add, dist, dot, len, norm, scale, sub } from './vec.js';
import { makeRail } from './rail.js';
import { isPass, aimLook, levelLook, aimed } from './goals.js';
import { placeSecret, windowMetres } from './secrets.js';
import { NAVE } from './nave.js';
import { gunLook } from './gunclear.js';
import { placeBoard, placeLitter } from './boards.js';
import { ENEMY_TYPES, HOLLOW_RUN } from './enemies.js';
import { floorAt, fixSpawn, isFree, segmentBlocked, pullToTrack } from './layout.js';
import { planEntry } from './entry.js';
import { framing } from './framing.js';

const DEG = Math.PI / 180;
const EPS = 1e-9;
const STEP_M = 4;        // metres per emitted track point (spec: ceil(len / 4))
const U_NUDGE = 1e-4;    // keeps stop u strictly ascending when two stops coincide
const START_HEADING = 0; // radians; 0 == direction [0,0,-1]
const UP = [0, 1, 0];
// metres of open ground either side of the rail: tunnel wall (mine), house fronts (town)
export const HALF_WIDTH = { mine: 2.9, town: 4.4 };
// metres from the rail to the roof: the tunnel ring in gfx/world.js (centre 2.0, half height 2.5)
export const CEILING = { mine: 4.5, chapel: 7 }; // chapel: the capitals of the pillars and the ribs (gfx/world.js)
const BLOCKER_HALF = 0.6; // a crate stack 1.2 m square
const BLOCKER_H = 1.1;    // low enough to see a head over it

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

/** B8: ground, houses and rail that run on past the point where the chapter is complete. */
const RUNOFF = 55;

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
  const passages = []; // A3: [first point, last point] of each covered passage, in order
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

    if (seg && seg.passage) passages[seg.passage - 1] = [points.length - 1 - steps, points.length - 1];

    if (seg && seg.stop) {
      stopPoints.push({ index: points.length - 1, def: seg.stop });
    }
  }

  return { points, stopPoints, passages };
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

/** Squeeze a local point's sideways offset into the corridor, keeping left/right order.
 *  Applies to every mine/town spawn, path and brazier, not only hidden ones. */
function squeeze(p, half) {
  const [r, u, a] = v3(p);
  if (!half || Math.abs(r) <= 1.5) return [r, u, a];
  const k = (half - 0.4 - 1.5) / 10.5; // 12 m out lands on the corridor edge
  return [Math.sign(r) * (1.5 + (Math.min(Math.abs(r), 12) - 1.5) * k), u, a];
}

/** A hidden spot (outside the lane) is moved to one the player can see from the stop. */
function place(layout, view, p) {
  const eye = [view.origin[0], view.origin[1] + 1.6, view.origin[2]];
  // only move hidden spawns: flankers and rear spawns in the open stay where they were authored
  if (isFree(layout, p[0], p[2]) && !segmentBlocked(layout, eye, [p[0], p[1] + 1.4, p[2]])) return p;
  return fixSpawn(layout, view, p);
}

/** Seconds of walking a spawn lost by being pulled in from `from` to `to` (keeps arrival timing). */
function lostTime(type, origin, from, to) {
  const speed = ENEMY_TYPES[type] && ENEMY_TYPES[type].speed;
  return speed ? Math.max(0, dist(origin, from) - dist(origin, to)) / speed : 0;
}

/** Point and heading `a` metres along the track past point `index` (the last heading carries on). */
function alongTrack(points, index, a) {
  let left = a;
  let i = index;
  for (; i + 2 < points.length && dist(points[i], points[i + 1]) < left; i++) left -= dist(points[i], points[i + 1]);
  const next = points[i + 1] || add(points[i], frameAt(points, i).ahead);
  const dir = norm(sub(next, points[i]));
  return { pos: add(points[i], scale(dir, left)), dir };
}

/** The point `back` metres before track point `index`, and the rail direction there (for the walk's lamp posts). */
function behindTrack(points, index, back) {
  let i = index, left = back;
  while (i > 1 && dist(points[i - 1], points[i]) < left) { left -= dist(points[i - 1], points[i]); i--; }
  const prev = points[Math.max(0, i - 1)], dir = norm(sub(points[i], prev));
  return { pos: sub(points[i], scale(dir, left)), dir };
}

/** A spawn `door: -1|1` steps out of a side doorway or tunnel mouth, `at[2]` metres up the track. */
function doorSpawn(s, track, layout) {
  const { pos, dir } = alongTrack(track.points, track.index, num(s.at && s.at[2]));
  const right = norm(cross(dir, UP));
  const side = Math.sign(s.door);
  const at = (off) => add(pos, scale(right, side * off));
  const door = { pos: at(layout.halfWidth - 0.15), face: [-side * right[0], -side * right[2]], side };
  if (!layout.doors.some((d) => dist(d.pos, door.pos) < 1)) layout.doors.push(door);
  return at(layout.halfWidth - 0.6);
}

const OPEN_ENTRY = 16; // metres of dark walked before an open-set Hollow reaches its spot

/** A walking Hollow in a corridor comes out of a side doorway instead of appearing where it fights from. */
function addEntry(out, s, j, origin, ahead, layout, track, doors) {
  if (!layout.halfWidth && ['hollow', 'shade', 'foreman'].includes(out.type) && !(out.path || s.prey || s.escort || s.safe || num(s.at && s.at[1]))) {
    // open set (chapel, cavern): no walls, so it walks in out of the dark beyond its spot
    const d = norm([out.pos[0] - origin[0], 0, out.pos[2] - origin[2]]);
    let from = add(out.pos, scale(d, OPEN_ENTRY)), mouth = add(out.pos, scale(d, 0.5));
    if (layout.nave) { // C2: the chapel has walls, so it comes down the nave, not out of the side
      const here = alongTrack(track.points, track.index, 0), off = sub(out.pos, origin);
      const right = norm(cross(here.dir, UP)), lat = Math.max(-9, Math.min(9, dot(off, right)));
      const far = alongTrack(track.points, track.index, Math.max(0, dot(off, here.dir)) + OPEN_ENTRY);
      const q = add(far.pos, scale(norm(cross(far.dir, UP)), lat));
      from = [q[0], out.pos[1], q[2]];
      mouth = add(out.pos, scale(norm(sub(from, out.pos)), 0.5));
    }
    out.entry = [from, mouth];
    const walk = out.type === 'hollow' ? HOLLOW_RUN.mid : (ENEMY_TYPES[out.type].speed || 1) * 0.55;
    out.delay = Math.max(0, out.delay - (OPEN_ENTRY + 0.5) / walk);
    return;
  }
  if (!layout.halfWidth || out.type !== 'hollow' || out.path || s.prey || s.escort || s.safe || num(s.at && s.at[1])) return;
  const { from, mouth, door, isNew } = planEntry({
    pos: out.pos, origin, ahead, halfWidth: layout.halfWidth, doors, tie: j % 2 ? 1 : -1,
    along: (a) => alongTrack(track.points, track.index, a),
    ...(s.door ? { side: Math.sign(s.door), doorA: num(s.at && s.at[2]) } : {}),
  });
  if (isNew) doors.push(door); // door.a is measured from this stop, so only this stop may share it
  if (isNew && !layout.doors.some((d) => dist(d.pos, door.pos) < 1)) layout.doors.push(door);
  out.entry = [from, mouth];
  // it sets off early by the length of the way in (walked in lantern light, so slowed), to arrive on the chapter's timing
  out.delay = Math.max(0, out.delay - (dist(from, mouth) + dist(mouth, out.pos)) / 4); // about its pace on the way in (B6)
}

function compileSpawns(spawns, origin, ahead, layout, view, track) {
  if (!Array.isArray(spawns)) return [];
  const doors = [];
  return spawns.map((s, j) => {
    const out = {
      type: s && s.type,
      pos: s && s.door && layout.halfWidth ? doorSpawn(s, track, layout)
        : place(layout, view, localToWorld(origin, ahead, squeeze((s && s.at) || [0, 0, 0], layout.halfWidth))),
      groundY: origin[1], // claude: lets enemies settle onto the floor
      delay: num(s && s.delay),
    };
    for (const k of ['safe', 'tell', 'escort', 'prey', 'crawl', 'crate']) if (s?.[k] !== undefined) out[k] = s[k];
    const lost = s && (s.path || s.door) ? 0 : lostTime(out.type, origin, localToWorld(origin, ahead, (s && s.at) || [0, 0, 0]), out.pos);
    if (Array.isArray(s.path)) {
      out.path = s.path.map((p) => localToWorld(origin, ahead, squeeze(p, layout.halfWidth))); // cross inside the lane
    }
    if (s && s.count !== undefined && s.count !== null) out.count = num(s.count, 1);
    // Chapter delays were tuned while an enemy also stood on stage for its delay a second time; doubling keeps
    // that timing now that it appears only when it acts.
    out.delay = 2 * (out.delay + lost);
    if (s && s.stagger !== undefined && s.stagger !== null) out.stagger = num(s.stagger);
    if (s && s.door && layout.halfWidth) {
      out.spread = [0, 0, 0]; // one after another through the same door
    } else if (layout.halfWidth && out.count > 1) {
      // fit the whole line inside the corridor: place its far end too, then divide the gap evenly
      const at = v3((s.at) || [0, 0, 0]);
      const end = add(at, scale(v3(s.spread || [0.8, 0, 0]), out.count - 1));
      const far = place(layout, view, localToWorld(origin, ahead, squeeze(end, layout.halfWidth)));
      out.spread = scale(sub(far, out.pos), 1 / (out.count - 1));
      const farLost = lostTime(out.type, origin, localToWorld(origin, ahead, end), far);
      out.stagger = Math.max(0, num(s.stagger ?? 0.4) + (farLost - lost) / (out.count - 1));
    } else if (s && s.spread) {
      // Same basis, no origin: `spread` is an offset, not a position.
      out.spread = localToWorld([0, 0, 0], ahead, s.spread);
    }
    if (out.count > 1) out.stagger = 2 * (out.stagger ?? 0.4); // as the delay above
    if (s?.lead) { // B6: the first one is there already, running; moved only along the rail, never off to a side
      out.delay = 2 * (s.delay || 0);
      const want = localToWorld(origin, ahead, squeeze(s.at, layout.halfWidth));
      const off = norm([want[0] - origin[0], 0, want[2] - origin[2]]);
      if (dist(out.pos, want) > 0.5 || off[0] * view.ahead[0] + off[2] * view.ahead[2] < Math.cos(0.75)) { // or the stop looks elsewhere
        // in the picture: on the look's own line, else a little to one side of it (a bent street has houses on the line)
        const spots = [14, 12.5, 11, 10, 9, 8].flatMap((d) => [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45, 0.6, -0.6, 0.75, -0.75]
          .map((t) => localToWorld(origin, view.ahead, [Math.sin(t) * d, 0, Math.cos(t) * d])));
        const straight = spots.find((q) => isFree(layout, q[0], q[2]) && !segmentBlocked(layout, [origin[0], origin[1] + 1.6, origin[2]], [q[0], q[1] + 1.4, q[2]]));
        const { pos, dir } = s.at[2] < 0 ? behindTrack(track.points, track.index, -s.at[2]) : alongTrack(track.points, track.index, s.at[2]);
        out.pos = straight || add(pos, scale(norm(cross(dir, UP)), squeeze(s.at, layout.halfWidth)[0]));
      }
    }
    else addEntry(out, s, j, origin, ahead, layout, track, doors);
    return out;
  });
}

function compileBraziers(braziers, origin, ahead, half) {
  if (!Array.isArray(braziers)) return null;
  const out = braziers.map((b) => ({
    id: b && b.id,
    center: localToWorld(origin, ahead, squeeze((b && b.at) || [0, 0, 0], half)),
    radius: num(b && b.radius),
  }));
  return out.length > 0 ? out : null;
}

/** Metres along the rail for low timbers: midway through every long enough ride. */
function beamSpots(stops, total) {
  const marks = [0, ...stops.map((s) => s.u * total), total];
  return marks.slice(1).map((b, i) => [marks[i], b, stops[i]]).filter(([a, b, st]) => b - a > 16 && !st?.posts).map(([a, b]) => (a + b) / 2) // no timber on the walk
    .filter((_, i) => i % 2 === 0); // every other long ride, so it stays a surprise
}

/**
 * compileChapter(def) → level (see the header for the level shape).
 * `def.set` is an authoring hint only and is NOT part of the level contract, so it
 * is read only for the corridor width. Stops come out in track order with strictly ascending u.
 */
/** P4-12: `def.flank = n` adds n Hollows from a side doorway to every later stop that already has Hollows (alternating sides). */
export function withFlank(spawns, n, index, clock) {
  if (!n || index < 2 || !(spawns || []).some((x) => x.type === 'hollow')) return spawns;
  const side = index % 2 ? 1 : -1;
  return [...spawns, { type: 'hollow', door: side, at: [0, 0, 6 + (index % 3) * 2], delay: Math.max(2, (clock || 30) * 0.3), count: n, stagger: 1.4 }];
}

export function compileChapter(def, { variant = 0 } = {}) {
  if (!def || typeof def !== 'object') {
    throw new Error('compileChapter: def must be an object');
  }
  const { points, stopPoints, passages } = buildTrack([...def.track, { len: RUNOFF }]);

  // Built per spec so the geometry is validated (makeRail throws on < 2 points)
  // and its arc length is available as a degenerate fallback.
  const rail = makeRail(points, [], num(def.speed));

  const cum = cumulative(points);
  const total = cum[cum.length - 1] > EPS ? cum[cum.length - 1] : rail.length;

  // the ground carries on past the last rail point, so a stop at the very end still has room ahead
  const tail = points.at(-1);
  const beyond = add(tail, scale(frameAt(points, points.length - 1).ahead, 60));
  const layout = { floor: [...points, beyond], blockers: [], doors: [], halfWidth: HALF_WIDTH[def.set] || 0, ceiling: CEILING[def.set] || 0, ...(def.set === 'chapel' ? { nave: NAVE.inside } : {}) };
  const stops = [];
  let lastU = -1;
  for (const sp of stopPoints) {
    const frame = frameAt(points, sp.index);
    let sdef = sp.def || {};
    if (sdef.alt) {
      const n = stops.length;
      if (sdef.lesson || sdef.scare || sdef.boss || sp === stopPoints[stopPoints.length - 1]) throw new Error(`compileChapter: stop ${n} of ${def.id} may not carry alt (lesson, scare, boss or last stop)`);
      if (n < 32 && ((variant >>> n) & 1)) sdef = { ...sdef, spawns: sdef.alt.spawns };
    }

    let u = total > EPS ? cum[sp.index] / total : 0;
    if (u <= lastU) u = lastU + U_NUDGE; // keep u strictly ascending
    u = Math.min(1, Math.max(0, u));
    lastU = u;

    const { look, fov } = framing(sdef);
    const to = sub(localToWorld(frame.origin, frame.ahead, look), frame.origin);
    const flat = norm([to[0], 0, to[2]]);
    const view = { ...frame, ahead: len(flat) > EPS ? flat : frame.ahead };
    for (const [r, a] of sdef.blockers || []) {
      const { pos, dir } = alongTrack(points, sp.index, a); // r metres off the rail, even round a bend
      const c = add(pos, scale(norm(cross(dir, UP)), r));
      layout.blockers.push({ x0: c[0] - BLOCKER_HALF, x1: c[0] + BLOCKER_HALF, z0: c[2] - BLOCKER_HALF, z1: c[2] + BLOCKER_HALF, y: c[1], h: c[1] + BLOCKER_H });
    }
    const stop = {
      u,
      lookAt: localToWorld(frame.origin, frame.ahead, look),
      fov,
      clock: num(sdef.clock), // Assumption: a missing clock means 0 (no time pressure)
      spawns: compileSpawns(layout.halfWidth ? withFlank(sdef.spawns, def.flank, sdef.flankIndex ?? stops.length, sdef.clock) : sdef.spawns, frame.origin, frame.ahead, layout, view, { points, index: sp.index }),
    };
    if (isPass(sdef)) stop.pass = true; // B7
    stop.lookAt = levelLook(frame.origin, stop.lookAt);
    if (sdef.frame) stop.frame = sdef.frame;
    if (sdef.intent) stop.intent = sdef.intent;
    if (sdef.gate) stop.gate = true; // C5
    if (sdef.hold) stop.hold = true; // P5: spawns keep their authored times
    const braziers = compileBraziers(sdef.braziers, frame.origin, frame.ahead, layout.halfWidth);
    if (braziers) stop.braziers = braziers;
    const finds = [...(def.finds || []), ...(def.pickups || []).map((x) => ({ ...x, pickup: true }))].filter((x) => x.stop === stops.length).map((x) => {
      // ahead of where the stop looks: round the bend with the track, or straight back for a look behind
      let at;
      if (view.ahead[0] * frame.ahead[0] + view.ahead[2] * frame.ahead[2] > 0) {
        const { pos, dir } = alongTrack(points, sp.index, x.pos[2]);
        at = add(pos, scale(norm(cross(dir, UP)), x.pos[0]));
      } else at = localToWorld(frame.origin, view.ahead, [x.pos[0], 0, x.pos[2]]);
      return { id: `${x.pickup ? 'pickup' : 'find'}-${def.id}-${x.stop}`, pos: [at[0], floorAt(layout, at[0], at[2]) + x.pos[1], at[2]], kind: x.kind, text: x.text };
    });
    if (finds.length) stop.finds = finds;
    // set pieces: at = [right of the rail, height off the floor, metres up the track]
    const pieces = (sdef.events || []).map((e, n) => {
      const { pos, dir } = alongTrack(points, sp.index, e.at[2]);
      const c = add(pos, scale(norm(cross(dir, UP)), e.at[0]));
      const floor = floorAt(layout, c[0], c[2]);
      const { at, ...rest } = e;
      return { ...rest, id: `set-${def.id}-${stops.length}-${n}`, floor, pos: [c[0], floor + at[1], c[2]] };
    });
    for (const p of pieces) if (typeof p.fuel === 'number') p.fuel = pieces[p.fuel].id; // a barricade names its barrel by index
    if (pieces.length) stop.events = pieces;
    // dressing (drawn by gfx/props.js): same `at` frame as set pieces; yaw in degrees from the track direction
    const dress = (sdef.dress || []).map((d) => {
      const c = localToWorld(frame.origin, view.ahead, [d.at[0], 0, d.at[2]]); // at = [right, up, ahead] of where the stop looks
      return { model: d.model, pos: [c[0], floorAt(layout, c[0], c[2]) + d.at[1], c[2]], yaw: Math.atan2(-view.ahead[0], -view.ahead[2]) + (d.yaw || 0) * Math.PI / 180, ...(d.onHouse ? { onHouse: true } : {}) };
    });
    if (dress.length) stop.dress = dress;
    if (sdef.waterRise) { // the water climbs over the cart and stops; `face` is where the face lies under the surface (at = [right, ahead])
      const f = sdef.waterRise.face || [1.6, 2.4], c = localToWorld(frame.origin, view.ahead, [f[0], 0, f[1]]);
      stop.waterRise = { ...sdef.waterRise, face: [c[0], c[2]] };
    }
    if (sdef.scare) { // a lit window with a figure that crosses it on the ride in (gfx/props.js); at = [right, up, ahead] of where the stop looks
      const c = localToWorld(frame.origin, view.ahead, [sdef.scare.at[0], 0, sdef.scare.at[2]]);
      stop.scare = { pos: [c[0], floorAt(layout, c[0], c[2]) + sdef.scare.at[1], c[2]], yaw: Math.atan2(-view.ahead[0], -view.ahead[2]) };
    }
    // countdowns (core/countdown.js): same `at` frame as set pieces
    const counts = (sdef.countdowns || []).map((e, n) => {
      const { pos, dir } = alongTrack(points, sp.index, e.at[2]);
      const c = add(pos, scale(norm(cross(dir, UP)), e.at[0]));
      const floor = floorAt(layout, c[0], c[2]);
      const { at, ...rest } = e;
      return { ...rest, id: `count-${def.id}-${stops.length}-${n}`, pos: [c[0], floor + at[1], c[2]] };
    });
    if (counts.length) stop.countdowns = counts;
    if (sdef.keepLamp) stop.keepLamp = sdef.keepLamp; // E4
    if (!sdef.boss && !(sdef.spawns || []).length) stop.calm = sdef.calm ?? Math.min(6, num(sdef.clock, 6)); // an empty stop is a calm one: it holds this long (P7: 6 s at most) instead of clearing at once
    if (sdef.posts) stop.posts = sdef.posts.map((q) => { // the walk: a lamp post 3 m off the rail, `back` metres before the stop
      const { pos, dir } = behindTrack(points, sp.index, q.back), c = add(pos, scale(norm(cross(dir, UP)), 3 * q.side));
      return { chapter: q.chapter, back: q.back, pos: [c[0], floorAt(layout, c[0], c[2]), c[2]], yaw: Math.atan2(-q.side * dir[2], q.side * dir[0]) };
    });
    if (sdef.chase) stop.chase = { ...sdef.chase };
    if (sdef.blackout) stop.blackout = { ...sdef.blackout };
    if (sdef.runaway) stop.runaway = { ...sdef.runaway };
    if (sdef.pursuer) stop.pursuer = { ...sdef.pursuer };
    if (sdef.boss) stop.boss = { pos: localToWorld(frame.origin, frame.ahead, sdef.boss.at || [0, 0, 14]) };
    stop.lookAt = aimLook(frame.origin, stop); // B7: the view only leaves the rail toward something that is there
    if (!stop.pass && !stop.boss && !stop.runaway) stop.lookAt = gunLook(frame.origin, stop, (look) => aimed(frame.origin, stop, look)); // C3
    stops.push(stop);
  }

  // P9: secrets live on the ride that leads to stop `ride`; `at` is 0..1 of that ride, `side` -1 left / 1 right
  const secrets = (def.secrets || []).map((x, n) => {
    const a = x.ride > 0 ? stops[x.ride - 1].u : 0, b = stops[x.ride].u;
    // the secret sits ON the wall (mine: the arch at its widest, town: the house front), so it hangs in a niche, never in the open or inside the rock
    const wall = layout.halfWidth ? (def.set === 'mine' ? 3.45 : layout.halfWidth) : 0;
    const p = placeSecret(rail, { u: a + (b - a) * x.at, side: x.side, secs: x.secs ?? (wall ? (wall * windowMetres(1)) / (rail.speed || 4.5) : undefined), height: x.height ?? (wall ? 1.7 : 0.5) });
    if (wall) { const q = pullToTrack(layout, p.pos[0], p.pos[2], wall - 0.25); p.pos[0] = q[0]; p.pos[2] = q[1]; } // never deeper than the wall face
    return { id: `secret-${def.id}-${n}`, pos: p.pos, u0: p.u0, u1: Math.min(p.u1, b), ride: x.ride, kind: x.kind, text: x.text, hide: x.hide || 'ledge', side: p.side };
  });

  const boards = (def.boards || []).map((x) => placeBoard(rail, layout, stops, x, def.set)); // B10: painted boards on the rides

  // A4: the points lever beside the table: 3.2 m left of the rail, 2.6 m past the stop, its face to the coming cart
  let fork = null;
  if (def.fork) {
    const i = stopPoints[def.fork.at].index, { pos, dir } = alongTrack(points, i, 2.6), c = add(pos, scale(norm(cross(dir, UP)), -3.2));
    const back = sub(behindTrack(points, i, 7).pos, c);
    fork = { ...def.fork, mid: passages.map(([a, b]) => (cum[a] + cum[b]) / 2 / total), lever: { pos: [c[0], floorAt(layout, c[0], c[2]), c[2]], yaw: Math.atan2(back[0], back[2]) } };
  }

  const litter = placeLitter(rail, layout, def.litter || 0, def.set, [...boards, ...secrets, ...(fork ? [fork.lever] : [])], fork ? fork.mid : []);

  return {
    id: def.id,
    name: def.name,
    ...(litter.length ? { litter } : {}),
    ...(boards.length ? { boards } : {}),
    ...(secrets.length ? { secrets } : {}),
    ...(fork ? { fork } : {}),
    outdoor: Boolean(def.outdoor),
    flooded: Boolean(def.flooded), // mine set under black water: no amber lamps, a water plane, mist
    dmgScale: def.dmgScale ?? 1,
    checkpoints: def.checkpoints || [0], // P2: stop indices where a retry wakes
    drops: def.drops ?? [1, 1.2, 1.8], // F2: drop chance/size factor by oil band (>60, 35-60, <35)
    dropScale: def.dropScale ?? 1, // P4-12: per-chapter oil-drop size, the knob of the oil curve
    speed: num(def.speed),
    points,
    tail: RUNOFF,
    ...(def.mouth ? { mouth: true } : {}),
    layout,
    stops,
    dark: def.dark || [0, 0],
    beams: def.set === 'mine' || def.set === 'cavern' ? beamSpots(stops, total) : [],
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
