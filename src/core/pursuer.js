export const PURSUER = {
  gap: 16,
  // closing rate per second; at 1.5 the pursuer bites a second time inside the
  // 12s window of test/pursuer.test.js, so it stays at 1
  speed: 1,
  accel: 0.03,
  bite: 2.5,
  biteDmg: 18,
  back: 9,
  maxBites: 3,
  reach: 0.7,
  push: 1.2,
  maxGap: 18,
  shut: 2,
  flare: 5,
  flareShut: 1,
  keep: 5,
};

const EPS = 1e-9;
const MAX_EYES = 4;

export function makePursuer(def) {
  return {
    state: 'run',
    gap: def?.gap ?? PURSUER.gap,
    eyes: new Array(MAX_EYES).fill(0),
    bites: 0,
    t: 0,
    reached: false,
  };
}

export function hitPursuer(p, eye) {
  const open = Number.isInteger(eye) && eye >= 0 && eye < MAX_EYES && p.eyes[eye] === 0;
  if (!open || p.state === 'gone') {
    return { pursuer: { ...p }, events: [{ type: 'pursuerDull' }] };
  }
  const eyes = [...p.eyes];
  eyes[eye] = PURSUER.shut;
  return {
    pursuer: { ...p, eyes, gap: Math.min(PURSUER.maxGap, p.gap + PURSUER.push) },
    events: [{ type: 'pursuerHurt', eye }],
  };
}

export function flarePursuer(p) {
  if (p.state === 'gone') {
    return { pursuer: { ...p }, events: [] };
  }
  return {
    pursuer: {
      ...p,
      gap: Math.min(p.gap + PURSUER.flare, 21),
      eyes: new Array(MAX_EYES).fill(PURSUER.flareShut),
    },
    events: [{ type: 'pursuerBurnt' }],
  };
}

export function updatePursuer(p, dt, { ducked = false, oil = 0 } = {}) {
  if (p.state === 'gone') {
    return { pursuer: { ...p }, events: [] };
  }
  const t = p.t + dt;
  const eyes = p.eyes.map((x) => Math.max(0, x - dt));
  let gap = p.gap - (PURSUER.speed + PURSUER.accel * t) * dt;
  let bites = p.bites;
  let reached = p.reached;
  const events = [];

  if (!reached && gap - PURSUER.bite <= (PURSUER.speed + PURSUER.accel * t) * PURSUER.reach) {
    reached = true;
    events.push({ type: 'pursuerReach' });
  }

  let gone = false;
  if (gap <= PURSUER.bite) {
    const raw = ducked ? PURSUER.biteDmg / 2 : PURSUER.biteDmg;
    const dmg = Math.min(raw, Math.max(0, oil - PURSUER.keep));
    bites += 1;
    gap = PURSUER.back;
    reached = false;
    events.push({ type: 'pursuerBite', dmg });
    if (bites >= PURSUER.maxBites) {
      gone = true;
      events.push({ type: 'pursuerGone' });
    }
  }

  return {
    pursuer: { ...p, t, eyes, gap, bites, reached, state: gone ? 'gone' : p.state },
    events,
  };
}
