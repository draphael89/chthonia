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
    const size = [5, 8, 12][p.tier], rays = [4, 6, 8][p.tier], k = p.frame / (SPARK_FRAMES - 1);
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
