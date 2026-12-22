// src/gfx/world.js — static environment, braziers.
// ASSUMPTIONS (not stated in docs/gfx.md):
//  - level.points is an array of {x,y,z} (or [x,y,z]); level.id is a string seed.
//  - level.stops[i].braziers is [{ id, center:[x,y,z], radius }].
//  - core/light.js exports lightningActive(game) -> boolean (art-review item 3).
import { createMouth } from './mouth.js';
import { createPassages } from './passage.js';
import { NAVE, naveShell, naveWindows } from '../core/nave.js';
import { groundRows, groundTriangles } from '../core/ground.js';
import * as THREE from 'three';
import { doorShell, closeGaps } from '../core/facades.js';
import { outlineHull } from './rim.js';
import { applyGrime } from './grime.js';
import { mergeGeometries as mergeRaw } from 'three/addons/utils/BufferGeometryUtils.js';
// Normalise before merging: primitives differ in index/uv attributes (claude fix).
const mergeGeometries = (gs) => mergeRaw(gs.map((g) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const a of ['uv', 'uv1', 'uv2']) if (n.hasAttribute(a)) n.deleteAttribute(a);
  return n;
}));
import { lightningActive } from '../core/light.js';
import { waterRiseHeight, faceEyes } from '../core/waterrise.js';

