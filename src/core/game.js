// FILE: src/core/game.js
// LANTERNFALL — the deterministic simulation. Wires rail, player, light,
// enemies, projectiles, waves and score into one game object that the
// presentation layer (src/gfx, src/audio, src/ui) renders and that emits events.
//
// Pure logic: no three.js, no DOM, no Math.random (all randomness comes from the
// mulberry32 closure created in makeGame). Every exported function returns a NEW
// game object; input arrays are never mutated in place (new arrays are built).
//
// Assumptions (documented where they matter):
//  - `rng.js` exports `mulberry32(seed) -> () => float in [0,1)` (per spec.md).
//  - The lit test inside the enemy loop is built from the ALREADY updated player
//    of the current frame, so a flare widens the lit test on the same frame.
//  - A shot whose target id cannot be resolved (dead enemy / already-lit brazier)
//    counts as a miss ("a shot hits nothing"), per the scoring rules.
//  - `damage()` is a no-op while the player is dead, so hit/damage events are
//    suppressed once the lantern has gone out.

import { grade, STAKES } from './stakes.js';
import { mulberry32 } from './rng.js';
import { floorAt, steer, isFree, pullToTrack } from './layout.js';
import { separate } from './separation.js';
import { gradeStop } from './grade.js';
import { makeEvent, updateEvent, shootEvent, blocksClear, fuelBlast } from './events.js';
import { inView } from './threats.js';
import { restView } from './strike.js';
import { makeCountdown, startCountdown, tickCountdown, hitCountdown } from './countdown.js';
import { wardOf, preyWorld, releasePrey, strikeWard } from './escort.js';
import { LAMP_RADIUS, lampLit, onHisWay, lampAt } from './lamplighter.js';
import { add, dist } from './vec.js';
import { CHASE, makeRunners, updateRunner, runnerPos } from './chase.js';
import { RUNAWAY, makeRunaway, hitBrake, updateRunaway } from './runaway.js';
import { shootCrawl, flareCrawl } from './crawl.js';
import { makePursuer, hitPursuer, flarePursuer, updatePursuer } from './pursuer.js';
import { stepBlackout, darkWith } from './blackout.js';
import { makeWeak, updateWeak, hitWeak } from './weak.js';
import { PASS } from './goals.js';
import { makeRail, makeRider, sampleRail, updateRider, releaseRider } from './rail.js';
import {
  PLAYER,
  makePlayer,
  updatePlayer,
  canShoot,
  shoot,
  isExposed,
  damage,
  addOil,
  canFlare,
  flare,
  isGuttering,
  lightRadius,
} from './player.js';
import { makeWeather, updateWeather, lightningActive, isLit } from './light.js';
import { spawnEnemy, updateEnemy, hitEnemy, burnEnemy, isBusy, typeDef } from './enemies.js';
import { makeBoss, updateBoss, hitHeart, heartWorldPos } from './boss.js';
import { makeSpit, makeDrop, updateProjectiles, shootProjectile } from './projectiles.js';
import { makeStreak, streakHit, streakStop } from './streak.js';
import { makeDirector, startStop, updateDirector, onEnemyRemoved, stopCleared, stopTimedOut } from './waves.js';
import {
  makeScore,
  onShot,
  onHit,
  onMiss,
  onKill,
  onDamage,
  onInnocent,
  onPickup,
  onStopClear,
} from './score.js';

/** Points for completing a chain of boss weak points. */
const WEAK_PTS = 500;

/** Points for shooting a falling piece out of the air. */
const PIECE_PTS = 150;
const BELL_PTS = 250; // times the multiplier: points only, no oil

/** J3: how many must die before the bell comes out: the first wave of the stop. */
const firstWave = (spawns = []) => {
  const first = Math.min(...spawns.map((d) => d.delay || 0));
  return spawns.filter((d) => (d.delay || 0) <= first + 0.5).reduce((n, d) => n + (d.count || 1), 0);
};
/** Oil for each step the combo multiplier climbs; buckshot shells for an S stop. */
const COMBO_OIL = 2;
const S_SHELLS = 4;
/** B3: rounds in a gun crate, and how long a cleared stop waits for one still standing. */
const CRATE_ROUNDS = 8;
const CRATE_WAIT = 5;
/** B9: the longest a cleared stop waits for a Lamplighter still walking to his spot. */
const GIFT_WAIT = 9;
/** Camera / eye height above the rail, in metres. */
export const EYE_HEIGHT = 1.6;
/** Lantern offset from the eye position (left hand, slightly low and forward). */
const LANTERN_OFFSET = [-0.35, -0.25, 0];
// No hit-stop on ordinary kills: a 70 ms freeze on every kill read as lag.
/** Oil penalty for letting a stop clock run out ("the dark follows"). */
const TIMEOUT_PENALTY = 15;
/** Oil granted for lighting a brazier. */
const BRAZIER_OIL = 5;
/** What a find pays out, by its kind ('lore' is its own reward). */
const FIND_OIL = 15;
const FIND_SHELLS = 4;
const FIND_PTS = 500;
/** Points for lighting a brazier (no score.js helper exists for this one). */
const BRAZIER_PTS = 100;
/** Oil cost of shooting a Lamplighter (applied on top of the -2000 points). */
const INNOCENT_OIL = 15;
/** Seeing a lamplighter safely across (escort). */
const ESCORT_OIL = 15;
const ESCORT_PTS = 500;
/** Slow-motion factor while a stop-clear flourish plays. */
const SLOWMO_FACTOR = 0.3;
const WINDUP_PUSH = 1.5; // P7: a shot in the wind-up throws the enemy back
const WINDUP_SLOW = 0.3, WINDUP_SLOW_FACTOR = 0.5;
/** Seconds of 'clearing' after a stop is cleared / times out. */
const CLEAR_TIME = 0.45; // B7: moving within half a second
const CLEAR_TIME_TIMEOUT = 1.0;
/** Slow-motion duration after a stop is cleared. */
const CLEAR_SLOWMO = 0.6;

// ---------------------------------------------------------------------------
// positions
// ---------------------------------------------------------------------------

/** B5: the camera the strikers place themselves for: the stop's own, else the way the player looks. */
function strikeView(s, eye, view) {
  const st = s.rider.state === 'stopped' ? s.level.stops[s.rider.stopIndex] : null;
  const look = st?.lookAt || eye.map((v, i) => v + view.fwd[i] * 10);
  return { eye, view: restView(eye, look, st?.fov || 70) };
}

/** playerPos(g) → [x, y, z] : rail position at the rider's u, raised to eye height. */
export function playerPos(g) {
  const { pos } = sampleRail(g.rail, g.rider.u);
  return [pos[0], pos[1] + EYE_HEIGHT, pos[2]];
}

/** lanternPos(g) → [x, y, z] : the left-hand lantern, a little left and low. */
export function lanternPos(g) {
  const p = playerPos(g);
  return add(p, LANTERN_OFFSET);
}

/**
 * litContext(g) → { lanternPos, radius, zones, lightning }
 * `lightning` is only ever true outdoors (town level), per the spec.
 */
export function litContext(g) {
  const men = (g.enemies || []).filter(lampLit); // B9: his lamp is a lit zone
  const base = men.length ? g.zones.concat(men.map((e) => ({ id: 'll-' + e.id, center: [e.pos[0], e.pos[1] + 1.2, e.pos[2]], radius: LAMP_RADIUS }))) : g.zones;
  return {
    lanternPos: lanternPos(g),
    radius: lightRadius(g.player),
    // claude: a Foreman's unbroken lamp is a lit zone around him
    zones: g.enemies && g.enemies.some((e) => e.type === 'foreman' && e.alive && !e.lampBroken)
      ? base.concat(g.enemies.filter((e) => e.type === 'foreman' && e.alive && !e.lampBroken)
        .map((e) => ({ id: 'fl-' + e.id, center: [e.pos[0], e.pos[1] + 1.6, e.pos[2]], radius: 5 })))
      : base,
    lightning: !!(g.level && g.level.outdoor) && lightningActive(g.weather),
  };
}

// ---------------------------------------------------------------------------
// construction
// ---------------------------------------------------------------------------

/**
 * makeGame(level, seed, oil = 100) → game
 * level: { id, name, outdoor, speed, points:[[x,y,z]...],
 *          stops:[{ u, lookAt, clock, spawns:[...], braziers?:[{id,center,radius}] }] }
 */
