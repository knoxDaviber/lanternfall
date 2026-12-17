// FILE: src/gfx/boss.js
// The Wick-Mother — presentation only. Reads `game.boss` (see src/core/boss.js) and plays events.
// Never mutates core state. three.js r187.
//
// Silhouette contract (lead review, round 6): ONE creature, not a stack of parts.
//   1. a short DRAPED wax skirt: at most 1.6 m tall (under 40 % of the 8 m figure), flaring from
//      r 1.0 at the top to r 2.4 at the ground, 32 radial segments, smooth shading, wavy hem,
//      soft vertical folds and 20 sharp narrow wax drips hanging off the hem; vertex colours run
//      from #3b2a1e at the hem to #6a5a44 at the top;
//   2. a separate broad hunched TORSO (wax ribcage) that rises out of the skirt to 6.0 m and
//      bends forward so the shoulders sit ~1.8 m toward the player. Its widest point is the chest
//      bulge spanning y 3.0-4.5 at r 1.50 = 1.5x the skirt top (SKIRT_R_TOP 1.0), so the read is
//      skirt -> hips -> broad hunched chest -> shoulders with no step between them. One smooth
//      LatheGeometry with 32 radial segments and smooth shading. The side hearts sit at
//      heartWorldPos-consistent offsets h1 [-1.6, 3.0, 0.5], h2 [1.6, 3.0, 0.5], i.e. 0.10 m
//      outside the chest surface at that height, and the view sinks each of them 0.35 m along the
//      facing direction so ~60 % of the icosahedron is inside the cavity. Wax ribcage arms reach
//      out to cradle the two side hearts so they visibly belong to her body;
//   3. a thin long neck, ONE smooth tapered skull (a squashed, elongated sphere, smooth shading,
//      ~1.3 m tall = 1/6 of HEIGHT) with two deep sockets holding ember eye sprites, drooping
//      forward at ~6.8 m looking down at the cart, and the 7-candle crown sitting on top of it.
//      No box, crate, slab or flat-topped part anywhere on the head.
// Two LONG arms (upper 2.2 m, forearm 2.4 m, radius 0.40 at the shoulder = a quarter of the 3.0 m
// chest width, tapering to 0.18 at the wrist) hang forward and down with a clear ~40 deg elbow
// bend at rest, wax drips hanging off the forearms, and 5 long fused wax fingers per hand. A
// sweep windup adds an emissive trail along the raised arm plus a PointLight at the hand — that
// light exists from the start at intensity 0 (the light count never changes at runtime).
// Hearts are glowing icosahedrons sunk ~60 % into crusted cavities on the chest. No flat discs,
// no stick figure, no stray marker meshes anywhere in this file.
import { bossLook } from '../core/bosslook.js';
import * as THREE from 'three';
import { heartWorldPos } from '../core/boss.js';
import { attachBossMesh, bossMeshReady } from './bossmesh.js';
import { playerPos } from '../core/game.js';

// --- palette (STYLE.md): dirty poured wax, not bright ivory ----------------------
const WAX = 0xb8a47e;          // base dirty wax
const WAX_LOW = 0x4a4032;      // dark wax at the bottom and in drip bands
const WAX_EMISSIVE = 0x2a1404; // faint warm glow on all wax
const SKIRT_HEM = 0x3b2a1e;    // round 6: hem colour (darkest wax)
const SKIRT_TOP_COL = 0x6a5a44; // round 6: colour where the skirt meets the torso
const EMBER = 0xff2a1a;
const HEART = 0xff8a2a;
const HEART_DEAD = 0x2a0806;
const CRUST = 0x2a1a0e;        // crusted cavity rims
const LAMP = 0xffb347;
const RIM = 0x9fb4d8;          // cold rim light
const VOID = 0x05060a;

// --- silhouette metrics (metres) ------------------------------------------------
const HEIGHT = 8.0;      // nominal figure height; the hood tip actually reaches ~7.5
const SKIRT_TOP = 1.6;   // the draped skirt is at most this tall (< 40 % of HEIGHT)
const SKIRT_R_TOP = 1.0; // flares from here ...
const SKIRT_R_BASE = 2.4; // ... down to this at the ground
const SKIRT_DRIPS = 20;  // round 6: sharp narrow wax drips along the hem
const TORSO_TOP = 6.0;   // torso mass ends here (shoulder yoke)
const SHOULDER_LEAN = 1.8; // shoulders are this far toward the player
const BEND_START = 4.4;  // forward bend begins here, so the chest stays put for the hearts
// round 6: the chest bulge spans y 3.0-4.5 and is exactly 1.5x the skirt top radius, so the
// torso reads as one broad hunched mass instead of a tower stacked on the skirt.
const TORSO_R_CHEST = 1.5 * SKIRT_R_TOP; // 1.50 m radius = 3.0 m across at the chest
const HEAD_Y = 6.8;      // hooded head, drooping forward and down over the cart
const HEAD_Z = 2.15;
const SKULL_H = HEIGHT / 6; // round 6: ~1.33 m tall skull = 1/6 of the figure
const SKULL_R = 0.42;    // widest radius of the skull (x), so it is 0.84 m across
const ARM_UPPER = 2.2;   // long arms: these are what the sweep swings
const ARM_FORE = 2.4;
const ARM_R0 = 0.40;     // round 6: shoulder radius = 1/4 of the 3.0 m chest width
const ARM_R1 = 0.18;     // round 6: wrist radius
const ARM_ELBOW_REST = 0.70; // round 6: ~40 deg elbow bend at rest (radians)
const FINGER_LEN = 1.47; // 5 fused fingers per hand; 1.4x longer than the round-4 1.05
const FINGER_RAD = 0.15; // 2x thicker than the round-4 0.075 so the telegraph reads
const FINGER_COUNT = 5;
const CANDLE_COUNT = 7;
const CANDLE_HP0 = 6;    // candles start lighting once a heart has been broken (phase 2)
const RISE_TIME = 3.0;   // mirrors BOSS.riseTime in core (kept local: only heartWorldPos is imported)
const DYING_TIME = 4.0;  // mirrors BOSS.dyingTime
const SWEEP_TIME = 0.25;
const STAGGER_TIME = 0.3;
const MIST_RADIUS = 25;
const HEAD_BASE_RX = 0.85; // drooping head rest pose (looking down at the cart)
const EYE_SCALE = 0.25;    // ember eyes in the deep sockets, bright
const HAND_LIGHT_RANGE = 6; // sweep telegraph light distance
const HEART_SCALE = 0.55;
const HEART_SINK = 0.35;   // round 6: how far along the facing direction a heart is sunk

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ease = (t) => t * t * (3 - 2 * t);
/** Deterministic per-index noise (no Math.random, so replays look identical). */
const hash = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Deterministic hash of a world position (for per-vertex displacement). */
const hash3 = (x, y, z) => hash(x * 12.9898 + y * 78.233 + z * 37.719);

