// src/gfx/shade.js — LANTERNFALL Shade: a light-hating wraith of smoke and soot.
// ES module, three.js r187. THREE is injected via deps (never imported), so the
// shared geometries are lazily created once and cached in module-level slots.
//
// Round 2: the body is ONE tapered lathe form (was a stack of spheres that read
// as a snowman). The base dissolves into the floor via 3 translucent skirt rings
// (MeshStandardMaterial has no per-vertex alpha), and the whole form wavers by
// displacing its own vertices from a stored pristine copy.

import { applyRim } from './rim.js';
import { shadePose } from './shadepose.js';

let _bodyGeo = null;      // LatheGeometry(20 profile pts, 24 radial segs) — sheared +Z
let _tendrilGeo = null;   // CylinderGeometry(0.05 -> 0.01, unit height), top at origin
let _hoodGeo = null;      // SphereGeometry(1) — invisible 'head' pick proxy
let _skirtGeo = null;     // CylinderGeometry(1,1,1,24,1,true) — unit, scaled per ring

// Column constants (kept together so the shear + wavering stay in sync).
const BODY_HEIGHT = 2.05;  // tip height, local metres
const BODY_LEAN = 0.25;    // +Z shear at the tip
const BODY_SEGS = 24;      // radial segments

// Profile [radius, y], bottom -> top. Ragged irregular flare at the ground,
// narrowing waist (0.22 @ y 1.10), slightly wider shoulders (0.30 @ y 1.45),
// then a hood tapering to a point at y 2.05.
const PROFILE = [
  [0.550, 0.00],
  [0.500, 0.06],
  [0.440, 0.12],
  [0.470, 0.17], // ragged flare bump
  [0.400, 0.26],
  [0.365, 0.35],
  [0.340, 0.44],
  [0.315, 0.55],
  [0.290, 0.66],
  [0.270, 0.78],
  [0.250, 0.90],
  [0.235, 1.00],
  [0.220, 1.10], // waist
  [0.245, 1.22],
  [0.275, 1.33],
  [0.300, 1.45], // shoulders
  [0.260, 1.58],
  [0.190, 1.72],
  [0.090, 1.88],
  [0.000, 2.05], // tip (hood point)
];

// 3 skirt rings around the base: [y, radius, height, opacity] — radii are a
// touch larger than the profile's base so the bottom reads as dissolving smoke.
const SKIRTS = [
  [0.12, 0.60, 0.25, 0.35],
  [0.07, 0.68, 0.15, 0.20],
  [0.04, 0.76, 0.08, 0.10],
];

// 5 tendrils trailing from the lower body: [x, y, z, length, baseTiltX, baseTiltZ]
const TENDRILS = [
  [-0.22, 0.34,  0.12, 1.20,  0.10,  0.05],
  [ 0.24, 0.30,  0.10, 1.05, -0.08,  0.06],
  [-0.10, 0.26, -0.20, 1.35,  0.06, -0.10],
  [ 0.14, 0.24, -0.18, 0.90, -0.05, -0.08],
  [ 0.02, 0.20,  0.22, 0.80,  0.04,  0.12],
];

function ensureGeos(THREE) {
  if (!_bodyGeo) {
    const pts = [];
    for (let i = 0; i < PROFILE.length; i++) {
      pts.push(new THREE.Vector2(PROFILE[i][0], PROFILE[i][1]));
    }
    const geo = new THREE.LatheGeometry(pts, BODY_SEGS);
    // Shear the hood forward: z += 0.25 * (y / 2.05)^2. Applied once, here, so
    // the stored pristine copy below already contains the lean.
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const f = y / BODY_HEIGHT;
      pos.setZ(i, pos.getZ(i) + BODY_LEAN * f * f);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    _bodyGeo = geo;
  }
  if (!_tendrilGeo) {
    // radiusTop 0.05 (attached to body), radiusBottom 0.01 (tapered tip).
    // Unit height, then translated so the TOP sits at the local origin and the
    // mesh spans y = -1..0 — scaling .y by the length grows it downward and
    // rotating it pivots about the attachment point.
    _tendrilGeo = new THREE.CylinderGeometry(0.05, 0.01, 1, 6, 1, true);
    _tendrilGeo.translate(0, -0.5, 0);
  }
  if (!_hoodGeo) {
    _hoodGeo = new THREE.SphereGeometry(1, 10, 8);
  }
  if (!_skirtGeo) {
    // Unit open cylinder (radius 1, height 1) — scaled per ring.
    _skirtGeo = new THREE.CylinderGeometry(1, 1, 1, BODY_SEGS, 1, true);
  }
}

