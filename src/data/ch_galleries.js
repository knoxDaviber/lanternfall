// LANTERNFALL — Chapter 4 "The Flooded Galleries". Design: docs/beats-galleries.md (12 stops, about 75 enemies).
// Format: core/levelgen.js compileChapter(). Spawns in each stop's local frame [right, up, ahead]. Pure data.
// A hollow placed at up -1.6 rises out of the water by itself; the `ripple` event shows rings 0.8 s before it appears.
// The Pursuer ride (stop 7 -> 8, 110 m) waits for C3 wiring. Calm and scare stops last 6 s (P7).

const RISE = -1.6;
const ESCORT_PATH = [[-3, 0, 8], [3, 0, 11], [-3, 0, 14], [3, 0, 17]];

export default {
  id: 'galleries',
  name: 'The Flooded Galleries',
  subtitle: 'Seam No. 9, under the black water',
  set: 'mine',
  flooded: true,
  outdoor: false,
  dark: [0.6, 0.85], // 0 open sky .. 1 the deep: shorter light, faster burn
  speed: 4.3,
  drops: [0.5, 1.2, 1.8], // F2: oil comes by need
  dmgScale: 1.6, // B6: blows come sooner

  track: [
    // 0 the sluice: a wheel chained open, a boot on the step
    {len:22, turn:-10, climb:-1, stop:{clock:30, frame:'side', intent:'read the place; two walk in along the rail', look:[-6, 1.6, 8], dress:[{model:'sluice_wheel', at:[-3.4, 0, 10], yaw:70}], spawns:[{type:'hollow', at:[0, 0, 14], delay:2, count:2, stagger:1.5, spread:[2, 0, 0]}]}},
    // 1 flat black water: the ring comes first, then the head
    {len:20, turn:12, climb:-1.5, stop:{clock:34, frame:'far', intent:'learn the rise: the ring comes first, then the head', look:[0, 1.2, 14], spawns:[{type:'hollow', at:[0, RISE, 12], delay:2}, {type:'hollow', at:[3, RISE, 9], delay:7}, {type:'hollow', at:[-5, RISE, 10], delay:13, count:2, spread:[10, 0, 0]}]}},
    {len:19, turn:-14, climb:-1},
    // 2 a low gallery, hands on the roof beams: two heights at once
    {len:21, turn:16, climb:-1, stop:{clock:34, frame:'up', intent:'Lurkers above while one rises below', look:[0, 2.6, 9], spawns:[{type:'lurker', at:[-1.5, 3.8, 15], delay:0, count:3, stagger:2.5, spread:[2.5, 0, 0.8], crawl:true}, {type:'hollow', at:[0, RISE, 10], delay:6, count:2, stagger:4, spread:[2, 0, 0]}], events:[{kind:'falling', at:[0.8, 2.8, 10], delay:10, tell:1.2, window:2.6, dmg:12}]}},
    {len:18, turn:-20, climb:-1.5},
    // 3 a Lamplighter wading from post to post: they come up beside him, not beside you
    {len:24, turn:14, climb:-1, stop:{clock:44, frame:'mob', intent:'keep him alive: they come up beside him', look:[0, 1.6, 12], spawns:[{type:'lamplighter', at:ESCORT_PATH[0], path:ESCORT_PATH, delay:0, escort:true, safe:true}, {type:'hollow', prey:true, at:[-1.5, RISE, 20], delay:2, count:2, stagger:3, spread:[3, 0, 1]}, {type:'hollow', prey:true, at:[0, RISE, 20], delay:14}, {type:'hollow', at:[0, 0, 16], delay:9, count:2, stagger:1, spread:[2, 0, 0]}]}},
    {len:20, turn:-12, climb:-1},
    // 4 a dry platform, a man with his back to you: wait for the draw, then shoot first
    {len:22, turn:18, climb:-1.5, stop:{clock:32, frame:'front', intent:'learn the Duelist: wait for the draw, shoot first', look:[0, 1.6, 8], spawns:[{type:'duelist', at:[0, 0, 5.5], delay:1, tell:2.2}, {type:'duelist', at:[0, 0, 5.5], delay:9, tell:1.6}]}},
    {len:18, turn:-24, climb:-1},
    // 5 chalk marks on the wall, still wet: calm, the lever rifle (find)
    {len:28, turn:20, climb:-6, stop:{clock:6, frame:'side', intent:'calm: seven strokes and a line through them; the lever rifle lies here', look:[-4, 1.6, 8], dress:[{model:'chalk_wall', at:[1.8, 0, 8], yaw:0}], spawns:[]}},
    {len:22, turn:-16, climb:-1.5},
    // 6 a straight gallery 30 m long: far targets in a line, worth heads
    {len:26, turn:10, climb:-1, stop:{clock:40, frame:'far', intent:'use the rifle: far targets in a line, slow, worth heads', look:[0, 1.4, 22], chase:{count:2, gap:2}, spawns:[{type:'hollow', at:[0, 0, 26], delay:1, count:3, stagger:2, spread:[3, 0, 0]}, {type:'wailer', at:[0, -0.5, 24], delay:6}, {type:'hollow', at:[0, 0, 26], delay:12, count:3, stagger:1.5, spread:[3, 0, 0]}]}},
    {len:19, turn:-18, climb:-1},
    // 7 scare: the water climbs over the cart's lip and stops, perfectly still (waterRise: C2b)
    {len:23, turn:16, climb:-1.5, stop:{clock:6, frame:'down', intent:'scare: the water climbs over the rail and stops; nothing attacks', look:[0, -0.5, 4], waterRise:{from:2, to:5, height:1.1, face:[1.6, 2.4]}, spawns:[]}},
    // the Pursuer ride (C3): two old segments joined, 110 m
    {len:110, turn:-22, climb:-1},
    // 8 a sluice gate drops behind the cart: blows on the iron, then none
    {len:25, turn:12, climb:-1, stop:{pursuer:{}, gate:true, clock:6, frame:'back', intent:'breathe: the gate drops behind and holds', look:[0, 1.4, -12], dress:[{model:'iron_gate', at:[0, 0, 4], yaw:0}], spawns:[]}},
    {len:22, turn:-10, climb:-1},
    // 9 a ventilation shaft: the light is the weapon
    {len:30, turn:-10, climb:-1, stop:{clock:36, frame:'front', intent:'the grey light is the weapon: keep Shades in it; a Snuffer wants yours', look:[0, 1.6, 14], spawns:[{type:'shade', at:[0, 0, 16], delay:1, count:2, stagger:2, spread:[2.5, 0, 0]}, {type:'snuffer', at:[0, 0, 18], delay:10}, {type:'shade', at:[1, 0, 16], delay:16}], events:[{kind:'lamp', at:[1, 3.0, 11], delay:0, tell:0, radius:5}]}},
    {len:21, turn:14, climb:-1.5},
    // 10 flooded stables: they come from the stalls in pairs, a Grabber while you look away
    {len:24, turn:-16, climb:-1, stop:{clock:40, frame:'mob', intent:'pairs from the stalls, left, right, left; a Grabber behind you', look:[0, 1.6, 10], chase:{count:3}, dress:[{model:'stall', at:[-3.3, 0, 7], yaw:90}, {model:'stall', at:[3.3, 0, 7], yaw:-90}, {model:'stall', at:[-3.3, 0, 10], yaw:90}], spawns:[{type:'hollow', at:[-3, 0, 14], delay:1, count:2, stagger:1, spread:[0, 0, 2]}, {type:'hollow', at:[3, 0, 14], delay:6, count:2, stagger:1, spread:[0, 0, 2]}, {type:'hollow', at:[-3, 0, 14], delay:11, count:2, stagger:1, spread:[0, 0, 2]}, {type:'grabber', at:[1.25, -0.2, 2.1], delay:13}], events:[{kind:'barrel', at:[1.3, 0.52, 8], delay:0, tell:0, radius:3.5}]}},
    {len:20, turn:12, climb:-1},
    // 11 the bottom sluice: three waves, each rising closer than the last
    {len:30, turn:-10, climb:-1, stop:{clock:60, frame:'mob', intent:'three waves, each rising closer than the last', look:[0, 2, 14], spawns:[{type:'hollow', at:[0, RISE, 14], delay:0, count:3, stagger:0.5, spread:[4, 0, 0]}, {type:'lurker', at:[-1.5, 3.8, 15], delay:7, count:2, stagger:2, spread:[5, 0, 0], crawl:true}, {type:'hollow', at:[-2.5, RISE, 10], delay:14, count:4, stagger:0.6, spread:[5, 0, 0]}, {type:'foreman', at:[0, 0, 20], delay:20}, {type:'sprinter', at:[0, 0, 24], delay:30, count:2, stagger:3}, {type:'hollow', at:[-2, RISE, 7], delay:34, count:3, stagger:0.5, spread:[4, 0, 0]}]}},
    { len: 36, turn: 8, climb: 0 }, // tail: scenery behind the last stop, no void
  ],
};
