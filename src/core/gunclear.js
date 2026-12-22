// C3: no enemy arrives behind the gun. Pure: walk each stop's enemies to their strike and see them as the parked camera does.
import { spawnEnemy, updateEnemy } from './enemies.js';
import { BASE_FOV } from './framing.js';

const GUN = { x0: 0.2, x1: 0.6, y: -0.25 }; // as Vector3.project gives them
const WALKERS = new Set(['hollow', 'foreman', 'shade', 'sprinter', 'lamplighter', 'lurker', 'duelist']);
const EYE = 1.6, MAX_HIDDEN = 1, DT = 0.1, TAN = Math.tan((BASE_FOV * Math.PI) / 360), ASPECT = 16 / 9;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

function view(eye, look) {
  const f = unit(sub(look, eye)), r = unit([-f[2], 0, f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return (p) => { const d = sub(p, eye), z = dot(d, f); return z <= 0.1 ? null : [dot(d, r) / (z * TAN * ASPECT), dot(d, u) / (z * TAN)]; };
}

/** What each enemy of a stop does on screen, step by step, until it strikes. */
function tracks(stop, eye) {
  const out = [];
  stop.spawns.forEach((s, j) => {
    for (let k = 0; k < (s.count > 1 ? s.count : 1); k++) {
      const sp = s.spread || [0.8, 0, 0];
      const pos = s.pos.map((v, i) => v + (s.count > 1 ? sp[i] * k : 0));
      let e = spawnEnemy(`${j}-${k}`, s.type, { ...s, pos, delay: 0 });
      const t0 = (s.delay || 0) + k * (s.stagger ?? 0.4), steps = [];
      for (let n = 0; n < 150; n++) { // 15 s on screen is plenty: by then it has been shot or has struck
        e = updateEnemy(e, DT, { playerPos: eye, isLit: () => false, guttering: false, exposed: true, rng: () => 0.5 }).enemy;
        if (!e.alive || e.state === 'windup') break;
        steps[Math.round(t0 / DT) + n] = e.pos;
      }
      out.push({ type: s.type, j, k, walker: WALKERS.has(s.type) && !s.crawl, steps });
    }
  });
  return out;
}

const behind = (q) => q && q[0] >= GUN.x0 && q[0] <= GUN.x1 && q[1] < GUN.y;
const clear = (q) => q && Math.abs(q[0]) < 1 && Math.abs(q[1]) < 1.2 && !behind(q);

/** Seconds each walker is alone on the screen behind the gun, and seconds it is alone and off the screen. */
function measure(all, see) {
  const seen = all.map((a) => ({ ...a, steps: a.steps.map(see) }));
  let lost = 0;
  const bad = [];
  for (const a of seen) {
    if (!a.walker) continue;
    let secs = 0;
    a.steps.forEach((q, n) => {
      if (clear(q) || seen.some((b) => b !== a && clear(b.steps[n]))) return;
      if (behind(q)) secs += DT; else lost += DT;
    });
    if (secs > MAX_HIDDEN) bad.push({ ...a, secs });
  }
  return { bad, lost, total: bad.reduce((s, x) => s + x.secs, 0) };
}

/** → ['hollow 2-0 2.4s', …]: the walkers of a stop that spend too long behind the gun. */
export function hidden(stop, eye) {
  return measure(tracks(stop, eye), view(eye, stop.lookAt)).bad.map((a) => `${a.type} ${a.j}-${a.k} ${a.secs.toFixed(1)}s`);
}

const turned = (eye, look, a) => {
  const dx = look[0] - eye[0], dz = look[2] - eye[2], yaw = Math.atan2(dx, dz) + a, r = Math.hypot(dx, dz);
  return [eye[0] + Math.sin(yaw) * r, look[1], eye[2] + Math.cos(yaw) * r];
};

/** → lookAt, turned as little as it takes to bring every walker out from behind the gun without pushing others off the screen. */
export function gunLook(origin, stop, keeps = () => true) {
  if (!stop.spawns.length) return stop.lookAt;
  const eye = [origin[0], origin[1] + EYE, origin[2]], all = tracks(stop, eye);
  const at = (look) => measure(all, view(eye, look));
  const first = at(stop.lookAt);
  if (!first.bad.length) return stop.lookAt;
  let best = stop.lookAt, least = first.total;
  for (let deg = 3; deg <= 45; deg += 3) for (const s of [-1, 1]) {
    const look = turned(eye, stop.lookAt, (s * deg * Math.PI) / 180), m = at(look);
    if (m.lost > first.lost + 0.5 || !keeps(look)) continue;
    if (!m.bad.length) return look;
    if (m.total < least) { best = look; least = m.total; }
  }
  return best;
}
