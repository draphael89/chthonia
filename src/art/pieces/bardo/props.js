// What stands on the Bardo's terraces. It is night here and the stone is its own colour: a form
// is shaded by its painter in flat tones (toward the light, across it, away from it, and a top),
// the light being low in the north-west, and the fires add their warmth to whatever stands near
// them through the renderer. Outlines are the dark of the thing itself, never black. Every piece
// here has its lore row.

import { registerArt } from '../../registry.js';
import { PixelBuf, MATERIAL } from '../../../engine/pixelbuf.js';
import { R, sculpt, grid, selout, darkestOf } from '../../paintkit.js';

const D = (i) => R('dusk', i);
const dark = darkestOf(R('dusk', 0), 0);
/** the Bardo's light: from the north-west and above (x right, y toward the viewer, z up) */
const LIGHT = (() => { const v = [-0.55, -0.6, 0.58], l = Math.hypot(...v); return v.map((c) => c / l); })();
/** which of a form's tones a surface gets: 2 toward the light, 1 across it, 0 away */
const band = (n) => { const l = Math.hypot(n[0], n[1], n[2]) || 1, k = (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) / l; return k > 0.38 ? 2 : k > -0.12 ? 1 : 0; };
/** a small upright block of the terrace's stone, its west side the lit one */
const block = (b, cx, base, x, y, w, h, lit, shade) => b.rect(x, y, w, h, (X, Y) => ({ c: D(X < cx ? lit : shade), h: base - Y, n: [X < cx ? -0.4 : 0.4, 0.3] }));

// ---- the hearth ------------------------------------------------------------------------------
// A ring of cut stone on a low step, a band of brass let into it, a bed of coals inside. The one
// great fire of the place.
registerArt({
  id: 'bardo.hearth',
  kind: 'prop',
  size: { w: 56, h: 36 },
  anchor: { x: 28, y: 25 },
  notes: 'A stone ring on a low step, banded in brass, coals inside. Read: a round kerb lit from the upper left, glowing within.',
  cast: { dy: -1, rx: 20, ry: 9.5, h: 9 },
  // it lights what stands near it; the pool on the stone is painted (terrain.js)
  light: () => ({ dx: 0, dy: -2, z: 14, radius: 104, color: 0xffb060, intensity: 1.0, flicker: 0.12, embers: 0.5 }),
  bake() {
    const b = new PixelBuf(56, 36), RS = 25, RO = 19.5, RI = 14.5, HS = 2, H = 9;
    sculpt(b, { ox: 28, oy: 25, x0: -RS, x1: RS, y0: -RS, y1: RS, z1: H, step: 0.2 }, (x, y, z) => {
      const d = Math.hypot(x, y) || 1e-6;
      if (d > RS || z > H) return null;
      if (d > RO) {                                                                 // the step
        if (z > HS) return null;
        if (z > HS - 0.7) return { c: D(d > RS - 1.3 ? 6 : 5), n: [0, 0, 1] };
        return { c: D(band([x / d, y / d, 0.2]) === 0 ? 1 : 2), n: [x / d, y / d, 0.2] };
      }
      if (d >= RI) {
        if (z > H - 0.7) return { c: D(d > RO - 1.2 ? 7 : 6), n: [0, 0, 1] };     // the ring's top
        if (d < RI + 0.8) return { c: z > 5 ? R('amber', 3) : R('amber', 1), n: [-x / d, -y / d, 0.2], e: 0.45 };   // its inner face, lit by the coals
        const n = [x / d, y / d, 0.22], k = band(n);
        const joint = Math.abs((((Math.atan2(y, x) / (Math.PI * 2)) * 10) % 1 + 1) % 1 - 0.5) > 0.46;
        if (z < HS + 0.9) return { c: D(1), n };                                   // a dark foot
        if (z > 5.2 && z < 6.6) return { c: R('gold', k === 2 ? 4 : k === 1 ? 3 : 2), n };   // the brass band
        if (joint) return { c: D(k === 0 ? 1 : 2), n };
        return { c: D(k === 2 ? 5 : k === 1 ? 4 : 2), n };
      }
      if (z > 4.6) return null;                                                     // the hollow above the coals
      const cx = Math.floor((x + 30) / 2), cy = Math.floor((y + 30) / 3), hsh = ((cx * 73856093) ^ (cy * 19349663)) >>> 0, r = (hsh % 97) / 97;
      if (d < 5.5) return { c: R('ember', 7), n: [0, 0, 1], e: 1 };                // a bright heart
      const lump = d > 8 && r < 0.34;                                               // a few dark lumps of coal out by the stone
      return { c: lump ? R('umber', 1) : R('ember', d < 10.5 ? 5 : 4), n: [0, 0, 1], e: lump ? 0.1 : 0.9 };
    });
    selout(b, dark);
    return b;
  },
});

