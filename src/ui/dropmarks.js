// B4: at every oil drop a thin ring that closes as it runs out, and (until three have been collected) what to do.
export function createDropMarks(root) {
  const layer = document.createElement('div');
  layer.className = 'lf-drops';
  root.appendChild(layer);
  const els = new Map();
  return {
    /** marks: [{ id, x, y (px), left, amount }]; words: whether to say it */
    update(marks, words) {
      const seen = new Set();
      for (const m of marks) {
        seen.add(m.id);
        let e = els.get(m.id);
        if (!e) {
          const box = document.createElement('div'), ring = document.createElement('div'), text = document.createElement('div');
          box.className = 'lf-drop'; ring.className = 'lf-drop-ring'; text.className = 'lf-drop-words';
          box.append(ring, text);
          layer.appendChild(box);
          els.set(m.id, (e = { box, ring, text }));
        }
        e.box.style.transform = `translate(${m.x}px, ${m.y}px)`;
        e.ring.style.transform = `scale(${0.3 + 0.7 * m.left})`;
        e.text.textContent = words ? `SHOOT: +${m.amount} OIL` : '';
      }
      for (const [id, e] of els) if (!seen.has(id)) { e.box.remove(); els.delete(id); }
    },
  };
}
