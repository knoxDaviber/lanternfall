/**
 * grade.js — pure scoring for a single stop. No imports, no side effects.
 */

function accuracyPoints(shots, hits) {
  const accuracy = shots > 0 ? hits / shots : 1; // may exceed 1
  if (accuracy >= 0.9) return 2;
  if (accuracy >= 0.7) return 1;
  return 0;
}

function damagePoints(damage) {
  if (damage === 0) return 2;
  if (damage <= 15) return 1;
  return 0;
}

function timePoints(time, clock) {
  if (time <= clock * 0.5) return 2;
  if (time <= clock * 0.75) return 1;
  return 0;
}

function letter(total) {
  if (total >= 6) return 'S';
  if (total === 5) return 'A';
  if (total === 3 || total === 4) return 'B';
  if (total === 2) return 'C';
  return 'D';
}

export function gradeStop({ time, clock, shots, hits, damage, timedOut }) {
  if (timedOut) return 'D';

  const total =
    accuracyPoints(shots, hits) +
    damagePoints(damage) +
    timePoints(time, clock);

  return letter(total);
}
