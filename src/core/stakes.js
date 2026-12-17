// P7: every timed moment costs something when missed, the first one too (escorts keep `safe`).
export const STAKES = {
  beam:  { miss: 12, perfect: 4 },
  fall:  { miss: 12 },
  grab:  { miss: 14 },
  duel:  { miss: 14, done: 15 },
};

/** left = fraction of the window still unused (1 = instant), time = null when missed. */
export function grade(left, missed) {
  if (missed) return 'miss';
  return left >= 0.8 ? 'perfect' : 'done';
}
