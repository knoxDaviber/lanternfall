// FILE: src/core/enemies.js
// Pure enemy simulation for LANTERNFALL.
// No three.js, no DOM, no Math.random — every random draw comes from the rng
// passed in by the caller (rng() -> float in [0,1)).
// Every function returns NEW objects; inputs are never mutated.

import { add, sub, scale, norm, len, dist } from './vec.js';
import { CRAWL, makeCrawl, updateCrawl } from './crawl.js';
import { SLOTS, STRIKE, strikeSpot } from './strike.js';
import { updateDuel, hitDuel } from './quickdraw.js';
import { updateSprinter, hitSprinter } from './sprinter.js';
import { updateSnuffer, hitSnuffer } from './snuffer.js';
import { updateGiven, atGiftSpot, lampAt, skirt } from './lamplighter.js';

/** Time a non-lethal hit staggers an enemy for (spec: 0.3 s). */
const STAGGER_TIME = 0.3;
/** B6: Hollows run in: `far` m/s beyond FAR_M, `mid` from there to the lantern's glow (GLOW_M), `lit` inside it. */
export const HOLLOW_RUN = { far: 5, mid: 3.2, lit: 2.0, farM: 12, glowM: 6, weave: 1.1, weaveFrom: 4.5 };
/** Moths fly at 3 m/s and hit at 0.5 m (spec). */
const MOTH_SPEED = 3.0;
const MOTH_HIT_DIST = 0.5;
/** Sideways sine wobble: amplitude 0.6 m, phase from e.t and e.id. */
const MOTH_WOBBLE_AMP = 0.6;
const MOTH_WOBBLE_FREQ = 6.0;
/** Burn pushes a Hollow 2 m away from the player (spec). */
const BURN_PUSH = 2.0;
/** A wind-up begun out of sight takes this much longer; if never seen, its blow is halved. */
const UNSEEN_WINDUP = 1.5;
/** P4: melee enemies start a wind-up only inside the picture, at most MAX_FRONT at once; the rest wait WAIT_DIST out. Active when the world carries `slots`. */
const MELEE = new Set(['hollow', 'lurker', 'shade', 'foreman']);
// B5: with `strike` in the world ({view, eye}) they walk to one of three slots in the free part of the picture (core/strike.js)
const MAX_FRONT = 3;
const WAIT_DIST = 3.5;
export const isBusy = (e) => MELEE.has(e.type) && e.alive !== false && (e.state === 'windup' || e.state === 'recover');
/** A Wailer left idle beyond FAR_DIST for FAR_PATIENCE seconds creeps closer. */
const FAR_DIST = 15;
const FAR_PATIENCE = 6;
const FAR_SPEED = 1.2;
/** Waypoint arrival tolerance for the lamplighter's scripted path. */
const WAYPOINT_EPS = 0.05;
/** P4-12/P4-3: a resting Wailer slides this far to the side of its home spot, alternating sides each spit (never stands still). */
const PERCH_OFFSET = 2.5;
const PERCH_SPEED = 1.1;

/**
 * Exact type table from the spec. `reach`/`windup`/`recover` are ground melee
 * timings; wailers never move so they have no speed.
 */
export const ENEMY_TYPES = {
  hollow: { hp: 2, speed: 2.4, reach: 1.6, windup: 0.6, recover: 0.9, dmg: 10, drop: 0.7, dropSize: 10 },
  lurker: { hp: 1, speed: 4.0, reach: 1.6, windup: 0.6, recover: 0.7, dmg: 8, drop: 0.5, dropSize: 10 },
  wailer: { hp: 3, inhale: 1.0, rest: 4.5, drop: 1, dropSize: 25 },
  // hangs on the side of the cart and takes lamp oil, then drops off; shoot it or flare it first
  grabber: { hp: 2, windup: 3.5, dmg: 14, drop: 1, dropSize: 10 },
  duelist: { hp: 1, windup: 1.6, dmg: 14, drop: 1, dropSize: 15 }, // the standoff (quickdraw.js)
  moth: { hp: 1, speed: 3.0, dmg: 2, drop: 0, dropSize: 0 },
  lamplighter: { hp: 1, speed: 1.2, drop: 0, dropSize: 0 },
  // claude: the Foreman carries a lit lamp (a lit zone that slows nearby hollows); shoot the lamp and he rushes.
  // claude: the Shade: moves only in the dark, freezes in light, and can only be hurt while lit.
  shade: { hp: 3, speed: 3.2, reach: 1.5, windup: 0.6, recover: 0.8, dmg: 10, drop: 0.6, dropSize: 15 },
  sprinter: { hp: 2, dmg: 12, drop: 0.5, dropSize: 10 }, // sprinter.js
  snuffer: { hp: 1, drop: 0.6, dropSize: 12 }, // snuffer.js
  foreman: { hp: 10, speed: 0.9, reach: 1.9, windup: 0.8, recover: 1.0, dmg: 18, drop: 1, dropSize: 40, lampRadius: 5 },
};

