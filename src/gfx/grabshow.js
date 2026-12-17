import * as THREE from 'three';
import { grabShow } from '../core/grabshow.js';

// The Grabber show: a hand slaps the cart's edge, oil streams from the lantern to it. Reads the game, owns only its meshes.
export function createGrabShow(scene, camera) {
  const hand = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x6e7a6a, roughness: 0.9, emissive: 0x1a1f18 });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.2), skin);
  hand.add(palm);
  for (let i = 0; i < 4; i++) { // four long fingers hooked over the edge, one thumb
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.26), skin);
    f.position.set(-0.08 + i * 0.054, -0.02, -0.2); f.rotation.x = 0.5; hand.add(f);
  }
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.16), skin);
  thumb.position.set(0.13, 0, -0.05); thumb.rotation.y = -0.6; hand.add(thumb);
  hand.scale.setScalar(1.7); hand.visible = false; scene.add(hand);
  for (const m of [palm, ...hand.children]) if (m.material) { m.material.depthTest = false; m.renderOrder = 9; }
  const dc = document.createElement('canvas'); dc.width = dc.height = 32;
  const dx = dc.getContext('2d'), gr = dx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, '#ffb040'); gr.addColorStop(1, 'rgba(255,160,40,0)');
  dx.fillStyle = gr; dx.fillRect(0, 0, 32, 32);
  const dtex = new THREE.CanvasTexture(dc);
  const drops = [];
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dtex, color: 0xffb040, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    s.scale.setScalar(0.16); s.visible = false; scene.add(s); drops.push(s);
  }
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
  const cx = cv.getContext('2d'); cx.font = 'bold 44px serif'; cx.textAlign = 'center'; cx.fillStyle = '#ffd08a'; cx.strokeStyle = '#000'; cx.lineWidth = 6;
  cx.strokeText('SHOOT IT', 128, 46); cx.fillText('SHOOT IT', 128, 46);
  const tex = new THREE.CanvasTexture(cv);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false, transparent: true }));
  label.scale.set(0.9, 0.225, 1); label.renderOrder = 11; label.visible = false; scene.add(label);
  const from = new THREE.Vector3(), to = new THREE.Vector3(), edge = new THREE.Vector3();
  let last = null;
  function update(g, dt, actors) {
    const s = grabShow(g);
    last = s;
    actors?.setDim?.(s ? s.id : null, s ? s.dim : 1);
    hand.visible = !!s;
    for (const d of drops) d.visible = !!s && s.stream > 0;
    label.visible = !!s && s.shootIt;
    if (!s) return;
    label.position.set(s.pos[0], s.pos[1] + 1.25, s.pos[2]);
    camera.updateMatrixWorld();
    const side = camera.worldToLocal(to.set(s.pos[0], s.pos[1], s.pos[2])).x < 0 ? -1 : 1;
    const drop = (1 - s.hand) * 0.35;                      // the hand comes down onto the edge
    edge.set(side * 0.5, -0.42 + drop, -1.0).applyMatrix4(camera.matrixWorld);
    hand.position.copy(edge); hand.quaternion.copy(camera.quaternion); hand.rotateZ(-side * 0.3);
    if (s.stream > 0) {
      from.set(-0.45, -0.45, -0.7).applyMatrix4(camera.matrixWorld);
      to.set(s.pos[0], s.pos[1] + 1.1, s.pos[2]);
      drops.forEach((d, i) => { const k = ((g.t * 1.4 + i / drops.length) % 1); d.position.lerpVectors(from, to, k); d.material.opacity = s.stream * (1 - Math.abs(k - 0.5) * 1.2); });
    }
  }
  function dispose() { for (const o of [hand, label, ...drops]) scene.remove(o); skin.dispose(); tex.dispose(); dtex.dispose(); label.material.dispose(); drops.forEach((d) => d.material.dispose()); hand.traverse((m) => m.geometry?.dispose()); }
  return { update, dispose, get state() { return last; } };
}
