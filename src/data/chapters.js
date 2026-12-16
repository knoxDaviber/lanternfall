// Chapter list, in play order. Each chapter is compiled by core/levelgen.js.
import ch1 from './ch1.js';
import pithead from './ch_pithead.js';
import ch2 from './ch2.js';
import ch3 from './ch3.js';
import galleries from './ch_galleries.js';
import ch4 from './ch4.js';
import { FINDS } from './finds.js';

// Foremen (the lamp-carrying Hollow) join several finales (not the mine mouth: it was too much there).
// stop = index among the chapter's stops; at = [right, up, ahead] in that stop's frame.
function addSpawn(ch, stop, spawn) {
  const stops = ch.track.filter((s) => s.stop).map((s) => s.stop);
  const st = stops[stop < 0 ? stops.length + stop : stop];
  if (st && !st.boss) st.spawns = [...st.spawns, spawn];
}
addSpawn(ch1, -1, { type: 'foreman', at: [1.5, 0, 22], delay: 14 });
addSpawn(pithead, -1, { type: 'foreman', at: [-2, 0, 22], delay: 4 });
addSpawn(galleries, -1, { type: 'foreman', at: [0, 0, 20], delay: 12 });
addSpawn(galleries, -1, { type: 'foreman', at: [-1.5, 0, 24], delay: 28 });

// Shades (smoke wraiths that only move in the dark and can only be hurt in light) in the deep chapters.
// First taught in the chapel: one, on a quiet stop, with a hanging lamp to hand. The mine above has none.
addSpawn(galleries, 2, { type: 'shade', at: [0, 0, 22], delay: 2 });
addSpawn(galleries, 6, { type: 'shade', at: [1, 0, 22], delay: 1, count: 2, stagger: 3, spread: [-2, 0, 1] });
addSpawn(galleries, 10, { type: 'shade', at: [0, 0, 24], delay: 2, count: 3, stagger: 2, spread: [1.5, 0, 1] });
addSpawn(ch4, 2, { type: 'shade', at: [-6, 0, 24], delay: 2, count: 3, stagger: 2, spread: [6, 0, 0] });
addSpawn(ch4, 6, { type: 'shade', at: [0, 0, 26], delay: 3, count: 4, stagger: 2, spread: [3, 0, 1] });

// F2: the mouth and the chapel get lean oil ([0.4, 1, 1.8]) and 1.3 times the hollows, lurkers and shades (not at scare or calm stops).
function leanOil(ch) {
  ch.drops = [0.4, 1, 1.2];
  for (const { stop } of ch.track) {
    if (!stop || stop.boss || /scare|calm/.test(stop.intent || '')) continue;
    stop.spawns = stop.spawns.map((sp) => (['hollow', 'lurker', 'shade'].includes(sp.type) && sp.count > 1 ? { ...sp, count: Math.round(sp.count * 1.3) } : sp));
  }
}
leanOil(ch2);
leanOil(ch3);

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
insertStop(ch1, 9, 16, { ...BEHIND(2, [{ type: 'lurker', at: [3, 0, -10], delay: 6 }]), frame: 'back', intent: '2 Hollows and 1 Lurker have followed you' });
insertStop(galleries, 8, 18, BEHIND(7, [{ type: 'wailer', at: [0, -0.5, -22], delay: 3 }]));
insertStop(ch4, 7, 22, BEHIND(8, [{ type: 'foreman', at: [0, 0, -26], delay: 8 }]));

// Clock tuning from human-paced bot runs (tools/bot.js HUMAN=1): these stops timed out too often.
function bumpClocks(ch, secs) {
  for (const seg of ch.track) if (seg.stop && !seg.stop.boss) seg.stop.clock += secs;
}
bumpClocks(pithead, 6);
bumpClocks(ch4, 18);

