const CLIP_LEN = Object.freeze({
  idle_1: 3, idle_2: 2.4, idle_3: 1.8,
  rise: 3, windup_sweep: 1.4, sweep: 0.25,
  recover: 1, summon: 1, spit: 0.8,
  stagger: 0.3, die: 4,
});

export { CLIP_LEN };

export function pickClip(s) {
  if (s.state === 'dying') {
    return { name: 'die', time: Math.min(s.dyingT, CLIP_LEN.die) };
  }
  if (s.staggerT > 0) {
    return { name: 'stagger', time: CLIP_LEN.stagger - s.staggerT };
  }
  if (s.sweepT > 0) {
    return { name: 'sweep', time: CLIP_LEN.sweep - s.sweepT };
  }

  switch (s.state) {
    case 'rising':
      return { name: 'rise', time: Math.min(s.t, CLIP_LEN.rise) };
    case 'windup': {
      const name = s.attack === 'summon' ? 'summon'
        : s.attack === 'spit' ? 'spit'
        : 'windup_sweep';
      const w = Math.min(Math.max(s.windup, 0), 1);
      return { name, time: w * CLIP_LEN[name] };
    }
    case 'recover':
      return { name: 'recover', time: Math.min(s.t, CLIP_LEN.recover) };
    case 'idle': {
      const name = s.phase >= 3 ? 'idle_3' : s.phase === 2 ? 'idle_2' : 'idle_1';
      return { name, time: s.t % CLIP_LEN[name] };
    }
    default:
      return { name: 'idle_1', time: 0 };
  }
}
