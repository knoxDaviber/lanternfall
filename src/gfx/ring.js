import * as THREE from 'three';

const TAU = Math.PI * 2;
const RADIUS = 0.45;
const ARC_THICK = 0.07;
const OUTLINE_THICK = 0.012;
const PIP_SIZE = 0.03;
const PIP_RING = 0.14;
const SEGS = 48;
const AMBER = 0xffc060;
const RED = 0xff4030;

export function createRing() {
  const group = new THREE.Group();
  group.visible = false;

  const amber = new THREE.Color(AMBER);
  const red = new THREE.Color(RED);

  const arcMat = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, depthTest: false });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthTest: false });
  const pipMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false });

  const arc = new THREE.Mesh(new THREE.RingGeometry(RADIUS - ARC_THICK, RADIUS, SEGS, 1, Math.PI / 2, TAU), arcMat);
  arc.renderOrder = 10;
  group.add(arc);

  const outline = new THREE.Mesh(
    new THREE.RingGeometry(RADIUS - OUTLINE_THICK / 2, RADIUS + OUTLINE_THICK / 2, SEGS),
    outlineMat
  );
  outline.renderOrder = 10;
  group.add(outline);

  const pipGeo = new THREE.CircleGeometry(PIP_SIZE, 10);
  const pips = [];
  let pipTotal = -1;
  let lastFrac = -1;

  function ensurePips(n) {
    while (pips.length < n) {
      const pip = new THREE.Mesh(pipGeo, pipMat);
      pip.renderOrder = 10;
      group.add(pip);
      pips.push(pip);
    }
  }

  function layoutPips(total) {
    for (let i = 0; i < pips.length; i++) {
      const a = Math.PI / 2 - (i * TAU) / total;
      pips[i].position.set(Math.cos(a) * PIP_RING, Math.sin(a) * PIP_RING, 0);
    }
  }

  function update(countdown, camera, t) {
    if (!countdown || countdown.state !== 'active') {
      group.visible = false;
      return;
    }
    group.visible = true;

    const [x, y, z] = countdown.pos;
    group.position.set(x, y + 0.6, z);
    group.lookAt(camera.position);

    const time = countdown.time;
    const frac = time > 0 ? Math.min(1, Math.max(0, countdown.left / time)) : 0;

    if (Math.abs(frac - lastFrac) > 0.01) {
      lastFrac = frac;
      arc.geometry.dispose();
      arc.geometry = new THREE.RingGeometry(
        RADIUS - ARC_THICK,
        RADIUS,
        SEGS,
        1,
        Math.PI / 2,
        Math.max(frac * TAU, 1e-4)
      );
    }

    arc.visible = countdown.jam <= 0 || Math.floor(t / 0.1) % 2 === 0;
    arcMat.color.copy(frac < 0.25 ? red : amber);

    const hits = Math.max(1, countdown.hits);
    if (hits !== pipTotal) {
      pipTotal = hits;
      ensurePips(hits);
      layoutPips(hits);
    }
    ensurePips(countdown.need);
    for (let i = 0; i < pips.length; i++) pips[i].visible = i < countdown.need;

    const scale = 1 + 0.06 * Math.sin(t * (4 + 14 * (1 - frac)));
    group.scale.setScalar(scale);
  }

  function dispose() {
    for (const pip of pips) group.remove(pip);
    pips.length = 0;
    group.remove(arc);
    group.remove(outline);
    arc.geometry.dispose();
    outline.geometry.dispose();
    pipGeo.dispose();
    arcMat.dispose();
    outlineMat.dispose();
    pipMat.dispose();
  }

  return { group, update, dispose };
}
