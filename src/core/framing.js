// Stop framing: a named angle gives a default look point (stop-local [right, up, ahead]) and a field of view.
export const BASE_FOV = 70;
export const FRAMES = {
  front: { look: [0, 1.5, 12], fov: 70 },
  far: { look: [0, 1.5, 22], fov: 54 },
  mob: { look: [0, 1.2, 8], fov: 80 },
  side: { look: [-10, 1.5, 4], fov: 70 },
  up: { look: [0, 8, 10], fov: 74 },
  down: { look: [0, -3, 8], fov: 66 },
  back: { look: [0, 1.5, -12], fov: 70 },
};
/** framing(stopDef) → { look, fov }: an explicit `look` wins over the frame's; no frame means the old defaults. */
export function framing(sdef = {}) {
  const f = FRAMES[sdef.frame];
  return { look: Array.isArray(sdef.look) ? sdef.look : f ? f.look : [0, 1.5, 12], fov: f ? f.fov : BASE_FOV };
}
/** Stops of one chapter that repeat a frame or an intent three times running. */
export function repeats(stops) {
  const bad = [];
  for (const key of ['frame', 'intent'])
    for (let i = 2; i < stops.length; i++) {
      const v = stops[i][key];
      if (v && v === stops[i - 1][key] && v === stops[i - 2][key]) bad.push(`${key} "${v}" at stop ${i}`);
    }
  return bad;
}
