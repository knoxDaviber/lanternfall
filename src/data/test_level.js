export default {
  id: 'test', name: 'Test', outdoor: true, speed: 4,
  points: [[0, 0, 0], [0, 0, -20], [10, 0, -40], [10, 0, -70]],
  stops: [
    { u: 0.3, lookAt: [0, 1.5, -40], clock: 25, spawns: [
      { type: 'hollow', pos: [-3, 0, -35], delay: 0.5, count: 3, stagger: 1, spread: [3, 0, 0] },
      { type: 'wailer', pos: [4, 2, -38], delay: 2 },
      { type: 'moth', pos: [0, 3, -30], delay: 1, count: 4 } ],
      braziers: [{ id: 'b1', center: [3, 1, -30], radius: 5 }] },
    { u: 0.8, lookAt: [10, 1.5, -75], clock: 25, spawns: [
      { type: 'lurker', pos: [8, 0, -60], delay: 0, count: 2, spread: [4, 0, 0] },
      { type: 'hollow', pos: [12, 0, -66], delay: 1, count: 4, stagger: 0.8, spread: [-2, 0, 0] },
      { type: 'lamplighter', pos: [4, 0, -62], path: [[4, 0, -62], [16, 0, -62]], delay: 0 } ] }
  ]
};
