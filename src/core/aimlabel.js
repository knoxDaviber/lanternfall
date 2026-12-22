// B4: what the crosshair is on, in one short word, and what an oil drop shows. Pure: no three, no DOM.
import { DROP_LIFE } from './projectiles.js';

const PIECE = { rope: 'ROPE', barrel: 'BARREL', lamp: 'LAMP', barricade: 'BARRICADE', falling: 'ROCK', bell: 'BELL' };
const COUNT = { sign: 'SIGN', draw: 'TARGET', grab: 'HAND', rescue: 'ROPE', lever: 'LEVER' };
const GUN = { scattergun: 'SHOTGUN', lever: 'RIFLE' };
const byId = (list, id) => (list || []).find((x) => x.id === id);

function projectile(p) {
  if (!p) return '';
  if (p.kind !== 'drop') return 'SPIT';
  if (p.crate) return GUN[p.crate];
  if (p.item === 'find') return 'SECRET';
  return `OIL +${p.size}`;
}
const WORDS = {
  projectile: (h, g) => projectile(byId(g.projectiles, h.id)),
  brazier: (h) => (h.id === '__cavern_lamp' ? 'LAMP' : 'BRAZIER'),
  piece: (h, g) => PIECE[byId(g.pieces, h.id)?.kind],
  countdown: (h, g) => COUNT[byId(g.counts, h.id)?.kind],
  brake: () => 'BRAKE',
  switch: (h, g) => (g.route === 'side' ? '' : 'LOW STREET'),
};
const FOES = new Set(['enemy', 'heart', 'pursuer']);

/** The hit under the aim -> { enemy, word }, or null for nothing to shoot. An enemy gets the ring and no word. */
export function aimLabel(hit, game) {
  if (!hit) return null;
  if (FOES.has(hit.kind)) return { enemy: true, word: '' };
  return { enemy: false, word: WORDS[hit.kind]?.(hit, game) || '' };
}

/** Drops the player must have collected before the words at a drop stop. */
export const DROP_WORDS_SHOTS = 3;
export const showDropWords = (shot) => (shot || 0) < DROP_WORDS_SHOTS;
export const countDropShot = (shot) => Math.min(DROP_WORDS_SHOTS, (shot || 0) + 1);

/** The oil drops to mark: { id, pos, amount, left: 1 (new) .. 0 (gone) }. */
export const dropMarks = (projectiles) => (projectiles || [])
  .filter((p) => p.kind === 'drop' && p.item === 'oil' && p.alive)
  .map((p) => ({ id: p.id, pos: p.pos, amount: p.size, left: Math.max(0, 1 - p.t / DROP_LIFE) }));
