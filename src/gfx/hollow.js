// src/gfx/hollow.js — the skinned Hollow (assets/models/hollow.glb, built by assets/src/hollow_build.py).
// One TRELLIS-made mesh on a ~20-bone rig with authored clips; actors.js falls back to the primitive kit
// if the model is missing. Contract with actors.js: build() returns the usual actor fields
// { group, mats, eyes, eyeMats, hits, anim:{kind:'skinned', ...} }; animate/hurt/kill/death drive the mixer.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

let MODEL = null;   // { scene, clips: {name: AnimationClip} }

export async function preloadHollow() {
  const [{ GLTFLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js')]);
  const g = await new GLTFLoader().loadAsync('assets/models/hollow.glb');
  const clips = {};
  for (const c of g.animations) clips[c.name] = c;
  // the head-snap tic plays on top of whatever it is doing
  if (clips.tic) {
    const t = clips.tic.clone();
    THREE.AnimationUtils.makeClipAdditive(t, 0);
    clips.tic = t;
  }
  MODEL = { scene: g.scene, clips };
  return true;
}
export const hollowReady = () => !!MODEL;

const PROXY = new THREE.MeshBasicMaterial();
const _at = new THREE.Vector3();
// hit proxies on bones (bone-local: +Y along the bone). Raycast the proxies, never the skinned mesh.
const ZONES = [
  ['head', 'head', new THREE.SphereGeometry(0.13, 8, 6), [0, 0.09, 0.03]],
  ['head', 'head', new THREE.SphereGeometry(0.07, 6, 5), [0, 0.0, 0.21]],   // the beak
  ['chest', 'body',new THREE.CapsuleGeometry(0.17, 0.22, 2, 8), [0, 0.12, 0]],
  ['spine', 'body', new THREE.CapsuleGeometry(0.15, 0.1, 2, 8), [0, 0.06, 0]],
  ['hips', 'body', new THREE.CapsuleGeometry(0.15, 0.08, 2, 8), [0, 0.04, 0]],
  ['thighL', 'body', new THREE.CapsuleGeometry(0.08, 0.3, 2, 6), [0, 0.2, 0]],
  ['thighR', 'body', new THREE.CapsuleGeometry(0.08, 0.3, 2, 6), [0, 0.2, 0]],
  ['shinL', 'body', new THREE.CapsuleGeometry(0.06, 0.3, 2, 6), [0, 0.2, 0]],
  ['shinR', 'body', new THREE.CapsuleGeometry(0.06, 0.3, 2, 6), [0, 0.2, 0]],
  ['upperarmL', 'body', new THREE.CapsuleGeometry(0.06, 0.25, 2, 6), [0, 0.16, 0]],
  ['upperarmR', 'body', new THREE.CapsuleGeometry(0.06, 0.25, 2, 6), [0, 0.16, 0]],
];

/** deps: { eyePair, eyeMat, rand } (rand: seeded 0..1 from the id) */
export function buildSkinnedHollow(deps, id) {
  const group = new THREE.Group();
  const model = cloneSkinned(MODEL.scene);
  group.add(model);
  const rnd = deps.rand;
  // per-actor variation: tint the texture a little, so a crowd is not a row of twins
  const tint = new THREE.Color().setRGB(0.88 + rnd() * 0.14, 0.86 + rnd() * 0.12, 0.84 + rnd() * 0.12);
  const mats = [];
  model.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false; // bind-pose bounds don't follow the clips: culling made them blink near the camera
    o.material = o.material.clone();
    o.material.color.multiply(tint);
    o.material.userData.base = o.material.color.clone();
    o.material.roughness = 0.92; o.material.metalness = 0;
    mats.push(o.material);
  });
  const bone = (n) => model.getObjectByName(n);
  const hits = [];
  for (const [b, zone, geo, at] of ZONES) {
    const parent = bone(b);
    if (!parent) continue;
    const m = new THREE.Mesh(geo, PROXY);
    m.visible = false; m.userData.noShadow = true;
    m.userData.hit = { kind: 'enemy', id, zone };
    m.position.set(at[0], at[1], at[2]);
    parent.add(m); hits.push(m);
  }
  // ember eyes deep in the mask's sockets (head bone local, +Z = face)
  const eMat = deps.eyeMat();
  const head = bone('head');
  const eyes = head ? deps.eyePair(head, eMat, 0.105, 0.075, 0.032) : [];
  // embers must carry at 10-15 m: bigger, brighter glow sprites (actors.js drives the eye mesh scale itself)
  // glow grows with distance: full size up close reads as a red smear over the face
  for (const e of eyes) {
    const gl = e.children[0];
    if (!gl) continue;
    gl.onBeforeRender = (r, sc, camera) => {
      const k = THREE.MathUtils.smoothstep(camera.position.distanceTo(_at.setFromMatrixPosition(gl.matrixWorld)), 3, 10);
      const far = THREE.MathUtils.smoothstep(_at.distanceTo(camera.position), 10, 20);
      gl.scale.setScalar(0.03 + 0.07 * k + 0.09 * far); gl.material.opacity = 0.35 + 0.45 * k + 0.2 * far;
      gl.updateMatrixWorld(); gl.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, gl.matrixWorld);
    };
  }

  const mixer = new THREE.AnimationMixer(model);
  const act = {};
  for (const [n, c] of Object.entries(MODEL.clips)) {
    const a = mixer.clipAction(c);
    if (n === 'tic') { a.blendMode = THREE.AdditiveAnimationBlendMode; a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false; }
    else if (!['idle', 'shamble', 'lurch', 'freeze'].includes(n)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    act[n] = a;
  }
  const anim = { kind: 'skinned', mixer, act, cur: null, hold: 0, ticT: 2 + rnd() * 4, rnd, limp: rnd() < 0.5 ? 1 : -1,
    // no two alike: own pace, own phase in the stride, a personal lean and head cant laid over every clip
    pace: 0.88 + rnd() * 0.24, phase: rnd(), chest: bone('chest'), head: bone('head'),
    lean: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.3) * 0.2, (rnd() - 0.5) * 0.15, (rnd() - 0.5) * 0.18)),
    cant: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.4)) };
  // a mirrored limp for half of them: flip the whole model (the clips are left/right asymmetric)
  if (anim.limp < 0) model.scale.x = -1;
  play(anim, 'idle', 0);
  anim.act.idle.time = rnd() * 4;
  return { group, mats, eyes, eyeMats: [eMat], hits, anim };
}

