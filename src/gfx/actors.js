// src/gfx/actors.js — enemy visuals. Reads core game state, never mutates it.
//
// Art pass 3 (review: "beige wooden mannequins: ball joints visible, too clean"):
//  * joints are bare overlapping tapered cylinders — no spheres at elbows/knees/
//    shoulders/hips; each bone overruns its pivots by OVERLAP so the seam is hidden.
//  * these were townsfolk and miners, so every hollow/wailer wears clothing remnants
//    in dark desaturated cloth (#2b2723 / #3a342c / #23272b, roughness 1): a torn
//    waistcoat with a jagged hem, ragged trouser legs, and (deterministic from the id
//    hash) ~40 % a cloth cap, ~25 % a torn coat with swinging ragged tails. Rags are
//    pickable as 'body'. Lurkers get only a few rag strips; wailers a torn choir robe.
//  * skin keeps the darker greys and gains per-vertex mottle (×0.85–1.0), roughness 1.
//  * heads ×0.85, longer necks, longer fingers; each biped stands with one shoulder
//    dropped (per-actor 5–12° roll).
//  * red exists ONLY in the eyes; body emissive solely for the 0.08 s hurt flash.
//  * every actor owns cloned materials (body, eye, mouth, cloth) so states never bleed.
import { floorAt } from '../core/layout.js';
import * as THREE from 'three';
import { applyRim } from './rim.js';
import { JOLT, HITSTOP, joltCurve } from './jolt.js';
import { applyBodyTex } from './bodytex.js';
import { playerPos } from '../core/game.js';
import { buildShade, animateShade } from './shade.js';
import { buildLurker as buildCrawler, animateLurker } from './lurker.js';
import { preloadSkinned, skinnedReady, buildSkinned, animateSkinned, lamplighterLook, hurtSkinned, joltSkinned, killSkinned, deathSkinned } from './hollow.js';
import { smoothSpeed } from './gait.js';
import { GREY_ALBEDO, FOREMAN_BLOOM } from './looks.js';

// ---- palette (assets/STYLE.md) ----
const C = {
  hollow: 0x4f5250, lurker: 0x4a4c4b, wailer: 0x55534e, // claude: cooler, darker so the warm lantern does not turn them beige
  moth: GREY_ALBEDO, ghost: 0xd8e4ff,
  unlit: 0x151517,        // cold near-black: the "unlit" skin tone (never red)
  mouth: 0x0a0a0c,        // dark slot for the open jaw (not red)
  eye: 0xff2a1a, amber: 0xffae3b, ichor: 0x0b0606,
  // clothing remnants — dark, desaturated, never warm
  clothA: 0x2b2723, clothB: 0x3a342c, clothC: 0x23272b,
};
const EYE = new THREE.Color(C.eye);   // the only red in the file

// ---- shared geometries (created once; never disposed here, they are module-level) ----
const G = {
  head:   new THREE.SphereGeometry(0.11, 10, 8).scale(0.82, 1.32, 1.05), // claude: long narrow skull, not a ball
  rib:    new THREE.SphereGeometry(0.19, 8, 6),
  belly:  new THREE.SphereGeometry(0.30, 8, 6),
  vert:   new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1, true), // scaled per segment
  neck:   new THREE.CylinderGeometry(0.026, 0.032, 1, 5, 1, true),
  jaw:    new THREE.BoxGeometry(0.045, 0.1, 0.06), // claude: tall dark slot, not a cartoon box mouth
  palm:   new THREE.CylinderGeometry(0.03, 0.022, 0.09, 5, 1),
  claw:   new THREE.ConeGeometry(0.013, 0.17, 4, 1),
  foot:   new THREE.BoxGeometry(0.09, 0.05, 0.19),
  eye:    new THREE.SphereGeometry(0.015, 6, 4),   // 3 cm diameter
  throat: new THREE.SphereGeometry(0.13, 8, 6),
  wing:   new THREE.PlaneGeometry(0.16, 0.11),
  mothB:  new THREE.CapsuleGeometry(0.02, 0.07, 3, 5),
  robe:   new THREE.ConeGeometry(0.32, 1.25, 8, 1, true),
  candle: new THREE.CylinderGeometry(0.014, 0.014, 0.13, 5),
  flame:  new THREE.SphereGeometry(0.028, 6, 4),
  // clothing remnants
  capTop: new THREE.CylinderGeometry(0.075, 0.085, 0.05, 8),
  capBrim:new THREE.CylinderGeometry(0.115, 0.115, 0.012, 8),
  rag:    new THREE.PlaneGeometry(0.05, 0.22),
  tail:   new THREE.PlaneGeometry(0.16, 0.62),
};

// limb tapers: radiusTop !== radiusBottom, arms 0.06 -> 0.03 m per the brief;
// legs use a proportionally thicker taper so the silhouette still reads at 20 m.
const TAPER = {
  upperArm: [0.060, 0.030, 0.50],
  foreArm:  [0.040, 0.026, 0.48],
  thigh:    [0.075, 0.045, 0.45],
  shin:     [0.048, 0.028, 0.42],
  crawl:    [0.050, 0.026, 0.40],
};
const limbGeo = {};
for (const k of Object.keys(TAPER)) {
  const [rt, rb, h] = TAPER[k];
  // claude: bony limbs: knobbly joints at both ends, a thin sinewy shaft, slight irregularity
  const g = new THREE.CylinderGeometry(rt, rb, h, 9, 8);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = y / h + 0.5; // 0 bottom .. 1 top
    const knob = 1 + 0.45 * Math.exp(-(((t - 1) / 0.12) ** 2)) + 0.35 * Math.exp(-((t / 0.12) ** 2));
    const shaft = 1 - 0.18 * Math.sin(Math.PI * t);
    const a = Math.atan2(z, x);
    const sinew = 1 + 0.06 * Math.sin(a * 3 + t * 5) + 0.04 * Math.sin(a * 5 - t * 7);
    const f = knob * shaft * sinew;
    pos.setXYZ(i, x * f, y, z * f);
  }
  g.computeVertexNormals();
  limbGeo[k] = mottle(g, 20 + Object.keys(limbGeo).length);
}
const UPPER_ARM = TAPER.upperArm[2], FORE_ARM = TAPER.foreArm[2];
const THIGH = TAPER.thigh[2], SHIN = TAPER.shin[2];

// no ball joints: bones overrun their pivots by this much so adjacent tapered
// cylinders interpenetrate and the flat-circle seam never reads as a joint.
const OVERLAP = 0.035;

const _v = new THREE.Vector3();      // scratch (sync is allocation-light)
const _pp = new THREE.Vector3();
const _ichor = new THREE.Color(C.ichor);

// deterministic hash + PRNG so clothing choice/rag is stable per id (no flicker on respawn)
function hashId(id) {
  const s = String(id);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// per-vertex mottle on skin: multiply each vertex colour by 0.85–1.0 (mottled, not clean)
function mottle(geo, seed) {
  const rnd = mulberry32(seed);
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = 0.85 + rnd() * 0.15; col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
// shared mottled skin geometries (vertex-colour noise; material.vertexColors reads it)
let SKIN = { // claude: let, so preloadParts() can swap in the Blender-built skull and ribcage
  head: mottle(G.head.clone(), 11),
  rib:  mottle(G.rib.clone(), 12),
  belly:mottle(G.belly.clone(), 13),
};

// Blender-built parts (assets/src/hollow_*.py) replace the primitive skull and ribcage when they load.
// Call once before any actor is built; on failure the primitives stay.
export async function preloadParts() {
  // the skinned enemies (assets/models/<kind>.glb); on failure the primitive kit below stays in use
  // judged models only: art-judge and anim-judge pass at 7/10, 8 is the goal
  for (const k of ['hollow', 'sprinter', 'grabber', 'duelist', 'wailer', 'lurker', 'foreman', 'lamplighter', 'moth', 'snuffer']) try { await preloadSkinned(k); } catch (e) { console.warn(`skinned ${k} not loaded`, e); }
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const geo = async (name) => {
    try {
      const g = await loader.loadAsync(`assets/models/${name}.glb`);
      let out = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => { if (!out && o.isMesh) { out = o.geometry.clone(); out.applyMatrix4(o.matrixWorld); } });
      if (out && out.hasAttribute('uv')) out.deleteAttribute('uv');
      return out;
    } catch (e) { return null; }
  };
  const fit = (g, sx, sy, sz) => {
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3()), d = g.boundingBox.getSize(new THREE.Vector3());
    g.translate(-c.x, -c.y, -c.z);
    g.scale(sx / d.x, sy / d.y, sz / d.z);
    g.computeVertexNormals();
    return g;
  };
  const [head, torso, hand] = await Promise.all([geo('hollow_head'), geo('hollow_torso'), geo('hollow_hand')]);
  // final sizes match the primitives they replace (the kit scales the ribcage by 0.66, 1.05, 0.6 at use)
  if (head) SKIN = { ...SKIN, head: mottle(fit(head, 0.17, 0.29, 0.22), 11) };
  if (torso) SKIN = { ...SKIN, rib: mottle(fit(torso, 0.3 / 0.66, 0.46 / 1.05, 0.24 / 0.6), 12) };
  // The claw hand replaces palm + cone claws: its top sits at the wrist (palm mesh is placed at y -0.045).
  if (hand) {
    const h = fit(hand, 0.075, 0.28, 0.07);
    h.translate(0, -0.095, 0);
    G.palm = mottle(h, 14);
    G.claw = new THREE.ConeGeometry(0.0005, 0.0005, 3);
  }
}

