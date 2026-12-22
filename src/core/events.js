// Pure state machines for shootable set pieces. Inputs are never mutated.

const EPS = 1e-9;
const BURN_SECS = 12;

const copy = (p) => [p[0], p[1], p[2]];

export function makeEvent(def) {
  return {
    ...def,
    state: 'wait',
    t: 0,
    pos: copy(def.pos),
    from: copy(def.pos),
    delay: def.delay ?? 0,
    tell: def.tell ?? 1,
    window: def.window ?? 2,
    dmg: def.dmg ?? 0,
    radius: def.radius ?? 3,
    floor: def.floor ?? 0,
    safe: def.safe ?? false,
    hp: def.hp ?? 8,
    fuel: def.fuel ?? null,
  };
}

/** J3: the brass bell. game.js holds it in 'wait' until the first wave is dead; up 4 s, then it swings out. */
export const BELL_SECS = 4;
function updateBell(event, t) {
  if (event.state === 'wait') return { event: { ...event, state: 'live', t: 0 }, events: [{ type: 'bellUp', id: event.id, pos: copy(event.pos) }] };
  if (event.state === 'live' && t >= BELL_SECS - EPS) return { event: { ...event, state: 'leave', t: 0 }, events: [] };
  if ((event.state === 'leave' && t >= 0.7) || (event.state === 'rung' && t >= 1)) return { event: { ...event, state: 'done', t: 0 }, events: [] };
  return { event: { ...event, t }, events: [] };
}

export function updateEvent(event, dt, eye) {
  const events = [];
  const t = event.t + dt;

  if (event.kind === 'bell') return updateBell(event, t);

  if (event.state === 'wait') {
    if (t >= event.delay - EPS) {
      events.push({ type: 'cue', kind: event.kind, id: event.id });
      return { event: { ...event, state: 'tell', t: 0 }, events };
    }
    return { event: { ...event, t }, events };
  }

  if (event.state === 'tell') {
    if (t >= event.tell - EPS) {
      events.push({ type: 'cueLive', kind: event.kind, id: event.id });
      return { event: { ...event, state: 'live', t: 0 }, events };
    }
    return { event: { ...event, t }, events };
  }

  if (event.state === 'live') {
    if (event.kind === 'barricade') { // it never goes off by itself: after 12 s the fuel barrel pulses, after 20 s the player is told
      const hint = [];
      if (event.t < 12 && t >= 12) hint.push({ type: 'barrelPulse', fuel: event.fuel });
      if (event.t < 20 && t >= 20) hint.push({ type: 'barrelHint', fuel: event.fuel });
      return { event: { ...event, t }, events: hint };
    }
    if (event.kind === 'falling') {
      const w = event.window;
      if (t >= w - EPS) {
        events.push({ type: 'setFail', kind: event.kind, id: event.id, dmg: event.safe ? 0 : event.dmg });
        return { event: { ...event, state: 'done', t: 0 }, events };
      }
      const r = Math.min(1, t / w);
      const s = r * r;
      const [fx, fy, fz] = event.from;
      const pos = [
        fx + (eye[0] - fx) * s,
        fy + (eye[1] - fy) * s,
        fz + (eye[2] - fz) * s,
      ];
      return { event: { ...event, t, pos }, events };
    }
    return { event: { ...event, t }, events }; // rope, lamp, barrel and barricade: wait to be shot
  }

  if (event.state === 'drop') {
    const dur = 0.4;
    const floor = event.floor;
    if (t >= dur - EPS) {
      // a lamp only gives light (for the rest of the stop); a load kills
      if (event.kind === 'lamp') events.push({ type: 'lit', id: event.id, center: [event.from[0], floor + 1, event.from[2]], radius: event.radius });
      else events.push({ type: 'crush', id: event.id, center: [event.from[0], floor, event.from[2]], radius: event.radius });
      return { event: { ...event, state: 'done', t: 0 }, events };
    }
    const k = Math.min(1, t / dur);
    const pos = [event.from[0], event.from[1] + (floor - event.from[1]) * k, event.from[2]];
    return { event: { ...event, t, pos }, events };
  }

  if (event.state === 'burst') {
    events.push({ type: 'crush', id: event.id, center: [event.from[0], event.floor, event.from[2]], radius: event.radius });
    // the burning oil lights the ground for a while (Shades can be hurt there)
    events.push({ type: 'lit', id: event.id, center: [event.from[0], event.floor + 1, event.from[2]], radius: event.radius, secs: BURN_SECS });
    return { event: { ...event, state: 'done', t: 0 }, events };
  }

  return { event: { ...event, t }, events }; // done: nothing
}

export function shootEvent(event) {
  const inPlay = event.state === 'tell' || event.state === 'live';
  if (event.kind === 'bell' && event.state === 'live') return { event: { ...event, state: 'rung', t: 0 }, events: [{ type: 'bellRung', id: event.id, pos: copy(event.pos) }] };
  if (inPlay && event.kind === 'falling') {
    return {
      event: { ...event, state: 'done', t: 0 },
      events: [{ type: 'setSuccess', kind: event.kind, id: event.id, perfect: event.state === 'live' && event.t >= 0.8 * event.window - EPS, pos: copy(event.pos) }],
    };
  }
  if (inPlay && (event.kind === 'rope' || event.kind === 'lamp')) {
    return {
      event: { ...event, state: 'drop', t: 0 },
      events: [{ type: 'ropeCut', kind: event.kind, id: event.id }],
    };
  }
  if (inPlay && event.kind === 'barrel') {
    return {
      event: { ...event, state: 'burst', t: 0 },
      events: [{ type: 'barrelBurst', id: event.id, pos: copy(event.pos) }],
    };
  }
  if (inPlay && event.kind === 'barricade') {
    const hp = event.hp - 1;
    const events = [{ type: 'plank', id: event.id, hp }];
    if (hp <= 0) {
      events.push({ type: 'barricadeDown', id: event.id, by: 'planks', pos: copy(event.pos) });
      return { event: { ...event, state: 'done', t: 0 }, events };
    }
    return { event: { ...event, hp }, events };
  }
  return { event, events: [] };
}

export function fuelBlast(event, burstId) {
  const inPlay = event.state === 'tell' || event.state === 'live';
  if (inPlay && event.kind === 'barricade' && event.fuel === burstId) {
    return {
      event: { ...event, state: 'done', t: 0 },
      events: [{ type: 'barricadeDown', id: event.id, by: 'blast', pos: copy(event.pos) }],
    };
  }
  return { event, events: [] };
}

export function blocksClear(event) {
  if (event.state === 'done') return false;
  return event.kind === 'falling' || event.kind === 'barricade';
}
