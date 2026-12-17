// F7 presentation: the barricade at the end of a runaway ride (planks across the rail), whole if the brake held, flying apart if the cart hit it.
import * as THREE from 'three';
import { barricadeState } from '../core/runawayshow.js';
import { sampleRail } from '../core/rail.js';

export function createRunawayShow(scene) {
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.9 });
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.12), wood); b.position.y = 0.15 + i * 0.3; b.rotation.z = (i - 2) * 0.03; group.add(b); }
  for (const x of [-1.2, 1.2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.7, 0.16), wood); p.position.set(x, 0.8, 0); group.add(p); }
  group.visible = false; scene.add(group);
  let last = 'none', gone = 0;
  function update(g, dt, fx) {
    const r = g.runaway, st = barricadeState(r);
    if (r && st !== 'none') { // across the rail 4 m beyond the stop it runs to
      const stop = g.level.stops[g.rider.stopIndex];
      if (stop) {
        const s = sampleRail(g.rail, Math.min(1, stop.u + 4 / g.rail.length));
        group.position.set(s.pos[0], s.pos[1] - 0.9, s.pos[2]);
        group.rotation.y = Math.atan2(s.tangent[0], s.tangent[2]);
        group.visible = st === 'up' || st === 'whole';
      }
    }
    if (st === 'splinters' && last !== 'splinters') { group.visible = false; fx?.onEvent({ type: 'barricadeDown', pos: [group.position.x, group.position.y + 0.9, group.position.z] }, g); }
    if (st === 'whole') gone = 2; else if (st === 'none' && group.visible) { gone -= dt; if (gone <= 0) group.visible = false; }
    last = st;
  }
  return { update, dispose() { scene.remove(group); } };
}
