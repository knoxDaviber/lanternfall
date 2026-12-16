// Blender-built props (assets/models/*.glb, from assets/src/*.py) scattered along the track per set.
// Missing models are skipped silently, so the game runs without them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyGrime } from './grime.js';

const loader = new GLTFLoader();
export const ready = new Map(); // name -> loaded scene, for sync clones
const cache = new Map(); // name -> Promise<THREE.Object3D|null>
function load(name) {
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(`assets/models/${name}.glb`).then((g) => { ready.set(name, g.scene); return g.scene; }).catch(() => null));
  }
  return cache.get(name);
}

// Per set: [model, chance per slot, lateral min, lateral max, face the rail?]
const SETS = {
  town: [['lamp_post', 0.16, 3.2, 4.2, false], ['barrels', 0.16, 3.0, 4.3, true], ['ore_cart', 0.06, 3.4, 4.4, true]],
  mine: [['ore_cart', 0.14, 2.3, 2.6, true], ['timber_pile', 0.14, 2.2, 2.6, true], ['tool_rack', 0.14, 2.9, 3.1, true], ['barrels', 0.1, 2.3, 2.6, true]],
  chapel: [['pew', 0.5, 2.6, 5.2, true], ['candelabra', 0.18, 2.4, 4.8, false]],
  cavern: [['timber_pile', 0.08, 4, 9, true], ['ore_cart', 0.08, 4, 9, true], ['barrels', 0.08, 4, 9, true]],
};
const SPACING = { town: 5, mine: 6, chapel: 2.2, cavern: 9 };

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Surface detail for Blender materials, matched by their hex name (bkit names materials by colour).
const GRIME = { '#6d7078': 'stone', '#5d6066': 'stone', '#7a7466': 'plaster', '#6a5240': 'timber', '#4a3a2e': 'timber', '#3e434a': 'slate', '#5a5048': 'stone', '#8a4f3d': 'stone', '#7a4739': 'stone' };
function grimeModel(root) {
  root.traverse((m) => {
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const kind = GRIME[(mat.name || '').toLowerCase()];
      if (kind && !mat.userData.grimed) { applyGrime(mat, { kind }); mat.userData.grimed = true; }
    }
  });
  return root;
}
const HOUSES = ['house_terrace', 'house_shop', 'house_tall'];

export const preloadModels = () => Promise.all(['barrels', 'candelabra', 'house_shop', 'house_tall', 'house_terrace', 'lamp_post', 'ore_cart', 'pew', 'timber_pile', 'tool_rack', 'door_barred', 'handcart_barricade', 'table_laid', 'washing_line', 'lamp_post_dead', 'balcony', 'brick_burst', 'lamp_board', 'cage_empty', 'lamp_lattice'].map(load));

