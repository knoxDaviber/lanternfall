// FILE: src/data/ch4.js
// LANTERNFALL — Chapter 4 "The Great Lamp": the long spiral down, the black water,
// the causeway, and the dead Great Lamp at the bottom of Hollowmere. Same format as
// ch3.js; compiled by src/core/levelgen.js `compileChapter(def)`.
//
// Format (identical to ch2.js / ch3.js):
//   track segments: { len, turn, climb, stop? }
//   stop:           { clock, look?, spawns:[{type, at:[right,up,ahead], path?, delay,
//                                             count?, stagger?, spread?}], braziers?, boss? }
//   boss:           { at:[right,up,ahead] }  — the Wick-Mother. A boss stop carries
//                         spawns: [] and clock: 999; it clears when she dies.
//   Local frame at a stop (see levelgen.js `frameAt` / `localToWorld`): origin = the
//   emitted track point at the end of the segment, `ahead` = horizontal rail direction
//   of that segment, `right` = ahead x up, `up` = [0,1,0]. A local point is
//   [right, up, ahead] in metres. `spread` is an OFFSET in the same basis (no origin).
//
// Cavern envelope (this chapter's hard constraint, and much bigger than ch3's nave):
//   the cavern is open to right −14..14, up 0..10, ahead 4..28, so every `at` stays
//   inside right −14..14, up 0..9, ahead 4..28. Concretely:
//     * cave floor / waterline  up 0     — Hollows stand here (ahead 6–28)
//     * stalactites             up 6–9,  ahead 6–12 — Lurkers drop from here
//     * rock ledges             up 3–6,  right ±6..12, ahead 14–24 — Wailers sing here
//     * moth clouds             up 3–6,  ahead 8–18 — swarms fill the middle
//     * signal fires (braziers) right ±5..9, up 1.0–1.4, ahead 8–14, radius 6–8
//   The one documented exception is stop 7 (the causeway), where the brief puts the
//   hollows rising out of the water at up −1; nothing else in the chapter goes below 0.
//
// Track shape (per the brief):
//   segments 1–6 are the spiral — turn +15..+30 and climb −2..−4 on every segment, so
//   the cart descends in a long coil (155 m, −19 m of climb) before it reaches the
//   water. Segments 7–11 are level (climb 0, turn 0..±5): the causeway over the water
//   to the Lamp. Segment 10 is the 25 m level run that ends at the boss stop, and
//   segment 11 is the final 20 m coast with no stop (the ride's end).
//
// Pacing assumption (stated, because the brief's numbers do not fully agree):
//   the nine normal clocks sum to 382 s (6.4 min) and the boss clock is 999 s (a cap,
//   not a plan — the brief's 12–15 min target assumes the Wick-Mother takes ~5 min),
//   and the 300 m of track at 4.0 m/s adds ≈ 1.3 min. So ~12.7 min if the boss falls in
//   five minutes, and the clock caps it at 18.6 min worst case. If more time is wanted,
//   raise `clock`, not `len` (len is bounded by the brief's 22–40 m travel window).
//
// Enemy budget: 172 total across the nine normal stops (counting `count`), inside the
//   160–200 window. The boss adds no `spawns`, so she is not counted here.
//   s1 16 | s2 16 | s3 16 | s4 27 | s5 16 | s6 18 | s7 18 | s8 17 | s9 18  = 172
//   One deliberate exception to the "12–18 per stop" line: stop 4 is briefed as "moth
//   cloud ×2" with swarms of 12–16, so two swarms (13 + 14 = 27) cannot also fit under
//   18. Moths are 1 HP and a flare clears a whole cloud, so the over-budget stop is the
//   cheap one. Every other stop is 16–18.
//
// Lamplighters are rare on purpose: 2 in the whole chapter, both in stop 5 (the
// breather), where they are the beat rather than a threat.
//
// Braziers become signal fires: 16 in 10 stops (1–2 per stop, 2 at the boss). Unique
//   ids: l1a, l2a, l2b, l3a, l3b, l4a, l5a, l6a, l6b, l7a, l7b, l8a, l9a, l9b,
//   l10a, l10b.
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'lamp',
  name: 'The Great Lamp',
  subtitle: 'The bottom of Hollowmere',
  set: 'cavern',
  outdoor: false,
  dark: [0.65, 0.9], // 0 open sky .. 1 the deep: shorter light, faster burn
  speed: 4.0,

  track: [
    // ── 1. The spiral begins ──────────────────────────────────────────────────
    // The cart tips into the coil. The water is below and across it, on the far side,
    // three columns of Hollows stand waiting in the dark at ahead 21–24 — the cave is
    // wide enough that the dark gives them time to rush before they are ever in your
    // light. One signal fire on a rock marks the near shore. Nothing else moves: the
    // lesson is that the room is bigger than the lantern.
    {
      len: 26, turn: 18, climb: -3,
      stop: {
        clock: 40,
        look: [0, 2.2, 18],
        braziers: [{ id: 'l1a', at: [-7, 1.3, 10], radius: 7 }],
        spawns: [
          { type: 'hollow', at: [0, 0, 24], delay: 0, count: 6, stagger: 0.9, spread: [4, 0, 0] },
          { type: 'hollow', at: [-7, 0, 21], delay: 7, count: 5, stagger: 0.8, spread: [2, 0, 1] },
          { type: 'hollow', at: [7, 0, 23], delay: 15, count: 5, stagger: 0.8, spread: [2, 0, 1] },
        ],
      },
    },

    // ── 2. Stalactite lurkers ─────────────────────────────────────────────────
    // The ceiling comes down over the spiral. Two ranks of lurkers drop out of the
    // stalactites at up 6–7, ahead 8–12 — directly over the cart, so ducking is the
    // answer and the flare is the backup. A hollow column from ahead 22 keeps you from
    // staring up forever.
    {
      len: 28, turn: 20, climb: -3,
      stop: {
        clock: 40,
        look: [0, 3, 12],
        braziers: [
          { id: 'l2a', at: [6, 1.2, 9], radius: 7 },
          { id: 'l2b', at: [-6, 1.2, 12], radius: 6.5 },
        ],
        spawns: [
          { type: 'lurker', at: [0, 7, 8], delay: 0, count: 6, stagger: 0.4, spread: [4, 0, 2] },
          { type: 'hollow', at: [0, 0, 22], delay: 4, count: 6, stagger: 0.6, spread: [4, 0, 0] },
          { type: 'lurker', at: [-6, 6.5, 12], delay: 12, count: 4, stagger: 0.4, spread: [3, 0, 1.5] },
        ],
      },
    },

    // ── 3. Wailer ledges ──────────────────────────────────────────────────────
    // Three wailers on the rock ledges, right ±7..10, up 3.5–5, ahead 18–24: they are
    // in your light the whole stop and they still outrange you. The hollow column and
    // the lurker drop are what stop you walking out into the open to reach them.
    {
      len: 30, turn: 22, climb: -4,
      stop: {
        clock: 42,
        look: [0, 2.8, 16],
        braziers: [
          { id: 'l3a', at: [-8, 1.4, 11], radius: 7.5 },
          { id: 'l3b', at: [5, 1.1, 13], radius: 6.5 },
        ],
        spawns: [
          { type: 'wailer', at: [-9, 4, 18], delay: 0 },
          { type: 'wailer', at: [10, 5, 20], delay: 2 },
          { type: 'wailer', at: [-7, 3.5, 24], delay: 4 },
          { type: 'hollow', at: [0, 0, 20], delay: 3, count: 6, stagger: 0.7, spread: [4, 0, 0] },
          { type: 'hollow', at: [8, 0, 14], delay: 12, count: 4, stagger: 0.6, spread: [2, 0, 1] },
          { type: 'lurker', at: [0, 6.5, 9], delay: 18, count: 3, stagger: 0.4, spread: [3, 0, 1] },
        ],
      },
    },

    // ── 4. Moth cloud ×2 ──────────────────────────────────────────────────────
    // Two clouds of moths roll out of the dark over the water, 13 then 14. They are
    // drawn to the lantern and they fill the middle of the cave at up 4–5.5, so there
    // is no line to walk around them: spend 20 oil on a flare or lose 2 oil a moth.
    // Deliberately over the 12–18 line (see the header) — moths are the cheap ones.
    {
      len: 26, turn: 25, climb: -2,
      stop: {
        clock: 38,
        look: [0, 3.4, 14],
        braziers: [{ id: 'l4a', at: [7, 1.2, 8], radius: 6.5 }],
        spawns: [
          { type: 'moth', at: [0, 4, 10], delay: 0, count: 13, stagger: 0.3, spread: [5, 1, 2] },
          { type: 'moth', at: [0, 5.5, 16], delay: 9, count: 14, stagger: 0.3, spread: [5, 1, 2] },
        ],
      },
    },

    // ── 5. The breather ───────────────────────────────────────────────────────
    // The sad moment of the chapter. One lamplighter walks out on the water — the
    // causeway is not there yet, so he is walking on nothing — and he simply vanishes.
    // Shooting him costs 15 oil and 2000 points; the beat is that you can see him.
    // One signal fire, then 22 s of silence, and only then a slow wave from all sides.
    {
      len: 32, turn: 30, climb: -4,
      stop: {
        clock: 44,
        look: [0, 2, 16],
        braziers: [{ id: 'l5a', at: [-5, 1.3, 12], radius: 8 }],
        spawns: [
          {
            type: 'lamplighter',
            at: [-9, 0, 16],
            delay: 2,
            path: [[-9, 0, 16], [-5, 0, 15], [0, 0, 16], [5, 0, 15.5], [9, 0, 16]],
          },
          { type: 'hollow', at: [0, 0, 26], delay: 22, count: 6, stagger: 0.8, spread: [5, 0, 0] },
          { type: 'hollow', at: [-10, 0, 18], delay: 26, count: 5, stagger: 0.7, spread: [2, 0, 1] },
          { type: 'hollow', at: [10, 0, 20], delay: 30, count: 5, stagger: 0.7, spread: [2, 0, 1] },
        ],
      },
    },

    // ── 6. The bottom of the spiral ───────────────────────────────────────────
    // Everything at once, for the first time: three hollow columns from ahead 20–26,
    // a lurker rank out of the stalactites, three wailers on the ledges and a moth
    // cloud off the signal fire. 18 enemies, four staggered ranks — the spiral is
    // over and the cave opens out behind it.
    {
      len: 34, turn: 15, climb: -3,
      stop: {
        clock: 46,
        look: [0, 2.6, 18],
        braziers: [
          { id: 'l6a', at: [-9, 1.4, 10], radius: 8 },
          { id: 'l6b', at: [8, 1.3, 12], radius: 7 },
        ],
        spawns: [
          { type: 'hollow', at: [0, 0, 26], delay: 0, count: 6, stagger: 0.6, spread: [5, 0, 0] },
          { type: 'wailer', at: [-8, 4.5, 20], delay: 1 },
          { type: 'wailer', at: [9, 5, 22], delay: 3 },
          { type: 'lurker', at: [0, 8, 7], delay: 5, count: 4, stagger: 0.4, spread: [4, 0, 2] },
          { type: 'hollow', at: [-11, 0, 22], delay: 10, count: 4, stagger: 0.6, spread: [2, 0, 1] },
          { type: 'moth', at: [0, 4, 12], delay: 14, count: 4, stagger: 0.3, spread: [4, 0.8, 1] },
          { type: 'hollow', at: [0, 0, 20], delay: 20, count: 4, stagger: 0.5, spread: [4, 0, 0] },
        ],
      },
    },

    // (no stop) the coil unwinds onto the water — the last of the descent
    { len: 24, turn: 16, climb: -2 },

    // ── 7. The causeway ───────────────────────────────────────────────────────
    // Level ground at last, and a narrow stone causeway over black water on both
    // sides. Hollows climb out of the water at up −1, right ±4..8, ahead 6–16 — close,
    // from the flanks, in two waves — with a lurker rank overhead and a wailer on the
    // right ledge to keep your eyes off the water. (up −1 is the chapter's one
    // documented exception to the envelope: they are half-submerged by design.)
    {
      len: 26, turn: 4, climb: 0,
      stop: {
        clock: 40,
        look: [0, 1.8, 16],
        braziers: [
          { id: 'l7a', at: [-6, 1.2, 9], radius: 7 },
          { id: 'l7b', at: [6, 1.2, 13], radius: 7 },
        ],
        spawns: [
          { type: 'hollow', at: [-5, -1, 8], delay: 0, count: 5, stagger: 0.5, spread: [1.5, 0, 1] },
          { type: 'hollow', at: [5, -1, 10], delay: 2, count: 5, stagger: 0.5, spread: [1.5, 0, 1] },
          { type: 'lurker', at: [0, 7, 9], delay: 6, count: 4, stagger: 0.4, spread: [3.5, 0, 2] },
          { type: 'wailer', at: [8, 4, 18], delay: 8 },
          { type: 'hollow', at: [-7, -1, 14], delay: 14, count: 2, stagger: 0.5, spread: [1, 0, 1] },
          { type: 'hollow', at: [7, -1, 16], delay: 15, count: 2, stagger: 0.5, spread: [1, 0, 1] },
        ],
      },
    },

    // (no stop) the causeway narrows; the water goes black and still
    { len: 28, turn: 0, climb: 0 },

    // ── 8. Gauntlet ───────────────────────────────────────────────────────────
    // Three wailers on three ledges and two lurker ranks over the cart, with a hollow
    // column closing from ahead 24 to stop you turning back. Nothing walks out of the
    // water here: the whole stop is shot from a fixed point, which is the gauntlet.
    {
      len: 30, turn: -5, climb: 0,
      stop: {
        clock: 44,
        look: [0, 3, 18],
        braziers: [{ id: 'l8a', at: [-7, 1.3, 11], radius: 7.5 }],
        spawns: [
          { type: 'wailer', at: [-10, 4, 16], delay: 0 },
          { type: 'wailer', at: [9, 5.5, 20], delay: 2 },
          { type: 'wailer', at: [-6, 3.5, 24], delay: 4 },
          { type: 'lurker', at: [0, 9, 6], delay: 3, count: 4, stagger: 0.35, spread: [4, 0, 2] },
          { type: 'hollow', at: [0, 0, 24], delay: 6, count: 5, stagger: 0.6, spread: [4, 0, 0] },
          { type: 'lurker', at: [-5, 7.5, 12], delay: 16, count: 4, stagger: 0.35, spread: [3, 0, 2] },
        ],
      },
    },

    // (no stop) the Lamp's shadow — the cage is ahead and the air is warm
    { len: 26, turn: 3, climb: 0 },

    // ── 9. The Lamp's doorstep ────────────────────────────────────────────────
    // A huge final wave in three parts, delays 0 / 15 / 30. Part 1 is the column and
    // the ledges; part 2 is the flanks and the moths off the signal fires; part 3 is
    // everything left, from ahead 26. 18 enemies — the last ordinary thing you will
    // shoot in Hollowmere before the Wick-Mother.
    {
      len: 32, turn: -4, climb: 0,
      stop: {
        clock: 48,
        look: [0, 3, 20],
        braziers: [
          { id: 'l9a', at: [-8, 1.4, 10], radius: 8 },
          { id: 'l9b', at: [8, 1.4, 12], radius: 7 },
        ],
        spawns: [
          // part 1 — delay 0
          { type: 'hollow', at: [0, 0, 26], delay: 0, count: 6, stagger: 0.5, spread: [5, 0, 0] },
          { type: 'wailer', at: [-9, 4.5, 20], delay: 1 },
          // part 2 — delay 15
          { type: 'hollow', at: [-10, 0, 16], delay: 15, count: 3, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'hollow', at: [10, 0, 18], delay: 16, count: 3, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'moth', at: [0, 4.5, 12], delay: 17, count: 3, stagger: 0.3, spread: [4, 0.8, 1] },
          // part 3 — delay 30
          { type: 'hollow', at: [0, 0, 22], delay: 30, count: 3, stagger: 0.4, spread: [4, 0, 0] },
          { type: 'lurker', at: [0, 8.5, 8], delay: 30, count: 2, stagger: 0.35, spread: [3.5, 0, 2] },
          { type: 'wailer', at: [7, 5, 22], delay: 31 },
        ],
      },
    },

    // (no stop) the last 25 m of causeway, flat and lit green: the dead Great Lamp
    // ahead in its iron cage, the glass sphere black, the water still as glass.
    {
      len: 25, turn: 0, climb: 0,
      stop: {
        // Boss stop: no spawns, clock 999 (a cap, not a plan). The stop clears when
        // the Wick-Mother dies (spec: her three hearts only take damage when lit, so
        // both signal fires are here to be shot alight first).
        clock: 999,
        look: [0, 3.5, 18],
        spawns: [],
        boss: { at: [0, 0, 12] },
        braziers: [
          { id: 'l10a', at: [-7, 1.3, 8], radius: 8 },
          { id: 'l10b', at: [7, 1.3, 8], radius: 8 },
        ],
      },
    },

    // (no stop) the end of the line: the cart coasts 20 m past the cage into the
    // light. No spawns, no clock — the ride is over.
    { len: 20, turn: 0, climb: 0 },
  ],
};
