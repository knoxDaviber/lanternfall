// B5: where a melee enemy stands to hit you: always in the free part of the picture, between the lantern and the gun.
// Pure. The camera is the stop's own (rest) view, so turning the aim does not drag the strikers about.

export const SLOTS = [0, -1, 1]; // centre, left of centre, right of centre
export const SLOT_X = 0.18; // screen x of the side slots (-1..1); the lantern begins at -0.28, the gun at 0.25
export const STRIKE = { // dist: how far out (m, flat); mid: middle of the body above its feet
  hollow: { dist: 2.2, mid: 1.05, from: 1.5, speed: 3 }, shade: { dist: 2.2, mid: 1.1, from: 1.5, speed: 3.2 }, foreman: { dist: 2.5, mid: 1.35, from: 0.9, speed: 2.4 },
  lurker: { dist: 1.3, mid: 0.35, climbs: true, from: 1.4, speed: 6 }, // climbs: leaps onto the rim; the others haul up the last metre
};

/** The camera of a stop: eye, the point it looks at, vertical field of view in degrees. */
export function restView(eye, lookAt, fov = 70) {
  const d = [lookAt[0] - eye[0], lookAt[1] - eye[1], lookAt[2] - eye[2]];
  return { yaw: Math.atan2(d[0], d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2]) || 1e-9), vtan: Math.tan((fov * Math.PI) / 360) };
}

/** Screen position [x, y] of a world point (-1..1, up is +y), or null behind the camera. */
export function screenPos(eye, view, p, aspect = 16 / 9) {
  const { yaw, pitch, vtan } = view, cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  const flat = d[0] * sy + d[2] * cy, z = flat * cp + d[1] * sp;
  if (z <= 1e-6) return null;
  return [(d[0] * -cy + d[2] * sy) / (z * vtan * aspect), (d[1] * cp - flat * sp) / (z * vtan)];
}

/** The point enemy `type` strikes from in slot k: [x, y, z] of its feet. `floorAt(x, z)` gives the ground. */
export function strikeSpot(type, k, eye, view, floorAt, aspect = 16 / 9) {
  const s = STRIKE[type] || STRIKE.hollow;
  const a = view.yaw - Math.atan(k * SLOT_X * view.vtan * aspect); // screen right is a falling yaw
  const x = eye[0] + Math.sin(a) * s.dist, z = eye[2] + Math.cos(a) * s.dist, floor = floorAt(x, z);
  // the middle of the body at this screen height wherever the camera looks; a Hollow's feet are far below the picture, so it may stand up
  const mid = eye[1] + s.dist * Math.tan(view.pitch - Math.atan((s.climbs ? 0.4 : 0.47) * view.vtan));
  return [x, Math.max(floor + (s.climbs ? 0.5 : 0), Math.min(floor + (s.climbs ? 2.4 : 1.5), mid - s.mid)), z];
}
