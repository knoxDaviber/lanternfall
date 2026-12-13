// Feedback for every action: hit markers, short messages, reload ring, damage direction.
// Uses element.animate so it needs almost no CSS.

/** What one trigger pull did, from its events: { kind, text? } or null if nothing fired. */
export function classifyShot(events) {
  const has = (t) => events.some((e) => e.type === t);
  if (!has('shot')) return null;
  const kill = events.find((e) => e.type === 'killed');
  if (kill) return { kind: kill.headshot ? 'head' : 'kill' }; // the HUD already says "head"
  if (has('innocentHit')) return { kind: 'bad', text: 'A lamplighter! Do not shoot them' };
  if (has('passThrough')) return { kind: 'blocked', text: 'No effect. It can only be hurt in the light' };
  if (has('heartShielded')) return { kind: 'blocked', text: 'Shielded' };
  if (has('heartBroken')) return { kind: 'kill', text: 'Heart broken' };
  if (has('miss')) return { kind: 'miss' };
  return { kind: 'hit' };
}

const MARK = {
  hit: ['#f4ecdc', 1], kill: ['#ffae3b', 1.5], head: ['#ff4a32', 1.9],
  blocked: ['#8fa6c0', 1], bad: ['#ff4a32', 1.5], miss: ['#8d877d', 0.6],
};

export function createFeedback(root) {
  const make = (parent, css) => {
    const n = document.createElement('div');
    n.style.cssText = css;
    parent.appendChild(n);
    return n;
  };
  const full = 'position:fixed;inset:0;pointer-events:none;';
  const layer = make(root, full + 'z-index:40');
  const red = make(layer, full + 'opacity:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(150,20,12,.85))');
  const arc = make(layer, 'position:fixed;left:50%;top:50%;width:46vmin;height:46vmin;margin:-23vmin 0 0 -23vmin;border-radius:50%;opacity:0;' +
    'border:6px solid transparent;border-top-color:#e0321e;pointer-events:none');
  const msg = make(layer, 'position:fixed;left:50%;top:62%;transform:translateX(-50%);white-space:nowrap;opacity:0;' +
    "font:calc(24px * var(--lf-ui,1)) 'IM Fell English SC',serif;letter-spacing:.06em;text-shadow:0 0 6px #000,0 2px 3px #000");
  const cover = make(layer, 'position:fixed;left:50%;bottom:7%;transform:translateX(-50%);display:none;color:#d9cfbf;' +
    "font:calc(22px * var(--lf-ui,1)) 'IM Fell English SC',serif;text-shadow:0 0 6px #000");

  // These two ride on the crosshair, so they follow the aim.
  const cross = root.querySelector('.lf-cross');
  const mark = make(cross, 'position:absolute;inset:-9px;opacity:0;pointer-events:none;zoom:var(--lf-ui,1)');
  for (const r of [45, 135, 225, 315]) {
    make(mark, `position:absolute;left:50%;top:50%;width:3px;height:11px;margin:-5.5px 0 0 -1.5px;background:currentColor;transform:rotate(${r}deg) translateY(-15px)`);
  }
  const ring = make(cross, 'position:absolute;inset:-12px;border-radius:50%;display:none;zoom:var(--lf-ui,1);' +
    '-webkit-mask:radial-gradient(closest-side,transparent 78%,#000 80%);mask:radial-gradient(closest-side,transparent 78%,#000 80%)');

  const fade = (el, frames, ms) => {
    for (const a of el.getAnimations()) a.cancel();
    el.animate(frames, { duration: ms, easing: 'ease-out' });
  };

  return {
    marker(kind) {
      const [color, scale] = MARK[kind] || MARK.hit;
      mark.style.color = color;
      fade(mark, [{ opacity: 1, transform: `scale(${scale * 1.35})` }, { opacity: 1, transform: `scale(${scale})`, offset: 0.4 }, { opacity: 0, transform: `scale(${scale})` }], kind === 'miss' ? 220 : 340);
    },
    /** Crosshair kick on every shot; `refused` shakes it red when the trigger does nothing. */
    kick(refused = false) {
      const dot = cross.querySelector('.lf-cross-ring');
      fade(dot, refused
        ? [{ transform: 'translateX(-7px)', borderColor: '#ff4a32' }, { transform: 'translateX(7px)', borderColor: '#ff4a32' }, { transform: 'translateX(-4px)', borderColor: '#ff4a32' }, { transform: 'none' }]
        : [{ transform: 'scale(1.9)', borderColor: '#ffd9a0' }, { transform: 'scale(1)' }], refused ? 260 : 150);
    },
    target(on) { cross.classList.toggle('lf-cross--on', on); },
    say(text, color = '#e8dfce', ms = 1100) {
      msg.textContent = text;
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
    /** angle: 0 ahead, +pi/2 right, pi behind. null = no known direction */
    damage(amount, angle) {
      fade(red, [{ opacity: Math.min(1, 0.45 + amount / 30) }, { opacity: 0 }], 600);
      if (angle !== null) {
        arc.style.transform = `rotate(${angle}rad)`;
        fade(arc, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 900);
      }
    },
    reset() { this.reload(null); this.cover(''); this.target(false); },
  };
}
