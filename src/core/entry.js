export function planEntry({ pos, origin, ahead, halfWidth, doors, along, tie = 1, side, doorA }) {
  const a = (pos[0] - origin[0]) * ahead[0] + (pos[2] - origin[2]) * ahead[2];

  let s = side;
  if (s === undefined) {
    const t = along(a);
    const right = [-t.dir[2], 0, t.dir[0]];
    const r = (pos[0] - t.pos[0]) * right[0] + (pos[2] - t.pos[2]) * right[2];
    s = r < -0.01 ? -1 : r > 0.01 ? 1 : tie;
  }

  let reused;
  if (doorA === undefined) {
    reused = doors.find((d) => d.side === s && Math.abs(d.a - (a + 1.5)) <= 5);
    if (reused === undefined) doorA = a + 1.5;
  }

  const { pos: c, dir } = along(reused === undefined ? doorA : reused.a);
  const right = [-dir[2], 0, dir[0]];
  const at = (off) => [c[0] + right[0] * s * off, c[1], c[2] + right[2] * s * off];

  const from = at(halfWidth + 0.7);
  const mouth = at(halfWidth - 0.6);
  const door = reused === undefined
    ? { pos: at(halfWidth - 0.15), face: [-s * right[0], -s * right[2]], side: s, a: doorA }
    : reused;

  return { from, mouth, door, isNew: reused === undefined };
}
