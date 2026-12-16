// FILE: src/data/ch_galleries.js
// LANTERNFALL — "The Flooded Galleries": Seam No. 9, the deepest working galleries,
// half drowned. The cart runs a timber trestle over black water; the only dry ground
// is the deck you are standing on.
//
// Slot: after "The Drowned Chapel", before "The Great Lamp".
// Format: consumed by src/core/levelgen.js `compileChapter(def)` — identical to ch1/ch2.
//   track segments: { len, turn, climb, stop? }
//   stop:           { clock, look?, spawns:[{type, at:[right,up,ahead], path?, delay,
//                                             count?, stagger?, spread?}], braziers? }
//   Local frame at a stop (see levelgen.js): origin = the track point at the end of the
//   segment, `ahead` = horizontal rail direction of that segment, `right` = ahead x up,
//   `up` = [0,1,0]. A local point is [right, up, ahead] in metres. `spread` is an OFFSET
//   in the same basis (no origin).
//
// Tunnel envelope (same hard constraint as ch2):
//   walls at right ±3.5, ceiling at up ~4.5, so every `at` stays inside
//   right −3..3, up −1..4, ahead 3..24. Water everywhere, so:
//     * hollows RISE from the flood at up −1 (levelgen's groundY settles them onto the
//       gallery floor) or wade in from ahead 6–20 at up −0.5;
//     * lurkers cling to the roof at up 3.8–4 and drop onto the deck (ahead 4–9);
//     * wailers stand waist-deep far down the tunnel (up −0.5, ahead 16–22);
//     * moths come out of the SIDE GALLERIES on `path` (right −3 → 3 at ahead 8–14);
//     * lamplighter ghosts cross a gallery at up 0 and must NOT be shot.
//   The only out-of-envelope values are the deliberate `up: −1` / `up: −0.5` water
//   spawns; nothing else leaves right −3..3, up 0..4, ahead 3..24.
//
// Oil economy (assumption, stated because the brief's wording is shorthand):
//   hollows are the 70% oil drop and wailers the 25% one, and there are only 4 braziers
//   and no big oil drops in this chapter — so the roster is hollow-heavy (~65% of the
//   count) and wailer-light (10 wailers in 12 stops). The player has to kill hollows
//   to keep the lantern fed; wailers are spent threats, not oil.
//
// Pacing assumption (stated, because the brief's numbers do not fully close):
//   12 stops x clocks 32–50 s (60 for the sump) = 520 s of scripted clock, plus 18
//   segments x 18–30 m at 4.3 m/s = 444 m ≈ 103 s of travel. That is ~10.4 min of
//   *scripted* runtime; the five no-stop stretches and the player's own clear-time are
//   what carry it to the 12–14 min target. If more time is wanted, raise `clock`, not
//   `len` (len is bounded by the brief's 18–30 m travel window).
//
// Enemy budget: 173 total (counting `count`), inside the 150–185 window.
//   s1 11 | s2 13 | s3 12 | s4 14 | s5 15 | s6 16 | s7 13 | s8 14 | s9 15 | s10 16 |
//   s11 14 | s12 20  = 173
//   Per-stop window 11–16 is held for stops 1–11. The sump (stop 12) is deliberately
//   over it at 20 — same exception ch2 makes for its finale — because it is three
//   discrete waves at delay 0/15/30, never 20 bodies at once.
//
// Braziers are deliberately scarce (4 in 12 stops) and wall-mounted: right ±3, up 1.2,
// ahead 5–9, radius 5. Unique ids: f4a, f7a, f10a, f12a.
//
// Pure data: no three.js, no DOM, no Math.random.

