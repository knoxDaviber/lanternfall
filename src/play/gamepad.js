// Gamepad: pure mapping from a standard-layout pad to aim, fire, duck, flare and pause, plus "prompts follow the last device".
// RT fires, LT ducks, X flares, Start pauses, right stick aims (power-2 curve, slower on a target).
export const DEAD = 0.15, SLOW = 0.45, NEAR_DEG = 4, SPEED = 1.1; // SPEED: screen heights per second at full deflection

/** Stick axis to -1..1: dead zone removed, then squared so small pushes are fine and the edge is fast. */
export function curve(a) {
  const m = Math.abs(a);
  if (m <= DEAD) return 0;
  const t = Math.min(1, (m - DEAD) / (1 - DEAD));
  return Math.sign(a) * t * t;
}

/** True when the aim ray passes within `deg` degrees of any target point. dir is a unit vector. */
export function nearTarget(origin, dir, targets, deg = NEAR_DEG) {
  const cos = Math.cos((deg * Math.PI) / 180);
  for (const t of targets) {
    const v = [t[0] - origin[0], t[1] - origin[1], t[2] - origin[2]], len = Math.hypot(...v);
    if (len > 1e-6 && (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / len >= cos) return true;
  }
  return false;
}

export const makePadState = () => ({ fire: false, flare: false, start: false, a: false });

/** One frame. pad: {axes, buttons[{pressed}]} (standard mapping). Returns the next state and what the pad asks for now.
 *  dx, dy are screen pixels to move the aim by; fire/flare/pause fire once per press; duck is held. */
export function padStep(state, pad, dt, o = {}) {
  const h = o.height || 720, slow = o.near ? SLOW : 1;
  const b = (i) => !!pad?.buttons?.[i]?.pressed, ax = (i) => pad?.axes?.[i] || 0;
  const now = { fire: b(7), flare: b(2), start: b(9), a: b(0) };
  const x = curve(ax(2)), y = curve(ax(3));
  return {
    state: now,
    dx: x * SPEED * h * slow * dt, dy: y * SPEED * h * slow * dt,
    fire: now.fire && !state.fire, flare: now.flare && !state.flare, pause: now.start && !state.start, confirm: now.a && !state.a,
    duck: b(6),
    active: !!pad && (x !== 0 || y !== 0 || b(6) || now.fire || now.flare || now.start || now.a),
  };
}

// ---- prompts follow the last device used ----
export const device = { last: 'kbm' };
export function noteDevice(d) { device.last = d; }
/** Rewrites key prompts for the pad or the touch buttons when that was the last thing used. */
export function padify(text, d = device.last) {
  if (d === 'touch') return text
    .replace('Hold Space or the right button', 'Hold DUCK').replace('Hold Space or right mouse', 'Hold DUCK').replace('Hold Space', 'Hold DUCK').replace('HOLD SPACE TO DUCK', 'HOLD DUCK')
    .replace('Mouse to aim', 'Slide to turn and aim').replace('Left click to fire', 'Tap to fire')
    .replace('Flare the lamp with Q', 'Flare the lamp with FLARE').replace('Q to flare the lamp', 'FLARE burns them back')
    .replace('Hold E to shutter it', 'Hold HOOD to hide').replace('Hold E', 'Hold HOOD').replace(' \u00b7 Esc to pause', '')
    .replace('Click anywhere', 'Tap anywhere').replace(' (Esc)', '').replace('(Q)', '(FLARE)');
  if (d !== 'pad') return text;
  return text
    .replace('Hold Space or the right button', 'Hold LT').replace('Hold Space or right mouse', 'Hold LT').replace('Hold Space', 'Hold LT').replace('HOLD SPACE', 'HOLD LT')
    .replace('Mouse to aim', 'Right stick to aim').replace('Left click to fire', 'RT to fire')
    .replace('Flare the lamp with Q', 'Flare the lamp with X').replace('Q to flare the lamp', 'X to flare the lamp')
    .replace('Esc to pause', 'Start to pause').replace('(Q)', '(X)').replace('(Esc)', '(Start)');
}

/** Reads the first connected pad each frame and drives the game through the same calls as the mouse and keys. */
export function createGamepad(ctx) {
  let st = makePadState();
  return function poll(dt) {
    const pad = (navigator.getGamepads?.() || []).find((p) => p && p.connected);
    if (!pad) { ctx.input.duckPad = false; return; }
    const r = padStep(st, pad, dt, { height: innerHeight, near: ctx.near?.() });
    st = r.state;
    if (r.active) noteDevice('pad');
    if (r.pause) ctx.pause();
    if (r.confirm) ctx.confirm?.(); // B2: menus are paused, so before the pause check
    if (ctx.paused()) { ctx.input.duckPad = false; return; }
    if (r.dx || r.dy) ctx.moveAim(r.dx, r.dy);
    ctx.input.duckPad = r.duck;
    if (r.fire) ctx.fire();
    if (r.flare) ctx.flare();
  };
}
