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

import { mulberry32 } from './rng.js';
import { add, dist } from './vec.js';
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
import { spawnEnemy, updateEnemy, hitEnemy, burnEnemy } from './enemies.js';
import { makeBoss, updateBoss, hitHeart, heartWorldPos } from './boss.js';
import { makeSpit, makeDrop, updateProjectiles, shootProjectile } from './projectiles.js';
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

/** Camera / eye height above the rail, in metres. */
export const EYE_HEIGHT = 1.6;
/** Lantern offset from the eye position (left hand, slightly low and forward). */
const LANTERN_OFFSET = [-0.35, -0.25, 0];
/** 70 ms of hit-stop on every kill (Feel section). */
const HITSTOP = 0.07;
/** Oil penalty for letting a stop clock run out ("the dark follows"). */
const TIMEOUT_PENALTY = 15;
/** Oil granted for lighting a brazier. */
const BRAZIER_OIL = 5;
/** Points for lighting a brazier (no score.js helper exists for this one). */
const BRAZIER_PTS = 100;
/** Oil cost of shooting a Lamplighter (applied on top of the -2000 points). */
const INNOCENT_OIL = 15;
/** Slow-motion factor while a stop-clear flourish plays. */
const SLOWMO_FACTOR = 0.3;
/** Seconds of 'clearing' after a stop is cleared / times out. */
const CLEAR_TIME = 1.6;
const CLEAR_TIME_TIMEOUT = 1.0;
/** Slow-motion duration after a stop is cleared. */
const CLEAR_SLOWMO = 0.6;

