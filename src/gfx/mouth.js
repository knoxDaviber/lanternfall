// B8: the inner gate that swings open after the last stop, and the mine's mouth the chapter ends in. No lights.
import * as THREE from 'three';
import { applyGrime } from './grime.js';

const SWING = 1.9; // radians a gate leaf turns

/** → { update(dt, game) }. `gate` and `mouth` are frames {pos, dir} on the rail. */
export function createMouth({ group, M, mats, gate, mouth, quatTo, stops }) {
  const rock = new THREE.MeshStandardMaterial({ color: 0x5c5955, roughness: 1, metalness: 0, flatShading: true });
  applyGrime(rock, { kind: 'rock', scale: 1 });
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, side: THREE.DoubleSide });
  mats.push(rock, black);
  const at = (frame) => { const g = new THREE.Group(); g.position.copy(frame.pos); g.quaternion.copy(quatTo(frame.dir)); group.add(g); return g; };
  const put = (parent, m, w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };

  // the face of the rock, across the whole view, with the opening cut out of it
  const face = at(mouth);
  for (const s of [-1, 1]) put(face, rock, 38, 17, 2, s * 21.3, 8, 1.2);
  put(face, rock, 4.8, 13, 2, 0, 10.4, 1.2);
  const lump = new THREE.DodecahedronGeometry(1, 0);
  let k = 0, used = 0;
  const lumps = new THREE.InstancedMesh(lump, rock, 150), o = new THREE.Object3D(); // one draw call
  const rnd = () => { const v = Math.sin(++k * 91.7) * 43758.5; return v - Math.floor(v); };
  for (let i = 0; i < 150; i++) {
    const x = (rnd() - 0.5) * 44, y = rnd() * rnd() * 15, r = 0.7 + rnd() * 1.3;
    if (Math.abs(x) < 2.5 + r && y < 4 + r) continue; // nothing hangs into the way in
    o.position.set(x, y, 0.3 + rnd() * 0.4); o.scale.set(r, r * (0.6 + rnd() * 0.6), 0.7);
    o.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); o.updateMatrix(); lumps.setMatrixAt(used++, o.matrix);
  }
  lumps.count = used;
  face.add(lumps);
  // black inside: two walls, a roof and the far end
  for (const s of [-1, 1]) put(face, black, 0.1, 3.9, 14, s * 2.25, 1.9, 7.2);
  put(face, black, 4.6, 0.1, 14, 0, 3.85, 7.2);
  put(face, black, 4.6, 3.9, 0.1, 0, 1.9, 14.2);
  // the timber portal and its one lamp
  for (const s of [-1, 1]) {
    put(face, M.timber, 0.45, 3.9, 0.5, s * 2.4, 1.95, -0.1);
    const brace = put(face, M.timber, 0.24, 1.5, 0.28, s * 1.85, 3.35, -0.15);
    brace.rotation.z = s * 0.8;
  }
  put(face, M.timber, 5.8, 0.5, 0.65, 0, 4.05, -0.1);
  put(face, M.iron, 0.5, 0.1, 0.5, 0, 3.72, -0.5);
  put(face, M.flame, 0.24, 0.36, 0.24, 0, 3.46, -0.5);
  put(face, M.iron, 0.34, 0.07, 0.34, 0, 3.24, -0.5);

  // the inner gate: two leaves hung on posts, wall out to the houses
  const door = at(gate);
  const leaves = [];
  for (const s of [-1, 1]) {
    put(door, M.timber, 0.5, 3.8, 0.5, s * 4.55, 1.9, 0);
    put(door, M.stone, 3.6, 3.2, 0.7, s * 6.6, 1.6, 0);
    put(door, M.flame, 0.2, 0.3, 0.2, s * 4.55, 4.05, 0); // a lamp on each post: the gate must be seen from the last stop
    const hinge = new THREE.Group(); hinge.position.set(s * 4.3, 0, 0); door.add(hinge);
    for (let i = 0; i < 9; i++) put(hinge, M.timber, 0.42, 2.9 + (i % 2) * 0.16, 0.16, -s * (0.25 + i * 0.48), 1.6, 0);
    for (const y of [0.55, 2.55]) put(hinge, M.iron, 4.3, 0.14, 0.22, -s * 2.15, y, 0);
    leaves.push({ hinge, s });
  }

  let open = 0;
  return {
    update(dt, game) {
      const last = stops - 1;
      const done = !!game && (game.rider.stopIndex > last
        || (game.rider.stopIndex === last && (game.counts || []).some((c) => c.kind === 'lever' && c.state === 'saved')));
      open = done ? Math.min(1, open + dt / 1.4) : 0;
      for (const l of leaves) l.hinge.rotation.y = l.s * SWING * open * open * (3 - 2 * open);
    },
  };
}