function play(A, name, fade = 0.25, restart = false) {
  const next = A.act[name];
  if (!next) return;
  if (A.cur === name && !restart) return;
  const prev = A.cur ? A.act[A.cur] : null;
  next.reset().setEffectiveWeight(1).play();
  if (name === 'shamble' || name === 'lurch' || name === 'idle') next.time = A.phase * next.getClip().duration; // out of lockstep
  if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
  A.cur = name;
}

// metres the root covers in one clip loop at timeScale 1 (two steps)
const STRIDE = { shamble: 1.2, lurch: 1.42 };
const LEN = { shamble: 1.5, lurch: 0.8 };

/** Per frame while alive. speed: m/s estimate from actors.js. */
export function animateSkinned(a, enemy, dt) {
  const A = a.anim;
  A.hold = Math.max(0, A.hold - dt);
  const st = enemy.state;
  if (A.hold <= 0) {
    if (st === 'windup' && enemy.type === 'grabber' && A.act.rise) { // hauls itself up as it winds up: the telegraph
      play(A, 'rise', 0.1);
      A.act.rise.paused = true;
      A.act.rise.time = A.act.rise.getClip().duration * (0.35 + 0.6 * (enemy.windup || 0));
    } else if (st === 'still') play(A, 'freeze', 0.4); // the standoff: not a twitch until the bell
    else if (st === 'windup') play(A, 'lunge', 0.12);
    else if (st === 'recover') play(A, 'attack', 0.06);
    else if (st === 'stagger') play(A, 'stagger', 0.15);
    else if (a.speed > 0.15) {
      const fast = a.speed > 2.0;
      const name = fast ? 'lurch' : 'shamble';  // walking in the light still walks: freeze is for standing lit
      play(A, name, 0.3);
      // playback matched to ground speed so the planted foot doesn't skate
      A.act[name].timeScale = THREE.MathUtils.clamp(A.pace * a.speed / (STRIDE[name] / LEN[name]), 0.5, 1.9);
    } else play(A, enemy.lit ? 'freeze' : 'idle', 0.4);
    // the tic: now and then the head snaps to fix on the player
    A.ticT -= dt;
    if (A.ticT <= 0 && A.cur !== 'freeze' && st !== 'still') { A.act.tic.reset().play(); A.ticT = 3 + A.rnd() * 5; }
  }
  // the mixer only writes a bone when its clip value changes, so take our own offsets off first
  restore(A);
  A.mixer.update(dt);
  if (A.chest) { A.chestBase = (A.chestBase || new THREE.Quaternion()).copy(A.chest.quaternion); A.chest.quaternion.multiply(A.lean); }
  if (A.head) { A.headBase = (A.headBase || new THREE.Quaternion()).copy(A.head.quaternion); A.head.quaternion.multiply(A.cant); }
}

