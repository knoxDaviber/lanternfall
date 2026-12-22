// Touch play (phones, tablets). Right thumb: slide anywhere to turn and aim, tap anywhere to fire where the crosshair is.
// Left thumb: DUCK and HOOD (held), FLARE (tapped). Pause and full screen top left.
// Pure helpers are exported for test/touch.test.js; install() wires the DOM. Only used when (pointer: coarse) matches.
import { noteDevice } from './gamepad.js';
import { TURN_YAW, TURN_PITCH } from './cart_motion.js';

export const GAP = 16, ASSIST_DEG = 3;
export const SLOP = 10;       // px a finger may wander and still be a tap
export const TAP_MS = 350;    // a longer still press is a resting thumb, not a shot
export const LIMIT = { x: 0.55, y: 0.7 }; // how far from the middle the crosshair goes (screen halves); the view turns for the rest
const REACH_ASPECT = 16 / 9;  // aim reaches as far round as on a 16:9 desktop

/** Button rectangles for a w x h screen with safe-area insets. Everything sits at the left: the right side is for aiming. */
export function layout(w, h, safe = {}) {
  const l = GAP + (safe.l || 0), t = GAP + (safe.t || 0), foot = h - GAP - (safe.b || 0), top = 48;
  const k = Math.max(0.74, Math.min(1, (foot - t - top - 12) / 236)); // a low screen (address bar showing) gets smaller ones
  const big = Math.round(92 * k), small = Math.round(60 * k), gap = Math.round(12 * k), mid = l + (big - small) / 2;
  return [
    { id: 'duck', x: l, y: foot - big, w: big, h: big },
    { id: 'flare', x: mid, y: foot - big - gap - small, w: small, h: small },
    { id: 'hood', x: mid, y: foot - big - 2 * (gap + small), w: small, h: small },
    { id: 'pause', x: l, y: t, w: top, h: top },
    { id: 'full', x: l + top + 8, y: t, w: top, h: top },
  ];
}

/** Id of the button under (x, y), or null. */
export function buttonAt(x, y, w, h, safe) {
  return layout(w, h, safe).find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)?.id ?? null;
}

/** Tells taps from slides, one record per finger. The first finger to slide aims; any other can tap to fire meanwhile. */
export function createGestures() {
  const touches = new Map();
  let aiming = null;
  return {
    down(id, x, y, t) { touches.set(id, { x, y, t, last: t, slid: false }); },
    /** {dx, dy, dt} to aim by, or null. Movement counts from where the slop ended, so the aim never jumps. */
    move(id, x, y, t) {
      const f = touches.get(id);
      if (!f) return null;
      if (!f.slid) {
        if (Math.hypot(x - f.x, y - f.y) <= SLOP) return null;
        Object.assign(f, { slid: true, x, y, last: t });
        aiming ??= id;
        return null;
      }
      const d = { dx: x - f.x, dy: y - f.y, dt: Math.max(1, t - f.last) };
      Object.assign(f, { x, y, last: t });
      aiming ??= id;
      return aiming === id ? d : null;
    },
    /** True when that finger was a tap. */
    up(id, t) {
      const f = touches.get(id);
      touches.delete(id);
      if (aiming === id) aiming = null;
      return !!f && !f.slid && t - f.t <= TAP_MS;
    },
    clear() { touches.clear(); aiming = null; },
  };
}

/** Screen px the crosshair moves per px of thumb: fine when slow, quick on a flick, slower on a target. */
export function gain(speed, { sens = 1, near = false, width = 844 } = {}) {
  const u = Math.max(0, Math.min(1, (speed - 0.15) / 1.35)); // speed in px/ms
  return (0.65 + 0.85 * u) * sens * (near ? 0.6 : 1) * Math.max(1, Math.min(1.5, width / 844));
}

/** The aim point after a slide, kept inside LIMIT of the middle. */
export function slideAim(at, d, opts, w, h) {
  const g = gain(Math.hypot(d.dx, d.dy) / d.dt, { ...opts, width: w });
  const keep = (v, size, lim) => Math.max(size / 2 * (1 - lim), Math.min(size / 2 * (1 + lim), v));
  return { x: keep(at.x + d.dx * g, w, LIMIT.x), y: keep(at.y + (opts.invert ? -d.dy : d.dy) * g, h, LIMIT.y) };
}