/** Assumption: an unknown type falls back to the hollow table. */
export function typeDef(type) {
  return ENEMY_TYPES[type] || ENEMY_TYPES.hollow;
}

/** Stable per-enemy phase for the moth wobble (ids may be numbers or strings). */
function idPhase(id) {
  if (typeof id === 'number' && Number.isFinite(id)) return id * 1.37;
  const s = String(id == null ? '' : id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
  return h * 0.017;
}

/** Ground-plane speed multiplier: lit 0.55, dark 1.0, dark + guttering 1.5. */
function speedMul(lit, guttering) {
  if (lit) return 0.55;
  return guttering ? 1.5 : 1.0;
}

function hollowSpeed(n, playerPos, guttering) {
  const d = groundDist(n.pos, playerPos);
  if (d > HOLLOW_RUN.farM) return HOLLOW_RUN.far;
  if (n.lit && d <= HOLLOW_RUN.glowM) return HOLLOW_RUN.lit;
  return guttering ? HOLLOW_RUN.mid * 1.25 : HOLLOW_RUN.mid;
}

/** A point beside the player, swinging left and right: heading for it makes the walk zigzag. */
function weave(n, playerPos, t) {
  const side = lateral(norm([playerPos[0] - n.pos[0], 0, playerPos[2] - n.pos[2]]));
  const off = HOLLOW_RUN.weave * Math.min(3, groundDist(n.pos, playerPos) / 4) * Math.sin(t * 3.2 + idPhase(n.id));
  return add(playerPos, scale(side, off));
}

/** Horizontal (x/z) distance between two points. */
function groundDist(a, b) {
  const dx = a[0] - b[0];
  const dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dz * dz);
}

const d0 = (n, p) => groundDist(n.pos, p);

/** Unit vector perpendicular to `dir` on the horizontal plane ([0,0,0] if degenerate). */
function lateral(dir) {
  // cross(dir, up) with up = [0,1,0] -> [dir.z * 1 - 0, 0, -dir.x]
  const v = [dir[2], 0, -dir[0]];
  const l = len(v);
  return l > 1e-9 ? scale(v, 1 / l) : [1, 0, 0];
}

/** Track whether the player has had a chance to see this wind-up; returns its length. */
function watched(n, world, base) {
  const visible = world.inView ? world.inView(n.pos) : true;
  if (!n.windup) { n.long = !visible; n.seen = false; }
  n.seen = n.seen || visible;
  return n.long ? base * UNSEEN_WINDUP : base;
}

/** No far-off stalemates: an idle Wailer beyond reach shuffles in (mutates the fresh copy n). */
function creep(n, world, playerPos, dt) {
  if (groundDist(n.pos, playerPos) <= FAR_DIST) return;
  n.idle = (n.idle || 0) + dt;
  if (n.idle <= FAR_PATIENCE) return;
  const to = world.steer && world.steer(n.pos, playerPos, FAR_SPEED, dt);
  const step = to ? sub(to, n.pos) : scale(norm([playerPos[0] - n.pos[0], 0, playerPos[2] - n.pos[2]]), FAR_SPEED * dt);
  const gy = world.floorAt ? world.floorAt(n.pos[0] + step[0], n.pos[2] + step[2]) : null;
  n.pos = [n.pos[0] + step[0], gy == null ? n.pos[1] : gy, n.pos[2] + step[2]];
}

