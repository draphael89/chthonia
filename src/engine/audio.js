// Sound for the river bank, synthesised with Web Audio: no files to load, nothing to license.
// Everything is shaped noise and a few low sines. The bank is still and cold, so the sound is
// low and sparse; nothing here is pitched enough to read as music.
//
// The sound has its own seeded generator. It draws from it freely (crackle timing, noise
// offsets, small variations per one-shot), which is why it must never share one with the
// simulation: a swing that sounds different must not move the next enemy.
//
// Nothing touches window or AudioContext until unlock(), so Node can import this, and a
// browser without Web Audio gets a module whose every method quietly does nothing.

import { createRng } from './rng.js';

const LOOKAHEAD = 0.3;  // seconds of crackles booked ahead: survives a dropped frame or a slow tab
const SMOOTH = 0.12;    // time constant of every ambience change; per-frame steps would zipper
const FADE = 0.03;      // mute and volume time constant: fast, but slow enough not to click
const AMB = 0.3;        // ambience bus; with the layer gains below the full bank sits near -24 dBFS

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
  const want = { fire: 0, river: 0, wind: 0 };
  let nextCrackle = 0;
  let down = false;  // the hero has fallen: the ambience stays ducked until rise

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
    if (brown) for (let i = 0; i < len; i++) d[i] /= peak;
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
    // Bus -> soft compressor -> fixed trim -> soft clip -> volume/mute -> speakers. A
    // DynamicsCompressor cannot be the last guard: the spec gives it automatic make-up gain
    // (about +4.6 dB on a -8 dB, 20:1 limiter), and a 30 s fight rendered through one peaked at
    // +1.1 dBFS. The clip is a fixed curve, so nothing can leave it above CEIL. The output
    // gain sits after the dynamics so turning the volume down does not change how things compress.
    const bus = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.25;
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.oversample = 'none';  // oversampling filters ring above the curve and would break the ceiling
    const out = gain(outLevel());
    // the halving lets the curve's -1..1 cover -2..2 (see softClip)
    chain(bus, comp, gain(0.5), clip, out, ctx.destination);
    // The ambience passes through its own duck, so a blow or the hero's fall can hush the
    // world without touching the one-shots that carry the news.
    const duck = level(1, bus), amb = level(AMB, duck);

    // River: a low body that swells slowly, and a lighter lapping band whose level and centre
    // wander faster. Two layers drifting out of step is what stops it reading as tape hiss.
    const river = level(0, amb);
    const body = gain(0), lap = gain(0), lapF = filter('bandpass', 650, 1.4);
    chain(loop(brown), filter('lowpass', 240), body, river);
    chain(loop(white), lapF, filter('lowpass', 1800), lap, river);
    drift(body.gain, 0.9, [[0.04, 0.07, 0.3], [0.09, 0.15, 0.2]]);
    drift(lap.gain, 0.16, [[0.17, 0.27, 0.06], [0.35, 0.55, 0.05], [0.7, 1.1, 0.025]]);
    drift(lapF.frequency, 650, [[0.05, 0.09, 180], [0.21, 0.33, 90]]);

    // Fire bed: the roar under the crackles, low and slightly unsteady.
    const fire = level(0, amb);
    const bed = gain(0);
    chain(loop(brown), filter('highpass', 50), filter('lowpass', 420), bed, fire);
    drift(bed.gain, 0.55, [[0.9, 1.5, 0.12], [2.3, 3.4, 0.08], [0.2, 0.35, 0.1]]);

    // Wind: one soft band of noise; its centre rises a little as a gust strengthens.
    const wind = level(0, amb);
    const windF = filter('bandpass', 380, 0.9);
    chain(loop(white), windF, wind);
    drift(windF.Q, 0.9, [[0.1, 0.2, 0.25]]);

    n = { bus, amb, duck, out, river, fire, wind, windF, white, brown };
    // Crackles are booked by a timer as well as by ambience(), so a game that stops calling
    // every frame (a menu, a pause) still hears its fire.
    if (typeof setInterval === 'function') setInterval(bookCrackles, 100);
    setLayers(want.fire, want.river, want.wind, true);  // ambience() may have run before unlock
  }

  function setLayers(fire, river, wind, force) {
    // a per-frame setTarget with no change would only grow the automation list
    if (force || Math.abs(fire - want.fire) > 1e-3) glide(n.fire.gain, fire ** 1.5 * 0.7);
    if (force || Math.abs(river - want.river) > 1e-3) glide(n.river.gain, river ** 1.5 * 0.3);
    if (force || Math.abs(wind - want.wind) > 1e-3) {
      glide(n.wind.gain, wind * wind * 0.45, SMOOTH * 2);
      glide(n.windF.frequency, 320 + 520 * wind, SMOOTH * 2);
    }
    Object.assign(want, { fire, river, wind });
  }

  /** Volume envelope: rise to peak at `at` of the way through, then die away exponentially. */
  function env(p, t, dur, peak, at) {
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(peak, t + dur * at);
    p.exponentialRampToValueAtTime(0.0005, t + dur);
    p.setValueAtTime(0, t + dur + 0.005);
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
    const src = ctx.createBufferSource(), f = filter(type, freqs[0], q), g = ctx.createGain();
    src.buffer = buf; src.loop = true;  // a slowed-down burst may outlast the buffer
    f.frequency.setValueAtTime(freqs[0], t);
    for (let i = 1; i < freqs.length; i++) f.frequency.exponentialRampToValueAtTime(freqs[i], t + (dur * i) / (freqs.length - 1));
    env(g.gain, t, dur, peak, at);
    panTo(chain(src, f, g), pan, dest);
    src.start(t, rng.range(0, buf.duration));
    src.stop(t + dur + 0.02);
    src.onended = () => g.disconnect();
  }

  /** A falling sine: the weight under a heavy cut, the body of a pop. */
  function thump(t, o) {
    const { dur, f0, f1, peak, at = 0.08, pan = 0, dest = n.bus } = o;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g.gain, t, dur, peak, at);
    panTo(chain(osc, g), pan, dest);
    osc.start(t); osc.stop(t + dur + 0.02);
    osc.onended = () => g.disconnect();
  }

  // One-shots. Each gets a shaper `s` that applies the caller's gain, pan and rate, plus a few
  // per cent of seeded variation so the hundredth footstep is not the first one again.
  const SHOTS = {
    swing1(s) {
      s.burst({ dur: 0.13, freqs: [450, 1900, 650], q: 1.4, peak: 0.732, at: 0.45 });
      s.burst({ dur: 0.13, freqs: [200, 480, 240], q: 0.9, peak: 0.399, at: 0.5 });
    },
    swing2(s) {
      s.burst({ dur: 0.11, freqs: [560, 2200, 800], q: 1.5, peak: 0.79, at: 0.4 });
      s.burst({ dur: 0.11, freqs: [240, 560, 280], q: 0.9, peak: 0.442, at: 0.45 });
    },
    // The finisher: longer, lower, and a thump lands as the blade bottoms out.
    swing3(s) {
      s.burst({ dur: 0.26, freqs: [260, 1100, 380], q: 1.1, peak: 0.465, at: 0.5 });
      s.burst({ dur: 0.26, freqs: [130, 380, 150], type: 'lowpass', q: 0.8, peak: 0.116, at: 0.5, buf: n.brown });
      s.thump({ delay: 0.08, dur: 0.17, f0: 90, f1: 42, peak: 0.149 });
    },
    // Air pushed aside, then cloth settling a beat behind it.
    dodge(s) {
      s.burst({ dur: 0.2, freqs: [350, 950, 480], q: 0.8, peak: 0.675, at: 0.35 });
      for (const d of [0.04, 0.09, 0.15]) s.burst({ delay: d + rng.range(0, 0.02), dur: 0.035, freqs: [2600, 1900], type: 'highpass', peak: 0.081, at: 0.2 });
    },
    // A dull press into clay; near the water a short wet suck follows.
    step(s, o) {
      const wet = clamp01(o.wet ?? 0);
      s.burst({ dur: 0.07, freqs: [320, 140], type: 'lowpass', q: 0.7, peak: 2.48, at: 0.12 });
      s.thump({ dur: 0.06, f0: 80, f1: 52, peak: 0.165 });
      if (wet > 0.01) {
        s.burst({ delay: 0.018, dur: 0.09, freqs: [1500, 650], q: 3.5, peak: 0.22 * wet, at: 0.2 });
        s.burst({ delay: 0.07, dur: 0.06, freqs: [900, 1300], q: 4, peak: 0.099 * wet, at: 0.5 });
      }
    },
    // One resin pocket bursting: a hard tick, a short knock, sometimes a second smaller tick.
    ember(s) {
      s.burst({ dur: 0.006, freqs: [3200], type: 'highpass', peak: 0.32, at: 0.1 });
      s.burst({ dur: 0.03, freqs: [1100, 650], q: 2, peak: 0.2, at: 0.1 });
      s.thump({ dur: 0.04, f0: 150, f1: 60, peak: 0.024 });
      if (rng.chance(0.4)) s.burst({ delay: rng.range(0.03, 0.09), dur: 0.004, freqs: [2600], type: 'highpass', peak: 0.08, at: 0.1 });
    },
    // A breath out through the nose and a little shift of weight. Quiet: it is across the river.
    dogStir(s) {
      s.burst({ dur: 0.32, freqs: [430, 300], q: 2.5, peak: 0.125, at: 0.22 });
      s.burst({ dur: 0.3, freqs: [260, 170], type: 'lowpass', peak: 0.1, at: 0.25, buf: n.brown });
      s.burst({ delay: 0.24, dur: 0.14, freqs: [1900, 1500], type: 'highpass', peak: 0.0312, at: 0.4 });
    },
    // A low swell with a slow beat between two near sines: felt more than heard.
    arrive(s) {
      s.burst({ dur: 3.2, freqs: [110, 300, 140], type: 'lowpass', peak: 0.07, at: 0.5, buf: n.brown });
      s.thump({ dur: 3.2, f0: 55, f1: 51, peak: 0.049, at: 0.45 });
      s.thump({ dur: 3.2, f0: 55.6, f1: 51.4, peak: 0.035, at: 0.5 });
    },

    // A plucked bass string with two sympathetic strings ringing behind it.
    harp(s) {
      s.thump({ dur: 2, f0: 147, f1: 146.8, peak: 0.18, at: 0.008 });
      s.thump({ delay: 0.05, dur: 1.5, f0: 220, f1: 220, peak: 0.09, at: 0.014 });
      s.thump({ delay: 0.12, dur: 1.1, f0: 367, f1: 366.5, peak: 0.06, at: 0.02 });
    },

    // Hits sit on top of the swing, so they are all attack and no tail. Each tier adds a lower,
    // longer layer to the one before: weight is heard as what is under the crack.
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
    // Ash: a small low pop, then dry grains that come thick and thin out to nothing.
    kill(s) {
      s.thump({ dur: 0.06, f0: 130, f1: 60, peak: 0.306, at: 0.05 });
      const N = 24;
      for (let i = 0; i < N; i++) {
        const k = i / N;
        s.burst({ delay: 0.3 * k ** 1.8 + rng.range(0, 0.008), dur: rng.range(0.004, 0.012), freqs: [rng.range(1200, 4200)], q: 3, peak: 0.184 + 0.765 * (1 - k), at: 0.1 });
      }
    },
    // The hero struck: the loudest thing in the game, and the world goes dull for a beat.
    hurt(s) {
      s.thump({ dur: 0.22, f0: 78, f1: 38, peak: 1.25, at: 0.04 });
      s.burst({ dur: 0.18, freqs: [420, 110], type: 'lowpass', peak: 9.01, at: 0.05 });
      if (!down) {
        const p = holdDuck();
        p.setTargetAtTime(0.5, s.t, 0.02);     // about -6 dB
        p.setTargetAtTime(1, s.t + 0.25, 0.08);
      }
    },
    // A wind-up: a dry hiss and a rattle that both climb. A warning, not an alarm.
    tele(s) {
      s.burst({ dur: 0.35, freqs: [800, 2600], q: 2, peak: 0.0732, at: 0.9 });
      for (let i = 0; i < 12; i++) s.burst({ delay: i * 0.028 + rng.range(0, 0.006), dur: 0.007, freqs: [rng.range(2500, 3500)], type: 'highpass', peak: 0.0125 + 0.0564 * (i / 12), at: 0.2 });
    },
    // An enemy's blow going off: a short, heavy push of air.
    strike(s) {
      s.burst({ dur: 0.15, freqs: [240, 750, 300], q: 0.9, peak: 0.784, at: 0.35 });
      s.burst({ dur: 0.15, freqs: [120, 300, 120], type: 'lowpass', peak: 0.134, at: 0.4, buf: n.brown });
    },
    // Earth giving way from below: a low swell with irregular grit through it.
    spawn(s) {
      s.burst({ dur: 0.4, freqs: [90, 260, 120], type: 'lowpass', peak: 0.126, at: 0.5, buf: n.brown });
      for (let d = 0; d < 0.36; d += rng.range(0.012, 0.03)) s.burst({ delay: d, dur: 0.015, freqs: [rng.range(300, 700)], q: 4, peak: rng.range(0.075, 0.24), at: 0.3 });
    },
    // Wave cleared: one low struck tone, two near sines beating and a quiet inharmonic partial,
    // as a bell has. No interval, no rise, so it reads as rest and not reward.
    wave(s) {
      s.thump({ dur: 1.5, f0: 110, f1: 109, peak: 0.0789, at: 0.01 });
      s.thump({ dur: 1.5, f0: 110.7, f1: 109.6, peak: 0.0592, at: 0.01 });
      s.thump({ dur: 0.9, f0: 277, f1: 275, peak: 0.0198, at: 0.01 });
    },
    // The hero falls: the world fades nearly out under a sinking tone, and stays out until rise.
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
    const now = ctx.currentTime, horizon = now + LOOKAHEAD, f = want.fire;
    if (f < 0.02) { nextCrackle = horizon; return; }
    if (nextCrackle < now) nextCrackle = now + 0.01;
    while (nextCrackle < horizon) {
      const t = nextCrackle, pan = rng.range(-0.25, 0.25);
      // through the ambience bus, so the fire as a whole keeps its place under the one-shots
      if (rng.chance(0.06 + 0.06 * f)) SHOTS.ember(shaper(t, { gain: 1.5 * f, pan, dest: n.amb }));
      else burst(t, { dur: rng.range(0.002, 0.008), freqs: [rng.range(1500, 4200)], type: 'highpass', peak: rng.range(0.08, 0.4) * f, at: 0.1, pan, dest: n.amb });
      const rate = 1.5 + 20 * f * f;
      nextCrackle += (-Math.log(1 - rng.float()) / rate) * (rng.chance(0.3) ? 0.2 : 1);
    }
  }

  // True while a resume is in flight. The keypress that unlocks audio usually also swings, and
  // that first swing should be heard; it plays the moment the context starts.
  let waking = false;
  function wake() {
    waking = true;
    ctx.resume().catch(() => {}).finally(() => { waking = false; });
  }

  return {
    get ready() { return !!ctx && ctx.state === 'running'; },
    get muted() { return muted; },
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
    ambience({ fire = 0, river = 0, wind = 0 } = {}) {
      fire = clamp01(fire); river = clamp01(river); wind = clamp01(wind);
      if (!n) { Object.assign(want, { fire, river, wind }); return; }
      setLayers(fire, river, wind, false);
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
