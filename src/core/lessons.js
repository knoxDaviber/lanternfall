// P6: the five lessons of the first three minutes, in the order the first chapter meets them.
// Each shows once per save, under six words, one at a time (ui/hints.js plays them).
export const LESSON_ORDER = ['first', 'drop', 'brazier', 'ghost', 'beam'];
export const LESSON_TEXT = {
  first: 'SHOOT. HEADS FIRST.',
  drop: 'SHOOT THE OIL',
  brazier: 'SHOOT THE FIRE: +OIL',
  ghost: 'A FRIEND. HOLD FIRE.',
  beam: 'HOLD SPACE TO DUCK',
};
export const wordCount = (t) => t.split(/\s+/).filter(Boolean).length;
