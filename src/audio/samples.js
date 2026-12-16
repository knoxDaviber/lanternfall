import { VOICE_FILES } from './voices.js';

export const BOSS_FILES = ['boss_rise','boss_sweep','boss_hurt'];

export function createSampleBank(ctx, opts) {
  const NAMES = [...new Set([...VOICE_FILES, ...BOSS_FILES,'shot','reload','crumble','spit','wail','cart','hiss','wind','drone','noeffect','freeze_hiss','beam_fall','lurch_breath','drag_wood','hit_flesh','hit_cloth','ricochet','whizz','headshot','stamp','combo_step','combo_break','find','rope_snap','shriek','leap','snuff','brakeSnap','brakeHeld','crash','blackout','pewTurn','m_quickDraw','m_chain','m_justInTime','m_trickShot','m_theLastWick','m_perfect'])];
  const LOOPS = new Set(['cart','hiss','wind','drone']);
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  const base = opts?.base ?? new URL('../../assets/sfx/', import.meta.url).href;

  const buffers = {};

  async function load(name) {
    try {
      if (!fetchFn) return;
      const url = base + name + '.ogg';
      const response = await fetchFn(url);
      if (!response || !response.ok) return;
      const ab = await response.arrayBuffer();
      let decoded = await ctx.decodeAudioData(ab);
      if (LOOPS.has(name)) {
        decoded = seamless(ctx, decoded);
      }
      buffers[name] = decoded;
    } catch (_) {
      // swallow all errors
    }
  }

  const loadPromises = NAMES.map(name => load(name));
  const ready = Promise.all(loadPromises).then(() => {});

  function has(name) {
    return name in buffers;
  }

  function start(name, dest, { gain = 1, loop = false, rate = 1, pan = 0 } = {}) {
    if (!(name in buffers)) return false;

    const source = ctx.createBufferSource();
    source.buffer = buffers[name];
    source.loop = loop;
    source.playbackRate.value = rate;

    const gainNode = ctx.createGain();
    gainNode.gain.value = gain;

    source.connect(gainNode);

    if (pan !== 0 && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gainNode.connect(panner);
      panner.connect(dest);
    } else {
      gainNode.connect(dest);
    }

    source.start();
    return true;
  }

  return { ready, has, start };
}

export function seamless(ctx, buf, fade = 0.25) {
  const n = Math.min(Math.floor(fade * buf.sampleRate), Math.floor(buf.length / 2));
  const len = buf.length - n;
  const out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);

  for (let c = 0; c < buf.numberOfChannels; c++) {
    const inData = buf.getChannelData(c);
    const outData = out.getChannelData(c);

    for (let i = n; i < len; i++) {
      outData[i] = inData[i];
    }

    for (let i = 0; i < n; i++) {
      const k = i / n;
      outData[i] = inData[i] * Math.sin(k * Math.PI / 2) + inData[len + i] * Math.cos(k * Math.PI / 2);
    }
  }

  return out;
}