// Shootable set pieces (core/events.js). at = [right of the rail, height off the floor, metres up the track].
// The first rock is `safe`: it shows the trick and cannot hurt. Under a mine roof everything hangs lower.
function addEvents(ch, stop, ...events) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  st.events = [...(st.events || []), ...events];
}
const rock = (at, delay = 4, extra = {}) => ({ kind: 'falling', at, delay, tell: 1.2, window: 2.6, dmg: 12, ...extra });
const load = (at) => ({ kind: 'rope', at, delay: 0, radius: 3.5 });
const barrel = (at) => ({ kind: 'barrel', at, delay: 0, tell: 0, radius: 3.5 });
// Grabbers: they come up at the side of the cart for the lamp (side -1 left, 1 right). One new threat to
// look sideways for: shown alone late in the first chapter, then mixed into busy stops.
function addGrab(ch, stop, side, delay) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  const [x, , z] = st.look || [0, 0, 1], yaw = Math.atan2(x, z); // beside the cart as the player is facing
  const r = side < 0 ? -0.8 : 1.25, a = side < 0 ? 2.7 : 2.1; // further in on the left, clear of the lantern
  st.spawns.push({ type: 'grabber', at: [r * Math.cos(yaw) + a * Math.sin(yaw), -0.2, a * Math.cos(yaw) - r * Math.sin(yaw)], delay });
}
// P4 (4): the gate keeps its barricade stop 8 free of the Grabber (the grab goes to mouth stops 5 and 11)

// Dressing (props with a story), by stop: model, at = [right, up, ahead] along the track, at is relative to where the stop looks (so it is in view); yaw in degrees off facing the player.
function addDress(ch, stop, ...items) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  st.dress = [...(st.dress || []), ...items];
}
const ON_HOUSE = new Set(['door_barred', 'balcony', 'table_laid']); // F6 (1): snapped to a house front by gfx/props.js
const dress = (model, at, yaw = 0) => ({ model, at, yaw, ...(ON_HOUSE.has(model) ? { onHouse: true } : {}) });
ch1.track.filter((t) => t.stop)[5].stop.scare = { at: [0, 2.6, 16] }; // the lit window with a figure, seen on the ride in
addDress(ch1, 0, dress('door_barred', [-2, 0, 6], 20));
addDress(ch1, 2, dress('lamp_post_dead', [2, 0, 6], 0));
addDress(ch1, 3, dress('door_barred', [2, 0, 6], -20));
addDress(ch1, 5, dress('balcony', [-3, 0, 8], 0));
addDress(ch1, 9, dress('table_laid', [-2.2, 0, 5], 10));
addDress(ch1, 11, dress('washing_line', [0, 0, 7], 0));
addDress(ch1, 12, dress('lamp_post_dead', [-2, 0, 6], 0));
addDress(ch2, 0, dress('lamp_board', [-2.5, 0, 6], 90), dress('cage_empty', [2.5, 0, 7], -90));
addDress(ch2, 3, dress('brick_burst', [-1.7, 0, 11], 0));
addDress(ch2, 12, dress('lamp_lattice', [-2.5, 0, 9], 90));
addDress(ch3, 9, dress('chandelier', [0, 2.2, 7], 0)); // F7: hangs over the blackout stop
addGrab(pithead, 5, -1, 6);
addGrab(pithead, 11, 1, 8);
addGrab(galleries, 2, 1, 5);
addGrab(galleries, 8, -1, 5);
addGrab(ch4, 2, -1, 6);
addGrab(ch4, 7, 1, 8);
addEvents(ch1, 8, barrel([1.6, 0.52, 9]), { kind: 'barricade', at: [0, 0.8, 6.5], delay: 0, tell: 0, fuel: 0 }); // P4b: the cart cannot leave until it is shot apart or burnt
addEvents(pithead, 4, barrel([-1.6, 0.52, 9]));
addEvents(galleries, 7, barrel([-1.3, 0.52, 8]));
addEvents(ch4, 5, barrel([1.6, 0.52, 9]));
addEvents(ch1, 1, rock([1.2, 5.5, 10], 3, { safe: true, window: 4 }));
addEvents(ch1, 6, load([0, 3.8, 10]));
addEvents(ch1, 11, rock([-1.5, 5.5, 11]));
addEvents(pithead, 2, load([0, 3.8, 10]));
addEvents(pithead, 6, rock([1.5, 5.5, 10]), rock([-1.5, 5.5, 10], 9));
addEvents(galleries, 4, rock([0.8, 2.8, 10]), rock([-0.8, 2.8, 10], 6), rock([0, 2.8, 11], 8));
addEvents(galleries, 9, load([0, 2.7, 9]));
addEvents(ch4, 3, rock([1.5, 5.5, 10]), rock([-1.5, 5.5, 11], 7));
addEvents(ch4, 8, load([0, 3.8, 10]));

