// B10: the painted boards beside the rail. Rough planks, white hand paint, a small lamp on top (emissive only: no point light).
import * as THREE from 'three';
import { BOARD } from '../core/boards.js';
import { applyGrime } from './grime.js';

const PX = 213; // canvas pixels per metre of board

function paint(cv, text, seed) {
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
  const size = Math.round((0.25 * PX) / 0.68); // cap height of the letters is about 0.68 of the font size
  g.font = `${size}px 'IM Fell English SC', Georgia, serif`;
  const lines = [], max = W - 36;
  for (const w of text.split(' ')) {
    const t = lines.length ? `${lines.at(-1)} ${w}` : w;
    if (lines.length && g.measureText(t).width <= max * 1.15) lines[lines.length - 1] = t; else lines.push(w);
  }
  const step = Math.min(size * 0.98, (H - 46) / lines.length);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((line, i) => {
    const sx = Math.min(1, max / g.measureText(line).width);
    g.save(); g.translate(W / 2 + rnd() * 8 - 4, (H - 30) / 2 - ((lines.length - 1) * step) / 2 + i * step); g.rotate((rnd() - 0.5) * 0.035); g.scale(sx, 1);
    g.lineWidth = 3; g.strokeStyle = '#cfc6ae'; g.strokeText(line, 0, 0);
    g.fillStyle = '#cfc6ae'; g.fillText(line, 0, 0);
    g.restore();
    if (rnd() < 0.6) { g.fillStyle = 'rgba(207,198,174,.8)'; g.fillRect(W / 2 + (rnd() - 0.5) * W * 0.5, (H - 30) / 2 - ((lines.length - 1) * step) / 2 + i * step + size * 0.3, 3, 10 + rnd() * 18); } // a run of paint
  });
  // the hand mark of whoever painted it
  g.save(); g.translate(W - 58, H - 30); g.rotate(-0.25); g.fillStyle = g.strokeStyle = '#b4563a'; g.lineCap = 'round'; g.lineWidth = 6;
  g.beginPath(); g.ellipse(0, 4, 13, 14, 0, 0, 7); g.fill();
  for (const [x0, x1, y1] of [[-11, -25, -2], [-7, -12, -22], [0, 0, -26], [7, 11, -22], [11, 21, -13]]) { g.beginPath(); g.moveTo(x0, 0); g.lineTo(x1, y1); g.stroke(); }
  g.restore();
}

export function createBoards(scene, list = []) {
  const group = new THREE.Group();
  const own = [];
  const keep = (x) => { own.push(x); return x; };
  if (list.length) {
    const wood = keep(new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 }));
    applyGrime(wood, { kind: 'timber' });
    const flame = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.7), toneMapped: false }));
    const iron = keep(new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.8 }));
    const box = (w, h, d, m, x, y, z, to) => { const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), m); o.position.set(x, y, z); to.add(o); return o; };
    list.forEach((b, i) => {
      const g = new THREE.Group();
      g.position.set(b.pos[0], b.pos[1], b.pos[2]);
      g.rotation.y = b.yaw;
      const cv = document.createElement('canvas');
      cv.width = Math.round(BOARD.w * PX); cv.height = Math.round(BOARD.h * PX);
      paint(cv, b.text, 97 + i * 31);
      const tex = keep(new THREE.CanvasTexture(cv));
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      // the paint answers the lamp over it: a low self-light, so it reads without a point light
      const face = keep(new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffe2b0, emissiveMap: tex, emissiveIntensity: 0.22, roughness: 1 }));
      box(BOARD.w, BOARD.h, 0.08, wood, 0, BOARD.y, -0.02, g);
      const front = new THREE.Mesh(keep(new THREE.PlaneGeometry(BOARD.w, BOARD.h)), face);
      front.position.set(0, BOARD.y, 0.03); g.add(front);
      for (const x of [-0.95, 0.95]) box(0.12, BOARD.y + 0.6, 0.12, wood, x, (BOARD.y - 0.6) / 2, -0.12, g);
      const top = BOARD.y + BOARD.h / 2;
      box(0.05, 0.05, 0.34, iron, 0, top + 0.2, 0.08, g);
      box(0.11, 0.15, 0.11, flame, 0, top + 0.1, 0.24, g);
      box(0.19, 0.04, 0.19, iron, 0, top + 0.2, 0.24, g);
      group.add(g);
      document.fonts?.load("64px 'IM Fell English SC'").then(() => { paint(cv, b.text, 97 + i * 31); tex.needsUpdate = true; }).catch(() => {});
    });
  }
  scene.add(group);
  return { group, dispose() { scene.remove(group); for (const x of own) x.dispose(); } };
}
