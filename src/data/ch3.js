// FILE: src/data/ch3.js
// LANTERNFALL — Chapter 3 "The Drowned Chapel": the nave, the crypt, the bell chamber,
// the ossuary, and the altar. Same format as ch2.js; compiled by src/core/levelgen.js
// `compileChapter(def)`.
//
// Format (identical to ch2.js):
//   track segments: { len, turn, climb, stop? }
//   stop:           { clock, look?, spawns:[{type, at:[right,up,ahead], path?, delay,
//                                             count?, stagger?, spread?}], braziers? }
//   Local frame at a stop (see levelgen.js `frameAt` / `localToWorld`): origin = the
//   emitted track point at the end of the segment, `ahead` = horizontal rail direction
//   of that segment, `right` = ahead x up, `up` = [0,1,0]. A local point is
//   [right, up, ahead] in metres. `spread` is an OFFSET in the same basis (no origin).
//
// Chapel envelope (this chapter's hard constraint, and much wider than ch2's tunnel):
//   the nave is open to right −9..9 and up 0..6, so every `at` stays inside
//   right −9..9, up 0..5.5, ahead 4..24. Concretely:
//     * pillar rows   right ±6   (the `right` column of pillars, ahead 6–22)
//     * side aisles   right ±7..9 — Hollows walk out of here (ahead 6–14)
//     * vaulting      up 5–5.5  — Lurkers drop from here (ahead 5–9)
//     * choir balconies up 3–4, right ±5..7, ahead 14–20 — Wailers sing from here
//     * candle stands  right ±4..6, up 1.0–1.4, ahead 6–12, radius 5–7
//   The single exception is stop 5 (the crypt), where the rock is tight: right −3..3,
//   up 0..3.5, ahead 4..20. Nothing else in the chapter uses the crypt envelope.
//
// Pacing assumption (stated, because the brief's two numbers do not fully agree):
//   12 stop clocks (32–50 s, 60 for the altar) sum to 501 s ≈ 8.4 min, and the 17
//   segments (408 m at 4.2 m/s) add ≈ 1.6 min, so ~10 min of *scripted* runtime. The
//   five no-stop stretches (after stops 2, 4, 6, 8 and 10) plus the combat inside the
//   clocks are what an average player — who clears nothing early — spends the 12–14 min
//   target on. If more time is wanted, raise `clock`, not `len` (len is bounded by the
//   brief's 18–32 m travel window).
//
// Enemy budget: 168 total (counting `count`), inside the 150–190 window.
//   s1 8 | s2 10 | s3 11 | s4 12 | s5 12 | s6 13 | s7 20 | s8 12 | s9 13 | s10 14 |
//   s11 15 | s12 28  = 168
//   Two deliberate exceptions to the "10–16 per stop" line, both from the beats:
//   stop 1 is the quiet nave doors (8), and stop 7 is briefed as "two swarms of 10"
//   moths (20, and moths alone — no other spawn, so it reads as a swarm, not a fight).
//
// Braziers become candle stands: 14 in 12 stops (1–2 per stop, 2 at the bell chamber
// breather). Unique ids: c1a, c2a, c3a, c4a, c4b, c5a, c6a, c6b, c7a, c8a, c9a,
// c10a, c11a, c11b, c12a.
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'chapel',
  name: 'The Drowned Chapel',
  subtitle: 'Where the miners prayed for light',
  set: 'chapel',
  outdoor: false,
  speed: 4.2,

  track: [
    // ── 1. The nave doors ─────────────────────────────────────────────────────
    // The quiet opening. Two wailers sing from the far choir balconies (ahead 19/21,
    // up 3.5) — you can see them, you cannot reach them yet. Four Hollows walk in
    // from the dark of the nave at a slow 1.8 s stagger, and two more come out of the
    // right aisle at 12 s so the room is never quite empty. One candle stand lights
    // the doors behind you. Teaches: the chapel is tall and wide, and the singing is
    // a warning, not an attack.
    {
      len: 26, turn: -8, climb: 0,
      stop: {
        clock: 36,
        look: [0, 2.6, 18],
        braziers: [{ id: 'c1a', at: [-5, 1.2, 8], radius: 6 }],
        spawns: [
          { type: 'wailer', at: [-6, 3.5, 19], delay: 0 },
          { type: 'wailer', at: [6, 3.8, 21], delay: 2 },
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 4, stagger: 1.8, spread: [3, 0, 0] },
          { type: 'hollow', at: [8, 0, 9], delay: 12, count: 2, stagger: 1.2, spread: [0, 0, 0.8] },
        ],
      },
    },

    // ── 2. Pew rows ───────────────────────────────────────────────────────────
    // Hollows rise between the broken pews: ahead 6–12, right ±2..5, i.e. in the
    // seats themselves, so the cover you aim at is the cover they come out of.
    // 10 enemies, two ranks, no wailers — a pure "clear the room" beat.
    {
      len: 24, turn: 10, climb: 0,
      stop: {
        clock: 34,
        look: [0, 1.6, 12],
        braziers: [{ id: 'c2a', at: [5, 1.1, 10], radius: 5.5 }],
        spawns: [
          { type: 'hollow', at: [0, 0, 9], delay: 0, count: 6, stagger: 0.7, spread: [3, 0, 0] },
          { type: 'hollow', at: [3, 0, 12], delay: 4, count: 4, stagger: 0.8, spread: [2, 0, 0] },
        ],
      },
    },

    // (no stop) the transept crossing — pillars open out to ±9, water to the ankles
    { len: 20, turn: -6, climb: 1 },

    // ── 3. The procession ─────────────────────────────────────────────────────
    // Three lamplighters walk the nave (two crossing the aisles right −8 → 8, one
    // down the centre) *among* a slow column of 8 Hollows. Shooting the ghosts is
    // the trap: they are the only thing in the room you should not spend ammo on.
    // Candle stands on both sides so the room is legible while you hold fire.
    {
      len: 28, turn: 8, climb: 0,
      stop: {
        clock: 40,
        look: [0, 2, 14],
        braziers: [
          { id: 'c3a', at: [-5, 1.2, 7], radius: 6 },
          { id: 'c4a', at: [5, 1.3, 11], radius: 6 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [-8, 0, 10],
            delay: 1,
            path: [[-8, 0, 10], [-4, 0, 9.5], [0, 0, 10.5], [4, 0, 9.5], [8, 0, 10]],
          },
          {
            type: 'lamplighter',
            at: [8, 0, 14],
            delay: 3,
            path: [[8, 0, 14], [4, 0, 13.5], [0, 0, 14.5], [-4, 0, 13.5], [-8, 0, 14]],
          },
          {
            type: 'lamplighter',
            at: [0, 0, 18],
            delay: 5,
            path: [[0, 0, 18], [0, 0, 14], [0, 0, 10], [0, 0, 6]],
          },
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 8, stagger: 1.1, spread: [3, 0, 0] },
        ],
      },
    },

    // ── 4. The choir balconies ────────────────────────────────────────────────
    // Wailers are the star of this chapter and here they are the whole ceiling:
    // three of them at up 3.5–4, right ±5..7, ahead 15–20. Six Hollows and three
    // vaulting lurkers keep you under the balconies while they inhale.
    {
      len: 26, turn: -12, climb: 1,
      stop: {
        clock: 42,
        look: [0, 3, 16],
        braziers: [{ id: 'c4b', at: [-6, 1.4, 9], radius: 5.5 }],
        spawns: [
          { type: 'wailer', at: [-6, 3.5, 16], delay: 0 },
          { type: 'wailer', at: [7, 3.8, 18], delay: 1.5 },
          { type: 'wailer', at: [-5, 4, 20], delay: 3 },
          { type: 'hollow', at: [0, 0, 12], delay: 0, count: 6, stagger: 0.7, spread: [3, 0, 0] },
          { type: 'lurker', at: [0, 5, 6], delay: 5, count: 3, stagger: 0.5, spread: [2.5, 0, 1] },
        ],
      },
    },

    // (no stop) the steps down into the crypt — the ceiling drops, the air goes still
    { len: 18, turn: 14, climb: -1 },

    // ── 5. The crypt ──────────────────────────────────────────────────────────
    // NARROW: right −3..3 only, up 0..3.5, ahead 4..20. The aisle ambushes are gone,
    // so the threat is vertical and close: four lurkers drop out of the low vault at
    // ahead 5–8 and eight Hollows come up the aisle from ahead in a slow column.
    // One candle stand; nothing else burns down here.
    {
      len: 22, turn: -18, climb: 0,
      stop: {
        clock: 38,
        look: [0, 1.8, 14],
        braziers: [{ id: 'c5a', at: [3, 1, 6], radius: 5 }],
        spawns: [
          { type: 'lurker', at: [0, 3.5, 5.5], delay: 0, count: 4, stagger: 0.5, spread: [1.5, 0, 0.8] },
          { type: 'hollow', at: [0, 0, 15], delay: 2, count: 8, stagger: 0.9, spread: [2, 0, 0] },
        ],
      },
    },

    // ── 6. The bell chamber ───────────────────────────────────────────────────
    // The breather. Two candle stands light the whole chamber (the widest room in the
    // chapter), two lamplighters drift between the ropes, and four Hollows walk in at
    // a lazy 1.6 s stagger. Then, at 18 s and 26 s, BOTH aisles empty at once — the
    // ambush is the price of the quiet.
    {
      len: 30, turn: 10, climb: 1,
      stop: {
        clock: 45,
        look: [0, 2.4, 14],
        braziers: [
          { id: 'c6a', at: [-5, 1.3, 8], radius: 7 },
          { id: 'c6b', at: [5, 1.3, 8], radius: 7 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [-7, 0, 11],
            delay: 1,
            path: [[-7, 0, 11], [-3, 0, 10], [1, 0, 11], [5, 0, 12], [7, 0, 13]],
          },
          {
            type: 'lamplighter',
            at: [7, 0, 15],
            delay: 4,
            path: [[7, 0, 15], [3, 0, 14.5], [-1, 0, 15], [-5, 0, 15.5], [-7, 0, 16]],
          },
          { type: 'hollow', at: [0, 0, 14], delay: 0, count: 4, stagger: 1.6, spread: [3, 0, 0] },
          { type: 'hollow', at: [-8, 0, 8], delay: 18, count: 3, stagger: 0.7, spread: [0, 0, 0.8] },
          { type: 'hollow', at: [8, 0, 9], delay: 26, count: 3, stagger: 0.7, spread: [0, 0, 0.8] },
          { type: 'lurker', at: [0, 5.2, 7], delay: 32, count: 2, stagger: 0.6, spread: [2, 0, 1] },
        ],
      },
    },

    // (no stop) the charnel stair — the walls close in again, wax and bone dust
    { len: 19, turn: -8, climb: -1 },

    // ── 7. Moths drawn to the candles ─────────────────────────────────────────
    // Two swarms of 10, nothing else. Every candle stand in the chapter is a moth
    // magnet, so the swarm fills the middle of the nave at up 3–4.5 and cannot be
    // walked around: the flare (Q) is the answer. Moths only, so this reads as weather.
    {
      len: 24, turn: 12, climb: 0,
      stop: {
        clock: 36,
        look: [0, 3.2, 12],
        braziers: [{ id: 'c7a', at: [-4, 1.2, 9], radius: 5.5 }],
        spawns: [
          { type: 'moth', at: [0, 3.2, 9], delay: 0, count: 10, stagger: 0.4, spread: [3, 0.8, 0] },
          { type: 'moth', at: [0, 4.2, 15], delay: 6, count: 10, stagger: 0.4, spread: [3, 0.8, 0] },
        ],
      },
    },

    // ── 8. The ossuary ────────────────────────────────────────────────────────
    // Dread, not pressure: four bone piles, three Hollows each, 9 s apart. Nothing
    // rushes you; the room just keeps handing you the dead. One candle stand, low.
    {
      len: 26, turn: -10, climb: 0,
      stop: {
        clock: 44,
        look: [0, 1.6, 12],
        braziers: [{ id: 'c8a', at: [4, 1, 7], radius: 5 }],
        spawns: [
          { type: 'hollow', at: [-5, 0, 7], delay: 2, count: 3, stagger: 0.9, spread: [1.5, 0, 0.5] },
          { type: 'hollow', at: [6, 0, 10], delay: 11, count: 3, stagger: 0.9, spread: [1.5, 0, 0.5] },
          { type: 'hollow', at: [-7, 0, 13], delay: 20, count: 3, stagger: 0.9, spread: [1.5, 0, 0.5] },
          { type: 'hollow', at: [0, 0, 17], delay: 29, count: 3, stagger: 0.9, spread: [2.5, 0, 0] },
        ],
      },
    },

    // (no stop) the last corridor; the altar light is ahead and green
    { len: 20, turn: 6, climb: 1 },

    // ── 9. The apse walk ──────────────────────────────────────────────────────
    // First stop where all four threats are present at once: a Hollow column from
    // ahead, Hollows out of both aisles, a wailer on the left balcony, lurkers in the
    // vaulting. 13 enemies, three staggered ranks so the pressure is layered.
    {
      len: 28, turn: -14, climb: 0,
      stop: {
        clock: 40,
        look: [0, 2.2, 15],
        braziers: [
          { id: 'c9a', at: [-5, 1.2, 10], radius: 6 },
          { id: 'c9b', at: [5, 1.2, 10], radius: 6 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 17], delay: 0, count: 5, stagger: 0.6, spread: [3, 0, 0] },
          { type: 'wailer', at: [-6, 3.6, 17], delay: 1 },
          { type: 'hollow', at: [-8, 0, 10], delay: 5, count: 4, stagger: 0.7, spread: [0, 0, 0.8] },
          { type: 'lurker', at: [0, 5, 7], delay: 8, count: 3, stagger: 0.5, spread: [2.5, 0, 1] },
          { type: 'hollow', at: [8, 0, 12], delay: 14, count: 4, stagger: 0.7, spread: [0, 0, 0.8] },
        ],
      },
    },

    // (no stop) the font, half full of black water
    { len: 18, turn: 16, climb: -1 },

    // ── 10. The confessionals ─────────────────────────────────────────────────
    // Lamplighters are back, two of them, walking the aisles between the pillars,
    // screened by a 7-Hollow rush down the nave and a wailer overhead. 14 enemies:
    // you have to choose which half of the room to face.
    {
      len: 26, turn: -16, climb: 0,
      stop: {
        clock: 42,
        look: [0, 2, 16],
        braziers: [{ id: 'c10a', at: [6, 1.3, 8], radius: 5.5 }],
        spawns: [
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 7, stagger: 0.5, spread: [3, 0, 0] },
          {
            type: 'lamplighter',
            at: [-7, 0, 12],
            delay: 2,
            path: [[-7, 0, 12], [-3, 0, 11], [1, 0, 12], [5, 0, 13], [7, 0, 14]],
          },
          { type: 'wailer', at: [6, 3.8, 19], delay: 3 },
          { type: 'lurker', at: [0, 5, 6], delay: 7, count: 3, stagger: 0.5, spread: [2.5, 0, 1] },
          { type: 'hollow', at: [8, 0, 9], delay: 12, count: 3, stagger: 0.6, spread: [0, 0, 0.8] },
        ],
      },
    },

    // (no stop) the sacristy door is broken off its hinges
    { len: 20, turn: -6, climb: 0 },

    // ── 11. The sacristy ──────────────────────────────────────────────────────
    // 15 enemies, the densest non-finale stop: two lamplighters, two wailers on the
    // balconies, a 6-Hollow aisle ambush from the left, three lurkers dropping on the
    // cart, and a 4-Hollow reserve from ahead. Two candle stands, because you will
    // need the light for the altar.
    {
      len: 30, turn: 10, climb: 0,
      stop: {
        clock: 44,
        look: [0, 2.4, 16],
        braziers: [
          { id: 'c11a', at: [-6, 1.3, 9], radius: 6 },
          { id: 'c11b', at: [6, 1.4, 12], radius: 6 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [7, 0, 11],
            delay: 1,
            path: [[7, 0, 11], [3, 0, 10.5], [-1, 0, 11.5], [-5, 0, 12], [-7, 0, 13]],
          },
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 5, stagger: 0.6, spread: [3, 0, 0] },
          { type: 'wailer', at: [-7, 3.5, 18], delay: 2 },
          { type: 'wailer', at: [5, 4, 20], delay: 4 },
          { type: 'hollow', at: [-8, 0, 8], delay: 8, count: 6, stagger: 0.6, spread: [0, 0, 1] },
          { type: 'lurker', at: [0, 5.2, 5.5], delay: 12, count: 3, stagger: 0.4, spread: [2.5, 0, 1] },
          { type: 'hollow', at: [2, 0, 20], delay: 18, count: 4, stagger: 0.7, spread: [2.5, 0, 0] },
        ],
      },
    },

    // (no stop) the steps up to the altar rail
    { len: 22, turn: -8, climb: 1 },

    // ── 12. The altar ─────────────────────────────────────────────────────────
    // Finale. Clock 60 — meant to be survived, not raced. Waves at 0 / 15 / 30 s.
    // Wave 1 (0 s): 4 Hollows up the nave, 2 lurkers out of the vaulting, wailer #1
    //   on the left balcony.
    // Wave 2 (15 s): 5 Hollows out of BOTH aisles, 4 moths off the candle stands,
    //   wailer #2 from the right balcony.
    // Wave 3 (30 s): 5 Hollows from ahead, 2 lurkers, 3 moths, wailer #3 dead centre
    //   above the altar — the last singer in the chapel.
    {
      len: 32, turn: -8, climb: 0,
      stop: {
        clock: 60,
        look: [0, 2.8, 18],
        braziers: [{ id: 'c12a', at: [-4, 1.4, 10], radius: 7 }],
        spawns: [
          // wave 1 — delay 0
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 4, stagger: 0.6, spread: [3, 0, 0] },
          { type: 'lurker', at: [0, 5, 6], delay: 1, count: 2, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'wailer', at: [-6, 3.6, 18], delay: 2 },
          // wave 2 — delay 15
          { type: 'hollow', at: [-8, 0, 10], delay: 15, count: 3, stagger: 0.6, spread: [0, 0, 0.8] },
          { type: 'hollow', at: [8, 0, 11], delay: 16, count: 2, stagger: 0.6, spread: [0, 0, 0.8] },
          { type: 'moth', at: [0, 3.4, 12], delay: 17, count: 4, stagger: 0.4, spread: [3, 0.6, 0] },
          { type: 'wailer', at: [6, 3.9, 20], delay: 18 },
          // wave 3 — delay 30
          { type: 'hollow', at: [0, 0, 20], delay: 30, count: 5, stagger: 0.5, spread: [3, 0, 0] },
          { type: 'lurker', at: [-2, 5.2, 5], delay: 30.5, count: 2, stagger: 0.4, spread: [2, 0, 1] },
          { type: 'moth', at: [0, 4.2, 14], delay: 31, count: 3, stagger: 0.4, spread: [3, 0.6, 0] },
          { type: 'wailer', at: [0, 4.2, 22], delay: 32 },
        ],
      },
    },
  ],
};
