const IGNORED = new Set(['shot', 'comboStep', 'comboBroken']);

export function shotNote(events, { behind } = {}) {
  const list = Array.isArray(events) ? events : [];
  if (!list.some((e) => e && e.type === 'shot')) {
    return { note: null, numbers: [] };
  }

  const order = [];
  const acc = new Map();
  for (const e of list) {
    if (!e || e.type !== 'hurt' || typeof e.dmg !== 'number') continue;
    let rec = acc.get(e.id);
    if (!rec) {
      rec = { id: e.id, dmg: 0, head: false, point: undefined };
      acc.set(e.id, rec);
      order.push(e.id);
    }
    rec.dmg += e.dmg;
    if (e.zone === 'head') rec.head = true;
    rec.point = e.point;
  }
  const numbers = order.map((id) => {
    const r = acc.get(id);
    return { id: r.id, dmg: r.dmg, head: r.head, point: r.point };
  });

  let note = null;
  if (list.some((e) => e && e.type === 'miss')) {
    note = behind
      ? { text: 'Cover in the way', kind: 'blocked' }
      : { text: 'Miss', kind: 'miss' };
  } else if (!list.some((e) => e && !IGNORED.has(e.type))) {
    note = { text: 'No effect', kind: 'blocked' };
  }

  return { note, numbers };
}
