// foot speed while it touches the ground, not the average over the whole swing (measured from the clips)
export const GAIT = { shamble: 1.4, lurch: 3.2 };

export function smoothSpeed(prev, dist, dt, tau = 0.2) {
  if (!(dt > 0)) return prev;
  let inst = dist / dt;
  if (!Number.isFinite(inst)) inst = 0;
  if (inst > 8) inst = 8;
  return prev + (inst - prev) * (1 - Math.exp(-dt / tau));
}

export function pickGait(cur, speed) {
  const walking = cur === 'shamble' || cur === 'lurch';
  if (speed < (walking ? 0.12 : 0.25)) return 'stand';
  if (speed > (cur === 'lurch' ? 1.8 : 2.2)) return 'lurch';
  return 'shamble';
}

export function gaitRate(name, speed, bodyScale = 1) {
  const rate = speed / (GAIT[name] * bodyScale);
  if (rate < 0.5) return 0.5;
  if (rate > 2) return 2;
  return rate;
}
