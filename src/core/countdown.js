export const KINDS = ['sign', 'draw', 'grab', 'rescue', 'lever'];

export function makeCountdown({ id, kind, time, hits = 1, pos, jamAfter = 0, jamTime = 0 }) {
  return {
    id,
    kind,
    pos: [...pos],
    time,
    left: time,
    hits,
    need: hits,
    state: 'idle',
    jam: 0,
    jamAfter,
    jamTime,
    phase: 0,
  };
}

export function startCountdown(c) {
  if (c.state !== 'idle') return { countdown: c, events: [] };
  return {
    countdown: { ...c, state: 'active' },
    events: [{ type: 'countStart', id: c.id, kind: c.kind, pos: [...c.pos], time: c.time }],
  };
}

export function tickCountdown(c, dt) {
  if (c.state !== 'active') return { countdown: c, events: [] };
  const left = c.left - dt;
  const jam = Math.max(0, c.jam - dt);
  let phase = c.phase + dt;
  const events = [];
  const interval = 0.2 + 0.8 * (Math.max(0, left) / c.time);
  if (phase >= interval) {
    events.push({ type: 'countTick', id: c.id, frac: left / c.time });
    phase -= interval;
  }
  if (left <= 0) {
    events.push({ type: 'countFail', id: c.id, kind: c.kind, pos: [...c.pos] });
    return { countdown: { ...c, left, jam, phase, state: 'failed' }, events };
  }
  return { countdown: { ...c, left, jam, phase }, events };
}

export function hitCountdown(c) {
  if (c.state !== 'active' || c.jam > 0) return { countdown: c, events: [] };
  const need = c.need - 1;
  if (need === 0) {
    return {
      countdown: { ...c, need, state: 'saved' },
      events: [{ type: 'countSave', id: c.id, kind: c.kind, pos: [...c.pos] }],
    };
  }
  const countdown = { ...c, need };
  if (c.jamAfter > 0 && c.hits - need === c.jamAfter) countdown.jam = c.jamTime;
  return { countdown, events: [{ type: 'countHit', id: c.id, need }] };
}

export function activeCountdown(list) {
  return list.find((c) => c.state === 'active') || null;
}
