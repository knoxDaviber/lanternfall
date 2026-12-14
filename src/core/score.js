// FILE: src/core/score.js
// Pure logic: no three, no DOM, no Math.random.

export const POINTS = { kill: 100, headshot: 200, wailer: 200, moth: 20, lurker: 120, boss: 1000, foreman: 600, shade: 250 };

// Kills without a miss: every KILLS_PER_STEP of them raises the multiplier, up to MAX_COMBO.
const KILLS_PER_STEP = 3;
const MAX_COMBO = 4;
const CLEAR_TIME_PTS = 50;
const CLEAR_OIL_PTS = 10;
const PICKUP_PTS = 50;
const INNOCENT_PENALTY = 2000;

export function makeScore() {
  return { score: 0, combo: 1, streak: 0, bestStreak: 0, shots: 0, hits: 0 };
}

export function onShot(s) {
  return { ...s, shots: s.shots + 1 };
}

export function onHit(s) {
  return { ...s, hits: s.hits + 1 };
}

export function onMiss(s) {
  return { ...s, combo: 1, streak: 0 };
}

export function onKill(s, t, kind) {
  const streak = (s.streak || 0) + 1;
  const combo = Math.min(MAX_COMBO, 1 + Math.floor(streak / KILLS_PER_STEP));
  // unknown kind falls back to the base kill value
  const base = POINTS[kind] === undefined ? POINTS.kill : POINTS[kind];
  return { ...s, score: s.score + base * combo, combo, streak, bestStreak: Math.max(s.bestStreak || 0, streak), kills: (s.kills || 0) + 1 };
}

export function onDamage(s) {
  return { ...s, combo: 1, streak: 0 };
}

export function onInnocent(s) {
  return { ...s, score: Math.max(0, s.score - INNOCENT_PENALTY), combo: 1, streak: 0 };
}

export function onPickup(s) {
  return { ...s, score: s.score + PICKUP_PTS };
}

export function onStopClear(s, timeLeft, oil) {
  return { ...s, score: s.score + Math.round(timeLeft * CLEAR_TIME_PTS + oil * CLEAR_OIL_PTS) };
}

export function rank(score) {
  if (score >= 60000) return 'S';
  if (score >= 40000) return 'A';
  if (score >= 25000) return 'B';
  if (score >= 12000) return 'C';
  return 'D';
}

export function accuracy(s) {
  return s.shots ? s.hits / s.shots : 0;
}
