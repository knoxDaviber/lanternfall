// Recoil shape for a struck enemy: 0 at the hit, peaks early, exactly 0 again at JOLT seconds.
export const JOLT = 0.3;
export const HITSTOP = 0.06;
export function joltCurve(t) {
  if (!(t > 0) || t >= JOLT) return 0;
  const u = t / JOLT;
  return Math.min(1, Math.sin(Math.PI * Math.pow(u, 0.5)) * (1 - u) * 1.6);
}
