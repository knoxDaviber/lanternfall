// Feedback for every action: hit markers, short messages, reload ring, damage direction.
// Uses element.animate so it needs almost no CSS.
import { markLook, toneColor, crossColor } from './hudopts.js';
import { padify } from '../play/gamepad.js';

/** What one trigger pull did, from its events: { kind, text? } or null if nothing fired. */
export function classifyShot(events) {
  const has = (t) => events.some((e) => e.type === t);
  if (!has('shot')) return null;
  const kill = events.find((e) => e.type === 'killed');
  if (kill) return { kind: kill.headshot ? 'head' : 'kill', zone: kill.headshot ? 'head' : 'body' }; // the HUD already says "head"
  if (has('innocentHit')) return { kind: 'bad', text: 'That was a Lamplighter' };
  if (has('passThrough')) return { kind: 'blocked', text: 'No effect. It can only be hurt in the light' };
  if (has('heartShielded')) return { kind: 'blocked', text: 'Shielded. It can only be hurt in the light' };
  if (has('heartChip')) return { kind: 'blocked', text: 'Wax. Wait for her chest to open' };
  if (has('heartBroken')) return { kind: 'kill', text: 'Heart broken' };
  if (has('switch')) return { kind: 'hit' };
  if (has('miss')) return { kind: 'miss' };
  const hurt = events.find((e) => e.type === 'hurt');
  return hurt ? { kind: 'hit', zone: hurt.zone || 'body' } : { kind: 'hit' };
}

