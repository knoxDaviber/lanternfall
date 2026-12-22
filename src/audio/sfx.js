// src/audio/sfx.js
// WebAudio synthesis, replaced by the files in assets/sfx once they load (samples.js); synthesis stays as fallback.
//
// Chain:  one-shots / loops -> dryBus (1.0) --------------> master (0.8) -> masterLP -> compressor -> limiter -> destination
//                                    \-> per-voice send -> reverbSend (0.25) -> convolver -> master
//
// ASSUMPTION: the spec's master chain is "master gain 0.8 -> DynamicsCompressor -> destination", but
// 'playerDead' requires a master lowpass sweep to 200 Hz. A BiquadFilterNode (masterLP, normally wide
// open at 20 kHz) is inserted between the two so the sweep can be applied without rewiring the graph.

import { stepRate } from '../core/flames.js';
import { createSampleBank, seamless } from './samples.js';
import { createMusicPlayer, makeMusic, musicStep } from './music.js';
import { runawayFeel } from '../core/runawayshow.js';

const MASTER_LEVEL = 0.45; // playtest: 0.8 blasted the player at first launch
const REVERB_SEND_LEVEL = 0.25;
const IR_SECONDS = 2.2;
const NOISE_SECONDS = 2;
const LOOP_RAMP = 0.3; // seconds, per spec
const SCHED_AHEAD = 0.25; // seconds of lookahead for clock-scheduled layers

// Output ceiling: stacked one-shots overshoot the compressor. Untouched below `knee`, never above `ceil`.
export function limiterCurve(n = 4097, knee = 0.8, ceil = 0.891) {
  return Float32Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    return a <= knee ? x : Math.sign(x) * (knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)));
  });
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);

// Reverb darkness per environment: 0 = bright/short, 1 = dull/long.
const SPACE_DARK = { town: 0.25, mine: 0.75, chapel: 0.7, cavern: 0.55 };

