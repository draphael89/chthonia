// Combat & elemental FX drawings: hit sparks, ash plumes, decals, lock glints,
// elemental bursts, expanding ground shockwaves, and spider web snare decals.
// DOM-free, deterministic, 100% on PALETTE (zero DANGER crimson pixels).

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { blade, R } from '../../paintkit.js';

const SPARK_FRAMES = 4;
registerArt({
  id: 'fx.spark',
  kind: 'fx',
  size: { w: 32, h: 32 },
  anchor: { x: 16, y: 16 },
  params: { tier: 0, frame: 0, dir: 2 },
  frames: SPARK_FRAMES,
  variants: [{ tier: 0, frame: 0 }, { tier: 1, frame: 1 }, { tier: 2, frame: 1 }, { tier: 2, frame: 3, dir: 1 }],
  notes: 'Hit spark: bright contact cross on frame 0, then crisp directional turquoise rays that thin and break.',
  bake(p, rng) {
    const b = new PixelBuf(32, 32), a0 = Math.atan2(Math.cos(p.dir * Math.PI / 4), Math.sin(p.dir * Math.PI / 4));
    const size = [4, 6, 8][p.tier ?? 0] ?? 4, rays = [4, 6, 8][p.tier ?? 0] ?? 4, k = (p.frame ?? 0) / (SPARK_FRAMES - 1);
    const put = (x, y, c) => { const rx = Math.round(x), ry = Math.round(y); if (b.inside(rx, ry)) b.put(rx, ry, { c, h: 12, e: 1, n: [0, 0] }); };
    if ((p.frame ?? 0) === 0) {
      for (let i = -size; i <= size; i++) {
        const w = Math.abs(i) < size * 0.45 ? 1 : 0;
        for (let j = -w; j <= w; j++) { put(16 + i * 0.65, 16 + j, R('bone', 6)); put(16 + j, 16 + i * 0.65, R('bone', 6)); }
      }
      return b;
    }
    for (let i = 0; i < rays; i++) {
      const spread = (i / (rays - 1) - 0.5) * 2.2, ang = a0 + spread + rng.range(-0.15, 0.15), len = size * (0.7 + 0.6 * rng.float());
      const from = len * (0.25 + k * 0.65), to = len * (0.65 + k * 0.72);
      for (let d = from; d <= to; d += 0.5) put(16 + Math.cos(ang) * d, 16 + Math.sin(ang) * d * 0.8, k < 0.4 ? R('bone', 6) : k < 0.8 ? R('turq', 6) : R('turq', 4));
    }
    return b;
  },
});

const ASH_FRAMES = 5;
registerArt({
  id: 'fx.ash',
  kind: 'fx',
  size: { w: 28, h: 28 },
  anchor: { x: 14, y: 22 },
  params: { frame: 0 },
  frames: ASH_FRAMES,
  variants: [{ frame: 0 }, { frame: 2 }, { frame: 4 }],
  notes: 'What is left when a creature of the death lord breaks: rising ash clusters with paired ember flecks.',
  bake(p, rng) {
    const b = new PixelBuf(28, 28), k = (p.frame ?? 0) / (ASH_FRAMES - 1);
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(2, 9) * (0.4 + k), rise = k * rng.range(4, 12), r = Math.max(0.9, rng.range(1.6, 3.2) * (1 - k * 0.7));
      b.ellipse(14 + Math.cos(a) * d, 20 + Math.sin(a) * d * 0.5 - rise, r, r * 0.8, { c: R('stone', k < 0.5 ? 4 : 3), h: 4 + rise, e: 0.18, n: [0, 0] });
    }
    // Coherent 2px rising ember pairs (never isolated 1px orphan crumbs)
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(3, 9) * (0.5 + k);
      if (rng.float() > k * 0.85) {
        const ex = Math.round(14 + Math.cos(a) * d), ey = Math.round(18 + Math.sin(a) * d * 0.5 - k * 9);
        const ec = R('ember', k < 0.5 ? 6 : 4);
        if (b.inside(ex, ey)) b.put(ex, ey, { c: ec, h: 8, e: 1, n: [0, 0] });
        if (b.inside(ex + 1, ey)) b.put(ex + 1, ey, { c: ec, h: 8, e: 1, n: [0, 0] });
      }
    }
    return b;
  },
});

