// B10: the painted boards beside the rail. Rough planks, white hand paint, a small lamp on top (emissive only: no point light).
import * as THREE from 'three';
import { BOARD, boardLines } from '../core/boards.js';
import { applyGrime } from './grime.js';

const PX = 213; // canvas pixels per metre of board

function paint(cv, text, seed, w) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  let k = seed >>> 0;
  const rnd = () => (k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296;
  const planks = 5;
  for (let i = 0; i < planks; i++) { // boards nailed edge to edge, each its own brown, with grain
    const y = (i * H) / planks, v = 46 + Math.floor(rnd() * 22);
    g.fillStyle = `rgb(${v + 14},${v},${v - 14})`; g.fillRect(0, y, W, H / planks);
    g.strokeStyle = 'rgba(15,10,6,.55)';
    for (let j = 0; j < 7; j++) { const gy = y + rnd() * (H / planks); g.beginPath(); g.moveTo(rnd() * W, gy); g.lineTo(rnd() * W, gy + rnd() * 3 - 1.5); g.stroke(); }
    g.fillStyle = '#0d0a08'; g.fillRect(0, y, W, 3);
    g.beginPath(); g.arc(14, y + H / planks / 2, 4, 0, 7); g.arc(W - 14, y + H / planks / 2, 4, 0, 7); g.fill();
  }
  const fit = boardLines(text, w), cap = fit.letter * PX, size = Math.round(cap / 0.7), step = fit.pitch * PX, max = W * 0.84;
  g.font = `${size}px 'IM Fell English SC', Georgia, serif`;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  fit.lines.forEach((line, i) => {
    const sx = Math.min(1, max / g.measureText(line).width); // the fallback font may run wider
    const y = H / 2 + (i - (fit.lines.length - 1) / 2) * step; // middle of the capitals
    g.save(); g.translate(W / 2 + rnd() * 8 - 4, y); g.rotate((rnd() - 0.5) * 0.03); g.scale(sx, 1);
    g.lineWidth = 3; g.strokeStyle = '#cfc6ae'; g.strokeText(line, 0, cap / 2);
    g.fillStyle = '#cfc6ae'; g.fillText(line, 0, cap / 2);
    g.restore();
    if (i === fit.lines.length - 1 && rnd() < 0.6) { g.fillStyle = 'rgba(207,198,174,.8)'; g.fillRect(W / 2 + (rnd() - 0.5) * W * 0.5, y + cap / 2, 3, 6 + rnd() * 12); } // a run of paint
  });
  // the hand mark of whoever painted it
  g.save(); g.translate(W - 58, H - 30); g.rotate(-0.25); g.fillStyle = g.strokeStyle = '#b4563a'; g.lineCap = 'round'; g.lineWidth = 6;
  g.beginPath(); g.ellipse(0, 4, 13, 14, 0, 0, 7); g.fill();
  for (const [x0, x1, y1] of [[-11, -25, -2], [-7, -12, -22], [0, 0, -26], [7, 11, -22], [11, 21, -13]]) { g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, y1); g.stroke(); }
  g.restore();
}

// a piece of an old sign: faded paint, one end snapped off in splinters
function paintScrap(cv, text, seed) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  let k = seed >>> 0;
  const rnd = () => (k = (Math.imul(k, 1664525) + 1013904223) >>> 0) / 4294967296;
  g.clearRect(0, 0, W, H);
  g.beginPath(); g.moveTo(0, 0); g.lineTo(W * 0.86, 0);
  for (let y = 0; y <= H; y += H / 6) g.lineTo(W * (0.72 + rnd() * 0.27), y);
  g.lineTo(0, H); g.closePath(); g.save(); g.clip();
  g.fillStyle = '#4a3b2a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(15,10,6,.6)';
  for (let j = 0; j < 26; j++) { const y = rnd() * H; g.beginPath(); g.moveTo(rnd() * W, y); g.lineTo(rnd() * W, y + rnd() * 4 - 2); g.stroke(); }
  g.fillStyle = '#0d0a08'; g.fillRect(0, H / 2, W, 3);
  g.font = `${Math.round(H * 0.46)}px 'IM Fell English SC', Georgia, serif`;
  g.textBaseline = 'middle'; g.fillStyle = 'rgba(150,134,105,.75)'; g.fillText(text, 14, H / 2);
  for (let j = 0; j < 40; j++) { g.fillStyle = 'rgba(74,59,42,.8)'; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 6, 2 + rnd() * 3); } // flaked paint
  g.restore();
}

