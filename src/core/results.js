// What the results page says about skill (P7b, J5). Pure.
import { onRoute, routeSecrets } from './game.js';
const LETTERS = ['S', 'A', 'B', 'C', 'D'];
const TIERS = [60000, 40000, 25000, 12000]; // S, A, B, C
const SCALE = 1.4; // claude: chapters score 45-80k; S needs a near-perfect run
const need = (i) => Math.ceil(TIERS[i] * SCALE);
const figures = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

/** The letter the score earns; each continue costs one. */
export function rankForScore(score, continues = 0) {
  let i = TIERS.findIndex((_, t) => score >= need(t));
  if (i < 0) i = LETTERS.length - 1;
  return LETTERS[Math.min(LETTERS.length - 1, i + continues)];
}

/** One line: what stands between this run and the next letter. */
export function nextRankLine(score, continues = 0, hits = 0) {
  const at = LETTERS.indexOf(rankWithHits(rankForScore(score, continues), continues, hits));
  if (at === 0) return 'No rank is higher';
  const next = at - 1, clean = continues === 0 && hits <= 2;
  if (next === 0) {
    const short = continues === 0 && score < need(0) ? need(0) - score : 0;
    if (clean) return `S needs ${figures(short)} more`;
    return short ? `S needs ${figures(short)} more, 2 hits or fewer and no death` : 'S needs 2 hits or fewer and no death';
  }
  const tier = next - continues; // the score's own letter must be this high
  if (tier < 0) return `${LETTERS[next]} needs no more than ${next} death${next === 1 ? '' : 's'}`;
  return `${LETTERS[next]} needs ${figures(need(tier) - score)} more`;
}

/** The run as a rail: one sleeper per fought stop on the way taken, each secret on the ride that leads to it. */
export function railModel(level, route, grades = [], done = []) {
  if (!level?.stops?.length) return grades.slice(-30).map((grade) => ({ grade, secrets: [] }));
  const at = level.stops.map((s, i) => ({ s, i })).filter(({ s }) => !s.pass && onRoute(level, s.u, route));
  const rail = at.map((_, n) => ({ grade: grades[n] || null, secrets: [] }));
  for (const x of routeSecrets(level, route)) {
    const n = at.findIndex(({ i }) => i >= x.ride);
    rail[n < 0 ? rail.length - 1 : n]?.secrets.push({ id: x.id, found: done.includes(x.id) });
  }
  return rail.slice(-30);
}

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
