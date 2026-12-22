// B10: the painted boards of the lampbearers before you, and the one big line of the first ride. Pure; see test/boards.test.js.
import { sampleRail } from './rail.js';
import { floorAt } from './layout.js';

export const BOARD = { w: 2.4, h: 1.5, y: 1.55, letter: 0.25, at: 20, aimBack: 9, maxDist: 18, halfFov: 46, maxFace: 65 };
export const LATERAL = { town: 3.1, mine: 1.75, chapel: 2.5, cavern: 3 }; // metres right of the rail, per set
export const WIDTH = { mine: 2.05 }; // the tunnel is narrow: a board there stays clear of the rock
export const BIG_LINE = { text: 'THE LIGHT IS YOUR LIFE', secs: 6, low: 0.6, period: 2 };

/** Brightness of the big line `t` seconds in: 0 outside, three slow flame flashes, steady with soft flashes. */
export function bigLineAlpha(t, soft = false) {
  if (t < 0 || t >= BIG_LINE.secs) return 0;
  return soft ? 1 : (1 + BIG_LINE.low) / 2 + ((1 - BIG_LINE.low) / 2) * Math.cos((2 * Math.PI * t) / BIG_LINE.period);
}

/** Only chapter 1 from the start: not a retry, not a continue, not another chapter. */
export const showsBigLine = ({ id, atStop = 0, retry = false }) => id === 'gate' && atStop === 0 && !retry;

// glyph widths of 'IM Fell English SC' in hundredths of the font size (measured); its capitals are 0.7 of it high
const GLYPH = { A: 67, B: 66, C: 72, D: 80, E: 69, F: 64, G: 80, H: 86, I: 43, J: 41, K: 72, L: 71, M: 94, N: 86, O: 83, P: 58, Q: 82, R: 75, S: 51, T: 73, U: 84, V: 66, W: 96, X: 81, Y: 68, Z: 71, ' ': 21, '.': 22, ',': 26, ':': 26, '!': 27, "'": 27 };
const CAP = 0.7, MARGIN = 0.08, SLACK = 0.04; // SLACK: the hand painted lines lean a little
const ems = (line) => [...line].reduce((n, c) => n + (GLYPH[c] ?? 80), 0) / 100;
function wrap(words, max) {
  const lines = [];
  for (const w of words) {
    if (lines.length && ems(`${lines.at(-1)} ${w}`) <= max) lines[lines.length - 1] += ` ${w}`; else lines.push(w);
  }
  return lines;
}

/** B11: how a text is painted. Metres: `letter` cap height, `pitch` line to line, `width`/`height` of the block, `h` of the board. */
export function boardLines(text, w = BOARD.w) {
  const words = text.split(' '), room = w * (1 - 2 * MARGIN);
  let max = room / (BOARD.letter / CAP);
  const lines0 = wrap(words, max), longest = (l) => Math.max(...l.map(ems));
  let lines = lines0;
  for (let w = longest(lines) - 0.05; w > 0; w -= 0.05) { // as few lines as fit, as even as they can be
    const l = wrap(words, w);
    if (l.length > lines0.length || longest(l) > max) break;
    lines = l;
  }
  const letter = Math.min(BOARD.letter, (room * CAP) / longest(lines)); // only one word too long for the board shrinks
  const pitch = letter / CAP, height = letter + (lines.length - 1) * pitch + SLACK;
  return { lines, letter, pitch, width: longest(lines) * pitch, height, h: Math.max(BOARD.h, height / (1 - 2 * MARGIN)) };
}

const rideSpan = (rail, stops, ride) => [(ride > 0 ? stops[ride - 1].u : 0) * rail.length, stops[ride].u * rail.length];

/** A board on the ride that leads to stop `ride`, right of the rail, turned to the coming cart. */
export function placeBoard(rail, layout, stops, spec, set) {
  const [a, b] = rideSpan(rail, stops, spec.ride);
  const s = Math.max(a, Math.min(a + (spec.at ?? BOARD.at), b - 2));
  const { pos, tangent } = sampleRail(rail, s / rail.length);
  const L = LATERAL[set] ?? 2.5, h = Math.hypot(tangent[0], tangent[2]) || 1;
  const x = pos[0] - (tangent[2] / h) * L, z = pos[2] + (tangent[0] / h) * L;
  const from = sampleRail(rail, Math.max(0, s - BOARD.aimBack) / rail.length).pos;
  return { ride: spec.ride, text: spec.text, w: WIDTH[set] ?? BOARD.w, u: s / rail.length, pos: [x, floorAt(layout, x, z), z], yaw: Math.atan2(from[0] - x, from[2] - z) };
}

// the broken signs: nothing on them is advice
export const LITTER = {
  town: { lat: [1.6, 3.2], text: ['BAKERY', 'ROOMS', 'ALE & PORTER', 'FARRIER', 'NO HAWKERS', 'COBBLER', 'CANDLES', 'TEA', 'DRAPER', 'CHANDLER'] },
  mine: { lat: [1.1, 1.7], text: ['No. 2 LEVEL', 'TALLY', 'STORES', 'PUMP HOUSE', 'LAMP ROOM', 'WEIGHMAN'] },
};

/** `n` broken signs spread along the line, on the ground off the rail; clear of boards, secrets, crates and passages. */
export function placeLitter(rail, layout, n, set, keep = [], passages = []) {
  const kind = LITTER[set], out = [];
  if (!kind || !n) return out;
  let k = 7919;
  const rnd = () => (k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 8; tries++) {
      const s = ((i + 0.15 + 0.7 * rnd()) / n) * rail.length;
      const side = (i + tries) % 2 ? 1 : -1, lat = kind.lat[0] + rnd() * (kind.lat[1] - kind.lat[0]);
      const { pos, tangent } = sampleRail(rail, s / rail.length), h = Math.hypot(tangent[0], tangent[2]) || 1;
      const x = pos[0] - (tangent[2] / h) * lat * side, z = pos[2] + (tangent[0] / h) * lat * side;
      if (passages.some((c) => Math.abs(c * rail.length - s) < 10)) continue;
      if (keep.some((q) => Math.hypot(q.pos[0] - x, q.pos[2] - z) < 3)) continue;
      if (layout.blockers.some((c) => x > c.x0 - 0.8 && x < c.x1 + 0.8 && z > c.z0 - 0.8 && z < c.z1 + 0.8)) continue;
      out.push({ pos: [x, floorAt(layout, x, z), z], yaw: Math.atan2(-tangent[0], -tangent[2]) + (rnd() - 0.5) * 1.6, lean: rnd() < 0.65, text: kind.text[Math.floor(rnd() * kind.text.length)] });
      break;
    }
  }
  return out;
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
