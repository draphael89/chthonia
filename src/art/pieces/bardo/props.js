// What stands on the Bardo's terraces. The light here has no lamp (docs/LORE.md): it comes from
// the north-west and a little above, the same for every piece, and each piece is shaded by its
// painter in flat tones, the way cel is. A form gets three tones (toward the light, across it,
// away from it) and a top; nothing is left to a gradient. Every row here has its lore row.

import { registerArt } from '../../registry.js';
import { PixelBuf, MATERIAL } from '../../../engine/pixelbuf.js';
import { R, KY, sculpt, grid, selout, darkestOf } from '../../paintkit.js';

const P = (i) => R('pearl', i);
const dark = darkestOf(R('pearl', 0), 1);
/** the Bardo's light: from the north-west and above (x right, y toward the viewer, z up) */
const LIGHT = (() => { const v = [-0.55, -0.6, 0.58], l = Math.hypot(...v); return v.map((c) => c / l); })();
/** which of a form's tones a surface gets: 2 toward the light, 1 across it, 0 away */
const band = (n) => { const l = Math.hypot(n[0], n[1], n[2]) || 1, k = (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / l; return k > 0.38 ? 2 : k > -0.12 ? 1 : 0; };

// ---- the hearth ------------------------------------------------------------------------------
// A low ring of cut stone holding a bed of coals. The one warm thing in the place: the stone
// itself stays the terrace's cool pearl, and only what faces the fire, the inside of the ring,
// takes its colour.
registerArt({
  id: 'bardo.hearth',
  kind: 'prop',
  size: { w: 52, h: 34 },
  anchor: { x: 26, y: 23 },
  notes: 'A stone ring on a low step, coals inside. Read: a round kerb lit from the upper left, glowing within.',
  cast: { dy: -1, rx: 19, ry: 9, h: 8 },
  // it lights what stands near it; the pool on the stone is paving (terrain.js)
  light: () => ({ dx: 0, dy: -2, z: 14, radius: 96, color: 0xffb060, intensity: 1.25, flicker: 0.14, embers: 0.5 }),
  bake() {
    const b = new PixelBuf(52, 34), RS = 23, RO = 18, RI = 13.5, HS = 2, H = 8;
    sculpt(b, { ox: 26, oy: 23, x0: -RS, x1: RS, y0: -RS, y1: RS, z1: H, step: 0.2 }, (x, y, z) => {
      const d = Math.hypot(x, y) || 1e-6;
      if (d > RS || z > H) return null;
      if (d > RO) {                                                                 // the step
        if (z > HS) return null;
        if (z > HS - 0.7) return { c: P(d > RS - 1.2 ? 7 : 6), n: [0, 0, 1] };
        return { c: P(band([x / d, y / d, 0.2]) === 0 ? 3 : 4), n: [x / d, y / d, 0.2] };
      }
      if (d >= RI) {
        if (z > H - 0.7) return { c: P(7), n: [0, 0, 1] };                        // the ring's top, full in the light
        if (d < RI + 0.8) return { c: z > 4.5 ? R('amber', 3) : R('amber', 1), n: [-x / d, -y / d, 0.2], e: 0.4 };   // its inner face, lit by the coals
        const n = [x / d, y / d, 0.22], k = band(n);
        // the ring is cut stones: a joint every tenth of the way round, a course line half way up, a dark foot
        const joint = Math.abs((((Math.atan2(y, x) / (Math.PI * 2)) * 10) % 1 + 1) % 1 - 0.5) > 0.46;
        if (z < HS + 0.9) return { c: P(3), n };
        if (joint || (z > 4.6 && z < 5.4)) return { c: P(k === 0 ? 3 : 4), n };
        return { c: P(k === 2 ? 6 : k === 1 ? 5 : 4), n };
      }
      if (z > 4) return null;                                                       // the hollow above the coals
      // the coal bed: dark, with embers in clusters two pixels wide, thickest in the middle
      const cx = Math.floor((x + 30) / 2), cy = Math.floor((y + 30) / 3), hsh = ((cx * 73856093) ^ (cy * 19349663)) >>> 0, r = (hsh % 97) / 97;
      // a bright heart, a ring of orange round it, and a few dark lumps of coal out by the stone
      if (d < 5) return { c: R('ember', 7), n: [0, 0, 1], e: 1 };
      const lump = d > 7.5 && r < 0.34;
      return { c: lump ? R('umber', 1) : R('ember', d < 9.5 ? 5 : 4), n: [0, 0, 1], e: lump ? 0.1 : 0.9 };
    });
    selout(b, dark);
    return b;
  },
});

// ---- a lamp -------------------------------------------------------------------------------------
// One stands for each of those who wait. Dark, it is a post with a cold glass; lit, the glass is
// the traveller's turquoise, the only place that colour is found on the terraces.
registerArt({
  id: 'bardo.lamp',
  kind: 'prop',
  size: { w: 14, h: 38 },
  anchor: { x: 7, y: 35 },
  params: { lit: true },
  variants: [{ lit: true }, { lit: false }],
  notes: 'A lamp on a slender post of dark stone. Read lit: a turquoise glass under a small cap. Read dark: the same shape, cold.',
  cast: { dy: -1, rx: 2.5, ry: 1.5, h: 28 },
  light: (p) => (p.lit ? { dx: 0, dy: -1, z: 26, radius: 44, color: 0x62cdb8, intensity: 0.5, flicker: 0.04 } : null),
  bake(p) {
    const b = new PixelBuf(14, 38), cx = 7, base = 35;
    const up = (y) => base - y;
    const stone = (x, y, w, h, lo = 1) => b.rect(x, y, w, h, (X, Y) => ({ c: P(X < cx ? lo + 2 : lo), h: up(Y), n: [X < cx ? -0.4 : 0.4, 0.3] }));
    // a stepped foot, a slender post, a collar under the glass: one dark stone, its west side two tones lighter
    stone(cx - 3, base - 1, 6, 2); stone(cx - 2, base - 3, 4, 2);
    stone(cx - 1, base - 23, 2, 20);
    stone(cx - 2, base - 24, 4, 1);
    const top = base - 33;
    // the cap: a point, then eaves a pixel wider than the glass
    stone(cx - 1, top - 1, 2, 1); stone(cx - 3, top, 6, 1); stone(cx - 4, top + 1, 8, 1);
    b.rect(cx - 3, top + 2, 6, 7, (x, y) => {
      if (x === cx - 3 || x === cx + 2) return { c: P(1), h: up(y), n: [x < cx ? -0.5 : 0.5, 0.2] };
      if (!p.lit) return { c: x === cx - 2 && y < top + 5 ? P(4) : P(2), h: up(y), n: [0, 0.4] };
      const core = (x === cx - 1 || x === cx) && y >= top + 4 && y <= top + 7;
      return { c: core ? R('turq', 7) : y < top + 4 ? R('turq', 6) : R('turq', 5), h: up(y), e: core ? 1 : 0.8, n: [0, 0] };
    });
    selout(b, dark);
    return b;
  },
});

// ---- a tree ----------------------------------------------------------------------------------------
// Pale leaves in rounded masses, each mass three flat tones, with a few knots of blossom where the
// light falls. One normal for each tone, not one for each pixel, and no crumb pass: a crown shaded
// smoothly breaks into stripes once it is lit.
registerArt({
  id: 'bardo.tree',
  kind: 'prop',
  sway: 0.2,
  size: { w: 64, h: 70 },
  anchor: { x: 32, y: 66 },
  params: { size: 1 },
  variants: [{ size: 1 }, { size: 0 }],
  notes: 'A tree of the Bardo. Read: a leaning trunk that forks, each limb carrying one flat pad of pale leaves lit from above, blossom on the pads.',
  cast: (p) => ({ dy: -1, rx: 4 + p.size, ry: 2.5, h: 30 + p.size * 8 }),
  bake(p, rng) {
    const b = new PixelBuf(64, 70), cx = 32, base = 66, big = p.size > 0;
    const up = (y) => base - y, side = rng.chance(0.5) ? 1 : -1;
    // a limb: a stroke two or three pixels wide, its west side the lighter
    const limb = (x0, y0, x1, y1, bend, w0, w1) => {
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t + bend * Math.sin(t * Math.PI), y = y0 + (y1 - y0) * t, wd = w0 + (w1 - w0) * t;
        for (let dx = -Math.ceil(wd / 2); dx < Math.ceil(wd / 2); dx++) for (let dy = 0; dy < 2; dy++) {
          const X = Math.round(x) + dx, Y = Math.round(y) + dy;
          b.put(X, Y, { c: R('umber', dx < 0 ? 4 : dx === 0 && wd > 2.4 ? 3 : 1), h: up(Y), n: [dx < 0 ? -0.4 : 0.4, 0.3] });
        }
      }
    };
    // a pad of leaves: a flattened round mass in four flat tones from its lit top to its underside
    const pad = (px, py, rx, ry) => {
      for (let y = Math.floor(py - ry); y <= Math.ceil(py + ry); y++) for (let x = Math.floor(px - rx); x <= Math.ceil(px + rx); x++) {
        const u = (x + 0.5 - px) / rx, v = (y + 0.5 - py) / ry;
        if (u * u + v * v > 1) continue;
        const k = v + u * 0.28;                                                        // lit from above and a little from the left
        const tone = k < -0.42 ? 5 : k < 0.18 ? 4 : k < 0.62 ? 3 : 2;
        b.put(x, y, { c: R('leaf', tone), h: up(y) + 5, n: tone >= 5 ? [-0.25, -0.35] : tone === 4 ? [0, -0.1] : [0.2, 0.4], m: MATERIAL.foliage });
      }
      // blossom, in the light: a knot or two of three pixels
      for (let k = 0; k < 2; k++) {
        const x = Math.round(px + rng.range(-0.6, 0.5) * rx), y = Math.round(py - ry * rng.range(0.25, 0.7));
        if (!b.covered(x, y) || !b.covered(x + 1, y) || !b.covered(x, y + 1)) continue;
        const sp = (c) => ({ c, h: up(y) + 7, n: [-0.2, -0.3], m: MATERIAL.foliage });
        b.put(x, y, sp(R('petal', 4))); b.put(x + 1, y, sp(R('petal', 3))); b.put(x, y + 1, sp(R('petal', 3)));
      }
    };
    // the trunk leans one way and forks; each limb ends under its pad
    const lean = side * (big ? 5 : 4), forkX = cx + lean, forkY = base - (big ? 24 : 19);
    limb(cx, base, forkX, forkY, -side * 1.5, big ? 5 : 4, 3);
    for (const dx of [-3, 2]) b.rect(cx + dx, base - 1, 2, 2, (x, y) => ({ c: R('umber', dx < 0 ? 4 : 1), h: up(y), n: [dx < 0 ? -0.4 : 0.4, 0.3] }));   // roots
    const pads = big
      ? [[-side * 15, -34, 12, 6], [side * 12, -43, 13, 6.5], [side * 17, -25, 9, 4.6], [-side * 2, -54, 10, 5]]
      : [[-side * 11, -28, 10, 5], [side * 10, -35, 11, 5.4], [-side * 1, -44, 8, 4.2]];
    // far limbs first, so a nearer pad covers the limb behind it
    for (const [dx, dy] of pads) limb(forkX, forkY, cx + dx * 0.82, base + dy + 3, -side * 1.2, 2.6, 2);
    for (const [dx, dy, rx, ry] of [...pads].sort((p1, p2) => p1[1] - p2[1])) pad(cx + dx, base + dy, rx, ry);
    selout(b, darkestOf(R('leaf', 0), 0));
    return b;
  },
});