// ---- a lantern ----------------------------------------------------------------------------------
// The lamps the place is lit by: an iron crook with a brass lantern hung from it, burning warm.
// These are the terrace's own and always burn; the lamps of those who wait are another thing.
registerArt({
  id: 'bardo.lantern',
  kind: 'prop',
  size: { w: 18, h: 42 },
  anchor: { x: 6, y: 39 },
  params: { flip: false },
  variants: [{ flip: false }, { flip: true }],
  notes: 'A hanging lantern on an iron crook. Read: a thin dark post that bends over, a small brass lantern under it, lit amber.',
  cast: { dy: -1, rx: 2.5, ry: 1.5, h: 30 },
  light: (p) => ({ dx: p.flip ? -6 : 6, dy: -1, z: 22, radius: 60, color: 0xffb060, intensity: 0.8, flicker: 0.08 }),
  bake(p) {
    const b = new PixelBuf(18, 42), base = 39, up = (y) => base - y, fx = (x) => (p.flip ? 17 - x : x);
    const iron = (x, y, lit) => b.put(fx(x), y, { c: D(lit ? 3 : 1), h: up(y), n: [lit ? -0.4 : 0.4, 0.3] });
    for (let x = 3; x <= 8; x++) for (let y = base - 1; y <= base; y++) b.put(fx(x), y, { c: D(x < 6 ? 4 : 2), h: up(y), n: [x < 6 ? -0.4 : 0.4, 0.3] });   // a stone foot
    for (let y = base - 34; y < base - 1; y++) { iron(5, y, true); iron(6, y, false); }                                                          // the post
    for (const [x, y] of [[6, base - 35], [7, base - 36], [8, base - 37], [9, base - 37], [10, base - 37], [11, base - 36], [12, base - 35]]) { iron(x, y, x < 9); iron(x, y + 1, false); }   // the crook
    iron(12, base - 33, false);                                                                                                                      // the hook
    // the lantern: a cap, glass between two brass uprights, a foot
    const lx = 10, ly = base - 32;
    for (let x = 0; x < 5; x++) b.put(fx(lx + x), ly, { c: R('gold', x === 0 ? 3 : 1), h: up(ly), n: [0, -0.3] });
    for (let y = 1; y <= 5; y++) for (let x = 0; x < 5; x++) {
      const frame = x === 0 || x === 4;
      b.put(fx(lx + x), ly + y, frame ? { c: R('gold', x === 0 ? 3 : 1), h: up(ly + y), n: [x === 0 ? -0.4 : 0.4, 0.2] } : { c: R('ember', y === 3 || (y === 2 && x === 2) ? 8 : y < 3 ? 7 : 6), h: up(ly + y), e: 1, n: [0, 0] });
    }
    for (let x = 0; x < 5; x++) b.put(fx(lx + x), ly + 6, { c: R('gold', x === 0 ? 2 : 1), h: up(ly + 6), n: [0, 0.3] });
    b.put(fx(lx + 2), ly + 7, { c: R('gold', 1), h: up(ly + 7), n: [0, 0.3] });
    selout(b, dark);
    return b;
  },
});

