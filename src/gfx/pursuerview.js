import * as THREE from 'three';
import { sampleRail } from '../core/rail.js';
import { GATE, gateTime } from '../core/dropgate.js';

// The Pursuer's stand-in body: a dark bulk the width of the tunnel and four ember eyes, behind the cart.
// Reads game.pursuer and game.rail, owns only its meshes. Eyes are shootable (zone = eye index), the bulk is zone 'body'.
export const EYE_OFFSETS = [[-1.4, 2.4], [-0.45, 3.0], [0.45, 3.0], [1.4, 2.4]];

export function createPursuerView(scene) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const bulkMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 1, emissive: 0x08090a });
  const bulk = new THREE.Mesh(new THREE.BoxGeometry(4.8, 4.4, 3), bulkMat);
  bulk.position.set(0, 2.2, 0);
  bulk.userData.hit = { kind: 'pursuer', id: 'pursuer', zone: 'body' };
  const hump = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), bulkMat);
  hump.position.set(0, 3.6, -0.4); hump.scale.set(1, 0.8, 0.9);
  hump.userData.hit = { kind: 'pursuer', id: 'pursuer', zone: 'body' };
  group.add(bulk, hump);
  const openMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false });
  const shutMat = new THREE.MeshBasicMaterial({ color: 0x3a1a10 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const eyeGeo = new THREE.SphereGeometry(0.42, 10, 8), ringGeo = new THREE.RingGeometry(0.55, 0.6, 24);
  let eyes = EYE_OFFSETS.map(([x, y], i) => {
    const m = new THREE.Mesh(eyeGeo, openMat);
    m.position.set(x, y, 1.6);
    m.userData.hit = { kind: 'pursuer', id: 'pursuer', zone: i };
    const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.z = 0.1; m.add(ring); m.userData.ring = ring;
    group.add(m);
    return m;
  });
  // the real body (assets/models/pursuer.glb, assets/src/pursuer_build.py): replaces the stand-in bulk and eyes once loaded
  let mixer = null, acts = null, lastShut = 0, lastBites = 0, once = null;
  const bodyHit = { kind: 'pursuer', id: 'pursuer', zone: 'body' };
  const bodyMeshes = [];
  (async () => {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const gl = await new GLTFLoader().loadAsync('assets/models/pursuer.glb');
      const model = gl.scene, found = [];
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        const m = /^eye(\d)$/.exec(o.name);
        if (m) { o.material = openMat; o.userData.hit = { kind: 'pursuer', id: 'pursuer', zone: +m[1] }; const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.z = -0.1; ring.rotation.y = Math.PI; o.add(ring); o.userData.ring = ring; found[+m[1]] = o; }
        else { o.userData.hit = bodyHit; bodyMeshes.push(o); }
      });
      if (found.length !== 4 || found.some((x) => !x)) return; // keep the stand-in
      bulk.visible = hump.visible = false; eyes.forEach((e) => { e.visible = false; });
      eyes = found; group.add(model);
      mixer = new THREE.AnimationMixer(model); acts = {};
      for (const c of gl.animations) acts[c.name] = mixer.clipAction(c);
      acts.drag?.play();
      mixer.addEventListener('finished', () => { if (once) { once.fadeOut(0.15); acts.drag?.reset().fadeIn(0.15).play(); once = null; } });
    } catch (err) { console.warn('pursuer model', err); }
  })();
  const _p = new THREE.Vector3();
  let last = null;
  function sync(g, dt) {
    const p = g.pursuer;
    last = p || null;
    const held = !p && gateTime(g) !== null && g.pur === g.rider.stopIndex; // C5: it stands behind the gate
    group.visible = !!p || held;
    if (held) {
      const h = sampleRail(g.rail, Math.max(0, g.rider.u - (GATE.back + GATE.held) / g.rail.length));
      group.position.set(h.pos[0], h.pos[1] - 0.5 + Math.sin(g.t * 2) * 0.05, h.pos[2]);
      group.rotation.y = Math.atan2(h.tangent[0], h.tangent[2]);
      eyes.forEach((m) => { m.material = shutMat; if (m.userData.ring) m.userData.ring.visible = false; }); // nothing left to shoot
      mixer?.update(dt || 0); group.updateMatrixWorld(true);
    }
    if (!p) return;
    const f = sampleRail(g.rail, Math.max(0, g.rider.u - (p.gap + 1.5) / g.rail.length));
    group.position.set(f.pos[0], f.pos[1] - 0.5 + Math.sin(g.t * 2) * 0.05, f.pos[2]);
    group.rotation.y = Math.atan2(f.tangent[0], f.tangent[2]); // local +z points down the track, at the cart
    if (mixer) {
      const shut = p.eyes.filter((x) => x > 0).length, bites = p.bites || 0;
      const clip = bites > lastBites ? 'reach' : shut > lastShut ? 'flinch' : null; // a bite lunges, a hit flinches
      lastShut = shut; lastBites = bites;
      if (clip && acts[clip]) { once?.stop(); once = acts[clip].reset(); once.setLoop(THREE.LoopOnce, 1); once.clampWhenFinished = true; acts.drag?.fadeOut(0.1); once.fadeIn(0.1).play(); }
      mixer.update(dt || 0);
    }
    group.updateMatrixWorld(true);
    eyes.forEach((m, i) => {
      const open = p.eyes[i] <= 0;
      m.material = open ? openMat : shutMat;
      m.userData.ring.visible = open;
      m.userData.ring.scale.setScalar(1 + 0.12 * Math.sin(g.t * 6 + i));
    });
    group.updateMatrixWorld(true);
  }
  const pickables = () => (group.visible && last ? (mixer ? [...bodyMeshes, ...eyes] : [bulk, hump, ...eyes]) : []);
  function dispose() { scene.remove(group); for (const o of [bulkMat, openMat, shutMat, ringMat, eyeGeo, ringGeo, bulk.geometry, hump.geometry]) o.dispose(); }
  return { sync, pickables, dispose, get state() { return last; }, group, eyes };
}
