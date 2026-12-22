// C5: the sluice gate that drops behind the cart and holds the Pursuer. Pure: its parts, its fall, where the thing waits.
export const GATE = { back: 4, raised: 2.7, hang: 0.8, fall: 0.35, held: 5 }; // metres and seconds

export const IRON = 0x585a62, RUST = 0x765040;

/** Boxes in the gate's own frame: x across the track, y up, z along it. `door` parts move. */
export const GATE_PARTS = [
  ...[-2.6, 2.6].map((x) => ({ size: [0.5, 4.2, 0.4], at: [x, 2.1, 0], color: IRON })),
  { size: [5.7, 0.4, 0.45], at: [0, 4.3, 0], color: IRON },
  ...Array.from({ length: 13 }, (_, i) => ({ size: [0.12, 2.7, 0.12], at: [-2.1 + i * 0.35, 1.35, 0], color: RUST, door: true })),
  ...[0.12, 1.35, 2.6].map((y) => ({ size: [4.5, 0.24, 0.2], at: [0, y, 0], color: IRON, door: true })),
];

/** Height of the door's foot `t` seconds after the cart has parked. */
export function doorHeight(t) {
  const k = Math.max(0, Math.min(1, (t - GATE.hang) / GATE.fall));
  return GATE.raised * (1 - k * k);
}

/** Seconds since the cart parked at a gate stop, or null before that and at any other stop. */
export function gateTime(g) {
  const st = g.level.stops?.[g.rider.stopIndex];
  return st?.gate && g.rider.state === 'stopped' && g.stopStats ? g.t - g.stopStats.t0 : null;
}
