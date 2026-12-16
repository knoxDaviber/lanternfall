export function lightTells(mem, enemies, { dt, guttering }) {
  const newMem = {};
  const events = [];
  const prev = mem || {};

  for (const e of enemies) {
    if (!e) continue;
    if (e.type !== 'hollow' && e.type !== 'lurker' && e.type !== 'shade') continue;
    if (e.alive === false) continue;
    if (e.state === 'waiting') continue;

    const was = prev[e.id];
    const prevState = was ? was.state : undefined;
    const litHold = prevState === 'slowed' || prevState === 'frozen';
    const off = e.lit ? 0 : litHold ? ((was.off || 0) + dt) : 0;

    let state;
    if (e.lit) {
      state = e.type === 'shade' ? 'frozen' : 'slowed';
    } else if (litHold && off < 0.4 - 1e-9) {
      state = prevState;
    } else if (!e.lit && guttering && e.type !== 'shade') {
      state = 'rushing';
    } else {
      state = 'dark';
    }

    newMem[e.id] = { state, off };

    const pos = Array.isArray(e.pos) ? e.pos.slice() : e.pos;

    if (state === 'slowed' || state === 'frozen') {
      if (prevState !== state) events.push({ kind: 'caught', id: e.id, type: e.type, pos });
    } else if (state === 'rushing') {
      if (prevState !== 'rushing') events.push({ kind: 'rush', id: e.id, type: e.type, pos });
    } else if (litHold) {
      events.push({ kind: 'released', id: e.id, type: e.type, pos });
    }
  }

  return { mem: newMem, events };
}