// ---- a lamp of those who wait ----------------------------------------------------------------------
// One stands for each of those who wait. Dark, it is a slender post with a cold glass; lit, the
// glass is the traveller's turquoise, the only place that colour burns on the terraces.
registerArt({
  id: 'bardo.lamp',
  kind: 'prop',
  size: { w: 14, h: 40 },
  anchor: { x: 7, y: 37 },
  params: { lit: true },
  variants: [{ lit: true }, { lit: false }],
  notes: 'A lamp on a slender post of dark stone. Read lit: a turquoise glass, pointed above and below. Read dark: the same shape, cold.',
  cast: { dy: -1, rx: 2.5, ry: 1.5, h: 28 },
  light: (p) => (p.lit ? { dx: 0, dy: -1, z: 26, radius: 46, color: 0x62cdb8, intensity: 0.7, flicker: 0.04 } : null),
  bake(p) {
    const b = new PixelBuf(14, 40), cx = 7, base = 37, up = (y) => base - y;
    block(b, cx, base, cx - 3, base - 1, 6, 2, 4, 2); block(b, cx, base, cx - 2, base - 3, 4, 2, 4, 2);   // a stepped foot
    block(b, cx, base, cx - 1, base - 24, 2, 21, 3, 1);                                                    // the post
    block(b, cx, base, cx - 2, base - 25, 4, 1, 4, 2);                                                     // a collar
    // the glass: a lozenge six wide at its middle, in a dark frame
    const rows = [1, 2, 3, 3, 3, 2, 1], top = base - 33;
    rows.forEach((half, k) => {
      for (let dx = -half; dx < half; dx++) {
        const x = cx + dx, y = top + k, edge = dx === -half || dx === half - 1;
        if (edge) b.put(x, y, { c: D(dx < 0 ? 3 : 1), h: up(y), n: [dx < 0 ? -0.4 : 0.4, 0.2] });
        else if (!p.lit) b.put(x, y, { c: dx === -half + 1 && k < 3 ? D(4) : D(2), h: up(y), n: [0, 0.4] });
        else b.put(x, y, { c: R('turq', k === 3 || (k === 2 && dx === -1) ? 7 : k < 3 ? 6 : 5), h: up(y), e: 1, n: [0, 0] });
      }
    });
    b.put(cx - 1, top - 1, { c: D(3), h: up(top - 1), n: [0, -0.3] }); b.put(cx, top - 1, { c: D(1), h: up(top - 1), n: [0, -0.3] });   // a finial
    selout(b, dark);
    return b;
  },
});

