// Adds one weighted bone matrix to the bind-space accumulator (row 4 is always 0,0,0,1).
function addBone(bones, o, w, x, y, z, acc) {
  acc[0] += w * (bones[o] * x + bones[o + 4] * y + bones[o + 8] * z + bones[o + 12]);
  acc[1] += w * (bones[o + 1] * x + bones[o + 5] * y + bones[o + 9] * z + bones[o + 13]);
  acc[2] += w * (bones[o + 2] * x + bones[o + 6] * y + bones[o + 10] * z + bones[o + 14]);
}

export function bakeSkinned(mesh) {
  mesh.skeleton.update();

  const geometry = mesh.geometry;
  const position = geometry.attributes.position;
  const skinIndex = geometry.attributes.skinIndex;
  const skinWeight = geometry.attributes.skinWeight;
  const count = position.count;
  const out = new Float32Array(count * 3);
  const bones = mesh.skeleton.boneMatrices;
  const acc = [0, 0, 0];

  // Affine matrices only need 12 of their 16 numbers; elements are column-major, so rows are strided by 4.
  const m = mesh.matrixWorld.clone().multiply(mesh.bindMatrixInverse).elements;
  const pre = [m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]];
  const b = mesh.bindMatrix.elements;
  const bind = [b[0], b[4], b[8], b[12], b[1], b[5], b[9], b[13], b[2], b[6], b[10], b[14]];

  for (let i = 0; i < count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    // Every bone acts on the same bind-space vertex, so that multiply happens once.
    const bx = bind[0] * x + bind[1] * y + bind[2] * z + bind[3];
    const by = bind[4] * x + bind[5] * y + bind[6] * z + bind[7];
    const bz = bind[8] * x + bind[9] * y + bind[10] * z + bind[11];
    acc[0] = 0; acc[1] = 0; acc[2] = 0;
    let w;
    w = skinWeight.getX(i); if (w !== 0) addBone(bones, skinIndex.getX(i) * 16, w, bx, by, bz, acc);
    w = skinWeight.getY(i); if (w !== 0) addBone(bones, skinIndex.getY(i) * 16, w, bx, by, bz, acc);
    w = skinWeight.getZ(i); if (w !== 0) addBone(bones, skinIndex.getZ(i) * 16, w, bx, by, bz, acc);
    w = skinWeight.getW(i); if (w !== 0) addBone(bones, skinIndex.getW(i) * 16, w, bx, by, bz, acc);
    const k = i * 3;
    out[k] = pre[0] * acc[0] + pre[1] * acc[1] + pre[2] * acc[2] + pre[3];
    out[k + 1] = pre[4] * acc[0] + pre[5] * acc[1] + pre[6] * acc[2] + pre[7];
    out[k + 2] = pre[8] * acc[0] + pre[9] * acc[1] + pre[10] * acc[2] + pre[11];
  }

  return out;
}
