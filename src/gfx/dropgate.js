// C5: draws the drop gate (core/dropgate.js): dark rusted iron that falls behind the parked cart.
import * as THREE from 'three';
import { GATE_PARTS, doorHeight, gateTime } from '../core/dropgate.js';
import { applyGrime } from './grime.js';

export function createDropGate({ group, occluders, stops, stopIndex }) {
  const st = stops[stopIndex], d = st.dress.find((x) => x.model === 'iron_gate');
  const gate = new THREE.Group(), door = new THREE.Group(); gate.add(door); group.add(gate);
  gate.position.set(d.pos[0], d.pos[1], d.pos[2]); gate.rotation.y = d.yaw;
  const mats = new Map();
  for (const p of GATE_PARTS) {
    if (!mats.has(p.color)) { const m = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.8, metalness: 0.35 }); applyGrime(m, { kind: 'rock' }); mats.set(p.color, m); }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...p.size), mats.get(p.color));
    mesh.position.set(...p.at); mesh.receiveShadow = true;
    (p.door ? door : gate).add(mesh); occluders.push(mesh);
  }
  let down = false, last = doorHeight(0);
  door.position.y = last;
  /** → 'slam' on the frame the door lands. */
  return (game) => {
    const t = game.rider.stopIndex === stopIndex ? gateTime(game) : null;
    if (t !== null) last = doorHeight(t);
    else if (game.rider.stopIndex < stopIndex) { last = doorHeight(0); down = false; }
    door.position.y = last;
    if (down || last > 0) return null;
    down = true; return 'slam';
  };
}
