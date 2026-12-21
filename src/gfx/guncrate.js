// B3: a gun crate: a 0.9 m wooden box with the long gun lying on it, a pale rim, the name painted on the front.
import * as THREE from 'three';

const labels = new Map(); // one painted name per gun, kept for the whole game
function label(gun) {
  if (labels.has(gun)) return labels.get(gun);
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#4a3420'; x.fillRect(0, 0, 256, 64);
  x.fillStyle = '#f0e2c0'; x.font = 'bold 44px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(gun === 'lever' ? 'RIFLE' : 'SHOTGUN', 128, 36, 240);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  labels.set(gun, t);
  return t;
}

export function crateMesh(gun) {
  const group = new THREE.Group();
  const flat = (r, g, b, extra) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false, ...extra });
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; group.add(m); return m; };
  const wood = flat(0.2, 0.115, 0.05), slat = flat(0.34, 0.21, 0.09), steel = flat(0.16, 0.18, 0.23), stock = flat(0.55, 0.2, 0.05);
  const box = new THREE.BoxGeometry(0.9, 0.34, 0.4);
  add(box, wood, 0, 0, 0);
  for (const y of [-0.15, 0.15]) add(new THREE.BoxGeometry(0.93, 0.05, 0.43), slat, 0, y, 0);
  for (const x of [-0.43, 0.43]) add(new THREE.BoxGeometry(0.06, 0.34, 0.43), slat, x, 0, 0);
  add(box, flat(0.8, 0.76, 0.62, { side: THREE.BackSide }), 0, 0, 0).scale.set(1.03, 1.06, 1.05); // the pale rim
  add(new THREE.PlaneGeometry(0.68, 0.17), new THREE.MeshBasicMaterial({ map: label(gun), toneMapped: false }), 0, 0, 0.222);
  // the gun itself, raised above the lid on two blocks so its outline reads against the dark
  for (const x of [-0.3, 0.3]) add(new THREE.BoxGeometry(0.06, 0.1, 0.1), slat, x, 0.22, 0);
  const lid = group.children.length;
  const barrel = new THREE.CylinderGeometry(0.022, 0.022, 0.6, 8);
  for (const y of gun === 'lever' ? [0.29] : [0.265, 0.315]) add(barrel, steel, 0.13, y, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(0.2, 0.09, 0.06), steel, -0.24, 0.28, 0);
  add(new THREE.BoxGeometry(0.26, 0.11, 0.055), stock, -0.45, 0.255, 0, 0.22);
  if (gun === 'lever') add(new THREE.TorusGeometry(0.05, 0.012, 6, 12), steel, -0.22, 0.215, 0);
  else add(new THREE.BoxGeometry(0.22, 0.055, 0.075), stock, 0.02, 0.24, 0);
  for (const m of group.children.slice(lid)) m.position.y += 0.07;
  return group;
}