// ---- a tree ----------------------------------------------------------------------------------------
// A tree of the Bardo: a leaning trunk that forks, each limb carrying a mass of small leaves cut
// in clumps, lit from above, with threads hanging from the masses and a bud of light at the end
// of some. One normal for each tone, not one for each pixel, and no crumb pass: a crown shaded
// smoothly breaks into stripes once it is lit.
registerArt({
  id: 'bardo.tree',
  kind: 'prop',
  sway: 0.2,
  size: { w: 76, h: 100 },
  anchor: { x: 38, y: 96 },
  params: { size: 1 },
  variants: [{ size: 1 }, { size: 0 }],
  notes: 'A tree of the Bardo. Read: a leaning trunk that forks, masses of small dark leaves lit from the upper left, pale threads hanging from them with a light at the end of a few.',
  cast: (p) => ({ dy: -1, rx: 4 + p.size, ry: 2.5, h: 44 + p.size * 10 }),
  bake(p, rng) {
    const b = new PixelBuf(76, 100), cx = 38, base = 96, big = p.size > 0;
    const up = (y) => base - y, side = rng.chance(0.5) ? 1 : -1;
    const limb = (x0, y0, x1, y1, bend, w0, w1) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 2;   // a dab for every pixel of its length: no rings up the trunk
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t + bend * Math.sin(t * Math.PI), y = y0 + (y1 - y0) * t, wd = w0 + (w1 - w0) * t;
        for (let dx = -Math.ceil(wd / 2); dx < Math.ceil(wd / 2); dx++) for (let dy = 0; dy < 2; dy++) {
          const X = Math.round(x) + dx, Y = Math.round(y) + dy;
          b.put(X, Y, { c: R('umber', dx < 0 ? 3 : dx === 0 && wd > 2.4 ? 2 : 0), h: up(Y), n: [dx < 0 ? -0.4 : 0.4, 0.3] });
        }
      }
    };
    const leaf = (tone) => ({ c: R('leaf', tone), n: tone >= 5 ? [-0.25, -0.35] : tone >= 3 ? [0, -0.1] : [0.2, 0.4], m: MATERIAL.foliage });
    // a mass of leaves: clumps laid from its far side to its near side, each a small round cut with a
    // ragged lower edge, lit on top, dark beneath
    const tips = [];
    const mass = (px, py, rx, ry) => {
      const n = Math.round(rx * 0.85), clumps = [];
      for (let k = 0; k < n; k++) { const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.float()) * 0.86; clumps.push({ x: px + Math.cos(a) * d * rx, y: py + Math.sin(a) * d * ry, r: rng.range(2.6, 6), tilt: rng.range(-0.3, 0.3) }); }
      clumps.sort((c1, c2) => c1.y - c2.y);
      for (const c of clumps) {
        const rr = c.r, ry2 = rr * 0.8;
        for (let y = Math.floor(c.y - ry2); y <= Math.ceil(c.y + ry2); y++) for (let x = Math.floor(c.x - rr); x <= Math.ceil(c.x + rr); x++) {
          const u = (x + 0.5 - c.x) / rr, v = (y + 0.5 - c.y) / ry2;
          if (u * u + v * v > 1) continue;
          // where the clump sits in its mass decides how much light it has; where the pixel sits in the clump decides the tone
          // no two clumps are cut alike: each is its own size and holds the light a little differently
          const high = (py - c.y) / ry, k = v + u * (0.3 + c.tilt) - high * 0.55 + c.tilt * 0.6;
          b.put(x, y, { ...leaf(k < -0.62 ? 5 : k < -0.08 ? 4 : k < 0.5 ? 3 : k < 0.95 ? 2 : 1), h: up(y) + 6 });
        }
      }
      // threads from the underside
      for (let k = 0; k < Math.round(rx * 0.42); k++) tips.push({ x: Math.round(px + rng.range(-0.8, 0.8) * rx), y: Math.round(py + ry * rng.range(0.55, 0.9)), len: rng.int(4, big ? 11 : 8), bud: rng.chance(0.4) });
    };
    const lean = side * (big ? 7 : 5), forkX = cx + lean, forkY = base - (big ? 37 : 27);
    limb(cx, base, forkX, forkY, -side * 2, big ? 6 : 4.4, 3.2);
    for (const dx of [-4, 3]) b.rect(cx + dx, base - 1, 2, 2, (x, y) => ({ c: R('umber', dx < 0 ? 3 : 0), h: up(y), n: [dx < 0 ? -0.4 : 0.4, 0.3] }));   // roots
    const masses = big
      ? [[-side * 19, -50, 14, 7], [side * 15, -60, 15, 7.5], [side * 23, -40, 10, 5.4], [-side * 3, -74, 12, 6], [-side * 9, -62, 9, 5]]
      : [[-side * 13, -37, 11, 5.6], [side * 12, -47, 12, 6], [-side * 1, -58, 9, 4.8]];
    for (const [dx, dy] of masses) limb(forkX, forkY, cx + dx * 0.84, base + dy + 3, -side * 1.4, 2.8, 2);
    for (const [dx, dy, rx, ry] of [...masses].sort((m1, m2) => m1[1] - m2[1])) mass(cx + dx, base + dy, rx, ry);
    for (const t of tips) {
      for (let k = 0; k < t.len; k++) if (!b.covered(t.x, t.y + k) || k < 2) b.put(t.x, t.y + k, { ...leaf(k < 2 ? 2 : 3), h: up(t.y + k) + 4 });
      if (t.bud) b.put(t.x, t.y + t.len, { c: R('turq', 6), h: up(t.y + t.len) + 4, e: 0.9, n: [0, 0], m: MATERIAL.foliage });
    }
    // blossom, in the light: a knot of three pixels on the top of each mass
    for (const [dx, dy, rx, ry] of masses) for (let k = 0; k < 2; k++) {
      const x = Math.round(cx + dx + rng.range(-0.6, 0.5) * rx), y = Math.round(base + dy - ry * rng.range(0.3, 0.8));
      if (!b.covered(x, y) || !b.covered(x + 1, y) || !b.covered(x, y + 1)) continue;
      const sp = (c) => ({ c, h: up(y) + 8, n: [-0.2, -0.3], m: MATERIAL.foliage });
      b.put(x, y, sp(R('petal', 5))); b.put(x + 1, y, sp(R('petal', 4))); b.put(x, y + 1, sp(R('petal', 3)));
    }
    selout(b, darkestOf(R('leaf', 0), 0));
    return b;
  },
});

