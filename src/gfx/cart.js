// The ore cart you ride in: front wall, side walls and a lamp hook, in the hands' scene so the lamp cannot blow it out.
// It turns against the view so it stays with the track, and rises round you when you duck.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { counterTurn } from '../play/cart_motion.js';

const RIM = -0.62, FRONT = -1.15, BACK = 0.45, HALF = 0.74, DEEP = 0.6, DUCK_RISE = 0.27;

export function createCart(parent) {
  const rust = [], iron = [];
  const box = (into, w, h, d, x, y, z) => into.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const long = BACK - FRONT, mid = (BACK + FRONT) / 2;
  box(rust, HALF * 2, DEEP, 0.04, 0, RIM - DEEP / 2, FRONT);
  box(iron, HALF * 2 + 0.08, 0.05, 0.09, 0, RIM - 0.025, FRONT);
  for (const side of [-HALF, HALF]) {
    box(rust, 0.04, DEEP, long, side, RIM - DEEP / 2, mid);
    box(iron, 0.09, 0.05, long, side, RIM - 0.025, mid);
    box(iron, 0.07, DEEP, 0.07, side, RIM - DEEP / 2, FRONT + 0.01); // corner strap
  }
  box(rust, HALF * 2, 0.04, long, 0, RIM - DEEP, mid); // the floor: without it you see the track through the cart
  const rivet = (x, y, z) => iron.push(new THREE.SphereGeometry(0.014, 6, 4).translate(x, y, z));
  for (let k = -6; k <= 6; k++) for (const y of [0.09, 0.4]) rivet(k * 0.11, RIM - y, FRONT + 0.025);
  for (let k = 1; k <= 8; k++) for (const side of [-HALF, HALF]) rivet(side - Math.sign(side) * 0.025, RIM - 0.09, FRONT + k * 0.14);
  // the lamp hook on the front right corner
  box(iron, 0.022, 0.2, 0.022, HALF - 0.08, RIM + 0.1, FRONT);
  iron.push(new THREE.TorusGeometry(0.035, 0.009, 5, 10, Math.PI * 1.35).translate(HALF - 0.115, RIM + 0.2, FRONT));

  const group = new THREE.Group();
  const paint = (parts, color) => group.add(new THREE.Mesh(mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.5, flatShading: true })));
  paint(rust, 0x5b4436);
  paint(iron, 0x6e655c);
  parent.add(group);

  return {
    group,
    update(aim, turn, duck, roll = 0) {
      const r = counterTurn(aim, turn);
      group.rotation.set(r.x, r.y, roll * 1.5); // it rocks a little more than you do
      group.position.y = DUCK_RISE * (duck || 0);
    },
  };
}
