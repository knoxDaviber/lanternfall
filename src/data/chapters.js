// Chapter list, in play order. Each chapter is compiled by core/levelgen.js.
import ch1 from './ch1.js';
import pithead from './ch_pithead.js';
import ch2 from './ch2.js';
import ch3 from './ch3.js';
import galleries from './ch_galleries.js';
import ch4 from './ch4.js';
import { FINDS, PICKUPS } from './finds.js';

// Foremen (the lamp-carrying Hollow) join several finales (not the mine mouth: it was too much there).
// stop = index among the chapter's stops; at = [right, up, ahead] in that stop's frame.
function addSpawn(ch, stop, spawn) {
  const stops = ch.track.filter((s) => s.stop).map((s) => s.stop);
  const st = stops[stop < 0 ? stops.length + stop : stop];
  if (st && !st.boss) st.spawns = [...st.spawns, spawn];
}
addSpawn(ch1, -1, { type: 'foreman', at: [1.5, 0, 22], delay: 14 });
addSpawn(pithead, -1, { type: 'foreman', at: [-2, 0, 22], delay: 4 });

// Shades (smoke wraiths that only move in the dark and can only be hurt in light) in the deep chapters.
// First taught in the chapel: one, on a quiet stop, with a hanging lamp to hand. The mine above has none.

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
ch2.drops = [0.6, 1.5, 2]; // B6: the mouth bites sooner now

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

// Clock tuning from human-paced bot runs (tools/bot.js HUMAN=1): these stops timed out too often.
function bumpClocks(ch, secs) {
  for (const seg of ch.track) if (seg.stop && !seg.stop.boss) seg.stop.clock += secs;
}
bumpClocks(pithead, 6);

// Shootable set pieces (core/events.js). at = [right of the rail, height off the floor, metres up the track].
// Under a mine roof everything hangs lower.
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
ch1.track.filter((t) => t.stop)[5].stop.scare = { at: [-4.6, 2.0, 16] }; // the lit window with a figure, seen on the ride in
addDress(ch1, 0, dress('door_barred', [-2, 0, 6], 20));
addDress(ch1, 2, dress('lamp_post_dead', [2, 0, 6], 0));
addDress(ch1, 3, dress('door_barred', [2, 0, 6], -20));
addDress(ch1, 5, dress('balcony', [-3, 0, 8], 0));
addDress(ch1, 9, dress('table_laid', [-2.2, 0, 5], 10));
addDress(ch1, 11, dress('washing_line', [0, 0, 7], 0));
addDress(ch1, 12, dress('lamp_post_dead', [-2, 0, 6], 0));
addDress(ch2, 0, dress('lamp_board', [-2.5, 0, 6], 90), dress('cage_empty', [2.9, 0, 9.5], -90));
addDress(ch2, 3, dress('brick_burst', [3, 0, 8], 0));
addDress(ch2, 12, dress('lamp_lattice', [-2.5, 0, 9], 90));
addDress(ch4, 7, dress('oil_cans', [-2.2, 0, 6], 90), dress('keeper_coat', [-2.2, 0, 8.2], 20), dress('cut_wick', [-2.1, 0, 9.8], 0)); // the Keeper's things (the walk's end)
addDress(ch3, 9, dress('chandelier', [0, 3.6, 7], 0)); // F7: hangs over the blackout stop
addGrab(pithead, 5, -1, 6);
addGrab(pithead, 11, 1, 8);
addEvents(ch1, 8, barrel([1.6, 0.52, 9]), { kind: 'barricade', at: [0, 0.8, 6.5], delay: 0, tell: 0, fuel: 0 }); // P4b: the cart cannot leave until it is shot apart or burnt
addEvents(pithead, 4, barrel([-1.6, 0.52, 9]));
addEvents(ch1, 1, rock([1.2, 5.5, 10], 3, { window: 4 }));
addEvents(ch1, 6, load([0, 3.8, 10]));
addEvents(ch1, 11, rock([-1.5, 5.5, 11]));
addEvents(pithead, 2, load([0, 3.8, 10]));
addEvents(pithead, 6, rock([1.5, 5.5, 10]), rock([-1.5, 5.5, 10], 9));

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
addDuel(pithead, 1, { tell: 3 });

