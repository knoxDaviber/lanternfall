// Sprinter: shrieks off screen, zig-zags in, leaps for the last 0.5 s (a head shot there is an air kill). Pure; see test/sprinter.test.js.
export const SPRINTER = { hp: 2, shriek: 1.5, speed: 6, leapRange: 4, leapTime: 0.5, stagger: 0.4, recover: 0.8, dmg: 12, drop: 0.5, dropSize: 10 };
const cp = (p) => [p[0], p[1], p[2]];

export function spawnSprinter(id, def) {
  const pos = cp(def.pos);
  return { id, type: 'sprinter', hp: SPRINTER.hp, pos, state: 'waiting', t: 0, alive: true, lit: false, windup: 0, hidden: false,
    def: { pos: cp(pos), delay: def.delay || 0, groundY: def.groundY ?? null, path: null, safe: false } };
}

export function updateSprinter(e, dt, world) {
  if (!e || !e.alive) return { enemy: e, events: [] };
  const n = { ...e, pos: cp(e.pos) };
  const t = e.t + dt, events = [];
  const to = (state) => { n.state = state; n.t = 0; };
  n.t = t;
  const pp = world.playerPos || [0, 0, 0];
  if (n.state === 'waiting') {
    if (t >= ((e.def && e.def.delay) || 0)) { to('shriek'); n.hidden = true; events.push({ type: 'shriek', id: n.id, pos: cp(n.pos) }); }
  } else if (n.state === 'shriek') {
    if (t >= SPRINTER.shriek) { to('run'); n.hidden = false; events.push({ type: 'sprinterShow', id: n.id, pos: cp(n.pos) }); }
  } else if (n.state === 'run') {
    // P4: out of the picture it runs round to the front before it may leap (world.inFront is set when the caller gives a view)
    const blind = world.inFront && !world.inFront(n.pos), goal = blind ? [pp[0] + world.front[0] * SPRINTER.leapRange, pp[1], pp[2] + world.front[2] * SPRINTER.leapRange] : pp;
    const dx = goal[0] - n.pos[0], dz = goal[2] - n.pos[2], d = Math.hypot(dx, dz), dp = Math.hypot(pp[0] - n.pos[0], pp[2] - n.pos[2]);
    if (d > 1e-6) { n.pos[0] += (dx / d) * SPRINTER.speed * dt; n.pos[2] += (dz / d) * SPRINTER.speed * dt; }
    n.pos[0] += Math.sin(t * 7) * 2.5 * dt;
    if (!blind && dp <= SPRINTER.leapRange) { to('leap'); n.from = cp(n.pos); events.push({ type: 'leap', id: n.id, pos: cp(n.pos) }); }
  } else if (n.state === 'leap') {
    const u = Math.min(1, t / SPRINTER.leapTime), f = n.from || n.pos;
    n.pos = [f[0] + (pp[0] - f[0]) * u, f[1] + Math.sin(u * Math.PI) * 0.6, f[2] + (pp[2] - f[2]) * u];
    if (t >= SPRINTER.leapTime) { events.push({ type: 'claw', id: n.id, dmg: SPRINTER.dmg, pos: cp(n.pos) }); to('recover'); n.rfrom = cp(n.pos); }
  } else if (n.state === 'recover') {
    if (n.rfrom && n.from) { const k = Math.min(1, t / 0.4); n.pos = [n.rfrom[0] + (n.from[0] - n.rfrom[0]) * k, n.rfrom[1] + (n.from[1] - n.rfrom[1]) * k, n.rfrom[2] + (n.from[2] - n.rfrom[2]) * k]; } // springs back off the player, never stands on them
    if (t >= SPRINTER.recover) { if (world.inFront && !world.inFront(n.pos)) { to('run'); return { enemy: n, events }; } to('leap'); n.from = cp(n.pos); events.push({ type: 'leap', id: n.id, pos: cp(n.pos) }); }
  } else if (n.state === 'stagger') {
    if (t >= SPRINTER.stagger) to('run');
  }
  return { enemy: n, events };
}

export function hitSprinter(e, zone) {
  if (!e || !e.alive || e.state === 'waiting' || e.state === 'shriek') return { enemy: e, events: [] };
  const hp = zone === 'head' ? 0 : e.hp - 1;
  if (hp <= 0) {
    return { enemy: { ...e, hp: 0, alive: false },
      events: [{ type: 'killed', id: e.id, headshot: zone === 'head', air: zone === 'head' && e.state === 'leap', pos: cp(e.pos), drop: SPRINTER.drop > 0.5 ? SPRINTER.dropSize : 0 }] };
  }
  return { enemy: { ...e, hp, state: 'stagger', t: 0, windup: 0 }, events: [{ type: 'hurt', id: e.id, zone: 'body', dmg: 1 }] };
}
