// Things that stand on the river bank. Each is sculpted or stroked from one seeded
// description and carries height, normals and specular for the fires to work on.
// What each is, and why it is here, is in docs/LORE.md.

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rand01 } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { sculpt, rock, lathe, blade, curve, grid, selout, darkestOf, R, KY } from '../../paintkit.js';

const VOID = R('void', 0);
const dark = darkestOf(VOID);

// ---- boulders ---------------------------------------------------------------------------
// Basalt, blocked into planes. Each facet takes one tone, so firelight shades it in clean
// steps; a pale lichen line and a few chips keep the planes from reading as plastic.
const BOULDER = [
  { w: 22, h: 20, rx: 7.5, ry: 6, z: 9 },
  { w: 34, h: 28, rx: 12.5, ry: 8.5, z: 15 },
  { w: 50, h: 40, rx: 19, ry: 12, z: 24 },
];
registerArt({
  id: 'mictlan.boulder',
  kind: 'prop',
  size: { w: 50, h: 40 },
  anchor: { x: 25, y: 34 },
  params: { size: 1, wet: false },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }, { size: 1, wet: true }],
  notes: 'River basalt in planes. Read: one mass, three or four facets, a foot that sits on the ground.',
  cast: (p) => { const s = BOULDER[p.size]; return { dy: -s.ry * KY * 0.5, rx: s.rx * 0.92, ry: s.ry * KY * 0.9, h: s.z * 0.8 }; },
  bake(p, rng) {
    const s = BOULDER[p.size], b = new PixelBuf(50, 40);
    const seed = rng.next();
    const tone = new Map();
    const inside = rock({ rx: s.rx, ry: s.ry, h: s.z, facets: 6 + p.size }, rng, (k, x, y, z, n) => {
      if (!tone.has(k)) tone.set(k, (n[2] > 0.8 ? 4 : n[1] > 0.35 ? 2 : 3) + (rand01(seed, k) > 0.6 ? 1 : 0) - (p.wet ? 1 : 0));
      let i = tone.get(k);
      if (z < 1.6) i -= 1;                                  // a darker foot where it meets the ground
      return R('stone', Math.max(1, i));
    });
    sculpt(b, { ox: 25, oy: 34 - s.ry * KY, x0: -s.rx - 1, x1: s.rx + 1, y0: -s.ry - 1, y1: s.ry + 1, z1: s.z + 1 }, (x, y, z) => {
      const q = inside(x, y, z);
      if (q && p.wet) { q.s = 0.5; q.g = 0.7; }
      return q;
    });
    // chips: a few 2 px nicks one step darker along facet edges, placed by the seed
    for (let k = 0; k < 2 + p.size * 2; k++) {
      const x = 25 + Math.round(rng.range(-s.rx * 0.7, s.rx * 0.7)), y = 34 - Math.round(rng.range(2, s.z * 0.9));
      const q = b.get(x, y), q2 = b.get(x + 1, y);
      if (q && q2 && q.c === q2.c) { const j = RAMPS_INDEX('stone', q.c); if (j > 1) { b.tint(x, y, R('stone', j - 1)); b.tint(x + 1, y, R('stone', j - 1)); } }
    }
    selout(b, dark);
    return b;
  },
});

function RAMPS_INDEX(name, c) { return RAMPS[name].indexOf(c); }

