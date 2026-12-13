// FILE: src/core/vec.js
// Pure 3D vector helpers for the simulation core.
// Vectors are plain [x, y, z] arrays (right-handed, y up, metres).
// No three.js, no DOM. Every function returns a NEW array; inputs are never mutated.

const EPS = 1e-12;

/** Element-wise sum. */
export function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** Element-wise a - b. */
export function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Uniform scale. */
export function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

/** Dot product (scalar). */
export function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Euclidean length. */
export function len(a) {
  return Math.sqrt(dot(a, a));
}

/** Unit vector. Assumption: a zero-length vector normalises to [0,0,0] (never NaN). */
export function norm(a) {
  const l = len(a);
  if (l < EPS) return [0, 0, 0];
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** Linear interpolation a -> b by t (t may be outside [0,1]; callers clamp if needed). */
export function lerp(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/** Distance between two points. */
export function dist(a, b) {
  return len(sub(a, b));
}

/** Angle in radians between two vectors; 0 if either is a zero vector. */
export function angleBetween(a, b) {
  const la = len(a);
  const lb = len(b);
  if (la < EPS || lb < EPS) return 0;
  let c = dot(a, b) / (la * lb);
  if (c > 1) c = 1;
  else if (c < -1) c = -1;
  return Math.acos(c);
}