// opts.hard: the Hardened descent (enemies 25% faster, hits cost 40% more, lamp burns faster).
export const HARD = { enemyTime: 1.25, dmg: 1.4, extraBurn: 0.2 };
// opts.easy: the Steady lamp (enemies 15% slower, hits cost 30% less, lamp burns slower).
export const EASY = { enemyTime: 0.85, dmg: 0.7, burnRefund: 0.15 };
export function makeGame(level, seed = 1, oil = PLAYER.maxOil, opts = {}) {
  const rng = mulberry32(seed);
  const rail = makeRail(level.points, level.stops, level.speed, level.tail);
  return {
    seed,
    rng,
    t: 0,
    level,
    rail,
    rider: makeRider(rail),
    player: makePlayer(oil),
    director: makeDirector(level.stops),
    enemies: [],
    projectiles: [],
    counts: [], // countdowns of the current stop (core/countdown.js)
    pieces: [], // set pieces of the current stop (core/events.js)
    zones: [],
    runners: [], // chasers beside the cart (core/chase.js)
    chased: -1, // stop whose chase has started
    runaway: null, // the runaway cart (core/runaway.js), set on the ride to a stop with `runaway`
    blackout: 0, // 0..1, the chapel blackout (core/blackout.js)
    ran: -1, // stop whose runaway has started
    passing: null, // B7: { index, t0 } while the cart rolls through an empty stop
    route: 'main', // A3: 'side' once the switch at the fork is shot
    pursuer: null, // the Pursuer (core/pursuer.js), alive on the ride to a stop with `pursuer`
    pur: -1, // stop whose pursuer has started
    weak: null, // the boss's weak points (core/weak.js)
    braziers: [],
    weather: makeWeather(rng),
    score: makeScore(),
    grades: [],
    streak: makeStreak(),
    stopStats: null,
    finds: 0,
    findsTotal: countFinds(level),
    nextId: 1,
    boss: null,
    hard: !!opts.hard,
    lesson: !!opts.lesson, // first visit to chapter 1: the first drop holds the game still
    lamps: [...(opts.lamps || [])], // E4: chapters whose Lamplighter was saved (from the save)
    lampKept: false, // E4: saved in this chapter
    easy: !!opts.easy && !opts.hard,
    phase: 'riding',
    clearT: 0,
    slowmo: 0,
    hitstop: 0,
  };
}

// ---------------------------------------------------------------------------
// internal helpers (operate on the fresh per-frame copy `s`, never on `g`)
// ---------------------------------------------------------------------------

/** score.js kind for a kill: headshot bonus, else the enemy's own value. */
function killKind(type, headshot) {
  if (headshot) return 'headshot';
  if (type === 'wailer') return 'wailer';
  if (type === 'foreman') return 'foreman';
  if (type === 'shade') return 'shade';
  if (type === 'moth') return 'moth';
  if (type === 'lurker') return 'lurker';
  return 'kill';
}

/** An ordinary kill drops oil this share as often as the band says. */
export const ORDINARY_DROP = 0.9;

/** Apply an enemy 'killed' event: score, oil drop, director bookkeeping. */
function applyKill(s, ev, type) {
  // P6: the lesson's first kill always leaves oil, whatever the roll said
  if (!s.dropped && s.lesson && !(ev.drop > 0) && typeDef(type)?.dropSize > 0) ev = { ...ev, drop: typeDef(type).dropSize, sure: true };
  s.score = onKill(s.score, s.t, killKind(type, ev.headshot));
  if (s.stopStats) s.stopStats = { ...s.stopStats, kills: s.stopStats.kills + 1 };
  if (ev.headshot && s.stopStats) s.stopStats = { ...s.stopStats, heads: s.stopStats.heads + 1 };
  // F2: oil drops by need: the chance factor by oil band (above 60, 35 to 60, below 35); a factor over 1 makes the drop bigger instead
  const bands = s.level.drops ?? [1, 1.2, 1.2];
  const f = bands[s.player.oil > 60 ? 0 : s.player.oil >= 35 ? 1 : 2];
  // P6: the first drop of a run is certain, so the lesson always happens
  // P7b: skill is oil: head shots, wind-up kills and doubles (ev.sure) always drop; an ordinary kill drops less often
  const sure = !!ev.sure && f > 0; // a chapter that drops nothing at this oil (band 0) still drops nothing
  const dropSize = ev.drop > 0 && (sure || (!s.dropped && bands[0] > 0) || s.rng() < f * ORDINARY_DROP) ? Math.round(ev.drop * Math.max(1, f) * (s.level.dropScale ?? 1)) : 0;
  if (dropSize > 0) {
    let at = [ev.pos[0], ev.pos[1] + 1.0, ev.pos[2]];
    if (!s.dropped && s.lesson) { // P6: everything holds still while the first drop hangs and glows, close enough to see
      s.hitstop = 1.2;
      const pp = playerPos(s), k = 0.7;
      at = [at[0] + (pp[0] - at[0]) * k, at[1] + 0.3, at[2] + (pp[2] - at[2]) * k];
    }
    s.dropped = true;
    s.projectiles = s.projectiles.concat([makeDrop(s.nextId++, at, dropSize)]);
  }
  if (type === 'foreman') dropCrate(s, ev.pos, 'scattergun'); // B3: his crate falls where he does
  s.director = onEnemyRemoved(s.director, ev.id);
}

const gunKey = (gun) => (gun === 'lever' ? 'lever' : 'buck');

// B3: one long gun at a time. The same gun adds rounds, another replaces it.
function giveGun(s, gun, n, events) {
  const key = gunKey(gun), have = s.player.weapon === gun ? s.player[key] || 0 : 0;
  s.player = { ...s.player, buck: 0, lever: 0, [key]: have + n, weapon: gun };
  events.push({ type: 'gunTaken', gun, n, total: have + n });
}
// Loose rounds (a clean stop, a secret) go to the gun in hand, or bring a shotgun.
function addRounds(s, n, events, type) {
  const gun = s.player.weapon === 'lever' && s.player.lever > 0 ? 'lever' : 'scattergun';
  const key = gunKey(gun);
  s.player = { ...s.player, [key]: (s.player[key] || 0) + n, weapon: gun };
  events.push({ type, gun, n });
}
function gunSpent(s, gun, events) {
  if (s.player[gunKey(gun)] > 0) return;
  s.player = { ...s.player, weapon: 'revolver', ammo: 6 };
  events.push({ type: 'gunEmpty', gun });
}
function dropCrate(s, pos, gun) {
  s.projectiles = s.projectiles.concat([{ ...makeDrop(s.nextId++, [pos[0], pos[1] + 0.25, pos[2]], 0, 'crate'), crate: gun }]);
}

/** Claw / moth damage. Returns true only if the oil actually went down. */
function applyDamage(s, amount, id) {
  if (s.player.dead) return false;
  const before = s.player.oil;
  const scaled = amount * (s.level.dmgScale ?? 1); // P4-12: per-chapter bite
  s.player = damage(s.player, s.hard ? scaled * HARD.dmg : s.easy ? scaled * EASY.dmg : scaled);
  if (!(s.player.oil < before)) return false;
  s.lastHit = before - s.player.oil; // the oil really lost, for playerHit.dmg
  s.score = onDamage(s.score);
  if (s.stopStats) s.stopStats = { ...s.stopStats, damage: s.stopStats.damage + before - s.player.oil, taken: s.stopStats.taken + 1 };
  return true;
}

// B3/B9: what a saved Lamplighter sets down, where it is plain.
function crateFrom(s, e) {
  if (!e.def?.crate) return;
  const at = e.def.path?.[1] || e.pos, pp = playerPos(s); // toward the cart
  const spot = [pp[0] + (at[0] - pp[0]) * 0.6, at[1] + 0.1, pp[2] + (at[2] - pp[2]) * 0.6];
  if (e.def.crate !== 'oil') dropCrate(s, spot, e.def.crate);
  else s.projectiles = s.projectiles.concat([makeDrop(s.nextId++, [spot[0], spot[1] + 0.25, spot[2]], ESCORT_OIL)]);
}

/** He is safe: an escort pays oil and points; anyone with a gift sets it down and says his line. */
function lampSaved(s, e, events) {
  if (e.def?.escort) {
    s.player = addOil(s.player, ESCORT_OIL);
    s.score = { ...s.score, score: s.score.score + ESCORT_PTS };
    s.lampKept = true;
    events.push({ type: 'escortSaved', id: e.id });
  }
  crateFrom(s, e);
  events.push({ type: 'lampGift', id: e.id, gift: e.def?.crate || null });
}

