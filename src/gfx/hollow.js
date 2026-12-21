// src/gfx/hollow.js — the skinned enemies: Hollow and Wailer (assets/models/*.glb, built by assets/src/*_build.py).
// One TRELLIS-made mesh on a ~20-bone rig with authored clips; actors.js falls back to the primitive kit
// if the model is missing. Contract with actors.js: build() returns the usual actor fields
// { group, mats, eyes, eyeMats, hits, anim:{kind:'skinned', ...} }; animate/hurt/kill/death drive the mixer.
import { FOREMAN_BLOOM } from './looks.js';
import * as THREE from 'three';
import { applyRim } from './rim.js';
import { pickGait, gaitRate } from './gait.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const MODELS = {};   // kind -> { scene, clips: {name: AnimationClip} }

export async function preloadSkinned(kind) {
  const [{ GLTFLoader }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js')]);
  const g = await new GLTFLoader().loadAsync(`assets/models/${kind}.glb`);
  const clips = {};
  for (const c of g.animations) clips[c.name] = c;
  // the head-snap tic plays on top of whatever it is doing
  if (clips.tic) {
    const t = clips.tic.clone();
    THREE.AnimationUtils.makeClipAdditive(t, 0);
    clips.tic = t;
  }
  MODELS[kind] = { scene: g.scene, clips };
  return true;
}
export const skinnedReady = (kind) => !!MODELS[kind];

const PROXY = new THREE.MeshBasicMaterial();
const _at = new THREE.Vector3();
// hit proxies on bones (bone-local: +Y along the bone). Raycast the proxies, never the skinned mesh.
const HOLLOW_ZONES = [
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

const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 2, 8);
const WAILER_ZONES = [
  ['head', 'head', new THREE.SphereGeometry(0.12, 8, 6), [0, 0.13, 0.02]],
  ['head', 'head', new THREE.SphereGeometry(0.08, 6, 5), [0, 0.03, 0.07]],   // the hanging jaw
  ['chest', 'body', capsule(0.13, 0.18), [0, 0.1, 0]],
  ['spine', 'body', capsule(0.11, 0.1), [0, 0.06, 0]],
  ['hips', 'body', capsule(0.17, 0.55), [0, -0.4, 0]],                        // the skirt
  ['upperarmL', 'body', capsule(0.05, 0.22), [0, 0.14, 0]],
  ['upperarmR', 'body', capsule(0.05, 0.22), [0, 0.14, 0]],
  ['forearmL', 'body', capsule(0.04, 0.2), [0, 0.12, 0]],
  ['forearmR', 'body', capsule(0.04, 0.2), [0, 0.12, 0]],
];
const FOREMAN_ZONES = [
  ['head', 'head', new THREE.SphereGeometry(0.14, 8, 6), [0, 0.12, 0.04]],
  ['head', 'head', new THREE.SphereGeometry(0.14, 8, 6), [0, 0.3, 0.0]],      // the hat
  ['head', 'head', new THREE.SphereGeometry(0.07, 6, 5), [0, 0.05, 0.2]],     // the beak
  ['chest', 'body', capsule(0.2, 0.2), [0, 0.1, 0]],
  ['spine', 'body', capsule(0.19, 0.1), [0, 0.06, 0]],
  ['hips', 'body', capsule(0.22, 0.5), [0, -0.3, 0]],                          // the long coat
  ['upperarmL', 'body', capsule(0.07, 0.2), [0, 0.15, 0]], ['upperarmR', 'body', capsule(0.07, 0.2), [0, 0.15, 0]],
  ['forearmL', 'body', capsule(0.06, 0.2), [0, 0.14, 0]],  ['forearmR', 'body', capsule(0.06, 0.2), [0, 0.14, 0]],
  ['thighL', 'body', capsule(0.09, 0.25), [0, 0.18, 0]],  ['thighR', 'body', capsule(0.09, 0.25), [0, 0.18, 0]],
  ['shinL', 'body', capsule(0.08, 0.3), [0, 0.18, 0]],    ['shinR', 'body', capsule(0.08, 0.3), [0, 0.18, 0]],
  ['handR', 'lamp', new THREE.SphereGeometry(0.17, 8, 6), [0, 0.2, 0]],        // the safety lamp hangs from the right hand
];
const LAMPLIGHTER_ZONES = [
  ['head', 'head', new THREE.SphereGeometry(0.13, 8, 6), [0, 0.1, 0.03]],
  ['chest', 'body', capsule(0.18, 0.2), [0, 0.1, 0]],
  ['spine', 'body', capsule(0.17, 0.1), [0, 0.06, 0]],
  ['hips', 'body', capsule(0.2, 0.5), [0, -0.3, 0]],
  ['upperarmL', 'body', capsule(0.06, 0.2), [0, 0.15, 0]], ['upperarmR', 'body', capsule(0.06, 0.2), [0, 0.15, 0]],
];
const MOTH_ZONES = [
  ['body', 'body', capsule(0.14, 0.1), [0, 0.0, 0]],
  ['abdomen', 'body', capsule(0.1, 0.1), [0, 0.05, 0]],
  ['head', 'body', new THREE.SphereGeometry(0.12, 6, 5), [0, -0.05, 0]],
  ['wingL', 'body', capsule(0.07, 0.2), [0, 0.12, 0]], ['wingR', 'body', capsule(0.07, 0.2), [0, 0.12, 0]],
];
// the crawler: bones run along the body, so zones sit along +Y of each
const limb = (b, r, len) => [b, 'body', capsule(r, len), [0, len / 2, 0]];
const LURKER_ZONES = [
  ['head', 'head', new THREE.SphereGeometry(0.17, 8, 6), [0, 0.13, 0]],
  ['head', 'head', new THREE.SphereGeometry(0.115, 6, 5), [0, 0.26, 0]],      // the snout
  limb('neck', 0.09, 0.18), limb('chest', 0.18, 0.14), limb('spine', 0.2, 0.15), limb('hips', 0.22, 0.18),
  ...['L', 'R'].flatMap((s) => [limb(`upperarm${s}`, 0.06, 0.43), limb(`forearm${s}`, 0.05, 0.47), limb(`hand${s}`, 0.06, 0.18),
    limb(`mid${s}`, 0.05, 0.36), limb(`midtip${s}`, 0.05, 0.17), limb(`thigh${s}`, 0.06, 0.39), limb(`shin${s}`, 0.05, 0.62)]),
];
// gaunt: narrower than tall (the Hollow mesh came out a solid slab). lift: the rig's feet hang below
// its origin, by a different amount in each clip (measured lowest vertex). eyes: [up, forward, apart].
const KINDS = {
  hollow: { zones: HOLLOW_ZONES, gaunt: 0.86, tall: 1.12, eyes: [0.105, 0.075, 0.032], rim: 0.035, rimColor: [0.32, 0.36, 0.42], unlit: [0.4, 0.43, 0.52], restLift: 0.22,
    lift: { shamble: 0.26, lurch: 0.33, idle: 0.26, freeze: 0.24, attack: 0.24, death_fwd: 0.25, death_back: 0, death_head: 0 } },
  // Hollow variants: same rig, own clips and own silhouette (assets/src/hollow_<kind>.py hooks into hollow_build.py)
  grabber: { zones: HOLLOW_ZONES, gaunt: 1.12, tall: 0.92, eyes: [0.105, 0.075, 0.032], rim: 0.16, rimColor: [0.55, 0.5, 0.42], unlit: [0.4, 0.43, 0.52], restLift: 0.22,
    lift: { shamble: 0.26, lurch: 0.33, idle: 0.26, freeze: 0.24, attack: 0.24, rise: 0.24, death_fwd: 0.25, death_back: 0, death_head: 0 } },
  sprinter: { zones: HOLLOW_ZONES, gaunt: 0.8, tall: 1.12, eyes: [0.105, 0.075, 0.032], rim: 0.16, rimColor: [0.6, 0.55, 0.5], unlit: [0.45, 0.47, 0.55], restLift: 0.22,
    lift: { shamble: 0.26, lurch: 0.3, idle: 0.26, freeze: 0.24, attack: 0.24, death_fwd: 0.25, death_back: 0, death_head: 0 } },
  duelist: { zones: HOLLOW_ZONES, gaunt: 0.84, tall: 1.14, eyes: [0.105, 0.075, 0.032], rim: 0.16, rimColor: [0.6, 0.62, 0.7], unlit: [0.45, 0.47, 0.55], restLift: 0.22,
    lift: { shamble: 0.26, lurch: 0.3, idle: 0.26, freeze: 0.26, attack: 0.24, death_fwd: 0.25, death_back: 0, death_head: 0 } },
  wailer: { zones: WAILER_ZONES, gaunt: 1, tall: 1, eyes: [0.135, 0.105, 0.042], rim: 0.16, rimColor: [0.45, 0.58, 0.85], unlit: [0.6, 0.72, 0.95], restLift: 0,
    lift: { idle: 0.015, shamble: 0.03, spit: 0.08, stagger: 0.02, death_fwd: 0.06, death_back: 0.06, death_head: 0.1 } },
  foreman: { zones: FOREMAN_ZONES, gaunt: 1, tall: 1, eyes: [0.13, 0.15, 0.04], rim: 0.12, rimColor: [0.4, 0.45, 0.55], unlit: [0.55, 0.58, 0.66], restLift: 0,
    lift: { idle: 0.02, shamble: 0.065, lurch: 0.05, freeze: 0, lunge: 0.035, attack: 0.11, stagger: 0.035, death_fwd: 0.14, death_back: 0.06, death_head: 0.19 } },
  // the escort: a pale ghost (no eyes), his staff lantern is the only light on him
  lamplighter: { zones: LAMPLIGHTER_ZONES, gaunt: 1, tall: 1, eyes: null, ghost: true, lampAt: [0, -0.83, 0], lampBase: 2, rim: 0.18, rimColor: [0.6, 0.72, 0.95], unlit: [0.8, 0.88, 1], restLift: 0,
    lift: { idle: 0.02, shamble: 0.03, stagger: 0.03, death_fwd: 0.17, death_back: 0.04, death_head: 0.27 } },
  moth: { zones: MOTH_ZONES, gaunt: 1, tall: 1, eyes: [-0.06, 0.05, 0.017], rim: 0.1, rimColor: [0.5, 0.52, 0.58], unlit: [0.6, 0.62, 0.7], restLift: 0,
    lift: { flutter: 0, idle: 0 } },
  snuffer: { zones: MOTH_ZONES, gaunt: 1, tall: 1, eyes: [-0.06, 0.05, 0.017], rim: 0.1, rimColor: [0.5, 0.52, 0.58], unlit: [0.6, 0.62, 0.7], restLift: 0,
    lift: { flutter: 0, idle: 0, snuff: 0 } },
  lurker: { zones: LURKER_ZONES, gaunt: 1, tall: 1, eyes: [0.2, 0.11, 0.085], rim: 0.1, rimColor: [0.42, 0.5, 0.68], unlit: [0.55, 0.62, 0.8], restLift: 0,
    lift: { idle: 0.01, freeze: 0, death_fwd: 0.19, death_back: 0.1, death_head: 0.2 } },
};
const LOOPS = ['idle', 'shamble', 'lurch', 'freeze', 'flutter'];
const lift = (A, dt) => { A.model.position.y += ((A.K.lift[A.cur] ?? A.K.restLift) - A.model.position.y) * Math.min(1, dt * 8); };

/** deps: { eyePair, eyeMat, glow, rand } (rand: seeded 0..1 from the id) */
export function buildSkinned(kind, deps, id) {
  const K = KINDS[kind], MODEL = MODELS[kind];
  const group = new THREE.Group();
  const model = cloneSkinned(MODEL.scene);
  model.scale.set(K.tall * K.gaunt, K.tall, K.tall * K.gaunt);
  group.add(model);
  const rnd = deps.rand;
  // per-actor variation: tint the texture a little, so a crowd is not a row of twins
  const tint = new THREE.Color().setRGB(0.88 + rnd() * 0.14, 0.86 + rnd() * 0.12, 0.84 + rnd() * 0.12);
  const mats = [], skins = [];
  let lampMat = null;
  model.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false; // bind-pose bounds don't follow the clips: culling made them blink near the camera
    o.material = applyRim(o.material.clone(), { color: [...K.rimColor], strength: K.rim * 0.6 }); // cold edge: keeps the outline past the lantern
    o.material.color.multiply(tint);
    o.material.userData.base = o.material.color.clone();
    // textured: the kit's near-black unlit colour would erase every detail, so only dim it and cool it
    o.material.userData.unlit = o.material.color.clone().multiply(new THREE.Color(...K.unlit));
    o.material.roughness = 0.92; o.material.metalness = 0;
    if (K.ghost && !o.name.startsWith('lamp')) { Object.assign(o.material, { transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }); o.material.emissive = new THREE.Color(0.45, 0.55, 0.75); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = 0.5; }
    if ((kind === 'foreman' || kind === 'lamplighter') && o.name.startsWith('lamp')) { lampMat = o.material; o.material.userData.unlit = null; o.material.emissive = new THREE.Color(1, 0.85, 0.6); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = kind === 'foreman' ? 0.9 * FOREMAN_BLOOM : 0.9; } else mats.push(o.material);
    skins.push(o);
  });
  const bone = (n) => model.getObjectByName(n);
  const hits = [];
  for (const [b, zone, geo, at] of K.zones) {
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
  const eyes = head && K.eyes ? deps.eyePair(head, eMat, ...K.eyes) : [];
  // embers must carry at 10-15 m: bigger, brighter glow sprites (actors.js drives the eye mesh scale itself)
  // glow grows with distance: full size up close reads as a red smear over the face
  for (const e of eyes) {
    const gl = e.children[0];
    if (!gl) continue;
    gl.onBeforeRender = (r, sc, camera) => {
      const k = THREE.MathUtils.smoothstep(camera.position.distanceTo(_at.setFromMatrixPosition(gl.matrixWorld)), 3, 10);
      const far = THREE.MathUtils.smoothstep(_at.distanceTo(camera.position), 10, 20);
      gl.scale.setScalar(0.045 + 0.035 * k + 0.035 * far); gl.material.opacity = 0.55 + 0.25 * k + 0.1 * far;
      gl.updateMatrixWorld(); gl.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, gl.matrixWorld);
    };
  }

  // the foreman's safety lamp: a warm light and glow riding his right hand (bone-local, along the hand)
  let lamp = null;
  if ((kind === 'foreman' || kind === 'lamplighter') && bone('handR')) {
    const at = K.lampAt || [0, 0.2, 0];
    const glow = deps.glow(0xffb347); glow.position.set(...at); glow.scale.setScalar(kind === 'foreman' ? 0.16 * FOREMAN_BLOOM * 1.5 : 0.16); glow.material.opacity = kind === 'foreman' ? 0.6 * FOREMAN_BLOOM : 0.6;
    const light = new THREE.PointLight(0xffb347, 2.5, 6, 1.5); light.position.set(...at);
    bone('handR').add(glow, light);
    lamp = { glow, light, mat: lampMat, base: (K.lampBase || 6) * (kind === 'foreman' ? FOREMAN_BLOOM : 1) };
  }
  const mixer = new THREE.AnimationMixer(model);
  const act = {};
  for (const [n, c] of Object.entries(MODEL.clips)) {
    const a = mixer.clipAction(c);
    if (n === 'tic') { a.blendMode = THREE.AdditiveAnimationBlendMode; a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false; }
    else if (!LOOPS.includes(n)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    act[n] = a;
  }
  // the Wailer's tell, read at 30 m: the throat lights up as she draws breath
  let mouth = null;
  if (kind === 'wailer' && head) {
    mouth = deps.glow(0xff5a1e);
    mouth.position.set(0, -0.01, 0.13); mouth.material.opacity = 0; mouth.scale.setScalar(0.01);
    head.add(mouth); mats.push(mouth.material);
  }
  // B9: red eyes for when his lamp is put out (hidden till then), and the arm that holds it up
  let man = null;
  if (kind === 'lamplighter' && head) {
    const red = deps.eyeMat(); red.color.setRGB(6, 0.25, 0.1);
    const turned = deps.eyePair(head, red, 0.105, 0.075, 0.032);
    for (const e of turned) { e.visible = false; e.scale.setScalar(1.6); if (e.children[0]) e.children[0].scale.setScalar(0.09); }
    man = { eyes: turned, arm: bone('upperarmR'), k: 0, base: null };
  }
  const anim = { kind: 'skinned', man, lamp, K, skins, mouth, state: null, model, mixer, act, cur: null, hold: 0, ticT: 2 + rnd() * 4, rnd, limp: rnd() < 0.5 ? 1 : -1,
    // no two alike: own phase in the stride, a personal lean and head cant laid over every clip
    phase: rnd(), chest: bone('chest'), head: bone('head'),
    lean: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.3) * 0.2, (rnd() - 0.5) * 0.15, (rnd() - 0.5) * 0.18)),
    cant: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.4)) };
  // a mirrored limp for half of them: flip the whole model (the clips are left/right asymmetric)
  if (anim.limp < 0) model.scale.x = -K.tall * K.gaunt;
  play(anim, 'idle', 0);
  model.position.y = K.lift.idle ?? K.restLift;
  anim.act.idle.time = rnd() * 4;
  return { group, mats, eyes, eyeMats: [eMat], hits, anim };
}

