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
ch1.track.filter((t) => t.stop)[5].stop.scare = { at: [0, 2.6, 16] }; // the lit window with a figure, seen on the ride in
addDress(ch1, 0, dress('door_barred', [-2, 0, 6], 20));
addDress(ch1, 2, dress('lamp_post_dead', [2, 0, 6], 0));
addDress(ch1, 3, dress('door_barred', [2, 0, 6], -20));
addDress(ch1, 5, dress('balcony', [-3, 0, 8], 0));
addDress(ch1, 9, dress('table_laid', [-2.2, 0, 5], 10));
addDress(ch1, 11, dress('washing_line', [0, 0, 7], 0));
addDress(ch1, 12, dress('lamp_post_dead', [-2, 0, 6], 0));
addDress(ch2, 0, dress('lamp_board', [-2.5, 0, 6], 90), dress('cage_empty', [2.5, 0, 7], -90));
addDress(ch2, 3, dress('brick_burst', [-4.2, 0, 11], 0));
addDress(ch2, 12, dress('lamp_lattice', [-2.5, 0, 9], 90));
addDress(ch4, 7, dress('oil_cans', [-2.2, 0, 6], 90), dress('keeper_coat', [-2.2, 0, 8.2], 20), dress('cut_wick', [-2.1, 0, 9.8], 0)); // the Keeper's things (the walk's end)
addDress(ch3, 9, dress('chandelier', [0, 2.2, 7], 0)); // F7: hangs over the blackout stop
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
  chapel: [board(1, 'LIGHT HOLDS IT. THEN SHOOT'), board(3, 'IT WANTS YOUR FLAME. KILL IT')],
  galleries: [board(4, 'WAIT FOR THE BELL, THEN SHOOT')],
};
for (const ch of CHAPTERS) if (BOARDS[ch.id]) ch.boards = BOARDS[ch.id];

// A2: replay set-ups for chapters 2 to 5. The alt of a stop is its finished spawn list mirrored left to right with every
// delay 1.5 s later: same types and counts, other side, other timing. Chapter 1 carries its alts in ch1.js.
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
        delay: (s.delay || 0) + 1.5,
      })),
    };
  }
}
mirrorAlt(ch2, [1, 5, 9, 10]);
mirrorAlt(ch3, [0, 4, 7, 9]);
mirrorAlt(galleries, [0, 2, 6, 9]);
mirrorAlt(ch4, [1, 2, 3, 4]);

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
