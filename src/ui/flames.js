// J1: nine small flames in a ring around the crosshair, three groups of three; unlit ones are barely there.
import { FLAMES, litFlames } from '../core/flames.js';

export function createFlames(cross, onOut) {
  const row = document.createElement('div');
  row.className = 'lf-streak';
  row.style.display = 'none';
  cross.appendChild(row);
  const flames = [];
  for (let i = 0; i < FLAMES; i++) {
    const f = document.createElement('i');
    const a = ((Math.floor(i / 3) * 120 + (i % 3 - 1) * 30) * Math.PI) / 180; // clockwise from the top
    f.style.setProperty('--x', Math.sin(a).toFixed(3));
    f.style.setProperty('--y', (-Math.cos(a)).toFixed(3));
    row.appendChild(f);
    flames.push(f);
  }
  let lit = 0, shots = 0, hideAt = 0;

  function puff(f) {
    const smoke = document.createElement('b');
    f.appendChild(smoke);
    smoke.animate([{ opacity: 0.95, transform: 'translateY(0) scale(.7)' }, { opacity: 0, transform: 'translateY(-160%) scale(1.9)' }], { duration: 650, easing: 'ease-out' })
      .onfinish = () => smoke.remove();
  }

  return {
    update(score) {
      const now = litFlames(score.streak);
      const fresh = (score.shots || 0) < shots; // a new run or a continue: nothing was lost
      shots = score.shots || 0;
      if (now !== lit) {
        flames.forEach((f, i) => f.classList.toggle('on', i < now));
        if (now === 0 && !fresh) {
          flames.slice(0, lit).forEach(puff);
          hideAt = performance.now() + 700; // the empty row stays while the smoke rises
          onOut?.();
        } else if (now === 0) hideAt = 0;
        if (now > lit) flames[now - 1].animate([{ transform: 'scale(1.9)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
        lit = now;
      }
      const show = lit > 0 || performance.now() < hideAt ? '' : 'none';
      if (row.style.display !== show) row.style.display = show;
    },
  };
}
