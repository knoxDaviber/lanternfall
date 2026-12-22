// LANTERNFALL — Chapter 5 "The Great Lamp". Design: docs/beats-lamp.md (9 stops, 7 minutes).
// Format: core/levelgen.js compileChapter(). Spawns in each stop's local frame [right, up, ahead]. Pure data.
// `dress` (C6): the keepers' way down, 4 to 7 m off the rail and off every way in (test/lampdress.test.js).
// Stop 6 is the walk: `posts` are four lamp posts before it, one per chapter, lit by `game.lamps` (presentation only).

export default {
  id: 'lamp',
  name: 'The Great Lamp',
  subtitle: 'The bottom of Hollowmere',
  set: 'cavern',
  outdoor: false,
  dark: [0.6, 0.85], // 0 open sky .. 1 the deep
  speed: 4,
  drops: [0.4, 1, 1.8], // F2: oil comes by need
  dmgScale: 0.85, // B6

  track: [
    // 0 the rim: the cavern opens, far below the outline of a lamp as big as a church
    {len:26, turn:18, climb:-3, stop:{clock:6, frame:'down', intent:'see how far there is to go; nothing attacks', look:[0, -2, 16], spawns:[]}},
    // 1 first turn of the spiral: they climb over the open edge
    {len:28, turn:20, climb:-3, stop:{clock:34, frame:'front', intent:'warm-up: Hollows climb over the open edge', dress:[{model:'lamp_post_dead', at:[-5.5, 0, 9]}, {model:'lamp_post_dead', at:[5.5, 0, 9]}, {model:'lamp_post_dead', at:[-6, 0, 15]}, {model:'lamp_post_dead', at:[5.25, 0, 15]}, {model:'tool_rack', at:[-5.8, 0, 12], yaw:70}, {model:'ore_cart', at:[4.3, 0, 19], yaw:20}], look:[0, 2.6, 12], spawns:[{type:'hollow', at:[2, -1.5, 12], delay:0, count:3, stagger:1.2, spread:[0, 0, 1]}, {type:'hollow', at:[-2, -1.5, 12], delay:9, count:3, stagger:1.2, spread:[0, 0, 1]}, {type:'lurker', at:[-2.5, 3.8, 6], delay:14, count:2, stagger:2, spread:[3, 0, 0.8]}]}},
    // 2 ledges one above another: duck the voices, drop the lamp on the Shades between them
    {len:30, turn:22, climb:-4, stop:{clock:40, frame:'up', intent:'duck the voices, drop the lamp on the Shades between them', dress:[{model:'lamp_post_dead', at:[-5.5, 0, 8]}, {model:'lamp_post_dead', at:[5.5, 0, 8]}, {model:'lamp_post_dead', at:[-6.25, 0, 13]}, {model:'lamp_post_dead', at:[3.75, 0, 13]}, {model:'tool_rack', at:[5.8, 0, 10], yaw:-70}, {model:'ore_cart', at:[-7.8, 0, 18], yaw:-20}], look:[0, 2.8, 16], spawns:[{type:'wailer', at:[-6, 4.5, 16], delay:0, count:3, stagger:3, spread:[6, 0.5, 0]}, {type:'shade', at:[0, 0, 16], delay:4, count:2, stagger:1, spread:[3, 0, 0]}, {type:'hollow', at:[0, 0, 18], delay:16, count:2, stagger:1, spread:[2, 0, 0]}], events:[{kind:'lamp', at:[0, 4, 12], delay:0, tell:0, radius:5}]}},
    // 3 a cloud of moths round nothing, where a lamp once hung
    {len:26, turn:25, climb:-2, stop:{clock:36, frame:'up', intent:'the flare, or be blind; a Snuffer hides among them', dress:[{model:'lamp_post_dead', at:[-5.5, 0, 9]}, {model:'oil_cans', at:[-7.75, 0, 8.5], yaw:30}, {model:'lamp_pane', at:[-6.3, 0, 13], yaw:35}, {model:'lamp_pane', at:[5.05, 0, 14.5], yaw:-35}], look:[0, 3.4, 14], spawns:[{type:'moth', at:[0, 4, 10], delay:0, count:12, stagger:0.3, spread:[5, 1, 2]}, {type:'snuffer', at:[0, 0, 18], delay:9}]}},
    // 4 the causeway over black water: the way behind you is full
    {len:32, turn:30, climb:-4, stop:{clock:40, frame:'back', intent:'the whole shift follows: Sprinters overtake the Foreman', look:[0, 1.6, -14], spawns:[{type:'hollow', at:[-1.5, 0, -24], delay:0.5, count:4, stagger:1.2, spread:[1.5, 0, -1.5]}, {type:'sprinter', at:[0, 0, -26], delay:8}, {type:'foreman', at:[0, 0, -26], delay:12}, {type:'sprinter', at:[0, 0, -26], delay:18}], events:[{kind:'barrel', at:[1.6, 0.52, -9], delay:0, tell:0, radius:3.5}]}},
    {len:30, turn:15, climb:-2},
    // 5 the foot of the Lamp: four waves, one for each place you came through
    {len:34, turn:12, climb:-2, stop:{clock:60, frame:'mob', intent:'the last hold: gate, mouth, chapel, galleries', dress:[{model:'oil_cans', at:[-4.8, 0, 8], yaw:30}, {model:'oil_cans', at:[6.55, 0, 8], yaw:-30}, {model:'oil_cans', at:[-5, 0, 11], yaw:10}, {model:'lamp_pane', at:[-6, 0, 15], yaw:35}, {model:'lamp_pane', at:[6, 0, 16.5], yaw:-35}], look:[0, 2.6, 18], chase:{count:4}, spawns:[{type:'hollow', at:[0, 0, 18], delay:0, count:4, stagger:1, spread:[3, 0, 0]}, {type:'lurker', at:[-2.5, 3.8, 8], delay:5, count:2, stagger:2, spread:[5, 0, 0]}, {type:'sprinter', at:[0, 0, 24], delay:14, count:2, stagger:3}, {type:'shade', at:[0, 0, 18], delay:23, count:2, stagger:1, spread:[3, 0, 0]}, {type:'wailer', at:[0, 4, 20], delay:24}, {type:'hollow', at:[-3, -1.6, 8], delay:34, count:3, stagger:0.6, spread:[2, 0, 0]}, {type:'duelist', at:[0, 0, 5.5], delay:44, tell:1.6}], events:[{kind:'lamp', at:[1, 3, 11], delay:22, tell:0, radius:5}]}},
    // 6 the walk: no music, four dark posts along the rail; each saved Lamplighter lights his
    {len:64, turn:6, climb:0, stop:{clock:6, frame:'far', intent:'the walk: each Lamplighter you saved lights his lamp as you pass', dress:[{model:'lamp_post_dead', at:[-6.5, 0, 8]}, {model:'lamp_post_dead', at:[6.5, 0, 8]}, {model:'lamp_post_dead', at:[-5.6, 0, 15]}, {model:'lamp_post_dead', at:[5.6, 0, 15]}, {model:'lamp_post_dead', at:[-4.9, 0, 19.5]}, {model:'lamp_post_dead', at:[4.9, 0, 19.5]}, {model:'lamp_post_dead', at:[-5, 0, 22]}, {model:'lamp_post_dead', at:[4.5, 0, 22]}], look:[0, 1.4, 18], posts:[{chapter:'gate', side:1, back:30}, {chapter:'mouth', side:-1, back:22}, {chapter:'chapel', side:1, back:14}, {chapter:'galleries', side:-1, back:6}], spawns:[]}},
    // 7 oil cans in a line, a folded coat, shears and a wick cut clean
    {len:26, turn:4, climb:0, stop:{clock:8, frame:'side', intent:'nothing attacks: the coat, the cans, the cut wick', look:[-2.4, 0.8, 8], calm:8, spawns:[]}},
    {len:25, turn:0, climb:0},
    // 8 the Wick-Mother
    {len:25, turn:0, climb:0, stop:{clock:999, frame:'front', intent:'the Wick-Mother', look:[0, 3.5, 18], spawns:[], boss:{at:[0, 0, 12]}, braziers:[{id:'l10a', at:[-7, 1.3, 8], radius:8}, {id:'l10b', at:[7, 1.3, 8], radius:8}]}},
    { len: 36, turn: 8, climb: 0 }, // tail: the cart coasts into the light
  ],
};
