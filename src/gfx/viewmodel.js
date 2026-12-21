// src/gfx/viewmodel.js — the player's hands: brass oil lantern (left) and revolver (right).
// Camera space: -z forward, +x right, +y up. Everything here is a child of the camera.
import { applyBodyTex } from './bodytex.js';
import * as THREE from 'three';
import { lightRadius, isGuttering } from '../core/player.js';
import { createCasings } from './casings.js';
import { buildLongGun } from './hands.js';
import { handFollow } from '../play/hand_follow.js';

// ASSUMPTION: core/player.js exposes isGuttering(player) -> boolean (true while the flame
// is sputtering for low oil). If it takes (player, t) instead, the extra arg is ignored harmlessly.

const DEG = Math.PI / 180;
const RECOIL_UP = 12 * DEG;      // 'shot' kick
const RECOIL_BACK = 0.05;        // metres
const RECOIL_TIME = 0.12;        // seconds to recover
const FLASH_TIME = 0.040;        // muzzle flash sprite, 40 ms
const FLASH_LIGHT_TIME = 0.050;  // muzzle flash point light, 50 ms
const DUCK_DROP = 0.15;          // hands drop when ducking
const DUCK_TILT = 35 * DEG;      // revolver rolls inward (reload pose)
const FLARE_LIFT = 0.08;         // lantern lift on flare
const FLARE_TIME = 0.4;

const COL = {
  iron: 0x2a2f36,
  rust: 0x5a3a26,
  brass: 0xb08d57,
  glove: 0x2a2420,
  steel: 0x1f2226,
  wood: 0x4a2e1c,
  glass: 0xffcf8f,
  flame: 0xffb347,
  lampLight: 0xffb27a,
  flash: 0xffd28a,
  flashLight: 0xffb060
};

function std(color, opts) {
  return new THREE.MeshStandardMaterial(Object.assign({
    color, roughness: 0.85, metalness: 0.0, flatShading: true
  }, opts || {}));
}

// Every viewmodel mesh: drawn on top, never culled, tagged so picking can ignore it.
function mark(obj) {
  obj.traverse(function (o) {
    o.renderOrder = 10;
    o.frustumCulled = false;
    o.userData.viewmodel = true;
    if (o.isMesh) {
      // depthTest stays normal (default true); only additive/transparent bits skip depth writes.
      if (o.material && (o.material.transparent || o.material.blending === THREE.AdditiveBlending)) {
        o.material.depthWrite = false;
      }
    }
  });
  return obj;
}

function part(geo, mat, x, y, z) {
  const m = new THREE.Mesh(geo, mat);
  if (x !== undefined) m.position.set(x || 0, y || 0, z || 0);
  return m;
}

function capsule(r, len, mat) {
  return new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 6), mat);
}