/**
 * Create an enemy record.
 * @param {number|string} id
 * @param {'hollow'|'lurker'|'wailer'|'moth'|'lamplighter'} type
 * @param {{pos:[number,number,number], path?:[[number,number,number]...], delay?:number}} def
 * @returns {{id,type,hp,pos,state,t,def,alive,lit,windup,wp}}
 */
const hashId = (id) => { let h = 7; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };

/** A lurker with a `crawl` starts on the roof (core/crawl.js); the crawl keeps its height above the floor. */
function crawlStep(e, dt, w) {
  const r = updateCrawl(e.crawl, dt, { target: w.playerPos, ceilingY: w.crawlH, maxAge: w.slots ? CRAWL.maxAge : Infinity });
  let c = r.crawl;
  if (w.roofPull && c.surface === 'ceiling') { const q = w.roofPull(c.pos[0], c.pos[2]); c = { ...c, pos: [q[0], c.pos[1], q[1]] }; }
  const gy = w.floorAt ? w.floorAt(c.pos[0], c.pos[2]) : 0;
  const n = { ...e, crawl: c, pos: [c.pos[0], gy + c.pos[1], c.pos[2]], t: e.t + dt };
  const events = r.events.map((ev) => ({ ...ev, id: e.id, pos: [...n.pos] }));
  if (c.state === 'leap') { // handed over: the usual lurker takes it from here
    n.crawl = null; n.pos[1] = gy; n.t = 0;
    if (c.stun > 0) n.state = 'recover'; // the flare left it stunned
  }
  return { enemy: n, events };
}

export function spawnEnemy(id, type, def) {
  const d = typeDef(type);
  let pos = (def && def.pos) ? [def.pos[0], def.pos[1], def.pos[2]] : [0, 0, 0];
  let path = def && def.path;
  if (def && def.entry) { path = [def.entry[1], pos]; pos = [...def.entry[0]]; } // in through a doorway first
  return {
    ...(type === 'lurker' && def && def.crawl ? { crawl: makeCrawl({ pos, seed: hashId(id) }) } : {}),
    id,
    type,
    hp: d.hp,
    pos,
    state: 'waiting',
    t: 0,
    def: {
      pos: [pos[0], pos[1], pos[2]],
      path: path ? path.map((p) => [p[0], p[1], p[2]]) : null,
      delay: def && typeof def.delay === 'number' ? def.delay : 0,
      groundY: def && typeof def.groundY === 'number' ? def.groundY : null, // claude: floor height at the stop
      // quickdraw / escort flags (quickdraw.js, escort.js)
      safe: !!def?.safe, tell: def?.tell, escort: !!def?.escort, prey: !!def?.prey, crate: def?.crate,
    },
    alive: true,
    lit: false,
    windup: 0,
    /** Index of the next lamplighter waypoint (unused by other types). */
    wp: 0,
  };
}

/**
 * Advance one enemy.
 * @param {object} e enemy record
 * @param {number} dt seconds
 * @param {{playerPos:[number,number,number], isLit:(p:[number,number,number])=>boolean,
 *          guttering:boolean, exposed:boolean, rng:()=>number}} world
 * @returns {{enemy:object, events:object[]}}
 */
