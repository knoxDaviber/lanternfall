// src/core/separation.js
// Pure, deterministic separation pass for enemies on the x/z ground plane.

const IGNORED_TYPES = new Set(['moth', 'lamplighter', 'grabber', 'duelist']);
const RADII = { foreman: 0.65, lurker: 0.45 };
const DEFAULT_RADIUS = 0.4;
const GOLDEN_ANGLE = 2.399963; // degenerate-direction angle, radians per index
const MAX_SPEED = 4; // m/s
const EPS = 1e-6;

function isIgnored(e) {
  if (!e) return true;
  if (!e.alive) return true;
  if (e.state === 'waiting') return true;
  if (IGNORED_TYPES.has(e.type)) return true;
  if (e.chaser) return true;
  const def = e.def;
  if (def && (def.escort || def.prey)) return true;
  return false;
}

function radiusOf(e) {
  const r = RADII[e.type];
  return typeof r === 'number' ? r : DEFAULT_RADIUS;
}

function isMovable(e) {
  if (e.type === 'wailer') return e.idle > 6; // only once it is creeping in (FAR_PATIENCE, enemies.js)
  return e.state === 'approach' && e.why !== 'leap'; // a leap goes over the others
}

function posOf(e) {
  return (e && e.pos) || [0, 0, 0];
}

export function separate(enemies, opts) {
  const o = opts || {};
  const dt = typeof o.dt === 'number' ? o.dt : 0;
  const free = typeof o.free === 'function' ? o.free : () => true;
  const player = o.player || null;
  const list = Array.isArray(enemies) ? enemies : [];
  const n = list.length;

  const info = new Array(n);
  for (let i = 0; i < n; i++) {
    const e = list[i];
    const ign = isIgnored(e);
    info[i] = {
      e,
      ign,
      r: ign ? 0 : radiusOf(e),
      move: !ign && isMovable(e)
    };
  }

  const maxStep = MAX_SPEED * dt;
  const out = list.slice();

  for (let i = 0; i < n; i++) {
    const a = info[i];
    if (!a.move) continue;

    const p = posOf(a.e);
    const x = p[0], y = p[1], z = p[2];

    let hx = 0, hz = 0, hasH = false;
    if (player) {
      const px = player[0] - x;
      const pz = player[2] - z;
      const l = Math.hypot(px, pz);
      if (l > EPS) { hx = px / l; hz = pz / l; hasH = true; }
    }

    let sx = 0, sz = 0;

    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const b = info[j];
      if (b.ign) continue;

      const q = posOf(b.e);
      const dx = q[0] - x;
      const dz = q[2] - z;
      const dist = Math.hypot(dx, dz);
      const gap = a.r + b.r;
      if (!(dist < gap)) continue;

      const overlap = gap - dist;
      let share = b.move ? overlap / 2 : overlap;
      if (b.move && player) { // right of way: the one nearer the player keeps walking, the one behind gives way
        const da = Math.hypot(player[0] - x, player[2] - z), db = Math.hypot(player[0] - q[0], player[2] - q[2]);
        if (da < db - 0.05) share = overlap * 0.2; else if (da > db + 0.05) share = overlap;
      }

      let rx, rz;
      if (dist < EPS) {
        const ang = i * GOLDEN_ANGLE;
        rx = Math.cos(ang);
        rz = Math.sin(ang);
      } else {
        rx = -dx / dist;
        rz = -dz / dist;
      }
      sx += rx * share;
      sz += rz * share;

      if (hasH && hx * dx + hz * dz > 0) {
        let ux = -hz;
        let uz = hx;
        const d = ux * -dx + uz * -dz;
        if (d < 0) { ux = -ux; uz = -uz; }
        sx += ux * share;
        sz += uz * share;
      }
    }

    const len = Math.hypot(sx, sz);
    if (!(len > 0)) continue;

    const k = len > maxStep && maxStep > 0 ? maxStep / len : (maxStep > 0 ? 1 : 0);
    const mx = sx * k;
    const mz = sz * k;

    let nx = x + mx;
    let nz = z + mz;
    if (!free(nx, nz)) {
      if (free(x + mx, z)) {
        nz = z;
      } else if (free(x, z + mz)) {
        nx = x;
      } else {
        continue;
      }
    }

    out[i] = { ...a.e, pos: [nx, y, nz] };
  }

  return out;
}