// faint cold edge light so Hollows read against the dark (art review)
function bodyMat(color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: 0.95, metalness:0, ...opts,
  });
  m.userData.base = new THREE.Color(color).multiplyScalar(0.6); // claude: the lantern is fierce at arm's length; darker albedo keeps them grim
  return applyBodyTex(applyRim(m), 'skin');
}
function eyeMat() {
  // cloned per actor on purpose: eye brightness/scale is per-enemy state.
  return new THREE.MeshBasicMaterial({ color: C.eye, toneMapped: false });
}
function part(geo, mat, zone, id) {
  const m = new THREE.Mesh(geo, mat);
  m.userData.hit = { kind: 'enemy', id, zone };
  return m;
}
// limb segment hanging from a pivot. The mesh is stretched along y by OVERLAP on each
// end (centred, so position stays -len/2) and the taper radii are unchanged: segments
// overlap at the joints instead of butting together into a visible "ball".
function bone(geo, mat, len, zone, id) {
  const m = part(geo, mat, zone, id);
  m.position.y = -len / 2;
  m.scale.y = (len + 2 * OVERLAP) / len;
  return m;
}
// one arm: shoulder pivot -> upper -> elbow pivot -> fore -> wrist -> palm + 3 claws
function buildArm(mat, id, side) {
  const shoulder = new THREE.Group();
  shoulder.add(bone(limbGeo.upperArm, mat, UPPER_ARM, 'body', id));
  const elbow = new THREE.Group(); elbow.position.y = -UPPER_ARM; shoulder.add(elbow);
  elbow.add(bone(limbGeo.foreArm, mat, FORE_ARM, 'body', id));
  const wrist = new THREE.Group(); wrist.position.y = -FORE_ARM; elbow.add(wrist);
  const palm = part(G.palm, mat, 'body', id); palm.position.y = -0.045; wrist.add(palm);
  const fingers = [];
  for (const s of [-1, 0, 1]) {
    const f = part(G.claw, mat, 'body', id);
    f.position.set(s * 0.018, -0.185, s === 0 ? 0.012 : 0);   // longer fingers
    f.rotation.z = -s * 0.10;             // slight resting splay
    f.userData.splay = -s || (side < 0 ? -1 : 1);
    wrist.add(f); fingers.push(f);
  }
  return { shoulder, elbow, wrist, fingers };
}
// one leg: hip pivot -> thigh -> knee pivot -> shin -> foot
function buildLeg(mat, id, side) {
  const hip = new THREE.Group();
  hip.add(bone(limbGeo.thigh, mat, THIGH, 'body', id));
  const knee = new THREE.Group(); knee.position.y = -THIGH; hip.add(knee);
  knee.add(bone(limbGeo.shin, mat, SHIN, 'body', id));
  const foot = part(G.foot, mat, 'body', id);
  foot.position.set(0, -SHIN - 0.025, 0.05); knee.add(foot);
  return { hip, knee, foot };
}
// head + small tilt + thin neck + dark mouth slot. head ×0.85, neck longer.
function buildHead(mat, mouthMat, id, opts = {}) {
  const neckLen = opts.neckLen ?? 0.20;
  const neck = new THREE.Group();
  const n = part(G.neck, mat, 'body', id);
  n.scale.y = neckLen; n.position.y = neckLen / 2;
  neck.add(n);
  const head = part(SKIN.head, mat, 'head', id);
  head.scale.setScalar(0.85);                              // heads slightly too small
  head.position.set(0, neckLen + 0.085, opts.forward ?? 0.07);
  head.rotation.x = opts.tilt ?? -0.18;          // chin down, gaze up: unsettling
  head.rotation.z = opts.roll ?? 0.12;
  neck.add(head);
  const jaw = part(G.jaw, mouthMat, 'head', id);
  jaw.position.set(0, -0.075, 0.035);
  jaw.rotation.x = opts.jawOpen ?? 0.12;
  head.add(jaw);
  return { neck, head, jaw, neckLen };
}
// claude: 3 cm spheres are sub-pixel at 20 m, so each eye also gets an additive glow sprite.
// The sprite shares the eye material's Color object, so existing brightness logic drives both.
let GLOW_TEX = null;
function glowTex() {
  if (GLOW_TEX) return GLOW_TEX;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  GLOW_TEX = new THREE.CanvasTexture(c);
  return GLOW_TEX;
}
function eyePair(parent, mat, y, z, spread = 0.045) {
  const out = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(G.eye, mat);
    e.position.set(s * spread, y, z);
    const sm = new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity: 0.6 });
    sm.color = mat.color;
    const glow = new THREE.Sprite(sm);
    glow.scale.setScalar(0.07);
    glow.raycast = () => {};
    e.add(glow);
    parent.add(e); out.push(e);
  }
  return out;
}

// ---- clothing remnants. Pre-baked ragged variants (module-level, never disposed) ----
// open-ended tube whose bottom ring is displaced upward by a random amount per vertex
// (seeded) so the hem reads torn; radial jitter added for a frayed edge.
function raggedTube(rt, rb, h, seg, rag, seed) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, true);
  const pos = g.attributes.position;
  const rnd = mulberry32(seed);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < -h / 2 + 1e-4) {
      pos.setY(i, y + rnd() * rag);                 // uneven hem
      const x = pos.getX(i), z = pos.getZ(i);
      const j = 1 + (rnd() - 0.5) * 0.14;          // frayed radius
      pos.setX(i, x * j); pos.setZ(i, z * j);
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
const CLOTH_G = {
  shirt:  [raggedTube(0.12, 0.205, 0.46, 8, 0.13, 101), raggedTube(0.13, 0.210, 0.44, 8, 0.16, 102)],
  trouser:[raggedTube(0.092, 0.070, 0.34, 6, 0.10, 111), raggedTube(0.098, 0.074, 0.32, 6, 0.13, 112)],
  robe:   raggedTube(0.20, 0.34, 0.95, 10, 0.22, 121),
  tail:   new THREE.PlaneGeometry(0.16, 0.62),
};
function clothMat(color) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  m.userData.base = new THREE.Color(color).multiplyScalar(0.6);
  return applyBodyTex(applyRim(m), 'cloth');
}
// torn waistcoat + ragged trouser legs over the torso/upper legs. Returns hits + mats.
function addClothes(kit, mat, id, seed) {
  const rnd = mulberry32(seed ^ 0x9e3779b9);
  const hits = [], mats = [];
  const clothColor = [C.clothA, C.clothB, C.clothC][Math.floor(rnd() * 3)];
  const cm = clothMat(clothColor); mats.push(cm);
  const A = kit.anim;

  // shirt / waistcoat: open-bottomed tube over the ribcage, jagged hem
  const shirt = part(CLOTH_G.shirt[Math.floor(rnd() * 2)], cm, 'body', id);
  shirt.position.set(0, A.cfg.spineLen * 0.42, 0.02);
  shirt.scale.set(A.cfg.bloated ? 1.18 : 0.76, 1, A.cfg.bloated ? 1.10 : 0.80);
  A.chest.add(shirt); hits.push(shirt);

  // ragged trouser legs on the upper thighs (slightly wider than the thigh taper)
  for (const leg of [A, { hip: A.hipR, knee: A.kneeR }]) {
    const tr = part(CLOTH_G.trouser[Math.floor(rnd() * 2)], cm, 'body', id);
    tr.position.y = -THIGH / 2;
    leg.hip.add(tr); hits.push(tr);
  }
  return { hits, mats };
}
// cloth cap / flat cap on the head (~40 % of actors)
function addCap(kit, id, seed) {
  const rnd = mulberry32(seed ^ 0x85ebca6b);
  const cm = clothMat([C.clothA, C.clothB, C.clothC][Math.floor(rnd() * 3)]);
  const cap = new THREE.Group();
  const top = part(G.capTop, cm, 'head', id); top.position.y = 0.03; cap.add(top);
  const brim = part(G.capBrim, cm, 'head', id); brim.position.set(0, 0.005, 0.03); cap.add(brim);
  cap.position.set(0, 0.07, 0.01);
  cap.rotation.x = -0.15;
  kit.anim.head.add(cap);
  return { hits: [top, brim], mats: [cm] };
}
// torn coat with two long ragged tails hanging from the back of the torso (~25 %)
function addCoatTails(kit, id, seed) {
  const rnd = mulberry32(seed ^ 0xc2b2ae35);
  const cm = clothMat([C.clothA, C.clothB, C.clothC][Math.floor(rnd() * 3)]);
  const tails = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.07, 0, -0.16);
    const t = part(CLOTH_G.tail, cm, 'body', id);
    t.position.y = -0.31;                 // hang below the pivot
    pivot.add(t);
    kit.anim.chest.add(pivot);
    tails.push(pivot);
  }
  return { hits: tails.map(p => p.children[0]), mats: [cm], tails };
}
// a few loose rag strips (lurkers — otherwise naked)
function addRagStrips(kit, id, seed) {
  const rnd = mulberry32(seed ^ 0x27d4eb2f);
  const cm = clothMat([C.clothA, C.clothB, C.clothC][Math.floor(rnd() * 3)]);
  const hits = [];
  for (let i = 0; i < 3; i++) {
    const r = part(G.rag, cm, 'body', id);
    r.position.set((rnd() - 0.5) * 0.2, A_y(kit) - 0.05 - i * 0.06, -0.12);
    r.rotation.z = (rnd() - 0.5) * 0.6;
    kit.anim.chest.add(r); hits.push(r);
  }
  return { hits, mats: [cm] };
}
function A_y(kit) { return kit.anim.cfg.spineLen * 0.5; }

