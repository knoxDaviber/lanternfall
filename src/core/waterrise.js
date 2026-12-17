// The water climbs over the rail and the cart's lip, then stops, perfectly still (galleries stop 7).
// Pure: height offset (metres) of the water plane at `t` seconds after the stop began; `leave` seconds since the cart moved on (or -1).
export const RISE_DEFAULT = { from: 2, to: 5, height: 1.1, down: 2 };
const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => Math.max(0, Math.min(1, k));
export function waterRiseHeight(t, def = RISE_DEFAULT, leave = -1) {
  const d = { ...RISE_DEFAULT, ...def };
  const up = ease(clamp01((t - d.from) / (d.to - d.from)));
  if (leave < 0) return d.height * up;
  return d.height * up * (1 - ease(clamp01(leave / d.down)));
}
/** Eyes of the face under the surface: 0 shut, 1 open. They open one second after the water has stopped. */
export function faceEyes(t, def = RISE_DEFAULT) {
  const d = { ...RISE_DEFAULT, ...def };
  return clamp01((t - d.to - 1) / 0.6);
}
