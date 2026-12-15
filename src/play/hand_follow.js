export const LIMITS = {
  lampX: 0.05,
  lampY: 0.035,
  lampYaw: 0.3,
  lampPitch: 0.16,
  gunX: 0.06,
  gunY: 0.04,
};

const clampUnit = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  if (v > 1) return 1;
  if (v < -1) return -1;
  return v;
};

export function handFollow(aim, calm) {
  if (calm) {
    return {
      lamp: { x: 0, y: 0, yaw: 0, pitch: 0 },
      gun: { x: 0, y: 0 },
    };
  }
  const ax = clampUnit(aim ? aim.x : NaN);
  const ay = clampUnit(aim ? aim.y : NaN);
  return {
    lamp: {
      x: ax * LIMITS.lampX,
      y: ay * LIMITS.lampY,
      yaw: -ax * LIMITS.lampYaw,
      pitch: ay * LIMITS.lampPitch,
    },
    gun: {
      x: ax * LIMITS.gunX,
      y: ay * LIMITS.gunY,
    },
  };
}