// ---- shared gaunt kit. cfg re-proportions it per type ----
function gauntKit(id, cfg) {
  const g = new THREE.Group();
  const mat = bodyMat(cfg.color ?? C.hollow, { vertexColors: true, roughness: 1 });
  const mouthMat = bodyMat(C.mouth, { roughness: 1 });
  const eMat = eyeMat();

  const root = new THREE.Group(); g.add(root);          // lean/pitch pivot
  const pelvis = new THREE.Group(); pelvis.position.y = cfg.hipY; root.add(pelvis);

  // spine: 3 nested segments, total forward hunch cfg.hunch rad
  const spine = [];
  let parent = pelvis;
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    p.position.y = i === 0 ? 0 : cfg.spineLen;
    p.rotation.x = cfg.hunch / 3;
    parent.add(p);
    const v = part(G.vert, mat, 'body', id);
    v.scale.y = cfg.spineLen; v.position.y = cfg.spineLen / 2;
    p.add(v);
    spine.push(p); parent = p;
  }
  const chest = spine[2];

  // ribcage / belly (mottled skin)
  const torso = part(cfg.bloated ? SKIN.belly : SKIN.rib, mat, 'body', id);
  if (cfg.bloated) { torso.scale.set(1.15, 1.0, 1.05); torso.position.set(0, cfg.spineLen * 0.35, 0.06); }
  else { torso.scale.set(0.66, 1.05, 0.6); torso.position.set(0, cfg.spineLen * 0.45, 0.02); }
  chest.add(torso);

  // neck + head, pushed slightly forward of the shoulders
  const hd = buildHead(mat, mouthMat, id, {
    neckLen: cfg.neckLen, forward: cfg.headFwd, tilt: cfg.headTilt, roll: cfg.headRoll,
    jawOpen: cfg.jawOpen,
  });
  hd.neck.position.y = cfg.spineLen * 0.85;
  chest.add(hd.neck);

  // arms
  const aL = buildArm(mat, id, -1), aR = buildArm(mat, id, 1);
  for (const [a, s] of [[aL, -1], [aR, 1]]) {
    a.shoulder.position.set(s * cfg.shoulderX, cfg.spineLen * 0.78, 0.01);
    chest.add(a.shoulder);
  }

  // legs
  const lL = buildLeg(mat, id, -1), lR = buildLeg(mat, id, 1);
  for (const [l, s] of [[lL, -1], [lR, 1]]) {
    l.hip.position.set(s * cfg.hipX, 0, 0);
    pelvis.add(l.hip);
  }

  const eyes = eyePair(hd.head, eMat, 0.015, cfg.eyeZ, cfg.eyeSpread);
  const hits = [hd.head, torso,
    aL.shoulder.children[0], aL.elbow.children[0], aR.shoulder.children[0], aR.elbow.children[0],
    lL.hip.children[0], lL.knee.children[0], lR.hip.children[0], lR.knee.children[0]];

  return {
    group: g, mats: [mat, mouthMat], eyes, eyeMats: [eMat], hits,
    anim: { cfg, root, pelvis, spine, chest, torso, ...hd, ...aL, ...lL, elbowR: aR.elbow, shoulderR: aR.shoulder, wristR: aR.wrist, fingersR: aR.fingers, kneeR: lR.knee, hipR: lR.hip },
    cfg,
  };
}

// ---- per-type builders. Each returns { group, mats, eyes, eyeMats, hits, anim } ----
function buildHollow(id) {
  const seed = hashId(id);
  const k = gauntKit(id, {
    color: C.hollow, hipY: 0.95, spineLen: 0.21, hunch: 0.7,   // claude: 40 deg, it stood too upright
    bloated: false, neckLen: 0.20, headFwd: 0.09, headTilt: -0.20, headRoll: 0.14,
    jawOpen: 0.12, shoulderX: 0.17, hipX: 0.10, eyeZ: 0.10, eyeSpread: 0.042,
  });
  // crown lands at ~1.9 m (feet at y = 0)
  const A = k.anim;
  // one shoulder dropped: per-actor random roll 5–12° (these were workers, not statues)
  const drop = (0.087 + mulberry32(seed ^ 0x51)() * 0.122) * (mulberry32(seed ^ 0x52)() < 0.5 ? -1 : 1);
  A.shoulder.rotation.z = drop; A.shoulderR.rotation.z = -drop * 0.4;
  A.pelvis.rotation.z = -drop * 0.3;
  // clothing remnants: torn shirt + trousers for all; cap ~40 %; coat tails ~25 %
  const cl = addClothes(k, k.mats[0], id, seed);
  k.hits.push(...cl.hits); k.mats.push(...cl.mats);
  if ((seed % 100) / 100 < 0.40) { const c = addCap(k, id, seed); k.hits.push(...c.hits); k.mats.push(...c.mats); }
  if ((seed % 100) / 100 >= 0.40 && (seed % 100) / 100 < 0.65) {
    const ct = addCoatTails(k, id, seed); k.hits.push(...ct.hits); k.mats.push(...ct.mats); A.tails = ct.tails;
  }
  return { ...k, anim: { ...A, kind: 'biped' } };
}

function buildLurker(id) {
  const seed = hashId(id);
  const k = gauntKit(id, {
    color: C.lurker, hipY: 0.62, spineLen: 0.19, hunch: 0.20,
    bloated: false, neckLen: 0.14, headFwd: 0.14, headTilt: -0.55, headRoll: 0.10,
    jawOpen: 0.25, shoulderX: 0.16, hipX: 0.11, eyeZ: 0.09, eyeSpread: 0.040,
  });
  const A = k.anim;
  // spine horizontal: the whole kit pitches forward so the back reads as a roof
  A.root.rotation.x = 1.15;
  A.root.position.y = 0.30;
  // forelimbs splayed wide, hindlimbs folded under the hips
  A.shoulder.position.z = 0.06; A.shoulder.rotation.x = -1.15;   // cancels root pitch
  A.shoulderR.position.z = 0.06; A.shoulderR.rotation.x = -1.15;
  A.elbow.rotation.x = -0.5; A.elbowR.rotation.x = -0.5;
  A.hip.rotation.x = -0.9; A.hipR.rotation.x = -0.9;
  A.knee.rotation.x = 1.3; A.kneeR.rotation.x = 1.3;
  A.spread = 1;
  // no clothes except a few rag strips
  const rs = addRagStrips(k, id, seed); k.hits.push(...rs.hits); k.mats.push(...rs.mats);
  return { ...k, anim: A };
}

function buildWailer(id) {
  const seed = hashId(id);
  const k = gauntKit(id, {
    color: C.wailer, hipY: 0.62, spineLen: 0.20, hunch: 0.30,
    bloated: true, neckLen: 0.12, headFwd: 0.10, headTilt: -0.35, headRoll: 0.06,
    jawOpen: 1.15,                    // jaw hanging open
    shoulderX: 0.22, hipX: 0.14, eyeZ: 0.10, eyeSpread: 0.055,
  });
  const A = k.anim;
  // short legs, knees buckled
  A.hip.rotation.x = 0.25; A.hipR.rotation.x = 0.25;
  A.knee.rotation.x = -0.5; A.kneeR.rotation.x = -0.5;
  // glowing throat sac (emissive is driven only while winding up — see animate())
  const throatMat = bodyMat(0x3a1410, { emissive: 0x000000, emissiveIntensity: 0 });
  const throat = part(G.throat, throatMat, 'body', id);
  throat.position.set(0, 0.10, 0.24);
  A.chest.add(throat);
  k.mats.push(throatMat);
  k.hits.push(throat);
  // they were the choir: a torn chapel/choir robe from chest to below the knees
  const robeMat = clothMat(C.clothC);
  const robe = part(CLOTH_G.robe, robeMat, 'body', id);
  robe.position.set(0, -0.30, 0.02);
  A.pelvis.add(robe);
  k.mats.push(robeMat); k.hits.push(robe);
  return { ...k, throat, throatMat, anim: A }; // claude: throatMat was not returned
}

