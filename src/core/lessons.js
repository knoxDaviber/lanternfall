// P6: the lessons at the bottom edge. What a painted board now says (core/boards.js) is not said twice.
// Each shows once per save, under six words, one at a time (ui/hints.js plays them).
export const LESSON_ORDER = ['brazier', 'beam'];
export const LESSON_TEXT = {
  brazier: 'SHOOT THE FIRE: +OIL',
  beam: 'HOLD SPACE TO DUCK',
};
export const wordCount = (t) => t.split(/\s+/).filter(Boolean).length;
