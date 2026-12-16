import * as THREE from 'three';
export function applyRim(material, { color = [0.35, 0.45, 0.65], strength = 0.12, power = 3 } = {}) {
  (material.userData ||= {}).rim = { color, base: [...color], strength }; // so the light tells can recolour the edge
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: color };
    shader.uniforms.uRimStrength = { value: strength };
    shader.uniforms.uRimPower = { value: power };

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform float uRimPower;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
totalEmissiveRadiance += uRimColor * uRimStrength * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), uRimPower);`
    );
  };

  material.customProgramCacheKey = () => 'rim';

  return material;
}

const _at = new THREE.Vector3();
/** A thin pulsing rim round something that can be shot for a reward (never scenery or enemies). Shown within 15 m. */
export function outlineHull(geometry, parent, grow = 1.08) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false });
  const hull = new THREE.Mesh(geometry, mat);
  hull.scale.setScalar(grow);
  hull.userData.noShadow = true;
  hull.onBeforeRender = (r, s, camera) => {
    const far = camera.position.distanceTo(_at.setFromMatrixPosition(hull.matrixWorld)) > 15;
    mat.opacity = far ? 0 : 0.3 + 0.2 * Math.sin(performance.now() / 260);
  };
  parent.add(hull);
  return hull;
}