// ---- a parapet post --------------------------------------------------------------------------------
registerArt({
  id: 'bardo.post',
  kind: 'prop',
  size: { w: 10, h: 18 },
  anchor: { x: 5, y: 15 },
  notes: 'A short capped post of the terrace stone, a brass stud on its cap. Read: a square shaft, a wider cap, lit from the upper left.',
  cast: { dy: -1, rx: 3, ry: 1.8, h: 11 },
  bake() {
    const b = new PixelBuf(10, 18), cx = 5, base = 15;
    block(b, cx, base, cx - 3, base - 1, 6, 2, 4, 2);            // foot
    block(b, cx, base, cx - 2, base - 9, 4, 8, 5, 3);            // shaft
    block(b, cx, base, cx - 3, base - 11, 6, 2, 5, 3);           // cap's side
    b.rect(cx - 3, base - 12, 6, 1, (X, Y) => ({ c: D(X < cx + 1 ? 7 : 6), h: base - Y, n: [0, -0.3] }));   // cap's top
    b.put(cx - 1, base - 13, { c: R('gold', 4), h: 14, n: [0, -0.3] }); b.put(cx, base - 13, { c: R('gold', 2), h: 14, n: [0, -0.3] });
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
  light: () => ({ dx: 0, dy: -2, z: 16, radius: 52, color: 0xffb060, intensity: 0.8, flicker: 0.2, embers: 0.25 }),
  bake() {
    const b = new PixelBuf(12, 20), cx = 6, base = 17;
    block(b, cx, base, cx - 3, base - 1, 6, 2, 4, 2); block(b, cx, base, cx - 1, base - 9, 2, 8, 5, 2);    // foot and post
    block(b, cx, base, cx - 3, base - 11, 6, 2, 5, 3); block(b, cx, base, cx - 5, base - 13, 10, 2, 5, 3); // the bowl, widening
    b.rect(cx - 5, base - 14, 10, 1, (X, Y) => (X === cx - 5 || X === cx + 4 ? { c: R('gold', 3), h: base - Y, n: [0, -0.3] } : { c: R('ember', 5), h: base - Y, e: 0.9, n: [0, 0] }));   // a brass rim, coals between
    selout(b, dark);
    return b;
  },
});

// ---- a bench -------------------------------------------------------------------------------------
registerArt({
  id: 'bardo.bench',
  kind: 'prop',
  size: { w: 28, h: 14 },
  anchor: { x: 14, y: 11 },
  notes: 'A low stone bench. Read: a long slab, pale on top, on two short blocks.',
  cast: { dy: -1, rx: 11, ry: 3, h: 6 },
  bake() {
    const b = new PixelBuf(28, 14), base = 11, up = (y) => base - y;
    for (const x0 of [4, 19]) b.rect(x0, base - 3, 5, 4, (x, y) => ({ c: D(x < x0 + 2 ? 3 : 1), h: up(y), n: [0, 0.4] }));   // the blocks
    b.rect(2, base - 8, 24, 3, (x, y) => ({ c: D(y === base - 8 ? 7 : 6), h: 6, n: [0, -0.2] }));                              // the slab's top
    b.rect(2, base - 5, 24, 2, (x, y) => ({ c: D(x < 14 ? 4 : 3), h: up(y), n: [0, 0.5] }));                                    // its front edge
    selout(b, dark);
    return b;
  },
});

// ---- the keeper ---------------------------------------------------------------------------------
// The one who was here first, and keeps the fire and the lamps. Robed in the violet of the
// blossom, hooded pale, a clasp of brass, a small lit lamp in one hand: no weapon, nothing to be
// afraid of. At this size every pixel is a decision, so the figure is a grid: the robe hangs in
// three folds, a pale one down the lit side and a dark one down the other, and the face is in
// the hood's shade. It breathes by sinking one pixel.
const KEEPER = [
  '......oooo......',
  '.....ohhhho.....',
  '....ohhhhhHo....',
  '...ohhhhhhHHo...',
  '...ohhddddHHo...',
  '...ohfeffeHHo...',
  '...oHffffffHo...',
  '....oHffffHo....',
  '.....oHggHo.....',
  '....oLLggRRo....',
  '...oLLrrrrRRo...',
  '..oLLrLrrrRrRo..',
  '..oLrrLrrrRrRo..',
  '..oLrrLrgrRrRo..',
  '..oLrrLrgrRrRo..',
  '..oLrrLrrrRrRo..',
  '..oLrrLrrrRrRo..',
  '...oLrLrrrRrRo..',
  '...oLrLrrrRrRo..',
  '...oLrLrrrRrRo..',
  '...oLrLrrrRrRo..',
  '...oLrLrrrRrRo..',
  '..oLLrLrrrRrRRo.',
  '..oLrrLrrrRrrRo.',
  '..oLrrLrrrRrrRo.',
  '..oLrrLrrrRrrRo.',
  '..ooRRRooRRRRoo.',
  '...oooo..ooooo..',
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
  notes: 'The keeper of the hearth. Read: a hooded figure in violet, as tall as the traveller, facing us, the robe in folds, a small lit lamp held at their left side.',
  cast: { dy: -1, rx: 4, ry: 2, h: 22 },
  bake(p) {
    const b = new PixelBuf(20, 30), base = 28, up = (y) => base - y;
    const sp = (c, n = [0, 0.3], e = 0) => (x, y) => ({ c, h: up(y), n, e });
    const key = {
      o: sp(R('petal', 0)),
      // the hood is the robe's own cloth, a step darker: the traveller's is the only pale head by the fire
      h: sp(R('petal', 3), [-0.2, 0.2]), H: sp(R('petal', 1), [0.3, 0.3]),
      f: sp(R('umber', 7)), d: sp(R('umber', 5)), e: sp(R('indigo', 1)),
      L: sp(R('petal', 4), [-0.4, 0.3]), r: sp(R('petal', 3)), R: sp(R('petal', 2), [0.4, 0.3]),
      g: sp(R('gold', 4)), m: sp(R('indigo', 1)),
      t: sp(R('turq', 5), [0, 0], 0.8), T: sp(R('turq', 7), [0, 0], 1),
    };
    // breathing: on the second drawing everything above the hem sinks one pixel
    const sink = p.frame === 1 ? 1 : 0;
    const rows = sink ? ['................', ...KEEPER.slice(0, 20), ...KEEPER.slice(21)] : KEEPER;
    grid(b, 0, 1, rows, key);
    grid(b, 14, 14 + sink, KEEPER_LAMP, { ...key, o: sp(R('indigo', 1)) });
    return b;
  },
});

