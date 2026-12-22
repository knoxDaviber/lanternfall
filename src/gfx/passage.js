// A4: the fork you can see: three identical gatehouse tunnels with plank doors, and the points lever at the table.
// Plain UV textures, never grime.js: its pattern hangs on world space and would jump with the cart. No lights.
import * as THREE from 'three';
import { PASSAGE, passageSpans, doorOpen } from '../core/passage.js';

const SWING = 1.75; // radians a leaf turns

// loaded once and kept: a texture still on its way draws black, so it is fetched when the game boots
const textures = new Map();
function tex(name) {
  if (!textures.has(name)) {
    const t = new THREE.TextureLoader().load(`assets/tex/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    textures.set(name, t);
  }
  return textures.get(name);
}
if (typeof document !== 'undefined') { tex('stone'); tex('timber'); }

export function createPassages({ group, level, frameAt, quatTo, total, occluders }) {
  const own = [], keep = (x) => { own.push(x); return x; };
  const std = (o) => keep(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...o }));
  const stoneMap = tex('stone'); // a little of its own light, as moonlit stone: unlit it read as a black slab from the table
  const stone = std({ map: stoneMap, color: 0xb8bac0, emissive: 0x7888b0, emissiveMap: stoneMap, emissiveIntensity: 0.35 }), wood = std({ map: tex('timber'), color: 0xc4ac94 });
  const iron = std({ color: 0x4e4640, roughness: 0.6, metalness: 0.5 });
  // a box whose picture repeats every 2.4 m on every face, so nothing is stretched; `turn` stands the grain upright
  const box = (w, h, d, m, x, y, z, to, turn = false) => {
    const g = keep(new THREE.BoxGeometry(w, h, d)), uv = g.attributes.uv;
    const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) { const [a, b] = sizes[Math.floor(i / 4)]; const u = uv.getX(i) * a / 2.4, v = uv.getY(i) * b / 2.4; uv.setXY(i, turn ? v : u, turn ? u : v); }
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); to.add(o); occluders.push(o); return o;
  };

  const { len, half, height, wall } = PASSAGE;
  const spans = passageSpans(level.fork, total);
  const doors = spans.map((s) => {
    const f = frameAt(s.a), p = new THREE.Group();
    p.position.copy(f.pos); p.quaternion.copy(quatTo(f.dir)); group.add(p); // local +z runs up the line
    for (const side of [-1, 1]) box(wall, height, len, stone, side * (half + wall / 2), height / 2, len / 2, p);
    box(half * 2 + wall * 2, 0.4, len, stone, 0, height + 0.2, len / 2, p);
    box(half * 2, 0.05, len, stone, 0, 0.05, len / 2, p); // its own floor over ground and gravel
    for (let z = 0.3; z < len; z += 0.65) box(2, 0.02, 0.22, wood, 0, 0.078, z, p);
    for (const z of [0, len]) { // the gatehouse face at each end
      for (const side of [-1, 1]) {
        box(2.4, 4.8, 0.6, stone, side * (half + 1.2), 2.4, z, p);
        box(1.1, 0.28, 0.64, wood, side * (half - 0.33), height - 0.36, z, p).rotation.z = side * 0.75; // the arch's braces
      }
      box(half * 2, 1.4, 0.6, stone, 0, height + 0.7, z, p);
      box(half * 2 + 5, 0.3, 0.9, wood, 0, 4.95, z, p);
    }
    return [-1, 1].map((side) => {
      const hinge = new THREE.Group(); hinge.position.set(side * half, 0, len / 2 + PASSAGE.door); p.add(hinge);
      const w = half / 6;
      for (let i = 0; i < 6; i++) box(w - 0.02, height - 0.14 - (i % 2) * 0.05, 0.12, wood, -side * w * (i + 0.5), height / 2 + 0.04, 0, hinge, true);
      for (const y of [0.6, 2.5]) box(half - 0.05, 0.13, 0.18, iron, -side * half / 2, y, 0, hinge);
      return { hinge, side };
    });
  });

  // ---- the lever -----------------------------------------------------------
  const painted = (lines) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 144;
    const draw = () => {
      const g = cv.getContext('2d');
      g.fillStyle = '#4a3524'; g.fillRect(0, 0, 256, 144);
      g.fillStyle = '#1a120c'; for (const y of [48, 96]) g.fillRect(0, y, 256, 3);
      g.fillStyle = '#efe6cc'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = "50px 'IM Fell English SC', Georgia, serif";
      lines.forEach((t, i) => g.fillText(t, 128, 72 + (i - (lines.length - 1) / 2) * 58, 236));
    };
    draw();
    const t = keep(new THREE.CanvasTexture(cv)); t.colorSpace = THREE.SRGBColorSpace;
    document.fonts?.load("50px 'IM Fell English SC'").then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
    return std({ map: t, emissive: 0xffe2b0, emissiveMap: t, emissiveIntensity: 0.5 });
  };
  const lever = new THREE.Group(), at = level.fork.lever;
  lever.position.set(at.pos[0], at.pos[1], at.pos[2]); lever.rotation.y = at.yaw; // local +z faces the cart as it comes
  lever.userData.hit = { kind: 'switch', id: 'switch' };
  group.add(lever);
  const pale = std({ color: 0x8a8f96, roughness: 0.5, metalness: 0.4, emissive: 0x9fb4c8, emissiveIntensity: 0.45 });
  const red = std({ color: 0x8a3a28, emissive: 0xc8452f, emissiveIntensity: 0.7 });
  box(0.55, 0.22, 0.55, pale, -0.55, 0.11, 0, lever);
  const arm = new THREE.Group(); arm.position.set(-0.55, 0.2, 0); arm.rotation.z = 0.28; lever.add(arm);
  box(0.11, 1.15, 0.11, pale, 0, 0.57, 0, arm);
  box(0.24, 0.24, 0.24, red, 0, 1.22, 0, arm);
  box(0.12, 1.2, 0.12, wood, 0.35, 0.6, -0.04, lever);
  const sign = new THREE.Group(); sign.position.set(0.35, 1.45, 0); lever.add(sign);
  box(1.16, 0.68, 0.06, wood, 0, 0, 0, sign);
  const face = (m, ry) => { const o = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.1, 0.62)), m); o.position.z = ry ? -0.035 : 0.035; o.rotation.y = ry; sign.add(o); occluders.push(o); };
  face(painted(['LOW', 'STREET']), 0);
  face(painted(['CART', 'TURNS']), Math.PI);
  const glow = document.createElement('canvas'); glow.width = glow.height = 64;
  { const g = glow.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(170,195,220,.38)'); r.addColorStop(1, 'rgba(170,195,220,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
  const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(new THREE.CanvasTexture(glow)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  halo.scale.set(3, 3, 1); halo.position.set(0, 1.1, -0.3); lever.add(halo);

  let thrown = 0, shut = null;
  return {
    /** → true on the frame the cart bumps a pair of doors. */
    update(dt, game) {
      if (!game) return false;
      const cart = game.rider.u * total;
      let bang = false;
      const now = spans.map((s, i) => {
        const open = doorOpen(cart, s.door);
        for (const { hinge, side } of doors[i]) hinge.rotation.y = side * SWING * open * (2 - open);
        if (shut?.[i] === 0 && open > 0) bang = true;
        return open;
      });
      shut = now;
      thrown = game.route === 'side' ? Math.min(1, thrown + dt / 0.4) : 0;
      arm.rotation.z = 0.28 - thrown * thrown * 1.75;
      sign.rotation.y = Math.PI * thrown * thrown * (3 - 2 * thrown);
      halo.visible = !thrown;
      lever.userData.hit = thrown ? undefined : { kind: 'switch', id: 'switch' };
      return bang;
    },
    dispose() { for (const x of own) x.dispose(); },
  };
}