export function createProps(scene, level, set, occluders, houseSlots = []) {
  const group = new THREE.Group();
  scene.add(group);
  const kinds = SETS[set] || [];
  const pts = level.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  let seed = 0;
  for (const ch of String(level.id)) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rnd = mulberry32(seed ^ 0x9e3779b9);

  // Slots every SPACING metres along the polyline, both sides; skip the first 6 m.
  const slots = [];
  const step = SPACING[set] || 6;
  let acc = 0, next = 6;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = a.distanceTo(b);
    const dir = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    while (next <= acc + len) {
      const p = a.clone().lerp(b, (next - acc) / len);
      for (const side of [-1, 1]) slots.push({ p, dir, right, side });
      next += step;
    }
    acc += len;
  }

  const pending = slots.map((s) => {
    const r = rnd();
    let c = 0;
    for (const [name, chance, lo, hi, face] of kinds) {
      c += chance;
      if (r < c) return { ...s, name, lat: lo + rnd() * (hi - lo), face, jitter: rnd() };
    }
    return null;
  }).filter(Boolean);

  for (const h of houseSlots) pending.push({ house: true, name: h.narrow ? 'house_tall' : HOUSES[Math.floor(rnd() * HOUSES.length)], h });

  for (const st of level.stops) for (const d0 of st.dress || []) {
    let d = d0;
    if (d.onHouse) { // F6 (1): doors, balconies and tables sit on the nearest house front, or are dropped
      let best = null, bd = 6;
      for (const h of houseSlots) { const dd = Math.hypot(h.pos[0] - d.pos[0], h.pos[2] - d.pos[2]); if (dd < bd) { bd = dd; best = h; } }
      if (!best) continue;
      d = { ...d, pos: [best.pos[0] - best.face[0] * 1.15, d.pos[1], best.pos[2] - best.face[1] * 1.15], yaw: Math.atan2(best.face[0], best.face[1]) };
    }
    pending.push({ dress: d, name: d.model });
  }

  let disposed = false;
  const ready = Promise.all([...new Set(pending.map((s) => s.name))].map((n) => load(n).then((m) => [n, m]))).then((pairs) => {
    if (disposed) return;
    const models = new Map(pairs);
    for (const src of models.values()) if (src) grimeModel(src);
    const batches = new Map();
    for (const s of pending) {
      const src = models.get(s.name);
      if (!src) continue;
      const o = src.clone();
      if (s.dress) { // authored dressing: exact spot and yaw, always its own mesh
        o.position.set(s.dress.pos[0], s.dress.pos[1], s.dress.pos[2]);
        o.rotation.y = s.dress.yaw;
        o.scale.setScalar(1.5); // judged too small at 1x (art-judge 5/10)
        o.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; occluders.push(m); } });
        group.add(o);
        continue;
      }
      if (s.house) { // facade (+Z in glTF) toward the rail, set back 1.2 m so fronts stay clear of the track
        o.position.set(s.h.pos[0] - s.h.face[0] * 1.2, s.h.pos[1], s.h.pos[2] - s.h.face[1] * 1.2);
        o.rotation.y = Math.atan2(s.h.face[0], s.h.face[1]);
        o.traverse((m) => { if (m.isMesh) { m.receiveShadow = true; occluders.push(m); } });
        group.add(o);
        continue;
      }
      o.position.copy(s.p).addScaledVector(s.right, s.side * s.lat);
      // Face the rail (models are authored with their front toward -Y in Blender = +Z here), with a little jitter.
      const toRail = Math.atan2(-s.side * s.right.x, -s.side * s.right.z);
      o.rotation.y = s.face ? toRail + (s.jitter - 0.5) * 0.5 : s.jitter * Math.PI * 2;
      // claude: collect placements; scattered props become one InstancedMesh per part (was thousands of draws)
      o.updateMatrixWorld(true);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const key = m.geometry.uuid + '|' + m.material.uuid;
        if (!batches.has(key)) batches.set(key, { geometry: m.geometry, material: m.material, mats: [] });
        batches.get(key).mats.push(m.matrixWorld.clone());
      });
    }
    for (const { geometry, material, mats } of batches.values()) {
      const im = new THREE.InstancedMesh(geometry, material, mats.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.receiveShadow = true;
      group.add(im);
      occluders.push(im); // raycasts hit instances; no userData.hit, so shots on props count as walls
    }
  });

  // The scare: one lit window, a pale figure crosses it once and does not come out the other side. Plane meshes only, no light.
  let scare = null;
  for (const st of level.stops) {
    if (!st.scare) continue;
    const g = new THREE.Group();
    g.position.set(st.scare.pos[0], st.scare.pos[1], st.scare.pos[2]);
    g.rotation.y = st.scare.yaw;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 1 }));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.5), toneMapped: false }));
    glow.position.z = 0.16;
    const fig = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.2), new THREE.MeshBasicMaterial({ color: 0xe8e4dc, transparent: true, opacity: 0, toneMapped: false }));
    fig.position.set(-0.4, -0.15, 0.17);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1.5), new THREE.MeshBasicMaterial({ color: 0x2a2018 }));
    bar.position.z = 0.175;
    g.add(wall, glow, fig, bar);
    group.add(g);
    scare = { g, fig, u: st.u, t: -1, done: false };
  }
  function update(dt, game) {
    if (!scare || scare.done || !game) return;
    if (scare.t < 0 && (scare.u - game.rider.u) * game.rail.length < 24) scare.t = 0;
    if (scare.t < 0) return;
    scare.t += dt;
    const k = Math.min(scare.t / 2.5, 1);
    scare.fig.position.x = -0.4 + 0.4 * k; // stops behind the mullion (x = 0)
    scare.fig.material.opacity = k < 0.8 ? Math.min(k * 6, 1) : Math.max(0, (1 - k) * 5);
    if (scare.t >= 2.6) { scare.done = true; scare.fig.visible = false; }
  }

  return {
    ready,
    update,
    dispose() {
      disposed = true;
      scene.remove(group);
      // Geometry/materials are shared with the cached source models, so they are kept for the next chapter.
      for (let i = occluders.length - 1; i >= 0; i--) {
        let p = occluders[i];
        while (p && p !== group) p = p.parent;
        if (p === group) occluders.splice(i, 1);
      }
    },
  };
}