function play(A, name, fade = 0.25, restart = false) {
  const next = A.act[name];
  if (!next) return;
  if (A.cur === name && !restart) return;
  const prev = A.cur ? A.act[A.cur] : null;
  // a walk clip never jumps: it keeps the stride of the other walk, or its own if still fading out
  const walk = name === 'shamble' || name === 'lurch';
  let at = A.phase * next.getClip().duration; // out of lockstep
  if (walk && (A.cur === 'shamble' || A.cur === 'lurch')) at = (prev.time / prev.getClip().duration) * next.getClip().duration;
  else if (walk && next.isRunning() && next.getEffectiveWeight() > 0) at = next.time;
  next.reset().setEffectiveWeight(1).play();
  if (walk || name === 'idle') next.time = at;
  if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
  A.cur = name;
}

/** Per frame while alive. speed: m/s estimate from actors.js. */
export function animateSkinned(a, enemy, dt) {
  const A = a.anim;
  A.hold = Math.max(0, A.hold - dt);
  const st = enemy.state;
  if (A.state === 'inhale' && st === 'rest' && A.act.spit) { play(A, 'spit', 0.06, true); A.hold = 0.8; } // the breath comes out
  A.state = st;
  if (A.mouth) {
    const w = st === 'inhale' ? enemy.windup || 0 : 0;
    A.mouth.material.opacity = w * (0.45 + 0.15 * Math.sin(w * 40));
    A.mouth.scale.setScalar(0.05 + 0.13 * w * w);
  }
  if (A.hold <= 0 && enemy.type === 'snuffer' && st === 'snuff' && A.act.snuff) play(A, 'snuff', 0.1); // closes over the lantern
  else if (A.hold <= 0 && (enemy.type === 'moth' || enemy.type === 'snuffer')) play(A, 'flutter', 0.1); // a moth never walks: wings always beating
  else if (A.hold <= 0) {
    if (st === 'inhale' && A.act.inhale) { // scrubbed by the wind-up, so a slower unseen one stays in step
      play(A, 'inhale', 0.25);
      A.act.inhale.paused = true;
      A.act.inhale.time = A.act.inhale.getClip().duration * (enemy.windup || 0);
    } else if (st === 'windup' && enemy.type === 'grabber' && A.act.rise) { // hauls itself up as it winds up: the telegraph
      play(A, 'rise', 0.1);
      A.act.rise.paused = true;
      A.act.rise.time = A.act.rise.getClip().duration * (0.35 + 0.6 * (enemy.windup || 0));
    } else if (enemy.type === 'sprinter' && (st === 'shriek' || st === 'leap' || st === 'run')) { // idle = the shrieking crouch, shamble = the run, lurch = the leap
      play(A, st === 'shriek' ? 'idle' : st === 'leap' ? 'lurch' : 'shamble', 0.12);
    } else if (st === 'still') play(A, 'freeze', 0.4); // the standoff: not a twitch until the bell
    else if (st === 'windup') play(A, 'lunge', 0.12);
    else if (st === 'recover') {
      play(A, 'attack', 0.06);
      const at = A.act.attack; // P4 (3): the blow lands, the arm stays out for 0.25 s so the hit has a face
      if (at) { at.paused = (enemy.t || 0) < 0.25; if (at.paused) at.time = at.getClip().duration * 0.45; }
    }
    else if (st === 'stagger') play(A, 'stagger', 0.15);
    else {
      let name = pickGait(A.cur, a.speed); // walking in the light still walks: freeze is for standing lit
      if (enemy.type === 'foreman' && enemy.lampBroken && name === 'shamble') name = 'lurch'; // lamp broken: the rush
      if (name === 'lurch' && !A.act.lurch) name = 'shamble';
      if (name === 'stand') play(A, enemy.lit && A.act.freeze ? 'freeze' : 'idle', 0.4);
      else {
        play(A, name, 0.3);
        A.act[name].timeScale = gaitRate(name, a.speed, a.scale); // so the planted foot doesn't skate
      }
    }
    // the tic: now and then the head snaps to fix on the player
    A.ticT -= dt;
    if (A.ticT <= 0 && A.cur !== 'freeze' && st !== 'still') { A.act.tic.reset().play(); A.ticT = 3 + A.rnd() * 5; }
  }
  // the mixer only writes a bone when its clip value changes, so take our own offsets off first
  restore(A);
  A.mixer.update(dt);
  lift(A, dt);
  if (A.chest) { A.chestBase = (A.chestBase || new THREE.Quaternion()).copy(A.chest.quaternion); A.chest.quaternion.multiply(A.lean); }
  if (A.head) { A.headBase = (A.headBase || new THREE.Quaternion()).copy(A.head.quaternion); A.head.quaternion.multiply(A.cant); }
}