export function updateEnemy(e, dt, world) {
  if (!e || !e.alive) return { enemy: e, events: [] };

  if (e.crawl) {
    if (!(world && world.crawlH > 0)) e = { ...e, crawl: null }; // no roof here
    else if (e.state === 'approach') return crawlStep(e, dt, world);
  }
  if (e.type === 'sprinter') return updateSprinter(e, dt, world || {});
  if (e.type === 'snuffer') return updateSnuffer(e, dt, world || {});
  if (e.type === 'lamplighter' && ['gift', 'leaving', 'snuffed'].includes(e.state)) return updateGiven(e, dt, world?.playerPos || [0, 0, 0]);
  if (e.type === 'duelist') {
    const r = updateDuel(e, dt, world || {});
    return { enemy: { ...r.enemy, lit: !!world?.isLit?.(r.enemy.pos) }, events: r.events };
  }

  const def = typeDef(e.type);
  const w = world || {};
  const playerPos = w.playerPos || [0, 0, 0];
  // Assumption: `exposed` defaults to true when the caller omits it.
  const exposed = w.exposed === undefined ? true : !!w.exposed;
  const guttering = !!w.guttering;

  const n = { ...e, pos: [e.pos[0], e.pos[1], e.pos[2]] };
  n.lit = typeof w.isLit === 'function' ? !!w.isLit(n.pos) : false;

  const events = [];
  const t = e.t + dt; // time accumulated this frame before any state change

  switch (n.state) {
    case 'waiting': {
      const delay = (e.def && e.def.delay) || 0;
      if (t >= delay) {
        if (n.type === 'grabber') events.push({ type: 'grab', id: n.id, pos: [n.pos[0], n.pos[1], n.pos[2]] });
        n.state = n.type === 'grabber' ? 'windup' : n.type === 'wailer' ? 'inhale' : n.type === 'moth' ? 'flutter'
          : n.type === 'lamplighter' ? 'walk' : 'approach';
        n.t = 0;
      } else {
        n.t = t;
      }
      break;
    }

    case 'approach': {
      const goal = e.def?.path?.[n.wp || 0]; // still on the way in
      const far = !goal && n.type !== 'sprinter' && groundDist(n.pos, playerPos) > 14 ? 1.6 : 1; // P5: no long walks in the dark
      const runner = n.type === 'hollow' && !e.def?.prey;
      const speed = runner ? hollowSpeed(n, playerPos, guttering) : far * (def.speed || 0) * (n.type === 'foreman' ? (n.lampBroken ? 2.4 : 0.8) : n.type === 'shade' ? (n.lit ? 0 : (guttering ? 1.4 : 1)) : speedMul(n.lit, guttering));
      let to0 = goal || playerPos;
      // B5: close in, each takes a free slot; a climber leaps onto the cart's rim
      const strike = !goal && w.strike && w.slots && MELEE.has(n.type) && !e.def?.prey ? w.strike : null;
      let slot = null, spot = null, full = false;
      if (strike && d0(n, playerPos) <= Math.max((STRIKE[n.type] || STRIKE.hollow).dist + 1.8, WAIT_DIST + 0.5)) {
        const free = SLOTS.filter((k) => !w.slots.taken.has(k)).map((k) => ({ k, at: strikeSpot(n.type, k, strike.eye, strike.view, w.floorAt || (() => 0)) }));
        const best = free.sort((a, b) => groundDist(n.pos, a.at) - groundDist(n.pos, b.at))[0];
        if (best) { slot = best.k; spot = best.at; to0 = spot; }
        full = !best && d0(n, playerPos) <= WAIT_DIST; // all three taken: wait out here
      }
      if (!strike && !goal && w.slots && MELEE.has(n.type) && d0(n, playerPos) <= (def.reach || 1.6) + 0.3 && !w.inFront(n.pos)) to0 = [playerPos[0] + w.front[0] * 1.7, playerPos[1], playerPos[2] + w.front[2] * 1.7]; // round into the picture first
      // B9: a Lamplighter's light: flinch once, then round it, never a swing from inside
      const lamp = !goal && MELEE.has(n.type) && !e.def?.prey ? lampAt(n.pos, w.lamps) : null;
      if (lamp && !n.flinched) { n.flinched = true; n.state = 'stagger'; n.t = 0; break; }
      if (lamp) to0 = skirt(n.pos, lamp, playerPos);
      const d = groundDist(n.pos, to0);
      if (!w.slots) { n.stall = d > (n.lastD ?? Infinity) - 0.2 * dt ? (n.stall || 0) + dt : 0; n.lastD = d; }
      // B6: a runner lurches and changes side while it comes, so its head is not a standing target
      if (runner && !goal && !spot && !lamp && to0 === playerPos && d > HOLLOW_RUN.weaveFrom) to0 = weave(n, playerPos, t);
      if (spot && d <= STRIKE[n.type].from && speed > 0) { // the last stretch, straight through the air: a leap onto the rim, or a haul up
        const to = sub(spot, n.pos), len = Math.hypot(...to), step = STRIKE[n.type].speed * dt;
        if (len <= step + 0.02) {
          n.pos = spot; n.state = 'windup'; n.t = 0; n.windup = 0; n.slot = slot; w.slots.taken.add(slot); w.slots.n++;
        } else { n.pos = n.pos.map((v, i) => v + (to[i] / len) * step); n.t = t; n.why = 'leap'; }
      } else if (full) {
        n.t = t; n.why = 'full';
      } else if (goal && d <= Math.max(speed * dt, 0.1)) {
        n.wp = (n.wp || 0) + 1;
        n.t = t; n.why = 'goal';
      } else if (!strike && !goal && !lamp && (d <= (def.reach || 1.6) || (!w.slots && n.stall > 1 && d <= (def.reach || 1.6) + 0.7)) && !(w.slots && MELEE.has(n.type) && !(w.inFront(n.pos) && w.slots.n < MAX_FRONT))) { // without a view there are no slots: one blocked by those in front swings over them
        n.state = 'windup';
        n.t = 0;
        n.windup = 0;
        if (w.slots && MELEE.has(n.type)) w.slots.n++;
      } else if (!strike && !goal && w.slots && MELEE.has(n.type) && w.slots.n >= MAX_FRONT && d <= WAIT_DIST) {
        n.t = t; n.why = 'full'; // the front is full: wait out here, in the picture
      } else if (d > 1e-6) {
        // round crates and rubble when the world knows about them, else straight at the player
        const to = world.steer && world.steer(n.pos, to0, speed, dt);
        const step = to ? sub(to, n.pos) : scale(norm([to0[0] - n.pos[0], 0, to0[2] - n.pos[2]]), speed * dt);
        // claude: settle onto the floor: lurkers drop from ceilings fast, hollows rise out of water slowly
        let y = n.pos[1];
        const gy = world.floorAt ? world.floorAt(n.pos[0], n.pos[2]) : e.def && e.def.groundY;
        if (gy != null && y !== gy) {
          const v = (y > gy ? (n.type === 'lurker' ? 6 : 3) : 0.8) * dt;
          y = y > gy ? Math.max(gy, y - v) : Math.min(gy, y + v);
        }
        n.pos = [n.pos[0] + step[0], y, n.pos[2] + step[2]];
        n.t = t; n.why = Math.hypot(step[0], step[2]) < 0.01 ? 'steer' : 'move';
      } else {
        n.t = t; n.why = 'goal';
      }
      break;
    }

    case 'windup': {
      const wt = watched(n, w, def.windup || 0.5);
      n.windup = (n.type === 'shade' && n.lit) ? (n.windup || 0) : Math.min(1, (n.windup || 0) + dt / wt); // claude: a lit shade freezes mid-reach
      if (n.windup >= 1) {
        if (exposed) {
          events.push(n.seen ? { type: 'claw', id: n.id, dmg: def.dmg || 0 }
            : { type: 'claw', id: n.id, dmg: (def.dmg || 0) / 2, unseen: true });
          n.state = 'recover';
          n.t = 0;
          if (n.type === 'grabber') { events.push({ type: 'vanished', id: n.id }); n.alive = false; }
          n.windup = 0;
        } else {
          // Waiting at the cart edge: hold the telegraph at 1 until the player pops up.
          n.windup = 1;
          n.t = t;
        }
      } else {
        n.t = t;
      }
      break;
    }

    case 'recover': {
      if (t >= (def.recover || 0.8)) {
        n.state = w.slots && MELEE.has(n.type) ? 'approach' : 'windup'; // the slot rule decides who swings next
        n.t = 0;
        n.windup = 0;
      } else {
        n.t = t;
      }
      break;
    }

    case 'stagger': {
      if (t >= STAGGER_TIME) {
        n.state = n.type === 'grabber' ? 'windup' : n.type === 'wailer' ? 'rest' : 'approach'; // a hurt Wailer used to 'approach' at speed 0 and stand forever
        n.t = n.type === "wailer" ? -2 : 0; // a hit also buys two seconds
        if (n.type === 'wailer') { n.home = n.home || [n.pos[0], n.pos[1], n.pos[2]]; n.side = n.side || 1; }
        n.windup = 0;
      } else {
        n.t = t;
      }
      break;
    }

    case 'inhale': {
      creep(n, w, playerPos, dt);
      const it = watched(n, w, def.inhale || 1.0);
      n.windup = Math.min(1, (n.windup || 0) + dt / it);
      if (n.windup >= 1) {
        events.push({ type: 'spit', id: n.id, from: [n.pos[0], n.pos[1], n.pos[2]] });
        n.state = 'rest';
        n.t = 0;
        n.windup = 0;
        n.home = n.home || [n.pos[0], n.pos[1], n.pos[2]];
        n.side = n.side === 1 ? -1 : 1;
      } else {
        n.t = t;
      }
      break;
    }

    case 'rest': {
      creep(n, w, playerPos, dt);
      if (n.home) { // glide to the other perch
        const lat = lateral(norm([playerPos[0] - n.home[0], 0, playerPos[2] - n.home[2]]));
        const off = PERCH_OFFSET * n.side - ((n.pos[0] - n.home[0]) * lat[0] + (n.pos[2] - n.home[2]) * lat[2]); // sideways only: creep owns depth
        const goal = [n.pos[0] + lat[0] * off, n.pos[1], n.pos[2] + lat[2] * off];
        const d = groundDist(n.pos, goal);
        if (d < 0.05) n.side = -n.side; // arrived: sway back, never stand
        else {
          const k = Math.min(1, PERCH_SPEED * dt / d); // constant speed, so it keeps moving the whole rest
          n.pos = [n.pos[0] + (goal[0] - n.pos[0]) * k, n.pos[1], n.pos[2] + (goal[2] - n.pos[2]) * k];
        }
      }
      if (t >= (def.rest || 2.0)) {
        n.state = 'inhale';
        n.t = 0;
        n.windup = 0;
      } else {
        n.t = t;
      }
      break;
    }

    case 'flutter': {
      const toPlayer = sub(playerPos, n.pos);
      const d = len(toPlayer);
      if (d <= MOTH_HIT_DIST) {
        events.push({ type: 'mothHit', id: n.id, dmg: def.dmg || 2 });
        n.alive = false;
        n.t = t;
        break;
      }
      const dir = norm(toPlayer);
      const perp = lateral(dir);
      // Lateral velocity is the derivative of the wobble, so the displacement
      // amplitude stays exactly MOTH_WOBBLE_AMP metres.
      const latSpeed = MOTH_WOBBLE_AMP * MOTH_WOBBLE_FREQ *
        Math.cos(t * MOTH_WOBBLE_FREQ + idPhase(n.id));
      const step = add(scale(dir, MOTH_SPEED * dt), scale(perp, latSpeed * dt));
      n.pos = add(n.pos, step);
      n.t = t;
      break;
    }

    case 'walk': {
      const path = (e.def && e.def.path) || null;
      if (!path || path.length === 0) {
        // Assumption: a lamplighter with no scripted path drifts toward the cart
        // on the ground plane and vanishes once it reaches it.
        const d = groundDist(n.pos, playerPos);
        if (d <= 1.5) {
          events.push({ type: 'vanished', id: n.id });
          n.alive = false;
        } else {
          const step = scale(norm([playerPos[0] - n.pos[0], 0, playerPos[2] - n.pos[2]]), (def.speed || 1.2) * dt);
          n.pos = [n.pos[0] + step[0], n.pos[1], n.pos[2] + step[2]];
        }
        n.t = t;
        break;
      }
      let wp = e.wp || 0;
      let pos = [n.pos[0], n.pos[1], n.pos[2]];
      let remaining = (def.speed || 1.2) * dt;
      while (remaining > 0 && wp < path.length) {
        const target = path[wp];
        const d = dist(pos, target);
        if (d <= remaining || d <= WAYPOINT_EPS) {
          pos = [target[0], target[1], target[2]];
          remaining -= d;
          wp += 1;
        } else {
          pos = add(pos, scale(norm(sub(target, pos)), remaining));
          remaining = 0;
        }
      }
      if (atGiftSpot(e.def, wp, path.length)) { // B9: he stops and gives
        events.push({ type: 'lampReady', id: n.id });
        n.state = 'gift'; n.pos = pos; n.wp = wp; n.t = 0;
        break;
      }
      if (wp >= path.length) {
        events.push({ type: 'vanished', id: n.id });
        n.alive = false;
      }
      n.pos = pos;
      n.wp = wp;
      n.t = t;
      break;
    }

    default: {
      // Unknown state: keep counting time so nothing wedges.
      n.t = t;
      break;
    }
  }

  return { enemy: n, events };
}