// ---- tzihuactli: the spined plants of Mictlan ---------------------------------------------
// A rosette of stiff blades. Drawn back to front so near blades overlap far ones; each blade
// is two tones split down its spine, with a pale thorn tip.
registerArt({
  id: 'mictlan.tzihuactli',
  kind: 'prop',
  size: { w: 34, h: 30 },
  anchor: { x: 17, y: 26 },
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }],
  notes: 'Spined rosette (tzihuactli, named among the plants of Mictlan). Read: a star of blades, pale tips.',
  cast: (p) => ({ dy: -1, rx: 3 + p.size * 1.5, ry: 2, h: 7 + p.size * 4 }),
  bake(p, rng) {
    const b = new PixelBuf(34, 30), cx = 17, cy = 25;
    const n = 7 + p.size * 2, L = 8 + p.size * 4;
    const blades = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.25, 0.25);
      const len = L * rng.range(0.7, 1.05), lift = rng.range(0.55, 1.15);
      blades.push({ a, len, lift, depth: Math.sin(a) });
    }
    blades.sort((p1, p2) => p1.depth - p2.depth);       // far (north-pointing) blades first
    for (const bl of blades) {
      // a blade leaves the heart, rises, and arcs outward; project its ground run by KY
      const ex = Math.cos(bl.a) * bl.len, ey = Math.sin(bl.a) * bl.len * KY, ez = bl.len * bl.lift * 0.75;
      const tone = bl.depth > 0.3 ? 3 : bl.depth > -0.4 ? 2 : 1;
      curve(b, (t) => [cx + ex * t, cy + ey * t - ez * Math.sin(t * Math.PI * 0.6)], 2.6 + p.size * 0.5, 0.6, (x, y, t, s) => {
        const h = ez * Math.sin(t * Math.PI * 0.6) + 1;
        if (t > 0.9) return { c: R('bone', 5), h, n: [Math.cos(bl.a) * 0.5, 0.3] };
        return { c: R('reed', tone + (s < 0 ? 1 : 0) - (t < 0.18 ? 1 : 0)), h, n: [Math.cos(bl.a) * 0.6 + s * 0.25, Math.sin(bl.a) * 0.5 + 0.2] };
      }, 8);
    }
    selout(b, dark);
    return b;
  },
});

// ---- thornbrush -----------------------------------------------------------------------------
registerArt({
  id: 'mictlan.thornbrush',
  kind: 'prop',
  size: { w: 40, h: 34 },
  anchor: { x: 20, y: 30 },
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }],
  notes: 'Dry thornbrush. Read: a dark tangle with pale twig ends, not foliage.',
  cast: (p) => ({ dy: -1, rx: 5 + p.size * 4, ry: 2.5, h: 10 + p.size * 6 }),
  bake(p, rng) {
    const b = new PixelBuf(40, 34), cx = 20, cy = 29;
    const grow = (x, y, a, len, w, depth) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      const tone = depth > 1 ? 4 : 2 + depth;
      blade(b, x, y, x1, y1, w, Math.max(0.6, w * 0.6), (X, Y, t, s) => ({ c: R('bone', Math.max(0, tone - (s > 0.2 ? 1 : 0))), h: cy - Y + 1, n: [s * 0.5, 0.45] }));
      if (depth < 3 && len > 3) {
        const kids = depth === 0 ? 3 : 2;
        for (let k = 0; k < kids; k++) grow(x + (x1 - x) * rng.range(0.45, 1), y + (y1 - y) * rng.range(0.45, 1), a + rng.range(-0.95, 0.95), len * rng.range(0.55, 0.75), w * 0.7, depth + 1);
      }
    };
    const stems = 3 + p.size * 2;
    for (let i = 0; i < stems; i++) grow(cx + rng.range(-3, 3) * (1 + p.size), cy, -Math.PI / 2 + (i - (stems - 1) / 2) * 0.42 + rng.range(-0.15, 0.15), (9 + p.size * 5) * rng.range(0.8, 1.1), 1.8, 0);
    selout(b, dark);
    return b;
  },
});

// ---- reeds ------------------------------------------------------------------------------------
registerArt({
  id: 'mictlan.reeds',
  kind: 'prop',
  size: { w: 22, h: 34 },
  anchor: { x: 11, y: 31 },
  params: { tall: false },
  variants: [{ tall: false }, { tall: true }],
  notes: 'Rushes at the waterline. Read: a fan of blades from one foot, a few bent, dark seed heads.',
  cast: (p) => ({ dy: -1, rx: 3.5, ry: 1.8, h: p.tall ? 18 : 11 }),
  bake(p, rng) {
    const b = new PixelBuf(22, 34), cx = 11, cy = 31;
    const n = p.tall ? 7 : 5, H = p.tall ? 22 : 14;
    const stalks = [];
    for (let i = 0; i < n; i++) stalks.push({ x: cx + rng.range(-3.2, 3.2), lean: rng.range(-6, 6), hh: H * rng.range(0.55, 1), tone: rng.int(1, 3), head: rng.chance(0.4), bend: rng.chance(0.22) });
    stalks.sort((a, c) => a.hh - c.hh);
    for (const s of stalks) {
      const top = [s.x + s.lean, cy - s.hh];
      curve(b, (t) => [s.x + s.lean * t * t, cy - s.hh * t], 1.7, 0.8, (X, Y, t, sd) => ({ c: R('reed', s.tone + (t > 0.55 ? 1 : 0) + (sd < -0.1 ? 1 : 0)), h: s.hh * t + 1, n: [sd * 0.5, 0.5] }), 8);
      if (s.bend) blade(b, top[0], top[1], top[0] + Math.sign(s.lean || 1) * 5, top[1] + 3, 1, 0.6, () => ({ c: R('reed', s.tone + 1), h: s.hh, n: [0, 0.3] }));
      else if (s.head) blade(b, top[0], top[1] + 1, top[0], top[1] + 4, 1.9, 1.9, () => ({ c: R('silt', 2), h: s.hh, n: [0, 0.5] }));
    }
    selout(b, dark);
    return b;
  },
});

