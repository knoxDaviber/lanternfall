export const RUNAWAY = {
  time: 8,
  hits: 3,
  dmg: 20,
  speed: 2.2,
  rise: 1,
  fall: 1.5,
  floor: 5,
};

const EPS = 1e-9;

export function makeRunaway(def) {
  return {
    state: 'run',
    t: 0,
    time: def?.time ?? RUNAWAY.time,
    need: def?.hits ?? RUNAWAY.hits,
    hits: 0,
    dmg: def?.dmg ?? RUNAWAY.dmg,
    target: def?.speed ?? RUNAWAY.speed,
    speed: 1,
  };
}

export function hitBrake(r) {
  if (r.state !== 'run') {
    return { runaway: { ...r }, events: [] };
  }
  const hits = r.hits + 1;
  if (hits < r.need) {
    return { runaway: { ...r, hits }, events: [] };
  }
  return {
    runaway: { ...r, hits, state: 'held', t: 0 },
    events: [{ type: 'brakeHeld', id: 'brake' }],
  };
}

export function updateRunaway(r, dt, oil) {
  switch (r.state) {
    case 'run': {
      const t = r.t + dt;
      const rate = (r.target - 1) / RUNAWAY.rise;
      const speed = Math.min(r.target, r.speed + rate * dt);
      if (t >= r.time - EPS) {
        return {
          runaway: { ...r, t, speed: 0, state: 'crashed' },
          events: [
            {
              type: 'crash',
              dmg: Math.min(r.dmg, Math.max(0, oil - RUNAWAY.floor)),
            },
          ],
        };
      }
      return { runaway: { ...r, t, speed }, events: [] };
    }
    case 'held': {
      const t = r.t + dt;
      const rate = (r.target - 1) / RUNAWAY.fall;
      const speed = Math.max(1, r.speed - rate * dt);
      return { runaway: { ...r, t, speed }, events: [] };
    }
    default:
      return { runaway: { ...r }, events: [] };
  }
}
