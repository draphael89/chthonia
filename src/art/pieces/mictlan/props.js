// Props of the river bank. Block-out versions: correct footprint, height and light, plain
// paint. Each is replaced by its finished painter once the room's composition is locked.

import { registerArt } from '../../registry.js';
import { PixelBuf, bulge } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';

const VOID = rampAt('void', 0);

registerArt({
  id: 'mictlan.boulder',
  kind: 'prop',
  size: { w: 40, h: 34 },
  anchor: { x: 20, y: 30 },
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }],
  notes: 'A water-rounded basalt boulder. Read: one mass, lit top, dark foot.',
  cast: (p) => ({ dy: -[3, 4, 6][p.size], rx: [6, 10, 16][p.size], ry: [3, 5, 7][p.size], h: [8, 13, 19][p.size] }),
  bake(p, rng) {
    const b = new PixelBuf(40, 34);
    const rx = [7, 11, 17][p.size], ry = [6, 9, 13][p.size], top = 30 - ry * 1.5;
    const seed = rng.next();
    b.ellipse(20, 30 - ry * 0.75, rx, ry * 0.85, (x, y, u, v) => {
      const hgt = (30 - y) * 1.1 + bulge(u, rx * 0.5);
      const t = 1 - v;
      return { c: rampAt('stone', 2 + (t > 0.55 ? 1 : 0) + (t > 0.8 ? 1 : 0) + ((x * 7 + y * 3 + seed) % 11 === 0 ? 1 : 0)), h: hgt };
    });
    void top;
    b.deriveNormals({ strength: 0.9 });
    b.outline(VOID);
    return b;
  },
});

registerArt({
  id: 'mictlan.fordstone',
  kind: 'decal',
  size: { w: 28, h: 18 },
  anchor: { x: 14, y: 12 },
  flat: true,
  sortBias: -1000,
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }],
  notes: 'A flat stepping stone, barely above the water.',
  bake(p) {
    const b = new PixelBuf(28, 18);
    const rx = 9 + p.size * 1.5, ry = 5 + p.size * 0.6;
    b.ellipse(14, 10, rx, ry, (x, y, u, v) => ({ c: rampAt('stone', v < 0.75 ? 4 : 2), h: v < 0.75 ? 3 : 1 }));
    b.deriveNormals({ strength: 0.6 });
    b.outline(rampAt('water', 0));
    return b;
  },
});

registerArt({
  id: 'mictlan.reeds',
  kind: 'prop',
  size: { w: 20, h: 34 },
  anchor: { x: 10, y: 32 },
  params: { tall: false },
  variants: [{ tall: false }, { tall: true }],
  notes: 'A clump of tule reeds. Read: vertical strokes fanning from one foot.',
  cast: (p) => ({ dy: -1, rx: 4, ry: 2, h: p.tall ? 20 : 12 }),
  bake(p, rng) {
    const b = new PixelBuf(20, 34);
    const n = p.tall ? 9 : 6, H = p.tall ? 28 : 18;
    for (let i = 0; i < n; i++) {
      const x0 = 10 + rng.range(-3.5, 3.5), lean = rng.range(-5, 5), hh = H * rng.range(0.6, 1), tone = rng.int(2, 5);
      for (let k = 0; k <= hh; k++) {
        const t = k / hh, x = Math.round(x0 + lean * t * t), y = 32 - k;
        b.put(x, y, { c: rampAt('reed', Math.min(7, tone + (t > 0.7 ? 1 : 0))), h: k });
      }
    }
    b.deriveNormals({ strength: 0.4 });
    b.outline(VOID);
    return b;
  },
});

registerArt({
  id: 'mictlan.hearth',
  kind: 'prop',
  size: { w: 32, h: 40 },
  anchor: { x: 16, y: 34 },
  notes: 'The funeral fire on the bank: a ring of river stones around burning pine.',
  cast: { dy: -4, rx: 12, ry: 6, h: 4 },
  light: () => ({ dx: 0, dy: -4, z: 26, radius: 170, color: 0xffa24a, intensity: 2.9, flicker: 0.16, glow: 0.55 }),
  bake() {
    const b = new PixelBuf(32, 40);
    // ring of stones
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, x = 16 + Math.cos(a) * 11, y = 30 + Math.sin(a) * 5;
      b.ellipse(x, y, 3, 2.3, (px, py, u, v) => ({ c: rampAt('stone', v < 0.6 ? 4 : 2), h: 3 * (1 - v) + 1 }));
    }
    // embers and the fire
    b.ellipse(16, 30, 8, 3.5, { c: rampAt('ember', 2), h: 1, e: 0.5, n: [0, 0] });
    b.poly([[10, 30], [13, 18], [16, 8], [19, 17], [22, 30]], (x, y, u, v) => ({ c: rampAt('ember', v < 0.35 ? 7 : v < 0.7 ? 5 : 4), h: 30 - y, e: 1, n: [0, 0] }));
    b.deriveNormals({ strength: 0.9 });
    b.outline(VOID);
    return b;
  },
});

registerArt({
  id: 'mictlan.torch',
  kind: 'prop',
  size: { w: 12, h: 36 },
  anchor: { x: 6, y: 33 },
  notes: 'A pine torch on a stake, marking the ford.',
  cast: { dy: -1, rx: 2, ry: 1.5, h: 22 },
  light: () => ({ dx: 0, dy: 0, z: 30, radius: 96, color: 0xffb060, intensity: 1.9, flicker: 0.2, glow: 0.4 }),
  bake() {
    const b = new PixelBuf(12, 36);
    b.rect(5, 12, 2, 22, (x, y, u, v) => ({ c: rampAt('silt', 3 + (u < 0.5 ? 1 : 0)), h: 34 - y }));
    b.poly([[3, 12], [6, 2], [9, 12]], (x, y, u, v) => ({ c: rampAt('ember', v < 0.5 ? 7 : 5), h: 34 - y, e: 1, n: [0, 0] }));
    b.deriveNormals({ strength: 0.9 });
    b.outline(VOID);
    return b;
  },
});