// ---- the offering fire ----------------------------------------------------------------------
// What the living burned: a stack of split pine on river stones. The flame is its own piece
// (mictlan.flame) so it can animate without re-baking the pyre.
registerArt({
  id: 'mictlan.pyre',
  kind: 'prop',
  size: { w: 40, h: 30 },
  anchor: { x: 20, y: 24 },
  notes: 'A stack of split pine on a ring of stones, burned down in the middle. Read: ring, crossed logs, a bed of embers.',
  cast: { dy: -3, rx: 13, ry: 6, h: 5 },
  light: () => ({ dx: 0, dy: -3, z: 22, radius: 150, color: 0xffb066, intensity: 2.5, flicker: 0.14, glow: 0.3, embers: 0.22 }),
  bake(p, rng) {
    const b = new PixelBuf(40, 30), cx = 20, cy = 21;
    // ash bed
    b.ellipse(cx, cy, 13, 6.5, (x, y, u, v) => ({ c: R('stone', (x * 3 + y * 5) % 7 === 0 ? 3 : 2), h: 0.5, n: [0, 0] }));
    // ring of stones, back half first
    const ring = [];
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2 + 0.2; ring.push({ a, x: Math.cos(a) * 12.5, y: Math.sin(a) * 12.5 }); }
    ring.sort((p1, p2) => p1.y - p2.y);
    const drawStone = (st) => {
      const r = rng.range(2.4, 3.3), seedRng = rng.fork(st.a * 1000 | 0);
      const inside = rock({ rx: r, ry: r * 0.9, h: r * 1.25, facets: 5 }, seedRng, (k, x, y, z, n) => R('stone', n[2] > 0.75 ? 4 : n[1] > 0.3 ? 2 : 3));
      sculpt(b, { ox: cx + st.x, oy: cy + st.y * KY, x0: -r - 1, x1: r + 1, y0: -r - 1, y1: r + 1, z1: r * 1.25 + 1 }, inside);
    };
    ring.filter((st) => st.y < 0).forEach(drawStone);
    // embers: a glowing bed, brightest in the middle
    b.ellipse(cx, cy - 0.5, 8.5, 3.6, (x, y, u, v) => {
      const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      return { c: R('ember', d < 0.45 ? 5 : d < 0.8 ? 3 : 2), h: 1.5, e: d < 0.45 ? 0.9 : d < 0.8 ? 0.55 : 0.25, n: [0, 0] };
    });
    // crossed logs, charred toward the fire
    const log = (x0, y0, x1, y1) => blade(b, x0, y0, x1, y1, 3, 2.6, (X, Y, t, s) => {
      const char = Math.abs(t - 0.5) < 0.22;
      return { c: char ? R('ember', s < 0 ? 2 : 1) : R('silt', s < -0.2 ? 4 : s > 0.4 ? 1 : 2), h: 4 + (1 - Math.abs(s)) * 1.5, e: char ? 0.5 : 0, n: [0, s * 0.7] };
    });
    log(cx - 11, cy - 1, cx + 9, cy - 4); log(cx - 9, cy - 4, cx + 11, cy);
    log(cx - 3, cy + 2, cx + 6, cy - 6);
    ring.filter((st) => st.y >= 0).forEach(drawStone);
    selout(b, dark);
    return b;
  },
});

/**
 * Flame frames. Each frame is three licking tongues whose heights and leans run on a loop;
 * colour comes in three flat tones from core to tip, as a pixel artist would cel a fire.
 */