// ---- foreman: the colliery foreman, now Hollow. ----
// ASSUMPTION (brief): "his LEFT hand" is the model's own left. The rig faces +z
// (yaw = atan2(dx, dz)), so the model's left is -x, i.e. the kit's aL / side -1 arm.
// ASSUMPTION: the shared leg taper is unchanged, so at hipY 1.15 the shared legs would
// leave the feet ~0.23 m above y = 0. LEG_SCALE stretches only the foreman's thigh/shin
// bones (and re-seats the knee pivot + foot) so he stands on the floor; no new geometry.
const FOREMAN_LEG_SCALE = 1.25;
function stretchLegBone(m, len, s) {
  m.position.y = -len * s / 2;
  m.scale.y = (len * s + 2 * OVERLAP) / len;
}
function buildForeman(id) {
  const seed = hashId(id);
  const k = gauntKit(id, {
    color: C.hollow, hipY: 1.15, spineLen: 0.24, hunch: 0.25,   // ~2.35 m, broader, less hunch
    bloated: false, neckLen: 0.20, headFwd: 0.07, headTilt: -0.16, headRoll: 0.10,
    jawOpen: 0.10, shoulderX: 0.24, hipX: 0.13, eyeZ: 0.10, eyeSpread: 0.046,
  });
  const A = k.anim;

  // longer legs so the feet stay on the floor at hipY 1.15 (see FOREMAN_LEG_SCALE note)
  const LS = FOREMAN_LEG_SCALE;
  for (const leg of [A, { hip: A.hipR, knee: A.kneeR }]) {
    stretchLegBone(leg.hip.children[0], THIGH, LS);
    leg.knee.position.y = -THIGH * LS;
    stretchLegBone(leg.knee.children[0], SHIN, LS);
    leg.knee.children[1].position.y = -SHIN * LS - 0.025;   // foot (zone 'body')
  }
  // one shoulder dropped, as for the other workers
  const drop = (0.087 + mulberry32(seed ^ 0x51)() * 0.122) * (mulberry32(seed ^ 0x52)() < 0.5 ? -1 : 1);
  A.shoulder.rotation.z = drop; A.shoulderR.rotation.z = -drop * 0.4;
  A.pelvis.rotation.z = -drop * 0.3;

  // ---- long heavy coat (#23272b) + ragged tails, reusing the cloth helpers ----
  const coatMat = clothMat(C.clothC);
  const coat = part(raggedTube(0.17, 0.33, 1.0, 12, 0.22, seed ^ 0x1f2e3d), coatMat, 'body', id); // claude: taper from the waist, flared ragged hem (was a drum)
  coat.position.set(0, -0.30, 0.01);
  A.pelvis.add(coat);
  const tails = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.11, 0.02, -0.18);
    const t = part(CLOTH_G.tail, coatMat, 'body', id);
    t.position.y = -0.31;                       // hang below the pivot
    pivot.add(t);
    A.chest.add(pivot);
    tails.push(pivot);                          // animateBiped swings A.tails
  }
  // ---- bowler hat (dark felt; no warm tones) ----
  const hatMat = clothMat(C.clothA);
  const hat = new THREE.Group();
  hat.position.set(0, 0.095, 0.005); hat.rotation.x = -0.12;
  const crown = part(new THREE.CylinderGeometry(0.082, 0.095, 0.11, 12), hatMat, 'head', id);
  crown.position.y = 0.055; hat.add(crown);
  const brim = part(new THREE.CylinderGeometry(0.145, 0.145, 0.012, 14), hatMat, 'head', id);
  brim.position.set(0, 0.006, 0.012); hat.add(brim);
  A.head.add(hat);

  // ---- miner's safety lamp in the LEFT hand (aL / -x) ----
  const brassMat = bodyMat(0x6b5a33, { roughness: 0.45, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xcfd8dd, roughness: 0.15, metalness: 0.1,
    transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide,
  });
  glassMat.userData.base = new THREE.Color(0xcfd8dd);
  const lampPivot = new THREE.Group();          // swings a little from the wrist
  lampPivot.position.y = -0.09;
  A.wrist.add(lampPivot);
  const bail = part(new THREE.TorusGeometry(0.05, 0.006, 4, 10, Math.PI), brassMat, 'lamp', id);
  bail.position.y = 0.015; lampPivot.add(bail);
  const cap = part(new THREE.CylinderGeometry(0.055, 0.075, 0.04, 10), brassMat, 'lamp', id);
  cap.position.y = -0.02; lampPivot.add(cap);
  const glass = part(new THREE.CylinderGeometry(0.075, 0.075, 0.10, 10, 1, true), glassMat, 'lamp', id);
  glass.position.y = -0.09; lampPivot.add(glass);
  const base = part(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), brassMat, 'lamp', id);
  base.position.y = -0.18; lampPivot.add(base);
  const flameMat = new THREE.MeshBasicMaterial({ color: C.amber, toneMapped: false });
  const flame = part(G.flame, flameMat, 'lamp', id);
  flame.position.y = -0.09; lampPivot.add(flame);
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex(), color: C.amber, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, transparent: true, opacity: 0.85,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(0.22);
  glow.position.y = -0.09;
  glow.raycast = () => {};                      // glow only, never pickable
  lampPivot.add(glow);
  const lampLight = new THREE.PointLight(0xffb347, 2.5, 6, 1.5);
  lampLight.position.y = -0.09;
  lampPivot.add(lampLight);
  // lamp arm: half raised forward, steady (animateBiped's lampBroken branch overrides it)
  A.shoulder.rotation.x = -0.75; A.elbow.rotation.x = -0.55;

  k.mats.push(coatMat, hatMat, brassMat, glassMat);
  k.hits.push(coat, ...tails.map(p => p.children[0]), crown, brim, bail, cap, glass, base, flame);
  return {
    ...k, anim: { ...A, kind: 'foreman', tails, lamp: lampPivot, lampLight, flame, flameMat, glassMat, glowMat },
    lampBroken: false,
  };
}

function buildMoth(id) {
  const g = new THREE.Group();
  const mat = bodyMat(C.moth);
  const body = part(G.mothB, mat, 'body', id); body.rotation.x = Math.PI / 2; g.add(body);
  const wingMat = new THREE.MeshStandardMaterial({
    color: C.moth, roughness: 0.95, metalness:0, side: THREE.DoubleSide,
    transparent: true, opacity: 0.9,
  });
  wingMat.userData.base = new THREE.Color(C.moth);
  const wL = part(G.wing, wingMat, 'body', id); wL.position.set(-0.09, 0, 0); g.add(wL);
  const wR = part(G.wing, wingMat, 'body', id); wR.position.set(0.09, 0, 0); g.add(wR);
  const eMat = eyeMat();
  const eyes = eyePair(body, eMat, 0.02, 0.05, 0.015);
  const hits = [body, wL, wR];
  return { group: g, mats: [mat, wingMat], eyes, eyeMats: [eMat], hits,
    anim: { body, wL, wR } };
}