/** The stop is over: he gives where he stands. */
function handOver(s, events) {
  for (const e of s.enemies.filter((x) => onHisWay(x) && (x.def?.crate || x.def?.escort))) {
    s.enemies = s.enemies.map((x) => (x.id === e.id ? { ...x, state: 'gift', t: 0 } : x));
    lampSaved(s, e, events);
  }
}

/** A5: what lies at `u` can be had on this way. Before the fork (route unknown: null) everything counts. */
export function onRoute(level, u, route) {
  const mid = level.fork?.mid;
  if (!mid || !route) return true;
  const only = u > mid[0] && u < mid[1] ? 'side' : u > mid[1] && u < mid[2] ? 'main' : null;
  return !only || only === route;
}
export const routeSecrets = (level, route = null) => (level.secrets || []).filter((x) => onRoute(level, x.u0, route));
const countFinds = (level, route = null) => level.stops.reduce((n, st) => n + (onRoute(level, st.u, route) ? (st.finds || []).filter((f) => !String(f.id).startsWith('pickup-')).length : 0), 0) + routeSecrets(level, route).length;

function stopBraziers(stop) {
  return (stop?.braziers || []).map((b) => ({ id: b.id, center: [b.center[0], b.center[1], b.center[2]], radius: b.radius || 0 }));
}

function addFinds(s, stop) {
  for (const x of stop?.finds || []) {
    const gun = String(x.id).startsWith('pickup-') ? (x.kind === 'ammo' ? 'scattergun' : x.kind === 'lever' ? 'lever' : null) : null;
    s.projectiles = s.projectiles.concat([{ ...makeDrop(x.id, x.pos, 0, 'find'), find: x, ...(gun && { crate: gun }) }]);
  }
}

/** A3: in the middle of a passage the cart is moved to the middle of the next one its way uses. */
function jumpFork(s, before, events) {
  const fork = s.level.fork;
  if (!fork) return false;
  const side = s.route === 'side', len = s.rail.length;
  const from = fork.mid[side ? 1 : 0], to = fork.mid[side ? 2 : 1];
  if (!(before < from * len && s.rider.u * len >= from * len)) return false;
  s.rider = { ...s.rider, u: s.rider.u + to - from, stopIndex: side ? fork.rejoin : fork.side[1] + 1 };
  s.projectiles = [];
  s.findsTotal = countFinds(s.level, s.route); // A5: the way is settled
  s.routeSet = true;
  events.push({ type: 'jump', from: sampleRail(s.rail, from).pos, to: sampleRail(s.rail, to).pos });
  return true;
}

/** B7: a stop with nothing to do is rolled through. Its sight and its finds live while the cart is near its point. */
function updatePass(s, before, events) {
  const i = s.rider.stopIndex, stop = s.level.stops?.[i], len = s.rail.length;
  if (s.passing && s.passing.index !== i) {
    const old = s.level.stops[s.passing.index];
    s.projectiles = s.projectiles.filter((p) => !(old.finds || []).some((f) => f.id === p.id));
    s.braziers = [];
    s.passing = null;
  }
  if (!stop) return;
  const now = s.rider.u * len, at = stop.u * len;
  if (stop.pass) {
    if (!s.passing && now >= at - PASS.before) {
      s.passing = { index: i, t0: s.t };
      s.braziers = stopBraziers(stop);
      s.stopStats = { index: i, t0: s.t, clock: 0, shots: s.score.shots, hits: s.score.hits, damage: 0, taken: 0, heads: 0, kills: 0, pts0: s.score.score }; // the scare sights time from it
      addFinds(s, stop);
      events.push({ type: 'passStart', index: i });
    }
    if (before < at && now >= at) { // what a parked stop did on arrival and this one still owes
      events.push({ type: 'passLamp', index: i });
      if (s.pursuer) { events.push({ type: 'pursuerGone' }); s.pursuer = null; }
    }
  } else if (stop.frame === 'back' && before < at - 6 && now >= at - 6) events.push({ type: 'behind' });
}

/** B9: his lamp is out (`by` you or them). He will be a Hollow, and the stop waits for it. */
function lampOut(s, id, by, events) {
  s.director = { ...s.director, alive: [...s.director.alive, id + '-dark'] };
  events.push({ type: 'lampOut', id, by });
}

/** Multiplier climbed: refill and say so. Fell back to 1: say it broke. */
function comboEvents(from, s, events) {
  const up = s.score.combo - from.score.combo;
  if (up > 0) {
    s.player = addOil(s.player, COMBO_OIL * up);
    events.push({ type: 'comboStep', n: s.score.combo });
  } else if (up < 0) events.push({ type: 'comboBroken' });
}

/** Grade the stop just ended; an S earns buckshot. */
function gradeEnd(s, events, timedOut) {
  const st = s.stopStats;
  if (!st) return;
  s.stopStats = null;
  const grade = gradeStop({
    time: s.boss ? st.clock * 0.75 : (st.tCleared ?? s.t) - st.t0, clock: st.clock,
    shots: s.score.shots - st.shots, hits: s.score.hits - st.hits, damage: st.damage, timedOut,
  });
  s.grades = (s.grades || []).concat(grade);
  { const r = streakStop(s.streak || makeStreak(), { hit: st.damage > 0, timedOut, stopPoints: s.score.score - (st.pts0 || 0) }); // P7b
    s.streak = r.streak; events.push(...r.events); if (r.bonus) s.score = { ...s.score, score: s.score.score + r.bonus }; }
  events.push({ type: 'stopGrade', grade, index: st.index, shots: s.score.shots - st.shots, hits: s.score.hits - st.hits, heads: st.heads, damage: st.damage, taken: st.taken });
  if (grade === 'S') {
    addRounds(s, S_SHELLS, events, 'cleanWork');
  }
}

/** Advance the countdown rings; a failed one costs its `dmg` unless you are down. */
function updateCounts(s, dt, events) {
  if (!s.counts?.length) return;
  s.counts = s.counts.map((c) => {
    const r = tickCountdown(c, dt);
    for (const ev of r.events) {
      events.push(ev);
      if (ev.type === 'countFail' && c.dmg > 0 && isExposed(s.player) && applyDamage(s, c.dmg, c.id)) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: c.id });
    }
    return r.countdown;
  });
}

/** Advance the set pieces: a falling one hurts unless you are down; a dropped load kills what is under it. */
function updatePieces(s, dt, events) {
  if (!s.pieces?.length) return;
  const eye = playerPos(s);
  s.pieces = s.pieces.map((p) => {
    if (p.kind === 'bell' && p.state === 'wait' && !((s.stopStats?.kills || 0) >= p.need)) return p;
    const res = updateEvent(p, dt, eye);
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'setFail' && ev.dmg > 0 && isExposed(s.player) && applyDamage(s, ev.dmg, ev.id)) {
        events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id });
        if (ev.kind === 'falling') events.push({ type: 'rubble', side: (s.rng() < 0.5 ? 'left' : 'right'), secs: 4 });
      } else if (ev.type === 'crush') crush(s, ev, events);
      else if (ev.type === 'lit') s.zones = s.zones.concat({ id: ev.id, center: ev.center, radius: ev.radius, fire: true, until: ev.secs ? s.t + ev.secs : null });
    }
    return res.event;
  });
}

/** P7: a rock shot in the last fifth of its fall lands on the nearest enemy instead. */
function perfectFall(s, ev, events) {
  if (!ev.perfect || ev.kind !== 'falling') return;
  const eye = playerPos(s), d = (e) => Math.hypot(e.pos[0] - eye[0], e.pos[2] - eye[2]);
  const near = s.enemies.filter((e) => e.alive).sort((a, b) => d(a) - d(b))[0];
  events.push({ type: 'm_perfect' });
  if (near) crush(s, { center: [near.pos[0], 0, near.pos[2]], radius: 3 }, events);
}