const FLAME_FRAMES = 8;
function bakeFlame(b, cx, base, w, hgt, frame, seed) {
  const ph = (frame / FLAME_FRAMES) * Math.PI * 2;
  const tongues = [
    { x: 0, w: 1, h: 1, p: 0 },
    { x: -0.42, w: 0.62, h: 0.62, p: 2.1 },
    { x: 0.45, w: 0.58, h: 0.7, p: 4.2 },
  ];
  const field = (x, y) => {
    let best = 0;
    for (const t of tongues) {
      const hh = hgt * t.h * (0.82 + 0.18 * Math.sin(ph + t.p)), ww = w * t.w * 0.5;
      const up = (base - y) / hh;                                     // 0 at the base, 1 at the tip
      if (up < -0.15 || up > 1) continue;
      const lean = Math.sin(ph * 2 + t.p + up * 2.4) * ww * 0.5 * up;
      const half = ww * (up < 0.25 ? 0.75 + up : 1 - Math.pow((up - 0.25) / 0.75, 1.5)) ;
      const dx = Math.abs(x - (cx + t.x * w * 0.5 + lean));
      if (dx > half) continue;
      const core = (1 - dx / Math.max(0.5, half)) * (1 - up * 0.75);
      best = Math.max(best, core);
    }
    return best;
  };
  for (let y = Math.floor(base - hgt - 1); y <= base + 1; y++) for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
    const f = field(x + 0.5, y + 0.5);
    if (f <= 0.02) continue;
    const tone = f > 0.62 ? 8 : f > 0.4 ? 7 : f > 0.2 ? 5 : 4;
    b.put(x, y, { c: R('ember', tone), h: base - y + 3, e: 1, n: [0, 0] });
  }
  // a spark or two that has left the tip
  for (let k = 0; k < 2; k++) {
    const life = ((frame + k * 3 + (seed % 5)) % FLAME_FRAMES) / FLAME_FRAMES;
    const sx = Math.round(cx + Math.sin(k * 2.4 + life * 3) * w * 0.4), sy = Math.round(base - hgt * (0.9 + life * 0.7));
    if (life < 0.75 && sy >= 0) b.put(sx, sy, { c: R('ember', life < 0.4 ? 6 : 4), h: base - sy + 3, e: 1, n: [0, 0] });
  }
}

registerArt({
  id: 'mictlan.flame',
  kind: 'fx',
  size: { w: 24, h: 34 },
  anchor: { x: 12, y: 30 },
  params: { frame: 0, size: 1 },
  frames: FLAME_FRAMES, frameTicks: 6,
  variants: [{ frame: 0 }, { frame: 2 }, { frame: 4 }, { frame: 6 }, { frame: 0, size: 0 }],
  notes: 'Fire in three flat tones. Read: a core, tongues that lick, sparks that leave.',
  bake(p, rng) {
    const b = new PixelBuf(24, 34);
    const big = p.size > 0;
    bakeFlame(b, 12, 29, big ? 15 : 7, big ? 22 : 11, p.frame, rng.int(0, 99));
    return b;
  },
});

// ---- pine torches at the crossing ---------------------------------------------------------
registerArt({
  id: 'mictlan.torch',
  kind: 'prop',
  size: { w: 12, h: 30 },
  anchor: { x: 6, y: 27 },
  notes: 'A bundle of split pine bound with cord, staked upright. Read: a stake, a binding, a head that burns.',
  cast: { dy: -1, rx: 2, ry: 1.2, h: 18 },
  light: () => ({ dx: 0, dy: 0, z: 24, radius: 84, color: 0xffb870, intensity: 1.7, flicker: 0.2, glow: 0.22, embers: 0.06 }),
  bake() {
    const b = new PixelBuf(12, 30);
    sculpt(b, { ox: 6, oy: 27, x0: -3, x1: 3, y0: -3, y1: 3, z1: 20 }, lathe((z) => (z < 14 ? 1.25 : z < 19 ? 2.1 : 1.4), 19.5, (x, y, z, d) => {
      if (z > 14) return R('ember', z > 17.5 ? 3 : 1);
      if (z > 11.5 && z < 13.5) return R('bone', 4);                 // cotton cord binding
      return R('silt', x < -0.3 ? 4 : 2);
    }));
    selout(b, dark);
    return b;
  },
});

