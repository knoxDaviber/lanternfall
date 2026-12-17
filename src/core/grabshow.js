// The Grabber show (P4 point 4): what a stranger must see and hear while it holds the cart.
// Pure: reads the game, returns plain data. Presentation (gfx/grabshow.js, main.js) only draws it.
export const SLAP = 0.8;   // s: the hand is on the cart edge, banging, before the body pulls up
export const HOLD = 3.5;   // s: the whole grab (same as the enemy windup)
export const DIM = 0.8;    // everyone else is a fifth dimmer while it holds

/** State of the grab right now, or null when nobody holds the cart. */
export function grabShow(g) {
  const e = (g.enemies || []).find((x) => x.alive && x.type === 'grabber' && x.state === 'windup');
  if (!e) return null;
  const t = Math.min(HOLD, (e.windup || 0) * HOLD);
  const slap = t < SLAP;
  return {
    id: e.id, pos: e.pos, t,
    phase: slap ? 'slap' : 'pull',
    hand: slap ? t / SLAP : 1,                                   // 0..1 the hand coming down on the edge
    dim: DIM,                                                    // brightness of every other enemy
    stream: slap ? 0 : Math.min(1, (t - SLAP) / 0.6),            // oil flowing to it, ramps in
    shootIt: !slap,                                              // "SHOOT IT" at the ring
  };
}

/** Turn one frame's game events into the cues of the show, in the order they must play. */
export function grabCues(events, ids = new Set()) {
  const out = [];
  const claw = new Set();
  for (const ev of events) if (ev.type === 'claw') claw.add(ev.id);
  for (const ev of events) {
    if (ev.type === 'grab') { ids.add(ev.id); out.push({ type: 'grabBang', id: ev.id }); }
    else if (ev.type === 'vanished' && claw.has(ev.id)) { ids.delete(ev.id); out.push({ type: 'grabGulp', id: ev.id }); }
    else if (ev.type === 'killed' && ids.has(ev.id)) { ids.delete(ev.id); out.push({ type: 'grabDrop', id: ev.id }); }
  }
  return out;
}
