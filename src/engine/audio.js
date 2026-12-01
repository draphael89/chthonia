// Procedural Web Audio engine for Chthonia: no files to load, nothing to license.
// Everything is shaped noise, filtered bursts, and pitched/inharmonic sines & triangles.
//
// Sound has its own seeded generator. It draws from it freely (crackle timing, noise
// offsets, micro-variations per one-shot), so it can never perturb simulation determinism.
//
// Nothing touches window or AudioContext until unlock(), so Node can import this cleanly,
// a browser without Web Audio gets a safe no-op, and tools/clip.mjs --sound can render
// tick-by-tick through an OfflineAudioContext proxy.

import { createRng } from './rng.js';

const LOOKAHEAD = 0.3;  // seconds of crackles booked ahead: survives a dropped frame or slow tab
const SMOOTH = 0.12;    // time constant of every ambience change; per-frame steps would zipper
const FADE = 0.03;      // mute and volume time constant: fast, but slow enough not to click
const AMB = 0.3;        // ambience bus; full bank sits near -24 dBFS

const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/**
 * @param {{ seed?: number, muted?: boolean, volume?: number }} [opts]
 */
export function createAudio(opts = {}) {
  const rng = createRng((opts.seed ?? 0x50f7) >>> 0);
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {any} */
  let n = null;  // the node graph, built once on the first unlock
  let muted = !!opts.muted, volume = clamp01(opts.volume ?? 0.8);
  const want = { fire: 0, river: 0, wind: 0, mood: '' };
  let nextCrackle = 0;
  let down = false;  // the hero has fallen: ambience stays ducked until rise

  const AC = () => (typeof globalThis !== 'undefined' && (globalThis.AudioContext ?? /** @type {any} */ (globalThis).webkitAudioContext)) || null;
  const outLevel = () => (muted ? 0 : volume * volume);  // squared so the slider feels even
  const glide = (p, v, tc = SMOOTH) => p.setTargetAtTime(v, ctx.currentTime, tc);

  /** Seconds of noise from the seeded generator. Brown is white integrated with a leak: a deep rumble. */
  function noiseBuffer(secs, brown) {
    const len = Math.floor(ctx.sampleRate * secs), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let acc = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const w = rng.float() * 2 - 1;
      d[i] = brown ? (acc = acc * 0.995 + w * 0.06) : w;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    if (brown && peak > 0) for (let i = 0; i < len; i++) d[i] /= peak;
    // fade the seam so the loop point does not tick
    const f = Math.min(256, len >> 2);
    for (let i = 0; i < f; i++) { const k = i / f; d[i] *= k; d[len - 1 - i] *= k; }
    return buf;
  }

  /**
   * Transfer curve over input -2..2 (the trim halves it first): straight up to KNEE, then a
   * tanh shoulder that never quite reaches CEIL. Single sounds sit below the knee untouched;
   * only stacks are bent. Inputs past 2 hold at the curve's end, still under CEIL.
   */
  function softClip() {
    const KNEE = 0.45, CEIL = 0.7, N = 4097, c = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = ((i / (N - 1)) * 2 - 1) * 2, m = Math.abs(x);
      c[i] = Math.sign(x) * (m <= KNEE ? m : KNEE + (CEIL - KNEE) * Math.tanh((m - KNEE) / (CEIL - KNEE)));
    }
    return c;
  }

  function filter(type, freq, q = 0.707) {
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    return f;
  }
  function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  /** Connect a chain left to right; returns the last node. */
  const chain = (...nodes) => { for (let i = 1; i < nodes.length; i++) nodes[i - 1].connect(nodes[i]); return nodes[nodes.length - 1]; };
  /** A gain feeding `dest`, returned so its level can be moved. */
  const level = (v, dest) => { const g = gain(v); g.connect(dest); return g; };

  /** A looping noise source started at a random point, so layers sharing a buffer never line up. */
  function loop(buf) {
    const s = ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.start(0, rng.range(0, buf.duration));
    return s;
  }

  /**
   * Slow drift on a parameter: two or three sines at unrelated rates summed, so the movement
   * never repeats in any span a player would notice. Depths add to less than the base value.
   */
  function drift(param, base, parts) {
    param.value = base;
    for (const [lo, hi, depth] of parts) {
      const o = ctx.createOscillator();
      o.frequency.value = rng.range(lo, hi);
      chain(o, gain(depth), param);
      o.start(ctx.currentTime + rng.range(0, 4));
    }
  }

  function build() {
    const white = noiseBuffer(6, false), brown = noiseBuffer(6, true);
    // Bus -> soft compressor -> fixed trim -> soft clip -> volume/mute -> speakers.
    const bus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.25;
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.oversample = 'none';
    const out = gain(outLevel());
    chain(bus, comp, gain(0.5), clip, out, ctx.destination);
    const duck = level(1, bus), amb = level(AMB, duck);

    // River: low body + wandering lapping band
    const river = level(0, amb);
    const body = gain(0), lap = gain(0), lapF = filter('bandpass', 650, 1.4);
    chain(loop(brown), filter('lowpass', 240), body, river);
    chain(loop(white), lapF, filter('lowpass', 1800), lap, river);
    drift(body.gain, 0.9, [[0.04, 0.07, 0.3], [0.09, 0.15, 0.2]]);
    drift(lap.gain, 0.16, [[0.17, 0.27, 0.06], [0.35, 0.55, 0.05], [0.7, 1.1, 0.025]]);
    drift(lapF.frequency, 650, [[0.05, 0.09, 180], [0.21, 0.33, 90]]);

    // Fire bed: warm roar under the scheduled crackles
    const fire = level(0, amb);
    const bed = gain(0);
    chain(loop(brown), filter('highpass', 50), filter('lowpass', 420), bed, fire);
    drift(bed.gain, 0.55, [[0.9, 1.5, 0.12], [2.3, 3.4, 0.08], [0.2, 0.35, 0.1]]);

    // Wind: soft band of noise whose centre rises with gusts
    const wind = level(0, amb);
    const windF = filter('bandpass', 380, 0.9);
    chain(loop(white), windF, wind);
    drift(windF.Q, 0.9, [[0.1, 0.2, 0.25]]);

    // Bardo sanctuary stillness: hushed harmonic fifth with slow breathing shimmer
    const bardo = level(0, amb);
    const bardoF = filter('lowpass', 420, 0.7);
    const bardoBreath = gain(0);
    for (const [hz, amp] of [[146.83, 0.085], [147.2, 0.055], [220.0, 0.045]]) {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = hz;
      chain(o, gain(amp), bardoF);
      o.start(0);
    }
    chain(bardoF, bardoBreath, bardo);
    drift(bardoBreath.gain, 0.72, [[0.05, 0.08, 0.2], [0.11, 0.17, 0.12]]);
    chain(loop(white), filter('bandpass', 520, 1.8), gain(0.03), bardo);

    // Deep surge / cavern resonance: Boss Ford low river pulse & Basalt Cairn hollow breath
    const surge = level(0, amb);
    const surgeBody = gain(0);
    chain(loop(brown), filter('lowpass', 145, 0.9), surgeBody, surge);
    drift(surgeBody.gain, 0.75, [[0.07, 0.12, 0.25], [0.18, 0.28, 0.15]]);
    for (const [hz, amp] of [[55.0, 0.09], [55.55, 0.07]]) {
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.value = hz;
      chain(o, gain(amp), surge);
      o.start(0);
    }

    n = { bus, amb, duck, out, river, fire, wind, windF, bardo, surge, white, brown };
    if (typeof setInterval === 'function') setInterval(bookCrackles, 100);
    setLayers(want.fire, want.river, want.wind, want.mood, true);
  }

  function moodTargets(fire, river, wind, mood) {
    let f = fire, r = river, w = wind, b = 0, s = 0;
    switch (mood) {
      case 'bardo_sanctuary':
        f = fire * 0.24; r = 0; w = Math.min(0.15, wind * 0.25 + 0.04); b = 1; s = 0; break;
      case 'reed_shoals':
        r = clamp01(river * 1.15); w = clamp01(wind * 1.1); s = 0.08; break;
      case 'basalt_cairn':
        r = river * 0.45; w = clamp01(Math.max(0.28, wind * 1.35)); s = 0.24; break;
      case 'kin_fire':
        f = clamp01(Math.max(0.42, fire * 1.15)); r = river * 0.45; w = wind * 0.5; b = 0.16; break;
      case 'obsidian_spit':
        r = clamp01(river * 1.1); w = clamp01(Math.max(0.36, wind * 1.45)); s = 0.28; break;
      case 'boss_ford':
        r = clamp01(Math.max(0.55, river * 1.25)); w = clamp01(Math.max(0.3, wind * 1.2)); s = 0.68; break;
      default: // near_bank or unspecified: exact classic balance
        break;
    }
    return { f, r, w, b, s };
  }

  function setLayers(fire, river, wind, mood, force) {
    const changedMood = mood !== want.mood;
    const prev = moodTargets(want.fire, want.river, want.wind, want.mood);
    const next = moodTargets(fire, river, wind, mood);
    if (force || changedMood || Math.abs(next.f - prev.f) > 1e-3) glide(n.fire.gain, next.f ** 1.5 * 0.7);
    if (force || changedMood || Math.abs(next.r - prev.r) > 1e-3) glide(n.river.gain, next.r ** 1.5 * 0.3);
    if (force || changedMood || Math.abs(next.w - prev.w) > 1e-3) {
      glide(n.wind.gain, next.w * next.w * 0.45, SMOOTH * 2);
      glide(n.windF.frequency, 320 + 520 * next.w, SMOOTH * 2);
    }
    if (force || changedMood || Math.abs(next.b - prev.b) > 1e-3) glide(n.bardo.gain, next.b * 0.55, SMOOTH * 3);
    if (force || changedMood || Math.abs(next.s - prev.s) > 1e-3) glide(n.surge.gain, next.s * 0.5, SMOOTH * 2.5);
    Object.assign(want, { fire, river, wind, mood });
  }

  /** Volume envelope: rise to peak at `at` of the way through, then die away exponentially. */
  function env(p, t, dur, peak, at) {
    const safePeak = Math.max(0.0006, peak);
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(safePeak, t + Math.max(0.001, dur * at));
    p.exponentialRampToValueAtTime(0.0005, t + Math.max(0.004, dur));
    p.setValueAtTime(0, t + Math.max(0.004, dur) + 0.005);
  }
  function panTo(node, pan, dest) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    return chain(node, p, dest);
  }

  /**
   * A slice of noise through one filter whose centre sweeps through `freqs` over the burst.
   * The sweep is what makes a swing a movement and not a hiss.
   */
  function burst(t, o) {
    const { dur, freqs, type = 'bandpass', q = 1, peak, at = 0.3, pan = 0, buf = n.white, dest = n.bus } = o;
    const src = ctx.createBufferSource(), f = filter(type, Math.max(20, freqs[0]), q), g = ctx.createGain();
    src.buffer = buf; src.loop = true;
    f.frequency.setValueAtTime(Math.max(20, freqs[0]), t);
    for (let i = 1; i < freqs.length; i++) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqs[i]), t + (dur * i) / (freqs.length - 1));
    env(g.gain, t, dur, peak, at);
    panTo(chain(src, f, g), pan, dest);
    src.start(t, rng.range(0, buf.duration));
    src.stop(t + dur + 0.02);
    src.onended = () => g.disconnect();
  }

  /** A falling (or rising) oscillator: weight under blows, bells, chimes, and filtered growls. */
  function thump(t, o) {
    const { dur, f0, f1, peak, at = 0.08, pan = 0, dest = n.bus, wave = 'sine', cutoff = 0, q = 1 } = o;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(Math.max(18, f0), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur);
    env(g.gain, t, dur, peak, at);
    if (cutoff > 0) panTo(chain(osc, filter('lowpass', cutoff, q), g), pan, dest);
    else panTo(chain(osc, g), pan, dest);
    osc.start(t); osc.stop(t + dur + 0.02);
    osc.onended = () => g.disconnect();
  }

  /** Brief ambient duck for high-impact moments (hurt, ghostStep, bossRoar). */
  function duckBriefly(t, toLevel, holdSec, releaseTc = 0.08) {
    if (down) return;
    const p = holdDuck();
    p.setTargetAtTime(toLevel, t, 0.015);
    p.setTargetAtTime(1, t + holdSec, releaseTc);
  }

  // One-shots. Each gets a shaper `s` that applies the caller's gain, pan and rate, plus a few
  // per cent of seeded variation so repeated sounds always feel alive.
  const SHOTS = {
    // ---- Classic sword swings ----
    swing1(s) {
      s.burst({ dur: 0.13, freqs: [450, 1900, 650], q: 1.4, peak: 0.732, at: 0.45 });
      s.burst({ dur: 0.13, freqs: [200, 480, 240], q: 0.9, peak: 0.399, at: 0.5 });
    },
    swing2(s) {
      s.burst({ dur: 0.11, freqs: [560, 2200, 800], q: 1.5, peak: 0.79, at: 0.4 });
      s.burst({ dur: 0.11, freqs: [240, 560, 280], q: 0.9, peak: 0.442, at: 0.45 });
    },
    swing3(s) {
      s.burst({ dur: 0.26, freqs: [260, 1100, 380], q: 1.1, peak: 0.465, at: 0.5 });
      s.burst({ dur: 0.26, freqs: [130, 380, 150], type: 'lowpass', q: 0.8, peak: 0.116, at: 0.5, buf: n.brown });
      s.thump({ delay: 0.08, dur: 0.17, f0: 90, f1: 42, peak: 0.149 });
    },

    // ---- Ocotl Ash-Staff acoustics: wide wooden air-whoosh + resonant stave thud ----
    staffSwing1(s) {
      s.burst({ dur: 0.18, freqs: [210, 760, 260], q: 1.2, peak: 0.66, at: 0.45 });
      s.burst({ dur: 0.18, freqs: [110, 290, 130], type: 'lowpass', q: 0.8, peak: 0.18, at: 0.45, buf: n.brown });
      s.thump({ delay: 0.04, dur: 0.11, f0: 145, f1: 84, peak: 0.12 });
    },
    staffSwing2(s) {
      s.burst({ dur: 0.16, freqs: [250, 920, 320], q: 1.3, peak: 0.7, at: 0.42 });
      s.burst({ dur: 0.16, freqs: [130, 340, 150], type: 'lowpass', q: 0.8, peak: 0.19, at: 0.45, buf: n.brown });
      s.thump({ delay: 0.03, dur: 0.1, f0: 165, f1: 96, peak: 0.13 });
    },
    staffSlam(s) {
      s.burst({ dur: 0.24, freqs: [190, 720, 210], q: 1.0, peak: 0.58, at: 0.35 });
      s.burst({ delay: 0.06, dur: 0.18, freqs: [620, 140], type: 'lowpass', peak: 2.6, at: 0.06 });
      s.thump({ delay: 0.06, dur: 0.22, f0: 118, f1: 38, peak: 0.52, at: 0.04 });
      s.thump({ delay: 0.06, dur: 0.09, f0: 290, f1: 140, peak: 0.18, wave: 'triangle', cutoff: 700, at: 0.05 });
    },

    // ---- Itztli Twin Blades acoustics: blistering obsidian zips & lacerate flurry ----
    daggerZip1(s) {
      s.burst({ dur: 0.075, freqs: [1100, 3600, 1450], q: 2.0, peak: 0.78, at: 0.35 });
      s.burst({ dur: 0.05, freqs: [2600, 1800], type: 'highpass', peak: 0.24, at: 0.18 });
    },
    daggerZip2(s) {
      s.burst({ dur: 0.07, freqs: [1350, 4100, 1650], q: 2.1, peak: 0.82, at: 0.32 });
      s.burst({ dur: 0.045, freqs: [3000, 2100], type: 'highpass', peak: 0.26, at: 0.15 });
    },
    daggerRend(s) {
      s.burst({ dur: 0.07, freqs: [1200, 3800, 1500], q: 2.0, peak: 0.72, at: 0.3 });
      s.burst({ delay: 0.032, dur: 0.09, freqs: [1550, 4400, 1300], q: 1.8, peak: 0.84, at: 0.3 });
      s.thump({ delay: 0.032, dur: 0.11, f0: 1950, f1: 1220, peak: 0.09, wave: 'triangle', cutoff: 3400, at: 0.05 });
      s.thump({ delay: 0.032, dur: 0.12, f0: 140, f1: 58, peak: 0.22, at: 0.06 });
    },

    // ---- Movement & environment ----
    dodge(s) {
      s.burst({ dur: 0.2, freqs: [350, 950, 480], q: 0.8, peak: 0.675, at: 0.35 });
      for (const d of [0.04, 0.09, 0.15]) s.burst({ delay: d + rng.range(0, 0.02), dur: 0.035, freqs: [2600, 1900], type: 'highpass', peak: 0.081, at: 0.2 });
    },
    step(s, o) {
      const wet = clamp01(o.wet ?? 0);
      s.burst({ dur: 0.07, freqs: [320, 140], type: 'lowpass', q: 0.7, peak: 2.48, at: 0.12 });
      s.thump({ dur: 0.06, f0: 80, f1: 52, peak: 0.165 });
      if (wet > 0.01) {
        s.burst({ delay: 0.018, dur: 0.09, freqs: [1500, 650], q: 3.5, peak: 0.22 * wet, at: 0.2 });
        s.burst({ delay: 0.07, dur: 0.06, freqs: [900, 1300], q: 4, peak: 0.099 * wet, at: 0.5 });
      }
    },
    ember(s) {
      s.burst({ dur: 0.006, freqs: [3200], type: 'highpass', peak: 0.32, at: 0.1 });
      s.burst({ dur: 0.03, freqs: [1100, 650], q: 2, peak: 0.2, at: 0.1 });
      s.thump({ dur: 0.04, f0: 150, f1: 60, peak: 0.024 });
      if (rng.chance(0.4)) s.burst({ delay: rng.range(0.03, 0.09), dur: 0.004, freqs: [2600], type: 'highpass', peak: 0.08, at: 0.1 });
    },
    dogStir(s) {
      s.burst({ dur: 0.32, freqs: [430, 300], q: 2.5, peak: 0.125, at: 0.22 });
      s.burst({ dur: 0.3, freqs: [260, 170], type: 'lowpass', peak: 0.1, at: 0.25, buf: n.brown });
      s.burst({ delay: 0.24, dur: 0.14, freqs: [1900, 1500], type: 'highpass', peak: 0.0312, at: 0.4 });
    },
    arrive(s) {
      s.burst({ dur: 3.2, freqs: [110, 300, 140], type: 'lowpass', peak: 0.07, at: 0.5, buf: n.brown });
      s.thump({ dur: 3.2, f0: 55, f1: 51, peak: 0.049, at: 0.45 });
      s.thump({ dur: 3.2, f0: 55.6, f1: 51.4, peak: 0.035, at: 0.5 });
    },

    // ---- Tiered melee impacts ----
    hit1(s) {
      s.burst({ dur: 0.012, freqs: [2600, 1700], type: 'highpass', peak: 0.959, at: 0.05 });
      s.burst({ dur: 0.06, freqs: [1900, 900], q: 1.5, peak: 0.799, at: 0.06 });
    },
    hit2(s) {
      s.burst({ dur: 0.012, freqs: [2200, 1400], type: 'highpass', peak: 1.07, at: 0.05 });
      s.burst({ dur: 0.06, freqs: [1500, 700], q: 1.4, peak: 0.8, at: 0.06 });
      s.burst({ dur: 0.08, freqs: [650, 220], type: 'lowpass', peak: 2.94, at: 0.06 });
      s.thump({ dur: 0.09, f0: 150, f1: 70, peak: 0.334, at: 0.05 });
    },
    hit3(s) {
      s.burst({ dur: 0.04, freqs: [2000, 800], q: 1.2, peak: 0.877, at: 0.05 });
      s.burst({ dur: 0.13, freqs: [900, 160], type: 'lowpass', peak: 3.75, at: 0.04 });
      s.thump({ dur: 0.16, f0: 115, f1: 42, peak: 0.56, at: 0.04 });
    },

    // ---- Visceral combat mechanics & deity effects ----
    crit(s) {
      s.burst({ dur: 0.018, freqs: [3000, 1900], type: 'highpass', peak: 0.95, at: 0.04 });
      s.thump({ dur: 0.28, f0: 880, f1: 868, peak: 0.16, at: 0.02 });
      s.thump({ dur: 0.22, f0: 1324, f1: 1310, peak: 0.1, at: 0.02 });
      s.thump({ dur: 0.14, f0: 145, f1: 52, peak: 0.38, at: 0.04 });
    },
    wallSlam(s) {
      s.thump({ dur: 0.2, f0: 98, f1: 34, peak: 0.62, at: 0.03 });
      s.thump({ dur: 0.1, f0: 340, f1: 155, peak: 0.24, wave: 'triangle', cutoff: 900, at: 0.04 });
      s.burst({ dur: 0.11, freqs: [850, 210], type: 'lowpass', peak: 3.2, at: 0.04 });
      for (let i = 0; i < 6; i++) {
        s.burst({ delay: 0.015 + i * 0.014 + rng.range(0, 0.008), dur: 0.014, freqs: [rng.range(1100, 3200)], q: 3.5, peak: rng.range(0.22, 0.55), at: 0.1 });
      }
    },
    poiseBreak(s) {
      s.thump({ dur: 0.18, f0: 165, f1: 52, peak: 0.48, at: 0.03 });
      s.burst({ dur: 0.08, freqs: [2400, 950], q: 1.8, peak: 0.85, at: 0.05 });
      s.thump({ dur: 0.36, f0: 587.3, f1: 582, peak: 0.13, at: 0.02 });
      s.thump({ delay: 0.015, dur: 0.34, f0: 880, f1: 874, peak: 0.11, at: 0.02 });
      s.thump({ delay: 0.03, dur: 0.3, f0: 1178, f1: 1168, peak: 0.075, at: 0.02 });
    },
    ghostStep(s) {
      // Crystalline turquoise bell + airy time-dilation hush + sub-bass breath
      s.burst({ dur: 0.22, freqs: [420, 1750, 620], q: 1.5, peak: 0.52, at: 0.35 });
      s.thump({ dur: 0.32, f0: 96, f1: 48, peak: 0.32, at: 0.06 });
      s.thump({ dur: 0.42, f0: 659.3, f1: 656, peak: 0.13, at: 0.015 });
      s.thump({ delay: 0.018, dur: 0.38, f0: 991, f1: 987, peak: 0.095, at: 0.015 });
      s.thump({ delay: 0.034, dur: 0.32, f0: 1324, f1: 1318, peak: 0.06, at: 0.015 });
      duckBriefly(s.t, 0.62, 0.18, 0.09);
    },
    riposte(s) {
      s.burst({ dur: 0.09, freqs: [2400, 900], q: 1.3, peak: 0.92, at: 0.04 });
      s.thump({ dur: 0.16, f0: 132, f1: 46, peak: 0.52, at: 0.03 });
      s.thump({ dur: 0.32, f0: 740, f1: 734, peak: 0.15, at: 0.015 });
      s.thump({ delay: 0.012, dur: 0.28, f0: 1484, f1: 1476, peak: 0.085, at: 0.015 });
    },
    burnTick(s) {
      s.burst({ dur: 0.01, freqs: [2800], type: 'highpass', peak: 0.42, at: 0.08 });
      s.burst({ dur: 0.055, freqs: [1400, 680], q: 1.8, peak: 0.28, at: 0.15 });
      s.thump({ dur: 0.045, f0: 180, f1: 88, peak: 0.06, at: 0.08 });
    },
    bleedRupture(s) {
      // Obsidian glass-edge shatter & dark lacerate snap
      s.thump({ dur: 0.14, f0: 138, f1: 48, peak: 0.42, at: 0.04 });
      for (const [d, hz] of [[0, 3200], [0.016, 4100], [0.034, 2600]]) {
        s.burst({ delay: d, dur: 0.022, freqs: [hz, hz * 0.55], q: 2.6, peak: 0.62, at: 0.08 });
      }
      s.thump({ delay: 0.01, dur: 0.12, f0: 1620, f1: 980, peak: 0.08, wave: 'triangle', cutoff: 3000, at: 0.04 });
    },
    windGust(s) {
      s.burst({ dur: 0.28, freqs: [260, 1420, 420], q: 1.4, peak: 0.68, at: 0.32 });
      s.thump({ dur: 0.26, f0: 294, f1: 328, peak: 0.075, wave: 'triangle', cutoff: 820, at: 0.35 });
    },
    shadowEcho(s) {
      s.burst({ dur: 0.16, freqs: [950, 2250, 460], q: 2.2, peak: 0.54, at: 0.35 });
      s.thump({ dur: 0.24, f0: 220, f1: 185, peak: 0.1, at: 0.08 });
      s.thump({ dur: 0.24, f0: 226.5, f1: 189, peak: 0.085, at: 0.08 });
    },
    synergy(s) {
      // Resonant mythic chord when a dual-deity synergy fires
      s.burst({ dur: 0.18, freqs: [600, 2200, 800], q: 1.6, peak: 0.45, at: 0.25 });
      for (const [d, hz, pk] of [[0, 293.7, 0.12], [0.02, 440, 0.11], [0.04, 587.3, 0.09], [0.065, 882, 0.065]]) {
        s.thump({ delay: d, dur: 0.52, f0: hz, f1: hz * 0.996, peak: pk, at: 0.03 });
      }
    },

    // ---- Death, hurt, enemies ----
    kill(s) {
      s.thump({ dur: 0.06, f0: 130, f1: 60, peak: 0.306, at: 0.05 });
      const N = 24;
      for (let i = 0; i < N; i++) {
        const k = i / N;
        s.burst({ delay: 0.3 * k ** 1.8 + rng.range(0, 0.008), dur: rng.range(0.004, 0.012), freqs: [rng.range(1200, 4200)], q: 3, peak: 0.184 + 0.765 * (1 - k), at: 0.1 });
      }
    },
    hurt(s) {
      s.thump({ dur: 0.22, f0: 78, f1: 38, peak: 1.25, at: 0.04 });
      s.burst({ dur: 0.18, freqs: [420, 110], type: 'lowpass', peak: 9.01, at: 0.05 });
      duckBriefly(s.t, 0.5, 0.25, 0.08);
    },
    tele(s) {
      s.burst({ dur: 0.35, freqs: [800, 2600], q: 2, peak: 0.0732, at: 0.9 });
      for (let i = 0; i < 12; i++) s.burst({ delay: i * 0.028 + rng.range(0, 0.006), dur: 0.007, freqs: [rng.range(2500, 3500)], type: 'highpass', peak: 0.0125 + 0.0564 * (i / 12), at: 0.2 });
    },
    strike(s) {
      s.burst({ dur: 0.15, freqs: [240, 750, 300], q: 0.9, peak: 0.784, at: 0.35 });
      s.burst({ dur: 0.15, freqs: [120, 300, 120], type: 'lowpass', peak: 0.134, at: 0.4, buf: n.brown });
    },
    webCast(s) {
      s.burst({ dur: 0.12, freqs: [1900, 720], q: 2.4, peak: 0.42, at: 0.18 });
      s.burst({ delay: 0.05, dur: 0.08, freqs: [2800, 1600], type: 'highpass', peak: 0.16, at: 0.2 });
    },
    spawn(s) {
      s.burst({ dur: 0.4, freqs: [90, 260, 120], type: 'lowpass', peak: 0.126, at: 0.5, buf: n.brown });
      for (let d = 0; d < 0.36; d += rng.range(0.012, 0.03)) s.burst({ delay: d, dur: 0.015, freqs: [rng.range(300, 700)], q: 4, peak: rng.range(0.075, 0.24), at: 0.3 });
    },

    // ---- Boss, shrines, room transitions, UI & Smith Forge ----
    bossRoar(s) {
      s.thump({ dur: 0.95, f0: 96, f1: 48, peak: 0.42, wave: 'sawtooth', cutoff: 340, q: 2.2, at: 0.14 });
      s.thump({ dur: 0.88, f0: 142, f1: 74, peak: 0.24, wave: 'sawtooth', cutoff: 520, q: 1.8, at: 0.18 });
      s.burst({ dur: 0.85, freqs: [140, 520, 170], type: 'lowpass', peak: 0.44, at: 0.22, buf: n.brown });
      s.burst({ delay: 0.08, dur: 0.6, freqs: [480, 1150, 380], q: 1.6, peak: 0.35, at: 0.28 });
      duckBriefly(s.t, 0.55, 0.6, 0.16);
    },
    bossCrash(s) {
      s.thump({ dur: 0.36, f0: 76, f1: 28, peak: 0.78, at: 0.03 });
      s.burst({ dur: 0.24, freqs: [780, 150], type: 'lowpass', peak: 3.6, at: 0.04 });
      for (let i = 0; i < 14; i++) {
        const k = i / 14;
        s.burst({ delay: 0.02 + k * 0.32 + rng.range(0, 0.015), dur: rng.range(0.012, 0.026), freqs: [rng.range(700, 2600)], q: 3.2, peak: rng.range(0.18, 0.56) * (1 - k * 0.4), at: 0.12 });
      }
      s.thump({ delay: 0.14, dur: 0.45, f0: 108, f1: 58, peak: 0.22, wave: 'triangle', cutoff: 360, at: 0.15 });
    },
    shrineChord(s) {
      for (const [d, hz, pk] of [[0, 220, 0.1], [0.03, 329.6, 0.085], [0.06, 440, 0.07], [0.1, 554.4, 0.045]]) {
        s.thump({ delay: d, dur: 1.3, f0: hz, f1: hz * 0.996, peak: pk, at: 0.08 });
      }
      s.burst({ dur: 0.45, freqs: [520, 1200, 620], q: 2.4, peak: 0.11, at: 0.4 });
    },
    roomClear(s) {
      // Deep ceremonial bronze/stone gong
      s.thump({ dur: 1.9, f0: 98, f1: 97.2, peak: 0.14, at: 0.01 });
      s.thump({ dur: 1.85, f0: 98.7, f1: 97.9, peak: 0.11, at: 0.01 });
      s.thump({ dur: 1.2, f0: 246.9, f1: 245.5, peak: 0.055, at: 0.01 });
      s.thump({ dur: 0.85, f0: 392, f1: 390, peak: 0.03, at: 0.01 });
      s.burst({ dur: 0.09, freqs: [950, 380], q: 1.5, peak: 0.35, at: 0.05 });
    },
    eventChoice(s) {
      s.thump({ dur: 0.28, f0: 329.6, f1: 328, peak: 0.095, at: 0.02 });
      s.thump({ delay: 0.055, dur: 0.38, f0: 493.9, f1: 492, peak: 0.08, at: 0.02 });
      s.burst({ dur: 0.025, freqs: [1300, 680], q: 2.2, peak: 0.24, at: 0.1 });
    },
    uiMove(s) {
      s.burst({ dur: 0.018, freqs: [1450, 880], q: 2.8, peak: 0.16, at: 0.1 });
      s.thump({ dur: 0.032, f0: 420, f1: 340, peak: 0.035, at: 0.08 });
    },
    uiSelect(s) {
      s.thump({ dur: 0.12, f0: 523.3, f1: 520, peak: 0.075, at: 0.02 });
      s.thump({ delay: 0.028, dur: 0.16, f0: 784, f1: 780, peak: 0.06, at: 0.02 });
      s.burst({ dur: 0.02, freqs: [1800, 950], q: 2.2, peak: 0.18, at: 0.1 });
    },
    forgeTemper(s) {
      // Bardo Smith hammer strike on cool stone anvil + quenched ember hiss
      s.thump({ dur: 0.14, f0: 168, f1: 72, peak: 0.36, at: 0.03 });
      s.thump({ dur: 0.65, f0: 1178, f1: 1172, peak: 0.13, at: 0.008 });
      s.thump({ dur: 0.52, f0: 1765, f1: 1756, peak: 0.095, at: 0.008 });
      s.thump({ dur: 0.34, f0: 2642, f1: 2630, peak: 0.055, at: 0.008 });
      s.burst({ dur: 0.022, freqs: [3200, 1800], type: 'highpass', peak: 0.72, at: 0.05 });
      s.burst({ delay: 0.09, dur: 0.28, freqs: [2800, 1100], q: 1.2, peak: 0.22, at: 0.15 });
    },
    chalchihuitl(s) {
      s.thump({ dur: 0.14, f0: 1480, f1: 1474, peak: 0.075, at: 0.015 });
      s.thump({ delay: 0.035, dur: 0.18, f0: 2218, f1: 2210, peak: 0.055, at: 0.015 });
    },
    heal(s) {
      s.thump({ dur: 0.34, f0: 329.6, f1: 332, peak: 0.085, at: 0.08 });
      s.thump({ delay: 0.06, dur: 0.38, f0: 440, f1: 443, peak: 0.08, at: 0.08 });
      s.thump({ delay: 0.12, dur: 0.46, f0: 659.3, f1: 662, peak: 0.06, at: 0.08 });
    },
    portalEnter(s) {
      s.burst({ dur: 0.75, freqs: [140, 420, 110], type: 'lowpass', peak: 0.24, at: 0.4, buf: n.brown });
      s.thump({ dur: 0.85, f0: 110, f1: 73.4, peak: 0.15, at: 0.18 });
      s.thump({ dur: 0.75, f0: 220, f1: 146.8, peak: 0.07, at: 0.2 });
    },
    weaponEquip(s) {
      s.burst({ dur: 0.09, freqs: [900, 2400, 1100], q: 1.8, peak: 0.42, at: 0.3 });
      s.thump({ dur: 0.14, f0: 440, f1: 587.3, peak: 0.07, at: 0.05 });
    },
    wave(s) {
      s.thump({ dur: 1.5, f0: 110, f1: 109, peak: 0.0789, at: 0.01 });
      s.thump({ dur: 1.5, f0: 110.7, f1: 109.6, peak: 0.0592, at: 0.01 });
      s.thump({ dur: 0.9, f0: 277, f1: 275, peak: 0.0198, at: 0.01 });
    },
    dead(s) {
      down = true;
      holdDuck().setTargetAtTime(0.03, s.t, 0.2);
      s.thump({ dur: 1.4, f0: 70, f1: 34, peak: 0.134, at: 0.1 });
    },
    rise(s) {
      down = false;
      holdDuck().setTargetAtTime(1, s.t, 0.25);
    },
  };

  /** Stop whatever the duck was doing and hold its present level, so a new move starts smoothly. */
  function holdDuck() {
    const p = n.duck.gain, now = ctx.currentTime;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    return p;
  }

  function shaper(t, o) {
    const g = Math.max(0, Number(o.gain ?? 1) || 0) * rng.range(0.9, 1.05), pan = Number(o.pan) || 0;
    const rate = Math.min(4, Math.max(0.25, Number(o.rate ?? 1) || 1)) * rng.range(0.95, 1.05);
    const at = (x) => t + (x.delay ?? 0) / rate;
    const dest = o.dest ?? n.bus;
    return {
      t,
      burst: (x) => burst(at(x), { ...x, pan, dest, dur: x.dur / rate, freqs: x.freqs.map((f) => f * rate), peak: x.peak * g }),
      thump: (x) => thump(at(x), { ...x, pan, dest, dur: x.dur / rate, f0: x.f0 * rate, f1: x.f1 * rate, peak: x.peak * g }),
    };
  }

  /** Book fire crackles up to LOOKAHEAD ahead. Poisson-spaced with some bunching, like real wood. */
  function bookCrackles() {
    if (!n) return;
    const now = ctx.currentTime, horizon = now + LOOKAHEAD;
    const f = moodTargets(want.fire, want.river, want.wind, want.mood).f;
    if (f < 0.02) { nextCrackle = horizon; return; }
    if (nextCrackle < now) nextCrackle = now + 0.01;
    while (nextCrackle < horizon) {
      const t = nextCrackle, pan = rng.range(-0.25, 0.25);
      if (rng.chance(0.06 + 0.06 * f)) SHOTS.ember(shaper(t, { gain: 1.5 * f, pan, dest: n.amb }));
      else burst(t, { dur: rng.range(0.002, 0.008), freqs: [rng.range(1500, 4200)], type: 'highpass', peak: rng.range(0.08, 0.4) * f, at: 0.1, pan, dest: n.amb });
      const rate = 1.5 + 20 * f * f;
      nextCrackle += (-Math.log(1 - rng.float()) / rate) * (rng.chance(0.3) ? 0.2 : 1);
    }
  }

  let waking = false;
  function wake() {
    waking = true;
    ctx.resume().catch(() => {}).finally(() => { waking = false; });
  }

  return {
    get ready() { return !!ctx && ctx.state === 'running'; },
    get muted() { return muted; },
    get cues() { return Object.keys(SHOTS); },
    unlock() {
      if (!ctx) {
        const C = AC();
        if (!C) return;
        try { ctx = new C(); build(); } catch { ctx = null; n = null; return; }
      }
      if (ctx.state === 'suspended') wake();
    },
    setMuted(on) { muted = !!on; if (n) glide(n.out.gain, outLevel(), FADE); },
    setVolume(v) { volume = clamp01(v); if (n) glide(n.out.gain, outLevel(), FADE); },
    ambience({ fire = 0, river = 0, wind = 0, mood = '' } = {}) {
      fire = clamp01(fire); river = clamp01(river); wind = clamp01(wind);
      const m = typeof mood === 'string' ? mood : '';
      if (!n) { Object.assign(want, { fire, river, wind, mood: m }); return; }
      setLayers(fire, river, wind, m, false);
      bookCrackles();
    },
    play(name, o = {}) {
      const fn = SHOTS[name];
      if (!n || !fn || (ctx.state !== 'running' && !waking)) return;
      fn(shaper(ctx.currentTime + 0.005, o), o);
    },
    suspend() { if (ctx) { waking = false; ctx.suspend().catch(() => {}); } },
    resume() { if (ctx) wake(); },
  };
}
