// A4: the covered passages of the fork, in metres along the rail. Pure: the drawing (gfx/passage.js) and the tests share it.
export const PASSAGE = { len: 14, half: 2.2, height: 3.4, wall: 0.3, door: 2.5, lead: 4 };

/** One span per passage from the compiled fork: `door` is where the shut leaves stand, past the jump at `mid`. */
export const passageSpans = (fork, total) => (fork?.mid || []).map((u) => {
  const mid = u * total;
  return { a: mid - PASSAGE.len / 2, b: mid + PASSAGE.len / 2, mid, door: mid + PASSAGE.door };
});

export const inPassage = (spans, d, margin = 0) => spans.some((s) => d > s.a - margin && d < s.b + margin);

/** 0 shut .. 1 open, by where the cart is: it bumps the leaves and they are wide 0.4 s later at full speed. */
export const doorOpen = (cart, door) => Math.min(1, Math.max(0, (cart - (door - 1.2)) / 1.8));
