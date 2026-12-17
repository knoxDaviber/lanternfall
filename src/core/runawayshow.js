// F7: what the runaway ride looks and sounds like. Pure: shake and wind grow with the cart's speed; the barricade at the end is whole if braked, splinters if not.
import { RUNAWAY } from './runaway.js';

/** {shake, wind} in 0..1 from the runaway record (null = ordinary ride: none). */
export function runawayFeel(r) {
  if (!r || r.state === 'crashed') return { shake: 0, wind: 0 };
  const k = Math.max(0, Math.min(1, (r.speed - 1) / Math.max(0.01, r.target - 1)));
  return { shake: 0.15 + 0.85 * k, wind: 0.25 + 0.75 * k };
}

/** The barricade ahead of the cart: 'up' while it runs away, 'whole' when the brake held, 'splinters' once it crashed, else 'none'. */
export function barricadeState(r) {
  if (!r) return 'none';
  if (r.state === 'run') return 'up';
  if (r.state === 'held') return 'whole';
  if (r.state === 'crashed') return 'splinters';
  return 'none';
}
export const FEEL = { rangeM: 5, ahead: RUNAWAY.time };
