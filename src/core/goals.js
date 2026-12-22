// B7: what each stop asks of you, and where the thing it asks about is. Pure.
/** A stop with nothing to do is rolled through: metres of slow ride before and after its point. */
export const PASS = { before: 12, after: 5, slow: 0.4, turn: 35 * Math.PI / 180 };
export const LOOK_MIN_PITCH = -8 * Math.PI / 180;
export const AIM_MAX = 25 * Math.PI / 180;
export const EYE = 1.6;

const HOSTILE = (s) => s.type !== 'lamplighter';
const friend = (s) => s.type === 'lamplighter' && (s.crate || s.escort);

/** True when a stop has nothing to fight, break or be given: the cart does not park. `def` is the chapter's stop. */
export function isPass(def) {
  return !def.boss && !def.gate && !(def.countdowns || []).length && !(def.spawns || []).some((s) => HOSTILE(s) || friend(s));
}

/** The goal on arrival, 2 to 4 words. */
export function goalFor(stop) {
  if (!stop || stop.pass) return null;
  if (stop.boss) return 'BREAK HER HEARTS';
  if (stop.gate) return 'THE GATE HOLDS';
  const cd = (stop.countdowns || [])[0];
  if (cd?.kind === 'rescue') return 'SAVE THE LAMPLIGHTER';
  if (cd?.kind === 'lever') return `SHOOT THE LEVER: ${cd.hits}`;
  const ev = (k) => (stop.events || []).some((e) => e.kind === k);
  if (ev('barricade')) return 'BREAK THE BARRICADE';
  const spawns = stop.spawns || [];
  if (spawns.some((s) => s.escort)) return 'KEEP HIM ALIVE';
  const foes = spawns.filter(HOSTILE);
  if (!foes.length) return "DON'T SHOOT HIM";
  if (ev('rope')) return 'DROP THE LOAD';
  const count = (t) => foes.filter((s) => s.type === t).reduce((n, s) => n + (s.count || 1), 0);
  const all = foes.reduce((n, s) => n + (s.count || 1), 0);
  if (count('shade') * 2 >= all) return 'LIGHT THE SHADES';
  if (count('wailer') && (count('wailer') >= 2 || all <= 4)) return 'DUCK THE WAIL';
  return 'HOLD THEM OFF';
}

/** World points of the things a stop's goal is about (not its enemies). */
export function goalThings(stop) {
  const out = (stop.countdowns || []).map((c) => c.pos);
  if (stop.boss) out.push(stop.boss.pos);
  const goal = goalFor(stop);
  const kind = { 'BREAK THE BARRICADE': 'barricade', 'DROP THE LOAD': 'rope', 'LIGHT THE SHADES': 'lamp' }[goal];
  if (kind) out.push(...(stop.events || []).filter((e) => e.kind === kind).map((e) => e.pos));
  return out;
}

/** The marker's place in a running game, or null when there is no thing to mark or it is done. */
export function goalMark(game) {
  if (game.phase !== 'stop') return null;
  const stop = game.level.stops?.[game.rider.stopIndex];
  const goal = goalFor(stop);
  if (!goal) return null;
  const up = (p, h) => [p[0], p[1] + h, p[2]];
  const cd = (game.counts || []).find((c) => c.state === 'active');
  if (cd) return up(cd.pos, 0.6);
  if (goal === 'KEEP HIM ALIVE' || goal === 'SAVE THE LAMPLIGHTER' || goal === "DON'T SHOOT HIM") {
    const man = game.enemies.find((e) => e.alive && e.type === 'lamplighter');
    return man ? up(man.pos, 2.2) : null;
  }
  const kind = { 'BREAK THE BARRICADE': 'barricade', 'DROP THE LOAD': 'rope', 'LIGHT THE SHADES': 'lamp' }[goal];
  const piece = kind && (game.pieces || []).find((p) => p.kind === kind && ['wait', 'tell', 'live'].includes(p.state));
  return piece ? up(piece.pos, 0.8) : null;
}

/** Signed flat angle from the look to the point, seen from the stop. */
export function offLook(origin, lookAt, p) {
  const a = Math.atan2(lookAt[0] - origin[0], lookAt[2] - origin[2]);
  const b = Math.atan2(p[0] - origin[0], p[2] - origin[2]);
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** The things that are there within a second of parking. */
export function firstSeen(stop) {
  return [...(stop.gate ? (stop.dress || []).map((d) => [d.pos[0], d.pos[1] + 1.5, d.pos[2]]) : []), ...goalThings(stop), ...(stop.spawns || []).filter((s) => (s.delay || 0) <= 1).map((s) => s.pos)];
}

/** → lookAt, never steeper down than 8 degrees. */
export function levelLook(origin, lookAt) {
  const flat = Math.hypot(lookAt[0] - origin[0], lookAt[2] - origin[2]);
  const min = origin[1] + EYE + Math.tan(LOOK_MIN_PITCH * 0.95) * flat;
  return lookAt[1] >= min ? lookAt : [lookAt[0], min, lookAt[2]];
}

/** Is a goal or a first enemy within AIM_MAX of this look? */
export function aimed(origin, stop, look) {
  return firstSeen(stop).some((p) => Math.abs(offLook(origin, look, p)) <= AIM_MAX);
}

/** → lookAt turned (about the stop) until something is there within 25 degrees of it. */
export function aimLook(origin, stop) {
  const seen = firstSeen(stop);
  if (stop.pass || !seen.length) return stop.lookAt;
  const off = seen.map((p) => offLook(origin, stop.lookAt, p)).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  if (Math.abs(off) <= AIM_MAX) return stop.lookAt;
  const turn = off - Math.sign(off) * AIM_MAX * 0.97; // no further than it must, so the set pieces stay in view
  const dx = stop.lookAt[0] - origin[0], dz = stop.lookAt[2] - origin[2];
  const a = Math.atan2(dx, dz) + turn, r = Math.hypot(dx, dz);
  return [origin[0] + Math.sin(a) * r, stop.lookAt[1], origin[2] + Math.cos(a) * r];
}
