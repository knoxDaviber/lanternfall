// src/rng.js
// Deterministic PRNG utilities. Pure: no DOM, no global Math.random usage.

/**
 * Standard mulberry32 PRNG.
 * @param {number} seed integer seed (coerced to a 32-bit int)
 * @returns {() => number} generator returning floats in [0, 1)
 */
export function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Uniform integer in [0, n) using the supplied generator.
 * Assumption: n is a positive integer; for n <= 0 the result is 0
 * (callers must not use a non-positive count).
 * @param {() => number} rng generator returning floats in [0, 1)
 * @param {number} n upper bound (exclusive)
 * @returns {number}
 */
export function randInt(rng, n) {
  if (!(n > 0)) return 0;
  const r = rng();
  const v = Math.floor(r * n);
  // Clamp for safety against floating-point edge cases (rng() < 1 always).
  return v < 0 ? 0 : v > n - 1 ? n - 1 : v;
}
