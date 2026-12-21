// B9: the Lamplighter. His flame still burns, so the dark cannot make a Hollow of him: Hollows that come near it
// flinch and circle. Saved, he gives what he carries and walks on; with his lamp out he is one of them.
// Pure: no three, no DOM. States: waiting, walk, then gift -> leaving, or snuffed (-> a Hollow, game.js).

export const LAMP_RADIUS = 3.5;
export const TURN_TIME = 1;
export const GIFT_TIME = 2.2;
const LEAVE_TIME = 4, LEAVE_SPEED = 1.6;

const isHim = (e) => e?.type === 'lamplighter' && e.alive;
export const lampLit = (e) => isHim(e) && e.state !== 'snuffed' && e.state !== 'waiting';
/** Still on his way: nothing given yet, lamp burning. */
export const onHisWay = (e) => isHim(e) && (e.state === 'walk' || e.state === 'waiting');

/** Where he stops to give: an escort at the end of his road, a man with a gift at his first turning (in view). */
export const atGiftSpot = (def, wp, len) => (def?.escort ? wp >= len : !!def?.crate && wp >= Math.min(2, len));

/** gift, leaving and snuffed. */
export function updateGiven(e, dt, playerPos) {
  const n = { ...e, t: e.t + dt }, events = [];
  if (e.state === 'snuffed') {
    if (n.t >= TURN_TIME) { events.push({ type: 'lampTurn', id: n.id }); n.alive = false; }
  } else if (e.state === 'gift') {
    if (n.t >= GIFT_TIME) { n.state = 'leaving'; n.t = 0; }
  } else { // leaving: on into the dark, away from the cart
    const dx = e.pos[0] - playerPos[0], dz = e.pos[2] - playerPos[2], l = Math.hypot(dx, dz) || 1;
    n.pos = [e.pos[0] + dx / l * LEAVE_SPEED * dt, e.pos[1], e.pos[2] + dz / l * LEAVE_SPEED * dt];
    if (n.t >= LEAVE_TIME) n.alive = false;
  }
  return { enemy: n, events };
}

/** The lamp (a position) whose light `p` stands in, or null. */
export const lampAt = (p, lamps) => (lamps || []).find((c) => Math.hypot(p[0] - c[0], p[2] - c[2]) < LAMP_RADIUS) || null;

/** A point just outside the light, a step round it toward `goal`: how a Hollow circles. */
export function skirt(p, lamp, goal) {
  const a = Math.atan2(p[0] - lamp[0], p[2] - lamp[2]), b = Math.atan2(goal[0] - lamp[0], goal[2] - lamp[2]);
  const turn = Math.sin(b - a) >= 0 ? 0.6 : -0.6, r = LAMP_RADIUS + 0.6;
  return [lamp[0] + Math.sin(a + turn) * r, goal[1], lamp[2] + Math.cos(a + turn) * r];
}
