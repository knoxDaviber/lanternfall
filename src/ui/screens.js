import { SETTING_ROWS } from './settings.js';
/**
 * LANTERNFALL — src/ui/screens.js
 *
 * Plain DOM, no framework. One layer element is created once and reused; its
 * content is swapped per screen and it fades in by toggling `lf-scr-layer--on`.
 * Every listener bound while a screen is up is tracked and removed on the next
 * swap or on hideAll(), so nothing leaks.
 *
 * ---------------------------------------------------------------------------
 * CLASSES USED (for the CSS author). All prefixed `lf-scr`.
 * ---------------------------------------------------------------------------
 * lf-scr-layer            The reused full-screen layer: position fixed, inset 0,
 *                         pointer-events none, opacity 0, visibility hidden,
 *                         near-black paper (#05070a) with the SVG grain overlay.
 * lf-scr-layer--on        Shown state: opacity 1, visibility visible,
 *                         pointer-events auto. This is the fade-in toggle.
 * lf-scr-page             Left-aligned ledger column inside the layer; max-width,
 *                         generous top padding, no centring, no card, no radius.
 * lf-scr-title-wrap       position:relative wrapper holding the title and its ghost.
 * lf-scr-title            h1, blackletter (UnifrakturMaguntia), bone #d9cfbf,
 *                         letterpress 1px shadow, no pure white.
 * lf-scr-title-ghost      Absolutely positioned duplicate of the title in oxblood
 *                         #7a1712, offset 2px right / 1px down, behind the real one,
 *                         aria-hidden, pointer-events none.
 * lf-scr-kicker           Small-caps line under the title (IM Fell English SC).
 * lf-scr-rule             Hand-ruled line: 1px tall, bone at 40% opacity, full column width.
 * lf-scr-notice           Italic notice block (IM Fell English italic), bone at ~85%.
 * lf-scr-notice-line      One line of the notice; block level, tight leading.
 * lf-scr-menu             Vertical list of plain text links; no bullets, no boxes.
 * lf-scr-link             Plain text link: bone, no underline at rest, amber #ffae3b
 *                         underline on hover and on :focus-visible; cursor pointer.
 * lf-scr-controls         Small-caps controls note, bone at ~55%, letter-spaced.
 * lf-scr-heading          Screen heading in blackletter, bone (Paused. / results title).
 * lf-scr-heading--danger  Oxblood #7a1712 variant of the heading (death screen).
 * lf-scr-table            Ledger table: collapsed borders, thin 1px rules at bone 40%.
 * lf-scr-th               Table header cell: small caps, bone at 55%, left aligned,
 *                         no background fill.
 * lf-scr-td               Table body cell: body serif, bone, vertical padding.
 * lf-scr-td--no           Narrow first column (chapter number), ledger digits.
 * lf-scr-td--name         Chapter name cell.
 * lf-scr-td--best         Right-aligned best-score column, amber digits.
 * lf-scr-tr               Table row.
 * lf-scr-tr--head         Header row; heavier bottom rule.
 * lf-scr-tr--click        Clickable chapter row: cursor pointer, hover tints the row
 *                         to a faint amber wash (flat, no shadow, no radius).
 * lf-scr-tr--sealed       Locked chapter row: dimmed to ~35% opacity, not clickable.
 * lf-scr-sub              Italic chapter subtitle under the name, bone at 60%.
 * lf-scr-ledger           Wrapper for a stack of ledger lines (score/accuracy/oil).
 * lf-scr-row              One ledger line: label left, value right, dotted 1px leader
 *                         between them, thin rule under.
 * lf-scr-row-label        Small-caps label, bone at 60%.
 * lf-scr-row-value        Value in amber #ffae3b, ledger digits, tabular numerals.
 * lf-scr-rank-wrap        Block holding the rank letter and its small-caps label.
 * lf-scr-rank             Very large blackletter rank letter, amber, letterpress shadow.
 * lf-scr-rank-label       Small-caps "Rank" beside or under the letter.
 * lf-scr-note             Small italic note under a link (death screen), bone at 55%.
 * lf-scr-close            Closing statement line, blackletter or italic, bone at 70%.
 * lf-scr-foot             Row of trailing links at the bottom of a screen.
 * ---------------------------------------------------------------------------
 * Assumptions (flagged, not invented):
 *  - handlers.getSave().unlocked is a count of unlocked chapters, so a row at
 *    index i is sealed when i >= unlocked.
 *  - game.player may be absent on some screens; oil then reads as "·".
 *  - Accuracy is shown as a whole percentage; with no shots fired it reads "·".
 *  - Rank thresholds are the sheet values scaled by 0.25 (a chapter is a quarter).
 */


