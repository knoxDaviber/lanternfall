const CROSS_COLORS = Object.freeze(['#d9cfbf', '#ffae3b', '#7dff8a', '#5ad6ff']);

export { CROSS_COLORS };

export function crossColor(index) {
  return Number.isInteger(index) && index >= 0 && index < CROSS_COLORS.length
    ? CROSS_COLORS[index]
    : CROSS_COLORS[0];
}

const STD = { hit: '#f4ecdc', kill: '#ffae3b', head: '#ff4a32', blocked: '#8fa6c0', bad: '#ff4a32', miss: '#8d877d' };
const CB  = { hit: '#f4ecdc', kill: '#e69f00', head: '#56b4e9', blocked: '#cc79a7', bad: '#f0e442', miss: '#8d877d' };

export function toneColor(kind, palette = 0) {
  const t = palette === 1 ? CB : STD;
  return Object.hasOwn(t, kind) ? t[kind] : t.hit;
}

const SCALE = { hit: 1, kill: 1.5, head: 1.9, bad: 1.5, miss: 0.6, blocked: 1 };

export function markLook(kind, options = {}) {
  const { marks = 1, palette = 0 } = options ?? {};
  if (marks === 0) return null;
  const k = Object.hasOwn(SCALE, kind) ? kind : 'hit';
  const shape = k === 'blocked' ? 'x' : (marks === 2 ? 'ring' : 'ticks');
  return { shape, color: toneColor(k, palette), scale: SCALE[k] };
}