export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxLevel = 1; // music bypasses `master`, so this scales effects and voices only
  let volume = 1; // claude: settings volume 0..1
  let muted = false;
  let masterLP = null;
  let comp = null;
  let limiter = null;
  let dryBus = null;
  let reverbSend = null;
  let convolver = null;
  let noiseBuf = null;
  let bank = null;
  let player = null, mix = makeMusic();
  let sampleBus = null;
  let space = 'town';
  let dead = false;

  // heartbeat tempo (bpm), driven by update() from oil level
  let heartBpm = 70;

  // loop bookkeeping
  const loops = Object.create(null); // name -> { gain, out, start(), stop(), tick(t), base }
  const active = Object.create(null); // name -> bool

  // next-event clocks for layers that schedule sub-events
  let nextClack = 0;
  let nextBeat = 0;
  let nextDrip = 0;

  // ------------------------------------------------------------- graph setup

  function buildIR(seconds, dark) {
    const len = Math.max(64, Math.floor(ctx.sampleRate * seconds));
    const pre = Math.floor(ctx.sampleRate * 0.012); // small pre-delay, avoids a click at t=0
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    const decayPow = 2.0 + dark * 2.5;
    const a = clamp(0.85 - dark * 0.7, 0.08, 0.95); // one-pole coefficient: duller = smaller
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decayPow);
        lp += ((Math.random() * 2 - 1) - lp) * a;
        d[i] = i < pre ? 0 : lp * env * 0.6;
      }
      // a couple of early reflections so hard surfaces read
      const er = [Math.floor(ctx.sampleRate * 0.019), Math.floor(ctx.sampleRate * 0.037)];
      for (let k = 0; k < er.length; k++) {
        const i = er[k] + (ch ? 37 : 0);
        if (i < len) d[i] += (k ? -0.22 : 0.3) * (1 - dark * 0.5);
      }
    }
    return buf;
  }

  function setSpace(next) {
    if (!ctx || next === space) return;
    space = next;
    const dark = SPACE_DARK[space] !== undefined ? SPACE_DARK[space] : 0.35;
    try {
      convolver.buffer = buildIR(IR_SECONDS, dark);
    } catch (e) {
      /* Convolution IR is cosmetic; ignore if the device rejects it. */
    }
  }

  function makeNoiseBuffer() {
    const len = Math.floor(ctx.sampleRate * NOISE_SECONDS);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    master = ctx.createGain();
    master.gain.value = MASTER_LEVEL * volume * (typeof sfxLevel === 'number' ? sfxLevel : 1);

    masterLP = ctx.createBiquadFilter();
    masterLP.type = 'lowpass';
    masterLP.frequency.value = 20000;
    masterLP.Q.value = 0.0001;

    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.22;

    limiter = ctx.createWaveShaper(); // no oversampling: its filters can ring past the ceiling
    limiter.curve = limiterCurve();

    master.connect(masterLP);
    masterLP.connect(comp);
    // music skips the master lowpass (the death sting plays while it closes); 3 s crossfade on the loops
    player = createMusicPlayer(ctx, comp, { prep: (c, b, name) => (name === 'death' ? b : seamless(c, b, 3)) });
    comp.connect(limiter);
    if (!muted) limiter.connect(ctx.destination);

    dryBus = ctx.createGain();
    dryBus.gain.value = 1;
    dryBus.connect(master);

    reverbSend = ctx.createGain();
    reverbSend.gain.value = REVERB_SEND_LEVEL;
    convolver = ctx.createConvolver();
    convolver.normalize = true;
    reverbSend.connect(convolver);
    convolver.connect(master);

    noiseBuf = makeNoiseBuffer();
    convolver.buffer = buildIR(IR_SECONDS, SPACE_DARK[space]);
    sampleBus = gainNode(1);
    route(sampleBus, 0.2);
    bank = createSampleBank(ctx);
    return true;
  }

  function ready() {
    return !!ctx && !dead;
  }

  // ------------------------------------------------------------- small helpers

  function gainNode(v) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }

  function noiseSource(rate) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    if (rate) s.playbackRate.value = rate;
    // random offset so repeated bursts do not phase-lock
    s._offset = Math.random() * (NOISE_SECONDS - 0.01);
    return s;
  }

  function startNoise(s, t0, dur) {
    s.start(t0, s._offset || 0);
    if (dur !== undefined) s.stop(t0 + dur);
  }

  // Connect a node to the dry bus and optionally to the reverb send.
  function route(node, wet) {
    node.connect(dryBus);
    if (wet > 0) {
      const s = gainNode(wet);
      node.connect(s);
      s.connect(reverbSend);
    }
  }

  // Percussive envelope on a GainNode: silence -> peak in `a` -> exponential decay to ~0 in `d`.
  function perc(param, t0, peak, a, d) {
    param.cancelScheduledValues(t0);
    param.setValueAtTime(0.0001, t0);
    param.linearRampToValueAtTime(peak, t0 + a);
    param.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  }

  // Filtered noise burst. opts: dur, type, freq, freqTo, q, gain, a, wet, rate, detune
  function noiseBurst(opts) {
    if (!ready()) return null;
    const t0 = opts.t0 !== undefined ? opts.t0 : ctx.currentTime;
    const dur = opts.dur !== undefined ? opts.dur : 0.1;
    const a = opts.a !== undefined ? opts.a : 0.002;
    const peak = opts.gain !== undefined ? opts.gain : 0.3;

    const src = noiseSource(opts.rate);
    const f = ctx.createBiquadFilter();
    f.type = opts.type || 'lowpass';
    f.Q.value = opts.q !== undefined ? opts.q : 1;
    f.frequency.setValueAtTime(opts.freq !== undefined ? opts.freq : 1000, t0);
    if (opts.freqTo !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqTo), t0 + dur);
    }
    const g = gainNode(0.0001);
    perc(g.gain, t0, peak, a, dur);

    src.connect(f);
    f.connect(g);
    route(g, opts.wet || 0);
    startNoise(src, t0, dur + a + 0.02);
    src.onended = () => {
      try { src.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* already gone */ }
    };
    return { src, f, g, t0 };
  }

  // Oscillator with optional exponential pitch sweep. opts: dur, type, f0, f1, gain, a, wet, detune,
  // vib (hz), vibDepth (cents), trem (hz), tremDepth (0..1)
  function tone(opts) {
    if (!ready()) return null;
    const t0 = opts.t0 !== undefined ? opts.t0 : ctx.currentTime;
    const dur = opts.dur !== undefined ? opts.dur : 0.2;
    const a = opts.a !== undefined ? opts.a : 0.004;
    const peak = opts.gain !== undefined ? opts.gain : 0.2;

    const osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.f0, t0);
    if (opts.detune) osc.detune.value = opts.detune;
    if (opts.f1 !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(10, opts.f1), t0 + dur);
    }

    let last = osc;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filter.type || 'lowpass';
      f.frequency.value = opts.filter.freq;
      f.Q.value = opts.filter.q !== undefined ? opts.filter.q : 1;
      osc.connect(f);
      last = f;
    }

    const g = gainNode(0.0001);
    perc(g.gain, t0, peak, a, dur);
    last.connect(g);

    // tremolo / vibrato modulators (self-stopping)
    const mods = [];
    if (opts.trem) {
      const lfo = ctx.createOscillator();
      const depth = gainNode(opts.tremDepth !== undefined ? opts.tremDepth : 0.5);
      lfo.frequency.value = opts.trem;
      lfo.connect(depth);
      depth.connect(g.gain);
      lfo.start(t0);
      lfo.stop(t0 + dur + a + 0.05);
      mods.push(lfo, depth);
    }
    if (opts.vib) {
      const lfo = ctx.createOscillator();
      const depth = gainNode(opts.vibDepth !== undefined ? opts.vibDepth : 20);
      lfo.frequency.value = opts.vib;
      lfo.connect(depth);
      depth.connect(osc.detune);
      lfo.start(t0);
      lfo.stop(t0 + dur + a + 0.05);
      mods.push(lfo, depth);
    }

    route(g, opts.wet || 0);
    osc.start(t0);
    osc.stop(t0 + dur + a + 0.05);
    osc.onended = () => {
      try {
        osc.disconnect(); g.disconnect();
        for (const m of mods) m.disconnect();
      } catch (e) { /* already gone */ }
    };
    return { osc, g, t0 };
  }

  function panTo(node, pan) {
    if (!ctx.createStereoPanner) { route(node, 0); return; }
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    node.connect(p);
    route(p, 0);
  }

  function ramp(param, target, time) {
    const t = ctx.currentTime;
    const cur = param.value;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
    else {
      param.cancelScheduledValues(t);
      param.setValueAtTime(cur, t);
    }
    param.linearRampToValueAtTime(target, t + (time || LOOP_RAMP));
  }

  // ------------------------------------------------------------- one-shots

  function shot(ev) {
    const t = ctx.currentTime;
    const p = rand(0.92, 1.08); // slight random pitch per shot
    // 1. sharp crack: 8 ms of noise through a highpass
    noiseBurst({ t0: t, dur: 0.008, a: 0.0005, type: 'highpass', freq: 1800 * p, q: 0.7, gain: 0.9, wet: 0.1 });
    // 2. low thump 90 -> 40 Hz
    tone({ t0: t, dur: 0.16, type: 'sine', f0: 90 * p, f1: 40, gain: 0.7, a: 0.002, wet: 0.05 });
    // 3. long dark tail: lowpassed noise, 0.6 s, sweeping down
    noiseBurst({ t0: t + 0.005, dur: 0.6, a: 0.004, type: 'lowpass', freq: 2600 * p, freqTo: 260, q: 0.9, gain: 0.34, wet: 0.5 });
  }

  function dryFire() {
    const t = ctx.currentTime;
    noiseBurst({ t0: t, dur: 0.006, a: 0.0005, type: 'bandpass', freq: 3400, q: 6, gain: 0.28 });
    noiseBurst({ t0: t + 0.085, dur: 0.006, a: 0.0005, type: 'bandpass', freq: 2900, q: 6, gain: 0.2 });
  }

  function reload() {
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      noiseBurst({
        t0: t + i * 0.055 + rand(-0.004, 0.004),
        dur: 0.012, a: 0.0005, type: 'bandpass', freq: rand(2200, 2900), q: 8, gain: 0.16, wet: 0.05
      });
    }
    // heavier final click as the cylinder locks
    noiseBurst({ t0: t + 0.42, dur: 0.04, a: 0.0005, type: 'bandpass', freq: 1400, q: 4, gain: 0.34, wet: 0.15 });
    tone({ t0: t + 0.42, dur: 0.06, type: 'triangle', f0: 420, f1: 260, gain: 0.1 });
  }

  function killed() {
    const t = ctx.currentTime;
    // crumbling ash: downward filtered hiss
    noiseBurst({ t0: t, dur: 0.7, a: 0.01, type: 'lowpass', freq: 5200, freqTo: 380, q: 0.8, gain: 0.3, wet: 0.35 });
    // low breathy groan 110 -> 55 with tremolo
    tone({
      t0: t + 0.02, dur: 0.55, type: 'sine', f0: 110, f1: 55, gain: 0.22, a: 0.03,
      trem: rand(14, 22), tremDepth: 0.6, wet: 0.3,
      filter: { type: 'lowpass', freq: 700, q: 1 }
    });
  }

  function hurt() {
    const t = ctx.currentTime;
    noiseBurst({ t0: t, dur: 0.06, a: 0.001, type: 'lowpass', freq: 700, q: 1.2, gain: 0.4 });
    tone({ t0: t, dur: 0.12, type: 'sine', f0: 160, f1: 80, gain: 0.3, a: 0.002 });
  }

  function claw() {
    noiseBurst({ t0: ctx.currentTime, dur: 0.25, a: 0.02, type: 'bandpass', freq: 2000, freqTo: 400, q: 2, gain: 0.26, wet: 0.2 });
  }

  function playerHitLight(scale) {
    const t = ctx.currentTime;
    const s = scale === undefined ? 1 : scale;
    noiseBurst({ t0: t, dur: 0.24, a: 0.002, type: 'lowpass', freq: 300, q: 1, gain: 0.55 * s, wet: 0.2 });
    tone({ t0: t, dur: 0.09, type: 'sine', f0: 120, f1: 60, gain: 0.35 * s, a: 0.002 });
    // tinnitus ring
    tone({ t0: t + 0.01, dur: 0.5, type: 'sine', f0: 3200, gain: 0.05 * s, a: 0.005, wet: 0.2 });
  }

  function playerHit() {
    playerHitLight(1);
  }

  function splat(scale) {
    const t = ctx.currentTime;
    const s = scale === undefined ? 1 : scale;
    noiseBurst({ t0: t, dur: 0.09, a: 0.001, type: 'lowpass', freq: 1300, freqTo: 400, q: 1.4, gain: 0.34 * s, wet: 0.15 });
    tone({ t0: t, dur: 0.08, type: 'sine', f0: 300, f1: 90, gain: 0.16 * s, a: 0.001 });
  }

  function spit() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const src = noiseSource(1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 4;
    // modulated bandpass = gurgle
    const lfo = ctx.createOscillator();
    const depth = gainNode(420);
    lfo.type = 'sine';
    lfo.frequency.value = rand(16, 26);
    lfo.connect(depth);
    depth.connect(bp.frequency);
    const g = gainNode(0.0001);
    perc(g.gain, t, 0.7, 0.01, 0.3); // claude: spit is a warning cue, was too quiet
    src.connect(bp); bp.connect(g);
    route(g, 0.15);
    startNoise(src, t, 0.34);
    lfo.start(t); lfo.stop(t + 0.34);
    src.onended = () => {
      try { src.disconnect(); bp.disconnect(); g.disconnect(); lfo.disconnect(); depth.disconnect(); } catch (e) {}
    };
  }

  function mothHit() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const src = noiseSource(1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1900;
    bp.Q.value = 2.5;
    // rapid AM
    const am = gainNode(0.5);
    const lfo = ctx.createOscillator();
    const depth = gainNode(0.5);
    lfo.type = 'sawtooth';
    lfo.frequency.value = rand(34, 48);
    lfo.connect(depth);
    depth.connect(am.gain);
    const g = gainNode(0.0001);
    perc(g.gain, t, 0.22, 0.004, 0.15);
    src.connect(bp); bp.connect(am); am.connect(g);
    route(g, 0.1);
    startNoise(src, t, 0.17);
    lfo.start(t); lfo.stop(t + 0.17);
    src.onended = () => {
      try { src.disconnect(); bp.disconnect(); am.disconnect(); g.disconnect(); lfo.disconnect(); depth.disconnect(); } catch (e) {}
    };
  }

  function oil() {
    const t = ctx.currentTime;
    tone({ t0: t, dur: 0.45, type: 'sine', f0: 880 * 0.985, f1: 880, gain: 0.12, a: 0.004, wet: 0.35 });
    tone({ t0: t + 0.01, dur: 0.35, type: 'sine', f0: 1320 * 0.985, f1: 1320, gain: 0.07, a: 0.004, wet: 0.35 });
  }

  function brazierLit() {
    const t = ctx.currentTime;
    // whoomph: lowpassed noise swell
    if (!ready()) return;
    const src = noiseSource(0.7);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.35);
    const g = gainNode(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.45, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    src.connect(lp); lp.connect(g);
    route(g, 0.3);
    startNoise(src, t, 0.55);
    src.onended = () => { try { src.disconnect(); lp.disconnect(); g.disconnect(); } catch (e) {} };
    // crackle
    for (let i = 0; i < 7; i++) {
      noiseBurst({
        t0: t + 0.12 + Math.random() * 0.7, dur: rand(0.006, 0.02), a: 0.0005,
        type: 'bandpass', freq: rand(1200, 3600), q: 5, gain: rand(0.05, 0.14), wet: 0.2
      });
    }
  }

  function flare() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const src = noiseSource(1);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.exponentialRampToValueAtTime(3200, t + 0.5);
    lp.Q.value = 0.9;
    const g = gainNode(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(lp); lp.connect(g);
    route(g, 0.3);
    startNoise(src, t, 0.65);
    src.onended = () => { try { src.disconnect(); lp.disconnect(); g.disconnect(); } catch (e) {} };
  }

  function thunder() {
    if (!ready()) return;
    const t = ctx.currentTime;
    const dur = 3;
    const src = noiseSource(0.55);
    // brown-ish: two lowpass stages in series
    const lp1 = ctx.createBiquadFilter();
    lp1.type = 'lowpass'; lp1.frequency.value = 170; lp1.Q.value = 0.7;
    const lp2 = ctx.createBiquadFilter();
    lp2.type = 'lowpass'; lp2.frequency.value = 240; lp2.Q.value = 0.6;
    // slow amplitude wobble
    const wob = gainNode(0.6);
    const lfo = ctx.createOscillator();
    const depth = gainNode(0.4);
    lfo.type = 'sine';
    lfo.frequency.value = rand(0.22, 0.4);
    lfo.connect(depth);
    depth.connect(wob.gain);
    const g = gainNode(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.7, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(lp1); lp1.connect(lp2); lp2.connect(wob); wob.connect(g);
    route(g, 0.45);
    startNoise(src, t, dur + 0.1);
    lfo.start(t); lfo.stop(t + dur + 0.1);
    src.onended = () => {
      try { src.disconnect(); lp1.disconnect(); lp2.disconnect(); wob.disconnect(); g.disconnect(); lfo.disconnect(); depth.disconnect(); } catch (e) {}
    };
  }

  function lightning() {
    if (!ready()) return;
    const t = ctx.currentTime;
    // immediate bright crack
    noiseBurst({ t0: t, dur: 0.03, a: 0.0005, type: 'highpass', freq: 2200, q: 0.8, gain: 0.7, wet: 0.4 });
    noiseBurst({ t0: t + 0.005, dur: 0.12, a: 0.001, type: 'bandpass', freq: 5200, q: 1.2, gain: 0.25, wet: 0.5 });
    // delayed roll
    const delay = rand(0.6, 1.4) * 1000;
    setTimeout(() => { if (ready()) thunder(); }, delay);
  }

  function stopStart() {
    const t = ctx.currentTime;
    const base = 220;
    const partials = [
      { m: 1, g: 0.10, d: 3.0 },
      { m: 2.76, g: 0.05, d: 1.8 },
      { m: 5.4, g: 0.025, d: 1.0 }
    ];
    for (const p of partials) {
      tone({ t0: t, dur: p.d, type: 'sine', f0: base * p.m, gain: p.g, a: 0.006, wet: 0.6 });
    }
  }

  function stopClear() {
    const t = ctx.currentTime;
    const chord = [110, 164.81, 220];
    for (let i = 0; i < chord.length; i++) {
      tone({
        t0: t + i * 0.03, dur: 1.4, type: 'sine', f0: chord[i], gain: 0.06, a: 0.25, wet: 0.5,
        filter: { type: 'lowpass', freq: 900, q: 0.7 }
      });
    }
    // a breath of air under it
    noiseBurst({ t0: t, dur: 1.2, a: 0.35, type: 'bandpass', freq: 500, freqTo: 260, q: 1.2, gain: 0.05, wet: 0.5 });
  }

  function timeout() {
    const t = ctx.currentTime;
    tone({ t0: t, dur: 1.6, type: 'sine', f0: 55, gain: 0.0001, a: 0.9, wet: 0.4 });
    // swell then release
    const g = tone({ t0: t, dur: 1.6, type: 'sawtooth', f0: 82.5, gain: 0.12, a: 1.0, wet: 0.4,
      filter: { type: 'lowpass', freq: 300, q: 1 } });
    if (g) {
      g.g.gain.cancelScheduledValues(t + 1.0);
      g.g.gain.setValueAtTime(0.12, t + 1.0);
      g.g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    }
  }

  function wailer() {
    if (bank.start('wail', sampleBus, { gain: 0.45, rate: rand(0.9, 1.05) })) return;
    if (!ready()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, t);
    osc.frequency.exponentialRampToValueAtTime(600, t + 1.0);
    // two formant bandpasses in parallel
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass'; f2.frequency.value = 1240; f2.Q.value = 8;
    const g = gainNode(0.0001);
    perc(g.gain, t, 0.5, 0.12, 1.0); // claude: the wail telegraphs a spit, was too quiet
    osc.connect(f1); osc.connect(f2);
    f1.connect(g); f2.connect(g);
    route(g, 0.5);
    osc.start(t); osc.stop(t + 1.2);
    osc.onended = () => { try { osc.disconnect(); f1.disconnect(); f2.disconnect(); g.disconnect(); } catch (e) {} };
  }

  // something moving where you are not looking: two dry scrapes from that side
  function threat(ev) {
    const t = ctx.currentTime;
    for (const [at, hz] of [[0, 1500], [0.13, 900]]) {
      const src = noiseSource(0.8);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = hz; bp.Q.value = 4;
      const g = gainNode(0.0001);
      perc(g.gain, t + at, 0.22, 0.01, 0.14);
      src.connect(bp); bp.connect(g);
      panTo(g, ev.pan || 0);
      startNoise(src, t + at, 0.22);
    }
  }

  // one filtered noise sweep from a side: the light tells (sear, let go, rush)
  function sweep(pan, at, f0, f1, dur, peak, q) {
    const t = ctx.currentTime + at;
    const src = noiseSource(0.9);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = gainNode(0.0001);
    perc(g.gain, t, peak, 0.01, dur);
    src.connect(bp); bp.connect(g);
    panTo(g, pan);
    startNoise(src, t, dur + 0.08);
  }
  // flesh meeting light: a sizzle that spits
  function sear(ev) {
    const pan = ev.pan || 0;
    sweep(pan, 0, 6500, 3000, 0.45, 0.22, 1.2);
    for (const at of [0.04, 0.11, 0.16, 0.27]) sweep(pan, at, 4200, 3800, 0.02, 0.3, 6);
  }
  // the light loses it: a low intake
  function unsear(ev) { sweep(ev.pan || 0, 0, 220, 900, 0.35, 0.2, 2); }
  // the lamp is guttering and it has started to run: a rising shriek
  function rush(ev) {
    sweep(ev.pan || 0, 0, 500, 1900, 0.5, 0.35, 9);
    sweep(ev.pan || 0, 0.02, 760, 2700, 0.45, 0.2, 12);
  }

  // the standoff: a church bell, struck once (inharmonic partials, long tail)
  function duelBell() {
    const t = ctx.currentTime;
    for (const [hz, peak, len] of [[392, 0.3, 1.8], [941, 0.16, 1.2], [1610, 0.08, 0.7]]) {
      const osc = ctx.createOscillator(), g = gainNode(0.0001);
      osc.frequency.value = hz;
      perc(g.gain, t, peak, 0.004, len);
      osc.connect(g); route(g, 0.35);
      osc.start(t); osc.stop(t + len + 0.05);
    }
  }

  // B7: one bell as the goal of a stop goes up (higher and shorter than the standoff bell)
  function goalBell() {
    const t = ctx.currentTime;
    for (const [hz, peak, len] of [[587, 0.24, 1.2], [1408, 0.1, 0.7]]) {
      const osc = ctx.createOscillator(), g = gainNode(0.0001);
      osc.frequency.value = hz;
      perc(g.gain, t, peak, 0.004, len);
      osc.connect(g); route(g, 0.35);
      osc.start(t); osc.stop(t + len + 0.05);
    }
  }

  // countdown ring (core/countdown.js): a clock tick that quickens, a bright chime on save, a low drop on fail
  function countTick(ev) {
    const hi = 1 - Math.min(1, ev && ev.frac != null ? ev.frac : 1);
    tone({ t0: ctx.currentTime, dur: 0.06, type: 'square', f0: 900 + 500 * hi, f1: 700 + 400 * hi, gain: 0.05, a: 0.002, wet: 0.1 });
  }
  function countSave() {
    const t = ctx.currentTime;
    tone({ t0: t, dur: 0.5, type: 'sine', f0: 660, f1: 660, gain: 0.1, a: 0.01, wet: 0.4 });
    tone({ t0: t + 0.1, dur: 0.6, type: 'sine', f0: 990, f1: 990, gain: 0.1, a: 0.01, wet: 0.4 });
  }
  function countFail() {
    tone({ t0: ctx.currentTime, dur: 0.9, type: 'sawtooth', f0: 180, f1: 60, gain: 0.12, a: 0.01, wet: 0.3, filter: { type: 'lowpass', freq: 600, q: 0.7 } });
  }

  function innocentHit() {
    const t = ctx.currentTime;
    tone({
      t0: t, dur: 0.9, type: 'sine', f0: 392, f1: 262, gain: 0.09, a: 0.02, wet: 0.5,
      filter: { type: 'lowpass', freq: 1400, q: 0.7 }
    });
    tone({ t0: t + 0.02, dur: 0.7, type: 'sine', f0: 196, f1: 131, gain: 0.05, a: 0.03, wet: 0.5 });
  }

  function playerDead() {
    if (!ready()) return;
    const t = ctx.currentTime;
    // master lowpass sweeps down to 200 Hz over 2 s
    masterLP.frequency.cancelScheduledValues(t);
    masterLP.frequency.setValueAtTime(masterLP.frequency.value, t);
    masterLP.frequency.exponentialRampToValueAtTime(200, t + 2);
    // heartbeat stops
    loop('heartbeat', false, 0);
    // a last low collapse under the muffling
    tone({ t0: t, dur: 2.2, type: 'sine', f0: 70, f1: 32, gain: 0.25, a: 0.05, wet: 0.3 });
    noiseBurst({ t0: t, dur: 1.6, a: 0.02, type: 'lowpass', freq: 900, freqTo: 180, gain: 0.2, wet: 0.4 });
  }

  // ---- player-action feedback ----
  const click = (freq, gain, at = 0, q = 7) => noiseBurst({ t0: ctx.currentTime + at, dur: 0.012, a: 0.0005, type: 'bandpass', freq, q, gain });
  const blip = (f0, f1, gain, dur = 0.08, type = 'triangle', at = 0) => tone({ t0: ctx.currentTime + at, dur, type, f0, f1, gain, a: 0.002 });
  const feedback = {
    hit: () => { click(2100, 0.5); blip(900, 600, 0.12, 0.05); },
    killConfirm: () => { click(1500, 0.4); blip(330, 110, 0.3, 0.16, 'sine'); },
    headshotDing: () => { blip(1568, 1568, 0.14, 0.35, 'sine'); blip(2349, 2349, 0.08, 0.3, 'sine', 0.03); },
    grabBang: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.18, a: 0.001, type: 'bandpass', freq: 900, freqTo: 300, q: 4, gain: 0.7, wet: 0.3 }); blip(180, 70, 0.2, 0.5, 'square'); },
    grabDrop: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.25, a: 0.001, type: 'lowpass', freq: 600, freqTo: 100, q: 1, gain: 0.6, wet: 0.3 }); },
    grabGulp: () => { blip(260, 90, 0.35, 0.5, 'sine'); blip(200, 60, 0.3, 0.4, 'sine', 0.15); },
    secretTick: () => { blip(2600, 2400, 0.05, 0.04, 'sine'); }, // P9: one soft tick when a secret is in the open
    // D1: every event the core emits gets a sound (or is listed as silent in test/mix.test.js)
    bossTelegraph: () => { blip(70, 140, 0.45, 0.6, 'sawtooth'); },
    bossSummon: () => { blip(180, 90, 0.35, 0.5, 'sawtooth'); noiseBurst({ dur: 0.4, a: 0.05, type: 'bandpass', freq: 600, freqTo: 200, q: 2, gain: 0.25 }); },
    bossSpit: () => { noiseBurst({ dur: 0.2, a: 0.005, type: 'bandpass', freq: 1400, freqTo: 500, q: 2, gain: 0.3 }); },
    bossDrain: () => { blip(300, 60, 0.3, 0.9, 'sine'); },
    bossSnuff: () => { noiseBurst({ dur: 0.35, a: 0.002, type: 'lowpass', freq: 800, freqTo: 80, q: 1, gain: 0.4 }); },
    bossDead: () => { blip(160, 30, 0.5, 2.2, 'sawtooth'); noiseBurst({ dur: 1.6, a: 0.01, type: 'lowpass', freq: 600, freqTo: 60, q: 1, gain: 0.4 }); },
    heartHit: () => { blip(95, 50, 0.5, 0.25, 'sine'); },
    heartHurt: () => { blip(110, 40, 0.55, 0.4, 'sine'); noiseBurst({ dur: 0.15, a: 0.001, type: 'lowpass', freq: 900, freqTo: 200, q: 1, gain: 0.3 }); },
    heartChip: () => { click(1800, 0.3, 0, 10); blip(140, 120, 0.2, 0.1, 'sine'); },
    heartBroken: () => { click(900, 0.6, 0, 6); blip(80, 30, 0.5, 0.7, 'sine'); },
    heartShielded: () => { click(3200, 0.4, 0, 14); blip(500, 480, 0.15, 0.2); },
    windupKill: () => { blip(660, 990, 0.3, 0.18); },
    windupBreak: () => { blip(520, 780, 0.25, 0.15); },
    pursuerStart: () => { blip(55, 45, 0.5, 1.4, 'sawtooth'); noiseBurst({ dur: 1.2, a: 0.3, type: 'lowpass', freq: 200, freqTo: 120, q: 1, gain: 0.3 }); },
    levelComplete: () => { blip(262, 262, 0.3, 1.2, 'sine'); blip(330, 330, 0.25, 1.2, 'sine', 0.15); blip(392, 392, 0.25, 1.4, 'sine', 0.3); },
    lit: () => { noiseBurst({ dur: 0.25, a: 0.02, type: 'bandpass', freq: 500, freqTo: 1400, q: 1, gain: 0.2 }); },
    dispel: () => { noiseBurst({ dur: 0.3, a: 0.01, type: 'highpass', freq: 1200, freqTo: 400, q: 1, gain: 0.2 }); },
    snuffEnd: () => { blip(200, 400, 0.2, 0.3); },
    gunTaken: () => { click(900, 0.7, 0, 5); blip(150, 70, 0.5, 0.18); click(1700, 0.65, 0.16, 6); blip(220, 110, 0.35, 0.14, 'square', 0.16); },
    gunEmpty: () => { click(700, 0.5, 0, 4); noiseBurst({ t0: ctx.currentTime + 0.18, dur: 0.16, a: 0.001, type: 'bandpass', freq: 800, freqTo: 250, q: 2, gain: 0.45 }); },
    crate: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.14, a: 0.001, type: 'lowpass', freq: 1800, freqTo: 250, q: 1, gain: 0.55 }); },
    cleanWork: () => { click(1800, 0.4); click(2400, 0.4, 0.12); },
    crawlDust: () => { noiseBurst({ dur: 0.18, a: 0.01, type: 'bandpass', freq: 1400, freqTo: 800, q: 2, gain: 0.12 }); }, // the scrape of it on the roof
    crawlTell: () => { noiseBurst({ dur: 0.3, a: 0.05, type: 'bandpass', freq: 300, freqTo: 700, q: 3, gain: 0.25 }); },
    spitSplash: () => { noiseBurst({ dur: 0.12, a: 0.002, type: 'bandpass', freq: 1000, freqTo: 400, q: 2, gain: 0.25 }); },
    untouched: () => { blip(220, 218, 0.9, 0.4, 'sine'); blip(110, 109, 1.2, 0.35, 'sine', 0.05); },
    streakBroken: () => { blip(90, 40, 0.5, 0.6, 'sawtooth'); noiseBurst({ t0: ctx.currentTime, dur: 0.4, a: 0.001, type: 'lowpass', freq: 400, freqTo: 60, q: 1, gain: 0.5 }); },
    wallHit: () => { noiseBurst({ t0: ctx.currentTime + 0.05, dur: 0.09, a: 0.001, type: 'lowpass', freq: 1500, freqTo: 300, q: 1, gain: 0.3, wet: 0.3 }); },
    denied: () => { blip(150, 140, 0.2, 0.07, 'square'); blip(120, 110, 0.2, 0.09, 'square', 0.1); },
    blocked: () => { click(3200, 0.45, 0, 14); blip(620, 590, 0.16, 0.25); },
    duckDown: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.14, a: 0.01, type: 'lowpass', freq: 900, freqTo: 200, q: 0.7, gain: 0.25 }); },
    duckUp: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.12, a: 0.02, type: 'lowpass', freq: 300, freqTo: 1100, q: 0.7, gain: 0.18 }); },
    hitFlesh: () => { blip(150, 70, 0.1, 0.35, 'sine'); },
    hitCloth: () => { blip(110, 60, 0.09, 0.3, 'triangle'); },
    whizz: () => { blip(2400, 700, 0.14, 0.12, 'sine'); },
    noEffect: () => { blip(620, 590, 0.16, 0.45); },
    pursuerReach: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.7, a: 0.2, type: 'lowpass', freq: 160, freqTo: 80, q: 1, gain: 0.7 }); blip(60, 40, 0.7, 0.4, 'sine'); },
    pursuerHurt: () => { blip(320, 90, 0.2, 0.4, 'sawtooth'); },
    pursuerDull: () => { blip(180, 170, 0.12, 0.3, 'square'); },
    pursuerBite: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.35, a: 0.005, type: 'lowpass', freq: 400, q: 1, gain: 0.7 }); },
    pursuerBurnt: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.6, a: 0.02, type: 'highpass', freq: 2500, q: 1, gain: 0.35 }); },
    beamWarn: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.5, a: 0.05, type: 'lowpass', freq: 500, q: 2, gain: 0.3 }); },
    beamHit: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.3, a: 0.005, type: 'lowpass', freq: 250, q: 1, gain: 0.6 }); },
    shutter: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.12, a: 0.005, type: 'bandpass', freq: 1800, q: 3, gain: 0.25 }); },
    freezeHiss: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.4, a: 0.02, type: 'highpass', freq: 3500, q: 0.7, gain: 0.2 }); },
    buckBoom: () => { noiseBurst({ t0: ctx.currentTime, dur: 0.25, a: 0.001, type: 'lowpass', freq: 500, freqTo: 80, q: 1, gain: 0.7, wet: 0.3 }); },
    leverCock: () => { click(1400, 0.5); blip(300, 180, 0.12, 0.3); setTimeout(() => click(2000, 0.45), 110); },
    uiClick: () => { click(2600, 0.3); blip(520, 390, 0.08, 0.05); },
  };

  const flamesOut = () => blip(620, 150, 0.4, 0.22); // J1: the streak's flames go out, a falling tone
  const silent = () => {}; // sample-only sounds
  const bellUp = () => blip(1180, 1170, 0.6, 0.14); // J3: the bell comes out, a soft chime
  const finisherThud = () => { noiseBurst({ t0: ctx.currentTime, dur: 0.45, a: 0.002, type: 'lowpass', freq: 220, freqTo: 50, q: 1, gain: 0.8, wet: 0.25 }); blip(95, 38, 0.45, 0.5); }; // J4: under the kill sound
  const ONE_SHOTS = { finisher: finisherThud, bellUp, bellRung: () => { goalBell(); duelBell(); }, flamesOut, countTick, countSave, countFail, countStart: silent, countHit: silent, goalBell, sear, unsear, rush, threat, duelBell, duelStill: silent, duelFoul: silent, duelWon: silent, passStart: silent, passLamp: silent, behind: silent, escortStart: silent, escortLost: silent, escortSaved: silent, grab: silent, cue: silent, ropeCut: silent, crush: silent, setFail: silent, setSuccess: silent, find: silent, stopGrade: silent, comboStep: silent, comboBroken: silent,
    ...feedback,
    shot,
    dryFire,
    reload,
    killed,
    hurt,
    claw,
    playerHit,
    spit,
    spitShot: () => splat(1),
    spitHit: () => { splat(0.8); playerHitLight(0.55); },
    mothHit,
    oil,
    brazierLit,
    flare,
    lightning,
    switch: () => { click(1400, 0.5); blip(300, 180, 0.12, 0.3); setTimeout(() => click(2000, 0.45), 110); }, // A3: the points lever
    doorBang: () => { click(300, 0.8); blip(150, 60, 0.3, 0.5); }, // A4: the cart bumps the passage doors
    stopStart,
    stopClear,
    timeout,
    wail: wailer,
    shriek: silent, runawayStart: silent, brakeHit: silent, leap: silent, snuff: silent, brakeSnap: silent, brakeHeld: silent, crash: silent, blackout: silent, pewTurn: silent,
    m_quickDraw: silent, m_chain: silent, m_justInTime: silent, m_trickShot: silent, m_theLastWick: silent, m_perfect: silent,
    bossRise: silent, bossSweep: silent, bossStagger: silent, bossDying: silent,
    innocentHit,
    playerDead
    // 'miss' is deliberately absent: silence.
  };

  // one-shots with a recorded version: event name -> [file, gain]
  const SAMPLED = { grab: ['lurch_breath', 0.9], escortLost: ['lurch_breath', 0.9], cue: ['drag_wood', 0.9], ropeCut: ['rope_snap', 0.8], crush: ['beam_fall', 1], setFail: ['beam_fall', 0.9], setSuccess: ['crumble', 0.5], shot: ['shot', 0.8], reload: ['reload', 1.2], killed: ['crumble', 0.4], spit: ['spit', 0.5], noEffect: ['noeffect', 0.7], freezeHiss: ['freeze_hiss', 0.5], beamWarn: ['drag_wood', 0.8], beamHit: ['beam_fall', 0.9], doorBang: ['beam_fall', 0.7], shutter: ['lurch_breath', 0.6],
    hitFlesh: ['hit_flesh', 0.6], hitCloth: ['hit_cloth', 0.7], wallHit: ['ricochet', 0.45], whizz: ['whizz', 0.45], headshotDing: ['headshot', 0.7],
    stopGrade: ['stamp', 0.8], find: ['find', 0.7], comboStep: ['combo_step', 0.5], comboBroken: ['combo_break', 0.6],
    shriek: ['shriek', 0.8], runawayStart: ['brakeSnap', 0.8], leap: ['leap', 0.7], snuff: ['snuff', 0.8], brakeSnap: ['brakeSnap', 0.8], brakeHeld: ['brakeHeld', 0.7], crash: ['crash', 0.9], blackout: ['blackout', 0.9], pewTurn: ['pewTurn', 0.8],
    m_quickDraw: ['m_quickDraw', 0.7], m_chain: ['m_chain', 0.6], m_justInTime: ['m_justInTime', 0.7], m_trickShot: ['m_trickShot', 0.7], m_theLastWick: ['m_theLastWick', 0.9], m_perfect: ['m_perfect', 0.7],
    bossRise: ['boss_rise', 0.9], bossSweep: ['boss_sweep', 0.7], bossStagger: ['boss_hurt', 0.8], bossDying: ['boss_hurt', 0.9] };
  const SAMPLED_LOOPS = { cart: ['cart', 1.5], lantern: ['hiss', 2], rain: ['wind', 2.5], drone: ['drone', 3] };

  function buildSampleLoop(file, gain) {
    const out = gainNode(0);
    route(out, 0.15);
    bank.start(file, out, { gain, loop: true });
    return { out, sampled: true };
  }

  function play(name, ev) {
    if (!ready()) return; // no context yet, or unknown/closed
    const fn = ONE_SHOTS[name];
    if (!fn) return; // ignore unknown names silently
    try {
      const s = SAMPLED[name];
      if (s && bank.start(s[0], sampleBus, { gain: s[1], rate: name === 'comboStep' ? stepRate(ev?.n) : rand(0.94, 1.06) })) return;
      fn(ev || {});
    } catch (e) {
      /* a bad event must never break the frame */
    }
  }

  // creature voices: audio/voices.js picks the sound, side and distance; silent until the files have loaded
  const VOICE_LEVEL = { idle: 0.2, spawn: 0.35, attack: 0.45, hurt: 0.3, death: 0.4 };
  function voice(c) {
    if (ready()) bank.start(c.name, sampleBus, { gain: c.gain * VOICE_LEVEL[c.kind], rate: c.rate, pan: c.pan });
  }

  // ------------------------------------------------------------- loops

  // Each loop voice is built once and kept alive; only its gain is ramped.
  function buildCart() {
    const out = gainNode(0);
    route(out, 0.15);
    const src = noiseSource(0.9);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.9;
    // rhythmic AM at ~6 Hz
    const am = gainNode(0.55);
    const lfo = ctx.createOscillator();
    const depth = gainNode(0.45);
    lfo.type = 'sine'; lfo.frequency.value = 6;
    lfo.connect(depth); depth.connect(am.gain);
    src.connect(lp); lp.connect(am); am.connect(out);
    src.start(); lfo.start();
    return {
      out,
      start() {},
      stop() {},
      tick(t) {
        // occasional clack as wheels cross a joint
        if (t >= nextClack) {
          nextClack = t + rand(0.35, 1.3);
          noiseBurst({
            t0: t + rand(0, 0.05), dur: rand(0.02, 0.05), a: 0.001,
            type: 'bandpass', freq: rand(500, 1100), q: 3, gain: rand(0.06, 0.16), wet: 0.3
          });
        }
      }
    };
  }

  function buildLantern() {
    const out = gainNode(0);
    route(out, 0.1);
    const src = noiseSource(0.8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.8;
    // slow flicker
    const am = gainNode(0.8);
    const lfo = ctx.createOscillator();
    const depth = gainNode(0.2);
    lfo.type = 'sine'; lfo.frequency.value = 3.3;
    lfo.connect(depth); depth.connect(am.gain);
    src.connect(lp); lp.connect(am); am.connect(out);
    src.start(); lfo.start();
    return { out, start() {}, stop() {}, tick() {} };
  }

  function buildHeartbeat() {
    const out = gainNode(0);
    route(out, 0.1);
    return {
      out,
      start() {},
      stop() {},
      tick(t) {
        if (nextBeat < t) nextBeat = t + 0.05;
        const period = 60 / clamp(heartBpm, 40, 200);
        while (nextBeat < t + SCHED_AHEAD) {
          const at = nextBeat;
          // lub
          tone({ t0: at, dur: 0.14, type: 'sine', f0: 62, f1: 44, gain: 0.5, a: 0.006, wet: 0.05 });
          // dub
          tone({ t0: at + period * 0.32, dur: 0.1, type: 'sine', f0: 54, f1: 40, gain: 0.3, a: 0.006, wet: 0.05 });
          nextBeat += period;
        }
      }
    };
  }

  function buildRain() {
    const out = gainNode(0);
    route(out, 0.2);
    const src = noiseSource(1);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 1200; hp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 7000; lp.Q.value = 0.5;
    src.connect(hp); hp.connect(lp); lp.connect(out);
    src.start();
    return {
      out,
      start() {},
      stop() {},
      tick(t) {
        if (nextDrip < t) nextDrip = t + 0.1;
        while (nextDrip < t + SCHED_AHEAD) {
          noiseBurst({
            t0: nextDrip, dur: rand(0.01, 0.03), a: 0.001,
            type: 'bandpass', freq: rand(900, 2600), q: 6, gain: rand(0.03, 0.09), wet: 0.3
          });
          nextDrip += rand(0.08, 0.4);
        }
      }
    };
  }

  function buildDrone() {
    const out = gainNode(0);
    route(out, 0.35);
    const o1 = ctx.createOscillator();
    o1.type = 'sine'; o1.frequency.value = 55;
    const o2 = ctx.createOscillator();
    o2.type = 'sine'; o2.frequency.value = 55.4; // detuned beat
    const og = gainNode(0.5);
    o1.connect(og); o2.connect(og); og.connect(out);
    // slow filtered noise underneath
    const src = noiseSource(0.5);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 180; lp.Q.value = 1.2;
    const lfo = ctx.createOscillator();
    const depth = gainNode(90);
    lfo.type = 'sine'; lfo.frequency.value = 0.07;
    lfo.connect(depth); depth.connect(lp.frequency);
    const ng = gainNode(0.35);
    src.connect(lp); lp.connect(ng); ng.connect(out);
    o1.start(); o2.start(); src.start(); lfo.start();
    return { out, start() {}, stop() {}, tick() {} };
  }

  const BUILDERS = {
    cart: buildCart,
    lantern: buildLantern,
    heartbeat: buildHeartbeat,
    rain: buildRain,
    drone: buildDrone
  };

  // Per-layer nominal level, scaled by the caller's gain argument.
  const BASE = { cart: 0.16, lantern: 0.05, heartbeat: 0.5, rain: 0.09, drone: 0.22 };

  function loop(name, on, gain) {
    if (!ready()) return;
    const build = BUILDERS[name];
    if (!build) return;
    let L = loops[name];
    const s = SAMPLED_LOOPS[name];
    const useSample = s && bank.has(s[0]);
    // a synth voice built before its file arrived is swapped out once it has
    if (!L || (useSample && !L.sampled)) {
      if (L) L.out.disconnect();
      L = loops[name] = useSample ? buildSampleLoop(s[0], s[1]) : build();
    }
    const target = on ? (gain === undefined ? 1 : gain) * (BASE[name] || 1) : 0;
    ramp(L.out.gain, clamp(target, 0, 1), LOOP_RAMP);
    active[name] = !!on;
    if (!on) L.out.gain.setValueAtTime(L.out.gain.value, ctx.currentTime);
  }

  // ------------------------------------------------------------- update

  let prevAmmo = null;

  function update(dt, game) {
    if (!ready() || !game) return;
    const t = ctx.currentTime;
    const player = game.player || {};
    const level = game.level || {};

    // reverb character follows the environment
    if (level.set && level.set !== space) setSpace(level.set);

    // auto-reload: ammo climbing back to full
    if (typeof player.ammo === 'number') {
      if (prevAmmo !== null && prevAmmo < 6 && player.ammo >= 6) play('reload');
      prevAmmo = player.ammo;
    }

    // cart: rail rattle while riding
    loop('cart', game.phase === 'riding');

    // lantern: on while there is oil; gain follows oil, stutters when low
    const oil = typeof player.oil === 'number' ? player.oil : 0;
    const oil01 = clamp(oil / 60, 0, 1);
    if (oil > 0) {
      let g = 0.35 + 0.65 * oil01;
      if (oil < 25) {
        // random dips: the flame gutters
        if (Math.random() < clamp((25 - oil) / 25, 0, 1) * 0.25) g *= rand(0.15, 0.5);
      }
      loop('lantern', true, g);
    } else {
      loop('lantern', false);
    }

    // heartbeat: kicks in under 25 oil, tempo rises to 120 bpm as oil hits 0
    const breath = game.player.shut ? game.player.breath / 3 : 1; // held breath: the heart climbs
    if (oil > 0 && (oil < 25 || game.player.shut)) {
      heartBpm = game.player.shut ? 70 + 55 * (1 - breath) : 70 + (120 - 70) * (1 - oil / 25);
      loop('heartbeat', true, game.player.shut ? 0.9 : 0.5 + 0.5 * (1 - oil / 25));
    } else {
      heartBpm = 70;
      loop('heartbeat', false);
    }

    // rain outdoors
    const wind = runawayFeel(game.runaway).wind; // F7: wind roars as the runaway cart speeds up
    loop('rain', !!level.outdoor || wind > 0, Math.max(level.outdoor ? 1 : 0, wind));

    // dread drone: rises with nearby threats
    let near = 0;
    if (Array.isArray(game.enemies)) {
      for (const e of game.enemies) {
        if (e && e.alive && e.state !== 'waiting') near++;
      }
    }
    const danger = clamp(near / 8, 0, 1);
    loop('drone', danger > 0.001 || game.phase === 'riding', 0.25 + 0.75 * danger);

    // clock-scheduled sub-events for the active layers
    for (const name in loops) {
      if (active[name] && loops[name].tick) {
        try { loops[name].tick(t); } catch (e) { /* keep the frame alive */ }
      }
    }
  }

  // ------------------------------------------------------------- public api

  // silent while the game is not the window in front: the context stops, and nothing may wake it until you are back
  let away = false;
  function setAway(on) {
    away = on;
    if (!ctx || dead) return;
    const p = on ? ctx.suspend?.() : ctx.resume?.();
    p?.catch?.(() => {});
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    addEventListener('blur', () => setAway(true));
    addEventListener('focus', () => setAway(document.hidden));
    document.addEventListener('visibilitychange', () => setAway(document.hidden));
  }

  function resume() {
    if (dead || away) return;
    if (!ctx) {
      if (!init()) return;
    }
    if (ctx.state === 'suspended' && ctx.resume) {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  }

  // claude: debug meter (tools/smoke.js): peak level at the output over the next ms milliseconds
  async function debugPeak(ms = 300) {
    if (!ctx) return -1;
    if (!debugPeak.an) { debugPeak.an = ctx.createAnalyser(); debugPeak.an.fftSize = 2048; limiter.connect(debugPeak.an); }
    const buf = new Float32Array(2048);
    let peak = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      debugPeak.an.getFloatTimeDomainData(buf);
      for (const v of buf) peak = Math.max(peak, Math.abs(v));
      await new Promise((r) => setTimeout(r, 20));
    }
    return peak;
  }
  // Test mute: cut the speakers only; debugPeak taps the limiter, so QA tools can still meter silently.
  function setMuted(m) {
    muted = !!m;
    if (!ctx || !limiter) return;
    try { limiter.disconnect(ctx.destination); } catch { /* was not connected */ }
    if (!muted) limiter.connect(ctx.destination);
  }
  // create the (suspended) context early so samples are fetched and decoded before the first click
  async function preload() {
    if (!ctx && !init()) return;
    await bank.ready;
  }
  function music(input, dt, level) {
    if (!ctx || dead) return;
    mix = musicStep(mix, input, dt);
    player.set(mix, level * volume);
  }
  function setVolume(v, sfx = 1) { volume = v; sfxLevel = sfx; if (master) master.gain.value = MASTER_LEVEL * v * sfx; }
  // P1: back to a clean sound after a death: lowpass open again, every loop off
  function reset() {
    if (!ready()) return;
    const t = ctx.currentTime;
    masterLP.frequency.cancelScheduledValues(t);
    masterLP.frequency.setValueAtTime(masterLP.frequency.value, t);
    masterLP.frequency.linearRampToValueAtTime(20000, t + 0.05);
    for (const name in loops) loop(name, false, 0);
  }
  return { resume, reset, play, voice, music, has: (n) => !!bank?.has(n), loop, update, setVolume, setMuted, preload, debugPeak, get state() { return ctx ? ctx.state : 'none'; } };
}
