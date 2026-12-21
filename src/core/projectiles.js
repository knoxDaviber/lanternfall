// FILE: src/core/projectiles.js
// Pure projectile simulation: wailer spit globs (shootable, damaging) and
// oil drops (shootable, collectible, bob then fade).
// No three.js, no DOM, no Math.random. Every function returns NEW objects.

import { add, sub, scale, norm, dist } from './vec.js';

/** Default spit speed (m/s). */
const SPIT_SPEED = 9;
/** Distance at which a glob reaches the player. */
const SPIT_HIT_DIST = 0.8;
/** A glob that misses everything expires after this many seconds. */
const SPIT_LIFE = 6;
/** Oil drops bob for 4 s then fade. */
export const DROP_LIFE = 4;
/** Drop bob: 0.15 m amplitude at 4 rad/s. */
const DROP_BOB_AMP = 0.15;
const DROP_BOB_FREQ = 4;
/** Spit damage (spec: 8 oil). */
const SPIT_DMG = 8;

/**
 * A spit glob aimed from `from` at `to`.
 * Assumption: if `from` and `to` coincide the velocity is [0,0,0] (the glob
 * just sits there and expires), rather than producing NaN.
 * @returns {{id, kind:'spit', pos, vel, base, t, size, alive}}
 */
export function makeSpit(id, from, to, speed = SPIT_SPEED) {
  const pos = [from[0], from[1], from[2]];
  const vel = scale(norm(sub(to, from)), speed);
  return { id, kind: 'spit', pos, vel, base: pos[1], t: 0, size: 0, alive: true };
}

/**
 * An oil drop: bobs in place, expires after 4 s.
 * `size` is the oil amount it grants when shot (10 small, 25 big).
 * @returns {{id, kind:'drop', pos, vel, base, t, size, alive}}
 */
export function makeDrop(id, pos, size = 10, item = 'oil') {
  const p = [pos[0], pos[1], pos[2]];
  return { id, kind: 'drop', item, pos: p, vel: null, base: p[1], t: 0, size: size || 0, alive: true };
}

/**
 * Advance every projectile. Dead ones are removed from the returned list.
 * @param {object[]} list
 * @param {number} dt seconds
 * @param {[number,number,number]} playerPos
 * @param {boolean} exposed false while ducked (globs splash harmlessly)
 * @returns {{list:object[], events:object[]}}
 */
export function updateProjectiles(list, dt, playerPos, exposed) {
  const src = Array.isArray(list) ? list : [];
  const events = [];
  const out = [];

  for (const p of src) {
    if (!p || !p.alive) continue; // already dead: dropped

    const n = { ...p, pos: [p.pos[0], p.pos[1], p.pos[2]] };
    n.t = p.t + dt;

    if (n.kind === 'spit') {
      n.pos = add(n.pos, scale(n.vel || [0, 0, 0], dt));
      if (dist(n.pos, playerPos) <= SPIT_HIT_DIST) {
        n.alive = false;
        events.push(exposed
          ? { type: 'spitHit', id: n.id, dmg: SPIT_DMG }
          : { type: 'spitSplash', id: n.id });
      } else if (n.t >= SPIT_LIFE) {
        // Expired: removed silently (no gameplay event).
        n.alive = false;
      }
    } else {
      const base = n.base != null ? n.base : p.pos[1];
      if (!n.crate) n.pos = [n.pos[0], base + DROP_BOB_AMP * Math.sin(n.t * DROP_BOB_FREQ), n.pos[2]]; // a crate stands
      if (n.item !== 'find' && !n.crate && n.t >= DROP_LIFE) { // finds wait for as long as the stop does
        n.alive = false;
        events.push({ type: 'dropFaded', id: n.id });
      }
    }

    if (n.alive) out.push(n);
  }

  return { list: out, events };
}

/**
 * A shot that hit a projectile: spit is shot down, a drop is collected.
 * Unknown (or already dead) ids leave the list untouched and emit nothing.
 * @param {object[]} list
 * @param {number|string} id
 * @returns {{list:object[], events:object[]}}
 */
export function shootProjectile(list, id) {
  const src = Array.isArray(list) ? list : [];
  let idx = -1;
  for (let i = 0; i < src.length; i++) {
    if (src[i] && src[i].alive && src[i].id === id) { idx = i; break; }
  }
  if (idx < 0) return { list: src, events: [] };

  const p = src[idx];
  const events = p.kind === 'drop'
    ? [p.item === 'find' ? { type: 'find', id: p.id, reward: p.find.kind, text: p.find.text }
      : p.item === 'crate' ? { type: 'crate', id: p.id, gun: p.crate } : { type: 'oil', id: p.id, amount: p.size || 0 }]
    : [{ type: 'spitShot', id: p.id }];

  const out = src.filter((_, i) => i !== idx);
  return { list: out, events };
}
