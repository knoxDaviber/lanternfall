import * as THREE from 'three';
import { sampleRail } from '../core/rail.js';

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
  const eyes = EYE_OFFSETS.map(([x, y], i) => {
    const m = new THREE.Mesh(eyeGeo, openMat);
    m.position.set(x, y, 1.6);
    m.userData.hit = { kind: 'pursuer', id: 'pursuer', zone: i };
    const ring = new THREE.Mesh(ringGeo, ringMat); ring.position.z = 0.1; m.add(ring); m.userData.ring = ring;
    group.add(m);
    return m;
  });
  const _p = new THREE.Vector3();
  let last = null;
  function sync(g, dt) {
    const p = g.pursuer;
    last = p || null;
    group.visible = !!p;
    if (!p) return;
    const f = sampleRail(g.rail, Math.max(0, g.rider.u - (p.gap + 1.5) / g.rail.length));
    group.position.set(f.pos[0], f.pos[1] - 0.5 + Math.sin(g.t * 2) * 0.05, f.pos[2]);
    group.rotation.y = Math.atan2(f.tangent[0], f.tangent[2]); // local +z points down the track, at the cart
    group.updateMatrixWorld(true);
    eyes.forEach((m, i) => {
      const open = p.eyes[i] <= 0;
      m.material = open ? openMat : shutMat;
      m.userData.ring.visible = open;
      m.userData.ring.scale.setScalar(1 + 0.12 * Math.sin(g.t * 6 + i));
    });
    group.updateMatrixWorld(true);
  }
  const pickables = () => (group.visible ? [bulk, hump, ...eyes] : []);
  function dispose() { scene.remove(group); for (const o of [bulkMat, openMat, shutMat, ringMat, eyeGeo, ringGeo, bulk.geometry, hump.geometry]) o.dispose(); }
  return { sync, pickables, dispose, get state() { return last; }, group, eyes };
}
