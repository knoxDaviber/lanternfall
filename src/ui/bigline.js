// B10: "THE LIGHT IS YOUR LIFE" across the first ride, and the splash of oil off the lantern at the first hit.
import { BIG_LINE, bigLineAlpha } from '../core/boards.js';

export function createBigLine(root) {
  const el = document.createElement('div');
  el.className = 'lf-bigline';
  el.innerHTML = `<svg viewBox="0 0 1000 120"><text x="0" y="92" textLength="1000" lengthAdjust="spacingAndGlyphs">${BIG_LINE.text}</text></svg>`;
  el.style.opacity = 0;
  root.appendChild(el);
  let t = -1, hitArmed = false;

  function splash(left, n = 26) {
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'lf-splash';
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, r = 90 + Math.random() * 190;
      d.style.setProperty('--dx', `${Math.cos(a) * r}px`);
      d.style.setProperty('--dy', `${Math.sin(a) * r}px`);
      d.style[left ? 'left' : 'right'] = '17vw';
      const s = 5 + Math.random() * 12;
      d.style.width = `${s}px`; d.style.height = `${s * 1.35}px`;
      root.appendChild(d);
      setTimeout(() => d.remove(), 900);
    }
  }

  return {
    start() { t = 0; hitArmed = true; },
    stop() { t = -1; hitArmed = false; el.style.opacity = 0; },
    /** → brightness 0..1 of the line this frame (0 when it is not up). */
    update(dt, soft) {
      if (t < 0) return 0;
      const a = bigLineAlpha(t, soft);
      el.style.opacity = a;
      t += dt;
      if (t >= BIG_LINE.secs) { t = -1; el.style.opacity = 0; }
      return a;
    },
    /** B6: every later blow throws a little oil too. */
    spill(lanternLeft = true) { splash(lanternLeft, 12); },
    /** The first hit after the line: true once, with the splash. */
    hit(lanternLeft = true) {
      if (!hitArmed) return false;
      hitArmed = false;
      splash(lanternLeft);
      return true;
    },
  };
}