// ---- a kerb post --------------------------------------------------------------------------------
// A short stone post with a cap, one at each corner of a terrace: they give the edge a rhythm and
// say where the stone ends.
registerArt({
  id: 'bardo.post',
  kind: 'prop',
  size: { w: 10, h: 18 },
  anchor: { x: 5, y: 15 },
  notes: 'A short capped post of the terrace stone. Read: a square shaft, a wider cap, lit from the upper left.',
  cast: { dy: -1, rx: 3, ry: 1.8, h: 11 },
  bake() {
    const b = new PixelBuf(10, 18), cx = 5, base = 15, up = (y) => base - y;
    const block = (x, y, w, h, lit, shade) => b.rect(x, y, w, h, (X, Y) => ({ c: P(X < cx ? lit : shade), h: up(Y), n: [X < cx ? -0.4 : 0.4, 0.3] }));
    block(cx - 3, base - 1, 6, 2, 5, 3);            // foot
    block(cx - 2, base - 9, 4, 8, 6, 4);            // shaft
    block(cx - 3, base - 11, 6, 2, 6, 4);           // cap's side
    b.rect(cx - 3, base - 12, 6, 1, (X, Y) => ({ c: P(7), h: up(Y), n: [0, -0.3] }));   // cap's top, full in the light
    selout(b, dark);
    return b;
  },
});

