/**
 * src/gfx/stage.js — renderer, scene, camera and post-processing chain.
 *
 * Contract (docs/gfx.md):
 *   createStage(canvas) -> { renderer, scene, camera, composer, setPost, setFog, resize, render }
 *
 * Notes / assumptions:
 *  - The grade ShaderPass runs AFTER UnrealBloomPass and BEFORE OutputPass, so every
 *    value it touches is still linear-light (renderer tone mapping is only applied by
 *    OutputPass when writing to the screen). All palette constants below are therefore
 *    given as linear approximations of their sRGB hex values, not raw hex.
 *  - renderer.setSize(w, h, false) is used: the canvas element is sized by CSS/layout,
 *    we only match the drawing buffer to canvas.clientWidth/clientHeight.
 *  - Nothing else in the game adds lights here; the lantern PointLight belongs to
 *    src/gfx/viewmodel.js and is parented to `camera` (which this module adds to `scene`).
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FOG_HEX = 0x05070a; // void / fog
const FOG_DENSITY = 0.04;

const MAX_PIXEL_RATIO = 1.5;

/* Linear-light approximations of the STYLE.md palette. */
// #7a1712 oxblood
const OXBLOOD = [0.192, 0.008, 0.006];
// #9fb4d8 moon / lightning
const MOONLIGHT = [0.348, 0.451, 0.685];
// #05070a void, pushed a touch colder for the vignette crush
const VOID_COLD = [0.0015, 0.0025, 0.005];

const GradeShader = {
  name: 'grade',
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    oil01: { value: 1 },
    hurt01: { value: 0 },
    flash01: { value: 0 },
    gutter01: { value: 0 },
    grain: { value: 1 },
    resolution: { value: new THREE.Vector2(1, 1) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float oil01;
    uniform float hurt01;
    uniform float flash01;
    uniform float gutter01;
    uniform float grain;
    uniform vec2 resolution;

    varying vec2 vUv;

    // Dave Hoskins style hash, good enough for film grain.
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      float aspect = resolution.x / max(resolution.y, 1.0);
      vec2 q = vUv - 0.5;
      q.x *= aspect;
      // d ~ 0 at centre, ~1 at the left/right edges, larger in the corners.
      float d = length(q) * 2.0;

      // (6) tiny chromatic offset, strongest at the edges.
      float ca = 0.0004 * smoothstep(0.0, 1.0, d);
      vec2 dir = normalize(q + vec2(1e-6));
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + dir * ca).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - dir * ca).b;

      // (1) vignette: the hole closes in and goes cold as the oil runs out.
      float oil = clamp(oil01, 0.0, 1.0);
      float inner = mix(0.2, 1.2, oil);
      float outer = mix(0.95, 2.6, oil);
      float vig = 1.0 - smoothstep(inner, outer, d);
      float dark = 1.0 - vig;
      col = col * vig + vec3(${VOID_COLD[0].toFixed(4)}, ${VOID_COLD[1].toFixed(4)}, ${VOID_COLD[2].toFixed(4)}) * dark * dark;

      // (2) guttering: everything outside the centre loses its colour.
      float gut = clamp(gutter01, 0.0, 1.0);
      if (gut > 0.0) {
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float amount = gut * smoothstep(0.15, 1.05, d) * 0.6;
        col = mix(col, vec3(lum), amount);
      }

      // (3) hurt: oxblood pulse creeping in from the edges.
      float hurt = clamp(hurt01, 0.0, 1.0);
      if (hurt > 0.0) {
        float pulse = 0.62 + 0.38 * sin(time * 9.0);
        float edge = smoothstep(0.45, 1.15, d);
        col += vec3(${OXBLOOD[0].toFixed(4)}, ${OXBLOOD[1].toFixed(4)}, ${OXBLOOD[2].toFixed(4)}) * edge * hurt * pulse * 0.8 * max(vig, 0.2); // claude: edges only, and never a solid red fill where the vignette is black
      }

      // (4) lightning: cold blue-white lift, a little stronger out in the dark.
      float flash = clamp(flash01, 0.0, 1.0);
      if (flash > 0.0) {
        col += vec3(${MOONLIGHT[0].toFixed(4)}, ${MOONLIGHT[1].toFixed(4)}, ${MOONLIGHT[2].toFixed(4)}) * flash * (0.30 + 0.35 * dark);
      }

      // (5) film grain.
      float n = hash21(gl_FragCoord.xy + vec2(fract(time) * 311.7, fract(time * 1.37) * 173.3)) - 0.5;
      col *= 1.0 + n * 0.35 * grain; col += vec3(n) * 0.0025 * grain; // claude: multiplicative grain; additive grain lit up the blacks

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `
};

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FOG_HEX);
  scene.fog = new THREE.FogExp2(FOG_HEX, FOG_DENSITY);

  // Very weak cold fill so silhouettes barely read at the edge of the lantern.
  const hemi = new THREE.HemisphereLight(0x3a4660, 0x000000, 0.06);
  scene.add(hemi);

  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 120);
  scene.add(camera); // viewmodels are children of the camera

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.6, 0.75);
  let bloomScale = 1, maxRatio = MAX_PIXEL_RATIO;
  const bloomSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSize(Math.round(w * bloomScale), Math.round(h * bloomScale));
  composer.addPass(bloom);

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  const output = new OutputPass();
  composer.addPass(output);

  const uniforms = grade.uniforms; // ShaderPass clones the shader's uniforms; this is the live set.
  let elapsed = 0;

  function resize(pixelRatio) { // claude: optional ratio for dynamic resolution
    const w = Math.max(1, canvas.clientWidth || canvas.width || 1);
    const h = Math.max(1, canvas.clientHeight || canvas.height || 1);

    renderer.setPixelRatio(pixelRatio || Math.min(window.devicePixelRatio || 1, maxRatio));
    renderer.setSize(w, h, false);

    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    uniforms.resolution.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  }

  function setQuality(q) {
    maxRatio = q.maxRatio;
    bloom.enabled = q.bloom > 0;
    bloomScale = q.bloom || 1;
    resize();
  }

  function setPost(opts) {
    if (!opts) return;
    if (typeof opts.oil01 === 'number') uniforms.oil01.value = opts.oil01;
    if (typeof opts.hurt01 === 'number') uniforms.hurt01.value = opts.hurt01;
    if (typeof opts.flash01 === 'number') uniforms.flash01.value = opts.flash01;
    if (typeof opts.gutter01 === 'number') uniforms.gutter01.value = opts.gutter01;
    if (typeof opts.grain === 'number') uniforms.grain.value = opts.grain;
  }

  function setAmbient(colorHex, intensity) {
    hemi.color.set(colorHex);
    hemi.intensity = intensity;
  }

  function setFog(density, colorHex) {
    if (typeof density === 'number') scene.fog.density = density;
    if (colorHex !== undefined && colorHex !== null) {
      scene.fog.color.set(colorHex);
      if (scene.background && scene.background.isColor) scene.background.set(colorHex);
    }
  }

  function render(dt) {
    elapsed += (typeof dt === 'number' ? dt : 0);
    uniforms.time.value = elapsed;
    composer.render(typeof dt === 'number' ? dt : 0);
  }

  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);
  resize();

  return {
    renderer,
    scene,
    camera,
    composer,
    setPost,
    setQuality,
    setFog,
    setAmbient,
    resize,
    render
  };
}

export default createStage;
