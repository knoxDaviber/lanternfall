export const TELL_TIME = 2.5;
export const DRAW_TIME = 1.6;
export const FOUL_DMG = 8;
export const DUEL_DMG = 14;

const EPS = 1e-9;

export function updateDuel(e, dt, world) {
  if (!e.alive) return { enemy: e, events: [] };

  const def = e.def;
  const t = e.t + dt;
  const x = e.pos[0];
  const z = e.pos[2];

  if (e.state === 'waiting') {
    if (t >= (def.delay ?? 0) - EPS) {
      const y = typeof world.floorAt === 'function' ? world.floorAt(x, z) : e.pos[1];
      return {
        enemy: { ...e, pos: [x, y, z], state: 'still', t: 0 },
        events: [{ type: 'duelStill', id: e.id }],
      };
    }
    return { enemy: { ...e, t }, events: [] };
  }

  if (e.state === 'still') {
    if (t >= (def.tell ?? TELL_TIME)) {
      const pos = [...e.pos];
      return {
        enemy: { ...e, pos, state: 'windup', windup: 0, t: 0 },
        events: [{ type: 'duelBell', id: e.id, pos: [...pos] }],
      };
    }
    return { enemy: { ...e, pos: [...e.pos], t }, events: [] };
  }

  // 'windup'
  const windup = Math.min(1, e.windup + dt / DRAW_TIME);
  if (windup >= 1 && world.exposed !== false) {
    return {
      enemy: { ...e, pos: [...e.pos], windup: 1, alive: false, t },
      events: [
        { type: 'claw', id: e.id, dmg: def.safe ? 0 : DUEL_DMG },
        { type: 'vanished', id: e.id },
      ],
    };
  }
  return { enemy: { ...e, pos: [...e.pos], windup, t }, events: [] };
}

export function hitDuel(e, zone) {
  if (!e.alive || e.state === 'waiting') return { enemy: e, events: [] };

  if (e.state === 'still') {
    return {
      enemy: { ...e, type: 'hollow', hp: 2, state: 'approach', t: 0, windup: 0 },
      events: [{ type: 'duelFoul', id: e.id, dmg: e.def.safe ? 0 : FOUL_DMG }],
    };
  }

  // 'windup'
  return {
    enemy: { ...e, hp: 0, alive: false },
    events: [
      { type: 'duelWon', id: e.id },
      { type: 'killed', id: e.id, headshot: zone === 'head', pos: [...e.pos], drop: 15 },
    ],
  };
}
