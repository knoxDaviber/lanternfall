// src/gfx/fx.js — particles, projectile visuals, rain, motes.
// Presentation only: reads game state, never mutates it.
import * as THREE from 'three';
import { outlineHull } from './rim.js';
import { crateMesh } from './guncrate.js';
import { playerPos } from '../core/game.js';
import { passageSpans, inPassage } from '../core/passage.js';

const GLOW_CAP = 3000;
const DUST_CAP = 3000;
// soft, thin smoke for the big puffs (a hard-edged point at this size reads as snow)
const MIST_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float a = vAlpha * 0.4 * smoothstep(1.0, 0.0, length(gl_PointCoord - 0.5) * 2.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
}`;
const RAIN_COUNT = 1500;
const MOTE_COUNT = 300;
const MAX_DROP_LIGHTS = 6;

// Attribute names 'color'/'size'/'alpha' are custom; vertexColors stays false
// so three.js does not pre-declare a 'color' attribute in the shader prefix.
const PARTICLE_VERT = `
attribute vec3 color;
attribute float size;
attribute float alpha;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = color;
  vAlpha = alpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = min(size * (300.0 / -mv.z), 14.0); // claude: motes near the lens became huge blobs
  gl_Position = projectionMatrix * mv;
}`;

const GLOW_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * smoothstep(1.0, 0.15, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

const DUST_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vAlpha * smoothstep(1.0, 0.3, d);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
}`;

function makeSystem(cap, frag, blending, maxPx = 14) {
  const pos = new Float32Array(cap * 3);
  const col = new Float32Array(cap * 3);
  const size = new Float32Array(cap);
  const alpha = new Float32Array(cap);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  geo.setDrawRange(0, cap);
  const mat = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT.replace('14.0', maxPx.toFixed(1)),
    fragmentShader: frag,
    blending,
    transparent: true,
    depthWrite: false,
    toneMapped: blending === THREE.AdditiveBlending ? false : true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    cap, points, geo, mat,
    pos, col, size, alpha,
    vel: new Float32Array(cap * 3),
    life: new Float32Array(cap),
    maxLife: new Float32Array(cap),
    grav: new Float32Array(cap),
    drag: new Float32Array(cap),
    size0: new Float32Array(cap),
    head: 0,
  };
}

function spawn(sys, x, y, z, vx, vy, vz, r, g, b, sz, life, grav, drag) {
  const i = sys.head;
  sys.head = (i + 1) % sys.cap;
  const i3 = i * 3;
  sys.pos[i3] = x; sys.pos[i3 + 1] = y; sys.pos[i3 + 2] = z;
  sys.vel[i3] = vx; sys.vel[i3 + 1] = vy; sys.vel[i3 + 2] = vz;
  sys.col[i3] = r; sys.col[i3 + 1] = g; sys.col[i3 + 2] = b;
  sys.size0[i] = sz; sys.size[i] = sz;
  sys.life[i] = life; sys.maxLife[i] = life;
  sys.grav[i] = grav; sys.drag[i] = drag;
  sys.alpha[i] = 1;
}

function updateSystem(sys, dt) {
  const { pos, vel, life, maxLife, grav, drag, size, size0, alpha, cap } = sys;
  for (let i = 0; i < cap; i++) {
    if (life[i] <= 0) { if (alpha[i] !== 0) alpha[i] = 0; continue; }
    life[i] -= dt;
    const i3 = i * 3;
    const k = Math.max(0, 1 - drag[i] * dt);
    vel[i3] *= k; vel[i3 + 1] *= k; vel[i3 + 2] *= k;
    vel[i3 + 1] -= grav[i] * dt;
    pos[i3] += vel[i3] * dt;
    pos[i3 + 1] += vel[i3 + 1] * dt;
    pos[i3 + 2] += vel[i3 + 2] * dt;
    const t = life[i] / maxLife[i];
    alpha[i] = t * t * (3 - 2 * t); // smoothstep fade
    size[i] = size0[i] * (0.4 + 0.6 * t);
    if (life[i] <= 0) alpha[i] = 0;
  }
  sys.geo.attributes.position.needsUpdate = true;
  sys.geo.attributes.color.needsUpdate = true;
  sys.geo.attributes.size.needsUpdate = true;
  sys.geo.attributes.alpha.needsUpdate = true;
}

