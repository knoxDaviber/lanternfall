export const TURN_YAW = 0.42;
export const TURN_PITCH = 0.23;

const SWAY_X = 0.012;
const SWAY_PERIOD = 2.1;
const ROLL_A = 0.006;
const ROLL_A_PERIOD = 2.7;
const ROLL_B = 0.004;
const ROLL_B_PERIOD = 1.7;
const JOINT_PERIOD = 1.6;
const JOINT_DEPTH = 0.012;
const JOINT_WIDTH = 0.09;
const JOINT_GAP = 0.2;
const JOINT_PHASE = 0.1;

function jointShape(p) {
  let best = 0;
  const first = JOINT_PHASE;
  const second = JOINT_PHASE + JOINT_GAP;
  for (const start of [first, second]) {
    const u = (p - start) / JOINT_WIDTH;
    if (u > 0 && u < 1) {
      const s = Math.sin(Math.PI * u);
      const v = s * s;
      if (v > best) best = v;
    }
  }
  return best;
}

export function cartSway(t, calm) {
  if (calm || !Number.isFinite(t)) return { x: 0, y: 0, roll: 0 };
  const w = (Math.PI * 2) / SWAY_PERIOD;
  const x = SWAY_X * Math.sin(w * t);
  const roll =
    ROLL_A * Math.sin(((Math.PI * 2) / ROLL_A_PERIOD) * t) +
    ROLL_B * Math.sin(((Math.PI * 2) / ROLL_B_PERIOD) * t);
  let p = t % JOINT_PERIOD;
  if (p < 0) p += JOINT_PERIOD;
  const shape = jointShape(p);
  const y = shape > 0 ? -JOINT_DEPTH * shape : 0;
  return { x, y, roll };
}

export function counterTurn(aim, turn) {
  const ax = aim && Number.isFinite(aim.x) ? aim.x : 0;
  const ay = aim && Number.isFinite(aim.y) ? aim.y : 0;
  const tr = Number.isFinite(turn) ? { x: turn, y: turn } : turn || { x: 1, y: 1 }; // touch turns by its own amount each way
  return { x: -ay * TURN_PITCH * tr.y, y: ax * TURN_YAW * tr.x };
}