// ---- decals left on the ground -------------------------------------------------------------
registerArt({
  id: 'fx.pile',
  kind: 'decal',
  size: { w: 20, h: 12 },
  anchor: { x: 10, y: 7 },
  params: { size: 1, fade: 0 },
  variants: [{ size: 0, fade: 0 }, { size: 1, fade: 0 }, { size: 2, fade: 0 }, { size: 1, fade: 1 }, { size: 1, fade: 2 }],
  notes: 'Low grey ash heap left by a broken creature, flat on the ground, fading cleanly.',
  bake(p, rng) {
    const b = new PixelBuf(20, 12), rx = [4.5, 6, 8][p.size ?? 1] * (1 - (p.fade ?? 0) * 0.14), ry = rx * 0.42;
    const body = p.fade === 0 ? R('ash', 2) : p.fade === 1 ? R('ash', 1) : R('silt', 2);
    const crest = p.fade === 0 ? R('ash', 3) : p.fade === 1 ? R('ash', 2) : R('silt', 3);
    b.ellipse(10, 7, rx, ry, { c: body, h: 1, n: [0, 0] });
    b.ellipse(9.4, 6.4, rx * 0.55, ry * 0.5, { c: crest, h: 2, n: [-0.2, -0.3] });
    if ((p.fade ?? 0) < 2) {
      for (let i = 0; i < 3 + (p.size ?? 1); i++) {
        const a = rng.range(0, Math.PI * 2), x = Math.round(10 + Math.cos(a) * (rx + 1.2)), y = Math.round(7 + Math.sin(a) * (ry + 0.8));
        b.put(x, y, { c: body, h: 0, n: [0, 0] }); b.put(x + 1, y, { c: body, h: 0, n: [0, 0] });
      }
    }
    return b;
  },
});

registerArt({
  id: 'fx.scuff',
  kind: 'decal',
  size: { w: 24, h: 12 },
  anchor: { x: 12, y: 6 },
  params: { dir: 2, fade: 0 },
  variants: [{ dir: 2, fade: 0 }, { dir: 0, fade: 0 }, { dir: 3, fade: 1 }, { dir: 5, fade: 2 }],
  notes: 'Shallow crescent gouge left in earth where a heavy strike landed.',
  bake(p) {
    const b = new PixelBuf(24, 12), a = Math.atan2(Math.cos((p.dir ?? 2) * Math.PI / 4) * 0.5, Math.sin((p.dir ?? 2) * Math.PI / 4));
    const ux = Math.cos(a), uy = Math.sin(a);
    const cut = p.fade === 0 ? R('silt', 1) : p.fade === 1 ? R('silt', 2) : R('silt', 3), len = 7 - (p.fade ?? 0);
    for (let t = -len; t <= len; t += 0.5) {
      const bow = 2.2 * (1 - (t / len) ** 2), x = 12 - uy * t + ux * bow, y = 6 + ux * t * 0.6 + uy * bow * 0.6;
      b.put(Math.round(x), Math.round(y), { c: cut, h: 0, n: [0, 0] });
      if (Math.abs(t) < len * 0.55) b.put(Math.round(x - ux), Math.round(y - uy * 0.6), { c: cut, h: 0, n: [0, 0] });
    }
    return b;
  },
});

const GLINT_FRAMES = 3;
registerArt({
  id: 'fx.glint',
  kind: 'fx',
  size: { w: 11, h: 11 },
  anchor: { x: 5, y: 5 },
  params: { frame: 0 },
  frames: GLINT_FRAMES,
  variants: [{ frame: 0 }, { frame: 1 }, { frame: 2 }],
  notes: 'Ember lock glint on an enemy when its telegraph commits.',
  bake(p) {
    const b = new PixelBuf(11, 11), f = (p.frame ?? 0) % GLINT_FRAMES;
    const arm = [2, 4, 3][f], core = [R('ember', 8), R('ember', 7), R('ember', 5)][f], tip = [R('ember', 6), R('ember', 5), R('ember', 4)][f];
    const put = (x, y, c) => b.put(x, y, { c, h: 14, e: 1, n: [0, 0] });
    for (let k = -arm; k <= arm; k++) { put(5 + k, 5, Math.abs(k) < arm ? core : tip); put(5, 5 + k, Math.abs(k) < arm ? core : tip); }
    if (f < 2) { put(4, 4, tip); put(6, 4, tip); put(4, 6, tip); put(6, 6, tip); }
    return b;
  },
});