function crush(s, ev, events) {
  for (let e of s.enemies) {
    if (!e.alive || e.type === 'lamplighter' || Math.hypot(e.pos[0] - ev.center[0], e.pos[2] - ev.center[2]) > ev.radius) continue;
    for (let k = 0; k < 12 && e.alive; k++) { // a tough one only takes the blows
      const res = hitEnemy(e, 'body', s.rng);
      e = res.enemy;
      for (const x of res.events) {
        events.push(x);
        if (x.type === 'killed') applyKill(s, x, e.type);
      }
    }
    if (e.alive) s.enemies = s.enemies.map((x) => (x.id === e.id ? e : x));
    else removeEnemy(s, e.id);
  }
}

/** The cart hits the barricade: damage that never takes the last oil; the ride goes on at 1x. */
function crashRunaway(s, ev, events) {
  events.push(ev);
  if (ev.dmg > 0 && applyDamage(s, ev.dmg, 'barricade')) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: 'barricade' });
  s.runaway = null;
}

/** A chase starts late enough on the way to its stop to be over on arrival. */
function startChase(s) {
  const i = s.rider.stopIndex, stop = s.level.stops?.[i], def = stop?.chase;
  if (!def || s.chased === i) return;
  const count = def.count || 2;
  const secs = (count - 1) * (def.gap ?? CHASE.gap) + CHASE.close + CHASE.windup + 0.5;
  if ((stop.u - s.rider.u) * s.rail.length > secs * s.rail.speed) return;
  s.chased = i;
  s.runners = makeRunners(def, Array.from({ length: count }, () => `chase-${s.nextId++}`));
}

/** Runners keep pace with the cart; shooting one (it leaves s.enemies) ends it. */
function updateChase(s, dt, events) {
  if (!s.runners.length) return;
  const frame = sampleRail(s.rail, s.rider.u);
  const layout = s.level.layout || { floor: s.level.points };
  const lit = litContext(s);
  const kept = [];
  for (const r of s.runners) {
    const e = s.enemies.find((x) => x.id === r.id);
    if (r.state !== 'wait' && !e) continue; // shot
    const res = updateRunner(r, dt);
    const n = res.runner;
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'claw' && ev.dmg > 0 && applyDamage(s, ev.dmg, ev.id)) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id, pos: e.pos }); // gone by dispatch time
    }
    if (n.state === 'gone') { events.push({ type: 'vanished', id: n.id }); s.enemies = s.enemies.filter((x) => x.id !== n.id); continue; }
    kept.push(n);
    if (n.state === 'wait') continue;
    const pos = runnerPos(frame, n);
    pos[1] = floorAt(layout, pos[0], pos[2]) ?? pos[1];
    const base = e || { ...spawnEnemy(n.id, 'hollow', { pos, delay: 0 }), chaser: true };
    if (!e) events.push({ type: 'spawn', id: n.id, enemyType: 'hollow' });
    const next = { ...base, pos, t: s.t, state: n.state === 'windup' ? 'windup' : 'approach', windup: n.state === 'windup' ? n.t / CHASE.windup : 0, lit: isLit(pos, lit) };
    s.enemies = e ? s.enemies.map((x) => (x.id === n.id ? next : x)) : s.enemies.concat([next]);
  }
  s.runners = kept;
}

/** Spawn one wave def as an enemy record. */
function spawnFromDef(s, def) {
  let e = spawnEnemy(def.id, def.type, { ...def, delay: 0 }); // the director has already waited
  const ceil = s.level.layout?.ceiling || 0;
  if (e.crawl && s.enemies.filter((x) => x.crawl && x.crawl.surface === 'ceiling').length >= 2) e = { ...e, crawl: null }; // at most 2 on the roof at once
  if (e.crawl) e = ceil > 0 ? { ...e, crawl: { ...e.crawl, pos: [e.pos[0], ceil, e.pos[2]] }, pos: [e.pos[0], floorAt(s.level.layout, e.pos[0], e.pos[2]) + ceil, e.pos[2]] } : { ...e, crawl: null }; // born on the roof
  s.enemies = s.enemies.concat([e]);
}

/** Drop a dead enemy from the live list (and from the director's alive set). */
function removeEnemy(s, id) {
  s.enemies = s.enemies.filter((e) => e.id !== id);
  s.director = onEnemyRemoved(s.director, id);
}

// ---------------------------------------------------------------------------
// update
// ---------------------------------------------------------------------------

/**
 * updateGame(g, dt, input /* {duck, flare} *\/) → { game, events }
 * Order (per spec): dead/complete gate → hit-stop → slow-mo → flare → player →
 * rider/phase → stop wave → clearing → enemies → projectiles → weather → death.
 */