let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/**
 * Forward bend of the torso: nothing below BEND_START (so the chest hearts stay where core puts
 * them), then a smooth lean that reaches SHOULDER_LEAN at TORSO_TOP. Returns [x, z] offsets.
 */
function torsoBend(y) {
  const t = clamp01((y - BEND_START) / (TORSO_TOP - BEND_START));
  return [0.06 * Math.sin(t * Math.PI), SHOULDER_LEAN * ease(t)];
}

/**
 * The SKIRT profile: draped cloth-like wax, NOT a bonfire of wedges. A smooth flare from
 * SKIRT_R_TOP at SKIRT_TOP down to SKIRT_R_BASE at the ground (at most 1.6 m tall, under 40 % of
 * the 8 m figure). 14 points, bottom to top. The wavy hem, the soft vertical folds and the sharp
 * hem drips are applied per vertex in shapeSkirt so the hem can vary with the angle.
 */
function makeSkirtProfile() {
  const base = [
    [SKIRT_R_BASE, 0.00], [2.33, 0.16], [2.24, 0.32], [2.13, 0.48], [2.01, 0.64],
    [1.88, 0.80], [1.75, 0.96], [1.62, 1.10], [1.50, 1.22], [1.39, 1.32],
    [1.29, 1.40], [1.19, 1.47], [1.10, 1.53], [SKIRT_R_TOP, SKIRT_TOP],
  ];
  return base.map(([r, y]) => new THREE.Vector2(r, y));
}

/**
 * The TORSO profile (round 6): one smooth hunched mass, 32 radial segments, smooth shading.
 *  - hips r 1.02 at y 1.50 so the shortened skirt (top r 1.0) never leaves a step;
 *  - the chest bulge spans y 3.0-4.5 and peaks at TORSO_R_CHEST (1.50 m = 1.5x the skirt top),
 *    which is the widest point of the whole figure;
 *  - it tapers to a 1.4 m wide shoulder yoke at 6.0 m.
 * 22 points, bottom to top. Radii are NOT jittered here: the poured-wax noise is applied per
 * vertex in shapeWax so the silhouette stays smooth.
 */
function makeTorsoProfile() {
  const base = [
    [1.02, 1.50], [1.06, 1.75], [1.12, 1.95], [1.20, 2.15], [1.28, 2.35],
    [1.34, 2.55], [1.40, 2.75], [1.45, 2.95], [1.48, 3.15], [TORSO_R_CHEST, 3.35],
    [TORSO_R_CHEST, 3.55], [TORSO_R_CHEST, 3.75], [1.49, 3.95], [1.47, 4.15],
    [1.44, 4.35], [1.39, 4.55], [1.30, 4.80], [1.18, 5.05], [1.05, 5.30],
    [0.92, 5.55], [0.80, 5.80], [0.70, TORSO_TOP],
  ];
  return base.map(([r, y]) => new THREE.Vector2(r, y));
}

/**
 * Round-6 skirt shaping: draped cloth-like wax, smooth (no facets).
 *  - soft vertical folds: radius modulated +-6 % with sin(angle x 11);
 *  - wavy hem: the bottom ring's height varies with sin(angle x 7) plus noise;
 *  - 20 sharp narrow drips hanging off the hem (down to ~0.55 m below the hem line);
 *  - a vertical wax gradient into a colour attribute: #3b2a1e at the hem -> #6a5a44 at the top.
 * No radial chunk noise and no drip bands on the body: those read as a crystal bonfire of wedges.
 */
function shapeSkirt(geo) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const hi = new THREE.Color(SKIRT_TOP_COL);
  const lo = new THREE.Color(SKIRT_HEM);
  const c = new THREE.Color();

  // 20 narrow hem drips: centre angle, half-width, length. Sharp falloff so they read as spikes.
  const bandA = new Float32Array(SKIRT_DRIPS);
  const bandW = new Float32Array(SKIRT_DRIPS);
  const bandL = new Float32Array(SKIRT_DRIPS);
  for (let b = 0; b < SKIRT_DRIPS; b++) {
    bandA[b] = (b / SKIRT_DRIPS) * Math.PI * 2 + hash(b + 901) * 0.12;
    bandW[b] = 0.035 + hash(b + 911) * 0.035;         // narrow
    bandL[b] = 0.25 + hash(b + 921) * 0.30;          // 0.25-0.55 m of hang
  }

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const rl = Math.hypot(x, z);
    if (rl > 1e-5) {
      const ang = Math.atan2(z, x);
      // soft vertical folds, +-6 %
      const fold = 1 + 0.06 * Math.sin(ang * 11);
      x *= fold;
      z *= fold;
      // wavy hem line, +-0.20 m
      let hem = 0.13 + 0.12 * Math.sin(ang * 7) + (hash3(x, 0.5, z) - 0.5) * 0.20;
      if (hem < 0.02) hem = 0.02;
      // sharp narrow drips: only the ground ring hangs, and only inside a drip band
      if (y < 1e-4) {
        let d = 0;
        for (let b = 0; b < SKIRT_DRIPS; b++) {
          let da = Math.abs(ang - bandA[b]);
          if (da > Math.PI) da = Math.PI * 2 - da;
          if (da < bandW[b]) {
            const f = 1 - da / bandW[b];
            d = Math.max(d, bandL[b] * f * f); // squared falloff = sharp spike
          }
        }
        y = hem - d;
        if (y < -0.55) y = -0.55;
      }
    }
    pos.setXYZ(i, x, y, z);
    // hem #3b2a1e -> top #6a5a44, measured over the drip range so the spikes stay dark
    c.copy(lo).lerp(hi, clamp01((y + 0.55) / (SKIRT_TOP + 0.55)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  pos.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals(); // smooth: the skirt material is not flat shaded
  return geo;
}

/**
 * Shared poured-wax deformation for the torso lathe: radial noise (+-0.12 m, hash of position),
 * vertical drip bands (30 angular bands, surface pulled down up to 0.4 m with a sharp falloff),
 * a vertical wax gradient into a colour attribute (dark at the bottom, darker in the drip bands),
 * and the given bend offset. computeVertexNormals is called at the end.
 */
function shapeWax(geo, bendFn, dripFrom) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const hi = new THREE.Color(WAX);
  const lo = new THREE.Color(WAX_LOW);
  const c = new THREE.Color();

  // 30 drip bands: each has a centre angle, a half-width and a strength.
  const BANDS = 30;
  const bandA = new Float32Array(BANDS);
  const bandW = new Float32Array(BANDS);
  const bandS = new Float32Array(BANDS);
  for (let b = 0; b < BANDS; b++) {
    bandA[b] = (b / BANDS) * Math.PI * 2 + hash(b + 3) * 0.15;
    bandW[b] = 0.05 + hash(b + 7) * 0.06;          // narrow
    bandS[b] = 0.4 + hash(b + 11) * 0.6;          // up to 0.4 m of pull
  }

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);

    // radial noise, deterministic per position
    const rl = Math.hypot(x, z);
    if (rl > 1e-5) {
      const n = (hash3(x, y, z) - 0.5) * 0.24;
      x += (x / rl) * n;
      z += (z / rl) * n;
    }

    // drip bands: pull the surface down in narrow vertical bands, sharp falloff
    const ang = Math.atan2(z, x);
    let drip = 0;
    for (let b = 0; b < BANDS; b++) {
      let d = Math.abs(ang - bandA[b]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      if (d < bandW[b]) {
        const f = 1 - d / bandW[b];
        drip = Math.max(drip, bandS[b] * f * f);
      }
    }
    y -= drip * clamp01((y - dripFrom) / 0.6);   // only below the band start, base stays planted
    if (y < 0.01) y = 0.01;

    // bend (torso: leans forward above BEND_START)
    const [bx, bz] = bendFn(y);
    pos.setXYZ(i, x + bx, y, z + bz);

    // colour: dark at the bottom, base wax up top, darker again inside drip bands
    c.copy(lo).lerp(hi, clamp01(y / 6));
    const dark = 1 - 0.45 * clamp01(drip / 0.4);
    col[i * 3] = c.r * dark;
    col[i * 3 + 1] = c.g * dark;
    col[i * 3 + 2] = c.b * dark;
  }
  pos.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Uniform darker wax for the limbs (cheaper than per-vertex colour there). */