export function createViewmodel(camera) {
  // ---------------------------------------------------------------- root
  const root = new THREE.Group();
  root.name = 'viewmodel';
  camera.add(root);

  const disposables = [];
  function keep(x) { disposables.push(x); return x; }

  const matIron = keep(std(COL.iron, { metalness: 0.6, roughness: 0.7 }));
  const matRust = keep(std(COL.rust, { metalness: 0.6, roughness: 0.8 }));
  const matBrass = keep(std(COL.brass, { metalness: 0.7, roughness: 0.45 }));
  const matGlove = keep(applyBodyTex(std(COL.glove, { roughness: 1.0 }), 'cloth')); // object space: it cannot swim as you aim
  const matSteel = keep(std(COL.steel, { metalness: 0.8, roughness: 0.55 }));
  const matWood = keep(std(COL.wood, { roughness: 0.95 }));
  const matGlass = keep(new THREE.MeshStandardMaterial({
    color: 0x9a7040, transparent: true, opacity: 0.1, roughness: 0.25,
    metalness: 0.0, side: THREE.DoubleSide, depthWrite: false
  }));
  const matEmpty = keep(std(0x14161a, { metalness: 0.4, roughness: 0.9 }));

  // ---------------------------------------------------------------- left hand: lantern
  const lantern = new THREE.Group();
  lantern.position.set(-0.22, -0.13, -0.42); lantern.scale.setScalar(0.85); // claude: flame (the health) must be on screen
  root.add(lantern);

  // base + cap
  lantern.add(part(keep(new THREE.CylinderGeometry(0.058, 0.062, 0.022, 10)), matIron, 0, -0.078, 0));
  lantern.add(part(keep(new THREE.CylinderGeometry(0.05, 0.056, 0.012, 10)), matBrass, 0, -0.062, 0));
  const cap = part(keep(new THREE.ConeGeometry(0.062, 0.05, 10)), matIron, 0, 0.082, 0);
  lantern.add(cap);
  lantern.add(part(keep(new THREE.CylinderGeometry(0.052, 0.052, 0.012, 10)), matBrass, 0, 0.058, 0));
  lantern.add(part(keep(new THREE.SphereGeometry(0.012, 6, 4)), matBrass, 0, 0.108, 0));

  // four thin vertical bars
  const barGeo = keep(new THREE.CylinderGeometry(0.0045, 0.0045, 0.132, 5));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    lantern.add(part(barGeo, matRust, Math.cos(a) * 0.049, 0, Math.sin(a) * 0.049));
  }

  // glass chimney
  const glass = part(keep(new THREE.CylinderGeometry(0.044, 0.046, 0.112, 12, 1, true)), matGlass, 0, 0.0, 0);
  lantern.add(glass);
  lantern.add(part(keep(new THREE.TorusGeometry(0.045, 0.004, 4, 12)), matBrass, 0, 0.055, 0))
    .rotation.x = Math.PI / 2;
  lantern.add(part(keep(new THREE.TorusGeometry(0.047, 0.004, 4, 12)), matBrass, 0, -0.055, 0))
    .rotation.x = Math.PI / 2;

  // wick cup
  lantern.add(part(keep(new THREE.CylinderGeometry(0.016, 0.02, 0.014, 8)), matBrass, 0, -0.048, 0));

  // bail handle (half torus) arcing over the cap
  const bail = part(keep(new THREE.TorusGeometry(0.056, 0.005, 4, 12, Math.PI)), matBrass, 0, 0.062, 0); // claude: brass, not rust
  bail.rotation.y = Math.PI / 2;
  lantern.add(bail);

  // gloved left hand gripping the bail + forearm out of frame
  const handL = new THREE.Group();
  handL.position.set(-0.012, 0.075, 0.004);
  lantern.add(handL);
  const palm = part(keep(new THREE.BoxGeometry(0.052, 0.05, 0.036)), matGlove, 0, 0, 0);
  palm.rotation.z = 0.25;
  handL.add(palm);
  for (let i = 0; i < 3; i++) {
    const f = capsule(0.009, 0.026, matGlove);
    f.position.set(0.012 - i * 0.014, -0.026, -0.016);
    f.rotation.x = 1.35;
    handL.add(f);
  }
  const thumb = capsule(0.01, 0.022, matGlove);
  thumb.position.set(-0.026, -0.012, 0.012);
  thumb.rotation.z = -0.7;
  handL.add(thumb);
  const forearm = capsule(0.036, 0.16, matGlove);
  forearm.position.set(-0.05, -0.13, 0.05);
  forearm.rotation.set(0.35, 0.0, 0.42);
  lantern.add(forearm);

  // flame: cone + sphere, unlit basic material pushed above 1.0 so it blooms
  const matFlame = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  matFlame.color.setRGB(1.2, 0.8, 0.3); // #ffb347 scaled for bloom
  const flame = new THREE.Group();
  flame.position.set(0, -0.036, 0);
  lantern.add(flame);
  const flameCore = part(keep(new THREE.SphereGeometry(0.011, 8, 6)), matFlame, 0, 0.004, 0);
  const flameTip = part(keep(new THREE.ConeGeometry(0.011, 1, 8)), matFlame, 0, 0.02, 0);
  flame.add(flameCore, flameTip);

  // lantern light, parented to the flame
  const lanternLight = new THREE.PointLight(COL.lampLight, 0, 1, 2);
  lanternLight.castShadow = false;
  lanternLight.position.set(0, 0.012, 0);
  flame.add(lanternLight);

  // ---------------------------------------------------------------- right hand: revolver
  const gun = new THREE.Group();
  gun.position.set(0.2, -0.17, -0.46); gun.scale.setScalar(1.35); // claude: bigger and higher so it reads
  root.add(gun);

  // barrel: cylinder along -z, muzzle at ~0.60 m from the camera
  const barrel = part(keep(new THREE.CylinderGeometry(0.013, 0.014, 0.2, 8)), matSteel, 0, 0.012, -0.1);
  barrel.rotation.x = Math.PI / 2;
  gun.add(barrel);
  const rib = part(keep(new THREE.BoxGeometry(0.006, 0.006, 0.19)), matSteel, 0, 0.026, -0.1);
  gun.add(rib);
  const foreSight = part(keep(new THREE.BoxGeometry(0.004, 0.008, 0.006)), matBrass, 0, 0.032, -0.19);
  gun.add(foreSight);

  // frame
  gun.add(part(keep(new THREE.BoxGeometry(0.026, 0.05, 0.07)), matSteel, 0, 0.0, -0.005));
  gun.add(part(keep(new THREE.BoxGeometry(0.03, 0.012, 0.05)), matRust, 0, -0.024, -0.02));

  // drum: pivot so it can spin about its own axis
  const drumPivot = new THREE.Group();
  drumPivot.position.set(0, 0.012, -0.028);
  drumPivot.rotation.x = Math.PI / 2;
  gun.add(drumPivot);
  const drum = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.028, 0.028, 0.052, 10)), matSteel);
  drumPivot.add(drum);
  const chamberGeo = keep(new THREE.CircleGeometry(0.007, 8));
  const chambers = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    // local +y of the drum is its axis; chambers sit on the front face, orbiting as it spins
    const c = part(chamberGeo, matBrass, Math.cos(a) * 0.017, -0.027, Math.sin(a) * 0.017);
    c.rotation.x = Math.PI / 2;
    drum.add(c);
    chambers.push(c);
  }

  // hammer (snaps on dryFire)
  const hammer = new THREE.Group();
  hammer.position.set(0, 0.03, 0.026);
  gun.add(hammer);
  const hammerBody = part(keep(new THREE.BoxGeometry(0.012, 0.026, 0.01)), matSteel, 0, 0.01, 0);
  hammer.add(hammerBody);
  const hammerSpur = part(keep(new THREE.BoxGeometry(0.014, 0.008, 0.016)), matRust, 0, 0.024, 0.004);
  hammer.add(hammerSpur);

  // wooden grip
  const grip = part(keep(new THREE.BoxGeometry(0.028, 0.085, 0.04)), matWood, 0, -0.055, 0.05);
  grip.rotation.x = -0.35;
  gun.add(grip);
  const gripCap = part(keep(new THREE.BoxGeometry(0.03, 0.012, 0.042)), matBrass, 0, -0.096, 0.062);
  gripCap.rotation.x = -0.35;
  gun.add(gripCap);

  // trigger guard + trigger
  const guard = part(keep(new THREE.TorusGeometry(0.018, 0.004, 4, 10, Math.PI * 1.2)), matSteel, 0, -0.03, 0.006);
  guard.rotation.y = Math.PI / 2;
  guard.rotation.z = -0.4;
  gun.add(guard);
  const trigger = part(keep(new THREE.BoxGeometry(0.006, 0.018, 0.006)), matBrass, 0, -0.026, 0.004);
  gun.add(trigger);

  // gloved right hand around the grip
  const handR = new THREE.Group();
  handR.position.set(0.0, -0.055, 0.052);
  gun.add(handR);
  const palmR = part(keep(new THREE.BoxGeometry(0.05, 0.062, 0.042)), matGlove, 0.006, 0, 0.006);
  palmR.rotation.x = -0.3;
  handR.add(palmR);
  for (let i = 0; i < 3; i++) {
    const f = capsule(0.0095, 0.024, matGlove);
    f.position.set(-0.018, 0.018 - i * 0.017, -0.014);
    f.rotation.set(0.2, 0.0, 1.3);
    handR.add(f);
  }
  const thumbR = capsule(0.01, 0.024, matGlove);
  thumbR.position.set(0.024, 0.026, -0.004);
  thumbR.rotation.set(0.3, 0.0, -0.9);
  handR.add(thumbR);
  const triggerFinger = capsule(0.009, 0.03, matGlove);
  triggerFinger.position.set(-0.006, -0.012, -0.03);
  triggerFinger.rotation.x = 1.1;
  handR.add(triggerFinger);
  const forearmR = capsule(0.036, 0.16, matGlove);
  forearmR.position.set(0.05, -0.11, 0.09);
  forearmR.rotation.set(0.45, 0.0, -0.4);
  gun.add(forearmR);

  // muzzle flash: crossed additive planes at the muzzle, soft-edged so they read as fire, not cards
  const n = 32, glow = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / (n / 2);
    const a = Math.round(255 * Math.max(0, 1 - r) ** 1.6);
    glow.set([a, a, a, 255], (y * n + x) * 4);
  }
  const glowTex = keep(new THREE.DataTexture(glow, n, n));
  glowTex.needsUpdate = true;
  const matFlash = keep(new THREE.MeshBasicMaterial({
    alphaMap: glowTex,
    color: COL.flash, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
    toneMapped: false, side: THREE.DoubleSide, depthWrite: false
  }));
  const flash = new THREE.Group();
  flash.position.set(0, 0.012, -0.215);
  flash.visible = false;
  gun.add(flash);
  const planeGeo = keep(new THREE.PlaneGeometry(0.19, 0.19));
  const p1 = part(planeGeo, matFlash, 0, 0, 0);
  const p2 = part(planeGeo, matFlash, 0, 0, 0);
  p2.rotation.z = Math.PI / 4;
  const p3 = part(planeGeo, matFlash, 0, 0, 0);
  p3.rotation.z = -Math.PI / 4;
  flash.add(p1, p2, p3);
  const flashLight = new THREE.PointLight(COL.flashLight, 0, 12, 2);
  flashLight.castShadow = false;
  flashLight.position.set(0, 0.012, -0.24);
  // always visible, dark at rest: toggling visible changes the light count and recompiles every hand material
  gun.add(flashLight);

  // muzzle smoke: three reused puffs in camera space, so they hang in the air while the gun drops back.
  // Always visible (opacity 0 at rest) so their shader is compiled with everything else.
  const smoke = [0, 1, 2].map(() => {
    const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ alphaMap: glowTex, color: 0x8d8a84, transparent: true, opacity: 0, depthWrite: false })));
    s.scale.setScalar(0.001);
    root.add(s);
    return { s, age: 1, vx: 0, big: 1 };
  });
  let smokeNext = 0, loaded = true, lastAmmo = 6;
  const muzzle = new THREE.Vector3();

  mark(root);
  // glass must not write depth, otherwise it can occlude the flame behind it
  glass.renderOrder = 9;
  flash.traverse(function (o) { o.renderOrder = 11; });

  // ---------------------------------------------------------------- state
  let t = 0;
  let recoil = 0;         // 1 -> 0 over RECOIL_TIME
  let heavy = 1;
  let flashT = 0;
  let calmFlash = false, calmMotion = false;
  const setCalm = (f, m) => { calmFlash = !!f; calmMotion = !!m; };
  let flashLightT = 0;
  let flareT = 0;
  let jolt = 0;           // playerHit
  let drySnap = 0;        // hammer snap
  let drumSpin = 0;
  const casings = createCasings(root, matBrass);
  const port = new THREE.Vector3();
  let ejected = false;    // spent cases leave once per duck
  let sputterHold = 0;    // >0 while the flame is dipped to near nothing
  let sputterWait = 0.2;  // time until the next dip
  const base = {
    lantern: lantern.position.clone(),
    gun: gun.position.clone()
  };
  // lantern hand (0 left, 1 right) mirrors both hands; the lantern swings aside when you aim into its corner
  let side = 1, swing = 0;
  const lampScale = lantern.scale.x, gunScale = gun.scale.x;
  function setHand(right) {
    side = right ? -1 : 1;
    lantern.scale.x = lampScale * side; gun.scale.x = gunScale * side;
    base.lantern.x = -Math.abs(base.lantern.x) * side; base.gun.x = Math.abs(base.gun.x) * side;
  }
  // camera angular lag: the gun trails the camera sway a touch
  const prevQ = new THREE.Quaternion();
  const curQ = new THREE.Quaternion();
  const dQ = new THREE.Quaternion();
  const lagEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  let lagYaw = 0;
  let lagPitch = 0;
  camera.getWorldQuaternion(prevQ);

  function flickerNoise(x) {
    return 0.84
      + 0.09 * Math.sin(x * 23.1)
      + 0.05 * Math.sin(x * 37.7 + 1.3)
      + 0.04 * Math.sin(x * 11.3 + 2.7);
  }

  // ---------------------------------------------------------------- events
  function onEvent(ev, game) {
    if (!ev) return;
    switch (ev.type) {
      case 'shot':
        recoil = 1;
        heavy = loaded ? 1.4 : 1; // the first shot after a reload kicks and smokes harder
        loaded = false;
        flash.getWorldPosition(muzzle);
        root.worldToLocal(muzzle);
        const puff = smoke[smokeNext = (smokeNext + 1) % smoke.length];
        puff.s.position.copy(muzzle); puff.age = 0; puff.big = heavy; puff.vx = (Math.random() - 0.5) * 0.06;
        flashT = FLASH_TIME;
        flashLightT = FLASH_LIGHT_TIME;
        flash.visible = true;
        flash.rotation.z = Math.random() * Math.PI;
        const s = (0.8 + Math.random() * 0.5) * (ev.buck ? 1.7 : 1) * heavy;
        flash.scale.setScalar(s * (calmFlash ? 0.45 : 1));
        break;
      case 'dryFire':
        drySnap = 1;
        jolt = Math.max(jolt, 0.25);
        break;
      case 'playerHit':
        jolt = 1;
        break;
      case 'flare':
        flareT = FLARE_TIME;
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- update
  let aimYaw = 0, aimPitch = 0;
  const eased = { x: 0, y: 0 }; // the crosshair, smoothed, for the arms
  function update(dt, game, ndc) {
    t += dt;
    // point the barrel along the camera ray through the crosshair (aimed at a spot 25 m out)
    const k = 1 - Math.exp(-dt * 18);
    if (ndc) { eased.x += (ndc.x - eased.x) * k; eased.y += (ndc.y - eased.y) * k; }
    const follow = handFollow(eased, calmMotion);
    if (ndc) {
      const ty = Math.tan(camera.fov * DEG / 2), tz = 25;
      const dx = ndc.x * ty * camera.aspect * tz - base.gun.x - follow.gun.x, dy = ndc.y * ty * tz - base.gun.y - follow.gun.y, dz = -tz - base.gun.z;
      aimYaw += (Math.atan2(-dx, -dz) - aimYaw) * k;
      aimPitch += (Math.atan2(dy, Math.hypot(dx, dz)) - aimPitch) * k;
    }
    const player = (game && game.player) || null;
    const oil = player ? Math.max(0, Math.min(100, player.oil || 0)) : 0;
    const duck = player ? Math.max(0, Math.min(1, player.duck || 0)) : 0;
    const ammo = player ? Math.max(0, Math.min(6, player.ammo | 0)) : 0;
    const riding = !!(game && game.phase === 'riding');

    // timers
    if (recoil > 0) recoil = Math.max(0, recoil - dt / RECOIL_TIME);
    if (flareT > 0) flareT = Math.max(0, flareT - dt);
    if (jolt > 0) jolt = Math.max(0, jolt - dt * 4.5);
    if (drySnap > 0) drySnap = Math.max(0, drySnap - dt * 6);
    if (flashT > 0) {
      flashT -= dt;
      if (flashT <= 0) flash.visible = false;
    }
    if (flashLightT > 0) {
      flashLightT -= dt;
      if (flashLightT <= 0) flashLight.intensity = 0;
    }

    // ---- flame: height tracks oil, flickers, sputters when guttering
    const guttering = !!(player && isGuttering && isGuttering(player));
    let dip = 1;
    if (guttering && oil > 0) {
      sputterWait -= dt;
      if (sputterHold > 0) {
        sputterHold -= dt;
        if (sputterHold <= 0) sputterWait = 0.12 + Math.random() * 0.45;
      } else if (sputterWait <= 0) {
        sputterHold = 0.05 + Math.random() * 0.07; // 50-120 ms dip
      }
      if (sputterHold > 0) dip = 0.06;
    } else {
      sputterHold = 0;
      sputterWait = 0.2;
    }

    const flick = Math.max(0, flickerNoise(t)) * dip;
    const height = (0.04 + 0.05 * (oil / 100)) * (0.85 + 0.15 * flick);
    const alive = oil > 0;
    flame.visible = alive && !player?.shut;
    if (alive) {
      flameTip.scale.set(0.8 + 0.35 * flick, Math.max(0.001, height), 0.8 + 0.35 * flick);
      flameTip.position.y = height * 0.5;
      flameCore.scale.setScalar(0.7 + 0.5 * flick);
      flame.position.x = Math.sin(t * 7.3) * 0.0015;
      flame.position.z = Math.cos(t * 6.1) * 0.0015;
    }

    // ---- lantern light: reaches the edge of lightRadius
    const radius = player ? lightRadius(player) : 0;
    const dist = Math.max(0.001, radius * 1.3);
    lanternLight.distance = dist;
    lanternLight.decay = 0.8; // claude: flatter falloff: less blow-out at arm's length
    let inten = 26 * flick; // claude: linear decay (set below) so the light reaches the radius edge
    if (flareT > 0) inten *= calmFlash ? 1.3 : 2.5; // no-flash: the flare lifts the lantern by 20% of the usual rise
    if (!alive || player?.shut || player?.snuffed) inten = 0; // hooded
    lanternLight.intensity = inten;
    lanternLight.visible = true; // never hide it: the only shadow light, hiding it recompiled 34 shaders (P1); intensity 0 is dark enough

    if (ammo > lastAmmo) loaded = true;
    lastAmmo = ammo;
    for (const p of smoke) {
      if (p.age >= 1) { p.s.material.opacity = 0; continue; }
      p.age = Math.min(1, p.age + dt / 0.7);
      p.s.position.x += p.vx * dt; p.s.position.y += 0.12 * dt;
      p.s.scale.setScalar((0.03 + 0.11 * p.age) * p.big);
      p.s.material.opacity = 0.4 * (1 - p.age) * Math.min(1, p.age * 6);
    }

    // ---- spent cases tip out as the reload starts
    if (duck <= 0.3) ejected = false;
    else if (!ejected && ammo < 6) {
      casings.eject(6 - ammo, port.copy(gun.position));
      ejected = true;
    }
    casings.update(dt);

    // ---- drum: spins while ducked with rounds to spare
    if (duck > 0.5 && ammo < 6) {
      drumSpin += dt * 9.0;
      drum.rotation.y = drumSpin;
    } else {
      // settle to the nearest chamber so the pose reads
      const step = Math.PI * 2 / 6;
      const target = Math.round(drum.rotation.y / step) * step;
      drum.rotation.y += (target - drum.rotation.y) * Math.min(1, dt * 8);
    }
    for (let i = 0; i < 6; i++) {
      chambers[i].material = i < ammo ? matBrass : matEmpty;
    }

    // ---- idle breathing sway
    const breathe = Math.sin(t * 1.1) * 0.006 + Math.sin(t * 0.47 + 1.2) * 0.004;
    const breatheX = Math.sin(t * 0.83 + 0.6) * 0.005;

    // ---- cart rattle while riding
    let rattleY = 0, rattleX = 0, rattleR = 0;
    if (riding && !calmMotion) {
      rattleY = (Math.sin(t * 91.0) * 0.5 + Math.sin(t * 137.0 + 2.1) * 0.35 + Math.sin(t * 53.0) * 0.15) * 0.0022;
      rattleX = (Math.sin(t * 113.0 + 0.7) * 0.5 + Math.sin(t * 67.0 + 3.3) * 0.3) * 0.0016;
      rattleR = Math.sin(t * 79.0 + 1.1) * 0.012;
    }

    // ---- recoil / jolt / dry fire
    const kick = recoil * recoil * heavy; // ease out
    const joltAmt = jolt * jolt;

    // ---- flare lift
    const flareLift = flareT > 0 ? FLARE_LIFT * Math.sin((1 - flareT / FLARE_TIME) * Math.PI) : 0;

    // ---- camera angular lag (small extra trail behind main.js sway)
    camera.getWorldQuaternion(curQ);
    dQ.copy(prevQ).invert().premultiply(curQ);
    lagEuler.setFromQuaternion(dQ, 'YXZ');
    prevQ.copy(curQ);
    const lagK = Math.min(1, dt * 12);
    lagYaw += (THREE.MathUtils.clamp(lagEuler.y, -0.05, 0.05) - lagYaw) * lagK;
    lagPitch += (THREE.MathUtils.clamp(lagEuler.x, -0.05, 0.05) - lagPitch) * lagK;

    // ---- apply: left hand (no follow while swung aside: the flame must stay on screen)
    const inCorner = ndc && ndc.x * side < -0.3 && ndc.y < -0.2;
    swing = Math.max(0, Math.min(1, swing + (inCorner ? dt : -dt) / 0.2));
    const ease = swing * swing * (3 - 2 * swing);
    lantern.position.set(
      base.lantern.x + follow.lamp.x * (1 - ease) + breatheX + rattleX - joltAmt * 0.012 - side * 0.13 * ease,
      base.lantern.y + follow.lamp.y * (1 - ease) + breathe + rattleY - DUCK_DROP * duck + flareLift - joltAmt * 0.02 - 0.1 * ease,
      base.lantern.z + flareLift * 0.1
    );
    lantern.rotation.set(
      follow.lamp.pitch - lagPitch * 0.6 + duck * 0.1 + rattleR * 0.5,
      follow.lamp.yaw - lagYaw * 0.6,
      Math.sin(t * 0.9) * 0.02 + rattleR
    );

    // ---- apply: right hand
    gun.position.set(
      base.gun.x + follow.gun.x + breatheX * 0.8 - joltAmt * 0.01,
      base.gun.y + follow.gun.y + breathe * 0.9 + rattleY - DUCK_DROP * duck + kick * 0.006 - joltAmt * 0.022,
      base.gun.z + kick * RECOIL_BACK
    );
    gun.rotation.set(
      aimPitch + kick * RECOIL_UP + lagPitch * 0.9 + duck * 0.18 + rattleR * 0.4,
      aimYaw - lagYaw * 0.9,
      DUCK_TILT * duck * side - lagYaw * 0.3 + Math.sin(t * 1.05 + 2.0) * 0.015 + rattleR * 0.6
    );
    hammer.rotation.x = drySnap * 0.9 - kick * 0.5;
    trigger.position.z = 0.004 + kick * 0.004;

    // muzzle flash light
    if (flashLightT > 0) {
      const f = Math.max(0, flashLightT / FLASH_LIGHT_TIME);
      flashLight.intensity = (calmFlash ? 6 : 30) * f;
      matFlash.opacity = 0.35 + 0.65 * f;
    }
  }

  update(0, { player: { oil: 60, ammo: 6, duck: 0, flare: 0 }, phase: 'stop' });

  // claude: swap in the Blender-built revolver (assets/src/revolver.py) when it loads; keep the glove,
  // forearm and muzzle flash, hide the procedural gun parts. The model's CYLINDER spins with the drum.
  let modelCyl = null, modelRoot = null;
  // long guns: scattergun (twin barrels, forend) and lever rifle (one barrel, loop lever), both on the revolver's hand
  const longGun = (kind) => { const g = buildLongGun(kind, { glove: matGlove, steel: matSteel, wood: matWood, sleeve: matGlove }); g.visible = false; g.traverse((o) => { if (o.isMesh) keep(o.geometry); }); gun.add(g); return g; }; // F5: hands.js
  const longs = { scattergun: longGun('scattergun'), lever: longGun('lever') };
  const revParts = []; let shownWeapon = 'revolver';
  let thrown = null; // B3: the empty gun drops out of the hand
  function toss(dt) {
    if (!thrown) return;
    thrown.t += dt;
    thrown.g.position.y -= dt * thrown.t * 1.6; thrown.g.position.x -= dt * 0.55; thrown.g.rotation.z += dt * 4; // across the view, spinning
    if (thrown.t > 0.6) { gun.remove(thrown.g); thrown = null; }
  }
  function showWeapon(w) {
    if (w === shownWeapon) return;
    if (w === 'revolver' && longs[shownWeapon] && !thrown) {
      const g = longs[shownWeapon].clone(); g.visible = true; gun.add(g); thrown = { g, t: 0 };
    }
    shownWeapon = w;
    if (!revParts.length) { const keepParts = new Set([handR, forearmR, flash, flashLight, longs.scattergun, longs.lever]); for (const c of gun.children) if (!keepParts.has(c)) revParts.push(c); }
    const parts = modelRoot ? [modelRoot] : revParts;
    for (const c of revParts) c.visible = false;
    for (const c of parts) c.visible = w === 'revolver';
    longs.scattergun.visible = w === 'scattergun'; longs.lever.visible = w === 'lever';
  }
  import('three/addons/loaders/GLTFLoader.js')
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync('assets/models/revolver.glb'))
    .then((g) => {
      const model = g.scene;
      model.rotation.y = Math.PI;            // barrel was -Y in Blender (+Z in glTF); camera looks down -Z
      model.position.set(0, -0.012, 0.03);
      model.scale.setScalar(0.92);
      model.traverse((o) => { if (o.isMesh) { o.renderOrder = 10; o.frustumCulled = false; o.castShadow = false; } });
      model.traverse((o) => { // the grip read as a flat orange block under the lantern: darker, with grain
        if (o.material?.name !== 'WOOD' || o.material.userData.worn) return;
        o.material.userData.worn = true;
        o.material.color.set(0x2e231b);
        applyBodyTex(o.material, 'cloth');
      });
      const keepParts = new Set([handR, forearmR, flash, flashLight]);
      for (const c of [...gun.children]) if (!keepParts.has(c)) c.visible = false;
      gun.add(model); modelRoot = model; if (shownWeapon !== 'revolver') model.visible = false;
      modelCyl = model.getObjectByName('CYLINDER');
      if (modelCyl) { // claude: recentre so it spins on its own axis (its pivot was off-axis)
        const meshes = [];
        modelCyl.traverse((o) => { if (o.isMesh) meshes.push(o); });
        const box = new THREE.Box3();
        for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox.clone().applyMatrix4(m === modelCyl ? new THREE.Matrix4() : m.matrix)); }
        const c = box.getCenter(new THREE.Vector3());
        for (const m of meshes) m.geometry.translate(-c.x, -c.y, -c.z);
        modelCyl.position.add(c.applyQuaternion(modelCyl.quaternion).multiply(modelCyl.scale));
      }
    })
    .catch(() => {});
  const baseUpdate = update;
  function updateWithModel(dt, game, ndc) {
    baseUpdate(dt, game, ndc);
    showWeapon(game?.player?.weapon || 'revolver');
    toss(dt);
    if (modelCyl) modelCyl.rotation.z = drum.rotation.y; // Blender Y (cylinder axis) becomes glTF Z
  }

  // P4-9: Blender-built gloved hands (assets/src/view_hands.py) replace the primitive palms, fingers and forearms
  const matSleeve = keep(applyBodyTex(std(0x4a3b2e, { roughness: 1.0 }), 'cloth'));
  const matLeather = keep(applyBodyTex(std(0x5a4332, { roughness: 1.0 }), 'leather')); // bare worn skin (Q2)
  const handModels = [];
  const fitHand = (file, holder, oldKids, pos, rot) => import('three/addons/loaders/GLTFLoader.js')
    .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(file))
    .then((g) => {
      const model = g.scene;
      model.position.set(...pos);
      if (rot) model.rotation.set(...rot);
      if (file.includes('hand_l')) model.scale.setScalar(1.3); // small on screen: bigger so the fingers read
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.renderOrder = 10; o.frustumCulled = false; o.castShadow = false;
        const n = o.material?.name;
        if (n === 'GLOVE') o.material = matLeather; else if (n === 'SLEEVE') o.material = matSleeve;
        else if (n === 'BRASS') o.material = matBrass;
      });
      for (const k of oldKids) k.visible = false;
      holder.add(model);
      handModels.push(model);
    })
    .catch(() => {});
  fitHand('assets/models/view_hand_l.glb', handL, [palm, thumb, ...handL.children.filter((c) => c !== palm && c !== thumb), forearm], [0.012, 0.043, -0.004]);
  fitHand('assets/models/view_hand_r.glb', handR, [palmR, thumbR, triggerFinger, forearmR, ...handR.children.filter((c) => c.isMesh)], [0, -0.01, 0.008], [-0.534, 0, 0]); // the grip leans back 30 degrees

  // loading: draw the flash once so its shader is ready before the first shot
  const warm = (on) => { flash.visible = on; };
  return { update: updateWithModel, onEvent, lanternLight, setHand, setCalm, warm };
}
