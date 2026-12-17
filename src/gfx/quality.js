// Graphics tier, chosen once at start from the device (never from FPS, which oscillates).
// Phones: pixel ratio at most 1.5, no bloom, no shadow maps; light slots stay 12 (intensity 0, never fewer: CLAUDE.md).
export const TOUCH_INSET = 96; // px: HUD clears the 64 px touch buttons plus a 16 px gap on both sides

export function qualityFor({ coarse = false, dpr = 1, width = 1280 } = {}) {
  if (coarse || width < 900) return { tier: 'phone', maxRatio: Math.min(dpr, 1.5), minRatio: 0.7, bloom: 0, shadows: false, lights: 12 };
  return { tier: 'desktop', maxRatio: Math.min(dpr, 1.5), minRatio: 0.7, bloom: 1, shadows: true, lights: 12 };
}

/** Rough HUD boxes {x,y,w,h} in a w x h touch screen: the corner groups the buttons would otherwise cover. */
export function hudBoxes(w, h, inset = TOUCH_INSET) {
  return [
    { id: 'chapter', x: inset, y: 16, w: 200, h: 16 },
    { id: 'score', x: w - inset - 150, y: 16, w: 150, h: 40 },
    { id: 'oil', x: inset, y: h - 16 - 132, w: 70, h: 132 },
    { id: 'ammo', x: w - inset - 120, y: h - 16 - 40, w: 120, h: 40 },
  ];
}