export function updateGame(g, dt, input) {
  const events = [];
  if (!g) return { game: g, events };
  if (g.phase === 'dead' || g.phase === 'complete') return { game: g, events };

  const step = Number(dt) > 0 ? Number(dt) : 0;

  // 2. Hit-stop freezes the simulation but still counts down in real time.
  if (g.hitstop > 0) {
    return { game: { ...g, hitstop: Math.max(0, g.hitstop - step) }, events };
  }

  // 3. Slow motion scales the simulated dt.
  let slowmo = g.slowmo;
  let simDt = step;
  if (slowmo > 0) {
    slowmo = Math.max(0, slowmo - step);
    simDt = step * (g.slowF || SLOWMO_FACTOR);
  }

  const s = { ...g, t: g.t + simDt, slowmo, slowF: slowmo > 0 ? g.slowF : 0 };
  const duck = !!(input && input.duck);

  // 4. Flare: spend oil, double the radius, burn everything nearby.
  if (input && input.flare && canFlare(s.player)) {
    s.player = flare(s.player);
    const pp = playerPos(s);
    const reach = lightRadius(s.player) * 2;
    s.enemies = s.enemies.map((e) => { // every Lurker on the roof or wall drops, whatever the distance
      if (!e.alive || !e.crawl || e.state !== 'approach') return e;
      const fc = flareCrawl(e.crawl);
      if (!fc.events.length) return e;
      events.push(...fc.events.map((ev) => ({ ...ev, id: e.id, pos: [...e.pos] })));
      return { ...e, crawl: fc.crawl };
    });
    const kept = [];
    for (const e of s.enemies) {
      if (!e.alive || dist(e.pos, pp) > reach) {
        kept.push(e);
        continue;
      }
      const res = burnEnemy(e, pp);
      for (const ev of res.events) {
        events.push(ev);
        if (ev.type === 'duelFoul' && applyDamage(s, ev.dmg, ev.id)) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id });
        if (ev.type === 'killed') {
          applyKill(s, ev, e.type);
          removeEnemy(s, ev.id);
        }
      }
      if (res.enemy.alive) kept.push(res.enemy);
      else removeEnemy(s, e.id);
    }
    s.enemies = kept;
    if (s.pursuer) { const fr = flarePursuer(s.pursuer); s.pursuer = fr.pursuer; events.push(...fr.events); }
    events.push({ type: 'flare' });
  }

  // 5. Player (duck easing, reload, oil burn, darkness clock).
  const [from, to] = s.level.dark || [0, 0];
  const bdef = s.phase === 'stop' ? s.level.stops?.[s.rider.stopIndex]?.blackout : null;
  s.blackout = stepBlackout(s.blackout, simDt, bdef, s.stopStats ? s.t - s.stopStats.t0 : 0, s.phase !== 'stop');
  s.player = { ...s.player, dark: darkWith(from + (to - from) * s.rider.u, s.blackout), blackout: s.blackout };
  s.player = { ...s.player, snuffed: s.enemies.some((e) => e.type === 'snuffer' && e.state === 'snuff') }; // a Snuffer on the lantern: near dark until it dies
  s.player = updatePlayer(s.player, simDt, { duck, shut: !!(input && input.shut) });
  const hidden = s.player.shut && s.player.breath > 0; // they lose you until you must breathe
  if (s.hard && !s.player.dead) s.player = { ...s.player, oil: Math.max(0, s.player.oil - HARD.extraBurn * simDt) };
  if (s.easy && !s.player.dead && s.player.oil > 0) s.player = { ...s.player, oil: Math.min(100, s.player.oil + EASY.burnRefund * simDt) };

  // 6. Rider / phase machine.
  if (s.phase === 'riding') {
    let before = s.rider.u * s.rail.length;
    const rs = s.level.stops?.[s.rider.stopIndex];
    if (rs?.runaway && s.ran !== s.rider.stopIndex && s.rider.state === 'moving') {
      s.ran = s.rider.stopIndex;
      s.runaway = makeRunaway(rs.runaway);
      events.push({ type: 'runawayStart', time: s.runaway.time, hits: s.runaway.need });
    }
    if (rs?.pursuer && s.pur !== s.rider.stopIndex && s.rider.state === 'moving' && (rs.u - s.rider.u) * s.rail.length <= 22 * s.rail.speed) {
      s.pur = s.rider.stopIndex; // starts 22 s before the stop
      s.pursuer = makePursuer(rs.pursuer);
      events.push({ type: 'pursuerStart', gap: s.pursuer.gap });
    }
    let rdt = simDt;
    if (s.runaway) {
      const ru = updateRunaway(s.runaway, simDt, s.player.oil);
      s.runaway = ru.runaway;
      rdt = simDt * (s.runaway.state === 'crashed' ? 1 : s.runaway.speed);
      for (const ev of ru.events) crashRunaway(s, ev, events);
    }
    if (rs?.posts) rdt *= 0.6; // the walk: slowly past the lamp posts
    const ahead = s.level.stops?.[s.rider.stopIndex];
    if (s.passing && !ahead?.posts) rdt *= PASS.slow;
    s.rider = updateRider(s.rider, s.rail, rdt);
    if (jumpFork(s, before, events)) before = s.rider.u * s.rail.length; // nothing on the skipped metres happens
    updatePass(s, before, events);
    if (s.pursuer) {
      const pu = updatePursuer(s.pursuer, simDt, { ducked: s.player.duck >= 0.5, oil: s.player.oil });
      s.pursuer = pu.pursuer;
      for (const ev of pu.events) {
        events.push(ev);
        if (ev.type === 'pursuerBite' && ev.dmg > 0 && applyDamage(s, ev.dmg, 'pursuer')) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: 'pursuer' });
      }
      if (s.pursuer.state === 'gone' || s.rider.state === 'stopped') { if (s.pursuer.state !== 'gone') events.push({ type: 'pursuerGone' }); s.pursuer = null; }
    }
    if (s.runaway && s.rider.state === 'stopped') { // arrived: only a held brake saves the barricade
      if (s.runaway.state === 'run') crashRunaway(s, { type: 'crash', dmg: Math.min(s.runaway.dmg, Math.max(0, s.player.oil - RUNAWAY.floor)) }, events);
      s.runaway = null;
    }
    for (const x of s.level.secrets || []) { // P9: live only while the cart passes its window
      const open = s.rider.state === 'moving' && s.rider.u >= x.u0 && s.rider.u <= x.u1 && !s.runaway;
      const has = s.projectiles.some((p) => p.id === x.id);
      if (open && has) { // one soft tick every 0.8 s of ride while it is in the open, from its side
        const k = Math.floor(((s.rider.u - x.u0) * s.rail.length) / (0.8 * (s.rail.speed || 4)));
        s.secretTicks = { ...(s.secretTicks || {}) };
        if (s.secretTicks[x.id] !== k) { s.secretTicks[x.id] = k; events.push({ type: 'secretTick', id: x.id, pan: x.side || 0 }); }
      }
      if (open && !has && !(s.secretsDone || []).includes(x.id)) s.projectiles = s.projectiles.concat([{ ...makeDrop(x.id, x.pos, 0, 'find'), find: x }]);
      else if (!open && has) s.projectiles = s.projectiles.filter((p) => p.id !== x.id);
    }
    const now = s.rider.u * s.rail.length;
    for (const d of s.level.beams || []) { // low timbers: duck, or take the knock
      const warn = d - s.rail.speed * 1.4;
      if (before < warn && now >= warn) events.push({ type: 'beamWarn' });
      if (before < d && now >= d) {
        if (s.player.duck >= 0.5) {
          events.push({ type: 'beamDodged' });
          if (grade(s.player.duckHeld < 0.3 ? 1 : 0.5, false) === 'perfect') { s.player = addOil(s.player, STAKES.beam.perfect); events.push({ type: 'm_perfect' }); }
        }
        else if (applyDamage(s, STAKES.beam.miss, 'beam')) events.push({ type: 'beamHit' }, { type: 'playerHit', dmg: Math.round(s.lastHit), by: 'beam' });
      }
    }
    if (s.rider.state === 'moving') startChase(s);
    if (s.rider.state === 'stopped') {
      for (const r of s.runners) { events.push({ type: 'dispel', id: r.id }); s.enemies = s.enemies.filter((x) => x.id !== r.id); }
      s.runners = [];
      const index = s.rider.stopIndex;
      const stop = (s.level.stops && s.level.stops[index]) || null;
      s.director = startStop(s.director, index);
      s.braziers = stopBraziers(stop);
      s.phase = 'stop';
      s.projectiles = s.projectiles.filter((p) => !p.crate); // a crate left behind is gone
      s.pieces = (stop?.events || []).map((d) => makeEvent(d.kind === 'bell' ? { ...d, need: firstWave(stop.spawns) } : d));
      s.counts = [];
      s.innocentShot = false;
      for (const d of stop?.countdowns || []) { const r = startCountdown({ ...makeCountdown(d), dmg: d.dmg || 0, reward: d.reward || 0 }); s.counts.push(r.countdown); events.push(...r.events); }
      s.stopStats = { index, t0: s.t, clock: (stop && stop.clock) || 60, shots: s.score.shots, hits: s.score.hits, damage: 0, taken: 0, heads: 0, kills: 0, pts0: s.score.score };
      addFinds(s, stop);
      if (stop && stop.boss) { s.boss = makeBoss(stop.boss.pos, s.rng); s.weak = makeWeak(); } // claude: boss stop
      events.push({ type: 'stopStart', index, boss: !!(stop && stop.boss) });
    } else if (s.rider.state === 'done') {
      s.phase = 'complete';
      events.push({ type: 'levelComplete' });
    }
  }

  // 7. Stop wave: spawn, clear, or time out.
  if (s.phase === 'stop') {
    const res = updateDirector(s.director, simDt);
    s.director = res.director;
    for (const pos of res.ripples) events.push({ type: 'ripple', pos });
    for (const def of res.spawnNow) {
      spawnFromDef(s, def);
      events.push({ type: 'spawn', id: def.id, enemyType: def.type });
      if (def.escort) events.push({ type: 'escortStart', id: def.id });
    }
    const bossAlive = !!(s.boss && s.boss.alive);
    updatePieces(s, simDt, events);
    updateCounts(s, simDt, events);
    if (s.zones.some((z) => z.until && z.until <= s.t)) s.zones = s.zones.filter((z) => !z.until || z.until > s.t);
    // B3/B9: a cleared stop waits a moment for the gift: for him to reach his spot, to give, and for the crate
    let waiting = false;
    if (!bossAlive && stopCleared(s.director)) {
      if (s.stopStats) s.stopStats = { ...s.stopStats, tCleared: s.stopStats.tCleared ?? s.t };
      const since = s.t - (s.stopStats?.tCleared ?? s.t);
      const walking = s.director.pending.some((d) => d.type === 'lamplighter' && d.crate)
        || s.enemies.some((e) => onHisWay(e) && e.def?.crate && !e.def.escort);
      if (!walking || since >= GIFT_WAIT) handOver(s, events);
      waiting = (walking && since < GIFT_WAIT) || s.enemies.some((e) => e.alive && e.state === 'gift')
        || (s.projectiles.some((p) => p.crate) && since < CRATE_WAIT);
    }
    if (!waiting && !bossAlive && stopCleared(s.director) && s.director.t >= (s.level.stops?.[s.rider.stopIndex]?.calm || 0) && !(s.pieces || []).some(blocksClear) && !(s.counts || []).some((c) => c.state === 'active')) {
      s.score = onStopClear(s.score, s.boss ? 0 : s.director.timeLeft, s.player.oil); // claude: boss clock is nominal
      s.phase = 'clearing';
      s.clearT = CLEAR_TIME;
      s.slowmo = CLEAR_SLOWMO;
      events.push({ type: 'stopClear', timeLeft: s.director.timeLeft });
      if (s.level.stops?.[s.rider.stopIndex]?.keepLamp === 'clean' && !s.innocentShot) s.lampKept = true; // E4: chapel, none of the three shot
      gradeEnd(s, events, false);
    } else if (!s.boss && !waiting && stopTimedOut(s.director)) {
      s.player = { ...s.player, oil: Math.max(0, s.player.oil - TIMEOUT_PENALTY) };
      for (const e of s.enemies) {
        events.push({ type: 'dispel', id: e.id });
        s.director = onEnemyRemoved(s.director, e.id);
      }
      s.enemies = [];
      s.director = { ...s.director, pending: [] };
      s.pieces = [];
      s.counts = [];
      s.phase = 'clearing';
      s.clearT = CLEAR_TIME_TIMEOUT;
      events.push({ type: 'timeout' });
      gradeEnd(s, events, true);
    }
  }

  // Moths still to come when their stop cleared arrive on the way to the next one.
  if (s.phase !== 'stop' && s.director.pending.length) {
    const res = updateDirector(s.director, simDt);
    s.director = { ...res.director, timeLeft: s.director.timeLeft };
    for (const def of res.spawnNow) {
      spawnFromDef(s, def);
      events.push({ type: 'spawn', id: def.id, enemyType: def.type });
    }
  }

  // 8. Clearing: roll on to the next stop.
  if (s.phase === 'clearing') {
    s.clearT -= step;
    if (s.clearT <= 0) {
      s.rider = releaseRider(s.rider);
      s.phase = 'riding';
      s.zones = [];
      s.braziers = [];
      s.pieces = [];
      s.projectiles = s.projectiles.filter((p) => p.item !== 'find'); // left behind
      s.clearT = 0;
    }
  }

  updateChase(s, simDt, events);

  // 9. Enemies.
  if (s.enemies.length > 0) {
    const pp = playerPos(s);
    const layout = s.level.layout || { floor: s.level.points }; // the track is the floor (mine climbs)
    const world = {
      floorAt: (x, z) => floorAt(layout, x, z),
      crawlH: layout.ceiling || 0,
      roofPull: layout.ceiling > 0 ? (x, z) => pullToTrack(layout, x, z, 1.6) : null, // under the arch, not in the rock
      steer: (pos, to, speed, dt) => steer(layout, pos, to, speed, dt),
      playerPos: pp,
      inView: (p) => inView(input && input.view, pp, p),
      // P4: the picture minus 5 degrees at each edge; only when the caller gives a view (no view = no rule, as in the old tests)
      slots: input && input.view ? { n: s.enemies.filter(isBusy).length, taken: new Set(s.enemies.filter(isBusy).map((e) => e.slot)) } : null,
      strike: input && input.view ? strikeView(s, pp, input.view) : null, // B5
      inFront: !(input && input.view) ? null : (p) => inView({ ...input.view, half: Math.max(0.05, input.view.half - 0.087) }, pp, p),
      front: input && input.view ? input.view.fwd : null,
      isLit: (p) => isLit(p, litContext(s)),
      guttering: isGuttering(s.player),
      exposed: isExposed(s.player),
      rng: s.rng,
    };
    const kept = [];
    let ward = wardOf(s.enemies), lost = null;
    world.lamps = s.enemies.filter(lampLit).map((e) => e.pos);
    for (let e of s.enemies) {
      if (!e.alive || e.chaser) { // chasers are moved by updateChase
        kept.push(e);
        continue;
      }
      const pace = (s.hard ? HARD.enemyTime : s.easy ? EASY.enemyTime : 1) * (hidden ? 0.25 : 1); // groping
      e = releasePrey(e, ward);
      const res = updateEnemy(e, simDt * pace, preyWorld(e, ward, world));
      const struck = strikeWard(e, ward, res.events);
      if (struck.lost) { lost = ward.id; ward = null; }
      for (const ev of struck.events) {
        if (hidden && (ev.type === 'claw' || ev.type === 'mothHit' || ev.type === 'spit')) continue; // swung at nothing
        if (ev.type === 'claw' && lampAt(e.pos, world.lamps)) continue; // B9: nobody strikes from inside his light
        events.push(ev);
        if (ev.type === 'escortLost') applyDamage(s, ev.dmg, ev.id);
        else if (ev.type === 'lampReady') lampSaved(s, e, events);
        else if (ev.type === 'lampTurn') {
          kept.push(spawnEnemy(e.id + '-dark', 'hollow', { pos: [...e.pos], groundY: e.def.groundY }));
          events.push({ type: 'spawn', id: e.id + '-dark', enemyType: 'hollow' });
        }
        if (ev.type === 'claw' || ev.type === 'mothHit') {
          // a grab keeps its price (12-14) in chapters that soften the common blow
          const keep = e.type === 'grabber' ? Math.max(1, 0.9 / (s.level.dmgScale ?? 1)) : 1;
          if (applyDamage(s, (ev.dmg || 0) * keep, ev.id)) {
            events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id });
            if (e.type === 'grabber' && s.player.buck > 0) { s.player = { ...s.player, buck: 0, weapon: 'revolver', ammo: 6 }; events.push({ type: 'shellsRipped' }); } // P7: the grab takes the special shells
          }
        } else if (ev.type === 'spit') {
          s.projectiles = s.projectiles.concat([makeSpit(s.nextId++, ev.from, playerPos(s))]);
        }
      }
      if (res.enemy.alive) kept.push(res.enemy);
      else removeEnemy(s, res.enemy.id);
    }
    if (lost) lampOut(s, lost, 'them', events);
    s.enemies = separate(lost ? kept.map((x) => (x.id === lost ? { ...x, state: 'snuffed', t: 0 } : x)) : kept, // nobody stands inside anybody
      { dt: simDt, player: pp, free: (x, z) => isFree(layout, x, z, 0.3) });
  }

  // 9b. Boss (claude integration).
  if (s.boss && s.boss.alive && s.phase === 'stop') {
    const pp = playerPos(s);
    const r = updateBoss(s.boss, simDt, { playerPos: pp, exposed: isExposed(s.player), rng: s.rng });
    s.boss = r.boss;
    for (const ev of r.events) {
      events.push(ev);
      if (ev.type === 'bossSweep' && ev.hit) {
        if (applyDamage(s, ev.dmg || 0, 'boss')) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: 'boss' });
      } else if (ev.type === 'bossSummon') {
        for (let k = 0; k < (ev.count || 0); k++) {
          const ang = (k / Math.max(1, ev.count) - 0.5) * 2.4 + (s.rng() - 0.5) * 0.3;
          const dx = pp[0] - s.boss.pos[0], dz = pp[2] - s.boss.pos[2];
          const base = Math.atan2(dx, dz);
          const r0 = 3 + s.rng() * 2;
          const pos = [s.boss.pos[0] + Math.sin(base + ang) * r0, s.boss.pos[1], s.boss.pos[2] + Math.cos(base + ang) * r0];
          const id = `boss-${s.nextId++}`;
          spawnFromDef(s, { id, type: 'hollow', pos, delay: 0, groundY: s.boss.pos[1] });
          events.push({ type: 'spawn', id, enemyType: 'hollow' });
        }
      } else if (ev.type === 'bossSpit') {
        const from = (ev.from && ev.from[0] !== undefined && typeof ev.from[0] === 'number') ? ev.from : (ev.from && ev.from[0]) || [s.boss.pos[0], s.boss.pos[1] + 3.5, s.boss.pos[2]];
        for (let k = 0; k < (ev.count || 0); k++) {
          const f = [from[0] + (s.rng() - 0.5) * 2, from[1] + (s.rng() - 0.5), from[2]];
          s.projectiles = s.projectiles.concat([makeSpit(s.nextId++, f, pp)]);
        }
      } else if (ev.type === 'bossDrain') {
        s.player = { ...s.player, oil: Math.max(0, s.player.oil - (ev.amount || 0)) };
      } else if (ev.type === 'bossSnuff') {
        s.zones = []; s.braziers = [];
      } else if (ev.type === 'bossDead') {
        for (const e of s.enemies) events.push({ type: 'dispel', id: e.id });
        s.enemies = [];
        s.projectiles = s.projectiles.filter((p) => p.kind !== 'spit');
      }
    }
    if (s.weak && s.boss.alive && !s.boss.dying && s.boss.state !== 'rising') {
      const w = updateWeak(s.weak, simDt, s.boss.hearts.filter((h) => h.hp > 0).map((h) => h.id));
      s.weak = w.weak;
      events.push(...w.events);
    }
  }

  // 10. Projectiles.
  if (s.projectiles.length > 0) {
    const res = updateProjectiles(s.projectiles, simDt, playerPos(s), isExposed(s.player));
    s.projectiles = res.list;
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'spitHit' && applyDamage(s, ev.dmg || 0, ev.id)) {
        events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id });
      }
    }
  }

  // 11. Weather (outdoor stops only).
  if (s.level.outdoor) {
    const w = updateWeather(s.weather, simDt, s.rng);
    s.weather = w.weather;
    if (w.struck) events.push({ type: 'lightning' });
  }

  // 12. The lantern went out for darkDeathTime.
  if (s.player.dead && s.phase !== 'dead') {
    s.phase = 'dead';
    events.push({ type: 'playerDead' });
  }

  { const ph = events.filter((e) => e.type === 'playerHit').pop(); if (ph) { const en = (g.enemies || []).find((x) => x.id === ph.by); s.lastKiller = { by: ph.by, type: en ? en.type : null }; } }
  if (events.some((e) => e.type === 'playerHit')) { const r = streakHit(s.streak || makeStreak()); s.streak = r.streak; events.push(...r.events); }
  comboEvents(g, s, events);
  return { game: s, events };
}

