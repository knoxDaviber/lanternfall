// LANTERNFALL — Chapter 2 "The Mine Mouth". Design: docs/beats-mouth.md (13 stops).
// Format: core/levelgen.js compileChapter(). Spawns in each stop's local frame [right, up, ahead].
// The runaway-cart ride (stop 6 -> 7) waits for B5. Pure data.

export default {
  id: 'mouth',
  name: 'The Mine Mouth',
  subtitle: 'Where the men went down, and the lamps with them',
  set: 'mine',
  outdoor: false,
  dark: [0.3, 0.5],
  speed: 4.5,

  track: [
    {len:24, turn:-12, climb:-4, stop:{clock:36, frame:'side', intent:'read the place; two slow Hollows come only after 8 s', look:[-6, 1.6, 8], spawns:[{type:'hollow', at:[0, 0, 10], delay:8, count:2, stagger:1.5, spread:[2, 0, 0]}]}},
    {len:22, turn:14, climb:-5, stop:{clock:34, frame:'up', intent:'Lurkers on the roof beams while a rock works loose', look:[0, 2.6, 9], spawns:[{type:'lurker', at:[-1.5, 0, 16], delay:0, count:2, stagger:2.5, spread:[3, 0, 1.5], crawl:true}], events:[{kind:'falling', at:[0.8, 2.8, 10], delay:6, tell:1.2, window:2.6, dmg:12}]}},
    {len:20, turn:-10, climb:-1},
    {len:34, turn:10, climb:0.5, stop:{clock:36, frame:'far', intent:'a shriek, then one thing runs through the lamps: learn the Sprinter', look:[0, 1.6, 20], spawns:[{type:'sprinter', at:[0, 0, 26], delay:3}, {type:'sprinter', at:[0, 0, 26], delay:14}]}},
    {len:18, turn:22, climb:-0.5},
    {len:26, turn:-16, climb:0, stop:{clock:38, frame:'side', intent:'five step out of the hole one behind another; the barrel stands beside it', look:[0, 1.6, 12], spawns:[{type:'hollow', at:[-1, 0, 11], delay:1, count:5, stagger:1.2}], events:[{kind:'barrel', at:[0.5, 0.52, 9.5], delay:0, tell:0, radius:3.5}]}},
    {len:19, turn:30, climb:-1},
    {len:20, turn:-28, climb:0.5, stop:{clock:38, frame:'front', intent:'pick up the scattergun, use it on men shoulder to shoulder at 8 m', look:[0, 1.6, 10], spawns:[{type:'hollow', at:[0, 0, 7], delay:4, count:3, stagger:0.3, spread:[0.7, 0, 0]}, {type:'hollow', at:[0, 0, 8], delay:11, count:3, stagger:0.3, spread:[0.7, 0, 0]}]}},
    {len:24, turn:12, climb:-0.5, stop:{clock:40, frame:'back', intent:'the lamps are out; 2 Hollows walk, a Sprinter overtakes them', look:[0, 1.4, -14], spawns:[{type:'lurker', at:[1.5, 0, 17], delay:8, count:1, crawl:true}, {type:'hollow', at:[-1.5, 0, -24], delay:0.5, count:2, stagger:1.4, spread:[1.5, 0, -1.5]}, {type:'sprinter', at:[0, 0, -26], delay:7}]}},
    {len:22, turn:-14, climb:-2},
    {len:35, turn:10, climb:0, stop:{clock:14, frame:'far', intent:'scare: six lamps go out far to near, nothing attacks', look:[0, 2.2, 18], spawns:[]}},
    {len:18, turn:18, climb:-1},
    {len:26, turn:-20, climb:-1.5, stop:{clock:28, runaway:{time:8, hits:3, dmg:20, speed:2.2}, chase:{count:2}, frame:'front', intent:'get your breath: one Hollow digs itself out', look:[0, 1.6, 10], spawns:[{type:'hollow', at:[0, 0, 8], delay:0.5}]}},
    {len:20, turn:16, climb:0.5},
    {len:28, turn:-24, climb:-1, stop:{clock:42, frame:'mob', intent:'keep the Lamplighter alive: two want him, two want you', look:[0, 1.6, 12], spawns:[{type:'lamplighter', at:[-3, 0, 8], path:[[-3, 0, 8], [3, 0, 11], [-3, 0, 14], [3, 0, 17]], delay:0, escort:true, safe:true}, {type:'hollow', at:[-1.5, 0, 20], delay:1.5, prey:true, count:2, stagger:1.5, spread:[3, 0, 1]}, {type:'hollow', at:[0, 0, 12], delay:6, count:2, stagger:1.2, spread:[2, 0, 0]}]}},
    {len:19, turn:26, climb:-0.5},
    {len:32, turn:-12, climb:-2, stop:{clock:36, frame:'up', intent:'moths too many to shoot: the flare clears them', look:[0, 2.6, 10], hint:'flare', spawns:[{type:'moth', at:[0, 3.2, 9], delay:0, count:9, stagger:0.4, spread:[3, 0.8, 0]}, {type:'wailer', at:[-5, 1.5, 20], delay:9}]}},
    {len:18, turn:14, climb:0},
    {len:22, turn:-30, climb:0.5, stop:{clock:40, frame:'down', intent:'they climb out of the shaft; the load drops on them', look:[0, -2, 9], spawns:[{type:'hollow', at:[0, -1.5, 9], delay:1, count:3, stagger:1.2, spread:[2, 0, 0]}, {type:'hollow', at:[0, -1.5, 9], delay:8, count:3, stagger:1.2, spread:[2, 0, 0]}], events:[{kind:'rope', at:[0, 2.7, 9], delay:0, radius:3.5}]}},
    {len:24, turn:20, climb:-1},
    {len:30, turn:-18, climb:0.5, stop:{clock:14, frame:'side', intent:'calm, a find', look:[-6, 1.5, 6], spawns:[]}},
    {len:20, turn:10, climb:-0.5},
    {len:30, turn:12, climb:0, stop:{clock:55, frame:'mob', intent:'hold out in three waves, each from one side more than the last', look:[0, 1.6, 14], spawns:[{type:'lurker', at:[1.5, 0, 17], delay:20, count:1, crawl:true}, {type:'hollow', at:[0, 0, 12], delay:0, count:4, stagger:1, spread:[2, 0, 0]}, {type:'sprinter', at:[0, 0, 26], delay:9}, {type:'hollow', at:[-4, 0, 10], delay:12, count:3, stagger:1, spread:[-1, 0, 0]}, {type:'grabber', at:[1.25, -0.2, 2.1], delay:16}, {type:'hollow', at:[4, 0, 10], delay:20, count:3, stagger:1, spread:[1, 0, 0]}, {type:'wailer', at:[0, 2, 22], delay:26}, {type:'sprinter', at:[0, 0, 26], delay:34, count:2, stagger:3}]}},
    { len: 36, turn: 8, climb: 0 }, // tail: scenery behind the last stop, no void
  ],
};
