export function inView(view, eye, pos) {
  if (!view) return true;
  const dx = pos[0] - eye[0];
  const dz = pos[2] - eye[2];
  if (dx === 0 && dz === 0) return true; // directly at the eye
  const fx = view.fwd[0];
  const fz = view.fwd[2];
  const half = Number(view.half);
  const target = Math.atan2(dx, -dz);
  const forward = Math.atan2(fx, -fz);
  let diff = target - forward;
  while (diff <= -Math.PI) diff += 2 * Math.PI;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  return Math.abs(diff) <= half;
}

export function threats(enemies, view, eye) {
  if (!view || !enemies) return [];
  const fx = view.fwd[0];
  const fz = view.fwd[2];
  const forward = Math.atan2(fx, -fz);
  const half = Number(view.half);
  const out = [];
  for (const en of enemies) {
    if (!en || !en.alive) continue;
    if (en.type === 'lamplighter') continue;
    if (en.state === 'waiting') continue;
    const pos = en.pos;
    const dx = pos[0] - eye[0];
    const dz = pos[2] - eye[2];
    if (dx === 0 && dz === 0) continue; // inView => not a threat
    const target = Math.atan2(dx, -dz);
    let diff = target - forward;
    while (diff <= -Math.PI) diff += 2 * Math.PI;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    if (Math.abs(diff) <= half) continue; // in view => not a threat
    let reason;
    if (en.state === 'windup' || en.state === 'inhale') reason = 'windup';
    else if (Math.hypot(dx, dz) <= 4) reason = 'near';
    else continue;
    out.push({ id: en.id, angle: diff, reason });
  }
  return out;
}
