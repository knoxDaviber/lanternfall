// FILE: src/data/ch2.js
// LANTERNFALL — Chapter 2 "The Mine Mouth": the ride down Shaft No. 4 to the lift cage.
//
// Format: consumed by src/core/levelgen.js `compileChapter(def)` — identical to ch1.js.
//   track segments: { len, turn, climb, stop? }
//   stop:           { clock, look?, spawns:[{type, at:[right,up,ahead], path?, delay,
//                                             count?, stagger?, spread?}], braziers? }
//   Local frame at a stop (see levelgen.js): origin = the track point at the end of the
//   segment, `ahead` = horizontal rail direction of that segment, `right` = ahead x up,
//   `up` = [0,1,0]. A local point is [right, up, ahead] in metres. `spread` is an OFFSET
//   in the same basis (no origin).
//
// Tunnel envelope (this chapter's hard constraint, unlike ch1's open town):
//   walls at right ±3.5, ceiling at up ~4.5, so every `at` stays inside
//   right −3..3, up 0..4, ahead 3..24. Lurkers hang at up 3.5–4 and drop close
//   (ahead 4–9); Hollows come up the tunnel from ahead, or out of the side recesses
//   BEHIND the cart (right ±3, ahead 1–3, delayed); Wailers stand far down (ahead 16–22);
//   lamplighter ghosts cross side galleries (path right −3 → 3 at ahead 8–12).
//   The single exception is stop 8 (the flooded stretch): those Hollows spawn at
//   up −1 so they surface from the water.
//
// Pacing assumption (stated, because the brief's two numbers do not fully agree):
//   13 stops x clocks 30–45 s (55 for the finale) plus 18–35 m of travel at 4.5 m/s
//   gives ~10.5 min of *scripted* runtime. The four no-stop stretches (after stops 2,
//   5, 8 and 12) are what an average player — who clears nothing early — spends the
//   12–14 min target on. If more time is wanted, raise `clock`, not `len`
//   (len is bounded by the brief's 18–35 m travel window).
//
// Enemy budget: 170 total (counting `count`), inside the 140–170 window.
//   s1 5 | s2 8 | s3 12 | s4 10 | s5 14 | s6 8 | s7 10 | s8 10 | s9 13 | s10 12 |
//   s11 14 | s12 12 | s13 42  = 170
//
// Braziers are deliberately scarce here (4 in 13 stops, one every 3 stops) and are
// wall-mounted: right ±3, up 1.0–1.5, ahead 5–10. Unique ids: m3a, m6a, m9a, m12a.
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'mouth',
  name: 'The Mine Mouth',
  subtitle: 'Shaft No. 4, where the men went down',
  set: 'mine',
  outdoor: false,
  dark: [0.3, 0.6], // 0 open sky .. 1 the deep: shorter light, faster burn
  speed: 4.5,

  track: [
    // ── 1. The dive: five Hollows in total darkness ahead ─────────────────────
    // Down 4 m in the first segment. No brazier yet — the tunnel ahead is black and
    // the only light is the lantern on the cart. They walk in, nothing flanks you.
    // Teaches: aim + shoot, and that the dark is the default state down here.
    {
      len: 24, turn: -12, climb: -4,
      stop: {
        clock: 36,
        look: [0, 1.4, 16],
        spawns: [
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 5, stagger: 1.2, spread: [2, 0, 0] },
        ],
      },
    },

    // ── 2. First ceiling lurkers ──────────────────────────────────────────────
    // Look up beat. Lurkers at up 3.8, ahead 5–8 — they drop onto the cart deck.
    // Kept to 4 so the ceiling reads as a threat, not a wall.
    {
      len: 22, turn: 14, climb: -5,
      stop: {
        clock: 32,
        look: [0, 2.6, 9],
        spawns: [
          { type: 'lurker', at: [-2.5, 3.8, 5.5], delay: 0, count: 4, stagger: 0.6, spread: [1.2, 0, 0.8] },
          { type: 'hollow', at: [0, 0, 14], delay: 1.5, count: 4, stagger: 0.9, spread: [2, 0, 0] },
        ],
      },
    },

    // (no stop) the shaft levels out — rails humming, water dripping off the ribs
    { len: 20, turn: -10, climb: -1 },

    // ── 3. The long straight: a hollow rush down the tunnel ───────────────────
    // First brazier of the chapter, bolted to the right wall at up 1.2. Two ranks
    // of Hollows come the full length of the tunnel at you: 12 enemies, 0.5 s stagger.
    {
      len: 34, turn: 10, climb: 0.5,
      stop: {
        clock: 40,
        look: [0, 1.5, 20],
        braziers: [{ id: 'm3a', at: [3, 1.2, 7], radius: 5.5 }],
        blockers: [[1.5, 8]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [0, 0, 22], delay: 0, count: 7, stagger: 0.5, spread: [2.5, 0, 0] },
          { type: 'hollow', door: -1, at: [0, 0, 12], delay: 3, count: 5, stagger: 0.6 },
        ],
      },
    },

    // (no stop) timbering rots out; the tunnel narrows and the cart rattles
    { len: 18, turn: 22, climb: -0.5 },

    // ── 4. Side galleries: the ambush from the recesses behind ────────────────
    // The pop-up lesson, in the dark. Right ±3, ahead 1–3, delayed 5 s and 8 s:
    // Hollows step out of the side recesses BEHIND the cart while you watch ahead.
    {
      len: 26, turn: -16, climb: 0,
      stop: {
        clock: 42,
        look: [0, 1.5, 14],
        spawns: [
          { type: 'hollow', at: [0, 0, 15], delay: 0, count: 4, stagger: 0.8, spread: [2.5, 0, 0] },
          { type: 'hollow', at: [-3, 0, 2], delay: 5, count: 3, stagger: 0.7, spread: [0, 0, 0.8] },
          { type: 'hollow', at: [3, 0, 2.5], delay: 8, count: 3, stagger: 0.7, spread: [0, 0, -0.8] },
        ],
      },
    },

    // (no stop) the bend squeezes to 7 m; moths are already in the roof
    { len: 19, turn: 30, climb: -1 },

    // ── 5. Moth swarm in a narrow bend ────────────────────────────────────────
    // Moths as their own threat: 10 of them at up 3.2–3.8 in a 7 m tunnel, so they
    // cannot be dodged — the flare (Q) is the answer. 4 Hollows hold you in place.
    {
      len: 20, turn: -28, climb: 0.5,
      stop: {
        clock: 34,
        look: [0, 2.6, 10],
        spawns: [
          { type: 'moth', at: [0, 3.4, 9], delay: 0, count: 10, stagger: 0.5, spread: [2.5, 0.6, 0] },
          { type: 'hollow', at: [0, 0, 16], delay: 2, count: 4, stagger: 0.7, spread: [2, 0, 0] },
        ],
      },
    },

    // ── 6. The breather: a dead miner, one brazier, a slow creeping wave ──────
    // The only quiet stop. Lamplighter ghost crosses the side gallery ahead 9–11
    // (right −3 → 3) — do NOT shoot it. Brazier on the left wall. Then Hollows
    // creep in at 1.6 s stagger: enough to shoot, not enough to panic.
    {
      len: 24, turn: 12, climb: -0.5,
      stop: {
        clock: 45,
        look: [0, 1.6, 12],
        braziers: [{ id: 'm6a', at: [-3, 1.3, 6], radius: 5.5 }],
        spawns: [
          {
            type: 'lamplighter',
            at: [-3, 0, 9],
            delay: 1.5,
            path: [[-3, 0, 9], [-1, 0, 8.5], [1.5, 0, 9.5], [3, 0, 10.5]],
          },
          { type: 'hollow', at: [0, 0, 18], delay: 6, count: 5, stagger: 1.6, spread: [2, 0, 0] },
          { type: 'hollow', door: 1, at: [0, 0, 11], delay: 13, count: 2, stagger: 1.2 },
        ],
      },
    },

    // (no stop) the floor drops away into a wet cut; the rails shine
    { len: 22, turn: -14, climb: -2 },

    // ── 7. Two wailers at the far end of a straight ───────────────────────────
    // Both wailers stand down the tunnel (ahead 20 and 22) where you can see the
    // 1 s inhale telegraph — but 4 lurkers drop on the cart so you cannot duck.
    {
      len: 35, turn: 10, climb: 0,
      stop: {
        clock: 38,
        look: [0, 1.8, 20],
        spawns: [
          { type: 'wailer', at: [-2, 1, 20], delay: 0 },
          { type: 'wailer', at: [2.5, 1, 22], delay: 1.5 },
          { type: 'lurker', at: [0, 4, 5], delay: 1, count: 4, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'hollow', at: [0, 0, 13], delay: 2.5, count: 4, stagger: 0.7, spread: [2.5, 0, 0] },
        ],
      },
    },

    // (no stop) ankle-deep water; the cart drags
    { len: 18, turn: 18, climb: -1 },

    // ── 8. The flooded stretch: hollows rise out of the water ─────────────────
    // These spawn at up −1 (the only out-of-envelope value in the chapter, on
    // purpose) so they surface from the flood at ahead 6–13, then two more come up
    // the dry slope ahead at up 0. No brazier: the water kills the light.
    {
      len: 26, turn: -20, climb: -1.5,
      stop: {
        clock: 40,
        look: [0, 1.2, 12],
        spawns: [
          { type: 'hollow', at: [0, -1, 7], delay: 1, count: 3, stagger: 0.8, spread: [2, 0, 0.5] },
          { type: 'hollow', at: [-1, -1, 12], delay: 4, count: 3, stagger: 0.8, spread: [2, 0, 0] },
          { type: 'hollow', at: [1, 0, 18], delay: 7, count: 4, stagger: 0.7, spread: [2.5, 0, 0] },
        ],
      },
    },

    // (no stop) the pump house; chains and a dead conveyor
    { len: 20, turn: 16, climb: 0.5 },

    // ── 9. The ribs: lurkers in the roof, moths in the middle, hollows on the floor
    // First three-threat stop. Lurkers up 3.8, moths up 3, Hollows ahead 18.
    {
      len: 28, turn: -24, climb: -1,
      stop: {
        clock: 36,
        look: [0, 2.2, 14],
        braziers: [{ id: 'm9a', at: [3, 1.1, 8], radius: 5 }],
        spawns: [
          { type: 'hollow', at: [0, 0, 18], delay: 0, count: 6, stagger: 0.6, spread: [2.5, 0, 0] },
          { type: 'lurker', at: [-2.5, 3.8, 5.5], delay: 1.5, count: 3, stagger: 0.5, spread: [1.2, 0, 0.8] },
          { type: 'moth', at: [0, 3, 12], delay: 3, count: 4, stagger: 0.5, spread: [2, 0.5, 0] },
        ],
      },
    },

    // (no stop) a fall of rock forces the cart into a hairpin
    { len: 19, turn: 26, climb: -0.5 },

    // ── 10. The rush down the incline ─────────────────────────────────────────
    // 7 Hollows at 0.45 s stagger straight down the tunnel plus 4 from behind the
    // cart's recesses at 9 s. One wailer at ahead 19 covers the retreat.
    {
      len: 32, turn: -12, climb: -2,
      stop: {
        clock: 34,
        look: [0, 1.6, 18],
        blockers: [[-1.5, 9]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [0, 0, 22], delay: 0, count: 7, stagger: 0.45, spread: [2.5, 0, 0] },
          { type: 'hollow', at: [-3, 0, 2], delay: 9, count: 4, stagger: 0.6, spread: [0, 0, 0.8] },
          { type: 'wailer', at: [2, 1, 19], delay: 3 },
        ],
      },
    },

    // (no stop) the air goes warm and sulphurous
    { len: 18, turn: 14, climb: 0 },

    // ── 11. The swarm gallery: moths and lurkers only ─────────────────────────
    // 12 moths + 4 lurkers, no Hollows: a pure "keep firing upward" stop. The
    // ceiling is at 4.5 so the swarm fills the whole play space.
    {
      len: 22, turn: -30, climb: 0.5,
      stop: {
        clock: 32,
        look: [0, 2.8, 10],
        spawns: [
          { type: 'moth', at: [0, 3.6, 8], delay: 0, count: 12, stagger: 0.4, spread: [2.5, 0.6, 0] },
          { type: 'lurker', at: [-2, 4, 4.5], delay: 2, count: 4, stagger: 0.5, spread: [1.5, 0, 1] },
        ],
      },
    },

    // (no stop) the timbering turns to steel; the shaft opens out
    { len: 24, turn: 20, climb: -1 },

    // ── 12. The last gallery: two wailers behind a wall of Hollows ────────────
    // Wailers at ahead 18 and 21, screened by 6 + 4 Hollows and 3 lurkers dropping
    // on the cart. Brazier on the right wall — the last light before the cage.
    {
      len: 30, turn: -18, climb: 0.5,
      stop: {
        clock: 38,
        look: [0, 1.8, 18],
        braziers: [{ id: 'm12a', at: [3, 1.4, 9], radius: 5.5 }],
        spawns: [
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 6, stagger: 0.6, spread: [2.5, 0, 0] },
          { type: 'wailer', at: [-2, 1, 18], delay: 1 },
          { type: 'wailer', at: [2.5, 1, 21], delay: 2 },
          { type: 'lurker', at: [0, 3.9, 6], delay: 3.5, count: 3, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'hollow', at: [1, 0, 10], delay: 6, count: 4, stagger: 0.7, spread: [2, 0, 0] },
        ],
      },
    },

    // (no stop) the shaft floor: rails meeting the lift cage
    { len: 20, turn: 10, climb: -0.5 },

    // ── 13. The lift cage: the finale, three waves ────────────────────────────
    // Wave 1 (0 s) Hollows + a wailer on the spoil heap + lurkers in the roof.
    // Wave 2 (14 s) Hollows + an 8-moth swarm + a second wailer from the gallery.
    // Wave 3 (28 s) everything at once: 8 Hollows, 3 lurkers, 6 moths, last wailer.
    // Clock 55 — meant to be survived, not raced.
    {
      len: 30, turn: 12, climb: 0,
      stop: {
        clock: 55,
        look: [0, 2.4, 16],
        spawns: [
          // wave 1 — delay 0
          { type: 'hollow', at: [0, 0, 16], delay: 0, count: 6, stagger: 0.6, spread: [2.5, 0, 0] },
          { type: 'wailer', at: [-2, 1, 20], delay: 1 },
          { type: 'lurker', at: [0, 4, 5], delay: 2, count: 2, stagger: 0.5, spread: [2, 0, 1] },
          // wave 2 — delay 14
          { type: 'hollow', at: [-1, 0, 14], delay: 14, count: 6, stagger: 0.5, spread: [2.5, 0, 0] },
          { type: 'moth', at: [0, 3.2, 9], delay: 14.5, count: 8, stagger: 0.4, spread: [2.5, 0.5, 0] },
          { type: 'wailer', at: [2.5, 1, 22], delay: 15 },
          // wave 3 — delay 28
          { type: 'hollow', at: [0, 0, 20], delay: 28, count: 8, stagger: 0.4, spread: [2.5, 0, 0] },
          { type: 'lurker', at: [-2, 3.9, 4.5], delay: 28.5, count: 3, stagger: 0.4, spread: [1.5, 0, 1] },
          { type: 'moth', at: [0, 3.5, 11], delay: 29, count: 6, stagger: 0.4, spread: [2.5, 0.5, 0] },
          { type: 'wailer', at: [0, 1, 18], delay: 30 },
        ],
      },
    },
  ],
};