// the first cannot hurt.
function addChase(ch, stop, chase) {
  ch.track.filter((s) => s.stop)[stop].stop.chase = chase;
}

// Hanging lamps (core/events.js): shoot the chain, and the fallen lamp lights the ground for the Shades.
const lamp = (at) => ({ kind: 'lamp', at, delay: 0, tell: 0, radius: 5 });

// The pithead (old index 1) left the play order; its file stays for after 1.0.
// B3: the Lamplighters who leave a gun crate when they get through (B9 gives them their line)
function addCrate(ch, stop, crate, extra = {}) {
  const st = ch.track.filter((s) => s.stop)[stop].stop;
  const i = st.spawns.findIndex((x) => x.type === 'lamplighter'); // the first man there: one gift a stop
  st.spawns = st.spawns.map((x, k) => (k === i ? { ...x, crate, ...extra } : x));
}
addCrate(ch1, 3, 'scattergun'); addCrate(ch2, 8, 'scattergun'); addCrate(ch3, 10, 'lever'); addCrate(galleries, 3, 'lever');
// B9: the chapel's first gives oil. Nothing attacks there, so he is the stop: at once, and near enough to name
addCrate(ch3, 2, 'oil', { delay: 0.5, at: [-3.5, 0, 8], path: [[-3.5, 0, 8], [-0.8, 0, 6.5], [2, 0, 8], [6, 0, 10]] });

// P2: where a retry wakes (stop indices, after all inserted stops)
ch1.checkpoints = [0, 4, 8, 12]; ch2.checkpoints = [0, 4, 7, 11]; ch3.checkpoints = [0, 3, 5, 8, 11]; galleries.checkpoints = [0, 3, 6, 8, 11]; ch4.checkpoints = [0, 3, 5, 8];
// J3: a brass bell at two stops of chapters 1 to 3; at = [right of the rail, height off the floor, up the track].
function addBell(ch, stop, at) {
  const st = ch.track.filter((s) => s.stop).map((s) => s.stop)[stop];
  st.events = [...(st.events || []), { kind: 'bell', at }];
}
addBell(ch1, 3, [-3.5, 2.8, 7]);
addBell(ch1, 13, [5, 2.8, 7]);
addBell(ch2, 4, [-2.5, 2.8, 7]);
addBell(ch2, 10, [-2.5, 2.8, 7]);
addBell(ch3, 1, [-2.5, 2.8, 7]);
addBell(ch3, 5, [-2.5, 2.8, 7]);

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
for (const ch of CHAPTERS) { ch.finds = FINDS[ch.id]; ch.pickups = PICKUPS[ch.id]; }
// P9: secrets on the rides (ride n leads to stop n; at = 0..1 along it). First one: gate, easiest, to the right.
const SECRETS = {
  gate: [
    { ride: 4, at: 0.5, side: 1, kind: 'oil', hide: 'window', text: 'A lamp-key hangs in a window, left by the last lamplighter.' },
    { ride: 6, at: 0.4, side: -1, kind: 'lore', hide: 'ledge', text: 'Names are to be written at the gate after dark.' },
    { ride: 10, at: 0.6, side: 1, kind: 'score', hide: 'timber', text: 'The toll book says everyone went through before noon.' },
    { ride: 12, at: 0.5, side: -1, kind: 'lore', hide: 'window', text: 'No cart leaves this lane while the Lamp is out.' },
  ],
  chapel: [
    { ride: 3, at: 0.5, side: -1, kind: 'lore', hide: 'ledge', text: 'Doors barred from within. The porch lamp was cold.' },
    { ride: 5, at: 0.5, side: 1, kind: 'score', hide: 'timber', text: 'The register counts ninety and the pews hold a hundred.' },
    { ride: 8, at: 0.5, side: -1, kind: 'oil', hide: 'ledge', text: 'Evan said keep the candle and he did not keep it.' },
    { ride: 11, at: 0.5, side: 1, kind: 'lore', hide: 'window', text: 'Pray for all who went down and none who came up.' },
  ],
  galleries: [
    { ride: 3, at: 0.5, side: 1, kind: 'oil', hide: 'timber', text: 'No. 3 level is drowned past the second rail.' },
    { ride: 6, at: 0.5, side: -1, kind: 'lore', hide: 'ledge', text: 'The old workings burn below and the air will not hold you.' },
    { ride: 10, at: 0.5, side: 1, kind: 'lore', hide: 'timber', text: 'The Lamp was hung where the coal runs out.' },
    { ride: 11, at: 0.5, side: -1, kind: 'score', hide: 'ledge', text: 'Someone counted the carts and the count is wrong.' },
  ],
  lamp: [
    { ride: 2, at: 0.5, side: -1, kind: 'lore', hide: 'ledge', text: 'The Lamp is out and the glass is unbroken.' },
    { ride: 3, at: 0.5, side: 1, kind: 'lore', hide: 'timber', text: 'Whoever doused it meant for the town to stay dark.' },
    { ride: 5, at: 0.5, side: -1, kind: 'score', hide: 'ledge', text: 'Carry what light you have and do not look back.' },
  ],
  mouth: [
    { ride: 2, at: 0.5, side: -1, kind: 'lore', hide: 'timber', text: 'Six lamps came up and six men did not.' },
    { ride: 5, at: 0.5, side: 1, kind: 'oil', hide: 'ledge', text: 'The no. 2 seam is sealed and the seal is fresh.' },
    { ride: 9, at: 0.5, side: -1, kind: 'lore', hide: 'timber', text: 'One rope for the cage and the rope is cut clean.' },
    { ride: 12, at: 0.45, side: 1, kind: 'score', hide: 'ledge', text: 'The shift bell was cast for one hundred men and rung for six.' },
  ],
};
for (const ch of CHAPTERS) ch.secrets = SECRETS[ch.id];

