// C4b: what the Wick-Mother's wax looks like. Pure: hearts (with hp) and whether her chest is open in, a look out.
//   chest 0 shut .. 1 open (the wax plates slide apart while the window is open)
//   runs  0..3 hearts broken: wax runs off a shoulder (1), then both (2), the rest (3)
//   face  'void' (the dark slot), 'calm' (a woman's face under the wax, from two broken hearts)
//   wax   0..1 how much wax is left on the chest plates
export function bossLook(hearts, open) {
  const broken = hearts.filter((h) => h.hp <= 0).length;
  return {
    chest: open ? 1 : 0,
    runs: broken,
    face: broken >= 2 ? 'calm' : 'void',
    wax: [1, 0.75, 0.45, 0][Math.min(3, broken)],
  };
}
