// Shootable set pieces (core/events.js): a falling rock, a load on a rope, and a barrel of lamp oil.
import * as THREE from 'three';
import { applyGrime } from './grime.js';
import { outlineHull } from './rim.js';
import { ready } from './props.js';

export function createSetPieces(scene) {
  const rockGeo = new THREE.DodecahedronGeometry(0.5, 1);
  const p = rockGeo.attributes.position;
  for (let i = 0; i < p.count; i++) { // lumpy, but the same lump for shared corners (no cracks)
    const k = 1 + 0.22 * Math.sin(p.getX(i) * 11 + p.getY(i) * 17 + p.getZ(i) * 23);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  rockGeo.computeVertexNormals();
  const loadGeo = new THREE.BoxGeometry(1.3, 0.8, 0.9);
  const chainGeo = new THREE.CylinderGeometry(0.035, 0.035, 5, 6).translate(0, 2.5, 0);
  const barrelGeo = new THREE.CylinderGeometry(0.34, 0.34, 1, 14, 6);
  const bp = barrelGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) { // swell the middle
    const k = 1 + 0.2 * Math.cos(bp.getY(i) * Math.PI);
    bp.setXYZ(i, bp.getX(i) * k, bp.getY(i), bp.getZ(i) * k);
  }
  barrelGeo.computeVertexNormals();
  const hoopGeo = new THREE.TorusGeometry(0.39, 0.03, 6, 24).rotateX(Math.PI / 2);
  const red = applyGrime(new THREE.MeshStandardMaterial({ color: 0x8a4a38, roughness: 0.8 }), { kind: 'timber' });
  const stone = applyGrime(new THREE.MeshStandardMaterial({ color: 0x8a7f72, roughness: 0.95 }), { kind: 'stone' });
  const wood = applyGrime(new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 }), { kind: 'timber' });
  const iron = new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.6, metalness: 0.2 });
  const barGeo = new THREE.CylinderGeometry(1.1, 1.3, 1.6, 7); // P4b: a heap of planks and a handcart (orientation-free)
  const lampGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.68, 8);
  const glass = new THREE.MeshStandardMaterial({ color: 0x6a5230, emissive: 0xffa648, emissiveIntensity: 1.1, roughness: 0.4 });
  // J3: the brass bell; its own glow, no light
  const bellGeo = new THREE.LatheGeometry([[0.001, 0.34], [0.09, 0.32], [0.17, 0.24], [0.2, 0.05], [0.23, -0.12], [0.34, -0.25], [0.3, -0.28], [0.001, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  const brass = new THREE.MeshStandardMaterial({ color: 0xb07c22, emissive: 0x5c3804, emissiveIntensity: 0.8, metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide });
  const discGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  const c2d = glowCanvas.getContext('2d'), grad = c2d.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ff9a40'); grad.addColorStop(1, '#000000');
  c2d.fillStyle = grad; c2d.fillRect(0, 0, 64, 64);
  const glow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowCanvas), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const live = new Map();
  let clock = 0;

  function make(piece) {
    const rope = piece.kind === 'rope';
    const barrel = piece.kind === 'barrel';
    const lamp = piece.kind === 'lamp';
    const bar = piece.kind === 'barricade';
    const bell = piece.kind === 'bell';
    const geo = bell ? bellGeo : bar ? barGeo : barrel ? barrelGeo : lamp ? lampGeo : rope ? loadGeo : rockGeo;
    const body = new THREE.Mesh(geo, bell ? brass : bar ? wood : barrel ? red : lamp ? glass : rope ? wood : stone);
    body.userData.hit = { kind: 'piece', id: piece.id };
    outlineHull(geo, body);
    let chain = null;
    if (rope || lamp || bell) { chain = new THREE.Mesh(chainGeo, iron); chain.userData.hit = body.userData.hit; scene.add(chain); }
    let hoops = null;
    if (barrel || lamp) {
      hoops = new THREE.Group();
      for (const y of lamp ? [-0.34, 0.34] : [-0.3, 0.3]) { const h = new THREE.Mesh(hoopGeo, iron); h.position.y = y; if (lamp) h.scale.setScalar(0.75); h.userData.hit = body.userData.hit; hoops.add(h); }
      scene.add(hoops);
    }
    const cart = bar && ready.get('handcart_barricade'); // the real model rides on the hit proxy, which stays invisible
    if (cart) { body.material = body.material.clone(); body.material.visible = false; const m = cart.clone(true); m.position.y = -0.8; m.traverse((o) => { if (o.isMesh) o.userData.hit = body.userData.hit; }); body.add(m); }
    scene.add(body);
    return { body, chain, hoops };
  }

  // one of each, held hidden for main.js prewarm: compiling mid-ride froze the first rock for 170 ms
  const warm = ['falling', 'rope', 'barrel', 'lamp', 'barricade', 'bell'].flatMap((kind) => Object.values(make({ id: 'warm', kind })).filter(Boolean));
  warm.push(new THREE.Mesh(discGeo, glow));
  scene.add(warm[warm.length - 1]);
  for (const o of warm) { o.visible = false; o.position.set(0, -200, 0); }

  function remove(id) {
    const m = live.get(id);
    scene.remove(m.body);
    if (m.chain) scene.remove(m.chain);
    if (m.hoops) scene.remove(m.hoops);
    for (const c of m.body.children) if (c.isMesh) c.material.dispose(); // the outline's own material
    live.delete(id);
  }

  function sync(game, dt) {
    clock += dt;
    const seen = new Set();
    for (const e of game.pieces || []) {
      if (e.state === 'wait' || e.state === 'done') continue;
      seen.add(e.id);
      if (!live.has(e.id)) live.set(e.id, make(e));
      const m = live.get(e.id);
      const shake = e.kind === 'falling' && e.state === 'tell' ? 0.05 * Math.sin(clock * 45) : 0;
      m.body.position.set(e.pos[0] + shake, e.pos[1], e.pos[2]);
      if (e.kind === 'falling') { if (e.state === 'live') { m.body.rotation.x += dt * 4; m.body.rotation.z += dt * 2.5; } }
      else if (e.kind === 'rope' || e.kind === 'lamp') m.body.rotation.z = 0.05 * Math.sin(clock * 1.7);
      if (e.kind === 'barricade') m.body.scale.y = 0.35 + 0.65 * Math.max(0, e.hp) / 8; // a plank off per shot
      if (e.kind === 'barrel') { // after 12 s the barrel the barricade leans on starts to pulse
        const lit = (game.pieces || []).some((b) => b.kind === 'barricade' && b.fuel === e.id && b.state === 'live' && b.t >= 12);
        const k = lit ? 1 + 0.09 * Math.sin(clock * 7) : 1;
        m.body.scale.setScalar(k); m.hoops?.scale.setScalar(k);
      }
      m.out = e.kind === 'bell' && e.state !== 'live'; // a rung or leaving bell is no target
      if (e.kind === 'bell') { // drops in, sways; rung it swings hard; unrung it swings up and out
        const gone = e.state === 'leave' ? e.t * e.t * 9 : 0;
        m.body.position.y += gone + (e.state === 'live' ? Math.max(0, 0.3 - e.t) * 4 : 0);
        m.body.rotation.z = e.state === 'rung' ? 0.9 * Math.exp(-3 * e.t) * Math.sin(e.t * 18) : e.state === 'leave' ? e.t * 1.6 : 0.16 * Math.sin(clock * 3);
      }
      m.hoops?.position.copy(m.body.position);
      if (m.chain) {
        m.chain.position.set(e.from[0], e.kind === 'bell' ? m.body.position.y + 0.3 : e.from[1] + 0.4, e.from[2]);
        m.chain.visible = e.state !== 'drop';
      }
    }
    for (const id of [...live.keys()]) if (!seen.has(id)) remove(id);
    syncPools(game);
  }

  // Ground lit by a fallen lamp or burning oil (game.zones with `fire`): one flickering light and a glow each.
  // main.js balanceLights() pads the point-light count, so adding these does not recompile materials.
  const pools = new Map();
  function syncPools(game) {
    const seen = new Set();
    for (const z of game.zones || []) {
      if (!z.fire) continue;
      seen.add(z.id);
      let p = pools.get(z.id);
      if (!p) {
        p = { disc: new THREE.Mesh(discGeo, glow.clone()), light: new THREE.PointLight(0xff8a3a, 0, z.radius * 2.4, 1) };
        p.disc.position.set(z.center[0], z.center[1] - 0.94, z.center[2]);
        p.disc.scale.setScalar(z.radius);
        p.light.position.set(z.center[0], z.center[1] + 0.4, z.center[2]);
        scene.add(p.disc, p.light);
        pools.set(z.id, p);
      }
      const fade = z.until ? Math.min(1, Math.max(0, (z.until - game.t) / 2)) : 1; // gutters out over 2 s
      const flicker = 0.85 + 0.15 * Math.sin(clock * 13 + z.center[0]) * Math.sin(clock * 7);
      p.light.intensity = 14 * fade * flicker;
      p.disc.material.opacity = 0.45 * fade * flicker;
    }
    for (const id of [...pools.keys()]) if (!seen.has(id)) removePool(id);
  }
  function removePool(id) {
    const p = pools.get(id);
    scene.remove(p.disc, p.light);
    p.disc.material.dispose();
    pools.delete(id);
  }

  // the outline hull and hoops are what the player sees too
  const pickables = () => [...live.values()].filter((m) => !m.out).flatMap((m) => [m.body, ...m.body.children, ...(m.chain?.visible ? [m.chain] : []), ...(m.hoops?.children ?? [])]);

  function dispose() {
    for (const id of [...live.keys()]) remove(id);
    for (const id of [...pools.keys()]) removePool(id);
    for (const o of warm) { scene.remove(o); for (const c of o.children) c.material?.dispose(); }
    for (const x of [bellGeo, brass, rockGeo, loadGeo, chainGeo, barrelGeo, lampGeo, discGeo, hoopGeo, glass, glow, red, stone, wood, iron]) x.dispose();
  }

  return { sync, pickables, dispose, warm };
}