// B10: boards painted by the lampbearers before you, on the ride BEFORE the thing they speak of (ride n leads to stop n)
const board = (ride, text) => ({ ride, text });
const BOARDS = {
  gate: [
    board(0, 'AIM FOR THE HEAD'), board(1, 'THEY SPILL OIL. SHOOT IT. LIVE'), board(3, 'WHITE ONES STILL BURN. LET THEM PASS'),
    board(4, 'LOOK UP'), board(5, 'WHEN IT WAILS, GET DOWN'), board(6, 'CUT THE ROPE. DROP THE LOAD'), board(8, 'BARRELS BURN'),
    board(10, 'WE WERE NINE. NOW I PAINT ALONE'), board(13, 'THREE SHOTS OPEN THE GATE'),
  ],
  mouth: [board(2, 'WHEN IT SHRIEKS, FIND IT FAST')],
  // from chapter 3 on only where a new foe needs its one hint (user, 12-22: limited)
  chapel: [board(1, 'LIGHT HOLDS IT. THEN SHOOT'), board(3, 'IT WANTS YOUR FLAME. KILL IT')],
  galleries: [board(4, 'WAIT FOR THE BELL, THEN SHOOT')],
};
for (const ch of CHAPTERS) if (BOARDS[ch.id]) ch.boards = BOARDS[ch.id];
// small broken shop and pit signs lying about (user, 12-22): many in chapter 1, a few in chapter 2, none after
ch1.litter = 28; pithead.litter = 0; ch2.litter = 6;

// A2: replay set-ups for chapters 2 to 5. The alt of a stop is its finished spawn list mirrored left to right:
// never a later start (an alt never waits longer than its stop). Chapter 1 carries its alts in ch1.js.
function mirrorAlt(ch, picks) {
  const stops = ch.track.filter((t) => t.stop).map((t) => t.stop);
  for (const n of picks) {
    const st = stops[n];
    st.alt = {
      spawns: st.spawns.map((s) => ({
        ...s,
        at: [-s.at[0], s.at[1], s.at[2]],
        ...(s.spread ? { spread: [-s.spread[0], s.spread[1], s.spread[2]] } : {}),
        ...(s.path ? { path: s.path.map((p) => [-p[0], p[1], p[2]]) } : {}),
      })),
    };
  }
}
mirrorAlt(ch2, [1, 5, 9, 10]);
mirrorAlt(ch3, [0, 4, 7, 9]);
mirrorAlt(galleries, [0, 2, 6, 9]);
mirrorAlt(ch4, [1, 2, 3, 4]);