// Quickdraw (core/quickdraw.js): one stands alone and waits for the bell; the rest of the wave holds back.
function addDuel(ch, stop, extra = {}) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  st.spawns = [{ type: 'duelist', at: [0, 0, 5.5], delay: 0.5, ...extra }, ...st.spawns.map((x) => ({ ...x, delay: (x.delay || 0) + 3 }))];
  st.clock += 6;
}
// Escort (core/escort.js): the stop's lamplighter becomes a ward, and two Hollows go for him, not you.
function addEscort(ch, stop, extra = {}) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  // a long zigzag: his own crossing is over in 3 s once squeezed into a mine tunnel
  const path = [[-3, 0, 8], [3, 0, 11], [-3, 0, 14], [3, 0, 17]];
  st.spawns = st.spawns.map((x) => (x.type === 'lamplighter' ? { ...x, at: path[0], path, escort: true, ...extra } : x));
  st.spawns.push({ type: 'hollow', prey: true, at: [-1.5, 0, 20], delay: 1.5, count: 2, stagger: 1.5, spread: [3, 0, 1] });
  st.clock += 6;
}
addDuel(pithead, 1, { safe: true, tell: 3 });
addDuel(galleries, 6);
addDuel(ch4, 1);
addEscort(galleries, 3);
addEscort(ch4, 4);

// Chases (core/chase.js): Hollows run beside the cart on the long way to a stop. New in the galleries;
// the first cannot hurt.
function addChase(ch, stop, chase) {
  ch.track.filter((s) => s.stop)[stop].stop.chase = chase;
}
addChase(galleries, 6, { count: 2, gap: 2, safe: true });
addChase(galleries, 10, { count: 4 });
addChase(ch4, 6, { count: 4 });

// Hanging lamps (core/events.js): shoot the chain, and the fallen lamp lights the ground for the Shades.
const lamp = (at) => ({ kind: 'lamp', at, delay: 0, tell: 0, radius: 5 });
addEvents(galleries, 2, lamp([1, 3.0, 11]));
addEvents(ch4, 2, lamp([0, 4, 12]));

// The pithead (old index 1) left the play order; its file stays for after 1.0.
// P2: where a retry wakes (stop indices, after all inserted stops)
ch1.checkpoints = [0, 4, 8, 12]; ch2.checkpoints = [0, 4, 7, 11]; ch3.checkpoints = [0, 3, 5, 8, 11]; galleries.checkpoints = [0, 3, 6, 8, 11]; ch4.checkpoints = [0, 3, 5, 8];
export const CHAPTERS = [ch1, ch2, ch3, galleries, ch4];

// Saves from the six-entry list count unlocked chapters by index: drop the pithead's slot. Bests are keyed by id and stay valid.
export function migrateSave(sv) {
  const save = sv && typeof sv === 'object' ? sv : { unlocked: 1, best: {} };
  if ((save.v || 0) < 3) {
    if (save.unlocked >= 2) save.unlocked -= 1;
    save.v = 3;
  }
  save.unlocked = Math.max(1, Math.min(CHAPTERS.length, Number(save.unlocked) || 1));
  save.best ||= {};
  return save;
}
// Finds (lore scraps and small rewards), by chapter id; stop = index after the set pieces are in.
for (const ch of CHAPTERS) ch.finds = FINDS[ch.id];
// P9: secrets on the rides (ride n leads to stop n; at = 0..1 along it). First one: gate, easiest, to the right.
const SECRETS = { gate: [{ ride: 4, at: 0.5, side: 1, kind: 'oil', text: 'A lamp-key hangs in a window, left by the last lamplighter.' }] };
for (const ch of CHAPTERS) ch.secrets = SECRETS[ch.id];
