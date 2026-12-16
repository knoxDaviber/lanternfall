// Snuffer: goes for the lantern; on arrival it snuffs it for 3 s unless shot or flared. Pure; see test/snuffer.test.js.
export const SNUFFER = { hp: 1, speed: 3.5, reach: 1.2, snuffSecs: 3, drop: 0.6, dropSize: 12 };
const cp = (p) => [p[0], p[1], p[2]];

export function spawnSnuffer(id, def) {
  const pos = cp(def.pos);
  return { id, type: 'snuffer', hp: SNUFFER.hp, pos, state: 'waiting', t: 0, alive: true, lit: false, windup: 0,
    def: { pos: cp(pos), delay: def.delay || 0, groundY: def.groundY ?? null, path: null, safe: false } };
}

export function updateSnuffer(e, dt, world) {
  if (!e || !e.alive) return { enemy: e, events: [] };
  const n = { ...e, pos: cp(e.pos), t: e.t + dt }, events = [];
  const pp = world.playerPos || [0, 0, 0];
  if (n.state === 'waiting') {
    if (n.t >= ((e.def && e.def.delay) || 0)) { n.state = 'approach'; n.t = 0; }
  } else if (n.state === 'approach') {
    const v = [pp[0] - n.pos[0], pp[1] - n.pos[1], pp[2] - n.pos[2]], d = Math.hypot(...v);
    if (d > 1e-6) for (let i = 0; i < 3; i++) n.pos[i] += (v[i] / d) * SNUFFER.speed * dt;
    if (d <= SNUFFER.reach) { n.state = 'snuff'; n.t = 0; events.push({ type: 'snuff', id: n.id, secs: SNUFFER.snuffSecs, pos: cp(n.pos) }); }
  } else if (n.state === 'snuff' && n.t >= SNUFFER.snuffSecs) {
    n.alive = false; events.push({ type: 'snuffEnd', id: n.id }, { type: 'vanished', id: n.id });
  }
  return { enemy: n, events };
}

export function hitSnuffer(e, zone) {
  if (!e || !e.alive) return { enemy: e, events: [] };
  const events = [{ type: 'killed', id: e.id, headshot: zone === 'head', pos: cp(e.pos), drop: SNUFFER.drop >= 0.5 ? SNUFFER.dropSize : 0 }];
  if (e.state === 'snuff') events.push({ type: 'snuffEnd', id: e.id });
  return { enemy: { ...e, hp: 0, alive: false }, events };
}
