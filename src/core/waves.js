// FILE: src/core/waves.js
// Pure logic: no three, no DOM, no Math.random.

const NON_COUNTING = new Set(['lamplighter', 'moth']);

function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

// module-local: expands a stop's spawn defs into concrete defs with ids
function expandSpawns(spawns, i) {
  const out = [];
  spawns.forEach((def, j) => {
    const n = def.count > 1 ? def.count : 1;
    for (let k = 0; k < n; k++) {
      const spread = def.spread || [0.8, 0, 0];
      out.push({
        ...def,
        id: n > 1 ? `${i}-${j}-${k}` : `${i}-${j}`,
        delay: (def.delay || 0) + k * (def.stagger === undefined ? 0.4 : def.stagger),
        pos: n > 1 ? add(def.pos || [0, 0, 0], scale(spread, k)) : (def.pos || [0, 0, 0]).slice(),
      });
    }
  });
  return out;
}

export function makeDirector(stops = []) {
  return {
    stops: stops.map((s) => ({ ...s, spawns: (s.spawns || []).slice(), zones: (s.zones || []).slice() })),
    stopIndex: -1,
    t: 0,
    pending: [],
    alive: [],
    timeLeft: 0,
  };
}

export function startStop(dir, stopIndex) {
  const stop = dir.stops[stopIndex];
  if (!stop) return { ...dir, stopIndex, t: 0, pending: [], alive: [], timeLeft: 0 };
  return {
    ...dir,
    stopIndex,
    t: 0,
    // latecomers from the last stop are still on their way
    pending: (dir.pending || []).map((d) => ({ ...d, delay: d.delay - dir.t, late: true }))
      .concat(expandSpawns(stop.spawns || [], stopIndex)),
    alive: [],
    timeLeft: stop.clock || 0,
  };
}

// P5: nobody counted is alive and more are coming: the rest of the list comes forward so the next arrives in PULL s.
// Opt out: `hold: true`, scares and calm stops, boss, blackout, runaway, anything with a lamplighter (its timing is scripted).
export const PULL = 0.8;
function pullForward(dir) {
  const stop = dir.stops[dir.stopIndex] || {};
  if (stop.hold || stop.boss || stop.blackout || stop.runaway || /scare|calm/.test(stop.intent || '')) return dir;
  if (dir.alive.length || dir.pending.some((d) => d.type === 'lamplighter')) return dir;
  const next = dir.pending.filter((d) => !NON_COUNTING.has(d.type)).reduce((m, d) => Math.min(m, d.delay), Infinity);
  const gap = next - (dir.t + PULL);
  return gap > 0 && next < Infinity ? { ...dir, pending: dir.pending.map((d) => ({ ...d, delay: d.delay - gap })) } : dir;
}

export function updateDirector(dir, dt) {
  if (dir.stopIndex < 0) return { director: { ...dir }, spawnNow: [], timeLeft: dir.timeLeft };
  dir = pullForward(dir);
  const t = dir.t + dt;
  const timeLeft = Math.max(0, dir.timeLeft - dt);
  const spawnNow = [];
  const pending = [];
  const alive = dir.alive.slice();
  const ripples = []; // a hollow rising from the water shows rings 0.8 s before it appears
  for (let def of dir.pending) {
    if (def.pos && def.pos[1] < -1 && !def.rippled && def.delay - 0.8 <= t && def.delay > t) { ripples.push([def.pos[0], def.pos[1], def.pos[2]]); def = { ...def, rippled: true }; }
    if (def.delay <= t) {
      spawnNow.push({ ...def });
      if (!NON_COUNTING.has(def.type)) alive.push(def.id);
    } else {
      pending.push(def);
    }
  }
  return { director: { ...dir, t, pending, alive, timeLeft }, spawnNow, timeLeft, ripples };
}

export function onEnemyRemoved(dir, id) {
  return { ...dir, alive: dir.alive.filter((x) => x !== id) };
}

export function stopCleared(dir) {
  // Moths and passers-by hold a stop only up to half their delay (the chapter's number, see levelgen) and
  // arrive later on their own; an escort holds it until it is there.
  return dir.alive.length === 0 && dir.pending.every((d) => NON_COUNTING.has(d.type) && !d.escort && (d.late || dir.t >= d.delay / 2));
}

export function stopTimedOut(dir) {
  return dir.timeLeft <= 0 && !stopCleared(dir);
}
