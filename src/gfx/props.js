// Blender-built props (assets/models/*.glb, from assets/src/*.py) scattered along the track per set.
// Missing models are skipped silently, so the game runs without them.
import { passageSpans, inPassage } from '../core/passage.js';
import * as THREE from 'three';
import { createDropGate } from './dropgate.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { applyGrime } from './grime.js';
import { frontPlan } from '../core/facades.js';

const loader = new GLTFLoader();
export const ready = new Map(); // name -> loaded scene, for sync clones
const cache = new Map(); // name -> Promise<THREE.Object3D|null>
export function loadModel(name) { return load(name); }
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

export const preloadModels = () => Promise.all(['barrels', 'candelabra', 'house_shop', 'house_tall', 'house_terrace', 'lamp_post', 'ore_cart', 'pew', 'timber_pile', 'tool_rack', 'door_barred', 'handcart_barricade', 'table_laid', 'washing_line', 'lamp_post_dead', 'balcony', 'brick_burst', 'lamp_board', 'cage_empty', 'lamp_lattice', 'lamp_pane'].map(load));

export function createProps(scene, level, set, occluders, houseSlots = []) {
  const group = new THREE.Group();
  scene.add(group);
  const kinds = SETS[set] || [];
  const pts = level.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  let seed = 0;
  for (const ch of String(level.id)) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rnd = mulberry32(seed ^ 0x9e3779b9);

  const spans = passageSpans(level.fork, pts.reduce((n, p, i) => (i ? n + p.distanceTo(pts[i - 1]) : 0), 0));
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
      if (inPassage(spans, next, 1)) { next += step; continue; } // A4: nothing lies in a passage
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
  }).filter((s) => {
    if (!s) return false;
    const at = s.p.clone().addScaledVector(s.right, s.side * s.lat); // B11: nothing grows through a painted board or a fallen sign
    return !(level.boards || []).some((b) => Math.hypot(at.x - b.pos[0], at.z - b.pos[2]) < 4) && !(level.litter || []).some((b) => Math.hypot(at.x - b.pos[0], at.z - b.pos[2]) < 1.2);
  });

  // F6 (4)/(5): barred doors on half the fronts, a lit upstairs window on one in six; the house nearest a rescue is always lit
  const fronts = [];
  const rescue = level.stops.flatMap((st) => st.countdowns || []).find((c) => c.kind === 'rescue');
  let rescueHouse = -1;
  if (rescue) { let bd = 30; houseSlots.forEach((h, i) => { const dd = Math.hypot(h.pos[0] - rescue.pos[0], h.pos[2] - rescue.pos[2]); if (dd < bd) { bd = dd; rescueHouse = i; } }); }
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 });
  const boardMat = new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 1 });
  const litMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.5), toneMapped: false });
  houseSlots.forEach((h, i) => {
    const plan = frontPlan(i);
    const g = new THREE.Group();
    g.position.set(h.pos[0] - h.face[0] * 1.2, h.pos[1], h.pos[2] - h.face[1] * 1.2);
    g.rotation.y = Math.atan2(h.face[0], h.face[1]);
    let any = false;
    if (plan.door) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.06), doorMat); door.position.set(-0.9, 1.05, 2.26);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.05), boardMat); b1.position.set(-0.9, 1.4, 2.32); b1.rotation.z = 0.12;
      const b2 = b1.clone(); b2.position.y = 0.8; b2.rotation.z = -0.1;
      g.add(door, b1, b2); any = true;
    }
    let win = null;
    if (plan.lit || i === rescueHouse) {
      win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), litMat.clone()); win.position.set(0.9, 3.6, 2.3); g.add(win); any = true;
    }
    if (any) { group.add(g); fronts.push({ win, rescue: i === rescueHouse }); }
  });
  let rescueFailed = false;
  for (const h of houseSlots) pending.push({ house: true, name: h.narrow ? 'house_tall' : HOUSES[Math.floor(rnd() * HOUSES.length)], h });

  const gates = []; // C5
  for (const st of level.stops) for (const d0 of st.dress || []) {
    let d = d0;
    if (d.onHouse) { // F6 (1): doors, balconies and tables sit on the nearest house front, or are dropped
      let best = null, bd = 6;
      for (const h of houseSlots) { const dd = Math.hypot(h.pos[0] - d.pos[0], h.pos[2] - d.pos[2]); if (dd < bd) { bd = dd; best = h; } }
      if (!best) continue;
      d = { ...d, pos: [best.pos[0] - best.face[0] * 1.15, d.pos[1], best.pos[2] - best.face[1] * 1.15], yaw: Math.atan2(best.face[0], best.face[1]) };
    }
    if (d.model === 'iron_gate') { gates.push(createDropGate({ group, occluders, stops: level.stops, stopIndex: level.stops.indexOf(st) })); continue; }
    pending.push({ dress: d, name: d.model });
  }

  const pews = [];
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
        o.traverse((m) => {
          if (!m.isMesh) return;
          m.receiveShadow = true; occluders.push(m);
          // near-black paint vanishes in the dark (see CLAUDE.md gotchas): lift it to a mid-tone iron once per material
          const mat = m.material;
          if (mat && mat.color && !mat.userData.lifted && mat.color.r + mat.color.g + mat.color.b < 0.3) {
            mat.userData.lifted = true;
            mat.color.setRGB(0.42, 0.3, 0.22);
          }
        });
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
      if (s.name === 'pew') pews.push({ pos: [o.position.x, o.position.y, o.position.z], dir: [s.dir.x, s.dir.z] }); // the congregation sits in these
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
    const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 4, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 1 }));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.3, 0.5), toneMapped: false }));
    glow.position.z = 0.16; // the wall is 4 m high and its foot is on the ground (window at 2 m)
    const fig = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 1.2), new THREE.MeshBasicMaterial({ color: 0xe8e4dc, transparent: true, opacity: 0, toneMapped: false }));
    fig.position.set(-0.4, -0.15, 0.17);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 1.5), new THREE.MeshBasicMaterial({ color: 0x2a2018 }));
    bar.position.z = 0.175;
    g.add(wall, glow, fig, bar);
    group.add(g);
    scare = { g, fig, u: st.u, t: -1, done: false };
  }
  // The walk (stop.posts): dark lamp posts along the rail, one per chapter. Where that chapter's Lamplighter was saved
  // (game.lamps) he stands at it, and as the cart comes within 8 m the lamp comes up over 1.2 s. Emissive and a glow
  // plane only, no light (changing the light count recompiles every material).
  const posts = [];
  let glowTex = null; // a soft round glow (a plain sprite is a hard square)
  const glowMap = () => {
    if (glowTex) return glowTex;
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (glowTex = new THREE.CanvasTexture(c));
  };
  for (const st of level.stops) for (const q of st.posts || []) {
    const g = new THREE.Group();
    g.position.set(q.pos[0], q.pos[1], q.pos[2]);
    g.rotation.y = q.yaw;
    const iron = new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.8, metalness: 0.3 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.3, 6), iron); pole.position.y = 1.15;
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.015, 0.012, 0.01), toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), lampMat); lamp.position.y = 2.45;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: new THREE.Color(1.6, 0.9, 0.35), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    glow.scale.set(2.2, 2.2, 1); glow.position.set(0, 2.45, 0.2);
    const man = new THREE.Group(); // a dark figure with a pole: head turns to follow the cart
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.5, 8), new THREE.MeshStandardMaterial({ color: 0x3a3430, roughness: 1 })); body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshStandardMaterial({ color: 0x8a6a52, roughness: 1 })); head.position.y = 1.65;
    man.add(body, head); man.position.set(-0.7, 0, 0.1); man.visible = false;
    g.add(pole, lamp, glow, man);
    group.add(g);
    posts.push({ g, lampMat, glow, man, head, chapter: q.chapter, u: st.u, back: q.back, t: 0 });
  }
  const LIT = new THREE.Color(3, 1.7, 0.6);
  function updatePosts(dt, game) {
    for (const p of posts) {
      const saved = (game.lamps || []).includes(p.chapter);
      p.man.visible = saved;
      if (!saved) continue;
      const ahead = (p.u - game.rider.u) * game.rail.length - p.back; // metres from the cart to the post (negative: passed)
      if (ahead < 8 && p.t < 1) p.t = Math.min(1, p.t + dt / 1.2);
      p.lampMat.color.setRGB(0.015, 0.012, 0.01).lerp(LIT, p.t);
      p.glow.material.opacity = 0.55 * p.t;
      p.head.rotation.y = Math.max(-1, Math.min(1, ahead / 8)) * 0.6; // watches the cart go by
    }
  }
  function update(dt, game) {
    if (rescue && game && !rescueFailed && (game.counts || []).some((c) => c.id === rescue.id && c.state === 'failed')) {
      rescueFailed = true; // the window goes dark: nobody came out
      for (const f of fronts) if (f.rescue && f.win) f.win.visible = false;
    }
    if (posts.length && game) updatePosts(dt, game);
    let bang = null;
    if (game) for (const g of gates) bang = g(game) || bang;
    scareStep(dt, game);
    return bang;
  }
  function scareStep(dt, game) {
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
    pews,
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
