// One-time contextual hints (each shown once per save), bottom centre, period voice.
const KEY = 'lanternfall.hints';
const TEXT = {
  beam: 'Low timbers. Duck under them.',
  shutter: 'Hold E to hood the lamp. In the black they lose you, until you must breathe.',
  first: 'Stop them before they reach the cart. The head is quickest.',
  drop: 'They carry oil. Shoot the drop and the lamp drinks it.',
  empty: 'Hold Space or the right button to duck behind the cart and reload.',
  brazier: 'Put a shot in the brazier. Fire keeps them slow.',
  ghost: 'The lamplighters are not Hollow. Hold your fire.',
  gutter: 'The lamp is guttering. In the dark they run.',
  spit: 'Shoot the black spit out of the air.',
  moth: 'Moths eat the light. Flare the lamp with Q.',
  foreman: 'The foreman carries a lamp of his own. Break it and he will come for you.',
  boss: 'She is lit from within. Light her hearts and shoot.',
  shells: 'A tin of buckshot. Shoot it, and the next eight shots spread.',
  shade: 'Shades cannot be hurt in the dark. Keep them in the light, then shoot.',
  seared: 'Your light burns them. Where it smokes, it is slow.',
  frozen: 'The light has it fast. Shoot now.',
};

export function createHints(root) {
  const seen = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  const el = document.createElement('div');
  el.className = 'lf-hint';
  root.appendChild(el);
  let timer = 0;
  const queue = [];

  function show(id) {
    if (seen.has(id)) return;
    seen.add(id);
    localStorage.setItem(KEY, JSON.stringify([...seen]));
    queue.push(TEXT[id]);
    if (!timer) next();
  }
  function next() {
    const t = queue.shift();
    if (!t) { timer = 0; el.classList.remove('on'); return; }
    el.textContent = t;
    el.classList.add('on');
    timer = setTimeout(() => { el.classList.remove('on'); timer = setTimeout(next, 500); }, 4200);
  }

  return {
    onEvent(ev) {
      if (ev.type === 'beamWarn') show('beam');
      else if (ev.type === 'stopStart') show(ev.boss ? 'boss' : 'first');
      else if (ev.type === 'killed' && ev.drop) show('drop');
      else if (ev.type === 'spit') show('spit');
      else if (ev.type === 'caught') show(ev.kind === 'frozen' ? 'frozen' : 'seared');
      else if (ev.type === 'spawn' && ev.enemyType === 'lamplighter') show('ghost');
      else if (ev.type === 'spawn' && ev.enemyType === 'moth') show('moth');
      else if (ev.type === 'spawn' && ev.enemyType === 'foreman') show('foreman');
      else if (ev.type === 'spawn' && ev.enemyType === 'shade') show('shade');
    },
    update(game) {
      if (game.player.ammo === 0) show('empty');
      if (game.enemies.some((e) => e.alive) && game.player.dark > 0.25) show('shutter');
      if (game.phase === 'stop' && game.braziers && game.braziers.length) show('brazier');
      if (game.player.oil > 0 && game.player.oil < 25) show('gutter');
      if (game.projectiles.some((p) => p.item === 'shells')) show('shells');
    },
    reset() { seen.clear(); localStorage.removeItem(KEY); },
  };
}
