// B8 presentation: the chapel congregation, two sitter models drawn as instanced meshes in the pews. Heads turn to the cart at stop 6 while nobody looks; bowed and dark at 7.
import * as THREE from 'three';
import { loadModel } from './props.js';
import { congPhase, stepSitter, inSight } from '../core/congregation.js';

const MAX = 100;
export function createCongregation(scene, props, set) {
  if (set !== 'chapel') return { update() {}, dispose() {} };
  let disposed = false, body = null, head = null, sitters = [];
  const group = new THREE.Group(); scene.add(group);
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  // one InstancedMesh per sub-mesh of each model (cloth and hands, hair, skin and sockets)
  function build(src, n) {
    const parts = [];
    src.updateMatrixWorld(true);
    src.traverse((m) => {
      if (!m.isMesh) return;
      const mat = m.material.clone(); mat.vertexColors = false;
      const im = new THREE.InstancedMesh(m.geometry, mat, n);
      im.frustumCulled = false; im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      im.userData.local = m.matrixWorld.clone(); // no userData.hit: no sitter is pickable
      group.add(im); parts.push(im);
    });
    return parts;
  }
  const ready = Promise.all([loadModel('pew_sitter_body'), loadModel('pew_sitter_head'), props.ready]).then(([b, h]) => {
    if (disposed || !b || !h) return;
    const stride = Math.max(1, Math.ceil(props.pews.length / MAX)); // spread the 100 over the whole nave
    for (const p of props.pews.filter((_, i) => i % stride === 0)) for (const k of [0]) {
      if (sitters.length >= MAX) break;
      const yaw = Math.atan2(-p.dir[0], -p.dir[1]) + Math.PI; // facing along the track, toward the altar
      sitters.push({ x: p.pos[0] + p.dir[0] * k, y: p.pos[1], z: p.pos[2] + p.dir[1] * k, yaw, turn: 0, bow: 0, dark: 0 });
    }
    body = build(b, sitters.length); head = build(h, sitters.length);
  });
  const eye = [0, 0, 0], look = [0, 0, -1], v = new THREE.Vector3();
  function update(g, dt, camera) {
    if (!body || !head || !sitters.length) return;
    const phase = congPhase(g.rider.stopIndex ?? 0);
    camera.getWorldPosition(v); eye[0] = v.x; eye[1] = v.y; eye[2] = v.z;
    camera.getWorldDirection(v); look[0] = v.x; look[1] = v.y; look[2] = v.z;
    sitters.forEach((s, i) => {
      const seen = phase !== 'facing' && inSight(eye, look, [s.x, s.y + 1, s.z]);
      Object.assign(s, stepSitter(s, phase, seen, dt));
      const toCart = Math.atan2(eye[0] - s.x, eye[2] - s.z);
      let d = toCart - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      dummy.position.set(s.x, s.y + 0.85, s.z); dummy.rotation.set(0.12 * s.bow, s.yaw, 0); dummy.scale.setScalar(1);
      dummy.updateMatrix();
      const bodyM = dummy.matrix.clone();
      dummy.position.set(s.x, s.y + 0.85 + 0.43 - 0.35 * s.bow * 0.3, s.z); dummy.rotation.set(0.55 * s.bow, s.yaw + d * s.turn, 0); dummy.scale.setScalar(2.2);
      dummy.updateMatrix();
      const headM = dummy.matrix.clone();
      tint.setScalar(1 - 0.65 * s.dark);
      for (const im of body) { im.setMatrixAt(i, bodyM.clone().multiply(im.userData.local)); im.setColorAt(i, tint); }
      for (const im of head) { im.setMatrixAt(i, headM.clone().multiply(im.userData.local)); im.setColorAt(i, tint); }
    });
    for (const im of [...body, ...head]) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; }
  }
  return { ready, update, dispose() { disposed = true; scene.remove(group); } };
}
