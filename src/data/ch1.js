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
  drops: [1.3, 1.8, 1.8], // B6
  dmgScale: 0.6, // B6: blows come sooner and oftener, so each costs less
  dropScale: 0.5,
  speed: 4.5,

  track: [
    // ── 1. The gate: three slow Hollows, straight down the road ───────────────
    // Teaches: aim + shoot. Nothing flanks you, nothing is close, they walk in.
    {
      len: 26, turn: 0, climb: 0,
      stop: {
        clock: 40,
        frame: 'front', intent: 'learn to aim: one slow Hollow',
        look: [0, 1.6, 14],
        spawns: [
          { type: 'hollow', at: [0, 0, 20], delay: 0, count: 1 },
        ],
      },
    },

    // ── 2. The first brazier: teach "shoot the world, not just the enemy" ─────
    // Brazier on the right, then Hollows from both sides so the lit zone matters.
    {
      len: 22, turn: -12, climb: 0.5,
      stop: {
        clock: 42,
        frame: 'front', intent: 'learn the ring: shoot the sign before it drops',
        look: [2, 1.6, 12],
        braziers: [{ id: 'g2a', at: [5.5, 0, 8], radius: 5 }],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 11], delay: 6, count: 1 },
          { type: 'hollow', door: 1, at: [0, 0, 13], delay: 7.5, count: 1 },
        ],
      },
    },

    // ── 3. The oil fight: many Hollows, so the drops keep you alive ───────────
    // Two staggered ranks far ahead; every kill leaks a drop, so shoot drops too.
    {
      len: 24, turn: 14, climb: -0.5,
      stop: {
        clock: 38,
        frame: 'far', intent: 'pick them off small and far as they cross the one pool of light',
        look: [0, 1.6, 22],
        blockers: [[-2.2, 8], [2.4, 11]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [-2, 0, 22], delay: 0, count: 3, stagger: 2.5, spread: [2.5, 0, 0] },
        ],
        alt: { spawns: [
          { type: 'hollow', at: [2, 0, 24], delay: 1, count: 3, stagger: 2.2, spread: [-2.5, 0, 0] },
        ] },
      },
    },

    // ── 4. The Lamplighter: teach "do not shoot the ghost" ────────────────────
    // One white civilian crossing left→right at ahead 11, under cover of 3 Hollows.
    {
      len: 20, turn: 0, climb: 0,
      stop: {
        clock: 40,
        frame: 'side', intent: 'save the dragged Lamplighter before the dark doorway (ring, 6 s)',
        look: [0, 1.8, 12],
        countdowns: [{ kind: 'rescue', time: 6, hits: 2, at: [2, 1.4, 11], dmg: 0, reward: 15 }],
        spawns: [
          {
            type: 'lamplighter',
            at: [-8, 0, 11],
            delay: 1.5,
            path: [[-8, 0, 11], [-2, 0, 10.5], [4, 0, 11], [8.5, 0, 12]],
          },
          { type: 'hollow', at: [0, 0, 18], delay: 4, count: 1 },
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
        frame: 'up', intent: '2 Lurkers come down the house fronts',
        look: [0, 2.4, 10],
        spawns: [
          { type: 'lurker', at: [-4, 3.2, 6], delay: 0, count: 1 },
          { type: 'lurker', at: [4.5, 3.8, 8.5], delay: 1.5, count: 1 },
        ],
        alt: { spawns: [
          { type: 'lurker', at: [4, 4, 7], delay: 0.5, count: 1 },
          { type: 'lurker', at: [-4.5, 3, 9.5], delay: 2.5, count: 1 },
        ] },
      },
    },

    // ── 6. The porch: first Wailer, kept back behind a wall of Hollows ────────
    // Wailer inhales for 1 s at range; the Hollows stop you ducking through it.
    {
      len: 30, turn: -18, climb: -1.5,
      stop: {
        clock: 36,
        frame: 'up', intent: 'learn to duck: 1 Wailer, then a Hollow from a side door while you are down',
        look: [-3, 2, 18],
        spawns: [
          { type: 'wailer', at: [-5, 1.5, 18], delay: 0 },
          { type: 'hollow', door: 1, at: [0, 0, 6], delay: 5, count: 1 },
        ],
      },
    },

    // ── 7. The moths: they come for the lantern — teach the flare ─────────────
    // 8 moths at up 2–3.5 plus 3 Hollows; a flare (Q) clears the swarm for 20 oil.
    {
      len: 24, turn: 10, climb: 0.5,
      stop: {
        clock: 34,
        frame: 'front', intent: 'one shot drops the lamp on 4 Hollows',
        look: [0, 2.2, 10],
        spawns: [
          { type: 'hollow', at: [0, 0, 12], delay: 0, count: 4, stagger: 0.3, spread: [1.6, 0, 0] },
        ],
      },
    },

    // ── 9. (sheet 8) Small square, handcart barricade: hold out while they clear it ──
    // chapters.js adds the barrel here and the grabber arrives last.
    {
      len: 22, turn: 12, climb: -1,
      stop: {
        clock: 35,
        frame: 'mob', intent: 'hold out 35 s: Hollows from both sides in threes, one barrel, grabber last',
        look: [0, 1.2, 8],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 8], delay: 0, count: 3, stagger: 0.8 },
          { type: 'hollow', door: 1, at: [0, 0, 9], delay: 10, count: 3, stagger: 0.8 },
          { type: 'hollow', door: -1, at: [0, 0, 8], delay: 20, count: 3, stagger: 0.8 },
        ],
      },
    },

    // ── 10. (sheet 9) The laid table: nothing attacks for 15 s; a find here ──
    {
      len: 20, turn: 0, climb: 0,
      stop: {
        clock: 20,
        frame: 'side', intent: 'one comes up the lane at once',
        look: [-5, 1.5, 9],
        spawns: [
          { type: 'hollow', at: [0, 0, 32], delay: 0, count: 1 },
        ],
      },
    },

    // ── 11. (sheet 10) The line climbs; Hollows come up the slope below ──
    {
      len: 32, turn: -30, climb: 1.5,
      stop: {
        clock: 36,
        frame: 'down', intent: 'Hollows come up the slope below you, 1 Wailer far off',
        look: [0, -3, 8],
        braziers: [
          { id: 'g10a', at: [-6.5, 0, 9], radius: 6 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 5, stagger: 1.2, spread: [4, 0, 0] },
          { type: 'wailer', at: [-7, 2, 26], delay: 6 },
        ],
        alt: { spawns: [
          { type: 'hollow', at: [0, 0, 20], delay: 1, count: 5, stagger: 1, spread: [-4, 0, 0] },
          { type: 'wailer', at: [7, 2, 28], delay: 7 },
        ] },
      },
    },

    // ── 12. (sheet 11) Narrow lane, washing lines: 2 Lurkers, then a chimney falls (chapters.js) ──
    {
      len: 26, turn: 16, climb: -2,
      stop: {
        clock: 32,
        frame: 'up', intent: '2 Lurkers, then a chimney falls',
        look: [0, 2.2, 12],
        spawns: [
          { type: 'lurker', at: [-4.5, 3, 5], delay: 0, count: 1 },
          { type: 'lurker', at: [5, 4, 8], delay: 1.5, count: 1 },
          { type: 'hollow', at: [0, 0, 18], delay: 6, count: 2, stagger: 1.5, spread: [3, 0, 0] },
        ],
      },
    },

    // ── 13. (sheet 12) Every lamp is out; one Hollow a long way off, walking: let it come ──
    {
      len: 34, turn: -10, climb: 0.5,
      stop: {
        clock: 30,
        frame: 'far', intent: 'three from a long way off, running in turns',
        look: [0, 1.5, 22],
        spawns: [
          { type: 'hollow', at: [0, 0, 34], delay: 0, count: 3, stagger: 1.6, spread: [1.5, 0, 0] },
        ],
        alt: { spawns: [
          { type: 'hollow', at: [-3, 0, 30], delay: 2, count: 3, stagger: 1.6, spread: [3, 0, 0] },
        ] },
      },
    },

    // ── 14. (sheet 13) The inner gate: three pulls on a rusted lever (ring, one jam) while waves come ──
    // The Foreman walks in at 14 s (about the second pull).
    {
      len: 30, turn: 20, climb: 1,
      stop: {
        clock: 50,
        frame: 'mob', intent: 'shoot the lever three times (ring, 12 s, one jam) while waves come from both sides',
        look: [0, 3, 18],
        countdowns: [{ kind: 'lever', time: 12, hits: 3, jamAfter: 1, jamTime: 1.2, at: [0, 2.2, 16], dmg: 15 }],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 10], delay: 0, count: 3, stagger: 0.8 },
          { type: 'hollow', door: 1, at: [0, 0, 11], delay: 6, count: 3, stagger: 0.8 },
          { type: 'hollow', door: -1, at: [0, 0, 10], delay: 18, count: 4, stagger: 0.6 },
          { type: 'lurker', at: [4, 3.5, 7], delay: 22, count: 2, stagger: 0.8 },
        ],
      },
    },
    { len: 36, turn: 8, climb: 0 }, // tail: scenery behind the last stop, no void
  ],
};
