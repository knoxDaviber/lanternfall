// Moments: pure beat detector. Feed it each batch of core events (one fire() or one update step) with the sim clock;
// it returns the beats earned. Slow motion is rationed to one per SLOW_GAP seconds; stamps are not.
export const SLOW_GAP = 20;
const LAST_SECS = 0.5;
const BEATS = { // kind -> [stamp, slowSecs]
  quickDraw: ['QUICK DRAW', 0.6], chain: ['CHAIN', 0.5], lastSecond: ['JUST IN TIME', 0], trickShot: ['TRICK SHOT', 0],
  bossFinish: ['THE LAST WICK', 1.2], perfectStop: ['PERFECT', 0], windupBreak: ['BROKEN', 0], perfect: ['PERFECT', 0], windupKill: ['CUT SHORT', 0],
};

export const BEAT_SOUND = { windupBreak: 'hit_cloth', windupKill: 'headshot' }; // others use 'm_' + kind
export const makeMoments = () => ({ lastSlow: -Infinity, counts: {} });

export function feedMoments(m, events, t) {
  const counts = { ...m.counts };
  const kinds = [];
  let kills = 0;
  for (const e of events) {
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
  let lastSlow = m.lastSlow;
  const moments = kinds.map((kind) => {
    const [stamp, want] = BEATS[kind];
    const slow = want > 0 && t - lastSlow >= SLOW_GAP ? want : 0;
    if (slow) lastSlow = t;
    return { kind, stamp: kind === 'chain' ? `CHAIN x${kills}` : stamp, slow };
  });
  return { state: { lastSlow, counts }, moments };
}