const NOTICE_LINES = [
  'The lamp in No. 4 shaft is out.',
  'No man is to go below without oil.',
  'Those who went below have not come up.',
];

import { padify, device } from '../play/gamepad.js';
import { clickOn, newScreen } from './clickon.js';
import { flame } from './flame.js';
const CONTROLS_NOTE =
  'Mouse to aim · Left click to fire · Hold Space or right mouse to duck and reload · ' +
  'Q to flare the lamp · Hold E to shutter it · Esc to pause';

/* --- tiny DOM helpers ---------------------------------------------------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function pad7(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return String(n).padStart(7, '0');
}

function accuracyText(score) {
  const shots = Number(score && score.shots) || 0;
  const hits = Number(score && score.hits) || 0;
  if (shots <= 0) return '·';
  return Math.round((hits / shots) * 100) + ' %';
}

function oilText(game) {
  const player = game && game.player;
  if (!player || typeof player.oil !== 'number') return '·';
  return Math.max(0, Math.round(player.oil)) + ' oz';
}

const LETTERS = ['S', 'A', 'B', 'C', 'D'];
export function rankFor(score, continues = 0) {
  return rankForScore(Number(typeof score === 'number' ? score : score && score.score) || 0, continues);
}

import { rankWithHits, skillRows, sealed as sealedRun, deathLine, fitZoom, rankForScore, nextRankLine, railModel } from '../core/results.js';
import { routeSecrets } from '../core/game.js';

/* --- factory ------------------------------------------------------------- */

