export const ESCORT_DMG = 15;

export function wardOf(enemies) {
  if (!Array.isArray(enemies)) return null;
  for (const e of enemies) {
    if (e && e.type === 'lamplighter' && e.alive && e.def?.escort && (e.state === undefined || e.state === 'walk' || e.state === 'waiting')) {
      return e;
    }
  }
  return null;
}

export function preyWorld(e, ward, world) {
  if (e?.def?.prey && ward) {
    return {
      ...world,
      playerPos: Array.isArray(ward.pos) ? ward.pos.slice() : ward.pos,
      exposed: true,
    };
  }
  return world;
}

export function releasePrey(e, ward) {
  if (!e?.def?.prey || ward) return e;
  const out = { ...e, def: { ...e.def, prey: false } };
  if (e.state !== 'waiting') {
    out.state = 'approach';
    out.t = 0;
    out.windup = 0;
  }
  return out;
}

export function strikeWard(e, ward, events) {
  if (!e?.def?.prey || !ward) {
    return { events, lost: false };
  }
  const safe = !!ward.def?.safe;
  const out = [];
  let lost = false;
  let replaced = false;
  for (const ev of events || []) {
    if (ev && ev.type === 'claw') {
      if (!safe && !replaced) {
        out.push({ type: 'escortLost', id: ward.id, dmg: ESCORT_DMG });
        lost = true;
        replaced = true;
      }
    } else {
      out.push(ev);
    }
  }
  return { events: out, lost };
}