// ---- a brazier ----------------------------------------------------------------------------------
// A stone bowl on a short post, holding a small fire: the pair of them mark the way down.
registerArt({
  id: 'bardo.brazier',
  kind: 'prop',
  size: { w: 12, h: 20 },
  anchor: { x: 6, y: 17 },
  notes: 'A small stone brazier. Read: a short post, a wide bowl, coals.',
  cast: { dy: -1, rx: 3.5, ry: 2, h: 13 },
  light: () => ({ dx: 0, dy: -2, z: 16, radius: 50, color: 0xffb060, intensity: 0.8, flicker: 0.2, embers: 0.25 }),
  bake() {
    const b = new PixelBuf(12, 20), cx = 6, base = 17, up = (y) => base - y;
    const block = (x, y, w, h, lit, shade) => b.rect(x, y, w, h, (X, Y) => ({ c: P(X < cx ? lit : shade), h: up(Y), n: [X < cx ? -0.4 : 0.4, 0.3] }));
    block(cx - 3, base - 1, 6, 2, 5, 3); block(cx - 1, base - 9, 2, 8, 6, 4);       // foot and post
    block(cx - 3, base - 11, 6, 2, 6, 4); block(cx - 5, base - 13, 10, 2, 6, 4);    // the bowl, widening
    b.rect(cx - 5, base - 14, 10, 1, (X, Y) => ({ c: X === cx - 5 || X === cx + 4 ? P(7) : R('ember', 5), h: up(Y), e: X === cx - 5 || X === cx + 4 ? 0 : 0.9, n: [0, -0.3] }));   // its rim, and the coals between
    selout(b, dark);
    return b;
  },
});

