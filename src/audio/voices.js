export const MAX_VOICES = 6;

export const VOICES = {
  hollow: { spawn: 'hollow_groan', attack: 'hollow_snarl', hurt: 'hollow_hurt', death: 'hollow_death', idle: 'hollow_groan', every: [4, 8] },
  duelist: { spawn: 'hollow_groan', attack: 'hollow_snarl', hurt: 'hollow_hurt', death: 'hollow_death' },
  lurker: { spawn: 'lurker_skitter', attack: 'lurker_hiss', hurt: 'lurker_hiss', death: 'lurker_death', idle: 'lurker_skitter', every: [2, 4] },
  wailer: { spawn: 'wail', attack: 'wail', hurt: 'wailer_hurt', death: 'wailer_death' },
  grabber: { spawn: 'grabber_scrape', attack: 'grabber_strain', hurt: 'hollow_hurt', death: 'hollow_death', idle: 'grabber_strain', every: [1.2, 2] },
  moth: { spawn: 'moth_flutter', attack: 'moth_flutter', hurt: 'moth_flutter', death: 'moth_flutter', idle: 'moth_flutter', every: [1.5, 2.5] },
  shade: { spawn: 'shade_whisper', attack: 'lurker_hiss', hurt: 'shade_death', death: 'shade_death', idle: 'shade_whisper', every: [3, 6] },
  sprinter: { spawn: 'lurker_hiss', attack: 'lurker_hiss', hurt: 'hollow_hurt', death: 'lurker_death', idle: 'lurker_skitter', every: [1.5, 3] }, // placeholder voices: own sounds come with A9 art
  snuffer: { spawn: 'shade_whisper', attack: 'shade_whisper', hurt: 'shade_death', death: 'shade_death', idle: 'shade_whisper', every: [2, 4] },
  foreman: { spawn: 'foreman_roar', attack: 'foreman_roar', hurt: 'foreman_hurt', death: 'foreman_roar', idle: 'foreman_step', every: [0.9, 1.2] },
  lamplighter: { spawn: 'lamplighter_hum', attack: 'lamplighter_hum', hurt: 'lamplighter_hum', death: 'hollow_death', idle: 'lamplighter_hum', every: [3, 5] },
};

export const VOICE_FILES = [
  ...new Set(Object.values(VOICES).flatMap((v) => [v.spawn, v.attack, v.hurt, v.death, ...(v.idle ? [v.idle] : [])])),
];

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const a = (h + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const timerFor = (v, id, n) => v.every[0] + hash(id + ':' + n) * (v.every[1] - v.every[0]);

export function voiceCues(mem, enemies, events, { dt, view }) {
  const playing = [];
  for (const left of mem.playing || []) {
    const next = left - dt;
    if (next > 1e-9) playing.push(next);
  }

  const prev = mem.who || {};
  const hurt = new Set();
  const killed = new Set();
  for (const e of events) {
    if (e.type === 'hurt') hurt.add(e.id);
    else if (e.type === 'killed') killed.add(e.id);
  }

  const byId = new Map();
  for (const en of enemies) byId.set(en.id, en);

  const who = {};
  const cands = new Map();

  for (const en of enemies) {
    if (en.alive === false || en.state === 'waiting') continue;
    const v = VOICES[en.type];
    const old = prev[en.id];
    if (!old) {
      cands.set(en.id, { id: en.id, type: en.type, kind: 'spawn', pos: en.pos });
      who[en.id] = { type: en.type, state: en.state, pos: en.pos, idle: v.idle ? timerFor(v, en.id, 0) : 0, n: 0 };
    } else if ((en.state === 'windup' || en.state === 'inhale') && en.state !== old.state) {
      cands.set(en.id, { id: en.id, type: en.type, kind: 'attack', pos: en.pos });
      who[en.id] = { ...old, state: en.state, pos: en.pos };
    } else if (v.idle) {
      let idle = old.idle - dt;
      let n = old.n;
      if (idle <= 0 && en.state !== 'stagger') {
        cands.set(en.id, { id: en.id, type: en.type, kind: 'idle', pos: en.pos });
        n += 1;
        idle = timerFor(v, en.id, n);
      }
      who[en.id] = { type: en.type, state: en.state, pos: en.pos, idle, n };
    } else {
      who[en.id] = { ...old, state: en.state, pos: en.pos };
    }
  }

  for (const id in prev) {
    if (killed.has(id)) {
      cands.set(id, { id, type: prev[id].type, kind: 'death', pos: (byId.get(id) || prev[id]).pos });
      delete who[id];
    } else if (hurt.has(id)) {
      cands.set(id, { id, type: prev[id].type, kind: 'hurt', pos: (byId.get(id) || prev[id]).pos });
      if (!(id in who)) who[id] = { ...prev[id] };
    }
  }

  const prio = { death: 0, hurt: 1, attack: 2, spawn: 3, idle: 4 };
  const distTo = (p) => Math.hypot(p[0] - view.pos[0], p[1] - view.pos[1], p[2] - view.pos[2]);
  const sorted = [...cands.values()].sort((a, b) => prio[a.kind] - prio[b.kind] || distTo(a.pos) - distTo(b.pos));

  const cues = [];
  for (const c of sorted) {
    if (playing.length >= MAX_VOICES) break;
    playing.push(1);
    const v = VOICES[c.type];
    const dx = c.pos[0] - view.pos[0];
    const dy = c.pos[1] - view.pos[1];
    const dz = c.pos[2] - view.pos[2];
    const d = Math.hypot(dx, dy, dz);
    cues.push({
      id: c.id,
      type: c.type,
      kind: c.kind,
      name: c.kind === 'idle' ? v.idle : v[c.kind],
      pan: d ? clamp((dx * view.right[0] + dy * view.right[1] + dz * view.right[2]) / d, -1, 1) : 0,
      gain: clamp(1 / (1 + Math.max(0, d - 3) / 12), 0.2, 1),
      rate: 0.9 + 0.2 * hash(c.id),
    });
  }

  return { mem: { who, playing }, cues };
}