/**
 * Bullet hit on an enemy.
 * @param {object} e
 * @param {'head'|'body'} zone (ignored for moths and lamplighters)
 * @param {()=>number} rng
 * @returns {{enemy:object, events:object[]}}
 */
export function hitEnemy(e, zone, rng) {
  if (!e || !e.alive) return { enemy: e, events: [] };

  const def = typeDef(e.type);
  const rand = typeof rng === 'function' ? rng : () => 0;

  if (e.type === 'lamplighter') {
    if (e.state !== 'walk' && e.state !== 'waiting') return { enemy: e, events: [] };
    return {
      enemy: { ...e, state: 'snuffed', t: 0 },
      events: [{ type: 'innocentHit', id: e.id }],
    };
  }

  if (e.type === 'duelist') return hitDuel(e, zone);
  if (e.type === 'sprinter') return hitSprinter(e, zone);
  if (e.type === 'snuffer') return hitSnuffer(e, zone);

  if (e.type === 'foreman' && zone === 'lamp') {
    if (e.lampBroken) return { enemy: e, events: [] };
    return { enemy: { ...e, lampBroken: true, state: 'stagger', t: 0, windup: 0 },
      events: [{ type: 'lampBroken', id: e.id, pos: [e.pos[0], e.pos[1] + 1.6, e.pos[2]] }] };
  }
  if (e.type === 'shade' && !e.lit) return { enemy: e, events: [{ type: 'passThrough', id: e.id }] };
  const headshot = zone === 'head';
  const hp = headshot ? (e.type === 'foreman' ? e.hp - 3 : 0) : e.hp - 1;
  const n = { ...e, hp };

  if (hp <= 0) {
    n.alive = false;
    // P7b: skill is oil: a head shot or a kill in the middle of its wind-up always drops; an ordinary kill rolls
    const sure = !!headshot || e.state === 'windup';
    const roll = rand() < (def.drop || 0);
    const drop = (sure || roll) ? (def.dropSize || 0) : 0;
    return {
      enemy: n,
      events: [{ type: 'killed', id: e.id, headshot: !!headshot, pos: [e.pos[0], e.pos[1], e.pos[2]], drop, ...(sure && (def.drop || 0) > 0 ? { sure: true } : {}) }],
    };
  }

  n.state = 'stagger';
  n.t = 0;
  n.windup = 0;
  return { enemy: n, events: [{ type: 'hurt', id: e.id, zone: headshot ? 'head' : 'body', dmg: e.hp - hp }] };
}