const C = {
  stone: 0x2a2f36, timber: 0x3b2a1e, iron: 0x5a3a26, flame: 0xffb347,
  lightWarm: 0xff8a2a, amber: 0xffae3b, void: 0x05070a,
  moon: 0x9fb4d8,
};
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedOf(s) {
  let h = 2166136261;
  s = String(s == null ? 'level' : s);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const px = (p) => (Array.isArray(p) ? p[0] : p.x);
const py = (p) => (Array.isArray(p) ? p[1] : p.y);
const pz = (p) => (Array.isArray(p) ? p[2] : p.z);

// the Great Lamp as a flat black shape: foot, long mast, a cage and a dome on top (alpha texture, 14 x 40 plane)
function lampSilTex() {
  if (typeof document === 'undefined') return null; // node tests have no canvas
  const cv = document.createElement('canvas'); cv.width = 70; cv.height = 200;
  const c = cv.getContext('2d'); c.fillStyle = '#020203';
  c.fillRect(8, 190, 54, 10); c.fillRect(30, 60, 10, 132); // foot, mast
  c.fillRect(14, 26, 42, 4); c.fillRect(14, 54, 42, 6); // cage rims
  for (const x of [14, 26, 38, 50]) c.fillRect(x, 28, 6, 28); // cage bars
  c.beginPath(); c.moveTo(10, 26); c.lineTo(35, 6); c.lineTo(60, 26); c.fill(); // dome
  return new THREE.CanvasTexture(cv);
}

// Soft glow behind the Great Lamp: alpha 0 at the rim (smooth falloff), peak HAZE_PEAK. Pure so it can be tested.
export const HAZE_PEAK = 0.3;
export function hazeAlpha(n = 64) {
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.min(1, Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2);
    const t = 1 - r; out[y * n + x] = HAZE_PEAK * t * t * (3 - 2 * t);
  }
  return out;
}
function hazeCanvas() {
  const n = 64, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const cx = cv.getContext('2d'), img = cx.createImageData(n, n), al = hazeAlpha(n);
  for (let i = 0; i < n * n; i++) { img.data[i * 4] = 255; img.data[i * 4 + 1] = 150; img.data[i * 4 + 2] = 60; img.data[i * 4 + 3] = Math.round(al[i] * 255); }
  cx.putImageData(img, 0, 0); return cv;
}
export function buildWorld(scene, level, set, opts = {}) {
  const rnd = mulberry32(seedOf(level && level.id));
  const pts = (level && level.points && level.points.length > 1 ? level.points : [
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -40 },
  ]).map((p) => V(px(p), py(p), pz(p)));

  const group = new THREE.Group();
  group.name = 'world:' + set;
  scene.add(group);

  const mats = [];
  const mat = (o) => { const m = new THREE.MeshStandardMaterial(o); mats.push(m); return m; };
  // claude: albedos lifted to mid-tones; darkness comes from lighting, not black paint
  // art review: every lit albedo stays at or below ~40% saturation (no saturated paint)
  const M = {
    stone: mat({ color: 0x6d7078, roughness: 1, metalness: 0, flatShading: true }),
    timber: mat({ color: 0x584a3e, roughness: 0.95, metalness: 0, flatShading: true }),
    iron: mat({ color: 0x4e4640, roughness: 0.55, metalness: 0.6, flatShading: true }),
    dark: mat({ color: 0x4a4440, roughness: 0.9, metalness: 0, flatShading: true }),
    hill: mat({ color: 0x1c2026, roughness: 1, metalness: 0, flatShading: true }),
    water: mat({ color: 0x060a0d, roughness: 0.1, metalness: 0.2 }),
    glass: mat({ color: 0x111820, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 }),
    // art review item 4: ~25% of windows glow amber; a small subset flicker slowly
    winLit: mat({ color: 0x2a241c, roughness: 0.6, metalness: 0, emissive: C.amber, emissiveIntensity: 1.4 }),
    winFlicker: mat({ color: 0x2a241c, roughness: 0.6, metalness: 0, emissive: C.amber, emissiveIntensity: 1.2 }),
    winDark: mat({ color: 0x101418, roughness: 0.4, metalness: 0.2 }),
    // art review item 5: rail / sleeper / ballast colours, all desaturated
    rail: mat({ color: 0x3a2c22, roughness: 0.9, metalness: 0.3, flatShading: true }),
    sleeper: mat({ color: 0x2e2219, roughness: 0.95, metalness: 0, flatShading: true }),
    ballast: mat({ color: 0x26292e, roughness: 1, metalness: 0, flatShading: true }),
    // art review item 1: mine walkway planks (per-instance colour carries the variation)
    plank: mat({ color: 0xffffff, roughness: 0.95, metalness: 0, flatShading: true }),
    // art review item 3: road puddles — near-mirror, so the lantern reads as wet highlights
    puddle: mat({ color: 0x2b3742, roughness: 0.3, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    // art review item 5: cold lancet glass in the chapel nave
    lancet: mat({ color: 0x1a2028, roughness: 0.3, metalness: 0.05, emissive: C.moon, emissiveIntensity: 0.6 }),
    candle: mat({ color: 0x2a1a08, roughness: 0.8, emissive: C.flame, emissiveIntensity: 0.9 }),
    flame: mat({ color: 0x3a1c00, roughness: 0.6, emissive: C.flame, emissiveIntensity: 2.2 }),
    deadLamp: mat({ color: 0x3a3a3c, roughness: 0.5, metalness: 0.6 }),
  };

  // claude: world-space surface detail (no UVs needed on merged geometry)
  applyGrime(M.stone, { kind: set === 'town' ? 'stone' : 'rock', scale: 1 });
  applyGrime(M.timber, { kind: 'timber' });
  applyGrime(M.dark, { kind: 'slate' });
  // the trackbed is the closest surface to the camera: it needs grain as much as the walls do
  applyGrime(M.ballast, { kind: 'rock' });
  applyGrime(M.sleeper, { kind: 'timber' });
  applyGrime(M.plank, { kind: 'timber' });

  // ---- rail frame helpers -------------------------------------------------
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dir = V(0, 0, 0).subVectors(b, a); const len = dir.length(); dir.normalize();
    segs.push({ a, b, dir, len, perp: V(0, 0, 0).crossVectors(dir, UP).normalize(), mid: V(0, 0, 0).addVectors(a, b).multiplyScalar(0.5) });
  }
  const totalLen = segs.reduce((s, g) => s + g.len, 0);
  const endD = totalLen - (level.tail || 0); // B8: where the chapter is over; the ground runs on past it
  const mouthD = level.mouth ? endD - 3 : Infinity, lastStopD = (level.stops?.at(-1)?.u || 0) * totalLen;
  // yaw then pitch, never roll (setFromUnitVectors rolls anything heading near -Z on a slope)
  const quatTo = (dir) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)), Math.atan2(dir.x, dir.z), 0, 'YXZ'));
  function place(geo, pos, dir, scale) {
    const m = new THREE.Matrix4().compose(pos, quatTo(dir), scale || V(1, 1, 1));
    geo.applyMatrix4(m); return geo;
  }
  // point at distance d along the polyline; returns {pos, dir, perp}
  function frameAt(d) {
    let acc = 0;
    for (const g of segs) {
      if (d <= acc + g.len || g === segs[segs.length - 1]) {
        const t = THREE.MathUtils.clamp((d - acc) / g.len, 0, 1);
        return { pos: V(0, 0, 0).lerpVectors(g.a, g.b, t), dir: g.dir, perp: g.perp };
      }
      acc += g.len;
    }
    return { pos: pts[0].clone(), dir: segs[0].dir, perp: segs[0].perp };
  }
  // lateral offset in metres (signed), snapped to the nearest segment
  function lateral(d, off, yOff) {
    const f = frameAt(d);
    return f.pos.addScaledVector(f.perp, off).setY(f.pos.y + (yOff || 0));
  }

  const occluders = [];
  const statics = new Map(); // material -> geometries
  const add = (material, geo, occlude) => {
    if (!statics.has(material)) statics.set(material, []);
    statics.get(material).push(geo);
    if (occlude) geo.userData.occludes = true;
    return geo;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  function gable(w, h, d) { // ridge along local Z
    const g = new THREE.BufferGeometry();
    const A = [-w / 2, 0, -d / 2], B = [w / 2, 0, -d / 2], Cf = [0, h, -d / 2];
    const D = [-w / 2, 0, d / 2], E = [w / 2, 0, d / 2], Bk = [0, h, d / 2];
    g.setAttribute('position', new THREE.Float32BufferAttribute(
      [...A, ...Cf, ...B, ...D, ...E, ...Bk, ...A, ...Bk, ...Cf, ...B, ...Bk, ...E], 3));
    g.computeVertexNormals(); return g;
  }

  // ---- ground ribbon -----------------------------------------------------
  {
    const edges = pts.map(() => 0.25 + rnd() * 0.4);
    const rows = groundRows(pts.map((p) => [p.x, p.y, p.z]), set, edges);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
    g.setIndex(groundTriangles(rows)); g.computeVertexNormals();
    add(M.stone, g, false);
  }

  // ---- ballast + rails + sleepers ---------------------------------------
  {
    // gravel ballast strip 2.6 m wide, under the sleepers
    const pos = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const g = segs[Math.min(i, segs.length - 1)], p = pts[i];
      pos.push(p.x - g.perp.x * 1.3, p.y - 0.05, p.z - g.perp.z * 1.3);
      pos.push(p.x + g.perp.x * 1.3, p.y - 0.05, p.z + g.perp.z * 1.3);
      if (i < pts.length - 1) { const b = i * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setIndex(idx); bg.computeVertexNormals();
    add(M.ballast, bg, false);

    // rails: 0.07 wide, 0.1 tall, gauge 1.0
    for (const side of [-0.5, 0.5]) {
      for (const g of segs) {
        const mid = V(0, 0, 0).addVectors(g.a, g.b).multiplyScalar(0.5).addScaledVector(g.perp, side).setY(g.mid.y + 0.05);
        add(M.rail, place(box(0.07, 0.1, g.len + 0.1), mid, g.dir), false);
      }
    }
    // sleepers every 0.65 m, 2.0 x 0.1 x 0.22
    const n = Math.max(1, Math.floor(totalLen / 0.65));
    const inst = new THREE.InstancedMesh(box(2.0, 0.1, 0.22), M.sleeper, n);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const f = frameAt((i + 0.5) * (totalLen / n));
      m4.compose(f.pos.setY(f.pos.y + 0.02), quatTo(f.perp), V(1, 1, 1));
      inst.setMatrixAt(i, m4);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }

  // ---- braziers (every stop) --------------------------------------------
  const braziers = new Map();
  const flameGeo = new THREE.ConeGeometry(0.16, 0.42, 6);
  for (const stop of (level.stops || [])) {
    for (const b of (stop.braziers || [])) {
      const c = Array.isArray(b.center) ? V(b.center[0], b.center[1], b.center[2]) : V(b.center.x, b.center.y, b.center.z);
      const rad = b.center && b.center.radius ? b.center.radius : (b.radius || 6);
      const parts = [];
      for (let k = 0; k < 3; k++) { // tripod
        const a = (k / 3) * Math.PI * 2;
        const leg = box(0.07, 1.0, 0.07);
        leg.rotateX(Math.cos(a) * 0.28); leg.rotateZ(Math.sin(a) * 0.28);
        leg.translate(c.x + Math.cos(a) * 0.28, c.y + 0.5, c.z + Math.sin(a) * 0.28);
        parts.push(leg);
      }
      const bowl = new THREE.CylinderGeometry(0.34, 0.18, 0.26, 8);
      bowl.translate(c.x, c.y + 1.05, c.z);
      const stem = new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6); stem.translate(c.x, c.y + 0.9, c.z);
      const rim = new THREE.TorusGeometry(0.34, 0.035, 4, 10); rim.rotateX(Math.PI / 2); rim.translate(c.x, c.y + 1.18, c.z);
      add(M.iron, mergeGeometries([...parts, stem, rim]), false);
      const bowlMesh = new THREE.Mesh(bowl, M.iron); // claude fix: was adding the bare geometry
      bowlMesh.userData.hit = { kind: 'brazier', id: b.id };
      bowlMesh.userData.brazier = b.id;
      occluders.push(bowlMesh);
      group.add(bowlMesh);
      // the bowl is built in world space, so grow the rim about its own centre
      const hull = outlineHull(bowl.clone().translate(-c.x, -c.y - 1.05, -c.z), group, 1.14);
      hull.position.set(c.x, c.y + 1.05, c.z);
      braziers.set(b.id, { id: b.id, hull, pos: c, radius: rad, lit: false, flame: null, light: null, phase: rnd() * 10 });
    }
  }

  for (let i = 0; i < 60; i++) rnd(); // the removed watchers' draws: keeps every house and prop where it was

  // low timbers to duck under (core decides where: level.beams, metres along the rail)
  for (const d of level.beams || []) {
    const f = frameAt(d);
    const at = (off, y) => V(0, 0, 0).copy(f.pos).addScaledVector(f.perp, off).setY(f.pos.y + y);
    add(M.timber, place(box(4.4, 0.34, 0.3), at(0, 1.66), f.dir), false);
    for (const s of [-1, 1]) {
      add(M.timber, place(box(0.22, 1.8, 0.24), at(s * 1.9, 0.9), f.dir), false);
      add(M.candle, place(box(0.09, 0.14, 0.09), at(s * 1.2, 1.4), f.dir), false); // two stubs, so it reads in the dark
    }
  }

  // ---- sets --------------------------------------------------------------
  const dynamic = { water: [], candleLights: 0 };
  let moon = null; // outdoor rim light (town only)

  // ---- town helpers (art review items 1, 4) -----------------------------
  // Building shells are authored in local space: x = width, y = height, z = depth,
  // front (window) face at +Z. `yaw` maps local +Z onto the rail-facing direction.
  function townWindows(base, yaw, w, h, d, litChance) {
    const rows = h >= 9 ? 3 : (h >= 5 ? 2 : 1);
    const cols = Math.max(2, Math.floor(w / 1.8));
    for (let r = 0; r < rows; r++) {
      const y = rows === 1 ? h * 0.55 : 1.7 + r * ((h - 2.2) / Math.max(1, rows - 1));
      for (let k = 0; k < cols; k++) {
        const q = new THREE.PlaneGeometry(0.55, 0.8);
        q.translate((k - (cols - 1) / 2) * (w / (cols + 0.4)), y, d / 2 + 0.02);
        q.applyMatrix4(new THREE.Matrix4().compose(base, yaw, V(1, 1, 1)));
        const roll = rnd();
        if (roll < 0.25) add(roll < 0.05 ? M.winFlicker : M.winLit, q, false);
        else add(M.winDark, q, false);
      }
    }
  }
  function townShell(base, yaw, w, h, d, roofMat, occlude) {
    const body = box(w, h + 2, d); body.translate(0, h / 2 - 1, 0); // C1: foot sunk 2 m, the outer ground lies lower
    opts.footprints?.push({ base: base.clone(), yaw: yaw.clone(), w, d });
    const roof = gable(w + 0.4, 1.4 + rnd() * 1.0, d + 0.3); roof.translate(0, h, 0);
    const m4 = new THREE.Matrix4().compose(base, yaw, V(1, 1, 1));
    body.applyMatrix4(m4); roof.applyMatrix4(m4);
    add(M.stone, body, occlude); add(roofMat, roof, occlude);
    return { body, roof };
  }
  function townPost(base, yaw, lx, ly, lz, w, h, d, material, occlude) {
    const g = box(w, h, d); g.translate(lx, ly, lz);
    g.applyMatrix4(new THREE.Matrix4().compose(base, yaw, V(1, 1, 1)));
    add(material, g, occlude); return g;
  }
  // lamp post: pole + arm + dead lamp box, world-space
  function townLamp(p) {
    const pole = new THREE.CylinderGeometry(0.06, 0.09, 3.6, 5); pole.translate(p.x, p.y + 1.8, p.z);
    const arm = box(0.6, 0.06, 0.06); arm.translate(p.x, p.y + 3.5, p.z);
    add(M.iron, mergeGeometries([pole, arm]), true);
    const lamp = box(0.22, 0.3, 0.22); lamp.translate(p.x, p.y + 3.3, p.z);
    add(M.deadLamp, lamp, false);
  }
  // abandoned cart: bed + four wheels, world-space, yawed
  function townCart(p, yaw) {
    const m4 = new THREE.Matrix4().compose(p, yaw, V(1, 1, 1));
    const bed = box(1.9, 0.5, 1.0); bed.translate(0, 0.62, 0); bed.applyMatrix4(m4);
    add(M.timber, bed, true);
    for (const sx of [-0.7, 0.7]) for (const sz of [-0.55, 0.55]) {
      const w = new THREE.CylinderGeometry(0.28, 0.28, 0.09, 8);
      w.rotateZ(Math.PI / 2); w.translate(sx, 0.28, sz); w.applyMatrix4(m4);
      add(M.iron, w, false);
    }
  }
  // broken fence run toward the rail, world-space
  function townFence(from, to) {
    const fd = V(0, 0, 0).subVectors(to, from); const fl = fd.length(); fd.normalize();
    for (let k = 0; k < 4; k++) {
      if (rnd() < 0.3) continue;
      const p = V(0, 0, 0).lerpVectors(from, to, k / 3);
      const post = box(0.1, 0.9 + rnd() * 0.3, 0.1);
      post.rotateZ((rnd() - 0.5) * 0.4); post.translate(p.x, p.y + 0.5, p.z);
      add(M.timber, post, true);
      if (k < 3 && rnd() < 0.6) {
        const q = V(0, 0, 0).lerpVectors(from, to, (k + 0.5) / 3);
        const rl = box(fl / 3, 0.08, 0.06);
        place(rl, V(q.x, q.y + 0.55 + rnd() * 0.2, q.z), fd);
        add(M.timber, rl, false);
      }
    }
  }

  if (set === 'town') {
    // art review item 2: cold moon rim from high behind-left of the track start
    // art review item 4: base intensity 0.5 (was 0.35); lightning target unchanged
    moon = new THREE.DirectionalLight(C.moon, 1.2);
    const s0 = frameAt(0);
    moon.position.copy(s0.pos)
      .addScaledVector(s0.dir, -22)      // behind the start
      .addScaledVector(s0.perp, -26)     // left of the track
      .setY(s0.pos.y + 42);
    moon.target.position.copy(frameAt(totalLen * 0.4).pos);
    group.add(moon.target);
    group.add(moon);

    // ---- first row: shells on BOTH sides every 5-7 m, 5-9 m from the rail
    let side = rnd() < 0.5 ? -1 : 1;
    const stopDs = (level.stops || []).map((st) => st.u * totalLen);
    const fronts = { '-1': [], '1': [] }; // F6 (2): what stands on each side, to close the holes near stops
    for (let d = 5; d < Math.max(6, totalLen - 20); d += 5 + rnd() * 2) {
      side = -side;
      const f = frameAt(d);
      if (d > mouthD - 15) continue; // B8: the gate, its walls and the rock stand here
      const gap = rnd() < 0.25; // every ~4th slot reads as a gap
      if (gap && stopDs.some((sd) => Math.abs(sd - d) < 25)) continue; // filled below
      if (gap) {
        const roll = rnd();
        if (roll < 0.45) {
          townFence(lateral(d, side * 5.5, 0), lateral(d, side * 9, 0));
        } else if (roll < 0.75) {
          townCart(lateral(d, side * 6.5, 0), quatTo(f.dir));
        } else {
          townLamp(lateral(d, side * 4.6, 0));
        }
        continue;
      }
      const narrow = rnd() < 0.2;
      const shed = !narrow && rnd() < 0.2;
      const shop = !narrow && !shed && rnd() < 0.22;
      const w = shed ? 3 + rnd() : (narrow ? 3.2 + rnd() * 0.8 : 4 + rnd() * 2);
      const h = shed ? 2.6 + rnd() * 0.8 : (narrow ? 9 + rnd() * 2 : 5 + rnd() * 3);
      const dp = shed ? 3 + rnd() * 1.5 : 4.5 + rnd() * 2;
      const off = side * ((shed ? 7 : 7.7) + rnd() * 2.5); // fronts stay outside the 4.4 m corridor (levelgen HALF_WIDTH)
      const base = lateral(d, off, 0);
      const faceDir = V(0, 0, 0).subVectors(f.pos, base); faceDir.y = 0; faceDir.normalize();
      const yaw = quatTo(faceDir);
      fronts[side].push({ d, w: Math.max(w, 5) });
      // claude: Blender-built facades (props.js) replace the front-row boxes when the caller collects slots
      if (!shed && opts.houseSlots) { opts.houseSlots.push({ pos: [base.x, base.y, base.z], face: [faceDir.x, faceDir.z], narrow, side }); continue; }
      townShell(base, yaw, w, h, dp, rnd() < 0.5 ? M.dark : M.timber, true);
      townWindows(base, yaw, w, h, dp, 0.25);
      if (shop) { // porch: two posts + a slab roof toward the rail
        const pw = w * 0.8, pd = 1.6, ph = 3.0;
        for (const sx of [-pw / 2 + 0.2, pw / 2 - 0.2]) {
          townPost(base, yaw, sx, ph / 2, dp / 2 + pd - 0.2, 0.16, ph, 0.16, M.timber, true);
        }
        townPost(base, yaw, 0, ph + 0.1, dp / 2 + pd / 2 - 0.2, pw + 0.4, 0.16, pd, M.timber, true);
      }
      if (rnd() < 0.35) { // yard fence between the shell and the rail
        townFence(lateral(d, side * (dp / 2 + 5.2), 0), lateral(d, side * (dp / 2 + 8.4), 0));
      }
      if (rnd() < 0.3) townLamp(lateral(d + 2.5, side * 4.4, 0));
    }

    for (const sd of [-1, 1]) { // F6 (2): low walls and narrower houses where the street still has a hole near a stop
      for (const g of closeGaps(fronts[sd], stopDs)) {
        const gb = lateral(g.d, sd * 8.6, 0), gf = frameAt(g.d);
        const fd = V(0, 0, 0).subVectors(gf.pos, gb); fd.y = 0; fd.normalize();
        townShell(gb, quatTo(fd), g.w, g.kind === 'wall' ? 1.5 : 4.5 + rnd() * 2, 3.5, M.dark, true);
      }
    }

    if (level.mouth) for (const sd of [-1, 1]) for (let d = lastStopD + 14; d < mouthD - 2; d += 5.5) {
      const gf = frameAt(d), base = lateral(d, sd * 9.2, 0);
      const fd = V(0, 0, 0).subVectors(gf.pos, base).setY(0).normalize();
      townShell(base, quatTo(fd), 5.6, 6 + rnd() * 3, 4, rnd() < 0.5 ? M.dark : M.timber, true);
    }

    // ---- second row: taller silhouettes 14-22 m out, no windows
    let side2 = rnd() < 0.5 ? -1 : 1;
    for (let d = 8; d < Math.max(9, totalLen - 24); d += 9 + rnd() * 5) {
      side2 = -side2;
      const f = frameAt(d);
      if (d > mouthD - 8) continue;
      const w = 5 + rnd() * 4, h = 9 + rnd() * 6, dp = 5 + rnd() * 3;
      const base = lateral(d, side2 * (14 + rnd() * 8), 0);
      const faceDir = V(0, 0, 0).subVectors(f.pos, base); faceDir.y = 0; faceDir.normalize();
      townShell(base, quatTo(faceDir), w, h, dp, M.dark, false);
    }

    // crooked gravestones near the end
    for (let i = 0; i < 10; i++) {
      const d = Math.min(mouthD - 16, endD * (0.7 + rnd() * 0.28));
      const p = lateral(d, (rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 8), 0);
      const g = box(0.6, 0.9 + rnd() * 0.4, 0.12);
      g.rotateZ((rnd() - 0.5) * 0.5); g.rotateY(rnd() * Math.PI);
      g.translate(p.x, p.y + 0.45, p.z);
      add(M.stone, g, true);
    }

    // mine headframe far ahead near the end: A-frame of beams + wheel, ~14 m
    {
      const f = frameAt(endD - 26);
      const base = f.pos.clone().addScaledVector(f.perp, 30).addScaledVector(f.dir, 18);
      const yaw = quatTo(V(0, 0, 0).subVectors(f.pos, base).setY(0).normalize());
      const m4 = new THREE.Matrix4().compose(base, yaw, V(1, 1, 1));
      const beam = (lx, ly, lz, w, h, d, rz) => {
        const g = box(w, h, d);
        if (rz) g.rotateZ(rz);
        g.translate(lx, ly, lz); g.applyMatrix4(m4);
        add(M.timber, g, true);
      };
      for (const sz of [-1.6, 1.6]) { // two legs splaying to the apex
        beam(-1.9, 7, sz, 0.4, 14.6, 0.4, 0.26);
        beam(1.9, 7, sz, 0.4, 14.6, 0.4, -0.26);
      }
      beam(0, 13.6, 0, 0.5, 0.5, 3.6, 0);           // apex cross beam
      beam(0, 8.5, 0, 3.4, 0.3, 0.3, 0);            // mid tie
      beam(0, 4.5, 0, 4.4, 0.3, 0.3, 0);            // lower tie
      const wheel = new THREE.TorusGeometry(2.2, 0.18, 5, 14);
      wheel.rotateY(Math.PI / 2); wheel.translate(0, 12.2, 0); wheel.applyMatrix4(m4);
      add(M.iron, wheel, false);
      const hub = new THREE.CylinderGeometry(0.35, 0.35, 0.5, 8);
      hub.rotateZ(Math.PI / 2); hub.translate(0, 12.2, 0); hub.applyMatrix4(m4);
      add(M.iron, hub, false);
    }

    // church at the very end of the track, facing the rail, larger than before
    if (!level.mouth) {
      const f = frameAt(endD);
      const base = f.pos.clone().addScaledVector(f.perp, 30).addScaledVector(f.dir, 34);
      const faceDir = V(0, 0, 0).subVectors(f.pos, base); faceDir.y = 0; faceDir.normalize();
      const yaw = quatTo(faceDir);
      const m4 = new THREE.Matrix4().compose(base, yaw, V(1, 1, 1));
      const body = box(11, 12, 20); body.translate(0, 6, 0); body.applyMatrix4(m4);
      const roof = gable(11.6, 3.2, 20.4); roof.translate(0, 12, 0); roof.applyMatrix4(m4);
      add(M.stone, body, true); add(M.dark, roof, true);
      const tower = box(6, 22, 6); tower.translate(0, 11, 12); tower.applyMatrix4(m4);
      const spire = new THREE.ConeGeometry(4.4, 16, 4); spire.translate(0, 30, 12); spire.applyMatrix4(m4);
      add(M.dark, mergeGeometries([tower, spire]), false);
      // a few warm windows on the rail-facing face of the nave
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
        const q = new THREE.PlaneGeometry(0.7, 1.6);
        q.translate((k - 1.5) * 2.4, 3 + r * 4.5, 10.05);
        q.applyMatrix4(m4);
        add(rnd() < 0.25 ? M.winLit : M.winDark, q, false);
      }
    }

    // distant hills
    for (let i = 0; i < 9; i++) {
      const d = rnd() * totalLen;
      const p = lateral(d, (rnd() < 0.5 ? -1 : 1) * (60 + rnd() * 40), 0);
      const r = 18 + rnd() * 26, h = 6 + rnd() * 12;
      const cone = new THREE.ConeGeometry(r, h, 6); cone.translate(p.x, p.y + h / 2 - 2, p.z);
      add(M.hill, cone, false);
    }
  }

  // the flooded galleries: black water over the floor, mist sheets drifting on it, rings where a Hollow will rise
  function floodedMine() {
    const pos = [], idx = [], N = Math.ceil(totalLen / 3);
    for (let i = 0; i <= N; i++) {
      const f = frameAt(Math.min(totalLen, i * 3));
      for (const s of [-1, 1]) pos.push(f.pos.x + f.perp.x * s * 4.2, f.pos.y - 0.06, f.pos.z + f.perp.z * s * 4.2);
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setIndex(idx); wg.computeVertexNormals();
    const wm = new THREE.Mesh(wg, M.water); wm.renderOrder = 1; wm.frustumCulled = false; group.add(wm);
    M.stone.roughness = 0.3; M.stone.color.set(0x5a6c76); M.stone.emissive.set(0x0e2630);
    M.water.color.set(0x1c3038); M.water.emissive.set(0x0a1c24); M.water.roughness = 0.15; M.water.metalness = 0; // wet rock
    const mistM = new THREE.MeshBasicMaterial({ color: 0x6a8a98, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    mats.push(mistM);
    dynamic.mist = [];
    for (let i = 0; i < 6; i++) {
      const d = (i + 0.5) * totalLen / 6, f = frameAt(d);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.4), mistM);
      m.rotation.x = -Math.PI / 2; m.position.set(f.pos.x, f.pos.y - 0.1 + (i % 2) * 0.35, f.pos.z); m.renderOrder = 2; m.frustumCulled = false;
      group.add(m); dynamic.mist.push({ m, x: m.position.x, z: m.position.z, ph: i * 1.7, ax: f.perp.x, az: f.perp.z });
    }
    dynamic.rings = [];
    dynamic.waterPlane = wm;
    // the face under the surface at the scare stop: one plane, eyes shut then open (two small canvas textures, swapped by opacity)
    const wr = level.stops.findIndex((s) => s.waterRise);
    if (wr >= 0) {
      const st = level.stops[wr], f = frameAt(st.u * totalLen);
      const tex = (open) => { // 32x32 RGBA by hand (no canvas: the tests run without a DOM)
        const N = 32, d = new Uint8Array(N * N * 4);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const r = Math.hypot(x - 15.5, y - 15.5) / 15.5, i = (y * N + x) * 4;
          let c = 190, a = Math.max(0, 1 - r) * 215;
          const eye = (x >= 8 && x <= 13 || x >= 19 && x <= 24) && y >= 13 && y <= 15, mouth = x >= 13 && x <= 19 && y === 23;
          if (eye) { if (open) { c = 240; a = 255; } else { c = 16; a = 255; } }
          if (mouth) { c = 16; a = 255; }
          d[i] = c; d[i + 1] = c + 6; d[i + 2] = c + 4; d[i + 3] = a;
        }
        const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.needsUpdate = true; return t;
      };
      const mk = (open) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: tex(open), transparent: true, depthWrite: false, opacity: open ? 0 : 1 })); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.frustumCulled = false; m.visible = false; group.add(m); return m; };
      dynamic.face = { shut: mk(false), open: mk(true), x: st.waterRise.face[0], z: st.waterRise.face[1], y: f.pos.y - 0.06, stop: wr, def: st.waterRise, leave: -1 };
    }
  }
  function ripple(p) {
    if (!dynamic.rings) return;
    const g = new THREE.RingGeometry(0.15, 0.22, 28); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x8fb0bc, transparent: true, opacity: 0.8, depthWrite: false }));
    m.position.set(p[0], p[1] + 1.6 - 0.04, p[2]); m.renderOrder = 3; group.add(m);
    dynamic.rings.push({ m, age: 0 });
  }

  if (set === 'mine') {
    // octagon tunnel shell with jitter
    const RINGS = 8, pos = [], idx = [];
    const ring = (f, jitter) => {
      const out = [];
      for (let k = 0; k < RINGS; k++) {
        const a = (k / RINGS) * Math.PI * 2 + Math.PI / RINGS;
        const rx = 3.5 + (jitter ? (rnd() - 0.5) * 0.7 : 0);
        const ry = 2.5 + (jitter ? (rnd() - 0.5) * 0.6 : 0);
        out.push(V(f.pos.x + f.perp.x * Math.cos(a) * rx, f.pos.y + 2.0 + Math.sin(a) * ry, f.pos.z + f.perp.z * Math.cos(a) * rx));
      }
      return out;
    };
    const rings = [];
    for (let i = 0; i <= segs.length; i++) {
      const f = frameAt(Math.min(totalLen, i * 4));
      rings.push(ring(f, true));
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let k = 0; k < RINGS; k++) {
        const b = (k + 1) % RINGS; // claude: index within the ring, not the flat array
        pos.push(...rings[i][k].toArray(), ...rings[i + 1][k].toArray(), ...rings[i + 1][b].toArray());
        pos.push(...rings[i][k].toArray(), ...rings[i + 1][b].toArray(), ...rings[i][b].toArray());
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // art review item 2: per-vertex rock tint, +/-12% around white (multiplied by the
    // material colour); vertexColors on, applyGrime kept below.
    {
      const n = tg.getAttribute('position').count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const v = 0.88 + rnd() * 0.24; // 0.88 - 1.12
        col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v;
      }
      tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    tg.computeVertexNormals();
    // claude: darker, wetter rock for the mine so the lantern doesn't flatten it to beige
    const rock = mat({ color: 0x3b3632, roughness: 0.85, metalness: 0.05, flatShading: true, side: THREE.DoubleSide });
    rock.vertexColors = true; // art review item 2
    applyGrime(rock, { kind: 'rock' });
    add(rock, tg, true);

    // ---- art review item 1: rough plank walkway either side of the ballast.
    // 0.25 x 0.04 x 1.6 m planks, long axis along the track, every 0.3 m,
    // 1.2-2.6 m from the rail centre, 15% missing, per-instance colour +/-15%
    // around #4a3a2e, height jitter 0-0.02 m, yaw +/-3 degrees.
    {
      const step = 0.3;
      const perSide = Math.max(1, Math.floor(totalLen / step));
      const inst = new THREE.InstancedMesh(box(0.25, 0.04, 1.6), M.plank, perSide * 2);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const col = new THREE.Color();
      const base = new THREE.Color(0x4a3a2e);
      let k = 0;
      for (const s of [-1, 1]) {
        for (let i = 0; i < perSide; i++) {
          if (rnd() < 0.15) continue; // missing plank
          const f = frameAt((i + 0.5) * step);
          const p = f.pos.clone().addScaledVector(f.perp, s * (1.2 + rnd() * 1.4));
          p.y += 0.02 + rnd() * 0.02; // height jitter 0-0.02 m above the rail datum
          q.copy(quatTo(f.dir));
          q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, (rnd() - 0.5) * (Math.PI / 60))); // +/-3 deg yaw
          m4.compose(p, q, V(1, 1, 1));
          inst.setMatrixAt(k, m4);
          col.copy(base).multiplyScalar(0.85 + rnd() * 0.3); // +/-15%
          inst.setColorAt(k, col);
          k++;
        }
      }
      inst.count = k; // drop the skipped slots instead of leaving gaps at the origin
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = false;
      group.add(inst);
    }

    // timber frames, lanterns, carts, puddles
    const nF = Math.floor(totalLen / 6);
    for (let i = 0; i <= nF; i++) {
      const d = i * 6 + rnd() * 1.5; const f = frameAt(d);
      if (level.boards?.some((b) => Math.hypot(f.pos.x - b.pos[0], f.pos.z - b.pos[2]) < 9)) continue; // B11: no frame stands in front of a painted board
      for (const s of [-1, 1]) {
        const p = f.pos.clone().addScaledVector(f.perp, s * 2.7);
        const post = box(0.26, 3.4, 0.26); post.translate(p.x, p.y + 1.7, p.z);
        add(M.timber, post, true);
      }
      const beam = box(5.9, 0.3, 0.3);
      place(beam, V(f.pos.x, f.pos.y + 3.5, f.pos.z), f.perp);
      add(M.timber, beam, true);
      if (rnd() < 0.45) { // hanging dead lantern
        const p = f.pos.clone().addScaledVector(f.perp, (rnd() - 0.5) * 3);
        const chain = new THREE.CylinderGeometry(0.015, 0.015, 0.6, 4); chain.translate(p.x, p.y + 3.1, p.z);
        // claude: a miner's lamp shape (body, conical cap, base) instead of a floating cube
        const body = new THREE.CylinderGeometry(0.075, 0.08, 0.2, 8); body.translate(p.x, p.y + 2.68, p.z);
        const cap = new THREE.ConeGeometry(0.1, 0.1, 8); cap.translate(p.x, p.y + 2.83, p.z);
        const base = new THREE.CylinderGeometry(0.095, 0.095, 0.035, 8); base.translate(p.x, p.y + 2.565, p.z);
        add(M.iron, mergeGeometries([chain, body, cap, base]), false);
      }
    }
    for (let i = 0; i < Math.floor(totalLen / 14); i++) {
      const d = 8 + rnd() * (totalLen - 12);
      const p = lateral(d, (rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 1.5), 0);
      const body = box(1.4, 0.8, 0.9); body.translate(p.x, p.y + 0.55, p.z);
      const parts = [body];
      for (const sx of [-0.5, 0.5]) for (const sz of [-0.35, 0.35]) {
        const w = new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8);
        w.rotateZ(Math.PI / 2); w.translate(p.x + sx * 1.1, p.y + 0.16, p.z + sz);
        parts.push(w);
      }
      add(M.iron, mergeGeometries(parts), true);
    }
    for (let i = 0; i < 8; i++) {
      const d = 5 + rnd() * (totalLen - 10);
      const p = lateral(d, (rnd() - 0.5) * 5, 0.02);
      const g = new THREE.CircleGeometry(0.8 + rnd() * 1.6, 10);
      g.rotateX(-Math.PI / 2); g.translate(p.x, p.y, p.z);
      const m = new THREE.Mesh(g, M.water); m.renderOrder = 1;
      group.add(m); dynamic.water.push({ mesh: m, y: p.y, phase: rnd() * 6 });
    }
    if (level.flooded) floodedMine();
    else    // B4: a lit lamp every 10 m with an amber dust cone (emissive and additive only: no real lights), falling grit
    {
      const lampM = mat({ color: 0x3a2a14, roughness: 0.6, emissive: C.amber, emissiveIntensity: 2.4 });
      const coneM = new THREE.MeshBasicMaterial({ color: 0xc88a3a, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, vertexColors: true });
      dynamic.lamps = [];
      for (let d = 6; d < totalLen - 2; d += 10) {
        const f = frameAt(d), side = (Math.floor(d / 10) % 2) ? 1 : -1;
        const p = f.pos.clone().addScaledVector(f.perp, side * 2.3);
        const lm = lampM.clone(), cmat = coneM.clone(); // per-lamp materials so the stop 6 scare can put them out one by one
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), lm); l.position.set(p.x, p.y + 3.0, p.z); group.add(l);
        const cg = new THREE.ConeGeometry(1.3, 3.0, 24, 1, true); // fade by vertex colour: full at the lamp, 0 at the floor, no hard rim
        cg.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: cg.attributes.position.count }, (_, i) => { const v = cg.attributes.position.getY(i) > 0 ? 1 : 0; return [v, v, v]; }).flat(), 3));
        const c = new THREE.Mesh(cg, cmat); c.position.set(p.x, p.y + 1.5, p.z); c.renderOrder = 2; group.add(c);
        dynamic.lamps.push({ d, lm, cmat, e: lm.emissiveIntensity, o: cmat.opacity });
      }
      const N = 160, gp = new Float32Array(N * 3), gv = [];
      for (let i = 0; i < N; i++) {
        const f = frameAt(rnd() * totalLen), o = (rnd() - 0.5) * 5;
        gp[i * 3] = f.pos.x + f.perp.x * o; gp[i * 3 + 1] = f.pos.y + rnd() * 4; gp[i * 3 + 2] = f.pos.z + f.perp.z * o;
        gv.push(0.15 + rnd() * 0.3);
      }
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
      const grit = new THREE.Points(gg, new THREE.PointsMaterial({ color: 0x8a7a66, size: 0.04, transparent: true, opacity: 0.7, depthWrite: false }));
      grit.frustumCulled = false; group.add(grit);
      dynamic.grit = { pos: gp, v: gv, geo: gg };
    }

  }

  if (set === 'chapel') {
    // floor
    {
      const pos = [], idx = [];
      for (let i = 0; i < pts.length; i++) {
        const g = segs[Math.min(i, segs.length - 1)], p = pts[i];
        pos.push(p.x - g.perp.x * 12, p.y + 0.01, p.z - g.perp.z * 12, p.x + g.perp.x * 12, p.y + 0.01, p.z + g.perp.z * 12);
        if (i < pts.length - 1) { const b = i * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx); g.computeVertexNormals();
      add(M.stone, g, false);
    }
    // C2: walls and aisle roofs, so no haze shows past the sides; a lancet in every second bay
    {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(naveShell(pts.map((p) => [p.x, p.y, p.z])), 3));
      g.computeVertexNormals();
      g.setIndex([...Array(g.attributes.position.count).keys()]); // the merge wants every stone piece indexed alike
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      add(M.stone, g, false);
      const arch = new THREE.Shape();
      arch.moveTo(-0.45, 0); arch.lineTo(0.45, 0); arch.lineTo(0.45, 2.8);
      arch.quadraticCurveTo(0.4, 3.5, 0, 3.9); arch.quadraticCurveTo(-0.4, 3.5, -0.45, 2.8);
      for (const d of naveWindows(totalLen)) for (const s of [-1, 1]) {
        const p = lateral(d, s * (NAVE.wall - 0.06), 1.6);
        const m4 = new THREE.Matrix4().compose(p, quatTo(V(0, 0, 0).subVectors(frameAt(d).pos, p).setY(0).normalize()), V(1, 1, 1));
        add(M.lancet, new THREE.ShapeGeometry(arch, 4).applyMatrix4(m4), false);
        add(M.stone, box(1.3, 0.18, 0.3).translate(0, -0.09, 0).applyMatrix4(m4), false);
        for (const x of [-0.56, 0.56]) add(M.stone, box(0.2, 2.9, 0.16).translate(x, 1.45, 0).applyMatrix4(m4), false);
      }
    }
    // pillars, pews, candles, vault
    const nP = Math.floor(totalLen / 7);
    for (let i = 1; i < nP; i++) {
      const d = i * 7;
      for (const s of [-1, 1]) {
        const p = lateral(d, s * 6, 0);
        const col = new THREE.CylinderGeometry(0.45, 0.55, 6.5, 7); col.translate(p.x, p.y + 3.25, p.z);
        const cap = box(1.3, 0.4, 1.3); cap.translate(p.x, p.y + 6.6, p.z);
        add(M.stone, mergeGeometries([col, cap]), true);
        // arched rib toward the centre
        const rib = new THREE.TorusGeometry(6, 0.18, 4, 10, Math.PI / 2);
        rib.rotateY(s > 0 ? Math.PI : 0); rib.rotateZ(0);
        place(rib, V(p.x, p.y + 6.5, p.z), V(0, 0, 0).subVectors(frameAt(d).pos, p).setY(0).normalize());
        add(M.stone, rib, false);
      }
      // vault ceiling
      const f = frameAt(d);
      const vault = new THREE.CylinderGeometry(7, 7, 7.2, 10, 1, true, 0, Math.PI);
      vault.rotateZ(Math.PI / 2); vault.rotateY(Math.PI / 2);
      vault.translate(f.pos.x, f.pos.y + 6.4, f.pos.z);
      M.stone.side = THREE.DoubleSide;
      add(M.stone, vault, false);
      // broken pews
      for (const s of [-1, 1]) {
        if (rnd() < 0.35) continue;
        const p = lateral(d + 3.5, s * 3, 0);
        const seat = box(2.4, 0.1, 0.45); seat.translate(p.x, p.y + 0.5, p.z);
        const back = box(2.4, 0.7, 0.08); back.translate(p.x, p.y + 0.85, p.z + 0.25);
        const legA = box(0.1, 0.5, 0.4); legA.translate(p.x - 1.1, p.y + 0.25, p.z);
        const legB = legA.clone(); legB.translate(2.2, 0, 0);
        const tilt = new THREE.Matrix4().makeRotationZ((rnd() - 0.5) * 0.25);
        const m4 = new THREE.Matrix4().compose(p, quatTo(f.perp), V(1, 1, 1));
        for (const g of [seat, back, legA, legB]) { g.applyMatrix4(tilt); g.applyMatrix4(m4); add(M.timber, g, true); }
      }
      // candle cluster (emissive only; at most 6 real lights in the chapel)
      const p = lateral(d + 1.5, (i % 2 ? -1 : 1) * 4.6, 0);
      const stand = new THREE.CylinderGeometry(0.05, 0.12, 1.2, 5); stand.translate(p.x, p.y + 0.6, p.z);
      add(M.iron, stand, true);
      const flames = [];
      for (let k = 0; k < 5; k++) {
        const c = new THREE.CylinderGeometry(0.035, 0.04, 0.22 + rnd() * 0.2, 5);
        c.translate(p.x + (rnd() - 0.5) * 0.3, p.y + 1.3, p.z + (rnd() - 0.5) * 0.3);
        add(M.timber, c, false);
        const fl = new THREE.ConeGeometry(0.03, 0.09, 5);
        fl.translate(p.x + (rnd() - 0.5) * 0.3, p.y + 1.48, p.z + (rnd() - 0.5) * 0.3);
        flames.push(fl);
      }
      add(M.candle, mergeGeometries(flames), false);
      if (dynamic.candleLights < 6 && i % 3 === 1) {
        const l = new THREE.PointLight(C.flame, 1.4, 7, 2);
        l.position.copy(p).setY(p.y + 1.5);
        group.add(l); dynamic.candleLights++;
        dynamic.water.push({ mesh: l, light: true, base: 1.4, phase: rnd() * 6 });
      }
    }
    // the chancel the ride ends at: a screen with a way through for the rails (B8: it was a blank slab on the rail)
    {
      const f = frameAt(endD + 9), yaw = quatTo(f.dir);
      const at = (m, w, h, d, x, y, z) => add(m, place(box(w, h, d).translate(x, y, z), f.pos, f.dir), false);
      for (const s of [-1, 1]) {
        at(M.stone, 2.4, 1.1, 1.2, s * 2.7, 0.55, -1.4);
        at(M.dark, 2.6, 4.6, 0.4, s * 2.9, 2.3, 0);
        at(M.stone, 0.45, 5.6, 0.6, s * 1.6, 2.8, 0);
        at(M.lancet, 0.7, 2.4, 0.05, s * 2.9, 2.7, -0.24);
        for (const x of [2.0, 2.7, 3.4]) { at(M.candle, 0.07, 0.35, 0.07, s * x, 1.27, -1.4); at(M.flame, 0.07, 0.11, 0.07, s * x, 1.52, -1.4); }
      }
      at(M.stone, 3.7, 0.5, 0.6, 0, 5.2, 0);
      at(M.lancet, 0.9, 1.8, 0.1, 0, 6.5, 0);
    }
    // ---- art review item 5: a cold shaft from the mid-nave window of the LEFT wall
    // (perp = dir x up is the right-hand side, so the left wall sits at -perp).
    // Light budget: 6 candle points (above) + 1 spot here = 7, under the cap of 8.
    {
      const ds = naveWindows(totalLen), d = ds.reduce((a, b) => (Math.abs(b - endD * 0.5) < Math.abs(a - endD * 0.5) ? b : a));
      const f = frameAt(d);
      const winPos = lateral(d, -(NAVE.wall - 0.1), 4.6);
      const inward = V(0, 0, 0).subVectors(f.pos, winPos).setY(0).normalize();
      const spot = new THREE.SpotLight(C.moon, 6, 30, 0.35, 0.6, 1);
      spot.position.copy(winPos).addScaledVector(inward, 0.3);
      spot.target.position.copy(f.pos).setY(f.pos.y); // floor of the nave
      spot.castShadow = false;
      group.add(spot.target);
      group.add(spot);
    }
  }

  let shellRings = null, lampOutline = false;
  if (set === 'cavern') {
    // rough rock shell 15-25 m out, ceiling at 18 m
    const RINGS = 28, pos = [];
    const rings = [];
    for (let i = 0; i <= segs.length; i++) {
      const f = frameAt(Math.min(totalLen, i * 4));
      const r = [];
      for (let k = 0; k < RINGS; k++) {
        const a = (k / RINGS) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        const rad = 15 + rnd() * 10 + (c > 0.2 ? 4 : 0); // the far (right) side lies further out
        // dome above; below, the floor falls away in broken ledges on the far side
        const y = 1 + (sn > 0 ? Math.pow(sn, 1.5) * (15 + rnd() * 6) : sn * (3 + rnd() * 2)) + (sn < 0 && c > 0.25 ? -sn * 1.6 * c * (0.7 + rnd() * 0.6) : 0);
        r.push(V(f.pos.x + f.perp.x * c * rad, f.pos.y + y, f.pos.z + f.perp.z * c * rad));
      }
      for (let pass = 0; pass < 6; pass++) for (let k = 0; k < RINGS; k++) { // no straight vertical edge over 3 m: ease the step
        const A = r[k], B = r[(k + 1) % RINGS];
        if (Math.hypot(A.x - B.x, A.z - B.z) < 0.7 && Math.abs(A.y - B.y) > 2.8) B.y = A.y + Math.sign(B.y - A.y) * 2.8;
      }
      rings.push(r);
    }
    shellRings = rings;
    for (let i = 0; i < rings.length - 1; i++)
      for (let k = 0; k < RINGS; k++) {
        const b = (k + 1) % RINGS; // claude: index within the ring
        pos.push(...rings[i][k].toArray(), ...rings[i + 1][k].toArray(), ...rings[i + 1][b].toArray());
        pos.push(...rings[i][k].toArray(), ...rings[i + 1][b].toArray(), ...rings[i][b].toArray());
      }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.computeVertexNormals();
    M.stone.side = THREE.DoubleSide;
    add(M.stone, cg, true);
    // stalactites
    for (let i = 0; i < 40; i++) {
      const f = frameAt(rnd() * totalLen);
      const p = f.pos.clone().addScaledVector(f.perp, (rnd() - 0.5) * 22);
      const h = 1.5 + rnd() * 4;
      const cone = new THREE.ConeGeometry(0.25 + rnd() * 0.5, h, 5);
      cone.rotateX(Math.PI); cone.translate(p.x, p.y + 17 - h / 2, p.z);
      add(M.stone, cone, false);
    }
    { // the Great Lamp's outline, far below and far ahead, a flat black silhouette seen from stop 0 (no light)
      const f = frameAt(Math.min(totalLen, 60)), p = f.pos.clone().addScaledVector(f.perp, 16);
      const sil = new THREE.Mesh(new THREE.PlaneGeometry(14, 40), new THREE.MeshBasicMaterial({ map: lampSilTex(), transparent: true, fog: false, side: THREE.DoubleSide }));
      sil.position.set(p.x, p.y - 9, p.z); sil.lookAt(f.pos.x, p.y - 9, f.pos.z); sil.frustumCulled = false;
      group.add(sil); lampOutline = true;
      if (typeof document !== 'undefined') { // a faint warm haze just behind it so the black shape stands out against the dark
        const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hazeCanvas()), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
        const dir = new THREE.Vector3(p.x - f.pos.x, 0, p.z - f.pos.z).normalize();
        haze.scale.set(34, 46, 1);
        haze.position.set(p.x + dir.x * 1.5, p.y - 9, p.z + dir.z * 1.5); haze.frustumCulled = false;
        haze.renderOrder = -1;
        group.add(haze);
      }
    }
    if (typeof document !== 'undefined') {
      const f = frameAt(endD + 22);
      dynamic.dawn = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hazeCanvas()), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      dynamic.dawn.position.copy(f.pos).setY(f.pos.y + 2.5); dynamic.dawn.scale.set(26, 18, 1); dynamic.dawn.visible = false;
      group.add(dynamic.dawn);
    }
    // glowing-dead giant lamp near the end
    {
      const f = frameAt(endD - 6);
      const p = f.pos.clone().addScaledVector(f.perp, 9);
      const parts = [];
      const base = new THREE.CylinderGeometry(1.6, 2.2, 1.2, 8); base.translate(p.x, p.y + 0.6, p.z); parts.push(base);
      const mast = new THREE.CylinderGeometry(0.3, 0.4, 9, 6); mast.translate(p.x, p.y + 5.5, p.z); parts.push(mast);
      for (let k = 0; k < 6; k++) { // cage
        const a = (k / 6) * Math.PI * 2;
        const bar = new THREE.CylinderGeometry(0.08, 0.08, 4.4, 4);
        bar.translate(p.x + Math.cos(a) * 1.7, p.y + 11.5, p.z + Math.sin(a) * 1.7);
        parts.push(bar);
      }
      const ringT = new THREE.TorusGeometry(1.7, 0.1, 4, 12); ringT.rotateX(Math.PI / 2); ringT.translate(p.x, p.y + 13.7, p.z); parts.push(ringT);
      add(M.iron, mergeGeometries(parts), true);
      const sphere = new THREE.SphereGeometry(1.5, 12, 10); sphere.translate(p.x, p.y + 11.5, p.z);
      sphere.userData.hit = { kind: 'brazier', id: '__cavern_lamp' };
      const gm = new THREE.Mesh(sphere, M.glass);
      group.add(gm); occluders.push(gm);
      braziers.set('__cavern_lamp', { id: '__cavern_lamp', pos: V(p.x, p.y + 11.5, p.z), radius: 24, lit: false, flame: null, light: null, phase: rnd() * 10 });
    }
  }

  // ---- crate stacks and side doorways (core decides where: level.layout) --
  const parts = new Map(); // one mesh per material, so a street of doors costs a few draw calls
  const boxAt = (frame, m, w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z);
    if (frame) g.applyMatrix4(frame);
    if (!parts.has(m)) parts.set(m, []);
    parts.get(m).push(g);
  };
  for (const b of level.layout?.blockers || []) { // shortcut: plain boxes, a Blender crate model when M9 gets to props
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, turn = Math.sin(x * 7 + z * 3) * 0.12;
    boxAt(null, M.timber, 1.05, 0.68, 1.05, x, b.y + 0.34, z, turn);
    for (const y of [0.1, 0.58]) boxAt(null, M.iron, 1.09, 0.07, 1.09, x, b.y + y, z, turn);
    boxAt(null, M.timber, 0.66, 0.42, 0.66, x + 0.12, b.y + 0.89, z - 0.1, turn + 0.5);
  }
  const doors = level.layout?.doors || [];
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  mats.push(voidMat);
  for (const d of doors) {
    const door = new THREE.Matrix4().makeRotationY(Math.atan2(d.face[0], d.face[1])) // local +z looks at the rail
      .setPosition(d.pos[0], d.pos[1], d.pos[2]);
    boxAt(door, voidMat, 1.5, 2.55, 0.05, 0, 1.27, 0);
    for (const x of [-0.82, 0.82]) boxAt(door, M.timber, 0.18, 2.7, 0.26, x, 1.35, 0.06);
    boxAt(door, M.timber, 2.0, 0.22, 0.3, 0, 2.68, 0.06);
    if (set !== 'town') continue; // the mine's tunnel wall is already there
    // shortcut: a free-standing stone doorway in front of the houses; a door in a real facade needs M9's Blender houses
    for (const x of [-1.3, 1.3]) boxAt(door, M.stone, 0.8, 3.2, 0.22, x, 1.6, -0.04);
    boxAt(door, M.stone, 3.4, 0.5, 0.22, 0, 3.05, -0.05);
    for (const b of doorShell(d.side)) boxAt(door, b.kind === 'board' ? M.timber : M.stone, b.size[0], b.size[1], b.size[2], b.at[0], b.at[1], b.at[2]);
    // a return wall on the near side, so whoever waits behind the door can't be seen from up the road
    boxAt(door, M.stone, 0.24, 2.9, 1.8, d.side * 1.2, 1.45, -0.9);
  }
  for (const [m, geos] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.frustumCulled = false;
    group.add(mesh); occluders.push(mesh);
  }

  // ---- merge statics -----------------------------------------------------
  for (const [material, geos] of statics) {
    if (!geos.length) continue;
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.frustumCulled = false;
    group.add(mesh);
    if (merged.userData.occludes) occluders.push(mesh);
    else for (const g of geos) if (g.userData.occludes) { /* single-geo occluder already pushed */ }
  }
  // single-geometry occluders were pushed above; collect any stragglers
  for (const [, geos] of statics) for (const g of geos)
    if (g.userData.occludes && !occluders.includes(g) && g.geometry === undefined) { /* noop */ }

  // ---- API ---------------------------------------------------------------
  const passages = level.fork ? createPassages({ group, level, frameAt, quatTo, total: totalLen, occluders }) : null;

  let t = 0;
  function setBrazierLit(id) {
    const b = braziers.get(id);
    if (!b || b.lit) return;
    b.lit = true;
    if (b.hull) b.hull.visible = false; // nothing left to shoot for
    const fl = new THREE.Mesh(flameGeo, M.flame);
    fl.position.copy(b.pos).setY(b.pos.y + 1.25);
    group.add(fl); b.flame = fl;
    const l = new THREE.PointLight(C.lightWarm, 6, b.radius * 1.6, 2);
    l.position.copy(b.pos).setY(b.pos.y + 1.4);
    group.add(l); b.light = l;
  }

  const mouth = level.mouth ? createMouth({ group, M, mats, quatTo, stops: level.stops.length, gate: frameAt(lastStopD + 22), mouth: frameAt(mouthD) }) : null;

  function update(dt, game, calmFlash) {
    t += dt;
    mouth?.update(dt, game);
    const bang = !!passages?.update(dt, game);
    if (dynamic.dawn) dynamic.dawn.visible = !!game && game.rider.stopIndex >= level.stops.length;
    for (const w of dynamic.mist || []) { w.m.position.x = w.x + w.ax * Math.sin(t * 0.25 + w.ph) * 1.5; w.m.position.z = w.z + w.az * Math.sin(t * 0.25 + w.ph) * 1.5; }
    if (dynamic.rings) for (let i = dynamic.rings.length - 1; i >= 0; i--) {
      const r = dynamic.rings[i]; r.age += dt;
      r.m.scale.setScalar(1 + r.age * 5); r.m.material.opacity = Math.max(0, 0.8 * (1 - r.age / 1.2));
      if (r.age > 1.2) { group.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); dynamic.rings.splice(i, 1); }
    }
    // brazier flicker
    for (const b of braziers.values()) {
      if (!b.lit || !b.light) continue;
      const n = Math.sin(t * 11 + b.phase) * 0.5 + Math.sin(t * 23.7 + b.phase * 2) * 0.3 + Math.sin(t * 5.1) * 0.2;
      b.light.intensity = 6 * (0.82 + 0.18 * n);
      if (b.flame) { b.flame.scale.set(1 + n * 0.12, 1 + n * 0.25, 1 + n * 0.12); b.flame.rotation.y = t * 2; }
    }
    { const k = 1 - (game?.blackout || 0); M.candle.emissiveIntensity = 0.9 * k; M.flame.emissiveIntensity = 2.2 * k; } // B7 blackout: candle flames out
    if (dynamic.lamps && game?.stopStats?.index === 6) { // B4 scare: the six lamps ahead go out far to near, 1.2 s apart from 3 s
      const D = (game.level.stops[6].u || 0) * totalLen, since = game.t - game.stopStats.t0;
      const ahead = dynamic.lamps.filter((l) => l.d >= D).slice(0, 6).reverse();
      ahead.forEach((l, k) => { const out = THREE.MathUtils.clamp((since - 3 - 1.2 * k) / 0.3, 0, 1); l.lm.emissiveIntensity = l.e * (1 - out); l.cmat.opacity = l.o * (1 - out); });
    }
    if (dynamic.grit) { // B4 grit falls and wraps, 4 m
      const g = dynamic.grit, dt = Math.min(0.1, t - (g.t || t)); g.t = t;
      for (let i = 0; i < g.v.length; i++) { const y = g.pos[i * 3 + 1] - g.v[i] * dt; g.pos[i * 3 + 1] = y < 0 ? y + 4 : y; }
      g.geo.attributes.position.needsUpdate = true;
    }
    if (dynamic.face && game) { // galleries stop 7: the water climbs over the rail and holds; the face under it opens its eyes
      const fc = dynamic.face, here = (game.phase === 'stop' || game.passing) && game.rider.stopIndex === fc.stop && game.stopStats;
      const tt = here ? game.t - game.stopStats.t0 : -1;
      if (here) fc.leave = -1; else if (fc.leave >= 0 || fc.seen) fc.leave = fc.leave < 0 ? 0 : fc.leave + Math.min(0.1, dt);
      if (here) fc.seen = true;
      const h = here ? waterRiseHeight(tt, fc.def) : fc.seen ? waterRiseHeight(99, fc.def, fc.leave) : 0;
      dynamic.waterPlane.position.y = h;
      const vis = h > 0.05, eyes = here ? faceEyes(tt, fc.def) : 0;
      fc.shut.visible = fc.open.visible = vis;
      fc.shut.position.set(fc.x, fc.y + h - 0.05, fc.z); fc.open.position.copy(fc.shut.position);
      fc.shut.material.opacity = 1 - eyes; fc.open.material.opacity = eyes;
    }
    // candle / water shimmer
    for (const w of dynamic.water) {
      if (w.light) { /* blackout: intensity only, never the light count */ w.mesh.intensity = w.base * (0.75 + 0.25 * Math.sin(t * 9 + w.phase)) * (1 - (game?.blackout || 0)); continue; }
      w.mesh.position.y = w.y + Math.sin(t * 1.7 + w.phase) * 0.012;
    }
    M.water.roughness = 0.08 + 0.05 * (0.5 + 0.5 * Math.sin(t * 0.9));
    // art review item 4: a small subset of town windows flicker slowly
    M.winFlicker.emissiveIntensity = 1.2 * (0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.7)) * (0.7 + 0.3 * Math.sin(t * 2.3)));
    // art review item 3: lightning double flicker, town only
    if (moon) {
      let target = 0.5; // art review item 4: base moonlight, was 0.35
      if (!calmFlash && game && game.weather && lightningActive(game.weather)) {
        const flash = game.weather.flash; // counts down from 0.25
        target = (flash > 0.19 || flash <= 0.14) ? 2.5 : 0; // claude: 6 washed the town out to white boxes
      }
      moon.intensity = target;
    }
    return bang;
  }

  function dispose() {
    scene.remove(group);
    passages?.dispose();
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of mats) m.dispose();
    flameGeo.dispose();
    occluders.length = 0;
    braziers.clear();
    dynamic.water.length = 0;
  }

  return { occluders, update, setBrazierLit, ripple, dispose, waterY: () => (dynamic.waterPlane ? dynamic.waterPlane.position.y : 0), stats: { shell: shellRings ? shellRings.map((r) => r.map((v) => v.toArray())) : null, lampOutline, flooded: !!level.flooded, lamps: (dynamic.lamps || []).length, waterPlane: !!dynamic.waterPlane, mist: (dynamic.mist || []).length } };
}
