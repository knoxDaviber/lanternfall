// B10: the painted boards of the lampbearers before you, and the one big line of the first ride. Pure; see test/boards.test.js.
import { sampleRail } from './rail.js';
import { floorAt } from './layout.js';

export const BOARD = { w: 2.4, h: 1.5, y: 1.55, letter: 0.25, at: 20, aimBack: 9, maxDist: 18, halfFov: 46, maxFace: 65 };
export const LATERAL = { town: 3.1, mine: 2.1, chapel: 2.5, cavern: 3 }; // metres right of the rail, per set
export const BIG_LINE = { text: 'THE LIGHT IS YOUR LIFE', secs: 6, low: 0.6, period: 2 };

/** Brightness of the big line `t` seconds in: 0 outside, three slow flame flashes, steady with soft flashes. */
export function bigLineAlpha(t, soft = false) {
  if (t < 0 || t >= BIG_LINE.secs) return 0;
  return soft ? 1 : (1 + BIG_LINE.low) / 2 + ((1 - BIG_LINE.low) / 2) * Math.cos((2 * Math.PI * t) / BIG_LINE.period);
}

/** Only chapter 1 from the start: not a retry, not a continue, not another chapter. */
export const showsBigLine = ({ id, atStop = 0, retry = false }) => id === 'gate' && atStop === 0 && !retry;

const rideSpan = (rail, stops, ride) => [(ride > 0 ? stops[ride - 1].u : 0) * rail.length, stops[ride].u * rail.length];

/** A board on the ride that leads to stop `ride`, right of the rail, turned to the coming cart. */
export function placeBoard(rail, layout, stops, spec, set) {
  const [a, b] = rideSpan(rail, stops, spec.ride);
  const s = Math.max(a, Math.min(a + (spec.at ?? BOARD.at), b - 2));
  const { pos, tangent } = sampleRail(rail, s / rail.length);
  const L = LATERAL[set] ?? 2.5, h = Math.hypot(tangent[0], tangent[2]) || 1;
  const x = pos[0] - (tangent[2] / h) * L, z = pos[2] + (tangent[0] / h) * L;
  const from = sampleRail(rail, Math.max(0, s - BOARD.aimBack) / rail.length).pos;
  return { ride: spec.ride, text: spec.text, u: s / rail.length, pos: [x, floorAt(layout, x, z), z], yaw: Math.atan2(from[0] - x, from[2] - z) };
}

/** Seconds of its ride for which the cart has the board in view, near enough and face on. */
export function boardSeconds(rail, stops, board) {
  const [a, b] = rideSpan(rail, stops, board.ride), step = 0.1, n = [Math.sin(board.yaw), Math.cos(board.yaw)];
  let m = 0;
  for (let s = a; s < b; s += step) {
    const { pos, tangent } = sampleRail(rail, s / rail.length);
    const dx = board.pos[0] - pos[0], dz = board.pos[2] - pos[2], d = Math.hypot(dx, dz);
    const off = Math.acos(Math.max(-1, Math.min(1, (dx * tangent[0] + dz * tangent[2]) / (d * Math.hypot(tangent[0], tangent[2]) || 1))));
    const face = Math.acos(Math.max(-1, Math.min(1, -(dx * n[0] + dz * n[1]) / (d || 1))));
    if (d <= BOARD.maxDist && off <= (BOARD.halfFov * Math.PI) / 180 && face <= (BOARD.maxFace * Math.PI) / 180) m += step;
  }
  return m / (rail.speed || 4.5);
}