/** How much more the view turns than on a desktop, so LIMIT still reaches everything a 16:9 mouse can. fov: vertical degrees. */
export function touchTurn(fov, aspect) {
  const tan = Math.tan(fov * Math.PI / 360);
  const one = (turn, edge, own, lim) => (turn + Math.atan(edge) - Math.atan(own * lim)) / (turn * lim);
  return { x: one(TURN_YAW, tan * REACH_ASPECT, tan * aspect, LIMIT.x), y: one(TURN_PITCH, tan, tan, LIMIT.y) };
}

/** Index of the target nearest the ray within `deg` degrees, or -1. dir is a unit vector; targets are [x,y,z]. */
export function assistPick(origin, dir, targets, deg = ASSIST_DEG) {
  let best = -1, bestCos = Math.cos((deg * Math.PI) / 180);
  targets.forEach((t, i) => {
    const v = [t[0] - origin[0], t[1] - origin[1], t[2] - origin[2]], len = Math.hypot(...v);
    if (len < 1e-6) return;
    const c = (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / len;
    if (c >= bestCos) { bestCos = c; best = i; }
  });
  return best;
}

const svg = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="${d}"/></svg>`;
const FACE = {
  duck: 'DUCK', flare: 'FLARE', hood: 'HOOD', pause: svg('M8 5v14M16 5v14'),
  full: svg('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), unfull: svg('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5'),
};
const NAMES = { duck: 'Duck and reload', flare: 'Flare the lamp', hood: 'Hood the lamp', pause: 'Pause', full: 'Full screen' };

/** ctx: {canvas, camera, THREE, input, mouse, settings, flow, shooter, audio, near(), playing(), hasRun()}. Null when the device is not touch-first. */
export function install(ctx) {
  if (!matchMedia('(pointer: coarse)').matches) return null;
  const { camera, THREE, input, mouse, settings, flow, shooter, audio } = ctx;
  noteDevice('touch');
  document.body.classList.add('lf-touch');
  const make = (tag, cls, parent) => parent.appendChild(Object.assign(document.createElement(tag), { className: cls }));
  const rotate = make('div', 'lf-tb-rotate', document.body);
  rotate.textContent = 'Turn the phone sideways to play';
  const root = make('div', 'lf-tb', document.body);
  const probe = make('div', 'lf-tb-probe', document.body); // its padding is the notch
  const els = {};
  for (const id of ['duck', 'flare', 'hood', 'pause', 'full']) {
    els[id] = make('button', `lf-tb-btn lf-tb-${id}`, root);
    Object.assign(els[id], { type: 'button', innerHTML: FACE[id], tabIndex: -1 });
    els[id].setAttribute('aria-label', NAMES[id]);
  }
  let safe = {}, turned = false;
  const inset = () => { const c = getComputedStyle(probe), n = (v) => parseFloat(v) || 0; return { l: n(c.paddingLeft), t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom) }; };
  function place() {
    safe = inset();
    for (const b of layout(innerWidth, innerHeight, safe)) Object.assign(els[b.id].style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    const portrait = innerHeight > innerWidth;
    rotate.classList.toggle('on', portrait);
    if (portrait && ctx.playing()) { turned = true; flow.togglePause(); }
    else if (!portrait && turned) { turned = false; if (flow.paused && ctx.hasRun()) flow.togglePause(); }
  }

  // ---- full screen ----
  const page = document.documentElement;
  const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const installed = navigator.standalone || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches;
  let ask = page.requestFullscreen || page.webkitRequestFullscreen;
  const tip = make('div', 'lf-tb-tip', document.body);
  tip.innerHTML = '<p>This browser cannot fill the screen by itself.</p><p>Open ' + (/iP(hone|ad|od)|Mac/.test(navigator.userAgent) ? '<b>Share</b>' : 'the <b>browser menu</b>') + ', tap <b>Add to Home Screen</b>, and start Lanternfall from there.</p><p class="lf-tb-ok">Close</p>';
  tip.addEventListener('click', () => tip.classList.remove('on'));
  const needHome = () => { if (ctx.playing()) flow.togglePause(); tip.classList.add('on'); };
  if (installed) els.full.hidden = true; // opened from the home screen: it is full already
  els.full.addEventListener('click', async () => {
    if (isFull()) return void (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    if (!ask) return needHome();
    try { await ask.call(page, { navigationUI: 'hide' }); } catch (e) { console.warn('full screen', e); return needHome(); }
    try { await screen.orientation.lock('landscape'); } catch { /* not every browser can; the rotate notice covers it */ }
  });
  const fullChanged = () => { els.full.innerHTML = isFull() ? FACE.unfull : FACE.full; els.full.setAttribute('aria-label', isFull() ? 'Leave full screen' : NAMES.full); };
  document.addEventListener('fullscreenchange', fullChanged); document.addEventListener('webkitfullscreenchange', fullChanged);
  addEventListener('resize', place); addEventListener('orientationchange', place); place();

  // ---- fingers ----
  const fingers = createGestures(), held = new Map(); // pointerId -> button id
  const holding = (id) => [...held.values()].includes(id);
  function sync() {
    input.duckTouch = holding('duck'); input.shutTouch = holding('hood');
    for (const id of ['duck', 'flare', 'hood', 'pause']) els[id].classList.toggle('on', holding(id));
  }
  const drop = () => { held.clear(); fingers.clear(); sync(); };
  const onUi = (e) => !!e.target.closest?.('.lf-tb-full, .lf-tb-tip'); // real clicks: the browser wants them for full screen
  // In play a touch is ours alone: no zoom, no long-press menu, and no made-up mouse click that would fire a second time.
  addEventListener('touchstart', (e) => { if (ctx.playing() && !onUi(e)) e.preventDefault(); }, { passive: false });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    noteDevice('touch'); audio.resume();
    if (!ctx.playing() || onUi(e)) return;
    const b = buttonAt(e.clientX, e.clientY, innerWidth, innerHeight, safe);
    if (b) { held.set(e.pointerId, b); sync(); } 
    if (!b || b === 'flare') fingers.down(e.pointerId, e.clientX, e.clientY, e.timeStamp); // a slide that starts on FLARE aims
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || !ctx.playing()) return;
    const d = fingers.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    if (!d) return;
    const to = slideAim(mouse, d, { sens: settings.sens, invert: settings.invert, near: ctx.near() }, innerWidth, innerHeight);
    flow.setAim(to.x, to.y);
  });
  addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    const b = held.get(e.pointerId), tap = fingers.up(e.pointerId, e.timeStamp);
    held.delete(e.pointerId); sync();
    if (!ctx.playing()) return;
    if (b === 'pause') { if (buttonAt(e.clientX, e.clientY, innerWidth, innerHeight, safe) === 'pause') flow.togglePause(); }
    else if (b === 'flare') { if (tap) flow.wantFlare(); }
    else if (!b && tap) shooter.shoot();
  });
  addEventListener('pointercancel', (e) => { fingers.up(e.pointerId, Infinity); held.delete(e.pointerId); sync(); });
  addEventListener('blur', drop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { drop(); if (ctx.playing()) flow.togglePause(); } });

  // ---- a near miss by thumb: the shot goes to the body within ASSIST_DEG, if nothing stands in between ----
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(), v = new THREE.Vector3();
  function assist() {
    if (shooter.pick(mouse.ndc).hit) return null;
    ray.setFromCamera(mouse.ndc, camera);
    const pts = [];
    for (const m of shooter.pickTargets()) {
      const d = m.userData.hit;
      if (d?.kind === 'enemy' && d.zone !== 'head') { // the proxies are unseen by design; the pick below asks what really stands there
        m.updateWorldMatrix(true, false); pts.push(v.setFromMatrixPosition(m.matrixWorld).toArray()); }
    }
    const i = assistPick(ray.ray.origin.toArray(), ray.ray.direction.toArray(), pts);
    if (i < 0) return null;
    v.fromArray(pts[i]).project(camera);
    at.set(v.x, v.y);
    return shooter.pick(at).hit?.kind === 'enemy' ? [at.x, at.y] : null;
  }

  let shown = null;
  return {
    assist,
    stub(fn) { ask = fn; }, // tools/phone.mjs
    turn: () => touchTurn(camera.fov, camera.aspect),
    update() {
      const p = ctx.playing();
      if (p === shown) return;
      shown = p; root.classList.toggle('play', p);
      if (!p) drop();
    },
  };
}
