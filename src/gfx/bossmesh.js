// The Wick-Mother's skinned body (assets/models/boss.glb, built by assets/src/boss_build.py). boss.js keeps her hearts,
// lights, mist and lamp; this only replaces the wax body. Clips are driven by time (pickClip), crossfaded by the mixer.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { pickClip } from './bossclip.js';

let MODEL = null;
export async function preloadBossMesh() {
  if (MODEL) return true;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const g = await new GLTFLoader().loadAsync('assets/models/boss.glb');
  MODEL = { scene: g.scene, clips: g.animations };
  return true;
}
export const bossMeshReady = () => !!MODEL;

/** Adds the skinned body to `root` (hiding what is already in it). Returns {update(state, dt), dispose()}. */
export function attachBossMesh(root) {
  const model = cloneSkinned(MODEL.scene);
  const mats = [];
  model.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.frustumCulled = false; // bind-pose bounds do not follow the clips
    const m = o.material.clone();
    m.emissive = new THREE.Color(0xb08a60); m.emissiveIntensity = 0.8; // she glows faintly, like her wax did
    m.map && (m.emissiveMap = m.map);
    o.material = m; mats.push(m);
  });
  for (const c of root.children) c.visible = false;
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const c of MODEL.clips) { const a = mixer.clipAction(c); a.play(); a.paused = true; a.setEffectiveWeight(0); actions[c.name] = a; }
  let cur = null, prev = null, fade = 1;
  return {
    update(state, dt) {
      const { name, time } = pickClip(state);
      const a = actions[name];
      if (!a) return;
      if (name !== cur) { if (prev && prev !== name) actions[prev].setEffectiveWeight(0); prev = cur; cur = name; fade = prev ? 0 : 1; }
      fade = Math.min(1, fade + dt / 0.2); // a short crossfade, so a state change never snaps
      a.time = time; a.setEffectiveWeight(fade);
      if (prev) actions[prev].setEffectiveWeight(1 - fade);
      mixer.update(0);
    },
    dispose() { root.remove(model); for (const m of mats) m.dispose(); mixer.stopAllAction(); },
  };
}