function addLitter(group, list, keep) {
  const post = keep(new THREE.MeshStandardMaterial({ color: 0x3a2d20, roughness: 1 }));
  const plank = keep(new THREE.PlaneGeometry(1, 0.36)), stake = keep(new THREE.BoxGeometry(0.08, 0.85, 0.08));
  const faces = new Map(); // one texture a wording
  const face = (text) => {
    if (!faces.has(text)) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 90;
      paintScrap(cv, text, 31 + faces.size * 17);
      const tex = keep(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace;
      faces.set(text, keep(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffe2b0, emissiveMap: tex, emissiveIntensity: 0.14, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 })));
    }
    return faces.get(text);
  };
  list.forEach((b, i) => {
    const g = new THREE.Group(), tilt = ((i * 37) % 11 - 5) / 20;
    g.position.set(b.pos[0], b.pos[1], b.pos[2]); g.rotation.y = b.yaw;
    const m = new THREE.Mesh(plank, face(b.text));
    if (b.lean) { // still on its stake, hanging askew
      const s = new THREE.Mesh(stake, post); s.position.set(-0.22, 0.4, -0.05); s.rotation.z = tilt * 0.6; g.add(s);
      m.position.set(0, 0.72, 0); m.rotation.z = tilt + (i % 2 ? 0.3 : -0.3);
    } else { // thrown down flat
      m.position.set(0, 0.04, 0); m.rotation.set(-Math.PI / 2 + tilt * 0.2, 0, tilt * 3);
    }
    g.add(m); group.add(g);
  });
}

export function createBoards(scene, list = [], litter = []) {
  const group = new THREE.Group();
  group.name = 'boards'; // the clip check leaves these out
  const own = [];
  const keep = (x) => { own.push(x); return x; };
  if (list.length) {
    const wood = keep(new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }));
    applyGrime(wood, { kind: 'timber' });
    const flame = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.4, 0.5), toneMapped: false }));
    const iron = keep(new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.8 }));
    const box = (w, h, d, m, x, y, z, to) => { const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), m); o.position.set(x, y, z); to.add(o); return o; };
    list.forEach((b, i) => {
      const g = new THREE.Group();
      g.position.set(b.pos[0], b.pos[1], b.pos[2]);
      g.rotation.y = b.yaw;
      const w = b.w ?? BOARD.w, h = boardLines(b.text, w).h, mid = BOARD.y - BOARD.h / 2 + h / 2; // a long text stands taller, on the same foot
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * PX); cv.height = Math.round(h * PX);
      paint(cv, b.text, 97 + i * 31, w);
      const tex = keep(new THREE.CanvasTexture(cv));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      // the paint answers the lamp over it: a low self-light, so it reads without a point light
      const face = keep(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffe2b0, emissiveMap: tex, emissiveIntensity: 0.22, roughness: 1 }));
      box(w, h, 0.08, wood, 0, mid, -0.02, g);
      const front = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), face);
      front.position.set(0, mid, 0.03); g.add(front);
      for (const x of [0.25 - w / 2, w / 2 - 0.25]) box(0.12, BOARD.y + 0.6, 0.12, wood, x, (BOARD.y - 0.6) / 2, -0.12, g);
      const top = mid + h / 2; // the lamp stands well over the planks: its glow covers no letter
      box(0.05, 0.3, 0.05, iron, 0, top + 0.15, -0.02, g);
      box(0.05, 0.05, 0.3, iron, 0, top + 0.44, 0.09, g);
      box(0.1, 0.13, 0.1, flame, 0, top + 0.33, 0.2, g);
      box(0.19, 0.04, 0.19, iron, 0, top + 0.42, 0.2, g);
      group.add(g);
      document.fonts?.load("64px 'IM Fell English SC'").then(() => { paint(cv, b.text, 97 + i * 31, w); tex.needsUpdate = true; }).catch(() => {});
    });
  }
  addLitter(group, litter, keep);
  scene.add(group);
  return { group, dispose() { scene.remove(group); for (const x of own) x.dispose(); } };
}