export function buildShade(deps, id) {
  const { THREE, part, eyePair, eyeMat } = deps;
  ensureGeos(THREE);

  const group = new THREE.Group();

  // One material per actor. Do NOT set material.userData.base — the caller
  // would recolour it.
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0a0a0c,
    roughness: 1,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  // rim starts black and ramps up when lit, so a solid Shade gets a hard edge (uniform reads this array live)
  const rim = [0, 0, 0];
  applyRim(mat, { color: rim, strength: 1, power: 2.5 });

  const hits = [];

  // --- body: ONE tapered lathe form, pickable as 'body' ---
  const body = part(_bodyGeo.clone(), mat, 'body', id); // claude: per-actor copy, vertices are animated // sets userData.hit = {kind:'enemy', id, zone}
  body.userData.noShadow = true; // wavers every frame; shadow pass would fight it
  group.add(body);
  hits.push(body);

  // Pristine copy of the (already sheared) positions — the wavering displaces
  // from this, never from the previous frame's result.
  const bodyPos = body.geometry.attributes.position;
  const base = new Float32Array(bodyPos.array); // copy, not a view
  const n = bodyPos.count;
  const bx = new Float32Array(n);
  const by = new Float32Array(n);
  const bz = new Float32Array(n);
  const br = new Float32Array(n); // radius from the column axis
  const ba = new Float32Array(n); // angle around the column axis
  for (let i = 0; i < n; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const z = base[i * 3 + 2];
    bx[i] = x; by[i] = y; bz[i] = z;
    br[i] = Math.sqrt(x * x + z * z);
    ba[i] = Math.atan2(z, x); // undefined (0) on the axis — harmless, r ≈ 0 there
  }

  // --- head: small invisible pick sphere at the hood tip (zone 'head') ---
  const headMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const head = part(_hoodGeo, headMat, 'head', id);
  head.position.set(0, 1.83, BODY_LEAN * Math.pow(1.83 / BODY_HEIGHT, 2)); // on the sheared axis, inside the hood
  head.scale.setScalar(0.13);
  head.userData.noShadow = true;
  group.add(head);
  hits.push(head);

  // --- skirt rings: fake the bottom fade (no per-vertex alpha available) ---
  const skirtMats = [];
  const skirts = [];
  for (let i = 0; i < SKIRTS.length; i++) {
    const [y, r, h, op] = SKIRTS[i];
    const sm = new THREE.MeshStandardMaterial({
      color: 0x0a0a0c,
      roughness: 1,
      transparent: true,
      opacity: op,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = part(_skirtGeo, sm, 'body', id);
    mesh.position.set(0, y, 0);
    mesh.scale.set(r, h, r);
    mesh.userData.noShadow = true;
    group.add(mesh);
    hits.push(mesh);
    skirtMats.push(sm);
    skirts.push({ mesh, baseOpacity: op, phase: i * 0.9 });
  }

  // --- tendrils (5, tapered, trailing from the lower body) ---
  const tendrils = [];
  for (let i = 0; i < TENDRILS.length; i++) {
    const [x, y, z, len, tiltX, tiltZ] = TENDRILS[i];
    const mesh = part(_tendrilGeo, mat, 'body', id);
    mesh.position.set(x, y, z);
    mesh.scale.set(1, len, 1); // geometry spans y=-1..0, so this gives length `len`
    mesh.rotation.set(tiltX, 0, tiltZ);
    mesh.userData.noShadow = true;
    group.add(mesh);
    hits.push(mesh);
    tendrils.push({
      mesh,
      bx: x, by: y, bz: z,
      len,
      baseTiltX: tiltX,
      baseTiltZ: tiltZ,
      phase: i * 1.1,
    });
  }

  // --- eyes at the hood, just in front of it (+Z) ---
  const eMat = eyeMat(); // new MeshBasicMaterial, toneMapped false, red — caller drives colour
  const eyes = eyePair(group, eMat, 1.90, 0.30, 0.05); // local (±0.05, 1.90, 0.30)
  const mats = [mat];
  const eyeMats = [eMat];

  // anim: kind tag + the mutable state animateShade reads/writes.
  // `lit` (0..1) is the unlit<->lit blend; the caller advances a.animT and
  // supplies a.phase / a.speed on the same object.
  const anim = {
    // claude: the animated arrays must be attached here, not left local.
    kind: 'shade', body, head, skirts, tendrils, bx, by, bz, br, ba, // claude: pristine vertex data for the wavering
    rim,
    lit: 0,        // 0 = unlit, 1 = fully lit (blended over 0.2 s)
    lean: 0,       // current column lean (radians, toward +Z)
    stream: 0,     // 0..1 tendril backward-streaming amount
    waveT: 0,      // wavering clock — frozen while lit (holds the last offsets)
    frame: 0,      // frame counter; normals recomputed every 3rd frame only
    // scratch (reused every frame — allocation-free)
    _c: new THREE.Color(),
    _cLit: new THREE.Color(0x151519), // claude: lit stays sooty; pale read as comic
    _cUnlit: new THREE.Color(0x0a0a0c),
  };

  return { group, mats, eyes, eyeMats, hits, anim };
}

export function animateShade(a, enemy, dt) {
  const anim = a.anim;
  const t = a.animT;
  const phase = a.phase;
  const speed = a.speed;

  // --- blend unlit <-> lit over 0.2 s ---
  const targetLit = enemy.lit ? 1 : 0;
  const k = Math.min(1, dt / 0.2);
  anim.lit += (targetLit - anim.lit) * k;
  const lit = anim.lit;
  const unlit = 1 - lit;

  // --- material colour / opacity (lerp #0a0a0c/0.78  <->  #151519/0.84) ---
  const mat = a.mats[0];
  anim._c.copy(anim._cUnlit).lerp(anim._cLit, lit);
  mat.color.copy(anim._c);
  mat.opacity = 0.78 + 0.2 * lit;
  // caught: a crackling ember edge says "held, and now it can be hurt"
  const crackle = lit * (1 + 0.35 * Math.sin(t * 31 + phase) * Math.sin(t * 13));
  // unlit: a cold soot-grey edge keeps the column readable against black at 8-20 m; lit: the ember edge
  anim.rim[0] = 0.5 * unlit + 1.15 * crackle; anim.rim[1] = 0.55 * unlit + 0.38 * crackle; anim.rim[2] = 0.65 * unlit + 0.07 * crackle;

  // --- skirt rings: same colour, opacity scaled by the lit blend ---
  for (let i = 0; i < anim.skirts.length; i++) {
    const sk = anim.skirts[i];
    sk.mesh.material.color.copy(anim._c);
    sk.mesh.material.opacity = sk.baseOpacity * (0.85 + 0.3 * lit);
  }

  // --- own motion (shadepose.js): glides and stretches, rears back to coil, snaps forward to strike; frozen when lit ---
  const P = shadePose({ state: enemy.state, windup: enemy.windup || 0, rt: enemy.t || 0, speed, t, phase, lit });
  const kk = Math.min(1, dt * (enemy.state === 'recover' ? 30 : 8)); // the strike snaps, the rest eases
  const S = anim.pose || (anim.pose = { ...P });
  for (const key in P) S[key] += (P[key] - S[key]) * kk;
  anim.lean = S.lean; anim.stream = 0;
  a.group.rotation.x = S.lean;
  const wide = 1 + 0.5 * Math.min(1, enemy.windup || 0) * (enemy.state === 'windup' ? 1 : 0); // the coil swells: readable from the front
  a.group.scale.set(S.scaleXZ * wide, S.scaleY, S.scaleXZ * wide);
  for (let i = 0; i < anim.skirts.length; i++) anim.skirts[i].mesh.scale.x = anim.skirts[i].mesh.scale.z = SKIRTS[i][1] * (1 + 0.35 * S.skirtFlare);

  // --- group tremble when lit: tiny high-frequency jitter (±0.01 m) ---
  const j = lit * 0.01;
  a.group.position.x = S.swayX + (lit > 0.001 ? Math.sin(t * 53.0 + phase) * j : 0);
  a.group.position.y = S.bobY + (lit > 0.001 ? Math.sin(t * 61.0 + phase * 1.7) * j : 0);
  a.group.position.z = lit > 0.001 ? Math.sin(t * 47.0 + phase * 2.3) * j : 0;

  // --- body wavering: displace the lathe vertices from the pristine copy ---
  // While lit the clock stops, so the offsets freeze at their last values.
  anim.waveT += dt * unlit;
  const wt = anim.waveT;
  const { bx, by, bz, br, ba } = anim;
  const pos = anim.body.geometry.attributes.position;
  const arr = pos.array;
  const n = pos.count;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    const y = by[i];
    const r = br[i];
    const ang = ba[i];
    const off = 0.04 * Math.sin(wt * 1.7 + y * 3.1 + ang * 2)
              + 0.025 * Math.sin(wt * 3.3 + ang * 5);
    const w = 1.4 - y / BODY_HEIGHT; // stronger near the bottom
    const d = off * w * (1 - 0.7 * lit); // edges tighten as it solidifies
    if (r > 0.0001) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      arr[i3]     = bx[i]     + c * d;
      arr[i3 + 2] = bz[i] + s * d; // claude: per-vertex arrays (was indexed like xyz)
    } else {
      arr[i3]     = bx[i];
      arr[i3 + 2] = bz[i];
    }
    arr[i3 + 1] = y;
  }
  pos.needsUpdate = true;
  anim.frame++;
  if (anim.frame % 3 === 0) {
    anim.body.geometry.computeVertexNormals(); // every 3rd frame only
  }

  // --- tendrils: sway (unlit), stream backward -Z when moving, lift +Z on windup ---
  const windup = enemy.windup || 0;
  for (let i = 0; i < anim.tendrils.length; i++) {
    const td = anim.tendrils[i];
    const p = t * 1.3 + phase + td.phase;
    const swayX = Math.sin(p) * 0.12 * unlit;
    const swayZ = Math.cos(p * 0.7) * 0.10 * unlit;
    // stream backward (-Z) when moving; lift forward (+Z) during windup
    const streamZ = S.tendrilLift;
    td.mesh.rotation.x = td.baseTiltX + swayX + streamZ;
    td.mesh.rotation.z = td.baseTiltZ + swayZ;
  }
}
