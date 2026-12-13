// The Endless descent: a generated mine run that keeps escalating until the lamp goes out.
// Pure data generation (seeded), compiled by core/levelgen.js like any chapter.
import { mulberry32 } from '../core/rng.js';

export function makeEndless(seed = Date.now() & 0xffff, stops = 40) {
  const rnd = mulberry32(seed);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const track = [];
  for (let i = 0; i < stops; i++) {
    const tier = Math.min(1, i / (stops * 0.6)); // 0 → 1 over the first 60% of the run
    const n = 6 + Math.round(tier * 12);
    const spawns = [];
    let budget = n;
    while (budget > 0) {
      const roll = rnd();
      let type = 'hollow';
      if (roll < 0.18) type = 'lurker';
      else if (roll < 0.28 && i > 1) type = 'wailer';
      else if (roll < 0.36 && i > 3) type = 'shade';
      else if (roll < 0.42) type = 'moth';
      const count = type === 'moth' ? 6 + Math.floor(rnd() * 6) : type === 'hollow' ? 1 + Math.floor(rnd() * 3) : 1;
      const up = type === 'lurker' ? 3.5 : type === 'moth' ? 2.5 : 0;
      spawns.push({
        type, count, stagger: 0.8 + rnd() * 1.2, spread: [pick([-1.2, 1.2]), 0, 0.6],
        at: [(rnd() - 0.5) * 5, up, type === 'wailer' ? 16 + rnd() * 6 : 8 + rnd() * 14],
        delay: rnd() * (4 + tier * 10),
      });
      budget -= type === 'moth' ? 2 : count;
    }
    if (i > 5 && i % 6 === 0) spawns.push({ type: 'foreman', at: [0, 0, 20], delay: 6 });
    if (i % 5 === 2) spawns.push({ type: 'lamplighter', at: [-3, 0, 10], path: [[-3, 0, 10], [3, 0, 10]], delay: 3 + rnd() * 5 });
    track.push({
      len: 18 + rnd() * 14, turn: (rnd() - 0.5) * 50, climb: -rnd() * 2,
      stop: {
        clock: 40 + tier * 15,
        spawns,
        braziers: i % 3 === 0 ? [{ id: `e${i}`, at: [pick([-3, 3]), 1.2, 6 + rnd() * 4], radius: 5 }] : undefined,
      },
    });
  }
  track.push({ len: 20, turn: 0, climb: 0 });
  return { id: 'endless', name: 'The Endless Descent', subtitle: 'Down until the lamp goes out', set: 'mine', outdoor: false, speed: 4.6, track };
}
