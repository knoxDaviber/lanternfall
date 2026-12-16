// The chapel blackout: a 0..1 level that rises fast at `at` seconds into a stop and falls slowly
// when `secs` are up or the stop is clear. Pure; game.js owns the state.
export const BLACKOUT = { rise: 0.3, fall: 2, dark: 0.85, reach: 0.45 };

/** stepBlackout(level, dt, def, since, over) → new level. `over` = stop cleared or left. */
export function stepBlackout(level, dt, def, since, over) {
  const on = !!def && !over && since >= def.at && since < def.at + def.secs;
  const next = on ? level + dt / BLACKOUT.rise : level - dt / BLACKOUT.fall;
  return Math.min(1, Math.max(0, next));
}

/** darkWith(dark, level) → the stop's dark pulled up to at least 0.85 at full blackout. */
export const darkWith = (dark, level) => (dark < BLACKOUT.dark ? dark + (BLACKOUT.dark - dark) * level : dark);
