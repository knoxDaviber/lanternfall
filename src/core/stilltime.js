const BLOCKED = new Set(['waiting', 'windup', 'inhale', 'still']);

export function stillStep(acc, enemies, dt, seen) {
  const next = { ...acc };
  for (const e of enemies) {
    if (!e.alive) continue;
    const prev = acc[e.id];
    let still = false;
    if (prev && !BLOCKED.has(e.state) && !e.hidden && seen(e.pos)) {
      const dx = e.pos[0] - prev.pos[0];
      const dz = e.pos[2] - prev.pos[2];
      still = Math.hypot(dx, dz) < 0.1 * dt;
    }
    const run = still ? prev.run + dt : 0;
    const worst = Math.max(prev ? prev.worst : 0, run);
    next[e.id] = { type: e.type, pos: [e.pos[0], e.pos[1], e.pos[2]], run, worst, state: run > (prev ? prev.worst : 0) ? e.state : prev?.state, why: run > (prev ? prev.worst : 0) ? e.why : prev?.why };
  }
  return next;
}

/** the state each enemy type was in while still the longest */
export function stillStates(acc) {
  const out = {};
  for (const x of Object.values(acc)) if (!out[x.type] || x.worst > out[x.type].worst) out[x.type] = { worst: x.worst, state: x.state, why: x.why };
  return out;
}

export function stillWorst(acc) {
  const out = {};
  for (const entry of Object.values(acc)) {
    out[entry.type] = Math.max(out[entry.type] ?? 0, entry.worst);
  }
  return out;
}
