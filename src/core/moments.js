// Moments: pure beat detector. Feed it each batch of core events (one fire() or one update step) with the sim clock;
// it returns the beats earned. Slow motion is rationed to one per SLOW_GAP seconds; stamps are not.
import { stopCleared } from './waves.js';

export const SLOW_GAP = 20;
const LAST_SECS = 0.5;
const BEATS = { // kind -> [stamp, slowSecs]
  quickDraw: ['QUICK DRAW', 0.6], chain: ['CHAIN', 0.5], lastSecond: ['JUST IN TIME', 0], trickShot: ['TRICK SHOT', 0],
  bossFinish: ['THE LAST WICK', 1.2], perfectStop: ['PERFECT', 0], windupBreak: ['BROKEN', 0], perfect: ['PERFECT', 0], windupKill: ['CUT SHORT', 0],
  splendid: ['SPLENDID!', 0], marvellous: ['MARVELLOUS!', 0], sharpEye: ['SHARP EYE!', 0],
};
// praise for aim: rare enough to mean something
export const PRAISE = new Set(['splendid', 'marvellous', 'sharpEye']);

export const BEAT_SOUND = { windupBreak: 'hit_cloth', windupKill: 'headshot', splendid: 'm_perfect', marvellous: 'm_trickShot', sharpEye: 'm_perfect' }; // others use 'm_' + kind
export const makeMoments = () => ({ lastSlow: -Infinity, counts: {}, heads: 0, shots: 0 });

export function feedMoments(m, events, t) {
  const counts = { ...m.counts };
  const kinds = [];
  let kills = 0;
  let { heads = 0, shots = 0 } = m;
  const praise = [];
  for (const e of events) {
    if (e.type === 'miss') { heads = 0; shots = 0; }
    else if (e.type === 'playerHit') heads = 0;
    else if (e.type === 'killed' && !e.blast) { // a barrel's work is not your aim
      heads = e.headshot ? heads + 1 : 0;
      if (heads === 3) praise.push('splendid'); else if (heads >= 6 && (heads - 6) % 5 === 0) praise.push('marvellous');
    }
    if (e.type === 'countStart') counts[e.id] = { time: e.time, left: e.time };
    else if (e.type === 'countTick' && counts[e.id]) counts[e.id] = { ...counts[e.id], left: e.frac * counts[e.id].time };
    else if (e.type === 'countSave') { if (counts[e.id] && counts[e.id].left <= LAST_SECS) kinds.push('lastSecond'); delete counts[e.id]; }
    else if (e.type === 'countFail') delete counts[e.id];
    else if (e.type === 'duelWon') kinds.push('quickDraw');
    else if (e.type === 'killed') kills++;
    else if (e.type === 'm_perfect') kinds.push('perfect');
    else if (e.type === 'windupBreak' || e.type === 'windupKill') kinds.push(e.type);
    else if (e.type === 'spitShot') kinds.push('trickShot');
    else if (e.type === 'bossDying') kinds.push('bossFinish');
    else if (e.type === 'stopGrade' && e.grade === 'S') kinds.push('perfectStop');
  }
  if (kills >= 3) kinds.push('chain');
  // fire() sends 'shot' and then 'miss' in one batch: count the shot only once it is known to be true
  if (events.some((e) => e.type === 'shot') && !events.some((e) => e.type === 'miss')) {
    shots++;
    if (shots === 10) praise.push('sharpEye'); else if (shots % 25 === 0) praise.push('marvellous');
  }
  kinds.push(...praise); // last: the stamp on screen is the newest, and praise is the rarest
  let lastSlow = m.lastSlow;
  const moments = kinds.map((kind) => {
    const [stamp, want] = BEATS[kind];
    const slow = want > 0 && t - lastSlow >= SLOW_GAP ? want : 0;
    if (slow) lastSlow = t;
    return { kind, stamp: kind === 'chain' ? `CHAIN x${kills}` : stamp, slow };
  });
  return { state: { lastSlow, counts, heads, shots }, moments };
}

// J4: the last enemy of a stop goes down hard: seconds of slow motion for your own shot. Outside the SLOW_GAP ration.
export const FINISH = { body: 0.35, head: 0.55, rate: 0.3 };
const NOT_AIM = new Set(['barrelBurst', 'blast', 'setSuccess', 'crush', 'ropeCut']);

export function finisher(events, game, calmMotion) {
  if (calmMotion || game.phase !== 'stop' || game.boss || game.pursuer) return 0;
  const stop = game.level.stops[game.rider.stopIndex];
  if (stop?.chase || stop?.runaway) return 0;
  if (!events.some((e) => e.type === 'shot') || events.some((e) => NOT_AIM.has(e.type))) return 0;
  const kills = events.filter((e) => e.type === 'killed' && !e.blast);
  if (!kills.length || !stopCleared(game.director) || game.enemies.some((e) => e.alive && e.type !== 'lamplighter')) return 0;
  return kills.some((e) => e.headshot) ? FINISH.head : FINISH.body;
}