export function createFeedback(root) {
  let opts = {}; // the player's HUD settings, see options()
  const make = (parent, css) => {
    const n = document.createElement('div');
    n.style.cssText = css;
    parent.appendChild(n);
    return n;
  };
  const full = 'position:fixed;inset:0;pointer-events:none;';
  const layer = make(root, full + 'z-index:40');
  // threats out of view: ragged amber scratches down that edge (a shape, not only a colour)
  const edge = [-1, 1].map((side) => make(layer, `position:fixed;top:18%;bottom:18%;width:7vmin;opacity:0;pointer-events:none;${side < 0 ? 'left' : 'right'}:0;` +
    'background:repeating-linear-gradient(' + (side < 0 ? 62 : -62) + 'deg,transparent 0 22px,rgba(255,176,74,.9) 22px 26px,transparent 26px 37px,rgba(255,120,50,.7) 37px 39px);' +
    `-webkit-mask:linear-gradient(${side < 0 ? 90 : 270}deg,#000,transparent);mask:linear-gradient(${side < 0 ? 90 : 270}deg,#000,transparent)`));
  const lore = make(layer, 'position:fixed;left:50%;bottom:14%;transform:translateX(-50%);width:min(30em,80vw);text-align:center;opacity:0;color:#d9cfbf;' +
    "font:italic calc(22px * var(--lf-ui,1))/1.35 'IM Fell English',serif;text-shadow:0 0 6px #000,0 1px 2px #000");
  const stamp = make(layer, 'position:fixed;right:14%;top:24%;width:1.5em;text-align:center;opacity:0;pointer-events:none;color:#c8452f;' +
    "border:5px double currentColor;font:calc(84px * var(--lf-ui,1))/1.4 'IM Fell English SC',serif;text-shadow:0 0 8px #000");
  // J2: why the grade, under the stamp, at the side of the view
  const tally = make(layer, 'position:fixed;right:5%;top:calc(24% + 148px * var(--lf-ui,1));text-align:right;white-space:nowrap;pointer-events:none;color:#e8dfce;' +
    "font:calc(22px * var(--lf-ui,1))/1.45 'IM Fell English SC',serif;letter-spacing:.06em;text-shadow:0 0 6px #000,0 2px 3px #000");
  const rows = [0, 1, 2].map(() => make(tally, 'opacity:0'));
  const moment = make(layer, 'position:fixed;left:50%;top:16%;transform:translateX(-50%) rotate(-3deg);padding:0 .5em;white-space:nowrap;opacity:0;pointer-events:none;color:#c8452f;' +
    "border:4px double currentColor;font:calc(56px * var(--lf-ui,1))/1.3 'IM Fell English SC',serif;text-shadow:0 0 8px #000");
  const red = make(layer, full + 'opacity:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(150,20,12,.85))');
  const dimmer = make(layer, full + 'opacity:0;background:#000');
  const rubbleL = make(layer, 'position:fixed;left:0;top:0;width:34vw;height:100vh;opacity:0;pointer-events:none;background:linear-gradient(90deg,#16120e 55%,rgba(22,18,14,0))');
  const rubbleR = make(layer, 'position:fixed;right:0;top:0;width:34vw;height:100vh;opacity:0;pointer-events:none;background:linear-gradient(270deg,#16120e 55%,rgba(22,18,14,0))');
  const arc = make(layer, 'position:fixed;left:50%;top:50%;width:46vmin;height:46vmin;margin:-23vmin 0 0 -23vmin;border-radius:50%;opacity:0;' +
    'border:6px solid transparent;border-top-color:#e0321e;pointer-events:none');
  const msg = make(layer, 'position:fixed;left:50%;top:64%;transform:translateX(-50%);white-space:nowrap;opacity:0;' +
    "font:calc(24px * var(--lf-ui,1)) 'IM Fell English SC',serif;letter-spacing:.06em;text-shadow:0 0 6px #000,0 2px 3px #000");
  const cover = make(layer, 'position:fixed;left:50%;bottom:7%;transform:translateX(-50%);display:none;color:#d9cfbf;' +
    "font:calc(22px * var(--lf-ui,1)) 'IM Fell English SC',serif;text-shadow:0 0 6px #000");

  // under the crosshair, apart from `msg`, so it never talks over a cue ("Now!", "Duck!")
  const note = make(layer, 'position:fixed;left:50%;top:calc(50% + 24px + 32px * var(--lf-ui,1));transform:translateX(-50%);white-space:nowrap;opacity:0;' +
    "font:calc(21px * var(--lf-ui,1)) 'IM Fell English SC',serif;letter-spacing:.08em;text-shadow:0 0 6px #000,0 1px 2px #000");

  // a Lamplighter under the crosshair: a crossed-out white ring and his name, for as long as the aim stays on him
  const friend = make(layer, 'position:fixed;left:50%;top:calc(50% + 24px + 32px * var(--lf-ui,1));transform:translateX(-50%);white-space:nowrap;opacity:0;color:#f4efe4;pointer-events:none;' +
    "font:calc(21px * var(--lf-ui,1)) 'IM Fell English SC',serif;letter-spacing:.12em;text-shadow:0 0 6px #000,0 1px 2px #000");
  friend.textContent = 'LAMPLIGHTER';

  // These two ride on the crosshair, so they follow the aim.
  const cross = root.querySelector('.lf-cross');
  const noRing = make(cross, 'position:absolute;inset:-12px;border-radius:50%;border:3px solid #f4efe4;opacity:0;pointer-events:none;zoom:var(--lf-ui,1);' +
    'background:linear-gradient(135deg,transparent 46%,#f4efe4 46%,#f4efe4 54%,transparent 54%)');

  const word = make(cross, '');
  word.className = 'lf-cross-word';
  const mark = make(cross, 'position:absolute;inset:-9px;opacity:0;pointer-events:none;zoom:var(--lf-ui,1)');
  for (const r of [45, 135, 225, 315]) {
    make(mark, `position:absolute;left:50%;top:50%;width:3px;height:11px;margin:-5.5px 0 0 -1.5px;background:currentColor;transform:rotate(${r}deg) translateY(-15px)`);
  }
  const halo = make(cross, 'position:absolute;inset:-9px;border-radius:50%;border:3px solid currentColor;opacity:0;pointer-events:none;zoom:var(--lf-ui,1)');
  // "no effect" is a grey cross, a different shape from the four hit ticks
  const nox = make(cross, 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);opacity:0;pointer-events:none;' +
    'font:40px/1 serif;text-shadow:0 0 4px #000;zoom:var(--lf-ui,1)');
  nox.textContent = '\u00d7';
  const ring = make(cross, 'position:absolute;inset:-12px;border-radius:50%;display:none;zoom:var(--lf-ui,1);' +
    '-webkit-mask:radial-gradient(closest-side,transparent 78%,#000 80%);mask:radial-gradient(closest-side,transparent 78%,#000 80%)');

  const fade = (el, frames, ms) => {
    for (const a of el.getAnimations()) a.cancel();
    el.animate(frames, { duration: ms, easing: 'ease-out' });
  };

  const tone = (kind) => toneColor(kind, opts.palette);
  function pop(x, y, text, color) {
    const n = make(layer, `position:fixed;left:${x}px;top:${y}px;transform:translate(-50%,-100%);color:${color};` +
      "font:calc(30px * var(--lf-ui,1)) 'IM Fell English SC',serif;text-shadow:0 0 6px #000,0 2px 3px #000;white-space:nowrap");
    n.textContent = text;
    n.animate([{ opacity: 1, translate: '0 0' }, { opacity: 1, offset: 0.6 }, { opacity: 0, translate: '0 -40px' }],
      { duration: 800, easing: 'ease-out' }).onfinish = () => n.remove();
  }

  return {
    options(settings) {
      opts = settings;
      cross.dataset.style = ['ring', 'dot', 'cross'][settings.cross] || 'ring';
      // bone is the stylesheet's own look, so it sets nothing
      for (const name of ['--lf-cross', '--lf-cross-dot']) {
        if (settings.crossColor) cross.style.setProperty(name, crossColor(settings.crossColor));
        else cross.style.removeProperty(name);
      }
    },
    marker(kind) {
      const look = markLook(kind, opts);
      if (!look) return;
      const { shape, color, scale } = look;
      if (shape === 'x') {
        nox.style.color = color;
        fade(nox, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 500);
        return;
      }
      const el = shape === 'ring' ? halo : mark;
      el.style.color = color;
      fade(el, [{ opacity: 1, transform: `scale(${scale * 1.35})` }, { opacity: 1, transform: `scale(${scale})`, offset: 0.4 }, { opacity: 0, transform: `scale(${scale})` }], kind === 'miss' ? 220 : 340);
    },
    /** Crosshair kick on every shot; `refused` shakes it red when the trigger does nothing. */
    kick(refused = false) {
      const dot = cross.querySelector('.lf-cross-ring');
      fade(dot, refused
        ? [{ transform: 'translateX(-7px)', borderColor: '#ff4a32' }, { transform: 'translateX(7px)', borderColor: '#ff4a32' }, { transform: 'translateX(-4px)', borderColor: '#ff4a32' }, { transform: 'none' }]
        : [{ transform: 'scale(1.9)', borderColor: '#ffd9a0' }, { transform: 'scale(1)' }], refused ? 260 : 150);
    },
    /** words that rise from a point on screen: a score or a cue */
    pop(x, y, text, color = tone('kill')) { pop(x, y, text, color); },
    /** damage taken, at the struck point; off in settings */
    damageNumber(x, y, dmg, head) {
      if (opts.numbers !== 0) pop(x, y, head ? `Head ${dmg}` : String(dmg), tone(head ? 'head' : 'hit'));
    },
    /** P7 missed moment: 'dark' = the view goes black for ms; 'left'/'right' = rubble over that third */
    blind(kind, ms) {
      const el = kind === 'left' ? rubbleL : kind === 'right' ? rubbleR : dimmer;
      fade(el, [{ opacity: kind === 'dark' ? 0.92 : 1 }, { opacity: kind === 'dark' ? 0.92 : 1, offset: 0.7 }, { opacity: 0 }], ms);
    },
    tone,
    note(text, kind) {
      note.textContent = text;
      note.style.color = tone(kind);
      fade(note, [{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], kind === 'miss' ? 450 : 1100);
    },
    /** B4: aim = null (nothing there) or { enemy, word } from core/aimlabel.js */
    target(aim) {
      cross.classList.toggle('lf-cross--on', !!aim && !aim.enemy);
      cross.classList.toggle('lf-cross--enemy', !!aim?.enemy);
      if (word.textContent !== (aim?.word || '')) word.textContent = aim?.word || '';
    },
    friend(on) { friend.style.opacity = on ? 1 : 0; noRing.style.opacity = on ? 1 : 0; },
    say(text, color = '#e8dfce', ms = 1100, big = false) {
      msg.textContent = padify(text); // keys become pad or touch buttons
      // always a full size: blank would drop the line to the page's default, not back to 24px
      msg.style.fontSize = `calc(${big === true ? 34 : big || 24}px * var(--lf-ui,1))`;
      msg.style.color = color;
      fade(msg, [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], ms);
    },
    /** progress 0..1 while reloading, null to hide */
    reload(p) {
      ring.style.display = p === null ? 'none' : 'block';
      if (p !== null) ring.style.background = `conic-gradient(#ffae3b ${p * 360}deg, rgba(217,207,191,.18) 0)`;
    },
    cover(text) {
      cover.style.display = text ? 'block' : 'none';
      if (text && cover.textContent !== text) cover.textContent = text;
    },
    /** a moment's ink stamp, upper third, 0.9 s */
    moment(text, color = '#c8452f') {
      moment.textContent = text;
      moment.style.color = color;
      fade(moment, [{ opacity: 0, transform: 'translateX(-50%) rotate(-3deg) scale(1.5)' }, { opacity: 1, transform: 'translateX(-50%) rotate(-3deg) scale(1)', offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 900);
    },
    /** a found scrap: the words, then how many of the chapter's finds you hold */
    lore(text, count) {
      lore.textContent = text;
      make(lore, 'font-size:.75em;color:#ffae3b;margin-top:4px').textContent = count;
      fade(lore, [{ opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], 5200);
    },
    /** the stop's grade, stamped on the ledger: a tilted boxed letter that lands and fades */
    stamp(letter) {
      stamp.textContent = letter;
      fade(stamp, [{ opacity: 0, transform: 'rotate(-9deg) scale(2.2)' }, { opacity: 1, transform: 'rotate(-9deg) scale(1)', offset: 0.12 },
        { opacity: 1, transform: 'rotate(-9deg) scale(1)', offset: 0.75 }, { opacity: 0, transform: 'rotate(-9deg) scale(1)' }], 1900);
    },
    /** J2: three lines, one after another, all up within 0.9 s and gone by 2 s */
    tally(lines) {
      rows.forEach((row, i) => {
        row.textContent = lines[i];
        const at = (0.2 + 0.25 * i) / 1.95;
        fade(row, [{ opacity: 0 }, { opacity: 0, offset: at }, { opacity: 1, offset: at + 0.08 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], 1950);
      });
    },
    /** J2: a wind-up takes the whole grade off the screen at once */
    tallyOff() { for (const el of [stamp, ...rows]) for (const a of el.getAnimations()) a.cancel(); },
    /** list from core threats(): {angle, reason}. Wind-ups burn brighter than mere closeness. */
    edges(list) {
      const flicker = 0.75 + 0.25 * Math.sin(performance.now() / 45);
      edge.forEach((el, i) => {
        const on = list.filter((t) => (t.angle < 0 ? 0 : 1) === i);
        el.style.opacity = on.length ? (on.some((t) => t.reason === 'windup') ? 1 : 0.5) * flicker : 0;
      });
    },
    /** angle: 0 ahead, +pi/2 right, pi behind. null = no known direction */
    damage(amount, angle) {
      fade(red, [{ opacity: Math.min(1, 0.45 + amount / 30) }, { opacity: 0 }], 600);
      if (angle !== null) {
        arc.style.transform = `rotate(${angle}rad)`;
        fade(arc, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 900);
      }
    },
    reset() { this.edges([]); this.reload(null); this.cover(''); this.target(null); this.friend(false); },
  };
}
