// UNTOUCHED streak (P7b): stops cleared without a hit in a row. Pure: every call returns new objects.
export const WICK_BONUS = 0.1; // each wick adds a tenth of the stop's points
export const makeStreak = () => ({ wicks: 0, best: 0, hits: 0, stops: 0 });

/** The player was hit: all wicks go out. */
export function streakHit(st) {
  const events = st.wicks > 0 ? [{ type: 'streakBroken', lost: st.wicks }] : [];
  return { streak: { ...st, wicks: 0, hits: st.hits + 1 }, events };
}

/** A stop ended. Untouched (no hit during it, not timed out) lights a wick and pays a tenth of the stop's points per wick held. */
export function streakStop(st, { hit, timedOut, stopPoints }) {
  if (hit || timedOut) return { streak: { ...st, stops: st.stops + 1 }, events: [], bonus: 0 };
  const wicks = st.wicks + 1;
  return {
    streak: { ...st, wicks, best: Math.max(st.best, wicks), stops: st.stops + 1 },
    events: [{ type: 'untouched', wicks }],
    bonus: Math.round(Math.max(0, stopPoints) * WICK_BONUS * wicks),
  };
}
