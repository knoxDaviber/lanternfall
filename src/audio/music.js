export const MUSIC_FILES = ['title', 'town', 'mine', 'chapel', 'cavern', 'combat', 'boss', 'death'];

const SET_NAMES = new Set(['town', 'mine', 'chapel', 'cavern']);

export const DUCK = 0.5; // 6 dB under wind-ups and set pieces

/** What the score should be doing right now. Pure: reads the game, the chapter's set name and nothing else. */
export function musicInput(g, set) {
  if (!g) return { screen: 'title' };
  const live = (g.enemies || []).filter((e) => e.alive && e.state !== 'waiting');
  const boss = !!g.boss?.alive;
  const stop = g.level?.stops?.[g.rider?.stopIndex];
  const hush = !boss && (g.level?.stops?.some((s, i) => s.posts && g.rider.stopIndex >= i) || ((g.phase === 'stop' || g.passing) && /scare/.test(stop?.intent || ''))); // the walk to the Wick-Mother, and scare stops: silence
  return {
    screen: g.phase === 'dead' ? 'dead' : 'play', set: hush ? null : set, boss, enemies: live.length,
    wicks: g.streak?.wicks || 0,
    duck: live.some((e) => e.state === 'inhale' || e.state === 'windup') || (g.pieces || []).length > 0 || (boss && g.boss.state === 'windup' && g.boss.attack === 'sweep'),
  };
}

export function makeMusic() {
  return { track: null, combat: 0, duck: 1, sting: false, screen: null };
}

export function musicStep(state, input, dt) {
  let track = null;
  if (input.screen === 'title') {
    track = 'title';
  } else if (input.screen === 'play') {
    if (input.boss) track = 'boss';
    else if (SET_NAMES.has(input.set)) track = input.set;
  }

  const streakLayer = (input.wicks || 0) >= 3 ? 0.35 : 0; // a run of untouched stops keeps the combat layer faintly alive
  const combatTarget = input.screen === 'play' && !input.boss && input.set ? Math.max(streakLayer, Math.min(1, input.enemies / 4)) : 0;
  let combat = state.combat;
  if (combat < combatTarget) combat = Math.min(combatTarget, combat + 1.0 * dt);
  else if (combat > combatTarget) combat = Math.max(combatTarget, combat - 0.25 * dt);

  const duckTarget = input.duck ? DUCK : 1;
  let duck = state.duck;
  if (duck > duckTarget) duck = Math.max(duckTarget, duck - 4 * dt);
  else if (duck < duckTarget) duck = Math.min(duckTarget, duck + 0.6 * dt);

  return {
    track,
    combat,
    duck,
    sting: input.screen === 'dead' && state.screen !== 'dead',
    screen: input.screen,
  };
}

export function createMusicPlayer(ctx, dest, opts = {}) {
  const fetchFn = opts.fetchFn ?? globalThis.fetch;
  const base = opts.base ?? new URL('../../assets/music/', import.meta.url).href;
  const prep = opts.prep ?? ((c, buf) => buf);

  const bus = ctx.createGain();
  bus.connect(dest);

  const buffers = new Map();
  const loading = new Set();
  const failed = new Set();
  const playing = new Map();
  let pendingSting = false;

  async function load(name) {
    if (buffers.has(name) || loading.has(name) || failed.has(name)) return;
    loading.add(name);
    try {
      if (!fetchFn) { failed.add(name); return; }
      const res = await fetchFn(base + name + '.ogg');
      if (!res || !res.ok) { failed.add(name); return; }
      const ab = await res.arrayBuffer();
      buffers.set(name, prep(ctx, await ctx.decodeAudioData(ab), name));
      if (name === 'death') playSting();
    } catch (_) {
      failed.add(name);
    } finally {
      loading.delete(name);
    }
  }

  function playSting() {
    if (!pendingSting) return;
    if (!buffers.has('death')) { load('death'); return; }
    pendingSting = false;
    const source = ctx.createBufferSource();
    source.buffer = buffers.get('death');
    source.loop = false;
    const gain = ctx.createGain();
    source.connect(gain);
    gain.connect(bus);
    source.start();
  }

  function startLoop(name, level) {
    const source = ctx.createBufferSource();
    source.buffer = buffers.get(name);
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(bus);
    source.start();
    playing.set(name, { source, gain });
    gain.gain.setTargetAtTime(level, ctx.currentTime, 0.5);
  }

  function set(state, volume) {
    try {
      bus.gain.value = 0.5 * volume * state.duck;

      const wanted = new Set();
      if (state.track) {
        wanted.add(state.track);
        if (SET_NAMES.has(state.track)) wanted.add('combat');
      }

      for (const [name, p] of playing) {
        if (!wanted.has(name)) {
          p.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
          p.source.stop(ctx.currentTime + 2);
          playing.delete(name);
          buffers.delete(name);
        }
      }

      for (const name of wanted) {
        if (playing.has(name)) continue;
        if (buffers.has(name)) startLoop(name, name === 'combat' ? state.combat : 1);
        else load(name);
      }

      const combat = playing.get('combat');
      if (combat) combat.gain.gain.setTargetAtTime(state.combat, ctx.currentTime, 0.15);

      if (state.sting) pendingSting = true;
      playSting();
    } catch (_) {
      // set() never throws
    }
  }

  return { set };
}
