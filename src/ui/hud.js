// FILE: src/ui/hud.js
// Lanternfall HUD. Plain DOM, no framework. See docs/gfx.md and assets/STYLE.md.
import { createFlames } from './flames.js';
//
// ASSUMPTIONS (core/game.js is not in front of me; these readers are the only
// places the core is touched, so rename them there if the fields differ):
//   game.player.oil   -> lamp oil in ounces, 0..100
//   game.player.ammo  -> rounds loaded, 0..6
//   game.player.duck  -> 0..1
//   game.score        -> run score
//   game.combo        -> current multiplier, 1 when there is no combo
//   game.phase        -> 'stop' while a stop clock is running
//   game.director.timeLeft, game.level.stops[game.rider.stopIndex].clock
//   chapter.name      -> chapter title passed in by main.js

const OIL_MAX = 100;
const OIL_LOW = 25;
const ROUNDS = 6;
const CLOCK_PX = 60; // candle height in px at full timeLeft

function pad(n, width) {
  let s = String(Math.max(0, Math.floor(n || 0)));
  while (s.length < width) s = '0' + s;
  return s;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function make(parent, tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  parent.appendChild(n);
  return n;
}

export function createHud(root, onFlamesOut) {
  const hud = make(root, 'div', 'lf-hud lf-hud--off');
  hud.setAttribute('aria-hidden', 'true');

  // --- top left: chapter name -------------------------------------------
  const nameEl = make(hud, 'div', 'lf-chapter');
  make(hud, 'div', 'lf-menuhint', 'Esc: menu');

  // --- top centre: stop clock as a candle -------------------------------
  const clockEl = make(hud, 'div', 'lf-clock');
  clockEl.hidden = true;
  const candle = make(clockEl, 'div', 'lf-candle');
  const flame = make(candle, 'div', 'lf-candle-flame');
  const stick = make(candle, 'div', 'lf-candle-stick');
  flame.style.bottom = CLOCK_PX + 'px';
  const secsEl = make(clockEl, 'div', 'lf-clock-secs');

  // --- top right: score + combo -----------------------------------------
  const scoreBox = make(hud, 'div', 'lf-score');
  const scoreEl = make(scoreBox, 'div', 'lf-score-no', 'No. 0000000');
  const comboEl = make(scoreBox, 'div', 'lf-combo');
  comboEl.hidden = true;
  const wickEl = make(scoreBox, 'div', 'lf-wicks');
  wickEl.style.cssText = 'text-align:right;letter-spacing:3px;color:#ffd08a;text-shadow:0 0 6px #ffb040;font-size:14px;min-height:16px';

  // --- bottom left: oil column ------------------------------------------
  const oilBox = make(hud, 'div', 'lf-oil');
  const tube = make(oilBox, 'div', 'lf-oil-tube');
  const fill = make(tube, 'div', 'lf-oil-fill');
  fill.style.height = '0%';
  const oilMeta = make(oilBox, 'div', 'lf-oil-meta');
  make(oilMeta, 'div', 'lf-oil-label', 'OIL');
  const ozEl = make(oilMeta, 'div', 'lf-oil-oz', '0 oz');
  const pops = make(oilBox, 'div', 'lf-oil-pops');

  // --- bottom right: brass rounds ---------------------------------------
  const ammoBox = make(hud, 'div', 'lf-ammo');
  const gunEl = make(ammoBox, 'div', 'lf-gun', 'Revolver'); // B3: the one gun in the hand
  const roundsRow = make(ammoBox, 'div', 'lf-rounds');
  const rounds = [];
  for (let i = 0; i < ROUNDS; i++) rounds.push(make(roundsRow, 'div', 'lf-round'));
  const reloadEl = make(ammoBox, 'div', 'lf-reload', 'Duck to reload.');
  reloadEl.hidden = true;

  // --- centre banners ----------------------------------------------------
  const banner = make(hud, 'div', 'lf-banner');
  const bannerMain = make(banner, 'div', 'lf-banner-main');
  const bannerSub = make(banner, 'div', 'lf-banner-sub');
  bannerSub.hidden = true;
  const headMark = make(hud, 'div', 'lf-head', 'head');

  // --- crosshair ---------------------------------------------------------
  const cross = make(root, 'div', 'lf-cross');
  make(cross, 'div', 'lf-cross-ring');
  make(cross, 'div', 'lf-cross-dot');
  cross.hidden = true;
  const flames = createFlames(cross, onFlamesOut); // J1: the streak

  // --- state -------------------------------------------------------------
  const cache = {
    chapter: null, oil: -1, ammo: -1, score: -1, combo: -1,
    stop: null, secs: -1, h: -1, dim: null
  };
  let visible = false;
  let mx = -100, my = -100, cx = -100, cy = -100;
  let bannerOut = 0, bannerClear = 0, headTimer = 0;

  function placeCross() {
    if (cx === mx && cy === my) return;
    cx = mx; cy = my;
    cross.style.transform = 'translate(' + cx + 'px,' + cy + 'px) translate(-50%,-50%)';
  }

  function onMove(e) {
    if (document.pointerLockElement) return; // locked: main.js drives the crosshair through aim()
    aim(e.clientX, e.clientY);
  }
  function aim(x, y) {
    mx = x; my = y;
    if (visible) placeCross();
  }
  window.addEventListener('mousemove', onMove, { passive: true });

  // --- banners -----------------------------------------------------------
  function clearBanner() {
    clearTimeout(bannerOut);
    clearTimeout(bannerClear);
    banner.className = 'lf-banner';
    bannerMain.textContent = '';
    bannerSub.textContent = '';
    bannerSub.hidden = true;
  }

  function banner_(main, sub, ms, cls) {
    clearTimeout(bannerOut);
    clearTimeout(bannerClear);
    banner.className = 'lf-banner' + (cls ? ' ' + cls : '');
    bannerMain.textContent = main;
    if (sub) { bannerSub.textContent = sub; bannerSub.hidden = false; }
    else { bannerSub.textContent = ''; bannerSub.hidden = true; }
    void banner.offsetWidth; // restart the opacity transition
    banner.classList.add('on');
    const hold = Math.max(0, ms - 400);
    bannerOut = setTimeout(function () {
      banner.classList.remove('on');
      bannerClear = setTimeout(clearBanner, 420);
    }, hold);
  }

  function oilPop(amount) {
    const n = document.createElement('div');
    n.className = 'lf-oil-pop';
    n.textContent = '+' + Math.round(amount || 0);
    oilBox.classList.remove('lf-oil--bump'); void oilBox.offsetWidth; oilBox.classList.add('lf-oil--bump');
    pops.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 1100);
  }

  // --- public ------------------------------------------------------------
  function onEvent(ev, game) {
    if (!ev) return;
    switch (ev.type) {
      case 'stopStart':
        banner_('ENGAGE', ev.boss ? null : 'The way is barred. Clear it to ride on.', ev.boss ? 1200 : 2400, 'lf-banner--engage');
        break;
      case 'stopClear': {
        const t = Math.max(0, Math.round(ev.timeLeft || 0));
        banner_('CLEAR', t + ' s to spare.', 1200, 'lf-banner--clear');
        break;
      }
      case 'timeout':
        banner_('The dark follows.', null, 2000, 'lf-banner--danger');
        break;
      case 'playerDead':
        clearBanner(); // screens handle death
        break;
      case 'killed':
        if (ev.headshot) {
          clearTimeout(headTimer);
          headMark.classList.add('on');
          headTimer = setTimeout(function () { headMark.classList.remove('on'); }, 400);
        }
        break;
      case 'oil':
        oilPop(ev.amount);
        break;
      default:
        break;
    }
  }

  function update(game, chapter) {
    if (!game) return;
    const p = game.player || {};

    const cname = (chapter && (chapter.name || chapter.title)) || '';
    if (cname !== cache.chapter) {
      cache.chapter = cname;
      nameEl.textContent = cname;
    }

    const snuffed = !!p.snuffed; // snuffed lantern: the oil column greys while it lasts
    if (snuffed !== cache.snuffed) { cache.snuffed = snuffed; tube.style.filter = snuffed ? 'grayscale(1) brightness(.6)' : ''; }
    const oil = Math.round(Math.max(0, Math.min(OIL_MAX, p.oil || 0)));
    if (oil !== cache.oil) {
      cache.oil = oil;
      fill.style.height = (oil / OIL_MAX * 100) + '%';
      ozEl.textContent = oil + ' oz';
      tube.classList.toggle('lf-oil-tube--low', oil < OIL_LOW);
    }

    const ammo = Math.max(0, Math.min(ROUNDS, Math.floor(p.ammo || 0)));
    if (ammo !== cache.ammo) {
      cache.ammo = ammo;
      for (let i = 0; i < ROUNDS; i++) rounds[i].classList.toggle('lf-round--spent', i >= ammo);
      reloadEl.hidden = ammo !== 0 || cache.long;
    }
    const long = p.weapon === 'scattergun' || p.weapon === 'lever';
    const left = !long ? 0 : p.weapon === 'lever' ? p.lever || 0 : p.buck || 0;
    const gun = !long ? 'Revolver' : (p.weapon === 'lever' ? 'Rifle \u00b7 ' : 'Shotgun \u00b7 ') + left;
    if (gun !== cache.gun) {
      cache.gun = gun; cache.long = long;
      gunEl.textContent = gun;
      gunEl.classList.toggle('lf-gun--long', long);
      roundsRow.style.display = long ? 'none' : '';
      reloadEl.hidden = long || ammo !== 0;
    }

    const score = Math.max(0, Math.floor(game.score.score || 0));
    if (score !== cache.score) {
      cache.score = score;
      scoreEl.textContent = 'No. ' + pad(score, 7);
    }

    { const w = game.streak ? game.streak.wicks : 0; if (w !== cache.wicks) { cache.wicks = w; wickEl.textContent = w ? '\u2503'.repeat(Math.min(w, 12)) + ' \u00d7' + (1 + w / 10).toFixed(1) : ''; wickEl.title = 'Untouched stops in a row'; } }
    flames.update(game.score);
    const combo = Math.max(1, Math.floor(game.score.combo || 1));
    if (combo !== cache.combo) {
      cache.combo = combo;
      comboEl.hidden = combo <= 1;
      comboEl.textContent = '\u00d7' + combo;
    }

    const stop = game.phase === 'stop' && !game.boss; // claude: no candle clock during the boss
    if (stop !== cache.stop) {
      cache.stop = stop;
      clockEl.hidden = !stop;
    }
    if (stop) {
      const level = game.level;
      const rider = game.rider || {};
      const st = level && level.stops ? level.stops[rider.stopIndex || 0] : null;
      const clock = st && st.clock ? st.clock : 1;
      const left = Math.max(0, (game.director && game.director.timeLeft) || 0);
      const secs = Math.ceil(left);
      if (secs !== cache.secs) {
        cache.secs = secs;
        secsEl.textContent = secs + ' s';
      }
      const h = Math.round(clamp01(left / clock) * CLOCK_PX * 2) / 2;
      if (h !== cache.h) {
        cache.h = h;
        stick.style.height = h + 'px';
        flame.style.bottom = h + 'px';
      }
    }

    const dim = ammo === 0 || (p.duck || 0) > 0.5;
    if (dim !== cache.dim) {
      cache.dim = dim;
      cross.classList.toggle('lf-cross--dim', dim);
    }
  }

  function show(on) {
    visible = !!on;
    hud.classList.toggle('lf-hud--off', !visible);
    cross.hidden = !visible;
    document.body.style.cursor = visible ? 'none' : '';
    if (visible) placeCross();
  }

  show(false);

  // B10: the gauge swells with the big line; bump() is the single jolt of the first hit
  function life(on, soft) { oilBox.classList.toggle('lf-oil--life', !!on && !soft); oilBox.classList.toggle('lf-oil--still', !!on && !!soft); } // soft flashes: swollen but steady
  function bump() { oilBox.classList.remove('lf-oil--bump'); void oilBox.offsetWidth; oilBox.classList.add('lf-oil--bump'); }

  return { update: update, onEvent: onEvent, show: show, aim: aim, life: life, bump: bump };
}

export default createHud;