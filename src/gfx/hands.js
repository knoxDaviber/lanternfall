// F5 — src/gfx/hands.js
// Hands and long guns for the viewmodel. Replaces the box/capsule "sausages" in
// src/gfx/viewmodel.js (lines 125-145 and 224-250). Low-poly but organic:
// tapered LatheGeometry limbs, squashed SphereGeometry palms. Units: metres,
// hand about 0.09 long. No DOM. Materials come from the caller and are never
// cloned or created here.

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const BACK = new THREE.Vector3(0, 0, 1);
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

// Squashed sphere: the palm pad.
function palmGeo(r) {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.scale(1, 0.7, 1.1);
  return g;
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

// Forearm: sleeve lathe with the wider cuff end at the wrist, tapering away.
function sleeveMesh(mat, rCuff, rArm, length, dir, at) {
  const m = new THREE.Mesh(limbGeo(rCuff, rArm, length), mat);
  m.position.copy(at);
  m.quaternion.setFromUnitVectors(UP, dir);
  return m;
}

// A finger: knuckle sphere plus two tapered segments, the joint curled round.
function finger(mat, o) {
  const { x, y, z, r, l1, l2, curl, rx = 0, ry = 0, rz = 0 } = o;
  const root = new THREE.Group();
  root.position.set(x, y, z);
  root.rotation.set(rx, ry, rz);
  root.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.2, 8, 6), mat));
  root.add(new THREE.Mesh(limbGeo(r, r * 0.85, l1), mat));
  const joint = new THREE.Object3D();
  joint.position.y = l1 * 0.95;
  joint.rotation.x = curl;
  root.add(joint);
  joint.add(new THREE.Mesh(limbGeo(r * 0.85, r * 0.68, l2), mat));
  return root;
}

export function buildHandL(mats) {
  const hand = new THREE.Group();
  hand.name = 'hand-l';

  hand.add(new THREE.Mesh(palmGeo(0.034), mats.glove));

  // forearm leaving the palm toward -y/+z, length 0.2
  const armDir = new THREE.Vector3(0, -0.55, 0.83).normalize();
  const cuffAt = new THREE.Vector3(0, -0.014, 0.008);
  hand.add(sleeveMesh(mats.sleeve, 0.05, 0.034, 0.2, armDir, cuffAt));

  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.01, 5, 14), mats.glove);
  cuff.position.copy(cuffAt).addScaledVector(armDir, 0.014);
  cuff.quaternion.setFromUnitVectors(BACK, armDir);
  hand.add(cuff);

  // four fingers 0.013 apart along x, curled 80 degrees round the bail
  for (let i = 0; i < 4; i++) {
    hand.add(finger(mats.glove, {
      x: -0.0195 + i * 0.013, y: -0.014, z: -0.03,
      rx: Math.PI - 0.12, r: 0.0085 - i * 0.0004,
      l1: 0.026, l2: 0.022, curl: -1.4,
    }));
  }

  // thumb on the -x side, wrapped over
  hand.add(finger(mats.glove, {
    x: -0.03, y: -0.004, z: 0.014,
    rx: Math.PI * 0.72, rz: 0.55, r: 0.011,
    l1: 0.028, l2: 0.023, curl: -1.0,
  }));

  return hand;
}

export function buildHandR(mats) {
  const hand = new THREE.Group();
  hand.name = 'hand-r';

  const palm = new THREE.Mesh(palmGeo(0.032), mats.glove);
  palm.position.set(0.006, 0, 0.028);
  hand.add(palm);

  // three fingers curled round the front of the grip
  for (let i = 0; i < 3; i++) {
    hand.add(finger(mats.glove, {
      x: 0.024, y: 0.016 - i * 0.016, z: 0.012 - i * 0.002,
      rx: -0.1 - i * 0.06, rz: Math.PI * 0.5, r: 0.0082 - i * 0.0006,
      l1: 0.024, l2: 0.02, curl: -1.15 - i * 0.12,
    }));
  }

  // index finger straight along the trigger guard
  hand.add(finger(mats.glove, {
    x: 0.019, y: 0.03, z: 0.012,
    rx: -Math.PI * 0.5 - 0.18, rz: 0.12, r: 0.0086,
    l1: 0.027, l2: 0.022, curl: -0.3,
  }));

  // thumb over the hammer side
  hand.add(finger(mats.glove, {
    x: -0.014, y: 0.026, z: 0.026,
    rx: -Math.PI * 0.5 + 0.25, rz: 0.4, r: 0.011,
    l1: 0.028, l2: 0.023, curl: -0.55,
  }));

  // forearm going back and down
  const armDir = new THREE.Vector3(0.12, -0.72, 0.68).normalize();
  hand.add(sleeveMesh(mats.sleeve, 0.045, 0.03, 0.16, armDir, new THREE.Vector3(0.012, -0.02, 0.04)));

  return hand;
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
