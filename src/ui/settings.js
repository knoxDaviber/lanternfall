export const DEFAULTS = Object.freeze({
  volume: 0.7,
  music: 0.7,
  sfx: 1,
  hand: 0,
  shake: 1,
  grain: 1,
  easy: 0,
  quality: 2,
  sens: 1,
  turn: 1,
  invert: 0,
  uiScale: 1,
  calmFlash: 0,
  calmMotion: 0,
  cross: 0,
  crossColor: 0,
  marks: 1,
  numbers: 1,
  palette: 0,
});

export const SETTING_ROWS = Object.freeze([
  { label: 'Graphics', key: 'quality', opts: [['Low', 0], ['Medium', 1], ['High', 2]] },
  { label: 'Lamp', key: 'easy', opts: [['Steady', 1], ['Lamp-bearer', 0]] },
  { label: 'Volume', key: 'volume', range: [0, 1, 0.05] },
  { label: 'Music', key: 'music', range: [0, 1, 0.05] },
  { label: 'Effects', key: 'sfx', range: [0, 1, 0.05] },
  { label: 'Mouse speed', key: 'sens', opts: [['Slow', 0.6], ['Normal', 1], ['Quick', 1.5], ['Quickest', 2.2]] },
  { label: 'Invert up and down', key: 'invert', opts: [['Off', 0], ['On', 1]] },
  { label: 'View turn', key: 'turn', opts: [['Slight', 0.5], ['Normal', 1], ['Wide', 1.4]] },
  { label: 'Text and dials', key: 'uiScale', opts: [['Small', 0.85], ['Normal', 1], ['Large', 1.25]] },
  { label: 'Crosshair', key: 'cross', opts: [['Ring', 0], ['Dot', 1], ['Cross', 2]] },
  { label: 'Crosshair colour', key: 'crossColor', opts: [['Bone', 0], ['Amber', 1], ['Green', 2], ['Blue', 3]] },
  { label: 'Hit marks', key: 'marks', opts: [['Off', 0], ['Ticks', 1], ['Ring', 2]] },
  { label: 'Damage numbers', key: 'numbers', opts: [['Off', 0], ['On', 1]] },
  { label: 'Mark colours', key: 'palette', opts: [['Usual', 0], ['Colourblind', 1]] },
  { label: 'Lantern hand', key: 'hand', opts: [['Left', 0], ['Right', 1]] },
  { label: 'Screen shake', key: 'shake', opts: [['Off', 0], ['On', 1]] },
  { label: 'Camera motion', key: 'calmMotion', opts: [['Full', 0], ['Gentle', 1]] },
  { label: 'Flashes', key: 'calmFlash', opts: [['Full', 0], ['Soft', 1]] },
  { label: 'Film grain', key: 'grain', opts: [['Off', 0], ['On', 1]] },
]);

export function parseSettings(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULTS };
  }
  const out = {};
  for (const row of SETTING_ROWS) {
    const saved = parsed[row.key];
    if (row.range) out[row.key] = Number.isFinite(saved) ? Math.min(row.range[1], Math.max(row.range[0], saved)) : DEFAULTS[row.key];
    else out[row.key] = row.opts.some(([, v]) => v === saved) ? saved : DEFAULTS[row.key];
  }
  return out;
}

export function uiFactor(width, height, scale) {
  return Math.max(1, Math.min(2.4, height / 650, width / 1150)) * scale;
}

export function moveAim(at, dx, dy, opts, width, height) {
  const { sens, invert } = opts;
  const nx = at.x + dx * sens;
  const ny = at.y + (invert ? -dy : dy) * sens;
  return {
    x: Math.min(width, Math.max(0, nx)),
    y: Math.min(height, Math.max(0, ny)),
  };
}
