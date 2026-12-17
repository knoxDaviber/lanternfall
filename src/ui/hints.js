// One-time contextual hints (each shown once per save), bottom centre, period voice.
import { LESSON_TEXT } from '../core/lessons.js';
import { padify } from '../play/gamepad.js';
const KEY = 'lanternfall.hints';
const TEXT = {
  ...LESSON_TEXT,
  shutter: 'Hold E to hood the lamp. In the black they lose you, until you must breathe.',
  empty: 'Hold Space or the right button to duck behind the cart and reload.',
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
  let armedFirst = false;

  // P6: "oil" lessons stay up while the thing is there to shoot (max 12 s), then go; they never queue behind other hints.
  let stuck = null, stuckT = 0;
  function stick(id, on) {
    if (stuck === id) {
      if (!on || performance.now() - stuckT > 12000) { stuck = null; el.classList.remove('on'); }
    } else if (on && !stuck && !seen.has(id)) {
      seen.add(id); localStorage.setItem(KEY, JSON.stringify([...seen]));
      stuck = id; stuckT = performance.now(); clearTimeout(timer); timer = 0; queue.length = 0;
      el.textContent = padify(TEXT[id]); el.classList.add('on');
    }
  }
  function show(id) {
    if (seen.has(id) || id === 'drop' || id === 'brazier') return;
    seen.add(id);
    if (id === 'beam' || id === 'spit') { // urgent: jumps the queue and replaces what is showing
      stuck = null; queue.length = 0; clearTimeout(timer);
      localStorage.setItem(KEY, JSON.stringify([...seen]));
      el.textContent = padify(TEXT[id]); el.classList.add('on');
      timer = setTimeout(() => { el.classList.remove('on'); timer = setTimeout(next, 500); }, 4200);
      return;
    }
    localStorage.setItem(KEY, JSON.stringify([...seen]));
    queue.push(padify(TEXT[id]));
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
      else if (ev.type === 'stopStart') { if (ev.boss) show('boss'); else armedFirst = true; } // 'first' waits until there is something to shoot
      else if (ev.type === 'spit') show('spit');
      else if (ev.type === 'caught') show(ev.kind === 'frozen' ? 'frozen' : 'seared');
      else if (ev.type === 'spawn' && ev.enemyType === 'lamplighter') show('ghost');
      else if (ev.type === 'spawn' && ev.enemyType === 'moth') show('moth');
      else if (ev.type === 'spawn' && ev.enemyType === 'foreman') show('foreman');
      else if (ev.type === 'spawn' && ev.enemyType === 'shade') show('shade');
    },
    update(game) {
      if (armedFirst && game.enemies.some((e) => e.alive)) { armedFirst = false; show('first'); }
      if (game.player.ammo === 0) show('empty');
      if (game.enemies.some((e) => e.alive) && game.player.dark > 0.25) show('shutter');
      const drop = game.projectiles.some((p) => p.kind === 'drop' && p.item === 'oil' && p.alive);
      stick('drop', drop);
      stick('brazier', game.phase === 'stop' && !!(game.braziers && game.braziers.length));
      if (game.player.oil > 0 && game.player.oil < 25) show('gutter');
      if (game.projectiles.some((p) => p.item === 'shells')) show('shells');
    },
    seen: (id) => seen.has(id),
    reset() { seen.clear(); localStorage.removeItem(KEY); },
  };
}
