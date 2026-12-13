// Chapter list, in play order. Each chapter is compiled by core/levelgen.js.
import ch1 from './ch1.js';
import pithead from './ch_pithead.js';
import ch2 from './ch2.js';
import ch3 from './ch3.js';
import galleries from './ch_galleries.js';
import ch4 from './ch4.js';

// Foremen (the lamp-carrying Hollow) join several finales (not the mine mouth: it was too much there).
// stop = index among the chapter's stops; at = [right, up, ahead] in that stop's frame.
function addSpawn(ch, stop, spawn) {
  const stops = ch.track.filter((s) => s.stop).map((s) => s.stop);
  const st = stops[stop < 0 ? stops.length + stop : stop];
  if (st && !st.boss) st.spawns = [...st.spawns, spawn];
}
addSpawn(ch1, -1, { type: 'foreman', at: [1.5, 0, 22], delay: 6 });
addSpawn(pithead, -1, { type: 'foreman', at: [-2, 0, 22], delay: 4 });
addSpawn(ch3, 5, { type: 'foreman', at: [0, 0, 18], delay: 8 });
addSpawn(ch3, -1, { type: 'foreman', at: [3, 0, 22], delay: 20 });
addSpawn(galleries, -1, { type: 'foreman', at: [0, 0, 20], delay: 12 });
addSpawn(galleries, -1, { type: 'foreman', at: [-1.5, 0, 24], delay: 28 });

// Shades (smoke wraiths that only move in the dark and can only be hurt in light) in the deep chapters.
addSpawn(ch2, 4, { type: 'shade', at: [0, 0, 22], delay: 3 });
addSpawn(ch2, 9, { type: 'shade', at: [-1, 0, 24], delay: 2 });
addSpawn(ch3, 3, { type: 'shade', at: [-4, 0, 20], delay: 4, count: 2, stagger: 3, spread: [8, 0, 0] });
addSpawn(ch3, 8, { type: 'shade', at: [0, 0, 24], delay: 1, count: 3, stagger: 2.5, spread: [3, 0, 1] });
addSpawn(galleries, 2, { type: 'shade', at: [0, 0, 22], delay: 2 });
addSpawn(galleries, 6, { type: 'shade', at: [1, 0, 22], delay: 1, count: 2, stagger: 3, spread: [-2, 0, 1] });
addSpawn(galleries, 10, { type: 'shade', at: [0, 0, 24], delay: 2, count: 3, stagger: 2, spread: [1.5, 0, 1] });
addSpawn(ch4, 2, { type: 'shade', at: [-6, 0, 24], delay: 2, count: 3, stagger: 2, spread: [6, 0, 0] });
addSpawn(ch4, 6, { type: 'shade', at: [0, 0, 26], delay: 3, count: 4, stagger: 2, spread: [3, 0, 1] });

// Set pieces: "something follows the cart". The camera turns to face back down the line.
function insertStop(ch, segIndex, len, stop) {
  ch.track.splice(segIndex, 0, { len, turn: 0, climb: 0, stop });
}
const BEHIND = (n, extra = []) => ({
  clock: 40, look: [0, 1.4, -14],
  spawns: [
    { type: 'hollow', at: [-1.5, 0, -24], delay: 0.5, count: n, stagger: 1.4, spread: [1.5, 0, -1.5] },
    ...extra,
  ],
});
insertStop(ch1, 9, 16, BEHIND(5, [{ type: 'lurker', at: [3, 0, -10], delay: 6 }]));
insertStop(ch2, 6, 18, BEHIND(4, [{ type: 'lurker', at: [0, 4, -8], delay: 6 }]));
insertStop(galleries, 8, 18, BEHIND(7, [{ type: 'wailer', at: [0, -0.5, -22], delay: 3 }]));
insertStop(ch4, 7, 22, BEHIND(8, [{ type: 'foreman', at: [0, 0, -26], delay: 8 }]));

// Clock tuning from human-paced bot runs (tools/bot.js HUMAN=1): these stops timed out too often.
function bumpClocks(ch, secs) {
  for (const seg of ch.track) if (seg.stop && !seg.stop.boss) seg.stop.clock += secs;
}
bumpClocks(pithead, 6);
bumpClocks(ch3, 20);
bumpClocks(ch4, 18);

export const CHAPTERS = [ch1, pithead, ch2, ch3, galleries, ch4];
