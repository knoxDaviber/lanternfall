// F5 — src/gfx/hands.js
// Hands and long guns for the viewmodel. Replaces the box/capsule "sausages" in
// src/gfx/viewmodel.js (lines 125-145 and 224-250). Low-poly but organic:
// tapered LatheGeometry limbs, squashed SphereGeometry palms. Units: metres,
// hand about 0.09 long. No DOM. Materials come from the caller and are never
// cloned or created here.

import * as THREE from 'three';

const LATHE_SEGMENTS = 8;

// Tapered capsule: fat at the base, thinner toward the tip, rounded off at the
// end. Grows along +y from the origin.
function limbGeo(rBase, rTip, length) {
  const tip = Math.min(rTip, length * 0.5);
  const straight = Math.max(length - tip, 1e-4);
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(rBase, 0)];
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    pts.push(new THREE.Vector2(rBase + (tip - rBase) * Math.pow(t, 0.8), straight * t));
  }
  for (let i = 1; i <= 3; i++) {
    const a = (i / 3) * Math.PI * 0.5;
    pts.push(new THREE.Vector2(tip * Math.cos(a), straight + tip * Math.sin(a)));
  }
  return new THREE.LatheGeometry(pts, LATHE_SEGMENTS);
}

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

// Barrel / tube: a cylinder laid along z.
function barrelGeo(r, len) {
  const g = new THREE.CylinderGeometry(r, r, len, 12);
  g.rotateX(Math.PI / 2);
  return g;
}

// Stock: a box whose top vertices are raised into a rounded comb and whose
// height tapers from hFront to hBack along its length.
function stockGeo(len, w, hFront, hBack, comb) {
  const g = new THREE.BoxGeometry(w, 1, len, 1, 1, 14);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) / len + 0.5;
    const top = 0.004 + comb * t * t;
    p.setY(i, p.getY(i) > 0 ? top : top - (hFront + (hBack - hFront) * t));
  }
  g.computeVertexNormals();
  return g;
}

export function buildLongGun(kind, mats) {
  const gun = new THREE.Group();
  gun.name = 'long-gun';
  const scatter = kind === 'scattergun';

  // receiver: steel box with a thin plate on the flank
  const recLen = 0.14;
  const recZ = 0.02;
  const recRear = recZ + recLen / 2;
  gun.add(box(0.038, 0.05, recLen, mats.steel, 0, 0, recZ));
  gun.add(box(0.003, 0.03, recLen - 0.05, mats.steel, 0.0205, 0.002, recZ));

  if (scatter) {
    // two barrels side by side, wooden forend under them
    for (const x of [-0.007, 0.007]) {
      const b = new THREE.Mesh(barrelGeo(0.0085, 0.55), mats.steel);
      b.name = 'barrel';
      b.position.set(x, 0.013, -0.325);
      gun.add(b);
    }
    gun.add(box(0.036, 0.03, 0.17, mats.wood, 0, -0.009, -0.15));
  } else {
    const b = new THREE.Mesh(barrelGeo(0.0095, 0.5), mats.steel);
    b.name = 'barrel';
    b.position.set(0, 0.016, -0.29);
    gun.add(b);

    const tube = new THREE.Mesh(barrelGeo(0.0075, 0.44), mats.steel);
    tube.position.set(0, -0.005, -0.26);
    gun.add(tube);

    gun.add(box(0.032, 0.026, 0.14, mats.wood, 0, -0.004, -0.13));

    const lever = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 18), mats.steel);
    lever.geometry.rotateY(Math.PI / 2);
    lever.position.set(0, -0.052, 0.02);
    gun.add(lever);
  }

  // trigger guard (half torus) and trigger
  const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0035, 6, 18, Math.PI), mats.steel);
  guard.geometry.rotateZ(Math.PI);
  guard.geometry.rotateY(Math.PI / 2);
  guard.position.set(0, -0.024, 0.05);
  gun.add(guard);
  gun.add(box(0.006, 0.022, 0.008, mats.steel, 0, -0.022, 0.044));

  // walnut stock with a rounded comb, and its pistol grip
  const stockLen = scatter ? 0.28 : 0.26;
  const stock = new THREE.Mesh(stockGeo(stockLen, 0.034, 0.05, 0.03, 0.024), mats.wood);
  stock.position.set(0, 0.01, recRear + stockLen / 2);
  gun.add(stock);

  const grip = box(0.026, 0.085, 0.036, mats.wood, 0, -0.052, recRear + 0.016);
  grip.rotation.x = -0.3;
  gun.add(grip);

  return gun;
}