export function createFx(scene, camera) {
  const glow = makeSystem(GLOW_CAP, GLOW_FRAG, THREE.AdditiveBlending);
  const dust = makeSystem(DUST_CAP, DUST_FRAG, THREE.NormalBlending);
  const spark = makeSystem(256, GLOW_FRAG, THREE.AdditiveBlending, 48); // hit flashes: the one thing allowed to be big
  const mist = makeSystem(128, MIST_FRAG, THREE.NormalBlending, 64);
  const reek = makeSystem(320, MIST_FRAG, THREE.NormalBlending, 110); // smoke off whatever the light has hold of
  scene.add(glow.points, dust.points, spark.points, mist.points, reek.points);

  // --- projectile visuals -------------------------------------------------
  const projMeshes = new Map();   // id -> { group, blob, hit, light|null, kind }
  const lastProjPos = new Map();  // id -> THREE.Vector3 (kept after removal)
  const dropLights = [];          // live PointLights, capped
  const dropGeo = new THREE.IcosahedronGeometry(0.12, 1);
  const spitGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const hitGeoDrop = new THREE.SphereGeometry(0.35, 8, 6);
  const hitGeoSpit = new THREE.SphereGeometry(0.4, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ opacity: 0, transparent: true, depthWrite: false });
  const spitMat = new THREE.MeshStandardMaterial({ color: 0x1c1a1a, roughness: 0.25, metalness: 0.2, emissive: 0x2a0600, emissiveIntensity: 0.4 }); // wet black
  const crackGeo = new THREE.BoxGeometry(0.16, 0.012, 0.012);
  const crackMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.9, 0.15), toneMapped: false });

  function buildProjectile(p) {
    const group = new THREE.Group();
    let blob, hitGeo, cover = null, glint = null;
    if (p.crate) { // B3: a gun on a crate, standing still and facing the cart
      blob = crateMesh(p.crate);
      blob.scale.setScalar(1.3);
      group.rotation.y = Math.atan2(camera.position.x - p.pos[0], camera.position.z - p.pos[2]);
      hitGeo = new THREE.BoxGeometry(1.3, 0.9, 0.7);
    } else if (p.item === 'find') { // a wrapped ledger tied with cord: pale, square, nothing like an oil blob
      blob = new THREE.Group();
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.07), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.68, 0.5), toneMapped: false }));
      const cord = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.025, 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.05, 0.04), toneMapped: false }));
      book.rotation.z = cord.rotation.z = 0.25;
      blob.add(book, cord);
      blob.scale.setScalar(1.5); // readable at 10 m
      hitGeo = hitGeoDrop;
      if (p.find && p.find.hide) { // P9: the secret sits behind a real thing: a window frame, a ledge lip, or two timbers
        cover = new THREE.Group();
        const wood = new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.9 });
        const bar = (w, h, x, y, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), wood); m.position.set(x, y, z); cover.add(m); };
        if (p.find.hide === 'window') { bar(0.9, 0.12, 0, 0.42); bar(0.9, 0.14, 0, -0.4); bar(0.12, 0.9, -0.4, 0); bar(0.12, 0.9, 0.4, 0); bar(0.05, 0.8, 0, 0, 0.02); }
        else if (p.find.hide === 'timber') { bar(0.16, 1.4, -0.19, 0); bar(0.16, 1.4, 0.19, 0); bar(0.7, 0.1, 0, -0.12, 0.05); }
        else { bar(0.9, 0.08, 0, -0.17, -0.1); bar(0.9, 0.22, 0, -0.08, 0.1); }
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.04), new THREE.MeshStandardMaterial({ color: 0x3a2e22, roughness: 1 })); // a boarded patch of the wall behind it
        back.position.z = -0.12; cover.add(back);
        cover.position.z = 0.18;
        glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.4, 2), toneMapped: false }));
        glint.position.set(0.06, 0.1, 0.05);
      }
    } else if (p.kind === 'drop') {
      const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
      mat.color.setRGB(3, 1.6, 0.4); // overbright amber, blooms
      blob = new THREE.Mesh(dropGeo, mat);
      hitGeo = hitGeoDrop;
    } else { // a wet black glob with ember cracks: plainly thrown at you, never a red disc
      blob = new THREE.Group();
      blob.add(new THREE.Mesh(spitGeo, spitMat));
      for (let i = 0; i < 4; i++) {
        const crack = new THREE.Mesh(crackGeo, crackMat);
        crack.position.set(Math.cos(i * 1.7), Math.sin(i * 2.3), Math.cos(i * 3.1)).normalize().multiplyScalar(0.17);
        crack.lookAt(crack.position.clone().multiplyScalar(2));
        blob.add(crack);
      }
      blob.scale.setScalar(1.3);
      hitGeo = hitGeoSpit;
    }
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.hit = { kind: 'projectile', id: p.id };
    group.add(blob, hit);
    if (cover) group.add(cover);
    if (glint) group.add(glint);
    if (p.kind === 'drop' && !p.crate) { const m = blob.isMesh ? blob : blob.children[0]; outlineHull(m.geometry, m, 1.25); }
    group.position.fromArray(p.pos);
    scene.add(group);
    const entry = { group, blob, hit, light: null, kind: p.kind, cover, glint };
    if (p.kind === 'drop' && p.item !== 'find' && !p.crate && dropLights.length < MAX_DROP_LIGHTS) {
      const light = new THREE.PointLight(0xffae3b, 3, 4, 1);
      group.add(light);
      entry.light = light;
      dropLights.push(light);
    }
    projMeshes.set(p.id, entry);
    return entry;
  }

  function removeProjectile(id) {
    const e = projMeshes.get(id);
    if (!e) return;
    lastProjPos.set(id, e.group.position.clone());
    scene.remove(e.group);
    if (e.light) {
      const li = dropLights.indexOf(e.light);
      if (li >= 0) dropLights.splice(li, 1);
      e.light.intensity = 0;
    }
    e.blob.traverse((o) => { if (o.material) o.material.dispose(); }); // claude: shell tins are Groups; shared hit-sphere geos/mats are kept
    projMeshes.delete(id);
  }

  function syncProjectiles(game, dt, time) {
    const seen = projMeshes;
    for (const p of game.projectiles) {
      let e = seen.get(p.id);
      if (!e || e.kind !== p.kind) { if (e) removeProjectile(p.id); e = buildProjectile(p); }
      e.group.position.fromArray(p.pos);
      lastProjPos.set(p.id, e.group.position);
      if (p.crate) continue;
      e.blob.rotation.y += dt * 1.5;
      e.blob.rotation.x += dt * 0.7;
      if (p.item === 'find') { // glint every 0.8 s; the cover faces the cart
        if (e.glint) e.glint.visible = time % 0.8 < 0.12;
        if (e.cover) e.cover.rotation.y = Math.atan2(camera.position.x - p.pos[0], camera.position.z - p.pos[2]);
        continue;
      } // turns slowly in place; never pulses or flashes (its id is a string)
      if (p.kind === 'drop') {
        const pulse = 1 + 0.25 * Math.sin(time * 3 + p.id); // B4: slow, so it reads as "take me"
        e.blob.scale.setScalar(pulse);
        // flashing accelerates in the last second before fade (t > 3)
        if (p.t > 3) {
          const rate = 1 + (p.t - 3) * 10;
          const on = Math.sin(time * rate * Math.PI * 2) > 0;
          e.blob.visible = on;
          if (e.light) e.light.intensity = on ? 3 : 0.5;
        }
      } else {
        // ichor trail
        if (Math.random() < dt * 60) { // short smoke trail
          const q = e.group.position;
          spawn(dust, q.x, q.y, q.z,
            (Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.6, (Math.random() - 0.5) * 0.6,
            0.16, 0.14, 0.14, 0.2, 0.7, 1.5, 2);
        }
      }
    }
    for (const id of [...seen.keys()]) {
      if (!game.projectiles.some(p => p.id === id)) removeProjectile(id);
    }
  }

  // --- rain (outdoor) ------------------------------------------------------
  let rain = null;
  const rainPos = new Float32Array(RAIN_COUNT * 6);
  const rainSpeed = new Float32Array(RAIN_COUNT);
  function buildRain() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.25 });
    rain = new THREE.LineSegments(geo, mat);
    rain.frustumCulled = false;
    for (let i = 0; i < RAIN_COUNT; i++) resetRainDrop(i, true);
    scene.add(rain);
  }
  function resetRainDrop(i, initial) {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const x = cx + (Math.random() - 0.5) * 30;
    const z = cz + (Math.random() - 0.5) * 30;
    const y = initial ? cy - 10 + Math.random() * 20 : cy + 10;
    const i6 = i * 6;
    rainPos[i6] = x; rainPos[i6 + 1] = y; rainPos[i6 + 2] = z;
    rainPos[i6 + 3] = x; rainPos[i6 + 4] = y + 0.45; rainPos[i6 + 5] = z; // short streak
    rainSpeed[i] = 14;
  }
  const plankGeo = new THREE.BoxGeometry(0.7, 0.09, 0.16);
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.9, emissive: 0x401400, emissiveIntensity: 0.6 }); // charred, still glowing
  const debris = [];
  function updateDebris(dt) { // tumble, fall, shrink out over the last 0.4 s: nothing pops out of existence
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]; d.t += dt; d.vy -= 9 * dt;
      d.m.position.x += d.vx * dt; d.m.position.y = Math.max(d.floor, d.m.position.y + d.vy * dt); d.m.position.z += d.vz * dt;
      d.m.rotation.x += dt * 5; d.m.rotation.z += dt * 3;
      d.m.scale.setScalar(Math.max(0.01, Math.min(1, (d.life - d.t) / 0.4)));
      if (d.t >= d.life) { scene.remove(d.m); debris.splice(i, 1); }
    }
  }

  // A4: the cart jumped from one passage to the next: what is in the air goes with it
  function carry(from, to) {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
    if (rain) for (let i = 0; i < rainPos.length; i++) rainPos[i] += d[i % 3];
    for (let i = 0; i < dust.pos.length; i++) dust.pos[i] += d[i % 3];
  }

  function updateRain(dt) {
    if (!rain) return;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const i6 = i * 6;
      const dy = rainSpeed[i] * dt;
      rainPos[i6 + 1] -= dy; rainPos[i6 + 4] -= dy;
      if (rainPos[i6 + 1] < camera.position.y - 10) resetRainDrop(i, false);
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }

  // --- ambient motes -------------------------------------------------------
  // Persistent slots in the dust system; respawned inside a 10 m sphere round
  // the camera. Dim bone colour, normal blended: only visible in lantern light.
  const moteStart = DUST_CAP - MOTE_COUNT;
  function seedMotes() {
    for (let k = 0; k < MOTE_COUNT; k++) {
      const i = moteStart + k;
      const i3 = i * 3;
      dust.pos[i3] = camera.position.x + (Math.random() - 0.5) * 10;
      dust.pos[i3 + 1] = camera.position.y + (Math.random() - 0.5) * 10;
      dust.pos[i3 + 2] = camera.position.z + (Math.random() - 0.5) * 10;
      dust.vel[i3] = (Math.random() - 0.5) * 0.15;
      dust.vel[i3 + 1] = (Math.random() - 0.5) * 0.1;
      dust.vel[i3 + 2] = (Math.random() - 0.5) * 0.15;
      dust.col[i3] = 0.85; dust.col[i3 + 1] = 0.81; dust.col[i3 + 2] = 0.75; // #d9cfbf
      dust.size0[i] = 0.05; dust.size[i] = 0.05;
      dust.life[i] = 1e9; dust.maxLife[i] = 1e9; // immortal; alpha kept at 0.35
      dust.grav[i] = 0; dust.drag[i] = 0;
      dust.alpha[i] = 0.35;
    }
  }
  function updateMotes() {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let k = 0; k < MOTE_COUNT; k++) {
      const i = moteStart + k;
      const i3 = i * 3;
      const dx = dust.pos[i3] - cx, dy = dust.pos[i3 + 1] - cy, dz = dust.pos[i3 + 2] - cz;
      if (dx * dx + dy * dy + dz * dz > 100) { // 10 m sphere
        dust.pos[i3] = cx + (Math.random() - 0.5) * 10;
        dust.pos[i3 + 1] = cy + (Math.random() - 0.5) * 10;
        dust.pos[i3 + 2] = cz + (Math.random() - 0.5) * 10;
      }
    }
  }
  // Motes bypass the life-based fade: pin their alpha after each update.
  const dustUpdate = updateSystem;
  function updateDust(dt) {
    dustUpdate(dust, dt);
    for (let k = 0; k < MOTE_COUNT; k++) dust.alpha[moteStart + k] = 0.35;
  }

  // --- enemy position memory (for dispel / vanished) ----------------------
  const enemyPos = new Map(); // id -> THREE.Vector3

  // --- burst helpers -------------------------------------------------------
  const _target = new THREE.Vector3();
  function lanternTarget() {
    // camera lower-left, 0.6 m in front — where the viewmodel lantern sits
    _target.set(-0.35, -0.3, -0.6).applyMatrix4(camera.matrixWorld);
    return _target;
  }

  function ashBurst(p) {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.6;
      spawn(dust, p.x, p.y + Math.random() * 0.4, p.z,
        Math.cos(a) * r, 0.8 + Math.random() * 1.6, Math.sin(a) * r,
        0.05, 0.04, 0.04, 0.18 + Math.random() * 0.2, 1.2 + Math.random(), -0.4, 1.2);
    }
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.2;
      spawn(glow, p.x + Math.cos(a) * 0.2, p.y + Math.random() * 1.5, p.z + Math.sin(a) * 0.2, // spread up the body: a point burst reads as a lamp
        Math.cos(a) * r, 1 + Math.random() * 2, Math.sin(a) * r,
        1.0, 0.42, 0.16, 0.1 + Math.random() * 0.1, 0.6 + Math.random() * 0.5, 2.5, 1.5);
    }
    // two ember eye-sparks drifting up
    for (const side of [-0.12, 0.12]) {
      spawn(glow, p.x + side, p.y + 1.4, p.z, side * 0.4, 0.9, 0,
        1.0, 0.16, 0.1, 0.14, 0.9, 0.2, 0.5);
    }
  }

  function splatter(p) {
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 2.2;
      spawn(dust, p.x, p.y, p.z,
        Math.cos(a) * r, Math.random() * 1.5, Math.sin(a) * r,
        0.10, 0.02, 0.02, 0.15 + Math.random() * 0.15, 0.7 + Math.random() * 0.5, 3, 1);
    }
  }

  function smokePuff(p) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.8;
      spawn(dust, p.x, p.y + Math.random(), p.z,
        Math.cos(a) * r, 0.5 + Math.random(), Math.sin(a) * r,
        0.35, 0.36, 0.38, 0.3 + Math.random() * 0.3, 1.4 + Math.random() * 0.8, -0.3, 1.5);
    }
  }

  // What light is doing to one enemy, called about 12 times a second (and once, big, as it is caught).
  // 'slowed' smokes and sheds sparks; 'frozen' is ringed with sparks that hang dead still.
  // h: where on the body the smoke starts (about the shoulders)
  function smoulder(pos, kind, caught = false, h = 1.25) {
    const [x, y, z] = pos, R = () => Math.random() - 0.5;
    if (kind === 'frozen') {
      for (let i = 0; i < (caught ? 22 : 4); i++) {
        const a = Math.random() * Math.PI * 2;
        spawn(glow, x + Math.cos(a) * 0.6, y + 0.15 + Math.random() * 1.35, z + Math.sin(a) * 0.6, 0, 0, 0, 1.0, 0.45, 0.1, 0.07 + Math.random() * 0.07, 0.9, 0, 0); // below the head
      }
      return;
    }
    for (let i = 0; i < (caught ? 6 : 1); i++) { // thin, so it never hides a head
      spawn(reek, x + R() * 0.45, y + h + Math.random() * 0.4, z + R() * 0.45, R() * 0.3, 0.8 + Math.random() * 0.4, R() * 0.3,
        0.17, 0.14, 0.12, 0.4 + Math.random() * 0.25, 1.0, -0.15, 0.6);
    }
    for (let i = 0; i < (caught ? 16 : 1); i++) {
      spawn(glow, x + R() * 0.4, y + h * (0.6 + Math.random() * 0.7), z + R() * 0.4, R() * (caught ? 2.4 : 0.4), 0.6 + Math.random(), R() * (caught ? 2.4 : 0.4),
        1.0, 0.45, 0.1, 0.13, 0.5 + Math.random() * 0.3, -0.4, 1.2);
    }
  }

  // --- public API -----------------------------------------------------------
  let time = 0;
  let outdoor = false;

  function impact(point, normal, kind, zone) {
    const n = normal;
    if (kind === 'wall') {
      spawn(spark, point.x + n.x * 0.05, point.y + n.y * 0.05, point.z + n.z * 0.05, 0, 0, 0, 1.0, 0.75, 0.4, 0.5, 0.1, 0, 0);
      for (let i = 0; i < 6; i++) spawn(mist, point.x + n.x * 0.1, point.y + n.y * 0.1, point.z + n.z * 0.1,
        n.x * 0.6 + (Math.random() - 0.5) * 0.7, n.y * 0.6 + Math.random() * 0.4, n.z * 0.6 + (Math.random() - 0.5) * 0.7,
        0.55, 0.48, 0.4, 0.3, 0.45 + Math.random() * 0.2, 0.3, 2);
      for (let i = 0; i < 12; i++) {
        const b = 0.5 + Math.random();
        spawn(glow, point.x, point.y, point.z,
          (n.x + (Math.random() - 0.5)) * 3 * b, (n.y + Math.random() * 0.8) * 3 * b, (n.z + (Math.random() - 0.5)) * 3 * b,
          1.0, 0.55, 0.2, 0.07, 0.25 + Math.random() * 0.2, 6, 0.5);
      }
      for (let i = 0; i < 6; i++) {
        spawn(dust, point.x, point.y, point.z,
          n.x * 0.8 + (Math.random() - 0.5), n.y * 0.8 + Math.random() * 0.5, n.z * 0.8 + (Math.random() - 0.5),
          0.16, 0.15, 0.14, 0.15, 0.8, 0.5, 2);
      }
    } else if (kind === 'enemy') {
      const head = zone === 'head', k = head ? 1.5 : 1;
      // a short white core, lifted off the skin so the mesh cannot hide it, then streaks
      spawn(spark, point.x + n.x * 0.12, point.y + n.y * 0.12, point.z + n.z * 0.12, 0, 0, 0,
        1.0, 0.96, 0.88, head ? 0.3 : 0.45, 0.12, 0, 0);
      for (let i = 0; i < (head ? 16 : 10); i++) {
        spawn(spark, point.x + n.x * 0.1, point.y + n.y * 0.1, point.z + n.z * 0.1,
          (Math.random() - 0.5) * 5 * k, (Math.random() - 0.3) * 4 * k, (Math.random() - 0.5) * 5 * k,
          1.0, 0.9, 0.7, 0.09, 0.12 + Math.random() * 0.12, 4, 3);
      }
      for (let i = 0; i < 22; i++) {
        spawn(dust, point.x, point.y, point.z,
          (Math.random() - 0.5) * 2.5 - n.x * 1.5, Math.random() * 1.6, (Math.random() - 0.5) * 2.5 - n.z * 1.5,
          0.11, 0.105, 0.1, 0.2, 0.9 + Math.random() * 0.4, 5, 1); // ash and ichor, never red (STYLE.md)
      }
      for (let i = 0; i < 6; i++) {
        spawn(glow, point.x, point.y, point.z,
          (Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2,
          1.0, 0.42, 0.16, 0.08, 0.35, 3, 1);
      }
    } else if (kind === 'projectile') {
      for (let i = 0; i < 10; i++) {
        spawn(glow, point.x, point.y, point.z,
          (Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5,
          1.0, 0.68, 0.23, 0.08, 0.3, 2, 1);
      }
    }
    // 'brazier': no burst, world handles the flame
  }

  function onEvent(ev, game) {
    switch (ev.type) {
      case 'jump': carry(ev.from, ev.to); break;
      case 'crawlStep': case 'crawlDust': case 'crawlDrop': case 'crawlFlare': { // grit shakes loose where it runs on the roof
        if (!ev.pos) break;
        const [x, y, z] = ev.pos, n = ev.type === 'crawlStep' || ev.type === 'crawlDust' ? 7 : 14;
        for (let i = 0; i < n; i++) spawn(dust, x + (Math.random() - 0.5) * 0.6, y - 0.2, z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.4, -0.5 - Math.random() * 0.8, (Math.random() - 0.5) * 0.4, 0.3, 0.26, 0.22, 0.5, 0.7, 1.4, 2);
        break;
      }
      case 'killed': {
        const p = ev.pos ? new THREE.Vector3().fromArray(ev.pos) : (enemyPos.get(ev.id) || new THREE.Vector3());
        // a headshot's ash comes off the neck, not the shins
        ashBurst(ev.headshot ? p.clone().setY(p.y + 1.3) : p);
        if (ev.headshot && ev.point) { // the head bursts
          const [x, y, z] = ev.point;
          for (let i = 0; i < 26; i++) spawn(i < 16 ? dust : glow, x, y, z,
            (Math.random() - 0.5) * 3.5 + ev.dir[0] * 2, Math.random() * 3, (Math.random() - 0.5) * 3.5 + ev.dir[2] * 2,
            i < 16 ? 0.3 : 1.0, i < 16 ? 0.27 : 0.5, i < 16 ? 0.22 : 0.18, 0.1 + Math.random() * 0.1, 0.5 + Math.random() * 0.4, 5, 1);
        }
        break;
      }
      case 'oil': {
        // streak from the drop toward the lantern (camera lower-left)
        const from = lastProjPos.get(ev.id) || new THREE.Vector3().fromArray(ev.pos || [0, 0, 0]);
        const to = lanternTarget();
        for (let i = 0; i < 25; i++) {
          const t = i / 25;
          spawn(glow,
            from.x + (to.x - from.x) * t + (Math.random() - 0.5) * 0.2,
            from.y + (to.y - from.y) * t + (Math.random() - 0.5) * 0.2 + Math.sin(t * Math.PI) * 0.4,
            from.z + (to.z - from.z) * t + (Math.random() - 0.5) * 0.2,
            (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3,
            1.0, 0.68, 0.23, 0.09, 0.5 + Math.random() * 0.4, 0, 0);
        }
        break;
      }
      case 'barricadeDown': { // 12 pieces of the handcart fly apart, embers hang where it stood; the cart rolls through them
        const [x, y, z] = ev.pos || [0, 0, 0];
        for (let i = 0; i < 12; i++) {
          const m = new THREE.Mesh(plankGeo, plankMat);
          m.position.set(x + (Math.random() - 0.5) * 1.6, y + Math.random() * 0.8, z + (Math.random() - 0.5) * 0.6);
          m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
          scene.add(m);
          debris.push({ m, vx: (Math.random() - 0.5) * 7, vy: 2 + Math.random() * 5, vz: (Math.random() - 0.5) * 5, floor: y - 0.8, t: 0, life: 1.6 + Math.random() * 0.6 });
        }
        for (let i = 0; i < 90; i++) spawn(glow, x + (Math.random() - 0.5) * 2, y + Math.random(), z + (Math.random() - 0.5), (Math.random() - 0.5) * 2, 1 + Math.random() * 2, (Math.random() - 0.5) * 2, 1.0, 0.4 + Math.random() * 0.3, 0.08, 0.08 + Math.random() * 0.12, 1.2 + Math.random() * 1.5, 0.3, 0.8);
        break;
      }
      case 'barrelBurst': { // a low sheet of burning oil, then smoke
        const [x, y, z] = ev.pos;
        for (let i = 0; i < 140; i++) {
          const a = Math.random() * Math.PI * 2, r = Math.random() * 5.5;
          spawn(glow, x, y - 0.3, z, Math.cos(a) * r, Math.random() * 3.5, Math.sin(a) * r,
            1.0, 0.3 + Math.random() * 0.4, 0.08, 0.14 + Math.random() * 0.22, 0.5 + Math.random() * 0.8, 1.5, 1.8);
        }
        smokePuff(new THREE.Vector3(x, y, z));
        break;
      }
      case 'spitShot': {
        const p = lastProjPos.get(ev.id);
        if (p) splatter(p);
        break;
      }
      case 'flare': {
        const pp = playerPos(game);
        for (let i = 0; i < 120; i++) {
          const a = (i / 120) * Math.PI * 2;
          const vx = Math.cos(a) * 12, vz = Math.sin(a) * 12;
          spawn(glow, pp[0], pp[1] + 1.2, pp[2], vx, (Math.random() - 0.3) * 2, vz,
            1.0, 0.8, 0.5, 0.12, 0.8, 0, 0.2);
        }
        break;
      }
      case 'passThrough': { // unlit Shade: a grey puff where the shot went through
        const p = enemyPos.get(ev.id);
        const away = p && p.clone().sub(camera.position).setY(0).normalize(); // out through its back
        if (p) for (let i = 0; i < 18; i++) {
          spawn(mist, p.x + (Math.random() - 0.5) * 0.4, p.y + 1.1 + Math.random() * 0.6, p.z,
            away.x * 1.4 + (Math.random() - 0.5) * 1.2, Math.random() * 0.6, away.z * 1.4 + (Math.random() - 0.5) * 1.2,
            0.2, 0.23, 0.3, 0.35 + Math.random() * 0.25, 0.7, -0.2, 1.5);
        }
        break;
      }
      case 'dispel':
      case 'vanished': {
        const p = enemyPos.get(ev.id);
        if (p) smokePuff(p);
        break;
      }
      case 'dropFaded':
      case 'spitSplash':
      case 'mothHit':
        // small pops are handled via impact() from main.js
        break;
      default:
        break; // hurt, spitHit, playerHit, brazierLit: nothing extra here
    }
  }

  function sync(game, dt) {
    time += dt;
    // remember enemy positions
    for (const e of game.enemies) {
      let v = enemyPos.get(e.id);
      if (!v) { v = new THREE.Vector3(); enemyPos.set(e.id, v); }
      v.fromArray(e.pos);
    }
    const wantOutdoor = !!(game.level && game.level.outdoor);
    if (wantOutdoor && !rain) buildRain();
    if (!wantOutdoor && rain) { scene.remove(rain); rain.geometry.dispose(); rain.material.dispose(); rain = null; }
    outdoor = wantOutdoor;

    syncProjectiles(game, dt, time);
    updateSystem(glow, dt);
    updateSystem(spark, dt);
    updateSystem(mist, dt);
    updateSystem(reek, dt);
    updateDust(dt);
    updateMotes();
    if (rain) { updateRain(dt); rain.visible = !inPassage(passageSpans(game.level.fork, game.rail.length), game.rider.u * game.rail.length); } // A4: no rain under a roof
    updateDebris(dt);
  }

  seedMotes();

  function pickables() {
    const out = [];
    for (const e of projMeshes.values()) out.push(e.hit);
    return out;
  }

  function dispose() {
    for (const id of [...projMeshes.keys()]) removeProjectile(id);
    lastProjPos.clear();
    enemyPos.clear();
    scene.remove(glow.points, dust.points, spark.points, mist.points, reek.points);
    reek.geo.dispose(); reek.mat.dispose();
    mist.geo.dispose(); mist.mat.dispose();
    glow.geo.dispose(); glow.mat.dispose(); spark.geo.dispose(); spark.mat.dispose();
    dust.geo.dispose(); dust.mat.dispose();
    dropGeo.dispose(); spitGeo.dispose();
    hitGeoDrop.dispose(); hitGeoSpit.dispose(); hitMat.dispose(); spitMat.dispose();
    if (rain) { scene.remove(rain); rain.geometry.dispose(); rain.material.dispose(); }
  }

  return { sync, onEvent, impact, smoulder, pickables, dispose };
}