// ---- a string of small lanterns ---------------------------------------------------------------------
// A cord hung between two high points, sagging, with a small lantern every so often. It crosses
// over the terrace above head height, so it is drawn over what stands under it.
registerArt({
  id: 'bardo.garland',
  kind: 'prop',
  size: { w: 176, h: 30 },
  anchor: { x: 0, y: 4 },
  params: { span: 170, sag: 15, lamps: 5 },
  variants: [{ span: 170, sag: 15, lamps: 5 }],
  notes: 'A sagging cord with small lit lanterns hanging from it. Read: a thin dark curve, five warm lights at even spaces.',
  bake(p) {
    const b = new PixelBuf(176, 30);
    const yAt = (x) => 4 + p.sag * (1 - ((2 * x) / p.span - 1) ** 2);
    for (let x = 0; x <= p.span; x++) b.put(x, Math.round(yAt(x)), { c: R('gold', 1), h: 40, n: [0, 0.3] });
    for (let k = 0; k < p.lamps; k++) {
      const x = Math.round(((k + 0.5) / p.lamps) * p.span), y = Math.round(yAt(x)) + 1;
      b.put(x, y, { c: R('gold', 1), h: 40, n: [0, 0.3] });
      b.rect(x - 1, y + 1, 3, 3, (X, Y) => ({ c: X === x && Y === y + 2 ? R('ember', 8) : R('ember', Y === y + 3 ? 5 : 6), h: 40, e: 1, n: [0, 0] }));
      b.put(x, y + 4, { c: R('gold', 1), h: 40, n: [0, 0.3] });
    }
    return b;
  },
});