// ============================================================================================
// NEW MASTER PIXEL FX SPRITES (OVERHAUL_SPEC.md Section 4.5)
// ============================================================================================

// ---- fx.element_burst: elemental impact bursts (fire, bleed, wind, shadow, ghost, stagger) -
const BURST_FRAMES = 4;
const BURST_PALS = {
  fire:    [R('ember', 8), R('ember', 6), R('ember', 4), R('ember', 2)],
  bleed:   [R('bone', 6), R('obsidian', 5), R('obsidian', 3), R('obsidian', 1)],
  wind:    [R('bone', 6), R('jade', 6), R('water', 5), R('water', 3)],
  shadow:  [R('ash', 4), R('indigo', 5), R('indigo', 3), R('obsidian', 1)],
  ghost:   [R('turq', 7), R('turq', 6), R('turq', 4), R('turq', 2)],
  stagger: [R('bone', 6), R('amber', 4), R('amber', 3), R('amber', 1)],
};
registerArt({
  id: 'fx.element_burst',
  kind: 'fx',
  size: { w: 32, h: 32 },
  anchor: { x: 16, y: 16 },
  params: { element: 'fire', frame: 0 },
  frames: BURST_FRAMES,
  variants: [
    { element: 'fire', frame: 0 }, { element: 'fire', frame: 2 },
    { element: 'bleed', frame: 1 }, { element: 'wind', frame: 1 },
    { element: 'shadow', frame: 1 }, { element: 'ghost', frame: 1 },
    { element: 'stagger', frame: 1 },
  ],
  notes: 'Crisp on-palette elemental impact bursts: ember flare, obsidian bleed shards, wind swirl, mirror shatter, Ghost-Step turquoise star, poise-break shatter.',
  bake(p, rng) {
    const b = new PixelBuf(32, 32), el = p.element ?? 'fire', f = (p.frame ?? 0) % BURST_FRAMES;
    const pal = BURST_PALS[el] ?? BURST_PALS.fire;
    const cx = 16, cy = 16;

    if (el === 'fire') {
      // Blazing cluster of expanding ember tongues & golden core
      const rCore = [5.5, 4.2, 2.6, 0][f];
      if (rCore > 0) b.ellipse(cx, cy, rCore, rCore * 0.85, { c: pal[f === 0 ? 0 : 1], h: 14, e: 1, n: [0, 0] });
      const tongues = 6;
      for (let i = 0; i < tongues; i++) {
        const a = (i / tongues) * Math.PI * 2 + f * 0.25 + rng.range(-0.2, 0.2);
        const r0 = 2.5 + f * 2.8, r1 = 6.5 + f * 2.9;
        const w0 = f < 2 ? 2.6 : 1.8, w1 = f < 2 ? 1.4 : 1.0;
        blade(b, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8, w0, w1, (x, y, t) => ({
          c: pal[t < 0.4 ? Math.min(3, f) : Math.min(3, f + 1)], h: 14, e: 1, n: [0, 0],
        }));
      }
    } else if (el === 'bleed') {
      // Knapped razor black-obsidian shards with bright pale-bone leading facets (zero DANGER!)
      const shards = 6;
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2 + 0.3 + rng.range(-0.22, 0.22);
        const r0 = 1.5 + f * 3.1, r1 = 6.5 + f * 3.0;
        blade(b, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.82, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.82, 2.4 - f * 0.3, 1.0, (x, y, t, s) => ({
          c: s < -0.15 && f < 2 ? pal[0] : t < 0.5 ? pal[1] : pal[2], h: 14, e: s < -0.15 ? 0.9 : 0.4, n: [0, 0],
        }));
      }
      if (f === 0) b.ellipse(cx, cy, 3.2, 3.2, { c: pal[0], h: 15, e: 1, n: [0, 0] });
    } else if (el === 'wind') {
      // Spiraling Ehecatl conch-gale ribbons curling outward
      for (let arm = 0; arm < 3; arm++) {
        const a0 = (arm / 3) * Math.PI * 2 + f * 0.7;
        for (let i = 0; i <= 14; i++) {
          const u = i / 14, rad = 2.5 + f * 2.2 + u * (5.5 + f * 1.4), ang = a0 + u * 1.65;
          const x = Math.round(cx + Math.cos(ang) * rad), y = Math.round(cy + Math.sin(ang) * rad * 0.7);
          const c = pal[u < 0.3 ? Math.min(3, f) : Math.min(3, f + 1)];
          if (b.inside(x, y)) b.put(x, y, { c, h: 13, e: 0.9, n: [0, 0] });
          if (f < 3 && b.inside(x + 1, y)) b.put(x + 1, y, { c, h: 13, e: 0.9, n: [0, 0] });
        }
      }
    } else if (el === 'shadow') {
      // Tezcatlipoca smoking-mirror fractured diamond shards & dark indigo smoke rings
      const rad = 4.5 + f * 3.0;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        const x0 = cx + Math.cos(a) * (rad * 0.35), y0 = cy + Math.sin(a) * (rad * 0.35);
        const x1 = cx + Math.cos(a) * rad, y1 = cy + Math.sin(a) * rad;
        blade(b, x0, y0, x1, y1, 3.0 - f * 0.4, 1.2, (x, y, t, s) => ({
          c: s < -0.1 && f < 2 ? pal[0] : t < 0.55 ? pal[1] : pal[2], h: 14, e: s < -0.1 ? 0.9 : 0.5, n: [0, 0],
        }));
      }
      if (f < 2) b.ellipse(cx, cy, 4.0 - f * 1.4, 4.0 - f * 1.4, { c: pal[f === 0 ? 0 : 1], h: 15, e: 0.95, n: [0, 0] });
    } else if (el === 'ghost') {
      // Crystalline Ghost-Step turquoise diamond & four crisp cardinal flares
      const r = 4 + f * 3;
      const thick = f < 2 ? 2 : 1;
      for (let t = -r; t <= r; t++) {
        const x1 = cx + t, yTop = cy - (r - Math.abs(t)), yBot = cy + (r - Math.abs(t));
        const col = pal[Math.min(3, f + (Math.abs(t) > r * 0.6 ? 1 : 0))];
        for (let d = 0; d < thick; d++) {
          if (b.inside(x1, yTop + d)) b.put(x1, yTop + d, { c: col, h: 14, e: 1, n: [0, 0] });
          if (b.inside(x1, yBot - d)) b.put(x1, yBot - d, { c: col, h: 14, e: 1, n: [0, 0] });
        }
      }
      if (f < 2) b.ellipse(cx, cy, 3.2 - f, 3.2 - f, { c: pal[0], h: 15, e: 1, n: [0, 0] });
    } else {
      // Stagger / Poise-Break: dramatic golden-bone 8-ray shock shatter
      const rays = 8;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2;
        const long = (i & 1) === 0 ? 1.0 : 0.72;
        const r0 = (1.5 + f * 2.8) * long, r1 = (8.5 + f * 2.4) * long;
        blade(b, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8, 2.8 - f * 0.4, 1.2, (x, y, t) => ({
          c: pal[t < 0.35 && f < 2 ? 0 : Math.min(3, f + 1)], h: 15, e: 1, n: [0, 0],
        }));
      }
    }
    return b;
  },
});

