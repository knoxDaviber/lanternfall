// LANTERNFALL — Chapter 3 "The Drowned Chapel". Design: docs/beats-chapel.md (12 stops). Stop 9 has the blackout (B7).
// Format: core/levelgen.js compileChapter(). Spawns in each stop's local frame [right, up, ahead]. Pure data.

export default {
  id: 'chapel',
  name: 'The Drowned Chapel',
  subtitle: 'Where the miners prayed for light',
  set: 'chapel',
  outdoor: false,
  dark: [0.35, 0.5],
  speed: 4.2,

  track: [
    {len:26, turn:-8, climb:0, stop:{clock: 30, frame: 'front', intent: 'easy start: wet footprints going in, none coming out', look: [0, 2, 14], braziers: [{id: 'c1a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'hollow', at: [0, 0, 14], delay: 1, count: 3, stagger: 2, spread: [3, 0, 0]}]}},
    {len:22, turn:10, climb:0, stop:{clock: 34, frame: 'front', intent: 'learn the Shade: light stops it and lets you hurt it; drop the lamp on it', look: [0, 2, 14], braziers: [{id: 'c2a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'shade', at: [0, 0, 20], delay: 3}, {type: 'hollow', at: [0, 0, 16], delay: 14, count: 2, stagger: 1.5, spread: [3, 0, 0]}], events: [{kind: 'lamp', at: [1, 3.2, 12], delay: 0, tell: 0, radius: 5}]}},
    {len:20, turn:-6, climb:1},
    {len:28, turn:8, climb:0, stop:{clock: 14, frame: 'far', intent: 'the nave: nothing attacks, a Lamplighter lights the far aisle', look: [0, 2, 16], braziers: [{id: 'c3a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'lamplighter', at: [-8, 0, 16], delay: 2, path: [[-8, 0, 16], [-4, 0, 16], [0, 0, 17], [4, 0, 16], [8, 0, 16]]}]}},
    {len:26, turn:-12, climb:1, stop:{clock: 36, frame: 'up', intent: 'learn the Snuffer: it comes for your lantern; shoot or flare it', look: [0, 4, 14], braziers: [{id: 'c4a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'snuffer', at: [0, 6, 18], delay: 3}, {type: 'snuffer', at: [3, 6, 18], delay: 14}]}},
    {len:18, turn:14, climb:-1},
    {len:22, turn:-18, climb:0, stop:{clock: 40, frame: 'up', intent: 'duck the voices, shoot between them', look: [0, 3, 14], spawns: [{type: 'wailer', at: [-6, 3.6, 16], delay: 0, count: 3, stagger: 2.5, spread: [6, 0, 1]}, {type: 'hollow', at: [0, 0, 14], delay: 8, count: 2, stagger: 1.5, spread: [3, 0, 0]}]}},
    {len:30, turn:10, climb:1, stop:{clock: 40, frame: 'mob', intent: 'hold out 40 s: threes from each side, the Foreman last', look: [2, 2, 14], braziers: [{id: 'c6a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'hollow', at: [-8, 0, 9], delay: 0, count: 3, stagger: 0.7, spread: [0, 0, 0.8]}, {type: 'hollow', at: [8, 0, 10], delay: 11, count: 3, stagger: 0.7, spread: [0, 0, 0.8]}, {type: 'hollow', at: [-8, 0, 9], delay: 22, count: 3, stagger: 0.7, spread: [0, 0, 0.8]}, {type: 'foreman', at: [0, 0, 18], delay: 26}], events: [{kind: 'barrel', at: [1.2, 0.52, 9], delay: 0, tell: 0, radius: 3.5}]}},
    {len:19, turn:-8, climb:-1},
    {len:24, turn:12, climb:0, stop:{clock: 10, frame: 'back', intent: 'scare: they turned while nobody looked', look: [0, 1.6, -14], spawns: []}},
    {len:26, turn:-10, climb:0, stop:{clock: 36, frame: 'up', intent: 'Lurkers come down the pillars in turn, left, right, left', look: [0, 3, 12], braziers: [{id: 'c8a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'lurker', at: [-3, 5, 16], delay: 0, count: 3, stagger: 2.5, spread: [3, 0, 0.5], crawl: true}, {type: 'moth', at: [0, 3.4, 10], delay: 9, count: 4, stagger: 0.5, spread: [3, 0.6, 0]}]}},
    {len:20, turn:6, climb:1},
    {len:28, turn:-14, climb:0, stop:{clock: 12, frame: 'side', intent: 'calm: the wax room, a find', look: [-4, 1.6, 8], braziers: [{id: 'c9a', at: [-4.5, 1.2, 8], radius: 6}], spawns: []}},
    {len:18, turn:16, climb:-1},
    {len:26, turn:-16, climb:0, stop:{clock: 60, blackout: {at: 2, secs: 45}, frame: 'front', intent: 'make your own light: shoot down the lamps, then the Shades caught in it', look: [0, 2.4, 12], spawns: [{type: 'shade', at: [-2, 0, 20], delay: 6, count: 2, stagger: 2, spread: [2, 0, 0]}, {type: 'shade', at: [-2, 0, 20], delay: 18, count: 2, stagger: 2, spread: [2, 0, 0]}, {type: 'shade', at: [-2, 0, 20], delay: 30, count: 2, stagger: 2, spread: [2, 0, 0]}], events: [{kind: 'lamp', at: [-3, 4, 9], delay: 0, tell: 0, radius: 5}, {kind: 'lamp', at: [3, 4, 11], delay: 0, tell: 0, radius: 5}, {kind: 'lamp', at: [-2, 4, 15], delay: 0, tell: 0, radius: 5}, {kind: 'lamp', at: [2, 4, 18], delay: 0, tell: 0, radius: 5}]}},
    {len:20, turn:-6, climb:0},
    {len:30, turn:10, climb:0, stop:{keepLamp: 'clean', clock: 36, frame: 'far', intent: 'precision: pick the grey from the white', look: [0, 2, 16], braziers: [{id: 'c11a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'lamplighter', at: [-7, 0, 12], delay: 1, path: [[-7, 0, 12], [-3, 0, 11], [1, 0, 12], [5, 0, 13]]}, {type: 'lamplighter', at: [7, 0, 14], delay: 3, path: [[7, 0, 14], [3, 0, 13], [-1, 0, 14], [-5, 0, 14]]}, {type: 'lamplighter', at: [0, 0, 18], delay: 5, path: [[0, 0, 18], [0, 0, 13], [0, 0, 9]]}, {type: 'hollow', at: [0, 0, 16], delay: 2, count: 4, stagger: 2.5, spread: [2, 0, 0]}]}},
    {len:22, turn:-8, climb:1},
    {len:32, turn:-8, climb:0, stop:{clock: 60, frame: 'mob', intent: 'three waves, then a last Snuffer while the Foreman walks in', look: [0, 2.6, 18], braziers: [{id: 'c12a', at: [-4.5, 1.2, 8], radius: 6}], spawns: [{type: 'hollow', at: [-3, 0, 16], delay: 0, count: 4, stagger: 0.6, spread: [2, 0, 0]}, {type: 'wailer', at: [-6, 3.6, 18], delay: 6}, {type: 'hollow', at: [-8, 0, 10], delay: 14, count: 3, stagger: 0.6, spread: [0, 0, 0.8]}, {type: 'lurker', at: [0, 5, 16], delay: 16, count: 2, stagger: 0.5, spread: [2, 0, 1], crawl: true}, {type: 'hollow', at: [6, 0, 11], delay: 26, count: 3, stagger: 0.6, spread: [0, 0, 0.8]}, {type: 'foreman', at: [0, 0, 20], delay: 30}, {type: 'snuffer', at: [0, 6, 18], delay: 32}]}},
    { len: 36, turn: 8, climb: 0 }, // tail: scenery behind the last stop, no void
  ],
};