// ---- pots ---------------------------------------------------------------------------------------
// Two clay pots, one with something growing in it: someone has been here a long time.
registerArt({
  id: 'bardo.pots',
  kind: 'prop',
  size: { w: 20, h: 18 },
  anchor: { x: 9, y: 15 },
  notes: 'Two clay pots, a sprig in the taller one. Read: two round dark-red jars, lit from the upper left.',
  cast: { dy: -1, rx: 7, ry: 3, h: 9 },
  bake() {
    const b = new PixelBuf(20, 18), base = 15;
    const pot = (cx, r, hgt) => {
      for (let y = base - hgt; y <= base; y++) {
        const t = (base - y) / hgt, half = Math.max(1.2, r * Math.sin(Math.PI * (0.18 + t * 0.7)));
        for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half - 1); x++) {
          const s = (x + 0.5 - cx) / half;
          b.put(x, y, { c: R('umber', s < -0.35 ? 4 : s < 0.3 ? 3 : 1), h: base - y, n: [s * 0.7, 0.3] });
        }
      }
      b.rect(Math.round(cx - r * 0.55), base - hgt - 1, Math.round(r * 1.1), 1, (x, y) => ({ c: R('umber', 5), h: base - y, n: [0, -0.3] }));   // the lip
    };
    pot(13.5, 4.2, 7); pot(6.5, 5, 10);
    for (const [dx, dy, tone] of [[0, -13, 4], [-1, -14, 5], [1, -15, 4], [-2, -16, 5], [2, -17, 6], [0, -17, 5]]) b.put(6 + dx, base + dy + 2, { c: R('leaf', tone), h: 14, n: [0, -0.2], m: MATERIAL.foliage });
    selout(b, darkestOf(R('umber', 0), 0));
    return b;
  },
});

// ---- the keeper's table ----------------------------------------------------------------------------
// A low table with a pot of something warm and two cups: a place to sit down with whoever comes back.
registerArt({
  id: 'bardo.table',
  kind: 'prop',
  size: { w: 22, h: 16 },
  anchor: { x: 11, y: 13 },
  notes: 'A low wooden table, a small brass pot and two cups on it. Read: a short dark table with small bright things on top.',
  cast: { dy: -1, rx: 9, ry: 3, h: 6 },
  bake() {
    const b = new PixelBuf(22, 16), base = 13, up = (y) => base - y;
    for (const x0 of [3, 16]) b.rect(x0, base - 3, 2, 4, (x, y) => ({ c: R('umber', 1), h: up(y), n: [0, 0.4] }));
    b.rect(1, base - 7, 20, 3, (x, y) => ({ c: R('umber', y === base - 7 ? 5 : 4), h: 6, n: [0, -0.2] }));
    b.rect(1, base - 4, 20, 1, (x, y) => ({ c: R('umber', 2), h: up(y), n: [0, 0.5] }));
    // the pot, with a handle; two cups
    b.rect(9, base - 11, 4, 4, (x, y) => ({ c: R('gold', x === 9 ? 4 : y === base - 11 ? 3 : 2), h: 9, n: [x === 9 ? -0.4 : 0.3, 0.2] }));
    b.put(13, base - 10, { c: R('gold', 2), h: 9, n: [0.4, 0.2] }); b.put(10, base - 12, { c: R('gold', 3), h: 10, n: [0, -0.3] });
    for (const x of [4, 16]) b.rect(x, base - 9, 2, 2, (X, Y) => ({ c: R('bone', Y === base - 9 ? 5 : 3), h: 8, n: [0, 0.2] }));
    selout(b, darkestOf(R('umber', 0), 0));
    return b;
  },
});