// ---- fx.shockwave: expanding 2:1 elliptical ground shockwave ring ----------------------------
const WAVE_FRAMES = 4;
const WAVE_PALS = {
  default: [R('bone', 6), R('turq', 6), R('turq', 4), R('turq', 2)],
  fire:    [R('ember', 8), R('ember', 6), R('ember', 4), R('ember', 2)],
  wind:    [R('bone', 6), R('jade', 6), R('water', 5), R('water', 3)],
  shadow:  [R('ash', 4), R('indigo', 5), R('indigo', 3), R('indigo', 1)],
  stagger: [R('bone', 6), R('amber', 4), R('amber', 3), R('amber', 1)],
};
registerArt({
  id: 'fx.shockwave',
  kind: 'fx',
  size: { w: 64, h: 36 },
  anchor: { x: 32, y: 18 },
  params: { element: 'default', frame: 0, size: 0 },
  frames: WAVE_FRAMES,
  variants: [
    { element: 'default', frame: 0, size: 0 }, { element: 'default', frame: 2, size: 1 },
    { element: 'fire', frame: 1, size: 1 }, { element: 'wind', frame: 1, size: 1 },
    { element: 'shadow', frame: 1, size: 0 }, { element: 'stagger', frame: 1, size: 1 },
  ],
  notes: 'Expanding 2:1 ground-perspective elliptical shockwave ring (staff slam, poise-break, wall-slam, Ghost-Step).',
  bake(p) {
    const b = new PixelBuf(64, 36), f = (p.frame ?? 0) % WAVE_FRAMES, big = (p.size ?? 0) > 0;
    const pal = WAVE_PALS[p.element] ?? WAVE_PALS.default;
    const cx = 32, cy = 18;
    const maxR = big ? 28 : 18;
    const rOuter = maxR * (0.34 + (f / (WAVE_FRAMES - 1)) * 0.64);
    const thick = f === 0 ? 3.2 : f === 1 ? 2.6 : f === 2 ? 2.0 : 1.5;
    const rInner = Math.max(1, rOuter - thick);
    const cLead = pal[Math.min(3, f)], cTrail = pal[Math.min(3, f + 1)];
    for (let y = 1; y < 35; y++) for (let x = 1; x < 63; x++) {
      const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) * 2.0;
      const d = Math.hypot(dx, dy);
      if (d < rInner || d > rOuter) continue;
      // On final fade frame, gently break into 4 cohesive arc quarters so it dissolves cleanly
      if (f === 3) {
        const ang = Math.atan2(dy, dx);
        if (Math.abs(Math.sin(ang * 2)) < 0.35) continue;
      }
      const outerEdge = (d - rInner) / Math.max(0.5, thick) > 0.5;
      b.put(x, y, { c: outerEdge ? cLead : cTrail, h: 2, e: f < 2 ? 1 : 0.72, n: [0, 0] });
    }
    return b;
  },
});