function restore(A) {
  if (A.chest && A.chestBase) A.chest.quaternion.copy(A.chestBase);
  if (A.head && A.headBase) A.head.quaternion.copy(A.headBase);
  if (A.man?.base) A.man.arm.quaternion.copy(A.man.base);
}

const _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _axis = new THREE.Vector3();
const GREY = new THREE.Color(0.16, 0.16, 0.17);
/** B9, after animateSkinned: the lamp held high and warm; out, he is grey with red eyes. */
export function lamplighterLook(a, enemy, dt) {
  const A = a.anim, M = A.man, L = A.lamp;
  if (!M || !L) return;
  const out = enemy.state === 'snuffed', t = a.animT + a.phase;
  const fl = 0.9 + Math.sin(t * 17) * 0.07 + Math.sin(t * 6.3) * 0.04;
  L.light.intensity = out ? 0 : 7 * fl;
  L.glow.material.opacity = out ? 0 : 0.95 * fl;
  L.glow.scale.setScalar(enemy.state === 'gift' ? 0.75 : 0.55);
  if (L.mat) { L.mat.emissiveIntensity = out ? 0 : 1.6; L.mat.color.setScalar(out ? 0.15 : 1); }
  for (const e of M.eyes) e.visible = out;
  if (out) for (const m of a.mats) { m.color.copy(GREY); m.opacity = 0.95; if (m.emissive) m.emissiveIntensity = 0; }
  // the arm: up a little on the road, high and toward the cart as he gives, dropped when the lamp is out
  M.k += ((out ? 0 : enemy.state === 'gift' ? 1.9 : 1.1) - M.k) * Math.min(1, dt * 5);
  if (!M.arm) return;
  a.group.updateMatrixWorld(true);
  _axis.set(1, 0, 0).applyQuaternion(a.group.getWorldQuaternion(_rq));
  M.arm.parent.getWorldQuaternion(_pq);
  M.base = (M.base || new THREE.Quaternion()).copy(M.arm.quaternion);
  M.arm.quaternion.premultiply(_pq).premultiply(_rq.setFromAxisAngle(_axis, -M.k)).premultiply(_pq.invert());
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler();
/** After animateSkinned: head snaps back, or a shoulder is thrown round. k: joltCurve 0..1. */
export function joltSkinned(a, k) {
  const A = a.anim, j = a.jolt;
  if (!j || !k) return;
  if (j.zone === 'head') A.head?.quaternion.multiply(_q.setFromEuler(_e.set(-0.85 * k, 0, 0.35 * k * j.side * A.limp)));
  else A.chest?.quaternion.multiply(_q.setFromEuler(_e.set(-0.45 * k, -0.55 * k * j.side * A.limp, 0)));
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
  play(A, headshot ? 'death_head' : A.rnd() < 0.4 ? 'death_back' : 'death_fwd', 0.05, true);
  A.hold = 99;
  if (A.mouth) A.mouth.material.opacity = 0;
}

const _v = new THREE.Vector3();
// Sets model.y so the lowest skinned vertex sits on the floor (every 3rd vertex; dying actors only, about 1 s).
function groundBody(a) {
  const A = a.anim;
  a.group.updateMatrixWorld(true);
  let low = Infinity;
  for (const m of A.skins) {
    m.skeleton.update();
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, _v).applyMatrix4(m.matrixWorld); if (_v.y < low) low = _v.y; }
  }
  if (low === Infinity) return;
  A.model.position.y += (a.baseY - low) * Math.min(1, 0.5); // eased: no visible snap
}

/** Death: the clip plays, then ash-dark and sink. Returns true when the actor can be removed. */
export function deathSkinned(a, dt, ichor, eyeColor) {
  a.dieT += dt;
  a.anim.mixer.update(dt);
  if (a.dieT < 0.9) groundBody(a); // the lowest vertex rests on the floor, whatever the clip's pose (P4-11)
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