// ---------------------------------------------------------------------------
// positions
// ---------------------------------------------------------------------------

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
  return {
    lanternPos: lanternPos(g),
    radius: lightRadius(g.player),
    // claude: a Foreman's unbroken lamp is a lit zone around him
    zones: g.enemies && g.enemies.some((e) => e.type === 'foreman' && e.alive && !e.lampBroken)
      ? g.zones.concat(g.enemies.filter((e) => e.type === 'foreman' && e.alive && !e.lampBroken)
        .map((e) => ({ id: 'fl-' + e.id, center: [e.pos[0], e.pos[1] + 1.6, e.pos[2]], radius: 5 })))
      : g.zones,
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
  const rail = makeRail(level.points, level.stops, level.speed);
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
    zones: [],
    braziers: [],
    weather: makeWeather(rng),
    score: makeScore(),
    nextId: 1,
    boss: null,
    hard: !!opts.hard,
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

/** Apply an enemy 'killed' event: score, hit-stop, oil drop, director bookkeeping. */
function applyKill(s, ev, type) {
  s.score = onKill(s.score, s.t, killKind(type, ev.headshot));
  s.hitstop = HITSTOP;
  if (ev.drop > 0) {
    s.projectiles = s.projectiles.concat([
      makeDrop(s.nextId++, [ev.pos[0], ev.pos[1] + 1.0, ev.pos[2]], ev.drop),
    ]);
  }
  // claude: a tin of buckshot: always from foremen, often from wailers, rarely from the rest
  const shellChance = type === 'foreman' ? 1 : type === 'wailer' ? 0.5 : 0.04;
  if (s.rng() < shellChance) {
    s.projectiles = s.projectiles.concat([makeDrop(s.nextId++, [ev.pos[0] + 0.5, ev.pos[1] + 1.3, ev.pos[2]], 0, 'shells')]);
  }
  s.director = onEnemyRemoved(s.director, ev.id);
}

/** Claw / moth damage. Returns true only if the oil actually went down. */
function applyDamage(s, amount, id) {
  if (s.player.dead) return false;
  const before = s.player.oil;
  s.player = damage(s.player, s.hard ? amount * HARD.dmg : s.easy ? amount * EASY.dmg : amount);
  if (!(s.player.oil < before)) return false;
  s.score = onDamage(s.score);
  return true;
}

/** Spawn one wave def as an enemy record. */
function spawnFromDef(s, def) {
  s.enemies = s.enemies.concat([spawnEnemy(def.id, def.type, def)]);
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
    simDt = step * SLOWMO_FACTOR;
  }

  const s = { ...g, t: g.t + simDt, slowmo };
  const duck = !!(input && input.duck);

  // 4. Flare: spend oil, double the radius, burn everything nearby.
  if (input && input.flare && canFlare(s.player)) {
    s.player = flare(s.player);
    const pp = playerPos(s);
    const reach = lightRadius(s.player) * 2;
    const kept = [];
    for (const e of s.enemies) {
      if (!e.alive || dist(e.pos, pp) > reach) {
        kept.push(e);
        continue;
      }
      const res = burnEnemy(e, pp);
      for (const ev of res.events) {
        events.push(ev);
        if (ev.type === 'killed') {
          applyKill(s, ev, e.type);
          removeEnemy(s, ev.id);
        }
      }
      if (res.enemy.alive) kept.push(res.enemy);
      else removeEnemy(s, e.id);
    }
    s.enemies = kept;
    events.push({ type: 'flare' });
  }

  // 5. Player (duck easing, reload, oil burn, darkness clock).
  s.player = updatePlayer(s.player, simDt, { duck });
  if (s.hard && !s.player.dead) s.player = { ...s.player, oil: Math.max(0, s.player.oil - HARD.extraBurn * simDt) };
  if (s.easy && !s.player.dead && s.player.oil > 0) s.player = { ...s.player, oil: Math.min(100, s.player.oil + EASY.burnRefund * simDt) };

  // 6. Rider / phase machine.
  if (s.phase === 'riding') {
    s.rider = updateRider(s.rider, s.rail, simDt);
    if (s.rider.state === 'stopped') {
      const index = s.rider.stopIndex;
      const stop = (s.level.stops && s.level.stops[index]) || null;
      s.director = startStop(s.director, index);
      s.braziers = (stop && stop.braziers) ? stop.braziers.map((b) => ({
        id: b.id,
        center: [b.center[0], b.center[1], b.center[2]],
        radius: b.radius || 0,
      })) : [];
      s.phase = 'stop';
      if (stop && stop.boss) s.boss = makeBoss(stop.boss.pos, s.rng); // claude: boss stop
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
    for (const def of res.spawnNow) {
      spawnFromDef(s, def);
      events.push({ type: 'spawn', id: def.id, enemyType: def.type });
    }
    const bossAlive = !!(s.boss && s.boss.alive);
    if (!bossAlive && stopCleared(s.director)) {
      s.score = onStopClear(s.score, s.boss ? 0 : s.director.timeLeft, s.player.oil); // claude: boss clock is nominal
      s.phase = 'clearing';
      s.clearT = CLEAR_TIME;
      s.slowmo = CLEAR_SLOWMO;
      events.push({ type: 'stopClear', timeLeft: s.director.timeLeft });
    } else if (!s.boss && stopTimedOut(s.director)) {
      s.player = { ...s.player, oil: Math.max(0, s.player.oil - TIMEOUT_PENALTY) };
      for (const e of s.enemies) {
        events.push({ type: 'dispel', id: e.id });
        s.director = onEnemyRemoved(s.director, e.id);
      }
      s.enemies = [];
      s.phase = 'clearing';
      s.clearT = CLEAR_TIME_TIMEOUT;
      events.push({ type: 'timeout' });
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
      s.clearT = 0;
    }
  }

  // 9. Enemies.
  if (s.enemies.length > 0) {
    const pp = playerPos(s);
    const world = {
      playerPos: pp,
      isLit: (p) => isLit(p, litContext(s)),
      guttering: isGuttering(s.player),
      exposed: isExposed(s.player),
      rng: s.rng,
    };
    const kept = [];
    for (const e of s.enemies) {
      if (!e.alive) {
        kept.push(e);
        continue;
      }
      const res = updateEnemy(e, s.hard ? simDt * HARD.enemyTime : s.easy ? simDt * EASY.enemyTime : simDt, world);
      for (const ev of res.events) {
        events.push(ev);
        if (ev.type === 'claw' || ev.type === 'mothHit') {
          if (applyDamage(s, ev.dmg || 0, ev.id)) {
            events.push({ type: 'playerHit', dmg: ev.dmg || 0, by: ev.id });
          }
        } else if (ev.type === 'spit') {
          s.projectiles = s.projectiles.concat([makeSpit(s.nextId++, ev.from, playerPos(s))]);
        }
      }
      if (res.enemy.alive) kept.push(res.enemy);
      else removeEnemy(s, res.enemy.id);
    }
    s.enemies = kept;
  }

  // 9b. Boss (claude integration).
  if (s.boss && s.boss.alive && s.phase === 'stop') {
    const pp = playerPos(s);
    const r = updateBoss(s.boss, simDt, { playerPos: pp, exposed: isExposed(s.player), rng: s.rng });
    s.boss = r.boss;
    for (const ev of r.events) {
      events.push(ev);
      if (ev.type === 'bossSweep' && ev.hit) {
        if (applyDamage(s, ev.dmg || 0, 'boss')) events.push({ type: 'playerHit', dmg: ev.dmg || 0, by: 'boss' });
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
  }

  // 10. Projectiles.
  if (s.projectiles.length > 0) {
    const res = updateProjectiles(s.projectiles, simDt, playerPos(s), isExposed(s.player));
    s.projectiles = res.list;
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'spitHit' && applyDamage(s, ev.dmg || 0, ev.id)) {
        events.push({ type: 'playerHit', dmg: ev.dmg || 0, by: ev.id });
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
export function fire(g, hit) {
  const events = [];
  if (!g) return { game: g, events };

  const s = { ...g };

  // canShoot() already returns false while dead, so no separate phase gate.
  if (!canShoot(s.player)) {
    if (s.player.ammo === 0 && isExposed(s.player)) events.push({ type: 'dryFire' });
    return { game: s, events };
  }

  s.player = shoot(s.player);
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
    s.enemies = s.enemies.map((x) => (x.id === e.id ? res.enemy : x)); // claude fix: keep the damaged enemy
    s.score = onHit(s.score);
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'killed') {
        applyKill(s, ev, e.type);
        removeEnemy(s, ev.id);
      } else if (ev.type === 'innocentHit') {
        s.score = onInnocent(s.score);
        s.player = { ...s.player, oil: Math.max(0, s.player.oil - INNOCENT_OIL) };
        removeEnemy(s, e.id);
      }
    }
    return { game: s, events };
  }

  if (hit.kind === 'projectile') {
    const res = shootProjectile(s.projectiles, hit.id);
    s.projectiles = res.list;
    for (const ev of res.events) {
      events.push(ev);
      if (ev.type === 'shells') {
        s.player = { ...s.player, buck: (s.player.buck || 0) + ev.amount };
        s.score = onPickup(s.score);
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
    const r = hitHeart(s.boss, hit.id, lit);
    s.boss = r.boss;
    s.score = onHit(s.score);
    for (const ev of r.events) {
      events.push(ev);
      if (ev.type === 'heartBroken') { s.score = onKill(s.score, s.t, 'boss'); s.hitstop = 0.15; }
    }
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

// claude: buckshot. One trigger pull, several pellet hits (from main.js's spread raycasts).
// Each enemy struck takes 2 hits; uses buck (no reload), never the revolver's rounds.
export function fireSpread(g, hits) {
  const p = g.player;
  if (!(p.buck > 0)) return fire(g, hits.find(Boolean) || null);
  if (p.dead || p.duck > 0 || p.cooldown > 0) return { game: g, events: [] };
  let s = { ...g, player: { ...p, buck: p.buck - 1, cooldown: 0.35 } };
  const events = [{ type: 'shot', buck: true }];
  const seen = new Set();
  let struck = 0;
  for (const h of hits) {
    if (!h) continue;
    const key = h.kind + ':' + h.id;
    if (seen.has(key)) continue;
    seen.add(key);
    const times = h.kind === 'enemy' ? 2 : 1;
    for (let k = 0; k < times; k++) {
      if (h.kind === 'enemy' && !s.enemies.some((e) => e.id === h.id && e.alive)) break;
      const keep = s.player;
      const r = fire({ ...s, player: { ...keep, ammo: 6, cooldown: 0, duck: 0 } }, h);
      s = { ...r.game, player: { ...keep, oil: r.game.player.oil, buck: keep.buck } };
      for (const ev of r.events) if (ev.type !== 'shot' && ev.type !== 'miss') events.push(ev);
      struck++;
    }
  }
  if (!struck) { s.score = onMiss(s.score); events.push({ type: 'miss' }); }
  return { game: s, events };
}
