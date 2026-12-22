// P2: checkpoints. Pure: a snapshot is plain data taken when the cart arrives at a checkpoint stop;
// restore() builds a fresh game from it with the rider just before that stop. No rng state is kept: a retry is a new seed.
import { makeGame } from './game.js';
import { PLAYER } from './player.js';

export const MIN_OIL = 60; // a retry never starts with less

/** True when the stop is a checkpoint (stop 0 always is). */
export const checkpointAt = (level, i) => i === 0 || !!level.checkpoints?.includes(i);

/** What a retry keeps: weapons and ammo, score, finds, grades; transient state (hurt, duck, dark) is dropped. */
export function snapshot(g) {
  const { hurt, flare, darkT, dead, duck, wantDuck, duckHeld, cooldown, ...keep } = g.player;
  return { stopIndex: g.rider.stopIndex, route: g.route, routeSet: !!g.routeSet, findsTotal: g.findsTotal, player: { ...keep }, score: { ...g.score }, finds: g.finds, secretsDone: (g.secretsDone || []).slice(), grades: g.grades.slice(), seed: g.seed, lampKept: !!g.lampKept };
}

/** A fresh game standing just short of the snapshot's stop; oil is at least MIN_OIL (100 at a boss). */
export function restore(level, snap, seed, opts = {}) {
  const boss = !!level.stops[snap.stopIndex]?.boss;
  const oil = boss ? PLAYER.maxOil : Math.max(MIN_OIL, snap.player.oil);
  let g = makeGame(level, seed, oil, opts);
  const stop = level.stops[snap.stopIndex];
  g = {
    ...g,
    player: { ...g.player, ...snap.player, oil },
    route: snap.route || 'main',
    routeSet: !!snap.routeSet, findsTotal: snap.findsTotal ?? g.findsTotal,
    score: { ...snap.score }, finds: snap.finds, secretsDone: (snap.secretsDone || []).slice(), grades: snap.grades.slice(), lampKept: !!snap.lampKept,
    rider: { u: Math.max(0, stop.u - 0.3 / g.rail.length), stopIndex: snap.stopIndex, state: 'moving' },
  };
  return g;
}
