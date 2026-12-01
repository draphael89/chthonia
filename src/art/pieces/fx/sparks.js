// The small drawings that say a blow landed: a spark thrown along the swing, in three sizes,
// and the grey puff a body leaves when it breaks into ash. Each is a few frames and is light,
// so it glows and is not lit.

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { R } from '../../paintkit.js';

const SPARK_FRAMES = 4;
registerArt({
  id: 'fx.spark',
  kind: 'fx',
  size: { w: 32, h: 32 },
  anchor: { x: 16, y: 16 },
  params: { tier: 0, frame: 0, dir: 2 },
  frames: SPARK_FRAMES,
  variants: [{ tier: 0, frame: 0 }, { tier: 1, frame: 1 }, { tier: 2, frame: 1 }, { tier: 2, frame: 3, dir: 1 }],
  notes: 'A hit spark: a bright core for one frame, then rays thrown along the swing that thin and break. Three tiers.',
  bake(p, rng) {
    const b = new PixelBuf(32, 32), a0 = Math.atan2(Math.cos(p.dir * Math.PI / 4), Math.sin(p.dir * Math.PI / 4));   // screen angle of the facing
    // small enough that the body it lands on stays in view: the star is the blow, not a curtain over it
    const size = [4, 6, 8][p.tier], rays = [4, 6, 8][p.tier], k = p.frame / (SPARK_FRAMES - 1);
    const put = (x, y, c) => { if (b.inside(Math.round(x), Math.round(y))) b.put(Math.round(x), Math.round(y), { c, h: 12, e: 1, n: [0, 0] }); };
    if (p.frame === 0) {                                             // the contact frame: a hard white star
      for (let i = -size; i <= size; i++) { const w = Math.abs(i) < size * 0.4 ? 1 : 0; for (let j = -w; j <= w; j++) { put(16 + i * 0.6, 16 + j, R('bone', 6)); put(16 + j, 16 + i * 0.6, R('bone', 6)); } }
      return b;
    }
    for (let i = 0; i < rays; i++) {
      const spread = (i / (rays - 1) - 0.5) * 2.2, ang = a0 + spread + rng.range(-0.15, 0.15), len = size * (0.7 + 0.6 * rng.float());
      const from = len * (0.25 + k * 0.7), to = len * (0.6 + k * 0.75);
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
  notes: 'What is left when one of them breaks: a low grey burst that rises, thins and goes out, with a few embers in it.',
  bake(p, rng) {
    const b = new PixelBuf(28, 28), k = p.frame / (ASH_FRAMES - 1);
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, Math.PI * 2), d = rng.range(2, 9) * (0.4 + k), rise = k * rng.range(4, 12), r = Math.max(0.6, rng.range(1.5, 3.2) * (1 - k * 0.75));
      b.ellipse(14 + Math.cos(a) * d, 20 + Math.sin(a) * d * 0.5 - rise, r, r * 0.8, { c: R('stone', k < 0.5 ? 4 : 3), h: 4 + rise, e: 0.18, n: [0, 0] });
    }
    for (let i = 0; i < 4; i++) { const a = rng.range(0, Math.PI * 2), d = rng.range(3, 10) * (0.5 + k); if (rng.float() > k) b.put(Math.round(14 + Math.cos(a) * d), Math.round(18 + Math.sin(a) * d * 0.5 - k * 9), { c: R('ember', k < 0.5 ? 6 : 4), h: 8, e: 1, n: [0, 0] }); }
    return b;
  },
});

// ---- what a fight leaves on the ground -----------------------------------------------------
registerArt({
  id: 'fx.pile',
  kind: 'decal',
  size: { w: 20, h: 12 },
  anchor: { x: 10, y: 7 },
  params: { size: 1, fade: 0 },
  variants: [{ size: 0, fade: 0 }, { size: 1, fade: 0 }, { size: 2, fade: 0 }, { size: 1, fade: 1 }, { size: 1, fade: 2 }],
  notes: 'The ash one of them leaves: a low grey heap with a paler crest and a few flecks, lying flat. Three sizes; it sinks into the ground in two fades before it goes.',
  bake(p, rng) {
    const b = new PixelBuf(20, 12), rx = [4.5, 6, 8][p.size] * (1 - p.fade * 0.14), ry = rx * 0.42;
    const body = p.fade === 0 ? R('ash', 2) : p.fade === 1 ? R('ash', 1) : R('silt', 2), crest = p.fade === 0 ? R('ash', 3) : p.fade === 1 ? R('ash', 2) : R('silt', 3);
    b.ellipse(10, 7, rx, ry, { c: body, h: 1, n: [0, 0] });
    b.ellipse(9.4, 6.4, rx * 0.55, ry * 0.5, { c: crest, h: 2, n: [-0.2, -0.3] });
    // flecks at the rim, in pairs, so the heap has a broken edge and no lone pixel
    if (p.fade < 2) for (let i = 0; i < 3 + p.size; i++) { const a = rng.range(0, Math.PI * 2), x = Math.round(10 + Math.cos(a) * (rx + 1.2)), y = Math.round(7 + Math.sin(a) * (ry + 0.8)); b.put(x, y, { c: body, h: 0, n: [0, 0] }); b.put(x + 1, y, { c: body, h: 0, n: [0, 0] }); }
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
  notes: 'Where a heavy blow landed: a shallow crescent of darker earth, lying across the swing, never along it, so it cannot be taken for a standing thing. It weathers out in two fades.',
  bake(p) {
    // across the blow: the arc the blade drew on the ground, wide and flat
    const b = new PixelBuf(24, 12), a = Math.atan2(Math.cos(p.dir * Math.PI / 4) * 0.5, Math.sin(p.dir * Math.PI / 4)), ux = Math.cos(a), uy = Math.sin(a);
    const cut = p.fade === 0 ? R('silt', 1) : p.fade === 1 ? R('silt', 2) : R('silt', 3), len = 7 - p.fade;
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
  notes: 'The glint on an enemy at the moment its attack stops following you: a small ember cross that opens and goes. Ember, not white: white means a blow landed.',
  bake(p) {
    const b = new PixelBuf(11, 11), arm = [2, 4, 3][p.frame], core = [R('ember', 8), R('ember', 7), R('ember', 5)][p.frame], tip = [R('ember', 6), R('ember', 5), R('ember', 4)][p.frame];
    const put = (x, y, c) => b.put(x, y, { c, h: 14, e: 1, n: [0, 0] });
    for (let k = -arm; k <= arm; k++) { put(5 + k, 5, Math.abs(k) < arm ? core : tip); put(5, 5 + k, Math.abs(k) < arm ? core : tip); }
    if (p.frame < 2) { put(4, 4, tip); put(6, 4, tip); put(4, 6, tip); put(6, 6, tip); }
    return b;
  },
});