// ---------------------------------------------------------------------------
// shooting
// ---------------------------------------------------------------------------

/**
 * fire(g, hit) → { game, events }
 * hit: {kind:'enemy', id, zone} | {kind:'projectile', id} | {kind:'brazier', id} |
 *      {kind:'heart', id} | null
 * Assumption: {kind:'heart'} is resolved by the boss module (src/core/boss.js)
 * before this call; a heart hit is passed through as a plain event here.
 */
// aim = {point, dir}: where the shot struck and which way it flew, copied onto hurt/killed for the recoil
export function fire(g, hit, aim) {
  const r = shot(g, hit, aim);
  if (g) comboEvents(g, r.game, r.events);
  return r;
}

function shot(g, hit, aim) {
  const events = [];
  if (!g) return { game: g, events };

  const s = { ...g };

  // canShoot() already returns false while dead, so no separate phase gate.
  if (!canShoot(s.player)) {
    if (s.player.ammo === 0 && isExposed(s.player)) events.push({ type: 'dryFire' });
    return { game: s, events };
  }

  s.player = shoot(s.player);
  if (s.player.shut) s.player = { ...s.player, breath: 0 }; // a shot from the black gives you away
  s.score = onShot(s.score);
  events.push({ type: 'shot' });

  if (!hit) {
    s.score = onMiss(s.score);
    events.push({ type: 'miss' });
    return { game: s, events };
  }

  if (hit.kind === 'enemy') {
    let idx = -1;
    for (let i = 0; i < s.enemies.length; i++) {
      if (s.enemies[i].id === hit.id && s.enemies[i].alive) { idx = i; break; }
    }
    if (idx < 0) {
      s.score = onMiss(s.score);
      events.push({ type: 'miss' });
      return { game: s, events };
    }
    const e = s.enemies[idx];
    const res = hitEnemy(e, hit.zone, s.rng);
    if (e.state === 'windup' && ['hollow', 'lurker', 'shade', 'foreman'].includes(e.type) && res.events.length) {
      const pp = playerPos(s);
      const dx = e.pos[0] - pp[0], dz = e.pos[2] - pp[2], dl = Math.hypot(dx, dz) || 1;
      if (res.enemy.alive) {
        res.enemy = { ...res.enemy, pos: [e.pos[0] + dx / dl * WINDUP_PUSH, e.pos[1], e.pos[2] + dz / dl * WINDUP_PUSH] };
        res.events.push({ type: 'windupBreak', id: e.id, pos: [...res.enemy.pos] });
      } else if (hit.zone === 'head') {
        res.events.push({ type: 'windupKill', id: e.id, pos: [...e.pos] });
        s.slowmo = WINDUP_SLOW; s.slowF = WINDUP_SLOW_FACTOR;
      }
    }
    if (e.crawl && res.events.some((x) => x.type === 'killed') && shootCrawl(e.crawl).events.length) { // shot off the roof: the best shot there is
      s.score = { ...s.score, score: s.score.score + 50 };
      res.events.push({ type: 'crawlKill', id: e.id, bonus: 50, pos: [...e.pos] });
    }
    s.enemies = s.enemies.map((x) => (x.id === e.id ? res.enemy : x)); // claude fix: keep the damaged enemy
    s.score = onHit(s.score);
    for (let ev of res.events) {
      if (aim && (ev.type === 'hurt' || ev.type === 'killed')) {
        ev = { ...ev, zone: hit.zone === 'head' ? 'head' : 'body', point: [...aim.point], dir: [...aim.dir] };
      }
      events.push(ev);
      if (ev.type === 'duelFoul' && applyDamage(s, ev.dmg, ev.id)) events.push({ type: 'playerHit', dmg: Math.round(s.lastHit), by: ev.id });
      if (ev.type === 'killed') {
        if (ev.drop > 0 && events.some((x) => x.type === 'killed' && x !== ev)) ev = { ...ev, sure: true }; // two with one shot
        applyKill(s, ev, e.type);
        removeEnemy(s, ev.id);
      } else if (ev.type === 'innocentHit') {
        s.score = onInnocent(s.score);
        s.innocentShot = true; // E4
        s.player = { ...s.player, oil: Math.max(0, s.player.oil - INNOCENT_OIL) };
        lampOut(s, e.id, 'you', events);
      }
    }
    return { game: s, events };
  }

  if (hit.kind === 'projectile') {
    const res = shootProjectile(s.projectiles, hit.id);
    s.projectiles = res.list;
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'crate') {
        giveGun(s, ev.gun, CRATE_ROUNDS, events);
        s.score = onPickup(s.score);
      }
      if (ev.type === 'find') {
        if (!String(ev.id).startsWith('pickup-')) { s.finds = (s.finds || 0) + 1; s.secretsDone = [...(s.secretsDone || []), ev.id]; } // a pickup is not a find
        s.score = onHit(onPickup(s.score));
        if (ev.reward === 'oil') s.player = addOil(s.player, FIND_OIL);
        else if (ev.reward === 'ammo' && String(ev.id).startsWith('pickup-')) giveGun(s, 'scattergun', CRATE_ROUNDS, events);
        else if (ev.reward === 'ammo') addRounds(s, FIND_SHELLS, events, 'looseRounds');
        else if (ev.reward === 'lever') giveGun(s, 'lever', CRATE_ROUNDS, events);
        else if (ev.reward === 'score') s.score = { ...s.score, score: s.score.score + FIND_PTS };
      }
      if (ev.type === 'oil') {
        s.player = addOil(s.player, ev.amount);
        s.score = onPickup(s.score);
        s.score = onHit(s.score);
      }
    }
    return { game: s, events };
  }

  if (hit.kind === 'heart' && s.boss) {
    const h = s.boss.hearts.find((x) => x.id === hit.id);
    if (!h) { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    // claude: she is huge; the lantern reaches her wax 6 m beyond its radius
    const ctx = litContext(s);
    const lit = isLit(heartWorldPos(s.boss, h, playerPos(s)), { ...ctx, radius: ctx.radius > 0 ? ctx.radius + 6 : 0 });
    const wk = lit && s.weak ? hitWeak(s.weak, hit.id) : null;
    const r = hitHeart(s.boss, hit.id, lit, !!(wk && wk.hit));
    s.boss = r.boss;
    s.score = onHit(s.score);
    // an open weak point takes double; the whole chain in order staggers her
    if (lit && s.weak) {
      const w = wk;
      if (w.hit) {
        s.weak = w.weak;
        const again = hitHeart(s.boss, hit.id, lit, true);
        s.boss = again.boss;
        r.events.push(...again.events, ...w.events);
        if (w.events.some((x) => x.type === 'weakDone') && !s.boss.dying) {
          s.boss = { ...s.boss, state: 'recover', t: 0, windup: 0, attack: null };
          s.score = { ...s.score, score: s.score.score + WEAK_PTS };
          r.events.push({ type: 'bossStagger' });
        }
      }
    }
    for (const ev of r.events) {
      events.push(ev);
      if (ev.type === 'heartBroken') { s.score = onKill(s.score, s.t, 'boss'); s.hitstop = 0.15; }
    }
    return { game: s, events };
  }

  if (hit.kind === 'pursuer') {
    if (!s.pursuer) { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    const res = hitPursuer(s.pursuer, hit.zone === 'body' ? 'body' : Number(hit.zone));
    s.pursuer = res.pursuer;
    s.score = res.events.some((e) => e.type === 'pursuerHurt') ? onHit(s.score) : onMiss(s.score);
    events.push(...res.events);
    return { game: s, events };
  }

  if (hit.kind === 'switch') { // A3: the points lever, on the ride up to the table and while the cart rolls past it
    const at = s.level.fork?.at;
    const here = at !== undefined && s.rider.stopIndex === at;
    if (!here || s.route === 'side') { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    s.route = 'side';
    s.score = onHit(s.score);
    events.push({ type: 'switch' });
    return { game: s, events };
  }

  if (hit.kind === 'brake') {
    if (!s.runaway) { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    const res = hitBrake(s.runaway);
    s.runaway = res.runaway;
    s.score = onHit(s.score);
    events.push({ type: 'brakeHit', hits: s.runaway.hits, need: s.runaway.need }, ...res.events);
    return { game: s, events };
  }

  if (hit.kind === 'countdown') {
    const c = (s.counts || []).find((x) => x.id === hit.id);
    const res = c ? hitCountdown(c) : { events: [] };
    if (!res.events.length) { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    s.counts = s.counts.map((x) => (x.id === hit.id ? res.countdown : x));
    s.score = onHit(s.score);
    if (res.events.some((e) => e.type === 'countSave') && c.kind === 'rescue') s.lampKept = true; // E4
    if (res.events.some((e) => e.type === 'countSave') && c.reward > 0) s.player = { ...s.player, oil: Math.min(100, s.player.oil + c.reward) };
    events.push(...res.events);
    return { game: s, events };
  }

  if (hit.kind === 'piece') {
    const p = (s.pieces || []).find((x) => x.id === hit.id);
    const res = p ? shootEvent(p) : { events: [] };
    if (!res.events.length) { s.score = onMiss(s.score); events.push({ type: 'miss' }); return { game: s, events }; }
    s.pieces = s.pieces.map((x) => (x.id === hit.id ? res.event : x));
    for (const burst of res.events.filter((e) => e.type === 'barrelBurst')) { // P4b: a burst fuel barrel takes its barricade with it
      let blasted = false;
      s.pieces = s.pieces.map((x) => { const b = fuelBlast(x, burst.id); if (b.events.length) blasted = true; res.events.push(...b.events); return b.event; });
      if (blasted) { // everything within 3.5 m of the barrel dies: the ones climbing over the barricade
        const doomed = s.enemies.filter((e) => e.alive && Math.hypot(e.pos[0] - burst.pos[0], e.pos[2] - burst.pos[2]) <= 3.5);
        for (const e of doomed) { const k = { type: 'killed', id: e.id, headshot: false, pos: [...e.pos], drop: 0, blast: true }; applyKill(s, k, e.type); removeEnemy(s, e.id); res.events.push(k); }
        res.events.push({ type: 'blast', count: doomed.length, pos: [...burst.pos] });
      }
    }
    s.score = onHit(s.score);
    const rung = res.events.find((e) => e.type === 'bellRung');
    if (rung) rung.pts = BELL_PTS * s.score.combo;
    s.score = { ...s.score, score: s.score.score + (rung ? rung.pts : PIECE_PTS) };
    events.push(...res.events);
    for (const ev of res.events) if (ev.type === 'setSuccess') perfectFall(s, ev, events);
    return { game: s, events };
  }

  if (hit.kind === 'brazier') {
    let idx = -1;
    for (let i = 0; i < s.braziers.length; i++) {
      if (s.braziers[i].id === hit.id) { idx = i; break; }
    }
    if (idx < 0) {
      s.score = onMiss(s.score);
      events.push({ type: 'miss' });
      return { game: s, events };
    }
    const b = s.braziers[idx];
    s.braziers = s.braziers.filter((_, i) => i !== idx);
    s.zones = s.zones.concat([
      { id: b.id, center: [b.center[0], b.center[1], b.center[2]], radius: b.radius || 0 },
    ]);
    s.player = addOil(s.player, BRAZIER_OIL);
    s.score = { ...s.score, score: s.score.score + BRAZIER_PTS };
    events.push({ type: 'brazierLit', id: b.id });
    return { game: s, events };
  }

  if (hit.kind === 'heart') {
    events.push({ type: 'heartHit', id: hit.id });
    return { game: s, events };
  }

  // Unknown hit kind: the shot found nothing.
  s.score = onMiss(s.score);
  events.push({ type: 'miss' });
  return { game: s, events };
}

// B3: a long gun's trigger on a crate (or loose shells) takes it: no round spent, and what it gave is kept.
const givesGun = (g, h) => h?.kind === 'projectile' && g.projectiles.some((p) => p.id === h.id && (p.crate || p.find?.kind === 'ammo'));
function takeWith(g, hit, mark, cooldown) {
  const p = g.player, r = fire({ ...g, player: { ...p, ammo: 6, cooldown: 0 } }, hit);
  return { game: { ...r.game, player: { ...r.game.player, ammo: p.ammo, cooldown } }, events: r.events.map((e) => (e.type === 'shot' ? { ...e, [mark]: true } : e)) };
}

// claude: buckshot. One trigger pull, several pellet hits (from main.js's spread raycasts).
// Each enemy struck takes 2 hits; uses buck (no reload), never the revolver's rounds.
export function fireSpread(g, hits, aims = []) {
  const p = g.player;
  const first = hits.findIndex(Boolean);
  if (!(p.buck > 0)) return fire(g, hits[first] || null, aims[first]);
  if (p.dead || p.duck > 0 || p.cooldown > 0) return { game: g, events: [] };
  const box = hits.find((h) => givesGun(g, h)); // a stray pellet on a crate does not steal a shot meant for an enemy
  if (box && (givesGun(g, hits[0]) || !hits.some((h) => h?.kind === 'enemy'))) return takeWith(g, box, 'buck', 0.35);
  let s = { ...g, player: { ...p, buck: p.buck - 1, cooldown: 0.35 } };
  const events = [{ type: 'shot', buck: true }];
  const seen = new Set();
  let struck = 0;
  for (const [n, h] of hits.entries()) {
    if (!h || givesGun(g, h)) continue;
    const key = h.kind + ':' + h.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const times = h.kind === 'enemy' ? 2 : 1;
    for (let k = 0; k < times; k++) {
      if (h.kind === 'enemy' && !s.enemies.some((e) => e.id === h.id && e.alive)) break;
      const keep = s.player;
      const r = fire({ ...s, player: { ...keep, ammo: 6, cooldown: 0, duck: 0 } }, h, aims[n]);
      s = { ...r.game, player: { ...keep, oil: r.game.player.oil, buck: keep.buck } };
      for (const ev of r.events) if (ev.type !== 'shot' && ev.type !== 'miss') events.push(ev);
      struck++;
    }
  }
  if (!struck) { s.score = onMiss(s.score); events.push({ type: 'miss' }); comboEvents(g, s, events); }
  gunSpent(s, 'scattergun', events);
  return { game: s, events };
}

// Lever rifle: slow, one round, goes through the target and the next (each enemy struck takes 2 hits). Uses lever rounds only.
export function fireLever(g, hit, aim) {
  const p = g.player;
  if (!(p.lever > 0)) return fire(g, [hit].flat()[0] || null, aim);
  if (p.dead || p.duck > 0 || p.cooldown > 0) return { game: g, events: [] };
  if (givesGun(g, [hit].flat()[0])) return takeWith(g, [hit].flat()[0], 'lever', 0.7);
  let s = { ...g, player: { ...p, lever: p.lever - 1, cooldown: 0.7 } };
  const events = [{ type: 'shot', lever: true }];
  let struck = 0;
  const seen = new Set();
  for (const h of [hit].flat()) { // B3: the round goes through everything standing in its line
    if (!h || seen.has(h.id)) continue;
    seen.add(h.id);
    const times = h.kind === 'enemy' ? 2 : 1;
    for (let k = 0; k < times; k++) {
      if (h.kind === 'enemy' && !s.enemies.some((e) => e.id === h.id && e.alive)) break;
      const keep = s.player;
      const r = fire({ ...s, player: { ...keep, ammo: 6, cooldown: 0, duck: 0 } }, h, aim);
      s = { ...r.game, player: { ...keep, oil: r.game.player.oil } };
      for (const ev of r.events) if (ev.type !== 'shot' && ev.type !== 'miss') events.push(ev);
      struck++;
    }
  }
  if (!struck) { s.score = onMiss(s.score); events.push({ type: 'miss' }); comboEvents(g, s, events); }
  gunSpent(s, 'lever', events);
  return { game: s, events };
}