function buildLamplighter(id) {
  // Assumption: the brief's "no body emissive" rule covers enemy flesh. The spirit is
  // not lit by the lantern, so it keeps a faint cold self-glow (emissive #9fb4d8 0.4);
  // the lamp flame is the only warm light it carries (STYLE.md bloom source).
  // No red anywhere: eyes/eyeMats stay empty, the flame is amber, the light #ffb347.
  const seed = hashId(id);
  const rnd = mulberry32(seed ^ 0x7f4a7c15);
  const g = new THREE.Group();

  // ---- spirit material: translucent, double sided, depthWrite off, additive glow pass ----
  const GHOST = {
    color: C.ghost, emissive: 0x9fb4d8, emissiveIntensity: 0.4,
    roughness: 1, metalness: 0, transparent: true, opacity: 0.35,
    depthWrite: false, side: THREE.DoubleSide,
  };
  const mat = bodyMat(C.ghost, { ...GHOST });
  const glowMat = new THREE.MeshBasicMaterial({
    color: C.ghost, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  glowMat.userData.base = new THREE.Color(C.ghost);
  const hatMat = bodyMat(0x2f3a44, { ...GHOST, opacity: 0.42 });   // cold slate, never warm
  const brassMat = bodyMat(0x6b5a33, { roughness: 0.45, metalness: 0.7 });
  const rodMat = bodyMat(0x23282e, { roughness: 0.85, metalness: 0.2 });

  // ---- proportions: crown at 1.85 m, feet at y = 0 ----
  const SHOULDER_Y = 1.42, HEAD_Y = 1.66, COAT_TOP = 1.44, COAT_BOT = 0.30;
  const coatH = COAT_TOP - COAT_BOT;

  // ---- coat: cone-ish from shoulders to shins, ragged hem, hem dissolves ----
  // Geometry is built per actor (ragged hem + per-vertex alpha are id-seeded, so two
  // lamplighters never share a silhouette). ASSUMPTION: at most a handful of these
  // exist per level, so the per-actor geometry cost is acceptable; dispose() only
  // disposes materials, so these are reclaimed on scene teardown.
  const coat = new THREE.CylinderGeometry(0.15, 0.30, coatH, 12, 8, true);
  {
    const pos = coat.attributes.position;
    const col = new Float32Array(pos.count * 4);
    const lo = -coatH / 2, hi = coatH / 2;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y - lo) / (hi - lo);                 // 0 at the hem, 1 at the shoulders
      if (t < 0.001) {
        pos.setY(i, y + rnd() * 0.16);               // torn hem
        const x = pos.getX(i), z = pos.getZ(i);
        const j = 1 + (rnd() - 0.5) * 0.16;         // frayed radius
        pos.setX(i, x * j); pos.setZ(i, z * j);
      }
      // vertex-colour alpha: solid above 0.35, dissolving to nothing at the hem
      const a = Math.max(0, Math.min(1, (t - 0.02) / 0.33));
      col[i * 4] = 1; col[i * 4 + 1] = 1; col[i * 4 + 2] = 1; col[i * 4 + 3] = a * a;
    }
    coat.setAttribute('color', new THREE.BufferAttribute(col, 4));
    coat.attributes.position.needsUpdate = true;
    coat.computeVertexNormals();
  }
  const coatMat = bodyMat(C.ghost, { ...GHOST, vertexColors: true });
  const coatMesh = part(coat, coatMat, 'body', id);
  coatMesh.position.y = COAT_TOP - coatH / 2;
  g.add(coatMesh);
  const coatGlow = part(coat, glowMat, 'body', id);   // faint additive shell, same ragged hem
  coatGlow.position.copy(coatMesh.position);
  coatGlow.scale.setScalar(1.04);
  g.add(coatGlow);

  // ---- torso / shoulders / neck / gaunt head / brimmed hat ----
  const torso = part(new THREE.CapsuleGeometry(0.125, 0.26, 4, 10), mat, 'body', id);
  torso.position.y = 1.24; torso.scale.set(1, 1, 0.72); g.add(torso);
  const shoulderBar = part(new THREE.CapsuleGeometry(0.05, 0.26, 3, 8), mat, 'body', id);
  shoulderBar.rotation.z = Math.PI / 2; shoulderBar.position.y = SHOULDER_Y; g.add(shoulderBar);
  const neck = part(G.neck, mat, 'body', id);
  neck.scale.y = 0.16; neck.position.y = SHOULDER_Y + 0.08; g.add(neck);

  const headPivot = new THREE.Group(); headPivot.position.y = HEAD_Y; g.add(headPivot);
  const head = part(SKIN.head, mat, 'body', id);      // zone 'body' per the pick contract
  head.scale.setScalar(0.85);
  head.rotation.x = -0.06; head.rotation.z = 0.05;
  headPivot.add(head);

  const hat = new THREE.Group(); hat.position.set(0, 0.075, 0.005); hat.rotation.x = -0.10;
  headPivot.add(hat);
  const brim = part(new THREE.CylinderGeometry(0.165, 0.165, 0.012, 14), hatMat, 'body', id);
  brim.position.set(0, 0.005, 0.018); hat.add(brim);
  const crown = part(new THREE.CylinderGeometry(0.082, 0.095, 0.10, 12), hatMat, 'body', id);
  crown.position.y = 0.055; hat.add(crown);

  // ---- arms: clean tapered bones, no claws, no joints ----
  const armGeo = new THREE.CylinderGeometry(0.042, 0.024, 0.52, 6, 1);
  function ghostArm(side, rz, rx) {
    const sh = new THREE.Group(); sh.position.set(side * 0.16, SHOULDER_Y, 0.01); g.add(sh);
    const up = part(armGeo, mat, 'body', id);
    up.position.y = -0.26; up.scale.y = (0.52 + 2 * OVERLAP) / 0.52; sh.add(up);
    sh.rotation.z = rz; sh.rotation.x = rx;
    return sh;
  }
  const armL = ghostArm(-1, 0.10, 0.06);
  const armR = ghostArm(1, -0.16, -0.12);            // reaches up to the pole

  // ---- lamp-lighter's pole: 2.2 m rod over the shoulder, brass lamp at the tip ----
  const polePivot = new THREE.Group();
  polePivot.position.set(0.14, SHOULDER_Y + 0.06, 0.02);
  polePivot.rotation.set(0.18, 0, -1.15);           // laid across the shoulder
  g.add(polePivot);
  const POLE = 2.2;
  const pole = part(new THREE.CylinderGeometry(0.013, 0.017, POLE, 6, 1), rodMat, 'body', id);
  pole.position.y = POLE / 2 - 0.42;                // 0.42 m trails behind the shoulder
  polePivot.add(pole);

  const lamp = new THREE.Group(); lamp.position.y = POLE - 0.42; polePivot.add(lamp);
  const hook = part(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 5), brassMat, 'body', id);
  hook.position.y = -0.035; lamp.add(hook);
  const lampBody = part(new THREE.CylinderGeometry(0.045, 0.055, 0.085, 8), brassMat, 'body', id);
  lampBody.position.y = -0.105; lamp.add(lampBody);
  const lampCap = part(new THREE.ConeGeometry(0.05, 0.045, 8), brassMat, 'body', id);
  lampCap.position.y = -0.045; lamp.add(lampCap);

  // amber flame: additive sprite (sub-pixel at 20 m) + a small warm PointLight
  const flameMat = new THREE.SpriteMaterial({
    map: glowTex(), color: C.amber, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, transparent: true, opacity: 0.95,
  });
  const flame = new THREE.Sprite(flameMat);
  flame.scale.setScalar(0.16);
  flame.position.y = -0.10;
  flame.raycast = () => {};                          // glow only, never pickable
  lamp.add(flame);
  const lampLight = new THREE.PointLight(0xffb347, 2, 4);
  lampLight.position.y = -0.10;
  lamp.add(lampLight);

  // "the flame goes out last": the shared fade writes opacity linearly onto every
  // material in a.mats. flameMat is deliberately NOT in a.mats, so it stays lit while
  // the body dissolves; its opacity/light are instead intercepted here and mapped onto
  // a delayed curve driven by the body's own fade progress (hold until ~55 %, snuff over
  // the remaining 45 %).
  const FLAME_HOLD = 0.55, LAMP_I = 2;
  let flameA = 1;
  Object.defineProperty(flameMat, 'opacity', {
    configurable: true,
    get: () => flameA,
    set: (v) => {
      // v = baseOpacity * (1 - p) written by updateFade(); baseOpacity is 1 here.
      flameA = Math.max(0, Math.min(1, v / (1 - FLAME_HOLD)));
      lampLight.intensity = LAMP_I * flameA;
      flame.scale.setScalar(0.16 * (0.35 + 0.65 * flameA));
    },
  });

  // pickables: head and coat only (zone 'body'), per the hit contract
  const hits = [head, coatMesh];
  const mats = [mat, glowMat, coatMat, hatMat, brassMat, rodMat];

  return {
    group: g, mats, eyes: [], eyeMats: [], hits, flameMat,
    anim: {
      kind: 'ghost', root: g, coat: coatMesh, coatGlow, torso, head: headPivot, armL, armR, // claude: coat was the geometry
      polePivot, lamp, flame, lampLight,
      hat, baseRotZ: polePivot.rotation.z, baseRotX: polePivot.rotation.x,
    },
  };
}

// a lone additive glow, sharing the eyes' sprite program (the Wailer's throat)
function glowSprite(color) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
  s.raycast = () => {};
  return s;
}
const skinnedOr = (kind, fallback) => (id) => skinnedReady(kind) ? buildSkinned(kind, { eyePair, eyeMat, glow: glowSprite, rand: mulberry32(hashId(id)) }, id) : fallback(id);
const skinned = skinnedOr('hollow', buildHollow);
const BUILDERS = { hollow: skinned, grabber: skinnedOr('grabber', skinned), duelist: skinnedOr('duelist', skinned), lurker: buildLurker, wailer: skinnedOr('wailer', buildWailer), moth: skinnedOr('moth', buildMoth), lamplighter: skinnedOr('lamplighter', buildLamplighter), foreman: skinnedOr('foreman', buildForeman),
  shade: (id) => buildShade({ THREE, part, eyePair, eyeMat }, id),
  // claude: the spider-like crawler (lurker.js) replaces the biped-kit lurker
  lurker: skinnedOr('lurker', (id) => buildCrawler({ THREE, part, eyePair, eyeMat, bodyMat, skull: SKIN.head, limb: crawlerLimb() }, id)) };
BUILDERS.sprinter = skinnedOr('sprinter', BUILDERS.lurker); BUILDERS.snuffer = skinnedOr('snuffer', BUILDERS.moth); // stand-in bodies until A9 art
let _crawlerLimb = null;
function crawlerLimb() {
  if (!_crawlerLimb) {
    const g = limbGeo.thigh.clone();
    g.computeBoundingBox();
    const h = g.boundingBox.max.y - g.boundingBox.min.y;
    g.scale(1, 0.30 / h, 1);
    _crawlerLimb = g;
  }
  return _crawlerLimb;
}

