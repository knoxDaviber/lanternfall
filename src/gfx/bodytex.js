import { getSharedSampler } from './grimetex.js';

const bodyTable = {
  cloth: { metres: 0.4, amount: 0.7, gain: 1.0, desat: 0.5 },
  skin:  { metres: 0.35, amount: 0.5, gain: 0.9, desat: 0.65 },
  leather: { metres: 0.14, amount: 1.0, gain: 1.15, desat: 0.3 }
};

export function applyBodyTex(material, kind) {
  const cfg = bodyTable[kind];
  if (!cfg) return material;

  const prevOnBeforeCompile = material.onBeforeCompile;
  const prevCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile.call(material, shader, renderer);

    shader.uniforms.uBodyTex = getSharedSampler(kind);
    shader.uniforms.uBodyTexScale = { value: 1.0 / cfg.metres };
    shader.uniforms.uBodyTexAmount = { value: cfg.amount };
    shader.uniforms.uBodyTexGain = { value: cfg.gain };
    shader.uniforms.uBodyTexDesat = { value: cfg.desat };

    const vertexDecls = [
      'varying vec3 vObjP;',
      'varying vec3 vObjN;'
    ].join('\n');

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\n' + vertexDecls
    );

    const vertexBody = [
      'vObjP = position;',
      'vObjN = normal;'
    ].join('\n');

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n' + vertexBody
    );

    const fragmentDecls = [
      'varying vec3 vObjP;',
      'varying vec3 vObjN;',
      'uniform sampler2D uBodyTex;',
      'uniform float uBodyTexScale;',
      'uniform float uBodyTexAmount;',
      'uniform float uBodyTexGain;',
      'uniform float uBodyTexDesat;'
    ].join('\n');

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\n' + fragmentDecls
    );

    const block = [
      '{',
      '  vec3 btP = vObjP * uBodyTexScale;',
      '  vec3 btW = pow(abs(normalize(vObjN)), vec3(4.0));',
      '  btW /= (btW.x + btW.y + btW.z);',
      '  vec3 btSX = texture2D(uBodyTex, btP.yz).rgb;',
      '  vec3 btSY = texture2D(uBodyTex, btP.xz).rgb;',
      '  vec3 btSZ = texture2D(uBodyTex, btP.xy).rgb;',
      '  vec3 btSample = btSX * btW.x + btSY * btW.y + btSZ * btW.z;',
      '  vec3 btAvg = textureLod(uBodyTex, vec2(0.5), 16.0).rgb;',
      '  float btLumaAvg = dot(btAvg, vec3(0.2126, 0.7152, 0.0722));',
      '  float btLumaSample = dot(btSample, vec3(0.2126, 0.7152, 0.0722));',
      '  vec3 btDesat = mix(btSample, vec3(btLumaSample), uBodyTexDesat);',
      '  vec3 btMul = clamp(btDesat / max(btLumaAvg, 0.001) * uBodyTexGain, vec3(0.0), vec3(2.5));',
      '  diffuseColor.rgb *= mix(vec3(1.0), btMul, uBodyTexAmount);',
      '}'
    ].join('\n');

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n' + block
    );
  };

  material.customProgramCacheKey = () => {
    const prev = prevCacheKey ? prevCacheKey.call(material) : '';
    return prev + '+objtex';
  };

  return material;
}