/**
 * Flare burn: 1 damage, stagger, and a 2 m shove away from the player on x/z.
 * Lamplighters are immune (shooting one is the penalty, burning one does nothing).
 * @param {object} e
 * @param {[number,number,number]} playerPos
 * @returns {{enemy:object, events:object[]}}
 */
export function burnEnemy(e, playerPos) {
  if (!e || !e.alive) return { enemy: e, events: [] };
  if (e.type === 'lamplighter') return { enemy: e, events: [] };
  if (e.type === 'snuffer') return hitSnuffer(e, 'body'); // light kills it
  if (e.type === 'sprinter' && e.hidden) return { enemy: e, events: [] };
  if (e.type === 'duelist') return hitDuel(e, 'body'); // a flare before the bell is a foul too

  const def = typeDef(e.type);
  const hp = e.type === 'grabber' ? 0 : e.hp - 1; // the flare throws it clean off
  const n = { ...e, hp };

  const away = [n.pos[0] - playerPos[0], 0, n.pos[2] - playerPos[2]];
  const l = len(away);
  const dir = l > 1e-6 ? scale(away, 1 / l) : [0, 0, 1];
  n.pos = [n.pos[0] + dir[0] * BURN_PUSH, n.pos[1], n.pos[2] + dir[2] * BURN_PUSH];
  n.windup = 0;

  if (hp <= 0) {
    n.alive = false;
    // Burn deaths don't roll the rng: only guaranteed drops (chance 1) drop oil.
    const drop = (def.drop || 0) >= 1 ? (def.dropSize || 0) : 0;
    return {
      enemy: n,
      events: [{ type: 'killed', id: e.id, headshot: false, pos: [n.pos[0], n.pos[1], n.pos[2]], drop }],
    };
  }

  n.state = 'stagger';
  n.t = 0;
  return { enemy: n, events: [{ type: 'hurt', id: e.id }] };
}