// A2: where a mirrored set is the same stop again (spawns on the middle line or out of one door), the alt is written by hand:
// same types and counts, other angles, or the two groups in the other order. `fn` gets the plain list.
function handAlt(ch, n, fn) {
  const st = ch.track.filter((t) => t.stop).map((t) => t.stop)[n];
  st.alt = { spawns: fn(st.spawns) };
}
const groups = (list, type) => list.filter((s) => s.type === type);
const rest = (list, ...types) => list.filter((s) => !types.includes(s.type));
/** One group split in two, from the left and from the right. */
const split = (s, x, delay = s.delay) => [-1, 1].map((side) => ({ ...s, at: [side * x, s.at[1], s.at[2]], count: side < 0 ? Math.ceil(s.count / 2) : Math.floor(s.count / 2), spread: [-side, s.spread[1], 0], delay }));
/** Each group of `list` moved to its own place, in turn. */
const placed = (list, ...at) => list.map((s, i) => ({ ...s, at: at[i] || s.at, ...(s.spread ? { spread: [1, 0, 1] } : {}) }));
// mouth: the wailer first and the moths late, from both sides; the two shifts climb out left and right
handAlt(ch2, 9, (l) => {
  const [moth] = groups(l, 'moth'), [wail] = groups(l, 'wailer');
  return [...rest(l, 'moth', 'wailer'), { ...wail, at: [5, 1.5, 18], delay: moth.delay }, ...split(moth, 5, wail.delay)];
});
handAlt(ch2, 10, (l) => l.map((s, i) => (i ? { ...s, door: -1, at: [0, 0, 8] } : s)));
// chapel: the file splits between the aisles, the right one first (the lantern would hide the left); in the dark the waves change aisles
handAlt(ch3, 0, ([s]) => [{ ...s, at: [5, 0, 12], count: 2, spread: [0, 0, 1.5] }, { ...s, at: [-8, 0, 11], count: 2, spread: [0, 0, 1.5], delay: s.delay + 2 }]);
handAlt(ch3, 9, (l) => { let n = 0; return l.map((s) => (s.type === 'shade' ? { ...s, at: [[-6, 6, 0][n++ % 3], 0, 18], spread: [1.5, 0, 1] } : s)); });
// galleries: stop 0 looks left; stop 6 has the Hollows before the wailer
handAlt(galleries, 0, (l) => [{ ...l[0], count: 1 }, { ...l[0], count: 1, door: -1, at: [0, 0, 10], delay: l[0].delay + 4 }]);
handAlt(galleries, 6, (l) => l.map((s) => (s.type === 'wailer' ? { ...s, delay: 14 } : s)));
// the Lurkers and Shades that sat by the middle line come from the sides
handAlt(ch2, 1, (l) => { const [lurk] = groups(l, 'lurker'); return [...rest(l, 'lurker'), ...split(lurk, 5)]; });
handAlt(galleries, 2, (l) => l.map((s) => (s.type === 'lurker' ? { ...s, at: [-6, 3.8, 6], spread: [0.5, 0, 0.8] } : s)));
handAlt(galleries, 9, (l) => l.map((s) => (s.type === 'snuffer' ? { ...s, delay: 17 } : s)));
// lamp: the moths come from both sides
handAlt(ch4, 3, (l) => { const [moth] = groups(l, 'moth'); return [...rest(l, 'moth'), ...split(moth, 6)]; });

