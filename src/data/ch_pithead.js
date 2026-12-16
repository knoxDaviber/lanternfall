// FILE: src/data/ch_pithead.js
// LANTERNFALL — Chapter 2 "The Pithead": the colliery yard above the mine,
// from the yard gate down to the headframe. Slots in after ch1 ('gate') and
// before "The Mine Mouth".
//
// Format: consumed by src/core/levelgen.js `compileChapter(def)`.
//   track segments: { len, turn, climb, stop? }
//   stop:           { clock, look?, spawns:[{type, at:[right,up,ahead], path?, delay,
//                                             count?, stagger?, spread?}], braziers? }
//   Local frame at a stop (see levelgen.js): origin = the track point at the end of the
//   segment, `ahead` = horizontal rail direction of that segment, `right` = ahead x up,
//   `up` = [0,1,0]. A local point is [right, up, ahead] in metres. `spread` is an OFFSET
//   in the same basis (no origin).
//
// Authoring envelope kept inside the brief: right −10..10, up 0..6, ahead 4..24;
// len 18–32 m, turn ±10–35°, climb ±1–2 (the yard falls away toward the shaft, so the
// later segments climb negative).
//
// Pacing assumption (stated, because the brief's two numbers do not fully agree):
//   the 12 clocks sum to 453 s and the 12 segments sum to 318 m, so the *scripted*
//   runtime is ~8.7 min at speed 4.5. A `clock` is a floor, not a cap — the stop holds
//   the cart until the wave is cleared — so an average player who does not clear early
//   lands in the brief's 11–13 min window. If more time is wanted, raise `clock`, not
//   `len` (len is bounded by the brief).
//
// Enemy budget: 134 total (counting `count`), inside the 120–150 window, 9–13 per stop:
//   s1 9 | s2 10 | s3 10 | s4 11 | s5 11 | s6 11 | s7 10 | s8 12 | s9 12 | s10 12 |
//   s11 13 | s12 13  = 134
//
// Lamplighters: exactly 3 — s1 (yard gate, crossing), s4 (the lamp room, carrying the
// last lit lamp), s10 (between the cottages). Braziers: 6 of the 12 stops (s2, s4, s5,
// s8, s10, s12), 1–2 each, ids unique to this chapter ('p2a' … 'p12b').
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'pithead',
  name: 'The Pithead',
  subtitle: 'The colliery yard, half past midnight',
  set: 'town',
  outdoor: true,
  flank: 1,
  dark: [0, 0.2], // 0 open sky .. 1 the deep: shorter light, faster burn
  speed: 4.5,

  track: [
    // ── 1. Beat 1 — The yard gate ─────────────────────────────────────────────
    // Rain on the cobbles, coal dust on the walls. A lamplighter crosses the gate
    // (the ch1 rule, re-tested) while Hollows walk in from the yard mouth.
    {
      len: 22, turn: 12, climb: -0.5,
      stop: {
        clock: 34,
        look: [0, 1.8, 14],
        blockers: [[2.6, 8]], // crates: the dead walk round them
        spawns: [
          {
            type: 'lamplighter',
            at: [9, 0, 10],
            delay: 2,
            path: [[9, 0, 10], [3, 0, 9.5], [-3, 0, 10], [-9, 0, 11]],
          },
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 3, stagger: 1.2, spread: [3, 0, 0] },
          { type: 'hollow', at: [-2, 0, 20], delay: 2.5, count: 3, stagger: 1.0, spread: [3, 0, 0] },
          { type: 'hollow', at: [4, 0, 13], delay: 5, count: 2, stagger: 1.0, spread: [2.5, 0, 0] },
        ],
      },
    },

    // ── 2. Beat 2 — Cottage row: doors opening on both sides ──────────────────
    // Staggered pairs out of cottage doors, right ±6..9, ahead 6..14. Two coal
    // braziers light the row so the dark doorways read as doorways.
    {
      len: 26, turn: -18, climb: -1,
      stop: {
        clock: 36,
        look: [0, 1.6, 13],
        braziers: [
          { id: 'p2a', at: [-5, 0, 7], radius: 5.5 },
          { id: 'p2b', at: [6, 0, 11], radius: 5 },
        ],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 8], delay: 0, count: 2, stagger: 0.9 },
          { type: 'hollow', door: 1, at: [0, 0, 10], delay: 1.5, count: 2, stagger: 0.9 },
          { type: 'hollow', door: -1, at: [0, 0, 13], delay: 4, count: 2, stagger: 0.8 },
          { type: 'hollow', door: 1, at: [0, 0, 15], delay: 5.5, count: 2, stagger: 0.8 },
          { type: 'hollow', at: [0, 0, 18], delay: 8, count: 2, stagger: 1.0, spread: [3, 0, 0] },
        ],
      },
    },

    // ── 3. Beat 3 — The coal tips: lurkers ────────────────────────────────────
    // First "look up" beat of the chapter. Lurkers come off the tips at up 3–5,
    // right ±4..7, ahead 6..10 — close and above the cart.
    {
      len: 28, turn: 24, climb: -1.5,
      stop: {
        clock: 34,
        look: [0, 2.6, 11],
        spawns: [
          { type: 'lurker', at: [-5, 3.4, 7], delay: 0, count: 2, stagger: 0.7, spread: [1.5, 0, 1] },
          { type: 'lurker', at: [6, 4.2, 9], delay: 1.5, count: 2, stagger: 0.7, spread: [-1.5, 0, 1] },
          { type: 'lurker', at: [-4.5, 5, 10], delay: 3.5, count: 2, stagger: 0.6, spread: [1.5, 0, 0] },
          { type: 'hollow', at: [0, 0, 17], delay: 2, count: 4, stagger: 0.8, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 4. Beat 4 — The lamp room: the last lit lamp ──────────────────────────
    // Hundreds of miners' lamps, all dark. One lamplighter crosses carrying the
    // last lit one, among the Hollows — do not shoot him. Two coal braziers; every
    // kill here leaks oil, so shoot the drops.
    {
      len: 24, turn: -14, climb: -1,
      stop: {
        clock: 40,
        look: [0, 2, 12],
        braziers: [
          { id: 'p4a', at: [-6, 0, 6.5], radius: 6 },
          { id: 'p4b', at: [5.5, 0, 10], radius: 5 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [-8.5, 0, 12],
            delay: 2,
            path: [[-8.5, 0, 12], [-3, 0, 11.5], [2, 0, 12], [7.5, 0, 13]],
          },
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 4, stagger: 0.8, spread: [3.5, 0, 0] },
          { type: 'hollow', at: [-2, 0, 20], delay: 3, count: 3, stagger: 0.9, spread: [3, 0, 0] },
          { type: 'hollow', at: [3, 0, 14], delay: 7, count: 3, stagger: 0.8, spread: [3, 0, 0] },
        ],
      },
    },

    // ── 5. Beat 5 — The winding-engine house: breather, then the rush ─────────
    // Deliberate lull under the great wheel. At delay 10 they come from BEHIND the
    // side walls (right ±7..9, ahead 4..6) — the pop-up lesson, on a generous clock.
    {
      len: 30, turn: 20, climb: -2,
      stop: {
        clock: 38,
        look: [0, 1.8, 15],
        braziers: [
          { id: 'p5a', at: [6.5, 0, 8], radius: 5.5 },
          { id: 'p5b', at: [-5, 0, 12], radius: 5 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 3, stagger: 1.2, spread: [3, 0, 0] },
          { type: 'hollow', at: [-8, 0, 5], delay: 10, count: 2, stagger: 0.7, spread: [0, 0, 1.5] },
          { type: 'hollow', at: [8.5, 0, 4.5], delay: 11.5, count: 2, stagger: 0.7, spread: [0, 0, 1.5] },
          { type: 'hollow', at: [-2, 0, 21], delay: 14, count: 4, stagger: 0.6, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 6. Beat 6 — Moths around the dead arc lamps ───────────────────────────
    // Two swarms, one per dead arc lamp, plus Hollows coming up the incline.
    // Teach the flare again: 20 oil clears a swarm.
    {
      len: 26, turn: -22, climb: -1,
      stop: {
        clock: 36,
        look: [0, 2.4, 11],
        spawns: [
          { type: 'moth', at: [-4, 3, 8], delay: 0, count: 4, stagger: 0.5, spread: [2.5, 0.6, 0] },
          { type: 'moth', at: [4.5, 3.6, 12], delay: 3, count: 4, stagger: 0.5, spread: [-2.5, 0.6, 0] },
          { type: 'hollow', at: [0, 0, 17], delay: 1.5, count: 3, stagger: 0.9, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 7. Beat 7 — The pay office: wailers at the windows ────────────────────
    // Two wailers lean out of the office windows (up 2–3, ahead 12..16); the
    // Hollows below stop you ducking through the inhale.
    {
      len: 22, turn: 16, climb: -1.5,
      stop: {
        clock: 38,
        look: [0, 2.2, 14],
        spawns: [
          { type: 'wailer', at: [-6, 2.4, 13], delay: 0 },
          { type: 'wailer', at: [6.5, 3, 16], delay: 2 },
          { type: 'hollow', at: [0, 0, 15], delay: 1, count: 4, stagger: 0.8, spread: [3.5, 0, 0] },
          { type: 'hollow', at: [-1, 0, 20], delay: 4, count: 4, stagger: 0.7, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 8. Beat 8 — Escalating mix 1: tips, doors, and a wailer ───────────────
    // Everything so far in one stop, on a mid clock. Two coal braziers.
    {
      len: 28, turn: -28, climb: -2,
      stop: {
        clock: 36,
        look: [0, 2, 14],
        braziers: [
          { id: 'p8a', at: [-6.5, 0, 9], radius: 5.5 },
          { id: 'p8b', at: [5, 0, 12], radius: 5 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 4, stagger: 0.7, spread: [3.5, 0, 0] },
          { type: 'lurker', at: [-6, 4, 6.5], delay: 2, count: 2, stagger: 0.6, spread: [1.5, 0, 1] },
          { type: 'wailer', at: [7, 2, 15], delay: 4 },
          { type: 'hollow', at: [-8, 0, 11], delay: 6, count: 2, stagger: 0.8, spread: [0, 0, -1.5] },
          { type: 'hollow', at: [1, 0, 22], delay: 8, count: 4, stagger: 0.6, spread: [4, 0, 0] },
        ],
      },
    },

    // ── 9. Beat 9 — Two-wailer stop ───────────────────────────────────────────
    // Wailers left and right, so you cannot stand still and clear; Hollows close
    // the gap while you are turned.
    {
      len: 32, turn: 18, climb: -1,
      stop: {
        clock: 40,
        look: [0, 2, 15],
        spawns: [
          { type: 'wailer', at: [-7, 2.2, 14], delay: 0 },
          { type: 'wailer', at: [7, 2.8, 18], delay: 1.5 },
          { type: 'hollow', at: [0, 0, 16], delay: 1, count: 4, stagger: 0.7, spread: [3.5, 0, 0] },
          { type: 'hollow', at: [-2, 0, 21], delay: 4, count: 4, stagger: 0.6, spread: [4, 0, 0] },
          { type: 'lurker', at: [5, 3.8, 7], delay: 7, count: 2, stagger: 0.6, spread: [-1.5, 0, 1] },
        ],
      },
    },

    // ── 10. Beat 10 — The cottages again, one more lamplighter ────────────────
    // Third and last lamplighter: he walks the row he no longer lives in. Rush
    // from both sides behind him; coal braziers gutter at the row's end.
    {
      len: 26, turn: -24, climb: -1.5,
      stop: {
        clock: 34,
        look: [0, 1.8, 13],
        braziers: [
          { id: 'p10a', at: [6, 0, 7.5], radius: 5 },
          { id: 'p10b', at: [-5.5, 0, 11], radius: 5 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [8.5, 0, 13],
            delay: 1.5,
            path: [[8.5, 0, 13], [3, 0, 12.5], [-2, 0, 13], [-8, 0, 14]],
          },
          { type: 'hollow', door: -1, at: [0, 0, 10], delay: 0, count: 2, stagger: 0.8 },
          { type: 'hollow', door: 1, at: [0, 0, 11], delay: 2, count: 2, stagger: 0.8 },
          { type: 'hollow', at: [0, 0, 19], delay: 4, count: 4, stagger: 0.6, spread: [4, 0, 0] },
          { type: 'lurker', at: [-4, 4.4, 8], delay: 6, count: 2, stagger: 0.6, spread: [1.5, 0, 1] },
        ],
      },
    },

    // ── 11. Beat 11 — Escalating mix 2: the shaft road ────────────────────────
    // Moths + wailers + lurkers + a hard Hollow rush. The yard is falling away
    // now: climb is negative all the way down to the headframe.
    {
      len: 30, turn: 26, climb: -2,
      stop: {
        clock: 32,
        look: [0, 2.4, 15],
        spawns: [
          { type: 'moth', at: [0, 3.2, 9], delay: 0, count: 4, stagger: 0.5, spread: [3, 0.6, 0] },
          { type: 'wailer', at: [-6.5, 2.6, 16], delay: 1 },
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 5, stagger: 0.5, spread: [4, 0, 0] },
          { type: 'lurker', at: [6, 4.6, 6.5], delay: 4, count: 2, stagger: 0.5, spread: [-1.5, 0, 1] },
          { type: 'hollow', at: [-1, 0, 22], delay: 6, count: 2, stagger: 0.5, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 12. Beat 12 — Under the headframe: the finale ─────────────────────────
    // Three waves at delay 0 / 14 / 28. Long clock (55) because it is meant to be
    // survived, not raced. Two coal braziers at the shaft mouth are the only light.
    {
      len: 24, turn: -30, climb: -1,
      stop: {
        clock: 55,
        look: [0, 3, 17],
        braziers: [
          { id: 'p12a', at: [-6, 0, 8], radius: 6 },
          { id: 'p12b', at: [5.5, 0, 12], radius: 5 },
        ],
        spawns: [
          // wave 1 — delay 0
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 4, stagger: 0.6, spread: [4, 0, 0] },
          { type: 'wailer', at: [-6, 2.4, 19], delay: 1 },
          { type: 'lurker', at: [5, 4, 7], delay: 3, count: 2, stagger: 0.5, spread: [-1.5, 0, 1] },
          // wave 2 — delay 14
          { type: 'hollow', at: [-2, 0, 15], delay: 14, count: 3, stagger: 0.5, spread: [3.5, 0, 0] },
          { type: 'moth', at: [0, 3.4, 10], delay: 15, count: 3, stagger: 0.5, spread: [3, 0.5, 0] },
          { type: 'lurker', at: [-5.5, 4.8, 8], delay: 16, count: 3, stagger: 0.5, spread: [1.5, 0, 1] },
          // wave 3 — delay 28
          { type: 'hollow', at: [0, 0, 22], delay: 28, count: 4, stagger: 0.4, spread: [4.5, 0, 0] },
          { type: 'wailer', at: [7, 3, 20], delay: 29 },
        ],
      },
    },
  ],
};