function restore(A) {
  if (A.chest && A.chestBase) A.chest.quaternion.copy(A.chestBase);
  if (A.head && A.headBase) A.head.quaternion.copy(A.headBase);
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler();
/** After animateSkinned: head snaps back, or a shoulder is thrown round. k: joltCurve 0..1. */
export function joltSkinned(a, k) {
  const A = a.anim, j = a.jolt;
  if (!j || !k) return;
  if (j.zone === 'head') A.head?.quaternion.multiply(_q.setFromEuler(_e.set(-0.25 * k, 0, 0.7 * k * j.side * A.limp)));
  else A.chest?.quaternion.multiply(_q.setFromEuler(_e.set(-0.2 * k, -0.45 * k * j.side * A.limp, 0)));
}

/** Struck but alive: a hit reaction for the zone, held so the state machine doesn't cut it off. */
export function hurtSkinned(a) {
  const A = a.anim;
  // head shots use a shoulder clip too: joltSkinned snaps the head (hit_head folded it into a cone)
  const name = A.rnd() < 0.5 ? 'hit_left' : 'hit_right';
  play(A, name, 0.04, true);
  A.hold = 0.35;
}

export function killSkinned(a, headshot) {
  const A = a.anim;
  play(A, headshot || A.rnd() < 0.4 ? 'death_back' : 'death_fwd', 0.05, true);
  A.hold = 99;
}

/** Death: the clip plays, then ash-dark and sink. Returns true when the actor can be removed. */
export function deathSkinned(a, dt, ichor, eyeColor) {
  a.dieT += dt;
  a.anim.mixer.update(dt);
  if (a.headless) a.anim.head?.scale.setScalar(0.01); // headshot: the head is gone, the body drops
  const eyeOut = Math.min(1, a.dieT / 0.15);
  for (const m of a.eyeMats) m.color.copy(eyeColor).multiplyScalar(1.2 * (1 - eyeOut));
  for (const e of a.eyes) e.scale.setScalar(Math.max(0, 0.7 * (1 - eyeOut)));
  const p = Math.min(1, Math.max(0, (a.dieT - 0.9) / 0.9));
  for (const m of a.mats) {
    if (m.userData.base) m.color.copy(m.userData.base).lerp(ichor, Math.min(1, a.dieT / 1.2));
    if (m.emissive) { m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
  }
  a.group.position.y = a.baseY - p * 0.6;
  return a.dieT >= 1.8;
}