// B6: the threat starts at once. At every fighting stop the wait before the first hostile is cut, one Hollow runs in
// first from close enough to strike in 3 to 6 s (4 to 7 in chapter 1), and nothing that hits from afar beats it to you.
const LEAD_M = 14;
const HOSTILE = (s) => s.type !== 'lamplighter';
const RUNNER = (s) => s.type === 'hollow' && !s.prey && !s.door;
function lead(spawns, first, hold) {
  if (!spawns.some(HOSTILE)) return spawns;
  const wait = Math.min(...spawns.filter(HOSTILE).map((s) => s.delay || 0));
  let out = spawns.map((s) => (HOSTILE(s) ? { ...s, delay: (s.delay || 0) - wait } : s));
  if (!out.some(RUNNER)) { // taken out of a group where there is one, so the wave is no bigger
    const g = out.findIndex((s) => s.type === 'hollow' && !s.prey && s.count > 1);
    out = [{ type: 'hollow', at: [0, 0, LEAD_M], delay: 0 }, ...out.map((s, k) => (k === g ? { ...s, count: s.count - 1 } : s))];
  }
  const i = out.reduce((b, s, k) => (RUNNER(s) && (b < 0 || s.delay < out[b].delay) ? k : b), -1);
  return out.map((s, k) => {
    if (k === i) {
      const far = Math.hypot(s.at[0], s.at[2]), near = Math.min(1, LEAD_M / (far || 1));
      return { ...s, delay: hold, lead: true, at: [s.at[0] * near, s.at[1], s.at[2] * near] }; // lead: no walk-in (levelgen)
    }
    const min = Math.max(hold, s.type === 'wailer' ? first + 1.5 : s.type === 'moth' ? first + 0.5 : s.type === 'lurker' ? first : 0);
    return (s.delay || 0) < min ? { ...s, delay: min } : s;
  });
}
// B6: fights are over sooner now that they run, so the middle chapters send a last pair after the rest
function closer(spawns, side, n = 2) {
  if (!spawns.some((s) => s.type === 'hollow' && !s.prey)) return spawns;
  const last = Math.max(...spawns.map((s) => s.delay || 0));
  return [...spawns, { type: 'hollow', at: [2 * side, 0, 16], delay: last + 2, count: n, stagger: 1.2, spread: [-1.5 * side, 0, 1] }];
}

// two short stops where the runner would arrive too soon: it sets off a moment later (stop index: seconds, doubled by levelgen)
const HOLD = new Map([[ch1, { 8: 1.3 }], [ch2, { 4: 0.35 }]]);
for (const ch of CHAPTERS) {
  for (const [n, { stop }] of ch.track.filter((t) => t.stop).entries()) {
    if (stop.boss || stop.runaway) continue;
    const first = ch === ch1 ? 1.4 : 0.3;
    if ((ch === ch2 || ch === ch3 || ch === galleries) && !/scare|calm/.test(stop.intent || '')) {
      stop.spawns = closer(stop.spawns, n % 2 ? 1 : -1, ch === ch2 ? 1 : 2);
      if (stop.alt) stop.alt = { ...stop.alt, spawns: closer(stop.alt.spawns, n % 2 ? -1 : 1, ch === ch2 ? 1 : 2) };
    }
    const hold = HOLD.get(ch)?.[n] || 0;
    stop.spawns = lead(stop.spawns, first, hold);
    if (stop.alt) stop.alt = { ...stop.alt, spawns: lead(stop.alt.spawns, first, hold) };
  }
}

