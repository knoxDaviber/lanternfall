// Debug overlay (__lf.zones(true)): wireframe over every pickable, invisible proxies included.
// Head red, body blue, lamp yellow, hearts and projectiles white.
import * as THREE from 'three';

const COLOR = { head: 0xff2a2a, body: 0x2a7aff, lamp: 0xffe02a };

export function createZoneOverlay(scene) {
  const shown = new Map(); // pickable -> wire mesh
  const mats = {};
  const mat = (c) => (mats[c] ||= new THREE.MeshBasicMaterial({ color: c, wireframe: true, depthTest: false, fog: false, toneMapped: false }));
  function update(pickables) {
    const live = new Set();
    for (const o of pickables) {
      let p = o, data = null;
      while (p && !data) { data = p.userData?.hit ?? null; p = p.parent; }
      if (!data || !o.geometry) continue;
      live.add(o);
      let w = shown.get(o);
      if (!w) {
        w = new THREE.Mesh(o.geometry, mat(data.kind === 'brazier' ? COLOR.lamp : COLOR[data.zone] ?? 0xffffff));
        w.matrixAutoUpdate = false;
        w.renderOrder = 999;
        w.frustumCulled = false;
        w.raycast = () => {};
        shown.set(o, w);
        scene.add(w);
      }
      w.matrix.copy(o.matrixWorld);
      w.matrixWorldNeedsUpdate = true;
    }
    for (const [o, w] of shown) if (!live.has(o)) { scene.remove(w); shown.delete(o); }
  }
  return { update, dispose: () => update([]) };
}