// ---- the paper banner -----------------------------------------------------------------------
// OURS (see LORE.md): a strip of cut paper on a pole marks where the dog will come ashore.
const BANNER_FRAMES = 6;
registerArt({
  id: 'mictlan.banner',
  kind: 'prop',
  size: { w: 26, h: 46 },
  anchor: { x: 6, y: 43 },
  params: { frame: 0 },
  frames: BANNER_FRAMES, frameTicks: 9,
  variants: [{ frame: 0 }, { frame: 2 }, { frame: 4 }],
  notes: 'A long strip of cut paper on a pole, a tuft of cotton and a red thread at the top. Read: pale vertical, moving.',
  cast: { dy: -1, rx: 1.6, ry: 1.2, h: 34 },
  bake(p) {
    const b = new PixelBuf(26, 46), ph = (p.frame / BANNER_FRAMES) * Math.PI * 2;
    // pole
    for (let y = 4; y <= 43; y++) { b.put(5, y, { c: R('silt', 4), h: 43 - y, n: [-0.4, 0.4] }); b.put(6, y, { c: R('silt', 2), h: 43 - y, n: [0.4, 0.4] }); }
    // the strip: hangs from the top, swings out with the air off the river
    for (let k = 0; k < 30; k++) {
      const t = k / 29, sway = Math.sin(ph - t * 2.6) * (1.2 + t * 2.4) + t * 3.2;
      const y = 6 + k, x0 = 7 + Math.round(sway * 0.5), wdt = 7;
      for (let i = 0; i < wdt; i++) {
        const fold = Math.sin(ph - t * 2.6 + i * 0.5);
        const notch = k % 6 === 5 && (i === 0 || i === wdt - 1);          // cut edge
        const slit = k % 6 === 2 && i >= 2 && i <= 4;                     // cut pattern
        if (notch || slit) continue;
        b.put(x0 + i, y, { c: R('bone', fold > 0.45 ? 6 : fold < -0.5 ? 4 : 5), h: 43 - y, n: [fold * 0.5, 0.5] });
      }
    }
    // cotton tuft and chili-red thread
    b.ellipse(6, 5, 2.4, 2, { c: R('bone', 6), h: 39, n: [0, 0.4] });
    b.put(5, 8, { c: R('ember', 3), h: 36 }); b.put(6, 8, { c: R('ember', 2), h: 36 }); b.put(5, 9, { c: R('ember', 2), h: 35 });
    selout(b, dark);
    return b;
  },
});

// ---- what was burned for the dead -------------------------------------------------------------
registerArt({
  id: 'mictlan.jar',
  kind: 'prop',
  size: { w: 16, h: 18 },
  anchor: { x: 8, y: 15 },
  notes: 'The small jar of water given for the road. Read: round belly, narrow neck, one painted band.',
  cast: { dy: -1.5, rx: 4.5, ry: 2.2, h: 9 },
  bake() {
    const b = new PixelBuf(16, 18);
    sculpt(b, { ox: 8, oy: 15, x0: -6, x1: 6, y0: -6, y1: 6, z1: 12 }, lathe((z) => (z < 7 ? 2.2 + 3.2 * Math.sin((z / 7) * Math.PI * 0.86) : z < 9.5 ? 2.3 : z < 10.6 ? 3 : 0), 10.6, (x, y, z, d) => {
      if (z > 9.5) return R('umber', 7);
      if (z > 4.4 && z < 5.6) return R('bone', 4);
      return R('umber', z < 1.5 ? 5 : 6);
    }));
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) { b.aux[i * 4] = 90; b.aux[i * 4 + 3] = 150; }
    selout(b, dark);
    return b;
  },
});

registerArt({
  id: 'mictlan.shield',
  kind: 'prop',
  size: { w: 22, h: 22 },
  anchor: { x: 11, y: 19 },
  notes: 'A round shield, half burned, leaning. Read: a disc on edge, rim, scorched lower half.',
  cast: { dy: -1, rx: 6, ry: 1.6, h: 12 },
  bake(p, rng) {
    const b = new PixelBuf(22, 22);
    // a disc leaning back: an ellipse whose height runs up its face
    b.ellipse(11, 10.5, 8, 8.5, (x, y, u, v) => {
      const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2), burnt = v > 0.5 + Math.sin(x * 0.9) * 0.12;
      let c = d > 0.82 ? R('silt', 5) : d > 0.6 ? R('umber', 7) : d > 0.3 ? R('bone', 4) : R('turq', 3);
      if (burnt) c = d > 0.82 ? R('silt', 1) : R('stone', (x + y) % 3 === 0 ? 1 : 0);
      return { c, h: (19 - y) * 0.9 + 1, n: [(u - 0.5) * 0.5, 0.55] };
    });
    // an ember still eating the scorched edge
    b.put(8, 12, { c: R('ember', 4), h: 8, e: 0.8, n: [0, 0] }); b.put(13, 11, { c: R('ember', 3), h: 9, e: 0.6, n: [0, 0] });
    selout(b, dark);
    return b;
  },
});

