// What the results page says about skill (P7b). Pure.
const LETTERS = ['S', 'A', 'B', 'C', 'D'];

/** Score rank, but S needs no death and at most 2 hits; otherwise A at best. */
export function rankWithHits(scoreRank, continues, hits) {
  let i = LETTERS.indexOf(scoreRank); if (i < 0) i = LETTERS.length - 1;
  if (i === 0 && (continues > 0 || hits > 2)) i = 1;
  return LETTERS[i];
}

/** Numbers for the page, with the best so far (lower hits is better, higher streak is better). */
export function skillRows(game, continues, saved = {}) {
  const hits = game?.streak?.hits || 0, run = game?.streak?.best || 0;
  const bh = saved.hits, br = saved.streak;
  return [
    { label: 'Hits taken', value: String(hits), best: bh === undefined ? null : String(Math.min(bh, hits)), big: true },
    { label: 'Longest untouched run', value: String(run), best: br === undefined ? null : String(Math.max(br, run)) },
    { label: 'Deaths', value: String(continues || 0), best: null },
  ];
}
export const sealed = (game) => (game?.streak?.hits || 0) === 0 && !(game?.continues > 0);

/** Zoom that brings a page `need` px tall into a screen `have` px tall. */
export const fitZoom = (zoom, need, have) => (need > have ? (zoom * have) / need : zoom);

const CAUSE = { grabber: 'The Grabber. Shoot its head while it holds on.', hollow: 'A Hollow. Shoot it in its wind-up, or duck.', lurker: 'A Lurker. Shoot it in its wind-up.', shade: 'A Shade. Shine your lamp on it, then shoot.', sprinter: 'A Sprinter. Shoot it before its leap.', foreman: 'The Foreman. Break his lamp first.', barricade: 'The barricade. Duck, or shoot it down.', beam: 'The beam. Duck when it warns.', boss: 'The Wick-Mother. Hit her weak points when they open.' };
/** One line: what did it and what beats it. */
export function deathLine(by, type) {
  const k = String(type || by || '').split('-')[0].toLowerCase();
  return CAUSE[k] || CAUSE[Object.keys(CAUSE).find((c) => String(by || '').toLowerCase().includes(c))] || 'The dark. Keep the lantern lit: shoot heads, duck the tells.';
}
