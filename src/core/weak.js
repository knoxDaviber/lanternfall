export const WEAK = { first: 4, every: 6, open: 1.8 };

const EPS = 1e-9;

export function makeWeak() {
  return { t: 0, wait: WEAK.first, order: [], i: 0, open: null, n: 0 };
}

export function updateWeak(w, dt, alive) {
  const list = alive || [];
  const t = w.t + dt;

  if (w.open === null) {
    if (t + EPS >= w.wait && list.length > 0) {
      const k = w.n % list.length;
      const order = [...list.slice(k), ...list.slice(0, k)];
      const open = order[0];
      return {
        weak: { ...w, t: 0, order, i: 0, open, n: w.n + 1 },
        events: [{ type: 'weakOpen', id: open }],
      };
    }
    return { weak: { ...w, t }, events: [] };
  }

  if (!list.includes(w.open) || t + EPS >= WEAK.open) {
    return {
      weak: { ...w, t: 0, open: null, wait: WEAK.every },
      events: [{ type: 'weakClose' }],
    };
  }

  return { weak: { ...w, t }, events: [] };
}

export function hitWeak(w, id) {
  if (w.open === null || id !== w.open) {
    return { weak: { ...w, order: [...w.order] }, events: [], hit: false };
  }

  const i = w.i + 1;

  if (i >= w.order.length) {
    return {
      weak: { ...w, i, t: 0, open: null, wait: WEAK.every },
      events: [{ type: 'weakDone' }],
      hit: true,
    };
  }

  const open = w.order[i];
  return {
    weak: { ...w, i, t: 0, open },
    events: [{ type: 'weakOpen', id: open }],
    hit: true,
  };
}
