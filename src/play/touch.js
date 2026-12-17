// Touch play (phones, tablets): tap the view to fire there, three held/tapped buttons, rotate notice.
// Pure helpers are exported for test/touch.test.js; install() wires the DOM. Only used when (pointer: coarse) matches.
export const BTN = 64, GAP = 16, ASSIST_DEG = 3;

/** Screen pixels to normalised device coords (-1..1, y up). */
export const tapToNdc = (x, y, w, h) => [(x / w) * 2 - 1, 1 - (y / h) * 2];

/** Button rectangles for a w x h screen: duck bottom left, flare above swap bottom right, pause top left. */
export function layout(w, h) {
  return [
    { id: 'duck', x: GAP, y: h - GAP - BTN, label: 'DUCK' },
    { id: 'swap', x: w - GAP - BTN, y: h - GAP - BTN, label: 'SWAP' },
    { id: 'flare', x: w - GAP - BTN, y: h - 2 * (GAP + BTN), label: 'FLARE' },
    { id: 'pause', x: GAP, y: GAP, label: 'II' },
  ].map((b) => ({ ...b, w: BTN, h: BTN }));
}

/** Id of the button under (x, y), or null. */
export function buttonAt(x, y, w, h) {
  const b = layout(w, h).find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  return b ? b.id : null;
}

/** Index of the target nearest the ray within `deg` degrees, or -1. dir is a unit vector; targets are [x,y,z]. */
export function assistPick(origin, dir, targets, deg = ASSIST_DEG) {
  const cosMin = Math.cos((deg * Math.PI) / 180);
  let best = -1, bestCos = cosMin;
  targets.forEach((t, i) => {
    const v = [t[0] - origin[0], t[1] - origin[1], t[2] - origin[2]], len = Math.hypot(...v);
    if (len < 1e-6) return;
    const c = (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / len;
    if (c >= bestCos) { bestCos = c; best = i; }
  });
  return best;
}

/** ctx: {canvas, camera, THREE, input, flow, shooter, audio, hasRun()}. Returns false when the device is not touch-first. */
export function install(ctx) {
  if (!matchMedia('(pointer: coarse)').matches) return false;
  const { canvas, camera, THREE, input, flow, shooter, audio } = ctx;
  document.body.style.overscrollBehavior = 'none';
  document.body.classList.add('lf-touch');
  canvas.style.touchAction = 'none';
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:20;touch-action:none';
  const els = {};
  const css = `position:absolute;width:${BTN}px;height:${BTN}px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:#d8c9a3;color:#2a1d12;border:2px solid #2a1d12;font:700 13px 'IM Fell English SC',serif;letter-spacing:.08em;opacity:.8;border-radius:2px;user-select:none`;
  const place = () => { for (const b of layout(innerWidth, innerHeight)) { const e = els[b.id] ||= root.appendChild(Object.assign(document.createElement('div'), { textContent: b.label })); e.style.cssText = css; e.style.left = b.x + 'px'; e.style.top = b.y + 'px'; } };
  const rotate = Object.assign(document.createElement('div'), { textContent: 'Turn the phone sideways to play' });
  rotate.style.cssText = "position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:#1b1410;color:#d8c9a3;font:24px 'IM Fell English',serif;text-align:center;padding:2em";
  document.body.append(root, rotate);
  let first = true, wasPaused = false;
  const layoutNow = () => {
    place();
    const portrait = innerHeight > innerWidth;
    rotate.style.display = portrait ? 'flex' : 'none';
    if (portrait && ctx.hasRun() && !flow.paused) { wasPaused = true; flow.togglePause(); } else if (!portrait && wasPaused && flow.paused) { wasPaused = false; flow.togglePause(); }
  };
  addEventListener('resize', layoutNow); addEventListener('orientationchange', layoutNow); layoutNow();
  const held = new Map(); // pointerId -> 'duck'
  const ray = new THREE.Raycaster();
  function assist(x, y) {
    const [nx, ny] = tapToNdc(x, y, innerWidth, innerHeight);
    if (shooter.pick(new THREE.Vector2(nx, ny)).hit) return [x, y];
    ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const pts = [], v = new THREE.Vector3();
    for (const m of shooter.pickTargets()) if (m.userData.hit?.kind === 'enemy' && m.visible) { m.updateWorldMatrix(true, false); pts.push(v.setFromMatrixPosition(m.matrixWorld).toArray()); }
    const i = assistPick(ray.ray.origin.toArray(), ray.ray.direction.toArray(), pts);
    if (i < 0) return [x, y];
    const p = new THREE.Vector3(...pts[i]).project(camera);
    return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight];
  }
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    audio.resume();
    if (first) { first = false; document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); }
    if (!ctx.hasRun()) return;
    const b = buttonAt(e.clientX, e.clientY, innerWidth, innerHeight);
    if (b === 'pause') return flow.togglePause();
    if (flow.paused) return;
    if (b === 'duck') { held.set(e.pointerId, 'duck'); input.duckTouch = true; els.duck.style.opacity = 1; return; }
    if (b === 'flare') return flow.wantFlare();
    if (b === 'swap') return flow.swapWeapon(null);
    const [x, y] = assist(e.clientX, e.clientY);
    flow.setAim(x, y); shooter.shoot();
  });
  const release = (e) => { if (held.delete(e.pointerId) && ![...held.values()].includes('duck')) { input.duckTouch = false; if (els.duck) els.duck.style.opacity = .8; } };
  addEventListener('pointerup', release); addEventListener('pointercancel', release);
  return true;
}