// ---- fx.web: Cave Spider (tocatl) pale silk snare ground decal -----------------------------
registerArt({
  id: 'fx.web',
  kind: 'decal',
  size: { w: 36, h: 22 },
  anchor: { x: 18, y: 11 },
  params: { fade: 0 },
  variants: [{ fade: 0 }, { fade: 1 }, { fade: 2 }],
  notes: 'Pale silk web snare laid on the ground by the Cave Spider (tocatl); dissolves in two fades or when dodged through.',
  bake(p) {
    const b = new PixelBuf(36, 22), fade = p.fade ?? 0;
    const cx = 18, cy = 11;
    const silk = fade === 0 ? R('bone', 5) : fade === 1 ? R('ash', 3) : R('ash', 1);
    const dim = fade === 0 ? R('ash', 3) : fade === 1 ? R('ash', 2) : R('stone', 2);
    const rx = 15 - fade * 1.5, ry = rx * 0.54;
    const spokes = 8;
    // Radial silk strands (clean connected pixel runs)
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2 + 0.2;
      const steps = 16;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = Math.round(cx + Math.cos(a) * rx * t), y = Math.round(cy + Math.sin(a) * ry * t);
        if (b.inside(x, y)) b.put(x, y, { c: t < 0.65 ? silk : dim, h: 0.5, e: fade === 0 ? 0.22 : 0.08, n: [0, 0] });
      }
    }
    // Two scalloped concentric spiral rings
    for (const k of [0.45, 0.82]) {
      const n = 48;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const sag = 1 - 0.12 * Math.abs(Math.sin((a - 0.2) * (spokes / 2)));
        const x = Math.round(cx + Math.cos(a) * rx * k * sag), y = Math.round(cy + Math.sin(a) * ry * k * sag);
        if (b.inside(x, y)) b.put(x, y, { c: k < 0.6 ? silk : dim, h: 0.5, e: fade === 0 ? 0.18 : 0.06, n: [0, 0] });
      }
    }
    // Solid 2x2 silk hub so center reads cleanly
    b.rect(cx - 1, cy - 1, 2, 2, { c: silk, h: 1, e: fade === 0 ? 0.3 : 0.1, n: [0, 0] });
    return b;
  },
});