registerArt({
  id: 'mictlan.bundle',
  kind: 'prop',
  size: { w: 20, h: 14 },
  anchor: { x: 10, y: 11 },
  notes: 'Folded papers tied with cotton and red thread, a stone on top. Read: a pale packet, one red line.',
  cast: { dy: -1, rx: 6, ry: 2.2, h: 4 },
  bake() {
    const b = new PixelBuf(20, 14);
    for (let k = 0; k < 3; k++) {
      const y = 9 - k * 2, x0 = 3 + k, w = 14 - k * 2;
      b.rect(x0, y, w, 2, (x, yy, u, v) => ({ c: R('bone', v < 0.5 ? 5 - (k === 0 ? 1 : 0) : 3), h: 2 + k * 2 - v, n: [0, v < 0.5 ? -0.1 : 0.6] }));
    }
    b.rect(9, 4, 1, 7, { c: R('ember', 3), h: 7, n: [0, 0.3] });
    b.rect(5, 6, 10, 1, { c: R('bone', 6), h: 7, n: [0, 0.2] });
    selout(b, dark);
    return b;
  },
});

// ---- the dog ------------------------------------------------------------------------------------
// Small, furred, tawny, a tuft of loose cotton at its neck (LORE.md). Hand-authored pixel by
// pixel: at this size every pixel is a decision. It sits on the far bank and watches.
const DOG_KEY = (h0) => ({
  o: (x, y) => ({ c: R('umber', 1), h: h0(y), n: [0, 0.5] }),          // line
  d: (x, y) => ({ c: R('umber', 6), h: h0(y), n: [0.3, 0.5] }),        // shaded coat
  t: (x, y) => ({ c: R('umber', 7), h: h0(y), n: [0, 0.5] }),          // coat
  l: (x, y) => ({ c: R('umber', 8), h: h0(y), n: [-0.3, 0.4] }),       // lit coat
  w: (x, y) => ({ c: R('bone', 6), h: h0(y), n: [0, 0.4] }),          // cotton
  e: (x, y) => ({ c: R('ember', 7), h: h0(y), e: 0.9, n: [0, 0] }),   // eyes that catch the fire
  n: (x, y) => ({ c: R('void', 0), h: h0(y), n: [0, 0.5] }),          // nose
});
const DOG = [
  [ // sitting, watching
    '..o.....o...',
    '.olo...olo..',
    '.oltooootlo.',
    '.otttttttto.',
    '.oteltttelo.',
    '.ottttnttto.',
    '..owwwwwwo..',
    '.otwwttwwdo.',
    '.otttttttdo.',
    'ootlttttddoo',
    'oltlottodtdo',
    'ooooo..ooooo',
  ],
  [ // ear turned
    '........o...',
    '.ooo...olo..',
    '.oltooootlo.',
    '.otttttttto.',
    '.oteltttelo.',
    '.ottttnttto.',
    '..owwwwwwo..',
    '.otwwttwwdo.',
    '.otttttttdo.',
    'ootlttttddoo',
    'oltlottodtdo',
    'ooooo..ooooo',
  ],
  [ // blink
    '..o.....o...',
    '.olo...olo..',
    '.oltooootlo.',
    '.otttttttto.',
    '.otdltttdlo.',
    '.ottttnttto.',
    '..owwwwwwo..',
    '.otwwttwwdo.',
    '.otttttttdo.',
    'ootlttttddoo',
    'oltlottodtdo',
    'ooooo..ooooo',
  ],
];
registerArt({
  id: 'mictlan.dog',
  kind: 'actor',
  size: { w: 14, h: 14 },
  anchor: { x: 7, y: 12 },
  params: { pose: 0 },
  variants: [{ pose: 0 }, { pose: 1 }, { pose: 2 }],
  notes: 'The dog that waits on the far bank. Read: ears, eyes that catch the light, the white tuft at its neck.',
  cast: { dy: -1, rx: 4, ry: 1.8, h: 8 },
  bake(p) {
    const b = new PixelBuf(14, 14);
    grid(b, 1, 1, DOG[p.pose % DOG.length], DOG_KEY((y) => 13 - y));
    return b;
  },
});