export function createScreens(root, handlers) {
  const h = handlers || {};
  const chapters = (h.chapters || []).slice();

  let layer = null;
  let current = null;
  let disposers = [];

  function ensureLayer() {
    if (layer) return layer;
    const node = el('div', 'lf-scr-layer');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    // The stylesheet owns pointer-events; inline as a belt-and-braces so a
    // hidden layer never eats clicks over the canvas.
    node.style.pointerEvents = 'none';
    (root || document.body).appendChild(node);
    layer = node;
    return layer;
  }

  function bind(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    disposers.push(() => target.removeEventListener(type, fn, opts));
  }

  function teardown() {
    for (const dispose of disposers) dispose();
    disposers = [];
  }

  function link(label, className, onClick) {
    const a = el('a', className ? 'lf-scr-link ' + className : 'lf-scr-link', label);
    a.setAttribute('href', '#');
    bind(a, 'click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return a;
  }

  function ledgerRow(label, value) {
    const row = el('div', 'lf-scr-row');
    row.appendChild(el('span', 'lf-scr-row-label', label));
    row.appendChild(el('span', 'lf-scr-row-value', value));
    return row;
  }

  function heading(text, danger) {
    return el('h2', 'lf-scr-heading' + (danger ? ' lf-scr-heading--danger' : ''), text);
  }

  function menu() {
    return el('nav', 'lf-scr-menu');
  }

  // B2: the main line of the screen that is up, and what has been pressed on it
  let on = null; // { screen, state, go }
  const now = () => performance.now() / 1000;
  const targetOf = (e) => (!e.target?.closest ? 'page' : e.target.closest('.lf-scr-go') ? 'go' : e.target.closest('a, button, input, .lf-scr-sound') ? 'other' : 'page');
  function press(ev, event) {
    if (!on) return;
    const r = clickOn(on.screen, on.state, { t: now(), ...ev });
    on.state = r.state;
    if (r.act === 'block' || r.act === 'queue' || (r.act === 'go' && ev.type === 'key')) { event?.preventDefault(); event?.stopPropagation(); }
    if (r.act === 'queue') h.onQueue?.(); // still inside the gesture
    if (r.act === 'go' && on.go) on.go.click(); // a real click on the line: same sound, same handler
  }
  if (typeof addEventListener === 'function') {
    addEventListener('pointerdown', (e) => { if (e.button === 0) press({ type: 'down', target: targetOf(e) }, e); }, true);
    addEventListener('click', (e) => {
      const target = targetOf(e);
      if (target !== 'page' && (!e.isTrusted || e.detail === 0)) return; // Enter on a link (keydown already judged it), our own .click()
      press({ type: 'click', target }, e);
    }, true);
    addEventListener('keydown', (e) => press({ type: 'key', key: e.code, repeat: e.repeat, target: targetOf(e) }, e), true);
  }

  // The large line, at the same place on the notice, death and results screens.
  function goLine(host, screen, label, onClick, ready = true) {
    const foot = el('div', 'lf-clickon');
    const go = link(label, 'lf-scr-go', () => { if (on?.state.ready) onClick(); });
    foot.appendChild(go);
    host.appendChild(foot);
    on = { screen, state: newScreen(now(), ready), go };
    return { foot, go };
  }

  function present(name, build) {
    const host = ensureLayer();
    teardown();
    host.textContent = '';
    current = name;
    on = null;
    // a screen with buttons needs the real cursor: drop pointer lock and the HUD's cursor:none
    document.exitPointerLock?.();
    document.body.style.cursor = '';
    host.dataset.screen = name; // claude: lets the title show the town behind it

    const page = el('div', 'lf-scr-page');
    host.appendChild(page);
    build(page, host);

    host.classList.remove('lf-scr-layer--on');
    void host.offsetWidth; // force reflow so the fade-in transition re-runs
    host.classList.add('lf-scr-layer--on');
    host.style.pointerEvents = 'auto';

    // Land focus on the first link so Enter and Space work immediately.
    const first = host.querySelector('.lf-scr-go[href]') || page.querySelector('a[href]');
    if (first) {
      try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); }
    }
  }

  function hideAll() {
    teardown();
    current = null;
    on = null;
    if (!layer) return;
    const active = document.activeElement;
    if (active && layer.contains(active) && typeof active.blur === 'function') active.blur();
    layer.classList.remove('lf-scr-layer--on');
    layer.style.pointerEvents = 'none';
    layer.textContent = '';
  }

  /* --- title ------------------------------------------------------------ */

  function showTitle() {
    present('title', (page) => {
      const wrap = el('div', 'lf-scr-title-wrap');
      const ghost = el('span', 'lf-scr-title lf-scr-title-ghost', 'Lanternfall');
      ghost.setAttribute('aria-hidden', 'true');
      const title = el('h1', 'lf-scr-title', 'Lanternfall');
      wrap.appendChild(ghost);
      wrap.appendChild(title);
      page.appendChild(wrap);

      page.appendChild(el('p', 'lf-scr-kicker', 'Hollowmere Colliery · Notice to all workmen'));
      page.appendChild(el('div', 'lf-scr-rule'));

      const notice = el('div', 'lf-scr-notice');
      for (const line of NOTICE_LINES) {
        notice.appendChild(el('p', 'lf-scr-notice-line', line));
      }
      page.appendChild(notice);

      // small speaker button in the corner opens the sliders (Settings has the same rows)
      const st0 = typeof h.getSettings === 'function' ? h.getSettings() : {};
      const snd = el('div', 'lf-scr-sound');
      snd.style.cssText = 'position:absolute;top:1em;right:1em;text-align:right;z-index:5';
      const btn = el('button', 'lf-scr-sound-btn', '♪ Sound');
      btn.type = 'button';
      btn.setAttribute('aria-expanded', 'false');
      btn.style.cssText = 'background:none;border:1px solid #6b5a3c;color:#c9a96a;padding:.25em .7em;font:inherit;cursor:pointer;opacity:.8';
      const pop = el('div', 'lf-scr-sound-pop');
      pop.style.cssText = 'display:none;margin-top:.4em;padding:.6em .8em;background:rgba(10,8,6,.9);border:1px solid #6b5a3c';
      for (const [label, key] of [['Volume', 'volume'], ['Music', 'music'], ['Effects', 'sfx']]) {
        const row = el('div', 'lf-scr-row');
        row.appendChild(el('span', 'lf-scr-row-label', label));
        row.appendChild(slider(key, [0, 1, 0.05], st0[key]));
        pop.appendChild(row);
      }
      btn.addEventListener('click', () => {
        const open = pop.style.display === 'none';
        pop.style.display = open ? 'block' : 'none';
        btn.setAttribute('aria-expanded', String(open));
      });
      snd.appendChild(btn);
      snd.appendChild(pop);
      page.appendChild(snd);

      const nav = menu();
      nav.appendChild(link('Begin the descent', null, () => {
        if (typeof h.onStart === 'function') h.onStart(0);
      }));
      nav.appendChild(link('Chapters', null, showChapters));
      const sv = typeof h.getSave === 'function' ? h.getSave() : null; // claude: unlock state
      nav.appendChild(link('Settings', null, showSettings));
      if (sv && sv.unlocked >= 3 && typeof h.onStartEndless === 'function') {
        const best = sv.best && sv.best.endless ? `  (best ${String(sv.best.endless).padStart(7, '0')})` : '';
        nav.appendChild(link('The endless descent' + best, null, () => h.onStartEndless()));
      }
      if (typeof h.getDocuments === 'function' && h.getDocuments().length) nav.appendChild(link('Documents', null, showDocuments));
      if (sv && sv.cleared && typeof h.onStartHard === 'function') {
        nav.appendChild(link('The hardened descent', null, () => h.onStartHard(0)));
      }
      page.appendChild(nav);

      page.appendChild(el('p', 'lf-scr-controls', padify(CONTROLS_NOTE)));
      page.appendChild(el('p', 'lf-scr-controls', 'Music made with ACE-Step 1.5 XL, creature sounds with Stable Audio 3, textures with FLUX (AI-generated).'));

      // Enter starts the descent, unless a link already has focus (its own
      // click would fire and we would start twice).
      bind(document, 'keydown', (event) => {
        if (current !== 'title') return;
        if (event.key !== 'Enter') return;
        const active = document.activeElement;
        if (active && active.tagName === 'A' && layer.contains(active)) return;
        event.preventDefault();
        if (typeof h.onStart === 'function') h.onStart(0);
      });
    });
  }

  /* --- chapters --------------------------------------------------------- */

  function showChapters() {
    present('chapters', (page) => {
      page.appendChild(heading('Chapters.'));

      const save = (typeof h.getSave === 'function' && h.getSave()) || {};
      const unlocked = Number(save.unlocked) || 0;
      const best = save.best || {};

      const table = el('table', 'lf-scr-table');
      const thead = el('thead');
      const headRow = el('tr', 'lf-scr-tr lf-scr-tr--head');
      headRow.appendChild(el('th', 'lf-scr-th lf-scr-td--no', 'No.'));
      headRow.appendChild(el('th', 'lf-scr-th', 'Chapter'));
      headRow.appendChild(el('th', 'lf-scr-th lf-scr-td--best', 'Best'));
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = el('tbody');
      chapters.forEach((chapter, index) => {
        const sealed = index >= unlocked;
        const tr = el('tr', 'lf-scr-tr' + (sealed ? ' lf-scr-tr--sealed' : ' lf-scr-tr--click'));

        const no = el('td', 'lf-scr-td lf-scr-td--no', String(index + 1).padStart(2, '0'));
        tr.appendChild(no);

        const nameCell = el('td', 'lf-scr-td lf-scr-td--name');
        const nameText = (chapter && chapter.name) || 'Unnamed';
        if (sealed) {
          nameCell.appendChild(el('span', null, nameText));
        } else {
          const a = link(nameText, null, () => {
            if (typeof h.onStart === 'function') h.onStart(index);
          });
          nameCell.appendChild(a);
        }
        if (chapter && chapter.subtitle) {
          nameCell.appendChild(el('span', 'lf-scr-sub', chapter.subtitle));
        }
        if (!sealed && best && best[chapter ? chapter.id : index] && typeof h.onStartHard === 'function') { // C1: Hardened opens once the chapter is cleared
          nameCell.appendChild(link('Hardened', null, () => h.onStartHard(index)));
        }
        tr.appendChild(nameCell);

        const bestCell = el('td', 'lf-scr-td lf-scr-td--best');
        if (sealed) {
          bestCell.appendChild(el('span', null, 'Sealed.'));
        } else {
          const value = best && best[chapter ? chapter.id : index];
          const cap = save.ranks && save.ranks[chapter ? chapter.id : index]; // C1: best rank, already capped by continues
          bestCell.appendChild(el('span', null, (value ? pad7(value) + '  ' + (cap || rankFor(value)) : '·') + (save.seals && save.seals[chapter ? chapter.id : index] ? '  \u25cf' : '')));
        }
        tr.appendChild(bestCell);

        if (!sealed) {
          bind(tr, 'click', (event) => {
            event.preventDefault();
            if (typeof h.onStart === 'function') h.onStart(index);
          });
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      page.appendChild(table);

      const foot = el('div', 'lf-scr-foot');
      foot.appendChild(link('Back', null, showTitle));
      page.appendChild(foot);
    });
  }

  /* --- pause ------------------------------------------------------------ */

  function showPause() {
    present('pause', (page) => {
      page.appendChild(heading('Paused.'));
      page.appendChild(el('div', 'lf-scr-rule'));

      const nav = menu();
      nav.appendChild(link('Resume', null, () => {
        if (typeof h.onResume === 'function') h.onResume();
        hideAll();
      }));
      nav.appendChild(link('Settings', null, () => showSettings(showPause)));
      nav.appendChild(link('Start the chapter again', null, () => {
        if (typeof h.onRestart === 'function') h.onRestart();
      }));
      nav.appendChild(link('Abandon the descent', null, () => {
        if (typeof h.onQuit === 'function') h.onQuit();
      }));
      page.appendChild(nav);
      page.appendChild(el('p', 'lf-scr-controls', padify(CONTROLS_NOTE))); // claude: controls reminder while paused
    });
  }

  /* --- settings (claude): ledger of toggles, saved by main via h.getSettings/h.setSetting ---- */

  // a live slider: sound changes while dragging, so the player hears the level they pick
  function slider(key, [min, max, step], value) {
    const r = document.createElement('input');
    Object.assign(r, { type: 'range', min, max, step, value: value ?? max, className: 'lf-scr-slider' });
    r.setAttribute('aria-label', key);
    r.style.cssText = 'width:12em;accent-color:#c9822e;cursor:pointer;vertical-align:middle';
    r.addEventListener('input', () => { if (typeof h.setSetting === 'function') h.setSetting(key, +r.value); });
    r.addEventListener('change', () => { if (typeof h.onSliderSet === 'function') h.onSliderSet(key); });
    return r;
  }

  function showSettings(back = showTitle) {
    present('settings', (page) => {
      page.appendChild(heading('Settings.'));
      page.appendChild(el('div', 'lf-scr-rule'));
      const st = typeof h.getSettings === 'function' ? h.getSettings() : {};
      const touch = device.last === 'touch';
      for (const { label, key, opts, range } of SETTING_ROWS) {
        if (touch && key === 'turn') continue; // the slide sets how far the view turns
        const row = el('div', 'lf-scr-row');
        row.appendChild(el('span', 'lf-scr-row-label', touch && key === 'sens' ? 'Aim speed' : label));
        const val = el('span', 'lf-scr-row-value');
        if (range) val.appendChild(slider(key, range, st[key]));
        for (const [name, v] of opts || []) {
          const a = link(name, st[key] === v ? 'lf-scr-opt lf-scr-opt--on' : 'lf-scr-opt', () => {
            if (typeof h.setSetting === 'function') h.setSetting(key, v);
            const at = layer.scrollTop; // the list is taller than the screen: stay on the row just changed
            showSettings(back);
            layer.scrollTop = at;
          });
          val.appendChild(a);
        }
        row.appendChild(val);
        page.appendChild(row);
      }
      const nav = menu();
      nav.appendChild(link('Back', null, () => back()));
      page.appendChild(nav);
    });
  }

  /* --- documents (claude): the notices found so far ---------------------------------- */

  function showDocuments() {
    present('documents', (page) => {
      page.appendChild(heading('Documents.'));
      page.appendChild(el('div', 'lf-scr-rule'));
      const nav = menu();
      for (const d of h.getDocuments()) {
        nav.appendChild(link(d.title, null, () => showNotice(d.notice, showDocuments, 'Back')));
      }
      nav.appendChild(link('Back to the notice board', null, showTitle));
      page.appendChild(nav);
    });
  }

  /* --- notice (claude): a period document shown before each chapter ------ */

  function showNotice(n, onDone, label = 'Go down', wait = false) {
    let enable = () => {};
    present('notice', (page, host) => {
      page.classList.add('lf-scr-doc', 'lf-scr-doc--' + (n.kind || 'notice'));
      page.appendChild(el('div', 'lf-scr-kicker', n.heading));
      page.appendChild(el('div', 'lf-scr-rule'));
      const body = el('div', 'lf-scr-doc-body');
      for (const line of n.lines) body.appendChild(el('p', 'lf-scr-doc-line', line));
      page.appendChild(body);
      page.appendChild(el('div', 'lf-scr-doc-signed', n.signed));
      const text = padify(label === 'Go down' ? 'Click anywhere to start' : label === 'Back' ? 'Back' : 'Click anywhere to go on');
      // the ledger notice comes straight out of the last fight: it waits like the results do
      const { foot, go } = goLine(host, label === 'Read the ledger' ? 'results' : 'notice', wait ? 'Loading' : text, onDone, !wait);
      if (!wait) return;
      const lamp = flame();
      foot.insertBefore(lamp, go);
      // P3: until the build is done this is not a link; a press is remembered (clickon.js)
      go.classList.add('lf-scr-wait'); go.removeAttribute('href'); go.setAttribute('aria-disabled', 'true');
      const screen = on;
      enable = () => {
        if (on !== screen) return;
        lamp.classList.add('lf-flame--full');
        go.textContent = text; go.classList.remove('lf-scr-wait'); go.setAttribute('href', '#'); go.removeAttribute('aria-disabled');
        press({ type: 'ready' });
      };
    });
    return { enable: () => enable() };
  }

  /* --- death ------------------------------------------------------------ */

  function showDeath(game) {
    present('death', (page, host) => {
      const score = (game && game.score) || {};
      page.appendChild(heading('The dark takes you.', true));
      page.appendChild(el('div', 'lf-scr-rule'));

      const ledger = el('div', 'lf-scr-ledger');
      ledger.appendChild(ledgerRow('Score', pad7(score.score)));
      ledger.appendChild(ledgerRow('Accuracy', accuracyText(score)));
      ledger.appendChild(ledgerRow('Hollows put down', String(score.kills || 0)));
      page.appendChild(ledger);
      page.appendChild(el('p', 'lf-scr-note', deathLine(game?.lastKiller?.by, game?.lastKiller?.type)));

      const { foot } = goLine(host, 'death', padify('Click anywhere to try again'), () => {
        if (typeof h.onContinue === 'function') h.onContinue();
      });
      page.appendChild(el('p', 'lf-scr-note', 'You wake at the last lit lamp, oil at least 60.'));
      foot.appendChild(link('Abandon', 'lf-scr-side', () => {
        if (typeof h.onQuit === 'function') h.onQuit();
      }));
    });
  }

  /* --- results ---------------------------------------------------------- */

  // one screen, no scrolling (user, 12-22): the spread is sized in ui.css; a window too small for it shrinks it
  function fitResults() {
    const page = current === 'results' && layer?.querySelector('.lf-scr-page');
    if (!page) return;
    page.style.zoom = '';
    const need = layer.scrollHeight, have = layer.clientHeight;
    if (need > have) page.style.zoom = fitZoom(1, need, have).toFixed(3);
  }
  addEventListener('resize', () => setTimeout(fitResults, 0));

  // J5: a ledger spread. Head, rank at the left, figures in the middle, the chapter's plate, the run as a rail.
  function showResults(game, chapterDef, hasNext) {
    present('results', (page, host) => {
      const score = (game && game.score) || {};
      const name = (chapterDef && chapterDef.name) || 'Shaft';
      const deaths = game?.continues || 0;
      const saved = game?.savedSkill || {};
      page.classList.add('lf-res');

      const head = el('div', 'lf-res-head');
      head.appendChild(heading(name + '. Done.'));
      if (game?.shaft) head.appendChild(el('span', 'lf-res-shaft', `Shaft ${game.shaft} of ${game.shafts}`));
      page.appendChild(head);

      const letter = rankWithHits(rankFor(score, deaths), deaths, game?.streak?.hits || 0);
      const left = el('div', 'lf-res-left');
      left.appendChild(el('div', 'lf-res-label', 'Rank'));
      left.appendChild(el('div', 'lf-res-stamp' + (letter === 'S' || letter === 'A' ? ' lf-res-stamp--high' : ''), letter));
      left.appendChild(el('div', 'lf-res-score', pad7(score.score)));
      if (game?.savedBest) left.appendChild(el('div', 'lf-res-label', 'Best ' + pad7(game.savedBest)));
      left.appendChild(el('p', 'lf-res-next', nextRankLine(Number(score.score) || 0, deaths, game?.streak?.hits || 0)));
      if (!hasNext && chapterDef?.id === 'lamp') left.appendChild(el('p', 'lf-res-close', 'The Great Lamp burns. Hollowmere sleeps.'));
      page.appendChild(left);

      const ledger = el('div', 'lf-res-figures');
      const figure = (label, value, best, big) => {
        const row = ledgerRow(label, value);
        row.appendChild(el('span', 'lf-res-best', best === null || best === undefined ? '' : String(best)));
        if (big) row.classList.add('lf-res-big');
        ledger.appendChild(row);
      };
      const cols = el('div', 'lf-scr-row lf-res-cols');
      for (const t of ['', 'This run', 'Best']) cols.appendChild(el('span', t === 'Best' ? 'lf-res-best' : null, t));
      ledger.appendChild(cols);
      const [hits, untouched, died] = skillRows(game, deaths, saved); // P7b: hits taken first and largest
      figure(hits.label, hits.value, hits.best, true);
      figure('Accuracy', accuracyText(score));
      figure('Hollows put down', String(score.kills || 0));
      figure(died.label, died.value);
      figure(untouched.label, untouched.value, untouched.best);
      figure('Best run without a miss', String(score.bestStreak || 0), game?.savedCombo);
      figure('Oil left', oilText(game));
      const way = game?.routeSet ? game.route : null;
      if (game?.findsTotal && !(game.level && routeSecrets(game.level, way).length)) figure('Finds', `${game.finds}/${game.findsTotal}`);
      page.appendChild(ledger);

      const right = el('figure', 'lf-res-plate');
      const frame = el('div', 'lf-res-frame');
      const img = el('img');
      img.alt = '';
      img.onerror = () => right.classList.add('lf-res-noplate');
      if (chapterDef?.id) img.src = `assets/ui/plate_${chapterDef.id}.jpg`; else right.classList.add('lf-res-noplate');
      frame.appendChild(img);
      if (sealedRun(game)) frame.appendChild(el('span', 'lf-res-seal', 'Untouched'));
      right.appendChild(frame);
      const caption = [];
      if (game && game.lampKept !== undefined && chapterDef?.id !== 'lamp') caption.push('Lamps kept: ' + (game.lampKept ? 'lit' : 'out')); // E4: no text says what it is for
      if (way === 'side') caption.push('Way: by the low street');
      for (const line of caption) right.appendChild(el('figcaption', 'lf-res-label', line));
      page.appendChild(right);

      const rail = el('div', 'lf-res-rail');
      for (const stop of railModel(game?.level, way, game?.grades || [], game?.secretsDone || [])) {
        const tie = el('div', 'lf-res-tie');
        const lamps = el('div', 'lf-res-lamps');
        for (const x of stop.secrets) lamps.appendChild(el('i', 'lf-res-lamp' + (x.found ? ' lf-res-lamp--lit' : '')));
        tie.appendChild(lamps);
        tie.appendChild(el('span', 'lf-res-grade lf-res-grade--' + (stop.grade || 'none'), stop.grade || ''));
        tie.appendChild(el('i', 'lf-res-sleeper'));
        rail.appendChild(tie);
      }
      page.appendChild(rail);

      const quit = () => { if (typeof h.onQuit === 'function') h.onQuit(); };
      const { foot } = goLine(page, 'results', padify('Click anywhere to go on'), hasNext ? () => { if (typeof h.onNext === 'function') h.onNext(); } : quit);
      if (hasNext) foot.appendChild(link('Back to the surface', 'lf-scr-side', quit));
    });
    fitResults();
  }

  return { showTitle, showChapters, showPause, showDeath, showResults, showNotice, hideAll, confirm: () => press({ type: 'pad' }) };
}