// A3: chapter 1 forks at the laid table. One level and one rail: both ways lie one after the other, joined by three
// identical covered passages, and the cart jumps from the middle of one to the middle of another (core/game.js).
// Main way: passage 1 → passage 2 (skips the side stops). Side way: passage 2 → passage 3 (skips stops 10 and 11).
// It runs last: everything above counts stops by index.
const PASSAGE = 14;
const LEAD = 4; // A4: open ground between the table and passage 1, so the lever stands clear of it
const passage = (n) => ({ len: PASSAGE, turn: 0, climb: 0, passage: n });
function insertFork(ch, { after, rejoin, side }) {
  const at = (n) => ch.track.indexOf(ch.track.filter((t) => t.stop)[n]);
  const n = side.filter((t) => t.stop).length;
  const moved = (i) => (i > after ? i + n : i);
  // the old stops keep their old numbers for the flankers and the replay bits (core/levelgen.js)
  ch.track.filter((t) => t.stop).forEach(({ stop }, i) => { if (i > after) stop.flankIndex = i; });
  // passage 3 and the turn that makes its heading match the other two come out of the stop before the gate
  const last = at(rejoin), turn = ch.track.slice(at(after) + 1, last).reduce((h, t) => h + t.turn, 0);
  const straight = 10, bend = 4, lead3 = straight + bend, far = ch.track[last];
  const curve = far.turn * straight / far.len; // the first metres run as they did, so the doors up the street stay put
  ch.track.splice(last, 1,
    { len: straight, turn: curve, climb: 0 }, { len: bend, turn: -turn - curve, climb: 0 }, passage(3),
    { ...far, len: far.len - PASSAGE - lead3, turn: far.turn + turn });
  // half of passage 1 and half of passage 2 come out of the ride to the stop after the table
  const next = at(after + 1);
  ch.track[next] = { ...ch.track[next], len: ch.track[next].len - PASSAGE - LEAD };
  ch.track.splice(next, 0, { len: LEAD, turn: 0, climb: 0 }, passage(1), ...side, passage(2));
  ch.checkpoints = ch.checkpoints.map(moved);
  ch.finds = ch.finds?.map((x) => ({ ...x, stop: moved(x.stop) }));
  ch.pickups = ch.pickups?.map((x) => ({ ...x, stop: moved(x.stop) }));
  // rides that now begin with skipped track or a passage: the thing hangs further along them
  // (the one on the ride through passage 3 goes to the last ride, which both ways see in full)
  const AT = { [after + 1]: { secret: 0.8, board: 34 } };
  ch.secrets = ch.secrets?.map((x) => ({ ...x, ride: moved(x.ride === rejoin ? rejoin + 1 : x.ride), ...(AT[x.ride]?.secret && { at: AT[x.ride].secret }) }));
  ch.boards = ch.boards?.map((x) => ({ ...x, ride: moved(x.ride), ...(AT[x.ride]?.board && { at: AT[x.ride].board }) }));
  ch.fork = { at: after, side: [after + 1, after + n], rejoin: rejoin + n };
}
// The side way's stops come from the pithead (not in the play order): a load on a rope, then a barrel.
// No braziers there (light slots), and the threat starts at once as everywhere (B6). Its waves were written for a
// later chapter, so they are thinned to keep the way within chapter 1's difficulty.
const SIDE_SHARE = 0.6;
function sideStop(n, len, turn, share = SIDE_SHARE) {
  const { braziers, ...stop } = structuredClone(pithead.track.filter((t) => t.stop)[n].stop);
  for (const [i, e] of (stop.events || []).filter((e) => e.kind === 'falling').entries()) e.delay = 4 + i * 6; // A5: 6 s apart
  return { len, turn, climb: 0, stop: { ...stop, flankIndex: n, spawns: lead(stop.spawns.map((s) => (s.count > 1 ? { ...s, count: Math.round(s.count * share) } : s)), 1.4, 0) } };
}
/** Chapter 1 without its fork, for test/fork.test.js. */
export const PLAIN_GATE = structuredClone(ch1);
insertFork(ch1, { after: 9, rejoin: 12, side: [sideStop(2, 22, 16), sideStop(4, 26, -16, 0.3), sideStop(6, 22, 0, 0.25), { len: 14, turn: 0, climb: 0 }] });
// A5: what only the low street has: a secret on the ride to its second stop, plain oil at that stop
const low = ch1.fork.side[0] + 1;
ch1.secrets = [...ch1.secrets, { ride: low, at: 0.5, side: -1, kind: 'oil', hide: 'window', text: 'The low street was shut the week before the Lamp went out.' }];
ch1.pickups = [...(ch1.pickups || []), { stop: low, pos: [1.4, 0.35, 6], kind: 'oil', text: 'A full can, left where the street was shut.' }];
