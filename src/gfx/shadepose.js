export const RECOVER = 0.8;

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => x * x * (3 - 2 * x);

export function shadePose({ state, windup, rt, speed, t, phase, lit }) {
  let lean, scaleY, bobY, swayX, tendrilLift, skirtFlare;

  if (state === 'windup') {
    const e = smooth(clamp01(windup));
    lean = -0.5 * e;
    scaleY = 1 + 0.35 * e;
    bobY = 0.02 * Math.sin(t * 1.1 + phase) + 0.1 * e;
    swayX = 0.04 * Math.sin(t * 20 + phase) * e;
    tendrilLift = 1.1 * e;
    skirtFlare = 0.5 * e;
  } else if (state === 'recover') {
    const k = clamp01(rt / RECOVER);
    const p = smooth(Math.min(1, k / 0.2));
    const q = k < 0.2 ? 0 : (k - 0.2) / 0.8;
    const a = p * (1 - smooth(q));
    lean = 0.9 * a;
    scaleY = 1 + 0.5 * a;
    bobY = -0.1 * a;
    swayX = 0;
    tendrilLift = 1.2 * a;
    skirtFlare = 0.8 * a;
  } else if (speed > 0.3) {
    lean = 0.26;
    scaleY = 1.1;
    bobY = 0.07 * Math.sin(t * 1.6 + phase);
    swayX = 0.1 * Math.sin(t * 0.9 + phase * 1.3);
    tendrilLift = -0.9;
    skirtFlare = 0.3;
  } else {
    lean = 0;
    scaleY = 1;
    bobY = 0.02 * Math.sin(t * 1.1 + phase);
    swayX = 0;
    tendrilLift = 0;
    skirtFlare = 0;
  }

  const d = 1 - clamp01(lit);
  const outY = 1 + (scaleY - 1) * d;

  return {
    lean: lean * d,
    scaleY: outY,
    scaleXZ: 1 / Math.sqrt(outY),
    bobY: bobY * d,
    swayX: swayX * d,
    tendrilLift: tendrilLift * d,
    skirtFlare: skirtFlare * d,
  };
}
