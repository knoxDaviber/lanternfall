export const CHASE = {
  from: 9,
  to: 2.4,
  side: 2.2,
  near: 1.2,
  close: 5,
  windup: 0.8,
  dmg: 8,
  gap: 1.4,
};

const EPS = 1e-9;

export function makeRunners(def, ids) {
  const gap = def?.gap ?? CHASE.gap;
  const safe = !!def?.safe;
  return ids.map((id, index) => {
    const side = index % 2 === 0 ? -1 : 1;
    return {
      id,
      state: 'wait',
      t: 0,
      delay: index * gap,
      side,
      right: side * CHASE.side,
      ahead: CHASE.from,
      safe,
    };
  });
}

export function updateRunner(r, dt) {
  switch (r.state) {
    case 'wait': {
      const t = r.t + dt;
      if (t >= r.delay - EPS) {
        return { runner: { ...r, state: 'run', t: 0 }, events: [] };
      }
      return { runner: { ...r, t }, events: [] };
    }
    case 'run': {
      const t = r.t + dt;
      if (t >= CHASE.close - EPS) {
        return {
          runner: {
            ...r,
            state: 'windup',
            t: 0,
            ahead: CHASE.to,
            right: r.side * CHASE.near,
          },
          events: [],
        };
      }
      const k = Math.min(1, t / CHASE.close);
      const ahead = CHASE.from + (CHASE.to - CHASE.from) * k;
      const right = r.side * (CHASE.side + (CHASE.near - CHASE.side) * k);
      return { runner: { ...r, t, ahead, right }, events: [] };
    }
    case 'windup': {
      const t = r.t + dt;
      if (t >= CHASE.windup - EPS) {
        return {
          runner: { ...r, state: 'gone', t },
          events: [{ type: 'claw', id: r.id, dmg: r.safe ? 0 : CHASE.dmg }],
        };
      }
      return { runner: { ...r, t }, events: [] };
    }
    default:
      return { runner: { ...r }, events: [] };
  }
}

export function runnerPos(frame, r) {
  const tangent = frame.tangent;
  const fx = tangent[0];
  const fz = tangent[2];
  const mag = Math.hypot(fx, fz);
  let forwardX;
  let forwardZ;
  if (mag < EPS) {
    forwardX = 0;
    forwardZ = 1;
  } else {
    forwardX = fx / mag;
    forwardZ = fz / mag;
  }
  const rightX = -forwardZ;
  const rightZ = forwardX;
  const pos = frame.pos;
  return [
    pos[0] + rightX * r.right + forwardX * r.ahead,
    pos[1],
    pos[2] + rightZ * r.right + forwardZ * r.ahead,
  ];
}
