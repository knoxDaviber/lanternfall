// E4: the Lamplighters you save. The save keeps a set of chapter ids; a replay can add one, never take one away.
export const keepLamp = (lamps, id, kept) => (kept && !(lamps || []).includes(id) ? [...(lamps || []), id] : [...(lamps || [])]);
/** Old saves (no `lamps`) load as none; junk entries drop. */
export const loadLamps = (save) => (Array.isArray(save && save.lamps) ? save.lamps.filter((x) => typeof x === 'string') : []);