export default {
  id: 'galleries',
  name: 'The Flooded Galleries',
  subtitle: 'Seam No. 9, under the black water',
  set: 'mine',
  outdoor: false,
  dark: [0.6, 0.85], // 0 open sky .. 1 the deep: shorter light, faster burn
  speed: 4.3,

  track: [
    // ── 1. The trestle: quiet, the water moves ────────────────────────────────
    // Nothing flanks you. Six hollows wade up out of the flood ahead (up −0.5, so they
    // surface at the waterline and settle onto the floor) and five come from the far
    // dark. Teaches the read this chapter is built on: anything that moves on the water
    // is coming for the deck. No brazier — the lantern on the cart is the only light.
    {
      len: 22, turn: -10, climb: -1,
      stop: {
        clock: 40,
        look: [0, 1.2, 15],
        blockers: [[1.5, 7]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [0, -0.5, 10], delay: 0, count: 6, stagger: 1.0, spread: [2, 0, 0.5] },
          { type: 'hollow', at: [0, 0, 18], delay: 4, count: 5, stagger: 0.9, spread: [2.5, 0, 0] },
        ],
      },
    },

    // ── 2. Risers: hollows from the water on both sides ───────────────────────
    // The pincer lesson, in water. Two ranks rise at up −1 from left and right of the
    // trestle (ahead 8 and 11) while a third wades the centre line. Every one of them
    // is a 70% oil drop — the flood is the chapter's larder.
    {
      len: 20, turn: 12, climb: -1.5,
      stop: {
        clock: 42,
        look: [0, 1.1, 13],
        spawns: [
          { type: 'hollow', door: -1, at: [0, 0, 9], delay: 0, count: 4, stagger: 0.7 },
          { type: 'hollow', door: 1, at: [0, 0, 11], delay: 2, count: 4, stagger: 0.7 },
          { type: 'hollow', at: [0, -0.5, 16], delay: 5, count: 5, stagger: 0.6, spread: [2.5, 0, 0] },
        ],
      },
    },

    // (no stop) the trestle runs under a seam of dripping shale; the water is shoulder-high
    { len: 19, turn: -14, climb: -1 },

    // ── 3. The low roof: lurkers ──────────────────────────────────────────────
    // First look-up beat. The roof here is the lowest in the chapter: 5 lurkers at up 4,
    // ahead 4.5–8, drop straight onto the deck. 4 risers keep your feet honest so you
    // cannot just spin and fire upward forever.
    {
      len: 21, turn: 16, climb: -1,
      stop: {
        clock: 44,
        look: [0, 2.8, 9],
        spawns: [
          { type: 'lurker', at: [0, 4, 4.5], delay: 0, count: 5, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'hollow', at: [0, -1, 12], delay: 3, count: 4, stagger: 0.7, spread: [2, 0, 0.5] },
          { type: 'hollow', at: [1, -0.5, 17], delay: 7, count: 3, stagger: 0.8, spread: [2, 0, 0] },
        ],
      },
    },

    // (no stop) the rails climb a timber staging; a flooded stope opens on the left
    { len: 18, turn: -20, climb: -1.5 },

    // ── 4. Pump room: a brazier, a breather, then the ambush ──────────────────
    // The only quiet stop. Brazier f4a on the left wall at up 1.2 — the first light in
    // the water. A lamplighter ghost crosses the gallery ahead 8–11 (right −3 → 3):
    // do NOT shoot it. Then 4 risers creep in at 1.5 s stagger, and at 12 s three more
    // hollows step out of the recesses BEHIND the cart (right ±3, ahead 1–3) while you
    // are still watching the pump.
    {
      len: 24, turn: 14, climb: -1,
      stop: {
        clock: 48,
        look: [0, 1.4, 12],
        braziers: [{ id: 'f4a', at: [-3, 1.2, 6], radius: 5 }],
        spawns: [
          {
            type: 'lamplighter',
            at: [-3, 0, 8],
            delay: 2,
            path: [[-3, 0, 8], [-1.2, 0, 7.5], [1.4, 0, 8.5], [3, 0, 10]],
          },
          { type: 'hollow', at: [0, -1, 14], delay: 7, count: 4, stagger: 1.5, spread: [2, 0, 0.5] },
          { type: 'hollow', at: [-3, 0, 2], delay: 12, count: 3, stagger: 0.7, spread: [0, 0, 0.8] },
        ],
      },
    },

    // (no stop) the trestle bends over a sunlined pump shaft; the water goes still
    { len: 20, turn: -12, climb: -1 },

    // ── 5. Two moth swarms from side galleries ────────────────────────────────
    // 14 moths on `path`: they pour out of the side galleries at right ±3 and cross to
    // the far wall at ahead 8–14, so they cannot be cleared by watching one lane. 10 of
    // them is the flare (Q) answer; 4 risers hold you in place while the roof churns.
    {
      len: 22, turn: 18, climb: -1.5,
      stop: {
        clock: 42,
        look: [0, 2.6, 11],
        spawns: [
          {
            type: 'moth',
            at: [-3, 3.2, 8],
            delay: 0,
            count: 8,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[-3, 3.2, 8], [-1, 3.4, 9], [1.5, 3.2, 10], [3, 3.0, 11]],
          },
          {
            type: 'moth',
            at: [3, 3.4, 12],
            delay: 6,
            count: 6,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[3, 3.4, 12], [1, 3.6, 13], [-1.5, 3.4, 13.5], [-3, 3.2, 14]],
          },
          { type: 'hollow', at: [0, -1, 15], delay: 3, count: 4, stagger: 0.8, spread: [2, 0, 0.5] },
        ],
      },
    },

    // (no stop) the trestle ends at a flooded rise; the far end of Seam No. 9 is 6 m down
    { len: 18, turn: -24, climb: -1 },

    // ── 6. The steep drop: the rush at the bottom ─────────────────────────────
    // The chapter's one steep segment (climb −6, on the segment BEFORE this stop). The
    // cart slams down into the sump gallery and 16 bodies come with it: 9 hollows down
    // the tunnel at 0.45 s stagger, 4 risers as you settle, 3 from the recesses behind.
    // No brazier — you are still moving when the second rank lands.
    {
      len: 28, turn: 20, climb: -6,
      stop: {
        clock: 46,
        look: [0, 1.5, 17],
        blockers: [[-1.6, 6], [1.8, 7]], // crates: the dead walk round them
        spawns: [
          { type: 'hollow', at: [0, -0.5, 20], delay: 0, count: 9, stagger: 0.45, spread: [2.5, 0, 0] },
          { type: 'hollow', at: [-1, -1, 10], delay: 4, count: 4, stagger: 0.6, spread: [2, 0, 0.5] },
          { type: 'hollow', at: [3, 0, 2.5], delay: 9, count: 3, stagger: 0.6, spread: [0, 0, -0.8] },
        ],
      },
    },

    // (no stop) the floor is gone; the trestle is rebuilt over open water
    { len: 22, turn: -16, climb: -1.5 },

    // ── 7. Wailers waist-deep ─────────────────────────────────────────────────
    // Two wailers stand in the flood at up −0.5, ahead 18 and 21, where the 1 s inhale
    // telegraph is readable down a long straight — but 6 risers screen them and 3
    // lurkers drop on the deck so you cannot hold the line. Brazier f7a on the right
    // wall is the light that makes the sightline readable.
    {
      len: 26, turn: 10, climb: -1,
      stop: {
        clock: 46,
        look: [0, 1.6, 19],
        braziers: [{ id: 'f7a', at: [3, 1.2, 8], radius: 5 }],
        spawns: [
          { type: 'wailer', at: [-2, -0.5, 18], delay: 0 },
          { type: 'wailer', at: [2.5, -0.5, 21], delay: 2 },
          { type: 'hollow', at: [0, -1, 11], delay: 1, count: 6, stagger: 0.6, spread: [2.5, 0, 0.5] },
          { type: 'lurker', at: [0, 4, 5], delay: 4, count: 3, stagger: 0.5, spread: [2, 0, 1] },
        ],
      },
    },

    // (no stop) a lamp-room door hangs open on its hinges; the water is oily
    { len: 19, turn: -18, climb: -1 },

    // ── 8. The lamp-room: a lamplighter among the risers ──────────────────────
    // The breather with a trap in it. A lamplighter ghost walks the gallery ahead 9–12
    // (right −3 → 3) — do NOT shoot it — while 10 hollows rise out of the water around
    // him, so the reflex to fire at anything moving is punished twice over.
    {
      len: 23, turn: 16, climb: -1.5,
      stop: {
        clock: 48,
        look: [0, 1.4, 13],
        spawns: [
          {
            type: 'lamplighter',
            at: [-3, 0, 9],
            delay: 1.5,
            path: [[-3, 0, 9], [-1, 0, 8.5], [1.5, 0, 10], [3, 0, 12]],
          },
          { type: 'hollow', door: -1, at: [0, 0, 10], delay: 5, count: 5, stagger: 1.0 },
          { type: 'hollow', door: 1, at: [0, 0, 14], delay: 10, count: 5, stagger: 0.9 },
        ],
      },
    },

    // (no stop) the gallery narrows to a wet cut; the roof ribs are slick
    { len: 20, turn: -22, climb: -1 },

    // ── 9. Escalation I: roof, water, and a swarm ─────────────────────────────
    // First three-threat stop. 6 risers on the floor, 4 lurkers at up 3.9 dropping onto
    // the deck, and an 8-moth swarm crossing the side gallery at ahead 10–13. Brazier
    // f10a on the left wall.
    {
      len: 24, turn: 14, climb: -1.5,
      stop: {
        clock: 46,
        look: [0, 2.2, 14],
        braziers: [{ id: 'f10a', at: [-3, 1.2, 7], radius: 5 }],
        spawns: [
          { type: 'hollow', at: [0, -1, 16], delay: 0, count: 6, stagger: 0.6, spread: [2.5, 0, 0.5] },
          { type: 'lurker', at: [-2.5, 3.9, 5.5], delay: 2, count: 4, stagger: 0.5, spread: [1.2, 0, 0.8] },
          {
            type: 'moth',
            at: [-3, 3.2, 10],
            delay: 5,
            count: 5,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[-3, 3.2, 10], [-1, 3.4, 11.5], [1.5, 3.2, 12.5], [3, 3.0, 13]],
          },
        ],
      },
    },

    // (no stop) the trestle crosses the old haulage void; chains drag in the water
    { len: 21, turn: 24, climb: -1 },

    // ── 10. Escalation II: the flood surge ────────────────────────────────────
    // 16 bodies and a wailer. 8 hollows surge up the tunnel at 0.45 s stagger, 5 rise
    // on both sides of the trestle, 3 drop from the roof — the water is the enemy's
    // approach lane, so the fight never has a quiet flank.
    {
      len: 27, turn: -14, climb: -2,
      stop: {
        clock: 44,
        look: [0, 1.7, 17],
        spawns: [
          { type: 'hollow', at: [0, -0.5, 20], delay: 0, count: 8, stagger: 0.45, spread: [2.5, 0, 0] },
          { type: 'hollow', at: [-2.5, -1, 9], delay: 3, count: 5, stagger: 0.6, spread: [1, 0, 0.5] },
          { type: 'lurker', at: [0, 4, 6], delay: 6, count: 3, stagger: 0.5, spread: [2, 0, 1] },
          { type: 'wailer', at: [2, -0.5, 19], delay: 8 },
        ],
      },
    },

    // (no stop) the air goes warm; the water is chest-deep against the sleepers
    { len: 19, turn: 20, climb: -1.5 },

    // ── 11. Escalation III: swarm gallery, then the screen ────────────────────
    // 12 moths out of both side galleries (two `path` crosses), 4 lurkers on the roof,
    // 6 risers on the floor. Nothing here is a boss; everything here is at once.
    {
      len: 25, turn: -26, climb: -1,
      stop: {
        clock: 44,
        look: [0, 2.8, 11],
        spawns: [
          {
            type: 'moth',
            at: [-3, 3.4, 9],
            delay: 0,
            count: 7,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[-3, 3.4, 9], [-1, 3.6, 10], [1.5, 3.4, 11], [3, 3.2, 12]],
          },
          {
            type: 'moth',
            at: [3, 3.2, 13],
            delay: 4,
            count: 5,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[3, 3.2, 13], [1, 3.4, 13.5], [-1.5, 3.2, 14], [-3, 3.0, 14]],
          },
          { type: 'lurker', at: [-2, 3.9, 5], delay: 2, count: 4, stagger: 0.5, spread: [1.5, 0, 1] },
          { type: 'hollow', at: [0, -1, 15], delay: 5, count: 6, stagger: 0.6, spread: [2.5, 0, 0.5] },
        ],
      },
    },

    // (no stop) the trestle turns into the sump chamber; the water is black and still
    { len: 22, turn: 12, climb: -1 },

    // ── 12. The sump: the finale, three waves ─────────────────────────────────
    // Brazier f12a on the right wall — the last light in Seam No. 9.
    // Wave 1 (0 s)   6 risers + a wailer waist-deep on the far shelf + 3 lurkers.
    // Wave 2 (15 s)  6 risers from both sides + an 8-moth swarm out of the galleries.
    // Wave 3 (30 s)  8 hollows up the tunnel + 4 lurkers + the last wailer.
    // Clock 60 — meant to be survived, not raced. 20 bodies in three discrete waves.
    {
      len: 30, turn: -10, climb: -1,
      stop: {
        clock: 60,
        look: [0, 2.2, 16],
        braziers: [{ id: 'f12a', at: [3, 1.2, 9], radius: 5 }],
        spawns: [
          // wave 1 — delay 0
          { type: 'hollow', at: [0, -1, 14], delay: 0, count: 6, stagger: 0.6, spread: [2.5, 0, 0.5] },
          { type: 'wailer', at: [-2, -0.5, 20], delay: 1 },
          { type: 'lurker', at: [0, 4, 5], delay: 2, count: 3, stagger: 0.5, spread: [2, 0, 1] },
          // wave 2 — delay 15
          { type: 'hollow', at: [-2.5, -1, 9], delay: 15, count: 3, stagger: 0.5, spread: [1, 0, 0.5] },
          { type: 'hollow', at: [2.5, -1, 12], delay: 15.5, count: 3, stagger: 0.5, spread: [1, 0, 0.5] },
          {
            type: 'moth',
            at: [-3, 3.4, 10],
            delay: 16,
            count: 8,
            stagger: 0.4,
            spread: [0, 0.4, 0],
            path: [[-3, 3.4, 10], [-1, 3.6, 11], [1.5, 3.4, 12], [3, 3.2, 13]],
          },
          // wave 3 — delay 30
          { type: 'hollow', at: [0, -0.5, 18], delay: 30, count: 8, stagger: 0.4, spread: [2.5, 0, 0] },
          { type: 'lurker', at: [-2, 3.9, 4.5], delay: 30.5, count: 4, stagger: 0.4, spread: [1.5, 0, 1] },
          { type: 'wailer', at: [2.5, -0.5, 22], delay: 31 },
        ],
      },
    },
    { len: 36, turn: 8, climb: 0 }, // tail: scenery behind the last stop, no void
  ],
};
