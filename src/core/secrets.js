// P9: secrets live on the rides. Pure: a secret is placed so that, at ride speed, it sits 20 to 40 degrees off the way ahead for `secs` seconds.
import { sampleRail } from './rail.js';

export const SECRET = { near: 20, far: 40, minSecs: 1.2, maxSecs: 2, hint: 0.8 };
const rad = (d) => (d * Math.PI) / 180;

/** Metres of ride on which the angle stays between near and far, for a secret L m to the side. */
export const windowMetres = (L) => L * (1 / Math.tan(rad(SECRET.near)) - 1 / Math.tan(rad(SECRET.far)));

/** placeSecret(rail, {u, side:±1, secs}) → {pos, u0, u1, secs}: u is the rail fraction where the window opens (angle 20 deg). */
export function placeSecret(rail, def) {
  const secs = Math.min(SECRET.maxSecs, Math.max(SECRET.minSecs, def.secs ?? 1.6));
  const v = rail.speed || 1, L = (secs * v) / windowMetres(1);
  const { pos, tangent } = sampleRail(rail, def.u);
  const side = def.side < 0 ? -1 : 1, ahead = L / Math.tan(rad(SECRET.near));
  const right = [-tangent[2], 0, tangent[0]]; // to the right of the way ahead (three.js: facing +z, right is -x, as in levelgen)
  const p = [0, 1, 2].map((i) => pos[i] + tangent[i] * ahead + right[i] * L * side);
  p[1] += def.height ?? 0;
  return { pos: p, u0: def.u, u1: Math.min(1, def.u + windowMetres(L) / rail.length), secs, side };
}

/** Degrees between the way ahead and the direction to the secret, seen from the cart at rail fraction u. */
export function offAxis(rail, u, secretPos) {
  const { pos, tangent } = sampleRail(rail, u);
  const dx = secretPos[0] - pos[0], dz = secretPos[2] - pos[2], h = Math.hypot(dx, dz) || 1e-9;
  return (Math.acos(Math.max(-1, Math.min(1, (dx * tangent[0] + dz * tangent[2]) / (h * Math.hypot(tangent[0], tangent[2]) || 1)))) * 180) / Math.PI;
}