// ---- createActors ----
export function createActors(scene) {
  const actors = new Map();          // id -> actor
  const dying = new Set();           // ids currently crumbling (excluded from pickables)

  function makeActor(enemy) {
    const b = (BUILDERS[enemy.type] || buildHollow)(enemy.id);
    b.id = enemy.id; b.type = enemy.type;
    b.lit = enemy.lit ? 1 : 0;
    b.hurtT = 0; b.jolt = null; b.tipped = false;
    b.dying = false; b.dieT = 0; b.fading = false; b.fadeT = 0;
    b.prev = new THREE.Vector3(enemy.pos[0], enemy.pos[1], enemy.pos[2]);
    b.speed = 0; b.animT = 0; b.twitch = 0; b.twitchHold = 0; b.twitchTo = 0; // claude: twitchTo was undefined -> NaN head
    b.baseY = enemy.pos[1];
    // per-actor phase + size so a crowd never moves in sync
    b.phase = Math.random() * Math.PI * 2;
    // ASSUMPTION: the foreman is a fixed 1.0 scale (he is the set piece, not crowd);
    // the 0.92–1.08 crowd variance would break his stated ~2.35 m height.
    b.scale = enemy.type === 'foreman' ? 1.0 : 0.92 + Math.random() * 0.16;
    if (enemy.type === 'moth') { // judge 12-16: a speck at 4.5 m; bigger, and an amber glow so it reads against black
      b.scale *= 1.8;
      b.group.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) { o.material.emissive.set(0xffb347); o.material.emissiveIntensity = 0.45; } });
    }
    if (enemy.type === 'sprinter' || enemy.type === 'snuffer') b.scale *= 1.4; // judge 12-16 round 2: both read as specks
    if (['grabber', 'duelist', 'sprinter', 'snuffer', 'moth'].includes(enemy.type)) { // judge 12-16: too dark against black; lift the albedo a little with a warm emissive
      b.group.traverse((o) => { if (o.isMesh && o.material && o.material.emissive && !o.userData.noLift) { o.material.emissive.set(0x6a4a34); o.material.emissiveIntensity = 0.5; } });
    }
    if (enemy.type === 'moth' || enemy.type === 'grabber') { // F5: grey paint; textured models keep their map
      b.group.traverse((o) => { if (o.isMesh && o.material && o.material.color && !o.material.map && !o.userData.noLift) o.material.color.setHex(GREY_ALBEDO); });
    }
    b.group.scale.setScalar(b.scale);
    b.group.position.set(enemy.pos[0], enemy.pos[1], enemy.pos[2]);
    // claude: lantern throws their shadows; only the big parts cast (each caster costs 6 cube-face draws)
    b.group.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      o.castShadow = !o.userData.noShadow && o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) > 0.1;
    });
    scene.add(b.group);
    actors.set(enemy.id, b);
    return b;
  }

  function removeActor(a) {
    scene.remove(a.group);
    for (const m of a.mats) m.dispose();
    for (const m of a.eyeMats) m.dispose();
    if (a.flameMat) a.flameMat.dispose();
    actors.delete(a.id);
    dying.delete(a.id);
  }

  const BURN = [1.3, 0.42, 0.06];

  // --- lit / eye blending ---
  function updateLit(a, enemy, dt) {
    const target = enemy.lit ? 1 : 0;
    a.lit += (target - a.lit) * Math.min(1, dt / 0.25);
    const lit01 = a.lit;
    for (const m of a.mats) {
      const base = m.userData.base;
      if (!base) continue;
      m.color.copy(base).lerp(m.userData.unlit || _unlit, 1 - lit01);   // unlit -> cold, never red
      m.roughness = 0.95 + 0.05 * (1 - lit01);      // unlit -> roughness 1
      if (a.hurtT > 0 && m.emissive) {
        // white-hot flash only, 0.08 s (hurtT decays over exactly that)
        m.emissive.setRGB(a.hurtT, a.hurtT, a.hurtT);
        m.emissiveIntensity = 1;
      } else if (m.emissive) {
        m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0;
      }
    }
    // light is holding a Hollow or a Lurker back: its edge burns orange (a Shade does its own, shade.js)
    if (enemy.type === 'hollow' || enemy.type === 'lurker') {
      const flicker = 1 + 0.25 * Math.sin(a.animT * 23 + a.phase) * Math.sin(a.animT * 9);
      for (const m of a.mats) {
        const rim = m.userData.rim;
        if (!rim) continue;
        for (let i = 0; i < 3; i++) rim.color[i] = rim.base[i] * (1 - lit01) + BURN[i] * (0.1 * lit01 * flicker / rim.strength);
      }
    }
    // eyes: the only red. faint x1.2 unlit, bright x4 lit, x8 + scale 1.6 in windup
    const wind = enemy.windup || 0;
    const mul = (1.0 + (2.4 - 1.0) * lit01) * (1 + wind * 0.8); // claude: dimmer so bloom stays on the eyes   // windup -> x8 at lit
    for (const m of a.eyeMats) m.color.copy(EYE).multiplyScalar(mul);
    const sc = (0.85 + 0.15 * lit01) * (1 + 0.6 * wind);        // windup -> ~1.6
    const far = enemy.type === 'wailer' ? Math.min(2.5, Math.max(1, a.group.position.distanceTo(_pp) / 12)) : 1; // ranged threats read at 30 m
    for (const e of a.eyes) e.scale.setScalar(sc * far);
  }
  const _unlit = new THREE.Color(C.unlit);

  // --- per-state animation (bipeds: hollow / lurker / wailer share this kit) ---
  function animateBiped(a, enemy, dt) {
    const st = enemy.state, w = enemy.windup || 0;
    const t = a.animT + a.phase;
    const A = a.anim;
    const rushing = a.speed > 2;
    const moving = a.speed > 0.1;
    const swing = moving ? (rushing ? 0.70 : 0.44) : 0;   // 25 deg shamble / 40 deg rush

    // legs: alternating hip swing, knee bends on the back stroke
    A.hip.rotation.x = Math.sin(t * 6) * swing;
    A.hipR.rotation.x = -Math.sin(t * 6) * swing;
    A.knee.rotation.x = -Math.max(0, -Math.sin(t * 6)) * swing * 1.2;
    A.kneeR.rotation.x = -Math.max(0, Math.sin(t * 6)) * swing * 1.2;
    A.pelvis.position.y = A.cfg.hipY + Math.abs(Math.sin(t * 6)) * 0.03;
    A.pelvis.rotation.z = Math.sin(t * 3) * 0.05;

    // torso lean: rush 40 deg, otherwise the built-in hunch
    A.root.rotation.x = rushing ? 0.70 : 0;
    for (let i = 0; i < A.spine.length; i++) {
      A.spine[i].rotation.x = (A.cfg.hunch / 3) + (rushing ? 0.05 : 0);
    }

    // arms: dangle swing 10 deg with lag; windup raises them overhead, claws spread
    const dangle = moving ? 0.175 : 0;                     // 10 deg
    const lag = Math.sin(t * 6 - 0.9) * dangle;
    const lagR = Math.sin(t * 6 - 0.9 + Math.PI) * dangle;
    if (st === 'windup') {
      A.shoulder.rotation.x = -2.6 * w + lag * 0.2;
      A.shoulderR.rotation.x = -2.6 * w + lagR * 0.2;
      A.elbow.rotation.x = -0.3 * w; A.elbowR.rotation.x = -0.3 * w;
      const spread = 0.55 * w;
      for (const f of A.fingers) f.rotation.z = f.userData.splay * (0.10 + spread);
      for (const f of A.fingersR) f.rotation.z = f.userData.splay * (0.10 + spread);
      A.head.rotation.x = A.cfg.headTilt - 0.6 * w;       // head tilts back
    } else {
      A.shoulder.rotation.x = (rushing ? 0.9 : lag);      // rush: arms trailing back
      A.shoulderR.rotation.x = (rushing ? 0.9 : lagR);
      A.elbow.rotation.x = -0.25 - (rushing ? 0.2 : 0);
      A.elbowR.rotation.x = -0.25 - (rushing ? 0.2 : 0);
      for (const f of A.fingers) f.rotation.z += (f.userData.splay * 0.10 - f.rotation.z) * Math.min(1, dt * 8);
      for (const f of A.fingersR) f.rotation.z += (f.userData.splay * 0.10 - f.rotation.z) * Math.min(1, dt * 8);
      A.head.rotation.x += (A.cfg.headTilt - A.head.rotation.x) * Math.min(1, dt * 8);
    }

    // head bob
    A.head.position.y = (A.cfg.neckLen + 0.085) + Math.sin(t * 6 + 1.2) * 0.02 * (moving ? 1 : 0.2);
    A.head.rotation.z = A.cfg.headRoll + Math.sin(t * 3) * 0.05;

    // stagger: jerk back
    if (st === 'stagger') {
      A.root.rotation.x = -0.35;
      A.pelvis.position.z = -0.15;
      A.shoulder.rotation.x = 0.5; A.shoulderR.rotation.x = 0.5;
    } else {
      A.pelvis.position.z += (0 - A.pelvis.position.z) * Math.min(1, dt * 6);
    }

    // waiting: unnatural stillness, one sharp 90 ms twitch every 2-5 s
    if (st === 'waiting') {
      A.hip.rotation.x *= 0.15; A.hipR.rotation.x *= 0.15;
      A.knee.rotation.x *= 0.15; A.kneeR.rotation.x *= 0.15;
      A.shoulder.rotation.x *= 0.2; A.shoulderR.rotation.x *= 0.2;
      a.twitch -= dt;
      if (a.twitch <= 0) {
        a.twitch = 2 + Math.random() * 3;
        a.twitchHold = 0.09;
        a.twitchTo = (Math.random() - 0.5) * 0.9;
      }
      if (a.twitchHold > 0) {
        a.twitchHold -= dt;
        A.head.rotation.z = a.twitchTo;
        A.head.rotation.x = A.cfg.headTilt + a.twitchTo * 0.3;
      } else {
        A.head.rotation.z += (A.cfg.headRoll - A.head.rotation.z) * Math.min(1, dt * 14);
      }
    }

    // coat tails swing with movement / velocity
    if (A.tails) {
      const sw = (moving ? 0.5 : 0.12) + Math.min(0.5, a.speed * 0.12);
      for (let i = 0; i < A.tails.length; i++) {
        const ph = t * 6 + i * 1.3;
        A.tails[i].rotation.x = 0.25 + Math.sin(ph) * sw * 0.4 + Math.min(0.6, a.speed * 0.15);
        A.tails[i].rotation.z = Math.sin(ph * 0.7) * sw * 0.2;
      }
    }
  }

  function animate(a, enemy, dt) {
    a.group.visible = !enemy.hidden; // a Sprinter's shriek comes from off screen
    const st = enemy.state, w = enemy.windup || 0;
    a.animT += dt * (a.speed > 2 ? 1.6 : 1);
    const A = a.anim;
    if (A.kind === 'skinned') {
      animateSkinned(a, enemy, dt);
      if (a.type === 'lamplighter') { lamplighterLook(a, enemy, dt); return; }
      if (A.lamp) { // foreman: the lamp flickers, then goes out for good when it breaks
        const L = A.lamp, t = a.animT + a.phase;
        if (enemy.lampBroken) { L.light.intensity = 0; L.glow.visible = false; if (L.mat) { L.mat.color.setScalar(0.18); L.mat.emissiveIntensity = 0; } for (const m of a.eyeMats) m.color.copy(EYE).multiplyScalar(6); for (const e of a.eyes) e.scale.setScalar(1.4); }
        else { const fl = 0.85 + Math.sin(t * 17) * 0.12 + Math.sin(t * 6.3) * 0.05; L.light.intensity = L.base * fl; L.glow.material.opacity = 0.6 * fl * FOREMAN_BLOOM; }
      }
      return;
    }
    if (a.type === 'shade') { animateShade(a, enemy, dt); return; }
    if (a.type === 'lurker') { animateLurker(a, enemy, dt); return; }
    if (A.kind === 'biped' || a.type === 'hollow' || a.type === 'lurker' || a.type === 'wailer') {
      animateBiped(a, enemy, dt);
      if (a.type === 'wailer') {
        const pulse = (st === 'windup' || st === 'inhale') ? (0.5 + 0.5 * Math.sin(a.animT * 14)) * w : 0;
        A.torso.scale.set(1.15 + pulse * 0.08, 1.0 + pulse * 0.06, 1.05 + pulse * 0.08);
        A.jaw.rotation.x = 1.15 + 0.35 * w;
        if (a.throat) {
          a.throatMat.emissive.setRGB(1.5 * pulse, 0.4 * pulse, 0.1 * pulse);
          a.throatMat.emissiveIntensity = pulse > 0 ? 1 : 0;
          a.throat.scale.setScalar(1 + pulse * 0.4);
        }
      }
      return;
    }
    if (a.type === 'foreman') {
      // ---- foreman: the shared biped cycle, overridden once his safety lamp breaks ----
      const t = a.animT + a.phase;
      const moving = a.speed > 0.1;
      const broken = !!enemy.lampBroken;
      if (broken && !a.lampBroken) {
        // the lamp goes out here: light off, flame hidden, glass darkened.
        // Nothing is spawned — fx owns the particles.
        a.lampBroken = true;
        A.lampLight.intensity = 0;
        A.flame.visible = false;
        A.glowMat.visible = false;
        A.glassMat.color.set(C.ichor);
        A.glassMat.opacity = 0.6;
      }
      if (broken) {
        // permanent rush: lean 45 deg, arms trailing, faster cycle
        A.root.rotation.x = 0.785;                                  // 45 deg
        const swing = moving ? 0.85 : 0;
        A.hip.rotation.x = Math.sin(t * 8) * swing;
        A.hipR.rotation.x = -Math.sin(t * 8) * swing;
        A.knee.rotation.x = -Math.max(0, -Math.sin(t * 8)) * swing * 1.2;
        A.kneeR.rotation.x = -Math.max(0, Math.sin(t * 8)) * swing * 1.2;
        A.pelvis.position.y = A.cfg.hipY + Math.abs(Math.sin(t * 8)) * 0.035;
        A.shoulder.rotation.x = 0.9; A.shoulderR.rotation.x = 0.9;  // trailing back
        A.elbow.rotation.x = -0.45; A.elbowR.rotation.x = -0.45;
        A.lamp.rotation.x = Math.sin(t * 8) * 0.12;                 // dead lamp swings with him
        A.head.rotation.x += (A.cfg.headTilt - A.head.rotation.x) * Math.min(1, dt * 8);
        A.head.rotation.z = A.cfg.headRoll + Math.sin(t * 4) * 0.06;
        // eyes flare bright permanently (overrides updateLit's dimmer curve)
        for (const m of a.eyeMats) m.color.copy(EYE).multiplyScalar(6);
        for (const e of a.eyes) e.scale.setScalar(1.4);
      } else {
        // intact: slow, upright walk; the lamp arm stays steady, the lamp swings a little
        animateBiped(a, enemy, dt);
        A.root.rotation.x = 0;                                      // upright, not hunched over
        for (let i = 0; i < A.spine.length; i++) A.spine[i].rotation.x = A.cfg.hunch / 3;
        A.shoulder.rotation.x = -0.75; A.elbow.rotation.x = -0.55;  // lamp arm held forward
        A.lamp.rotation.x = Math.sin(t * 1.6) * 0.06;
        A.lamp.rotation.z = Math.sin(t * 1.1 + 0.7) * 0.04;
        const fl = 0.85 + Math.sin(t * 17) * 0.12 + Math.sin(t * 6.3) * 0.05;
        A.flameMat.color.setRGB(1.0 * fl, 0.68 * fl, 0.23 * fl);
        A.lampLight.intensity = 6 * fl;
        A.glowMat.opacity = 0.85 * fl;
      }
      if (A.tails) {
        const sw = (moving ? 0.5 : 0.12) + Math.min(0.5, a.speed * 0.12);
        for (let i = 0; i < A.tails.length; i++) {
          const ph = t * (broken ? 8 : 6) + i * 1.3;
          A.tails[i].rotation.x = 0.25 + Math.sin(ph) * sw * 0.4 + Math.min(0.6, a.speed * 0.15);
          A.tails[i].rotation.z = Math.sin(ph * 0.7) * sw * 0.2;
        }
      }
      return;
    }
    if (a.type === 'moth') {
      const t = a.animT + a.phase;
      const f = Math.sin(t * 40) * 0.9;
      A.wL.rotation.y = f; A.wR.rotation.y = -f;
      A.body.position.y = Math.sin(t * 8) * 0.02;
    } else if (a.type === 'lamplighter') {
      const t = a.animT + a.phase;
      // glides: no walk cycle — a slow 3 cm bob plus the faintest drift
      a.group.position.y = a.baseY + Math.sin(t * 1.1) * 0.03;
      A.coat.position.x = Math.sin(t * 0.7) * 0.012;
      A.coatGlow.position.x = A.coat.position.x;
      // hem sway: the ragged bottom lags the glide
      A.coat.rotation.z = Math.sin(t * 0.9) * 0.05 + Math.min(0.10, a.speed * 0.03);
      A.coat.rotation.x = Math.sin(t * 0.6 + 1.1) * 0.04;
      A.coatGlow.rotation.copy(A.coat.rotation);
      // head turns slowly toward the player as it passes (group yaw already tracks them)
      const turn = Math.max(-1.1, Math.min(1.1, Math.atan2(a.speed, 1) * 0.0 + Math.sin(t * 0.35) * 0.5));
      A.head.rotation.y += (turn - A.head.rotation.y) * Math.min(1, dt * 0.9);
      A.head.rotation.z = Math.sin(t * 0.5) * 0.04;
      // lamp swings gently on the pole; flame flickers, light follows the flame
      A.polePivot.rotation.z = A.baseRotZ + Math.sin(t * 0.8) * 0.05;
      A.polePivot.rotation.x = A.baseRotX + Math.sin(t * 0.55 + 0.7) * 0.04;
      A.lamp.rotation.z = -Math.sin(t * 0.8) * 0.10;
      const fl = 0.85 + Math.sin(t * 17) * 0.12 + Math.sin(t * 6.3) * 0.05;
      (A.flameMat || a.flameMat).color.setRGB(1.0 * fl, 0.68 * fl, 0.23 * fl);
      A.lampLight.intensity = 2 * fl;
    }
  }

  // --- death crumble ---
  function updateDeath(a, dt) {
    if (a.anim && a.anim.kind === 'skinned') { if (deathSkinned(a, dt, _ichor, EYE)) removeActor(a); return; }
    a.dieT += dt;
    const p = Math.min(1, a.dieT / 0.9);
    // eyes out first: scaled to 0 within 0.15 s
    const eyeOut = Math.min(1, a.dieT / 0.15);
    for (const m of a.eyeMats) m.color.copy(EYE).multiplyScalar(1.2 * (1 - eyeOut));
    for (const e of a.eyes) e.scale.setScalar(Math.max(0, 1 - eyeOut));
    // parts scale down + fall + ash darken
    a.group.scale.setScalar(a.scale * (1 - p * 0.6));
    a.group.position.y = a.baseY - p * 0.5;
    a.group.rotation.z = p * 0.6;
    for (const m of a.mats) {
      if (m.userData.base) m.color.lerp(_ichor, p);
      if (m.emissive) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
    }
    if (p >= 1) removeActor(a);
  }

  // --- dispel/vanished fade ---
  function updateFade(a, dt) {
    a.fadeT += dt;
    const p = Math.min(1, a.fadeT / 0.4);
    for (const m of a.mats) { m.transparent = true; m.opacity = (m.userData.baseOpacity ?? 1) * (1 - p); }
    for (const m of a.eyeMats) m.opacity = 1 - p;
    a.group.scale.setScalar(a.scale * (1 - p * 0.3));
    if (p >= 1) removeActor(a);
  }

  function sync(game, dt) {
    const seen = new Set();
    let built = 0; // one new body per frame: a crowd of 12 appearing at once is spread over 12 frames
    const pp = playerPos(game); _pp.set(pp[0], pp[1], pp[2]); // claude: pp is an array, not a Vector3
    for (const enemy of game.enemies) {
      if (!enemy.alive) continue;
      seen.add(enemy.id);
      let a = actors.get(enemy.id);
      if (!a) { if (built++ >= 1) continue; a = makeActor(enemy); }
      // speed estimate
      _v.set(enemy.pos[0], enemy.pos[1], enemy.pos[2]);
      a.speed = smoothSpeed(a.speed, _v.distanceTo(a.prev), dt); // one frame alone reads 0 or double on fast screens
      a.prev.copy(_v);
      if (a.hurtT > 0) a.hurtT = Math.max(0, a.hurtT - dt / 0.08);   // 0.08 s flash
      // recoil: a short stagger step along the shot, gone again in JOLT seconds
      let shove = 0;
      if (a.jolt) {
        a.jolt.t += dt;
        shove = joltCurve(a.jolt.t);
        if (a.jolt.t >= JOLT) a.jolt = null;
      }
      updateLit(a, enemy, dt);
      if (a.dying) { updateDeath(a, dt); continue; }
      // hit-stop: the struck one alone holds still for a moment
      animate(a, enemy, a.jolt && a.jolt.t < HITSTOP ? 0 : dt);
      // position + yaw (x/z only)
      const j = a.jolt;
      a.group.position.set(enemy.pos[0] + (j ? j.x * 0.22 * shove : 0), enemy.pos[1] - (j ? 0.05 * shove : 0), enemy.pos[2] + (j ? j.z * 0.22 * shove : 0));
      a.group.rotation.order = 'YXZ'; // so x tips it in its own frame
      const ward = enemy.def?.prey && game.enemies.find((x) => x.def?.escort); // hunting him: face him
      a.group.rotation.y = Math.atan2((ward ? ward.pos[0] : _pp.x) - enemy.pos[0], (ward ? ward.pos[2] : _pp.z) - enemy.pos[2]) + (enemy.state === 'leaving' ? Math.PI : 0); // B9: he walks on, his back to the cart
      a.group.rotation.x = 0; // reset for every body: the tilt and the lean below are added each frame
      if (a.anim && a.anim.kind === 'skinned') joltSkinned(a, shove);
      else if (j || a.tipped) { a.group.rotation.x = -(j && j.zone === 'head' ? 0.22 : 0.12) * shove; a.tipped = !!j; }
      { // a Lurker on the roof hangs upside down, on a wall lies back to it; the body turns over 0.2 s
        const cs = enemy.crawl && enemy.crawl.surface;
        const want = cs === 'ceiling' ? Math.PI : cs === 'wall' ? -Math.PI / 2 : 0;
        const onRoof = cs === 'ceiling' || cs === 'wall'; // B5: a pale wet back the lantern can pick out
        if (onRoof || a.pale) { a.pale = onRoof; a.group.traverse((o) => { const m = o.material; if (!m?.emissive) return; m.emissive.setHex(onRoof ? 0x8aa6a0 : 0x000000); m.emissiveIntensity = onRoof ? 0.3 : 0; }); } // every frame: updateLit writes them too
        a.tilt = (a.tilt || 0) + (want - (a.tilt || 0)) * Math.min(1, dt / 0.2);
        if (Math.abs(a.tilt) > 0.01) a.group.rotation.x += a.tilt; else a.tilt = 0;
        if (enemy.state === 'windup' && ['hollow', 'shade', 'foreman'].includes(a.type)) a.group.rotation.x += 0.24 * (enemy.windup || 0); // B5: it leans over the cart to strike
      }
    }
    // actors whose enemy vanished (no killed event) -> fade
    for (const [, a] of actors) {
      if (seen.has(a.id) || a.dying || a.fading) continue;
      a.fading = true; a.fadeT = 0;
      for (const m of a.mats) m.userData.baseOpacity = m.opacity;
    }
    for (const [, a] of actors) {
      if (a.fading && !a.dying) updateFade(a, dt);
      // claude: killed enemies leave game.enemies at once, so their crumble must run here or they leak
      else if (a.dying && !seen.has(a.id)) updateDeath(a, dt);
    }
  }

  // which way the blow goes (x/z unit), and which side of the body it landed on
  function makeJolt(ev, at, pp) {
    let x = ev.dir ? ev.dir[0] : at.x - pp[0], z = ev.dir ? ev.dir[2] : at.z - pp[2];
    const len = Math.hypot(x, z);
    if (!Number.isFinite(len) || len < 1e-6) return null;
    x /= len; z /= len;
    const off = ev.point ? (ev.point[0] - at.x) * z - (ev.point[2] - at.z) * x : 0;
    return { t: 0, x, z, zone: ev.zone, side: off < 0 ? -1 : 1 };
  }

  function onEvent(ev, game) {
    if (!ev) return;
    if (ev.type === 'hurt') {
      const a = actors.get(ev.id);
      if (a && !a.dying) {
        a.hurtT = 1;
        a.jolt = makeJolt(ev, a.group.position, playerPos(game));
        if (a.anim && a.anim.kind === 'skinned') hurtSkinned(a, ev.zone);
      }
    } else if (ev.type === 'killed') {
      const a = actors.get(ev.id);
      if (a) {
        a.dying = true; a.dieT = 0; a.fading = false;
        // killed mid-drop or mid-slope: the body lies on the floor under it, not where it was last settled (P4-11)
        if (game?.level && ['hollow', 'lurker', 'grabber', 'duelist'].includes(a.type)) {
          const fy = floorAt(game.level.layout || { floor: game.level.points }, a.group.position.x, a.group.position.z);
          if (Number.isFinite(fy) && fy < a.baseY) a.baseY = fy;
        }
        if (a.anim && a.anim.kind === 'skinned') killSkinned(a, ev.headshot);
        if (ev.headshot) a.headless = true;
        dying.add(ev.id);
      }
    }
  }

  function pickables() {
    const out = [];
    for (const [, a] of actors) {
      if (a.dying || a.fading) continue;
      for (const m of a.hits) out.push(m);
    }
    return out;
  }

  function dispose() {
    for (const [, a] of actors) removeActor(a);
    actors.clear(); dying.clear();
  }

  // P4: while the Grabber holds the cart every other enemy is k times as bright (own cloned materials, restored at k=1)
  function setDim(keepId, k) {
    for (const [id, a] of actors) {
      const f = id === keepId || a.dying ? 1 : k;
      if (a.dimK === f || (a.dimK === undefined && f === 1)) continue;
      a.dimK = f;
      a.group.traverse((m) => {
        if (!m.material || !m.isMesh) return;
        if (!m.userData.dimMat) { m.userData.dimMat = m.material.clone ? m.material.clone() : m.material; m.userData.dimBase = m.userData.dimMat.color?.clone(); m.userData.origMat = m.material; }
        const mat = f === 1 ? m.userData.origMat : m.userData.dimMat;
        if (f !== 1 && mat.color && m.userData.dimBase) mat.color.copy(m.userData.dimBase).multiplyScalar(f);
        m.material = mat;
      });
    }
  }
  return { sync, onEvent, pickables, dispose, setDim };
}
