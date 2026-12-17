// B8: the chapel congregation. Pure: which phase the sitters are in, and a head's turn that only advances while nobody is looking at it.
export const CONG = { turnStop: 6, turnSecs: 1.2, bowSecs: 0.8, seenCos: 0.55 };

/** 'facing' before the scare stop, 'turn' at it, 'dark' (bowed and dark) after it. Stops are numbered as in data/ch3.js. */
export function congPhase(stopIndex) {
  if (stopIndex < CONG.turnStop) return 'facing';
  return stopIndex === CONG.turnStop ? 'turn' : 'dark';
}

/** {turn 0..1 toward the cart, bow 0..1, dark 0..1} after dt; a sitter in view (`seen`) does not move, so nobody sees it happen. */
export function stepSitter(s, phase, seen, dt) {
  if (seen) return s;
  const to = (v, target, secs) => v + Math.sign(target - v) * Math.min(Math.abs(target - v), dt / secs);
  if (phase === 'turn') return { turn: to(s.turn, 1, CONG.turnSecs), bow: to(s.bow, 0, CONG.bowSecs), dark: s.dark };
  if (phase === 'dark') return { turn: to(s.turn, 0, CONG.bowSecs), bow: to(s.bow, 1, CONG.bowSecs), dark: to(s.dark, 1, CONG.bowSecs) };
  return s;
}

/** True when the point is inside the view cone: cos of the angle between the look direction and the direction to it. */
export function inSight(eye, look, p, cos = CONG.seenCos) {
  const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], d = Math.hypot(dx, dy, dz) || 1e-9;
  return (dx * look[0] + dy * look[1] + dz * look[2]) / d > cos;
}
