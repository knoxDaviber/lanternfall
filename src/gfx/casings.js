import * as THREE from 'three';

export function createCasings(parent, material) {
  const geometry = new THREE.CylinderGeometry(0.006, 0.006, 0.028, 8);
  const pool = [];

  for (let i = 0; i < 6; i++) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    parent.add(mesh);
    pool.push({
      mesh,
      active: false,
      delay: 0,
      life: 0,
      vx: 0, vy: 0, vz: 0,
      sx: 0, sy: 0, sz: 0,
    });
  }

  function eject(count, origin) {
    const n = Math.min(Math.max(count | 0, 0), 6);
    for (let i = 0; i < n; i++) {
      const c = pool[i];
      c.active = true;
      c.delay = i * 0.045;
      c.life = 0;
      c.mesh.visible = false;
      c.mesh.position.copy(origin);
      c.vx = -0.10 - Math.random() * 0.15;
      c.vy =  0.10 + Math.random() * 0.15;
      c.vz =  0.05 + Math.random() * 0.08;
      c.sx = (Math.random() * 2 - 1) * 14;
      c.sy = (Math.random() * 2 - 1) * 14;
      c.sz = (Math.random() * 2 - 1) * 14;
    }
  }

  function update(dt) {
    for (const c of pool) {
      if (!c.active) continue;

      if (c.delay > 0) {
        c.delay -= dt;
        if (c.delay > 0) continue;
        c.mesh.visible = true;
      } else {
        c.mesh.visible = true;
      }

      c.vy -= 2.4 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += c.sx * dt;
      c.mesh.rotation.y += c.sy * dt;
      c.mesh.rotation.z += c.sz * dt;
      c.life += dt;

      if (c.life > 0.9) {
        c.active = false;
        c.mesh.visible = false;
      }
    }
  }

  return { eject, update };
}
