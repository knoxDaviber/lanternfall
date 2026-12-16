import * as THREE from 'three';

const kindTable = {
  stone:   { file: 'stone.jpg',   metres: 2.0, amount: 0.8,  gain: 1.0,  desat: 0.4 },
  rock:    { file: 'rock.jpg',    metres: 2.5, amount: 0.85, gain: 1.0,  desat: 0.4 },
  timber:  { file: 'timber.jpg',  metres: 1.4, amount: 0.8,  gain: 0.8,  desat: 0.5, turn: true },
  plaster: { file: 'plaster.jpg', metres: 2.0, amount: 0.85,  gain: 0.85, desat: 0.5 },
  cloth:   { file: 'cloth.jpg' },
  skin:    { file: 'skin.jpg' },
  leather: { file: 'leather.jpg' }
};

const samplerCache = {};
const pending = [];

/** Start every surface texture loading; resolves when all have arrived (or failed). */
export function preloadTextures() {
  Object.keys(kindTable).forEach(getSharedSampler);
  return Promise.all(pending);
}

export function getSharedSampler(kind) {
  if (!samplerCache[kind]) {
    const data = new Uint8Array([128, 128, 128, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    tex.colorSpace = THREE.SRGBColorSpace;

    if (typeof document !== 'undefined') {
      const url = new URL('../../assets/tex/' + kindTable[kind].file, import.meta.url).href;
      let done;
      pending.push(new Promise((res) => { done = res; }));
      new THREE.TextureLoader().load(url, (loaded) => {
        done();
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.RepeatWrapping;
        loaded.anisotropy = 4;
        loaded.colorSpace = THREE.SRGBColorSpace;
        samplerCache[kind].value = loaded;
      }, undefined, () => done());
    }

    samplerCache[kind] = { value: tex };
  }
  return samplerCache[kind];
}

export function addGrimeTexture(shader, kind) {
  const cfg = kindTable[kind];
  if (!cfg) return;

  const sharedSampler = getSharedSampler(kind);

  shader.uniforms.uGrimeTex = sharedSampler;
  shader.uniforms.uGrimeTexScale = { value: 1.0 / cfg.metres };
  shader.uniforms.uGrimeTexAmount = { value: cfg.amount };
  shader.uniforms.uGrimeTexGain = { value: cfg.gain };
  shader.uniforms.uGrimeTexDesat = { value: cfg.desat };

  const decls = [
    'uniform sampler2D uGrimeTex;',
    'uniform float uGrimeTexScale;',
    'uniform float uGrimeTexAmount;',
    'uniform float uGrimeTexGain;',
    'uniform float uGrimeTexDesat;'
  ].join('\n');

  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <common>',
    '#include <common>\n' + decls
  );

  const block = [
    '{',
    '  vec3 gtP = vGrimeWPos * uGrimeTexScale;',
    '  vec3 gtW = pow(abs(normalize(vGrimeWNrm)), vec3(4.0));',
    '  gtW /= (gtW.x + gtW.y + gtW.z);',
    `  vec3 gtSX = texture2D(uGrimeTex, gtP.${cfg.turn ? 'yz' : 'zy'}).rgb;`,
    '  vec3 gtSY = texture2D(uGrimeTex, gtP.xz).rgb;',
    `  vec3 gtSZ = texture2D(uGrimeTex, gtP.${cfg.turn ? 'yx' : 'xy'}).rgb;`, // turn: grain runs up posts
    '  vec3 gtSample = gtSX * gtW.x + gtSY * gtW.y + gtSZ * gtW.z;',
    '  vec3 gtAvg = textureLod(uGrimeTex, vec2(0.5), 16.0).rgb;',
    '  float gtLumaAvg = dot(gtAvg, vec3(0.2126, 0.7152, 0.0722));',
    '  float gtLumaSample = dot(gtSample, vec3(0.2126, 0.7152, 0.0722));',
    '  vec3 gtDesat = mix(gtSample, vec3(gtLumaSample), uGrimeTexDesat);',
    '  vec3 gtMul = clamp(gtDesat / max(gtLumaAvg, 0.001) * uGrimeTexGain, vec3(0.0), vec3(2.5));',
    '  diffuseColor.rgb *= mix(vec3(1.0), gtMul, uGrimeTexAmount);',
    '}'
  ].join('\n');

  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <color_fragment>',
    '#include <color_fragment>\n' + block
  );
}
