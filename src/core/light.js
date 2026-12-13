// FILE: src/core/light.js
// Pure logic: the lit test, weather/lightning scheduling. No three.js, no DOM,
// no Math.random — randomness comes from the rng() passed in (float in [0,1)).

import { dist } from './vec.js';

const FLASH_TIME = 0.25; // seconds a lightning flash lasts
const NEXT_MIN = 6; // seconds between strikes (6..14)
const NEXT_SPAN = 8;

/**
 * isLit(point, ctx /* {lanternPos, radius, zones:[{center, radius}], lightning: bool} *\/) → bool
 * A point is lit if it is inside the lantern radius, inside a lit zone, or
 * lightning is flashing. Callers set ctx.lightning only for outdoor areas
 * (town level), per the "outdoor areas only" rule.
 */
export function isLit(point, ctx) {
  if (!point || !ctx) return false;

  const radius = ctx.radius || 0;
  if (radius >= 0 && ctx.lanternPos && dist(point, ctx.lanternPos) <= radius) return true;

  const zones = ctx.zones || [];
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    if (!z || !z.center) continue;
    if (dist(point, z.center) <= (z.radius || 0)) return true;
  }

  return !!ctx.lightning;
}

/** makeWeather(rng) → { flash: 0, next /* 6..14 *\/ } */
export function makeWeather(rng) {
  return { flash: 0, next: NEXT_MIN + rng() * NEXT_SPAN };
}

/**
 * updateWeather(w, dt, rng) → { weather, struck: bool }
 * While flashing, flash counts down to 0 (no new strikes on that frame).
 * Otherwise `next` counts down; at <= 0 a strike fires: struck=true,
 * flash=0.25, next = 6 + rng()*8.
 */
export function updateWeather(w, dt, rng) {
  if (w.flash > 0) {
    return { weather: { ...w, flash: Math.max(0, w.flash - dt) }, struck: false };
  }
  const next = w.next - dt;
  if (next <= 0) {
    return {
      weather: { flash: FLASH_TIME, next: NEXT_MIN + rng() * NEXT_SPAN },
      struck: true,
    };
  }
  return { weather: { ...w, next }, struck: false };
}

/** lightningActive(w) → bool */
export const lightningActive = (w) => w.flash > 0;