// ---- the keeper ---------------------------------------------------------------------------------
// The one who was here first, and keeps the fire and the lamps. Robed in the violet of the
// blossom, hooded pale, a small lit lamp in one hand: no weapon, nothing to be afraid of. Every
// pixel is a decision at this size, so the figure is a grid; it breathes by sinking one pixel.
const KEEPER = [
  '......oooo......',
  '.....ohhhho.....',
  '....ohhhhhHo....',
  '...ohhhhhhHHo...',
  '...ohhffffHHo...',
  '...ohfeffeHHo...',
  '...ohffffffHo...',
  '....oHffffHo....',
  '.....oHssHo.....',
  '....oLLssRRo....',
  '...oLLrrrrRRo...',
  '..oLLrrrrrrRRo..',
  '..oLrrrrrrrrRo..',
  '..oLrrrssrrrRo..',
  '..oLrrrssrrrRo..',
  '..oLrrrrrrrrRo..',
  '..oLrrrrrrrrRo..',
  '...oLrrrrrrRRo..',
  '...oLrrrrrrRo...',
  '...oLrrrrrrRo...',
  '...oLrrrrrrRo...',
  '...oLrrrrrrRo...',
  '..oLLrrrrrrRRo..',
  '..oLrrrrrrrrRo..',
  '..oLrrrrrrrrRo..',
  '..oLrrrrrrrrRo..',
  '..ooRRRooRRRoo..',
  '...oooo..oooo...',
];
/** the lamp the keeper carries: a dark frame round the traveller's turquoise, on a short handle */
const KEEPER_LAMP = ['.mm.', '.oo.', 'otTo', 'otTo', 'otto', '.oo.'];
registerArt({
  id: 'bardo.keeper',
  kind: 'actor',
  size: { w: 20, h: 30 },
  anchor: { x: 8, y: 28 },
  params: { frame: 0 },
  frames: 2, frameTicks: 46,
  variants: [{ frame: 0 }, { frame: 1 }],
  notes: 'The keeper of the hearth. Read: a hooded figure in violet, as tall as the traveller, facing us, a small lit lamp held at their left side.',
  cast: { dy: -1, rx: 4, ry: 2, h: 22 },
  bake(p) {
    const b = new PixelBuf(20, 30), base = 28, up = (y) => base - y;
    const sp = (c, n = [0, 0.3], e = 0) => (x, y) => ({ c, h: up(y), n, e });
    const key = {
      o: sp(R('indigo', 1)),
      h: sp(R('ash', 4), [-0.2, 0.2]), H: sp(R('ash', 3), [0.3, 0.3]),
      f: sp(R('umber', 7)), e: sp(R('indigo', 1)),
      L: sp(R('petal', 3), [-0.4, 0.3]), r: sp(R('petal', 2)), R: sp(R('petal', 1), [0.4, 0.3]),
      s: sp(R('bone', 5)), m: sp(R('indigo', 1)),
      t: sp(R('turq', 5), [0, 0], 0.8), T: sp(R('turq', 7), [0, 0], 1),
    };
    // breathing: on the second drawing everything above the hem sinks one pixel
    const sink = p.frame === 1 ? 1 : 0;
    const rows = sink ? ['................', ...KEEPER.slice(0, 20), ...KEEPER.slice(21)] : KEEPER;
    grid(b, 0, 1, rows, key);
    grid(b, 14, 14 + sink, KEEPER_LAMP, key);
    return b;
  },
});

// ---- a bench -------------------------------------------------------------------------------------
// A slab on two blocks, of the terrace's own stone: somewhere to sit and look at the fire.
registerArt({
  id: 'bardo.bench',
  kind: 'prop',
  size: { w: 28, h: 14 },
  anchor: { x: 14, y: 11 },
  notes: 'A low stone bench. Read: a long pale slab on two short blocks.',
  cast: { dy: -1, rx: 11, ry: 3, h: 6 },
  bake() {
    const b = new PixelBuf(28, 14), base = 11, up = (y) => base - y;
    for (const x0 of [4, 19]) b.rect(x0, base - 3, 5, 4, (x, y) => ({ c: P(x < x0 + 2 ? 4 : 3), h: up(y), n: [0, 0.4] }));   // the blocks
    b.rect(2, base - 8, 24, 3, (x, y) => ({ c: P(y === base - 8 ? 7 : 6), h: 6, n: [0, -0.2] }));                              // the slab's top
    b.rect(2, base - 5, 24, 2, (x, y) => ({ c: P(x < 14 ? 5 : 4), h: up(y), n: [0, 0.5] }));                                    // its front edge
    selout(b, dark);
    return b;
  },
});

void KY;
