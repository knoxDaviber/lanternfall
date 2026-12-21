export const FINDS = {
  gate: [], // P9: the gate's finds are secrets on the rides now (chapters.js SECRETS)
  pithead: [
    { stop: 0, pos: [1.4, 0.6, 8], kind: 'lore', text: 'The day book stops at half past two.' },
    { stop: 3, pos: [-1.9, 1.0, 10], kind: 'oil', text: 'Six lamps signed out of the pithead and none signed back in.' },
    { stop: 6, pos: [2.4, 1.6, 12], kind: 'lore', text: 'Engine log. The cage came up empty with the brake on.' },
    { stop: 9, pos: [-1.2, 0.8, 7], kind: 'ammo', text: 'Coal was sent down on the Tuesday. None came up.' },
  ],
  mouth: [], // secrets on the rides; the scattergun is a PICKUP
  chapel: [], // P9: secrets on the rides (chapters.js SECRETS)
  galleries: [],
  lamp: [],
};

// P9: pickups are plain and always at a stop in easy reach: nobody may miss a weapon or the oil the balance counts on. Not secrets, not counted as finds.
export const PICKUPS = {
  mouth: [{ stop: 4, pos: [0.7, 0.35, 6], kind: 'ammo', text: 'Manager. No man goes down until the Lamp is lit.' }],
  galleries: [{ stop: 6, pos: [0.1, 0.35, 6], kind: 'lever', text: 'Someone chalked the wall and the chalk is still wet.' }],
  lamp: [
    { stop: 3, pos: [-2.2, 0.8, 12], kind: 'oil', text: 'Bring oil. Nobody brought enough.' },
    { stop: 7, pos: [2.0, 0.8, 8], kind: 'oil', text: 'The wick was cut and the oil was drawn off.' },
  ],
};