function tintFlat(geo, hex) {
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function createBossView(scene) {
  let v = null; // the live view, or null

  function build() {
    const disposables = [];
    const track = (o) => { disposables.push(o); return o; };

    // --- materials -------------------------------------------------------------
    const wax = track(new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.2, flatShading: true,
    }));
    // round 5: the draped skirt is smooth shaded (cloth-like wax, never faceted wedges)
    const drape = track(new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.2, flatShading: false,
    }));
    // round 6: the torso is one smooth 32-segment lathe, so it is smooth shaded too
    const torsoMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.2, flatShading: false,
    }));
    // round 6: the skull is ONE smooth tapered sphere, smooth shaded, no facets
    const skullMat = track(new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.2, flatShading: false,
    }));
    const limb = track(new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0, flatShading: true,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.2,
    }));
    const wickMat = track(new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 1, metalness: 0 }));
    const candleMat = track(new THREE.MeshStandardMaterial({
      color: 0x9a8a68, roughness: 0.6, metalness: 0, flatShading: true,
      emissive: new THREE.Color(WAX_EMISSIVE), emissiveIntensity: 0.15,
    }));
    const flameMat = track(new THREE.MeshBasicMaterial({
      color: LAMP, toneMapped: false, transparent: true, opacity: 0.95,
    }));
    const voidMat = track(new THREE.MeshBasicMaterial({ color: VOID }));
    const crustMat = track(new THREE.MeshStandardMaterial({
      color: CRUST, roughness: 0.95, metalness: 0, flatShading: true,
    }));
    const hitMat = track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    const eyeMat = track(new THREE.SpriteMaterial({
      map: glowTexture(), color: EMBER, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, toneMapped: false,
    }));
    const emberTipMat = track(new THREE.SpriteMaterial({
      map: glowTexture(), color: EMBER, blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false,
    }));
    const flameSpriteMat = track(new THREE.SpriteMaterial({
      map: glowTexture(), color: LAMP, blending: THREE.AdditiveBlending,
      transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false,
    }));
    const mistMat = track(new THREE.MeshBasicMaterial({
      color: 0x05060a, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false,
    }));

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    scene.add(root);

    // cold rim light: behind her (local -z is away from the player once she is yawed),
    // aimed at her so the outline reads against the dark.
    const rim = new THREE.DirectionalLight(RIM, 0.8);
    rim.position.set(0, 7, -9);
    const rimTarget = new THREE.Object3D();
    rimTarget.position.set(0, 4, 0);
    // outside root, which is hidden until she rises: a light appearing recompiles every material
    const rimRoot = new THREE.Group();
    rimRoot.add(rimTarget, rim);
    rim.target = rimTarget;
    scene.add(rimRoot);

    // --- 1. skirt: draped wax, at most 1.6 m, 32 segments, smooth --------------
    const skirtGeo = track(shapeSkirt(new THREE.LatheGeometry(makeSkirtProfile(), 32)));
    body.add(new THREE.Mesh(skirtGeo, drape));

    // --- 2. torso: broad hunched wax ribcage, bending forward above 4.4 m ------
    // round 6: ONE smooth lathe, 32 segments, widest at the chest (y 3.0-4.5, r 1.50 = 1.5x the
    // skirt top) so skirt -> hips -> chest -> shoulders reads as a single creature.
    const torsoGeo = track(shapeWax(new THREE.LatheGeometry(makeTorsoProfile(), 32), torsoBend, 2.6));
    {
      // squash front-to-back (shallow ribcage) and pull the chest forward so the three
      // heartWorldPos points land on or just inside its front surface.
      const p = torsoGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const front = clamp01((z + 0.05) / 0.55);          // 0 at the back, 1 at the chest
        const chest = Math.exp(-Math.pow((y - 3.75) / 1.15, 2)); // bulge centred on the hearts
        const zz = z * (0.42 + 0.16 * chest) + 0.30 * chest * front;
        // shallow horizontal rib grooves across the chest
        const rib = 1 - 0.06 * Math.pow(Math.abs(Math.sin(y * 3.4)), 4);
        p.setXYZ(i, x * rib, y, zz);
      }
      p.needsUpdate = true;
      torsoGeo.computeVertexNormals();
    }
    body.add(new THREE.Mesh(torsoGeo, torsoMat));

    // --- 2b. ribcage arms: wax ribs reaching out to cradle the side hearts -----
    // The side hearts sit at heartWorldPos-consistent local offsets [-1.6, 3.0, 0.5] and
    // [1.6, 3.0, 0.5]. The chest is r 1.50 there, so these ribs bridge the last 0.10 m and make
    // the side hearts visibly part of her body instead of loose lights at the skirt sides.
    {
      const ribGeo = track(new THREE.TorusGeometry(1.05, 0.13, 6, 14, Math.PI * 0.85));
      for (const sx of [-1, 1]) {
        const rib = new THREE.Mesh(ribGeo, torsoMat);
        rib.position.set(sx * 0.62, 3.0, 0.12);
        rib.scale.set(1.0, 0.85, 0.7);
        rib.rotation.z = sx > 0 ? -Math.PI * 0.42 : Math.PI * 0.42 + Math.PI * 0.85;
        rib.rotation.y = sx * 0.25;
        body.add(rib);
      }
    }

    // --- 3. neck + ONE smooth tapered skull + candle crown on top --------------
    const neckGeo = track(tintFlat(new THREE.CylinderGeometry(0.15, 0.26, 0.85, 8), 0x8a7a5c));
    const neck = new THREE.Mesh(neckGeo, limb);
    neck.position.set(0, 6.25, 1.95);
    neck.rotation.x = 0.5;                                 // leans forward toward the player
    body.add(neck);

    const head = new THREE.Group();
    head.position.set(0, HEAD_Y, HEAD_Z);
    head.rotation.x = HEAD_BASE_RX;                       // drooping: looks down at the cart
    body.add(head);

    // round 6: the whole head is ONE smooth tapered skull — a squashed, elongated sphere, smooth
    // shaded, ~1.3 m tall (1/6 of HEIGHT). No boxes, crates, slabs or flat-topped stumps.
    const skullGeo = track(new THREE.SphereGeometry(SKULL_R, 24, 18));
    {
      // taper the crown inward and the jaw forward/down so it reads as a wax-covered skull
      const p = skullGeo.attributes.position;
      const col = new Float32Array(p.count * 3);
      const hi = new THREE.Color(WAX);
      const lo = new THREE.Color(WAX_LOW);
      const c = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const t = clamp01(y / SKULL_R);                  // -1 jaw .. +1 crown
        const taper = 1 - 0.30 * clamp01(t) * clamp01(t); // narrower crown
        const jaw = 1 + 0.12 * clamp01(-t);              // slightly heavier jaw
        let nx = x * taper * jaw;
        let ny = y;
        let nz = z * taper;
        nz += 0.10 * clamp01(-t) * clamp01((z + SKULL_R) / (2 * SKULL_R)); // muzzle forward
        p.setXYZ(i, nx, ny, nz);
        c.copy(lo).lerp(hi, clamp01((t + 1) * 0.5));     // darker under the jaw
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      p.needsUpdate = true;
      skullGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      skullGeo.computeVertexNormals();                   // smooth: never faceted
    }
    const skull = new THREE.Mesh(skullGeo, skullMat);
    skull.scale.set(1.0, SKULL_H / (2 * SKULL_R), 1.0); // 0.84 m across, ~1.33 m tall
    skull.position.set(0, 0, 0);
    head.add(skull);

    // two deep sockets holding the ember eyes (spheres sunk into the front of the skull)
    const socketGeo = track(new THREE.SphereGeometry(0.11, 12, 10));
    for (const sx of [-1, 1]) {
      const socket = new THREE.Mesh(socketGeo, voidMat);
      socket.position.set(sx * 0.16, 0.06, 0.30);
      socket.scale.set(1.0, 1.25, 0.55);
      head.add(socket);
    }

    // hollow face: a narrow dark slot recessed under the brow
    const face = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 12, 10)), voidMat);
    face.position.set(0, -0.16, 0.30);
    face.scale.set(0.75, 2.1, 0.5);
    head.add(face);
    // C4b: the calm face under the wax, shown from two broken hearts (the dark slot hides)
    const calmFace = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 14, 10)), track(new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.8, emissive: 0x3a2c1a })));
    calmFace.position.set(0, -0.12, 0.27); calmFace.scale.set(0.8, 1.25, 0.45); calmFace.visible = false;
    head.add(calmFace);
    // slack, too-long open mouth (pivots at the top so it drops open)
    const mouthPivot = new THREE.Group();
    mouthPivot.position.set(0, -0.38, 0.30);
    head.add(mouthPivot);
    const mouth = new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 10, 8)), voidMat);
    mouth.scale.set(0.7, 2.6, 0.5);
    mouth.position.y = -0.34;
    mouthPivot.add(mouth);

    // ember eyes: sprites, colour #ff2a1a, scale 0.25 each, deep inside the sockets
    const eyes = [];
    for (const sx of [-1, 1]) {
      const e = new THREE.Sprite(eyeMat);
      e.position.set(sx * 0.16, 0.06, 0.34);
      e.scale.setScalar(EYE_SCALE);
      head.add(e);
      eyes.push(e);
    }

    // --- wick crown: 7 fat CYLINDERS of varied height fused onto the top of the skull ---
    // Dark/unlit until phase 2, then lit one by one as she takes damage.
    const candles = [];
    const candleGeo = track(new THREE.CylinderGeometry(0.13, 0.16, 1, 10)); // unit height, scaled
    const flameGeo = track(new THREE.ConeGeometry(0.05, 0.16, 8));
    // the crown sits on the crown of the skull (local y = SKULL_H / 2), tilted with the droop
    const CROWN_Y = SKULL_H * 0.5 - 0.10;
    for (let i = 0; i < CANDLE_COUNT; i++) {
      const a = (i / CANDLE_COUNT) * Math.PI * 2;
      const h = 0.5 + hash(i + 601) * 0.4;               // 0.5-0.9 m, varied
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * 0.22, CROWN_Y, Math.sin(a) * 0.22);
      pivot.rotation.z = (hash(i + 611) - 0.5) * 0.35;   // fused in at odd angles
      pivot.rotation.x = (hash(i + 621) - 0.5) * 0.25;
      const cm = new THREE.Mesh(candleGeo, candleMat);
      cm.scale.y = h;
      cm.position.y = h * 0.5 - 0.1;                     // base sunk into the skull
      pivot.add(cm);
      const flame = new THREE.Group();
      flame.position.y = h - 0.05;
      const fm = new THREE.Mesh(flameGeo, flameMat);
      flame.add(fm);
      const fs = new THREE.Sprite(flameSpriteMat);
      fs.scale.setScalar(0.35);
      flame.add(fs);
      flame.visible = false;
      pivot.add(flame);
      head.add(pivot);
      candles.push({ flame, phase: hash(i + 631) * 6.28, lit: false });
    }

    // --- burnt wicks: scalp, shoulder yoke, chest and skirt --------------------
    const stubGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.22, 4));
    const embers = [];
    function addWicks(parent, count, spread, yBase, yJit, seed) {
      for (let i = 0; i < count; i++) {
        const a = hash(i + seed) * Math.PI * 2;
        const r = hash(i + seed + 21) * spread;
        const s = new THREE.Mesh(stubGeo, wickMat);
        s.position.set(Math.cos(a) * r, yBase + hash(i + seed + 31) * yJit, Math.sin(a) * r);
        s.rotation.set((hash(i + seed + 41) - 0.5) * 0.7, 0, (hash(i + seed + 51) - 0.5) * 0.7);
        parent.add(s);
        if (hash(i + seed + 61) < 0.12) { // tiny chance of a faint ember at the tip
          // claude: a Mesh with a SpriteMaterial crashed the renderer (no sprite 'center'); sprite only
          const sp = new THREE.Sprite(emberTipMat);
          sp.position.copy(s.position);
          sp.position.y += 0.12;
          sp.scale.setScalar(0.10 + hash(i + seed + 71) * 0.06);
          parent.add(sp);
          embers.push({ sprite: sp, phase: hash(i + seed + 81) * 6.28 });
        }
      }
    }
    addWicks(head, 60, 0.34, CROWN_Y - 0.20, 0.30, 0);    // scalp / top of the skull
    addWicks(body, 24, 0.45, 5.85, 0.30, 500);           // shoulder yoke (torso top)
    addWicks(body, 16, 0.55, 3.20, 1.20, 700);           // down the chest
    addWicks(body, 18, 1.20, 0.90, 0.60, 900);           // a few on the skirt

    // --- arms: long tapered wax limbs, 5 fused fingers per hand ---------------
    // Idle hangs them forward and down with a ~40 deg elbow bend so the fingertips reach the
    // floor in front of her. Shoulder radius 0.40 = a quarter of the 3.0 m chest width.
    function makeArm(side) {
      const upperGeo = track(tintFlat(
        new THREE.CylinderGeometry(ARM_R0, 0.28, ARM_UPPER, 10), WAX));
      const foreGeo = track(tintFlat(
        new THREE.CylinderGeometry(0.28, ARM_R1, ARM_FORE, 10), 0x8a7a5c));
      // one long fused finger: tapered, grooved where the five separate.
      // FINGER_LEN is 1.4x longer and FINGER_RAD 2x thicker than round 4 so the telegraph reads.
      const fingerGeo = track(new THREE.ConeGeometry(FINGER_RAD, FINGER_LEN, 5, 3));
      {
        const p = fingerGeo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const ang = Math.atan2(z, x);
          const groove = Math.abs(Math.sin(ang * 2.5));   // shallow separations down the finger
          const f = 1 - 0.30 * Math.pow(groove, 6);
          p.setXYZ(i, x * f, y, z * f);
        }
        p.needsUpdate = true;
        fingerGeo.computeVertexNormals();
      }
      track(fingerGeo);
      // per-arm finger material so only the telegraphing hand ramps to ember
      const fingerMat = track(new THREE.MeshStandardMaterial({
        color: 0x6a5c44, roughness: 0.45, metalness: 0, flatShading: true,
        emissive: new THREE.Color(EMBER), emissiveIntensity: 0,
      }));
      // dedicated forearm + hand materials so the sweep windup can ramp a glowing
      // trail along the raised arm (emissive to #ff2a1a x windup x 2.5).
      const foreMat = track(new THREE.MeshStandardMaterial({
        color: 0x8a7a5c, roughness: 0.45, metalness: 0, flatShading: true,
        emissive: new THREE.Color(EMBER), emissiveIntensity: 0,
      }));
      const handMat = track(new THREE.MeshStandardMaterial({
        color: 0x6a5c44, roughness: 0.45, metalness: 0, flatShading: true,
        emissive: new THREE.Color(EMBER), emissiveIntensity: 0,
      }));

      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.58, 5.85, torsoBend(5.85)[1] + 0.05); // 1.4 m wide yoke
      body.add(shoulder);

      const up = new THREE.Mesh(upperGeo, limb);
      up.position.y = -ARM_UPPER * 0.5;
      shoulder.add(up);
      const elbow = new THREE.Group();
      elbow.position.y = -ARM_UPPER;
      shoulder.add(elbow);
      const fore = new THREE.Mesh(foreGeo, foreMat);
      fore.position.y = -ARM_FORE * 0.5;
      elbow.add(fore);

      // round 6: wax drips hanging off the forearm — thin cones, apex down, on the outer face
      const armDripGeo = track(new THREE.ConeGeometry(1, 1, 6));
      for (let d = 0; d < 5; d++) {
        const t = 0.25 + hash(d + (side > 0 ? 800 : 840)) * 0.65; // along the forearm
        const a = (hash(d + (side > 0 ? 810 : 850)) - 0.5) * 2.2;  // around the forearm
        const rAt = 0.28 + (ARM_R1 - 0.28) * t;
        const len = 0.25 + hash(d + (side > 0 ? 820 : 860)) * 0.55;
        const rad = 0.035 + hash(d + (side > 0 ? 830 : 870)) * 0.045;
        const dm = new THREE.Mesh(armDripGeo, foreMat);
        dm.scale.set(rad, len, rad);
        dm.rotation.x = Math.PI;                         // apex down
        dm.position.set(Math.cos(a) * rAt * 0.9, -ARM_FORE * t, Math.sin(a) * rAt * 0.9);
        elbow.add(dm);
      }

      const wrist = new THREE.Group();
      wrist.position.y = -ARM_FORE;
      elbow.add(wrist);

      // the sweep telegraph light. Created here at intensity 0 and never added or
      // removed at runtime — the game keeps the light count constant.
      const handLight = new THREE.PointLight(EMBER, 0, HAND_LIGHT_RANGE, 1);
      handLight.position.set(0, -0.15, 0);
      wrist.add(handLight);

      // hand: 5 long fused fingers fanned out of the wrist, tips pointing down
      const fingers = [];
      for (let f = 0; f < FINGER_COUNT; f++) {
        const fan = (f / (FINGER_COUNT - 1)) - 0.5;       // -0.5 .. +0.5
        const len = (0.6 + hash(f * 13 + (side > 0 ? 0 : 40)) * 0.3) * 1.4; // 1.4x round 4
        const pivot = new THREE.Group();
        pivot.position.set(fan * 0.26, -0.06, 0.03 + Math.abs(fan) * 0.05);
        pivot.rotation.z = fan * 0.55;                    // fan across the hand
        pivot.rotation.x = -0.15 + hash(f * 7 + side) * 0.1;
        const m = new THREE.Mesh(fingerGeo, handMat);
        m.scale.y = len / FINGER_LEN;
        m.rotation.x = Math.PI;                           // tip down
        m.position.y = -len * 0.5;
        pivot.add(m);
        wrist.add(pivot);
        fingers.push(m);
      }
      return { shoulder, elbow, wrist, fingers, fingerMat, foreMat, handMat, handLight, side };
    }
    const armR = makeArm(1);
    const armL = makeArm(-1);
    const arms = [armR, armL];

    // --- hanging drips: thin cones pointing down from ledges -------------------
    const dripGeo = track(new THREE.ConeGeometry(1, 1, 5)); // unit cone, scaled per drip
    const DRIPS = 52;
    for (let i = 0; i < DRIPS; i++) {
      const y = 1.6 + hash(i + 101) * 4.2;                 // ledges down the skirt and torso
      const r = y < SKIRT_TOP
        ? Math.max(0.6, SKIRT_R_BASE - 0.55 * y)
        : Math.max(0.5, TORSO_R_CHEST - 0.35 * (y - 2.2));
      const a = hash(i + 303) * Math.PI * 2;
      const len = 0.3 + hash(i + 404) * 0.9;               // 0.3-1.2 m
      const rad = 0.03 + hash(i + 505) * 0.05;             // 0.03-0.08 m
      const m = new THREE.Mesh(dripGeo, limb);
      m.scale.set(rad, len, rad);
      m.rotation.x = Math.PI;                              // apex down
      const bend = y < SKIRT_TOP ? [0, 0] : torsoBend(y);
      m.position.set(
        Math.cos(a) * r * 0.92 + bend[0],
        y - len * 0.4,
        Math.sin(a) * r * 0.92 + bend[1]
      );
      body.add(m);
    }

    // --- hearts: glowing icosahedrons sunk into crusted cavities on the chest --
    const heartGroup = new THREE.Group();
    scene.add(heartGroup);
    const coreGeo = track(new THREE.IcosahedronGeometry(0.38, 1));
    const ringGeo = track(new THREE.TorusGeometry(0.46, 0.08, 6, 12));
    const hitGeo = track(new THREE.SphereGeometry(0.7, 8, 6));
    const hearts = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const mat = track(new THREE.MeshStandardMaterial({
        color: 0x3a1a06, roughness: 0.4, metalness: 0, flatShading: true,
        emissive: new THREE.Color(HEART), emissiveIntensity: 3,
      }));
      const core = new THREE.Mesh(coreGeo, mat);
      const ring = new THREE.Mesh(ringGeo, crustMat);
      const light = new THREE.PointLight(HEART, 4, 5, 1);
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.userData.hit = { kind: 'heart', id: 'h' + i };
      g.add(core, ring, light, hit);
      heartGroup.add(g);
      hearts.push({ id: 'h' + i, group: g, core, mat, ring, light, hit, flash: 0, pulse: 0 });
    }

    // --- C4b: two wax plates over the three hearts; they slide apart while her chest is open ---
    const plateMat = track(new THREE.MeshStandardMaterial({ color: 0x9a8a6a, roughness: 0.95, emissive: 0x1a0e04 }));
    const plateGeo = track(new THREE.SphereGeometry(0.5, 14, 10)); plateGeo.scale(0.95, 1.5, 0.28); // a soft poured shield, not a box
    const plates = [-1, 1].map((sx) => { const m = new THREE.Mesh(plateGeo, plateMat); m.position.set(sx * 0.46, 5.0, 0.9); body.add(m); return m; });
    // wax running off the shoulders: pale drips that appear with the first and second broken heart
    const runGeo = track(new THREE.ConeGeometry(0.16, 1.7, 6));
    const runs = [-1, 1].map((sx) => { const m = new THREE.Mesh(runGeo, plateMat); m.rotation.x = Math.PI; m.position.set(sx * 1.35, 5.0, 0.55); m.visible = false; body.add(m); return m; });

    // --- phase-3 hunger mist --------------------------------------------------
    const mist = new THREE.Mesh(track(new THREE.SphereGeometry(MIST_RADIUS, 20, 14)), mistMat);
    mist.visible = false;
    scene.add(mist);

    // --- the relit Great Lamp -------------------------------------------------
    const lamp = new THREE.PointLight(LAMP, 0, 60, 1);
    lamp.visible = false;
    scene.add(lamp);

    return {
      plates, runs, calmFace, chest: 0,
      root, rim, rimRoot, body, head, eyes, mouthPivot, arms, armR, armL, candles, embers,
      hearts, heartGroup, mist, mistMat, lamp,
      disposables,
      // view-local animation state
      t: 0, sweepT: 0, staggerT: 0, dyingT: 0, mistOn: 0, done: false, mouthOpen: 0,
      lastHp: [6, 6, 6],
    };
  }

  function teardown() {
    if (!v) return;
    scene.remove(v.root, v.rimRoot, v.heartGroup, v.mist, v.lamp);
    for (const d of v.disposables) d.dispose();
    v = null;
  }

  function hide() {
    if (!v) return;
    v.root.visible = false;
    v.rim.intensity = 0;
    v.mist.visible = false;
    v.lamp.visible = false;
    for (const h of v.hearts) h.group.visible = false;
  }

  function show() {
    if (!v) return;
    v.root.visible = true;
    v.rim.intensity = 0.8;
    for (const h of v.hearts) h.group.visible = true;
  }

  /**
   * Rest pose for a long arm: hanging forward and down from the shoulder with a clear ~40 deg
   * elbow bend so the fingertips reach the floor in front of her (shoulder y 5.85, upper 2.2 +
   * forearm 2.4 + fingers ~1.05). Named hooks kept from round 3: `raise` lifts the arm back over
   * the shoulder (telegraph), `sweep` whips it forward and across (the attack), `spread` opens
   * both arms wide (summon).
   */
  function resetArm(a) {
    a.shoulder.rotation.set(0.45, 0, a.side * 0.10);
    a.elbow.rotation.set(ARM_ELBOW_REST, 0, 0);          // ~40 deg bend at rest
    a.wrist.rotation.set(0.20, 0, 0);
    a.fingerMat.emissiveIntensity = 0;
    a.foreMat.emissiveIntensity = 0;
    a.handMat.emissiveIntensity = 0;
    a.handLight.intensity = 0;
  }

  function onEvent(ev, game) {
    if (!v || !ev) return;
    switch (ev.type) {
      case 'bossTelegraph':
        v.lastAttack = ev.attack;
        if (ev.attack === 'summon') {
          // spread: both long arms swing out and up
          v.armR.shoulder.rotation.set(-0.40, 0, 0.10 + 1.30);
          v.armL.shoulder.rotation.set(-0.40, 0, -0.10 - 1.30);
        }
        break;
      case 'bossSweep':
        v.sweepT = SWEEP_TIME;
        break;
      case 'bossStagger':
        v.staggerT = STAGGER_TIME;
        break;
      case 'heartShielded': {
        const h = v.hearts.find((x) => x.id === ev.id);
        if (h) h.pulse = 0.25;
        break;
      }
      case 'heartHurt': {
        const h = v.hearts.find((x) => x.id === ev.id);
        if (h) h.flash = ev.open === false ? 0.07 : 0.18; // closed wax: a dull blink
        break;
      }
      case 'bossSnuff':
        v.mistOn = 1;
        v.mist.visible = true;
        break;
      case 'bossDying':
        v.dyingT = 0;
        break;
      default:
        break;
    }
    void game;
  }

  function sync(game, dt) {
    const b = game.boss;
    if (!b) { if (v?.seen) teardown(); return; } // a warmed view waits for her
    if (!v) { v = build(); for (const a of v.arms) resetArm(a); if (bossMeshReady()) { v.mesh = attachBossMesh(v.root); for (const m of [...v.plates, ...v.runs]) v.root.add(m); v.calmFace.position.set(0, 7.0, 0.4); v.calmFace.scale.setScalar(1.25); v.root.add(v.calmFace); } } // the model hides what was built: the wax goes on top
    if (v.done) return;

    const pp = playerPos(game);
    const phase = b.phase || 1;
    v.t += dt;

    // facing: normalised horizontal toward the player (same convention as core heartWorldPos)
    let fwd = [pp[0] - b.pos[0], 0, pp[2] - b.pos[2]];
    const fl = Math.hypot(fwd[0], fwd[2]);
    if (fl < 1e-9) fwd = [0, 0, 1]; else { fwd[0] /= fl; fwd[2] /= fl; }

    // ---- vertical: rise out of the ground, then sink and melt when dying ----
    let yOff = 0, scaleY = 1, sink = 0;
    if (b.state === 'rising') {
      yOff = -HEIGHT * (1 - ease(clamp01(b.t / RISE_TIME)));
    }
    if (b.dying || !b.alive) {
      v.dyingT += dt;
      const p = clamp01(v.dyingT / DYING_TIME);
      scaleY = 1 - 0.9 * ease(p);
      sink = -1.2 * ease(p);
      v.mistOn = 1 - p;                       // dark mist fades away
      v.lamp.visible = true;                 // the Great Lamp relights
      v.lamp.intensity = 40 * ease(p);
      v.lamp.distance = 60;
      v.lamp.position.set(b.pos[0], b.pos[1] + 3 + 6 * ease(p), b.pos[2]);
      // tearing down here rebuilt her on the next frame (she is still in the game): just leave the lamp lit
      if (p >= 1) { v.done = true; v.root.visible = v.heartGroup.visible = v.mist.visible = false; v.rim.intensity = 0; return; }
    }

    v.seen = true;
    v.root.visible = v.heartGroup.visible = true;
    v.root.position.set(b.pos[0], b.pos[1] + yOff + sink, b.pos[2]);
    v.root.rotation.y = Math.atan2(pp[0] - b.pos[0], pp[2] - b.pos[2]);
    v.rim.intensity = 0.8;
    v.rimRoot.position.copy(v.root.position);
    v.rimRoot.rotation.y = v.root.rotation.y;
    v.body.scale.y = scaleY;
    if (v.mesh) v.mesh.update({ state: b.state, attack: b.attack, lastAttack: v.lastAttack, phase, t: b.t, windup: b.windup, sweepT: v.sweepT, staggerT: v.staggerT, dyingT: v.dyingT }, dt);
    v.body.rotation.z = Math.sin(v.t * 0.7) * 0.02;
    v.body.position.y = Math.sin(v.t * 0.9) * 0.06;

    // ---- recoil from a staggered telegraph ----------------------------------
    if (v.staggerT > 0) {
      v.staggerT = Math.max(0, v.staggerT - dt);
      const k = Math.sin((1 - v.staggerT / STAGGER_TIME) * Math.PI);
      v.body.position.z = -0.5 * k;
      v.head.rotation.x = HEAD_BASE_RX - 0.35 * k;
    } else {
      v.body.position.z = 0;
    }

    // ---- arms / head per state ----------------------------------------------
    const w = b.windup || 0;
    const attacking = b.state === 'windup';
    // ember ramp on the raised arm's fused fingers (telegraph readability)
    let fingerGlow = 0;
    if (attacking && b.attack === 'sweep') {
      // raise: the right long arm lifts back over the shoulder as the telegraph
      v.armR.shoulder.rotation.x = 0.45 + 2.05 * w;
      v.armR.shoulder.rotation.z = 0.10 + 0.50 * w;
      v.armR.elbow.rotation.x = ARM_ELBOW_REST + 0.45 * w;
      fingerGlow = w;
      if (v.sweepT > 0) {
        // sweep: whip forward and across, elbow nearly straightening
        v.sweepT = Math.max(0, v.sweepT - dt);
        const k = ease(1 - v.sweepT / SWEEP_TIME);
        v.armR.shoulder.rotation.x = 2.50 - 3.10 * k;
        v.armR.shoulder.rotation.z = 0.60 - 1.50 * k;
        v.armR.elbow.rotation.x = (ARM_ELBOW_REST + 0.45) - (ARM_ELBOW_REST + 0.45) * k;
        fingerGlow = Math.max(fingerGlow, 1 - k);    // stays lit through the swing
      }
    } else if (attacking && b.attack === 'summon') {
      // spread: both arms open wide, head tips back, mouth drops open
      const k = ease(w);
      v.armR.shoulder.rotation.set(-0.40 * k + 0.45 * (1 - k), 0, 0.10 + 1.30 * k);
      v.armL.shoulder.rotation.set(-0.40 * k + 0.45 * (1 - k), 0, -0.10 - 1.30 * k);
      v.armR.elbow.rotation.x = ARM_ELBOW_REST * (1 - 0.6 * k);
      v.armL.elbow.rotation.x = ARM_ELBOW_REST * (1 - 0.6 * k);
      v.head.rotation.x = HEAD_BASE_RX - 0.95 * k;
      v.mouthOpen = k;
    } else if (attacking && b.attack === 'spit') {
      const k = ease(w);
      v.head.rotation.x = HEAD_BASE_RX + 0.30 * k;
      v.mouthOpen = k;
    } else {
      // idle: slow sway. Both long arms hang forward and down with the ~40 deg elbow bend,
      // fingertips near the floor.
      const s = Math.sin(v.t * 0.8);
      const lerp = Math.min(1, dt * 3);
      v.armR.shoulder.rotation.x += (0.45 + s * 0.05 - v.armR.shoulder.rotation.x) * lerp;
      v.armR.shoulder.rotation.z += (0.10 - v.armR.shoulder.rotation.z) * lerp;
      v.armR.elbow.rotation.x += (ARM_ELBOW_REST - v.armR.elbow.rotation.x) * lerp;
      v.armL.shoulder.rotation.x += (0.45 - s * 0.05 - v.armL.shoulder.rotation.x) * lerp;
      v.armL.shoulder.rotation.z += (-0.10 - v.armL.shoulder.rotation.z) * lerp;
      v.armL.elbow.rotation.x += (ARM_ELBOW_REST - v.armL.elbow.rotation.x) * lerp;
      v.head.rotation.x += (HEAD_BASE_RX + Math.sin(v.t * 0.6) * 0.05 - v.head.rotation.x) * lerp;
      v.mouthOpen += (0 - v.mouthOpen) * lerp;
    }
    if (b.dying) { v.head.rotation.x = 1.15 * clamp01(v.dyingT / 1.5); }

    // finger telegraph: emissive ramp to ember on the raised arm only
    for (const a of v.arms) a.fingerMat.emissiveIntensity = 0;
    if (fingerGlow > 0) v.armR.fingerMat.emissiveIntensity = 2 * clamp01(fingerGlow);

    // glowing trail along the raised arm during a sweep windup — the forearm and
    // hand materials ramp to #ff2a1a x (windup x 2.5), and the hand PointLight (created at
    // intensity 0 in build, never added or removed at runtime) ramps 0 -> 6.
    const trail = attacking && b.attack === 'sweep' ? clamp01(w) * 2.5 : 0;
    for (const a of v.arms) {
      a.foreMat.emissiveIntensity = trail;
      a.handMat.emissiveIntensity = trail;
      a.handLight.intensity = trail === 0 ? 0 : 6 * clamp01(w);
    }

    // slack mouth opens wider on summon/spit
    v.mouthPivot.scale.y = 0.7 + 1.6 * clamp01(v.mouthOpen);
    v.mouthPivot.rotation.x = 0.25 * clamp01(v.mouthOpen);

    // ---- wick embers: faint, flickering -------------------------------------
    for (const e of v.embers) {
      e.sprite.material.opacity = 0.20 + 0.18 * (0.5 + 0.5 * Math.sin(v.t * 3.1 + e.phase));
    }

    // ---- C4b: the three looks of the wax ----------------------------------
    {
      const look = bossLook(b.hearts || [], b.state === 'recover');
      v.chest += (look.chest - v.chest) * Math.min(1, dt * 8);
      v.plates.forEach((m, i) => {
        const sx = i === 0 ? -1 : 1;
        m.position.x = sx * (0.46 + 0.5 * v.chest);
        m.scale.set(1, look.wax, 1); m.visible = look.wax > 0;
      });
      v.runs.forEach((m, i) => { m.visible = look.runs > i; });
      v.calmFace.visible = look.face === 'calm';
    }

    // ---- candle crown: unlit until phase 2, then one by one as she is hurt --
    let dmg = 0;
    for (let i = 0; i < v.hearts.length; i++) {
      const src = b.hearts && b.hearts[i];
      dmg += Math.max(0, CANDLE_HP0 - (src ? src.hp : 0));
    }
    for (let i = 0; i < v.candles.length; i++) {
      const c = v.candles[i];
      const lit = phase >= 2 && dmg >= CANDLE_HP0 + i * 2;
      c.flame.visible = lit;
      if (lit) {
        const f = 0.85 + 0.3 * Math.sin(v.t * 9 + c.phase);
        c.flame.scale.set(f, 0.9 + 0.25 * Math.sin(v.t * 11 + c.phase), f);
      }
    }

    // ---- eyes: flare on telegraph, out first when dying ---------------------
    const flare = attacking ? 0.4 + 1.1 * w : 0;
    const eyeScale = (EYE_SCALE + flare * 0.16) * (b.dying ? Math.max(0, 1 - v.dyingT / 1.0) : 1);
    for (const e of v.eyes) e.scale.setScalar(Math.max(0.001, eyeScale));
    v.eyes[0].material.opacity = 1; // shared material; opacity driven by scale only

    // ---- hearts: pulsing icosahedrons sunk into crusted cavities in the chest -
    // All three sit in the torso front at the heartWorldPos-consistent offsets
    // h1 [-1.6, 3.0, 0.5], h2 [1.6, 3.0, 0.5]. The chest is r 1.50 at y 3.0, so each heart is
    // sunk HEART_SINK along the facing direction: ~60 % of the icosahedron ends up inside the
    // cavity, and the ribcage arms cradle the side hearts so they read as part of her body.
    const pulseSpeed = 1.2 + phase * 0.6;
    for (let i = 0; i < v.hearts.length; i++) {
      const h = v.hearts[i];
      const src = b.hearts && b.hearts[i];
      const hp = src ? src.hp : 0;
      if (hp !== v.lastHp[i]) { v.lastHp[i] = hp; if (hp > 0) h.flash = 0.18; }
      const world = src ? heartWorldPos(b, src, pp) : [b.pos[0], b.pos[1] + 3, b.pos[2]];
      const wx = world[0] - fwd[0] * HEART_SINK;
      const wy = world[1] + yOff + sink;
      const wz = world[2] - fwd[2] * HEART_SINK;
      h.group.position.set(wx, wy, wz);
      h.group.scale.set(HEART_SCALE, HEART_SCALE * scaleY, HEART_SCALE); // smaller: the mesh's hearts sit 0.7 m apart

      const dead = hp <= 0;
      if (dead) {
        h.light.intensity = 0;
        h.mat.emissive.setHex(HEART_DEAD);
        h.mat.emissiveIntensity = 0;
        h.ring.scale.setScalar(1.15);
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(v.t * pulseSpeed * Math.PI * 2 + i);
        h.mat.emissiveIntensity = 1.0 + 1.2 * pulse;               // pulsing; dimmer than before so the hearts do not read as eyes
        h.core.scale.setScalar(1 + 0.10 * pulse);
        h.light.intensity = 2.2 * (1 + flare * 0.5);
        h.ring.scale.setScalar(1 + (h.pulse > 0 ? h.pulse * 1.2 : 0));
        if (game.weak?.open === src.id) { // weak point: swells and burns white-hot (core/weak.js)
          const beat = 0.5 + 0.5 * Math.sin(v.t * 22);
          h.mat.emissiveIntensity = 8 + 3 * beat;
          h.core.scale.setScalar(1.35 + 0.15 * beat);
          h.ring.scale.setScalar(1.7);
          h.light.intensity = 10;
        }
        // crusted rim ring sits at the cavity mouth, facing the player
        h.ring.position.set(fwd[0] * 0.18, 0, fwd[2] * 0.18);
        h.ring.lookAt(
          h.group.position.x + fwd[0],
          h.group.position.y,
          h.group.position.z + fwd[2]
        );
      }
      if (h.flash > 0) h.flash = Math.max(0, h.flash - dt);
      if (h.pulse > 0) h.pulse = Math.max(0, h.pulse - dt);
    }

    // ---- hunger mist ---------------------------------------------------------
    if (v.mistOn > 0 || v.mist.visible) {
      v.mist.position.set(b.pos[0], b.pos[1] + 4, b.pos[2]);
      v.mistMat.opacity = 0.55 * clamp01(v.mistOn);
      v.mist.visible = v.mistMat.opacity > 0.001;
    }
  }

  function pickables() {
    if (!v?.seen || v.done) return [];
    return v.hearts.map((h) => h.hit);
  }

  function dispose() { teardown(); }

  // loading: build her and draw her once, so her rising does not stop to compile
  function warm(draw) {
    if (!v) { v = build(); for (const a of v.arms) resetArm(a); if (bossMeshReady()) { v.mesh = attachBossMesh(v.root); for (const m of [...v.plates, ...v.runs]) v.root.add(m); v.calmFace.position.set(0, 7.0, 0.4); v.calmFace.scale.setScalar(1.25); v.root.add(v.calmFace); } } // the model hides what was built: the wax goes on top
    draw([v.root, v.heartGroup, v.mist]);
    v.root.visible = v.heartGroup.visible = v.mist.visible = false;
    v.rim.intensity = 0;
  }

  void hide; void show; // kept for parity with the view API; the host only calls sync/onEvent

  return { sync, onEvent, pickables, dispose, warm };
}
