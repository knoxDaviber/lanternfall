// J2: why the stop got its grade, three short lines from the stopGrade event.
export function tallyLines({ shots = 0, hits = 0, heads = 0, taken = 0 } = {}) {
  const accuracy = shots > 0 ? Math.min(100, Math.round((hits / shots) * 100)) : 100; // a pierce may hit more than it shoots
  return [`ACCURACY ${accuracy}%`, `HEADSHOTS ${heads}`, taken ? `HITS TAKEN ${taken}` : 'NOT TOUCHED'];
}
