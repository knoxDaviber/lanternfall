// FILE: src/data/ch1.js
// LANTERNFALL — Chapter 1 "Hollowmere": the ride from the town gate to the church square.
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
// Pacing assumption (stated, because the brief's two numbers do not fully agree):
//   clocks are capped at 28–45 s (50 for the finale) and travel segments are 15–35 m at
//   speed 4.5 m/s, so the *scripted* runtime of this chapter is ~9.5 min. The two
//   no-stop stretches (after stop 4 and after stop 10) plus the 50 s finale are what push
//   an average player — who does not clear early — toward the brief's 11–13 min target.
//   If more time is wanted, raise `clock`, not `len` (len is bounded by the brief).
//
// Enemy budget: 113 total (counting `count`), inside the 110–140 window.
//   s1 3 | s2 4 | s3 6 | s4 4 | s5 4 | s6 5 | s7 11 | s8 6 | s9 9 | s10 10 | s11 11 |
//   s12 11 | s13 29  = 113
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'gate',
  name: 'The Town Gate',
  subtitle: 'Hollowmere, three nights after the Lamp went out',
  set: 'town',
  outdoor: true,
  flank: 1,
  dmgScale: 1.5,
  dropScale: 0.5,
  speed: 4.5,

  track: [
    // ── 1. The gate: three slow Hollows, straight down the road ───────────────
    // Teaches: aim + shoot. Nothing flanks you, nothing is close, they walk in.
    {
      len: 26, turn: 0, climb: 0,
      stop: {
        clock: 40,
        look: [0, 1.6, 14],
        spawns: [
          { type: 'hollow', at: [0, 0, 20], delay: 0, count: 3, stagger: 1.5, spread: [2, 0, 0] },
        ],
      },
    },

    // ── 2. The first brazier: teach "shoot the world, not just the enemy" ─────
    // Brazier on the right, then Hollows from both sides so the lit zone matters.
    {
      len: 22, turn: -12, climb: 0.5,
      stop: {
        clock: 42,
        look: [2, 1.6, 12],
        braziers: [{ id: 'g2a', at: [5.5, 0, 8], radius: 5 }],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 11], delay: 2, count: 2, stagger: 1.2 },
          { type: 'hollow', door: 1, at: [0, 0, 13], delay: 3.5, count: 2, stagger: 1.2 },
        ],
      },
    },

    // ── 3. The oil fight: many Hollows, so the drops keep you alive ───────────
    // Two staggered ranks far ahead; every kill leaks a drop, so shoot drops too.
    {
      len: 24, turn: 14, climb: -0.5,
      stop: {
        clock: 38,
        look: [0, 1.6, 16],
        blockers: [[-2.2, 8], [2.4, 11]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [-2, 0, 14], delay: 0, count: 3, stagger: 0.8, spread: [2.5, 0, 0] },
          { type: 'hollow', at: [3, 0, 20], delay: 2.5, count: 3, stagger: 0.8, spread: [2.5, 0, 0] },
        ],
      },
    },

    // ── 4. The Lamplighter: teach "do not shoot the ghost" ────────────────────
    // One white civilian crossing left→right at ahead 11, under cover of 3 Hollows.
    {
      len: 20, turn: 0, climb: 0,
      stop: {
        clock: 40,
        look: [0, 1.8, 12],
        spawns: [
          {
            type: 'lamplighter',
            at: [-8, 0, 11],
            delay: 1.5,
            path: [[-8, 0, 11], [-2, 0, 10.5], [4, 0, 11], [8.5, 0, 12]],
          },
          { type: 'hollow', at: [0, 0, 18], delay: 4, count: 3, stagger: 1.2, spread: [3, 0, 0] },
        ],
      },
    },

    // ── (no stop) cobbled lane, rain thickening — breathing room ──────────────
    { len: 18, turn: 8, climb: 0 },

    // ── (no stop) the lane bends; only dripping gutters and distant bell ──────
    { len: 20, turn: -8, climb: 0 },

    // ── 5. Rooftops: Lurkers drop in, close and fast ──────────────────────────
    // First "look up" beat. Lurkers at up 3–4, ahead 6–9 — right on top of the cart.
    {
      len: 26, turn: 22, climb: 1,
      stop: {
        clock: 30,
        look: [0, 2.4, 10],
        spawns: [
          { type: 'lurker', at: [-4, 3.2, 6], delay: 0, count: 2, stagger: 0.7, spread: [1.5, 0, 0] },
          { type: 'lurker', at: [4.5, 3.8, 8.5], delay: 1.5, count: 2, stagger: 0.7, spread: [-1.5, 0, 0] },
        ],
      },
    },

    // ── 6. The porch: first Wailer, kept back behind a wall of Hollows ────────
    // Wailer inhales for 1 s at range; the Hollows stop you ducking through it.
    {
      len: 30, turn: -18, climb: -1.5,
      stop: {
        clock: 36,
        look: [-3, 2, 18],
        spawns: [
          { type: 'wailer', at: [-5, 1.5, 18], delay: 0 },
          { type: 'hollow', at: [0, 0, 15], delay: 1, count: 4, stagger: 0.9, spread: [3, 0, 0] },
        ],
      },
    },

    // ── 7. The moths: they come for the lantern — teach the flare ─────────────
    // 8 moths at up 2–3.5 plus 3 Hollows; a flare (Q) clears the swarm for 20 oil.
    {
      len: 24, turn: 10, climb: 0.5,
      stop: {
        clock: 34,
        look: [0, 2.2, 10],
        spawns: [
          { type: 'moth', at: [0, 2.6, 12], delay: 0, count: 8, stagger: 0.6, spread: [3, 0.8, 0] },
          { type: 'hollow', at: [-1, 0, 17], delay: 2, count: 3, stagger: 1.1, spread: [2.5, 0, 0] },
        ],
      },
    },

    // ── 8. The quiet street: one ghost, two braziers, and the ambush ──────────
    // Deliberate lull. At 12 s, Hollows come from BEHIND the sides (right ±7,
    // ahead 2–4) — the pop-up lesson, without a clock punishing you for it.
    {
      len: 28, turn: -25, climb: 2,
      stop: {
        clock: 45,
        look: [0, 1.6, 14],
        braziers: [
          { id: 'g8a', at: [-6, 0, 6], radius: 5.5 },
          { id: 'g8b', at: [6.5, 0, 11], radius: 4.5 },
        ],
        spawns: [
          {
            type: 'lamplighter',
            at: [8, 0, 13],
            delay: 2,
            path: [[8, 0, 13], [2, 0, 12.5], [-4, 0, 13], [-8.5, 0, 14]],
          },
          { type: 'hollow', at: [0, 0, 19], delay: 5, count: 2, stagger: 1.5, spread: [3, 0, 0] },
          { type: 'hollow', at: [-7, 0, 3], delay: 12, count: 2, stagger: 0.8, spread: [0, 0, -1.5] },
          { type: 'hollow', at: [7, 0, 4], delay: 13.5, count: 1, stagger: 0 },
        ],
      },
    },

    // ── 9. Market row: Hollows + a Wailer on the awning + two Lurkers ─────────
    {
      len: 22, turn: 12, climb: -1,
      stop: {
        clock: 34,
        look: [0, 1.8, 14],
        spawns: [
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 6, stagger: 0.7, spread: [3.5, 0, 0] },
          { type: 'wailer', at: [6, 1, 20], delay: 1.5 },
          { type: 'lurker', at: [-5, 3.5, 7], delay: 3, count: 2, stagger: 0.6, spread: [1.5, 0, 0] },
        ],
      },
    },

    // ── 10. The long bend: a rush down the hill, two braziers to keep lit ─────
    // 8 Hollows in a fast staggered line — the combo stop. Braziers give safe light.
    {
      len: 32, turn: -30, climb: 1.5,
      stop: {
        clock: 32,
        look: [0, 1.6, 16],
        braziers: [
          { id: 'g10a', at: [-6.5, 0, 9], radius: 6 },
          { id: 'g10b', at: [5, 0, 14], radius: 4.5 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 22], delay: 0, count: 5, stagger: 0.5, spread: [4, 0, 0] },
          { type: 'hollow', at: [-2, 0, 14], delay: 3, count: 3, stagger: 0.5, spread: [3, 0, 0] },
          { type: 'wailer', at: [-7, 2, 17], delay: 2 },
        ],
      },
    },

    // ── 11. The wells: Lurkers everywhere, Hollows closing behind ─────────────
    {
      len: 26, turn: 16, climb: -2,
      stop: {
        clock: 30,
        look: [0, 2.2, 12],
        spawns: [
          { type: 'lurker', at: [-4.5, 3, 5], delay: 0, count: 3, stagger: 0.5, spread: [1.5, 0, 1] },
          { type: 'lurker', at: [5, 4, 8], delay: 1.5, count: 2, stagger: 0.5, spread: [-1.5, 0, 1] },
          { type: 'hollow', at: [0, 0, 18], delay: 2.5, count: 6, stagger: 0.6, spread: [3.5, 0, 0] },
        ],
      },
    },

    // ── 12. The last houses: rush + Lurkers, braziers guttering out ───────────
    {
      len: 34, turn: -10, climb: 0.5,
      stop: {
        clock: 30,
        look: [0, 1.8, 15],
        braziers: [
          { id: 'g12a', at: [6, 0, 7], radius: 4 },
          { id: 'g12b', at: [-5.5, 0, 12], radius: 5 },
        ],
        spawns: [
          { type: 'hollow', at: [-1, 0, 20], delay: 0, count: 5, stagger: 0.5, spread: [3.5, 0, 0] },
          { type: 'hollow', at: [2, 0, 13], delay: 2.5, count: 3, stagger: 0.5, spread: [3, 0, 0] },
          { type: 'lurker', at: [0, 4, 6], delay: 4, count: 3, stagger: 0.6, spread: [2, 0, 1] },
        ],
      },
    },

    // ── 13. Church square: the finale, three waves ────────────────────────────
    // Wave 1 (0 s) Hollows + a Wailer on the steps; wave 2 (12 s) Hollows + Lurkers
    // from the square's eaves; wave 3 (24 s) the full rush, moths and a second
    // Wailer. Long clock (50) because it is meant to be survived, not raced.
    {
      len: 30, turn: 20, climb: 1,
      stop: {
        clock: 50,
        look: [0, 3, 18],
        spawns: [
          // wave 1
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 6, stagger: 0.7, spread: [4, 0, 0] },
          { type: 'wailer', at: [-6, 1.5, 20], delay: 1 },
          // wave 2
          { type: 'hollow', at: [-2, 0, 15], delay: 12, count: 6, stagger: 0.5, spread: [3.5, 0, 0] },
          { type: 'lurker', at: [5, 3.5, 7], delay: 12.5, count: 3, stagger: 0.5, spread: [-1.5, 0, 1] },
          // wave 3
          { type: 'hollow', at: [0, 0, 22], delay: 24, count: 8, stagger: 0.4, spread: [4.5, 0, 0] },
          { type: 'moth', at: [0, 3, 10], delay: 25, count: 4, stagger: 0.5, spread: [3, 0.5, 0] },
          { type: 'wailer', at: [7, 2, 19], delay: 26 },
        ],
      },
    },
  ],
};
