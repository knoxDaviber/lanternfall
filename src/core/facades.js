// Pure: the boxes that make a town doorway a small stone room instead of a lone front wall.
// Local frame of a layout door: +z looks at the rail, x across, y up. Each box: {kind, size:[w,h,d], at:[x,y,z]}.
export const DOOR_W = 3.4, DOOR_H = 3.3, DOOR_DEPTH = 3.2;

export function doorShell(side = 1) {
  const t = 0.22, hw = DOOR_W / 2, d = DOOR_DEPTH;
  return [
    { kind: 'side', size: [t, DOOR_H, d], at: [-hw + t / 2, DOOR_H / 2, -d / 2] },
    { kind: 'side', size: [t, DOOR_H, d], at: [hw - t / 2, DOOR_H / 2, -d / 2] },
    { kind: 'back', size: [DOOR_W, DOOR_H, t], at: [0, DOOR_H / 2, -d] },
    { kind: 'roof', size: [DOOR_W + 0.4, 0.25, d + 0.4], at: [0, DOOR_H + 0.1, -d / 2] },
    // boards nailed across the opening, a gap left between them so the dark behind still reads
    { kind: 'board', size: [1.6, 0.16, 0.06], at: [0, 2.15, 0.08] },
    { kind: 'board', size: [1.6, 0.16, 0.06], at: [0, 1.55, 0.08] },
  ];
}

/**
 * F6 (2): where the street still has holes. `fronts` are the buildings of ONE side [{d, w}] (centre along the rail, width).
 * Returns fillers [{d, w, kind}] for every gap over `maxGap` that lies within `reach` of a stop distance in `stopDs`.
 * A gap of up to 3 m gets a low wall; a wider one a narrower house (pieces at most 8 m wide).
 */
export function closeGaps(fronts, stopDs, maxGap = 1.5, reach = 25) {
  const f = [...fronts].sort((a, b) => a.d - b.d);
  const out = [];
  for (let i = 0; i + 1 < f.length; i++) {
    const s = f[i].d + f[i].w / 2, e = f[i + 1].d - f[i + 1].w / 2;
    if (e - s <= maxGap) continue;
    for (const sd of stopDs) {
      const a = Math.max(s, sd - reach), b = Math.min(e, sd + reach);
      if (b - a < 0.3) continue;
      const n = Math.ceil((b - a) / 8), w = (b - a) / n;
      for (let k = 0; k < n; k++) out.push({ d: a + w * (k + 0.5), w, kind: w <= 3 ? 'wall' : 'house' });
      break; // one stop's reach is enough
    }
  }
  return out;
}

/** F6 (4): what the front of house number `i` shows. Half have a barred door; one in six a lit upstairs window. */
export function frontPlan(i) {
  return { door: i % 2 === 0, lit: i % 6 === 3 };
}

/** F6 (6): buildings may turn about the vertical only. True when a placed rotation is yaw-only. */
export function yawOnly(rot) {
  return Math.abs(rot.x || 0) < 1e-9 && Math.abs(rot.z || 0) < 1e-9;
}
