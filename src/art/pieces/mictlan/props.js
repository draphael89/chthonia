// Things that stand on the river bank and along the Apanohuayan road. Each is sculpted
// or hand-pixelled from one seeded description and carries height, normals and specular
// for the fires to work on. Every piece traces to a sourced row in docs/LORE.md.
// DOM-free, deterministic, 100% on PALETTE (zero DANGER pixels).

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rand01 } from '../../../engine/rng.js';
import { sculpt, rock, lathe, blade, curve, grid, selout, despeckle, darkestOf, R, KY } from '../../paintkit.js';

const VOID = R('void', 0);
// a prop's line is a dark tone of its own material, never black: black lines are for actors
const dark = darkestOf(VOID, 1);

// ---- boulders ---------------------------------------------------------------------------
// Chiseled river basalt blocked into bold architectural planes. Fire-facing warm bounce is
// handled cohesively by the light pass across entire facets (no crusty 1px edge flecks).
const BOULDER = [
  { rx: 7.5, ry: 6, z: 9 },
  { rx: 12.5, ry: 8.5, z: 15 },
  { rx: 19, ry: 12, z: 24 },
];
/** footprint and height of a boulder for its params (the room uses this for collision too) */
export function boulderShape(p) {
  const s = BOULDER[p.size ?? 1] ?? BOULDER[1], k = p.scale ?? 1, squat = p.squat ?? 1, wide = p.wide ?? 1;
  return { rx: s.rx * k * wide, ry: s.ry * k / Math.sqrt(wide), z: s.z * k * squat };
}
registerArt({
  id: 'mictlan.boulder',
  kind: 'prop',
  size: { w: 64, h: 52 },
  anchor: { x: 32, y: 46 },
  params: { size: 1, wet: false, scale: 1, squat: 1, wide: 1, dark: false, lean: 0, broken: false },
  variants: [
    { size: 0, scale: 0.8 },
    { size: 1, scale: 1.2, squat: 0.55, wide: 1.3 },
    { size: 2 },
    { size: 1, wet: true, scale: 0.9, squat: 1.6, wide: 0.75 },
    { size: 2, scale: 1.25, squat: 1.35, wide: 0.9, lean: 0.38, broken: true },
  ],
  notes: 'Chiseled river basalt in bold planes. Read: one volcanic mass, crisp facets, grounded dark base, sunk into clay.',
  cast: (p) => { const s = boulderShape(p); return { dy: -s.ry * KY * 0.5, rx: s.rx * 0.92, ry: s.ry * KY * 0.9, h: s.z * 0.95 }; },
  bake(p, rng) {
    const s = boulderShape(p), b = new PixelBuf(64, 52);
    const seed = rng.next(), sink = Math.max(1.5, s.z * 0.14), strata = s.z * rng.range(0.32, 0.58), tiltS = rng.range(-0.15, 0.15);
    const tone = new Map();
    const inside = rock({ rx: s.rx, ry: s.ry, h: s.z + sink, facets: 6 + (p.size ?? 1) }, rng, (k, x, y, z, n) => {
      if (!tone.has(k)) {
        const base = n[2] > 0.78 ? 6 : n[0] < -0.25 ? 5 : n[1] > 0.35 ? 3 : 4;
        tone.set(k, base + (rand01(seed, k) > 0.65 ? 1 : 0) - (p.wet ? 1 : 0) - (p.dark ? 2 : 0));
      }
      let i = tone.get(k);
      if (z < sink + 2.0) i -= 1;                                   // grounded dark soil skirt at base
      if (n[2] < 0.58) {
        // clean 2px horizontal basalt strata seam (never 1px noisy scratch)
        const zz = z - sink - strata + x * tiltS;
        if (zz > 0 && zz < 1.5) i -= 1;
        else if (zz >= 1.5 && zz < 3.0) i += 1;
      }
      return R('stone', Math.max(1, Math.min(7, i)));
    });
    const H = s.z + sink, lean = (p.lean ?? 0) * s.rx;
    const cut = p.broken ? (() => {
      const n = [-Math.sign(lean || 1) * 0.62, 0.42, 0.66], l = Math.hypot(...n), nn = n.map((v) => v / l);
      const at = [-Math.sign(lean || 1) * s.rx * 0.2, s.ry * 0.15, H * 0.66];
      return { n: nn, d: nn[0] * at[0] + nn[1] * at[1] + nn[2] * at[2] };
    })() : null;
    sculpt(b, { ox: 32, oy: 46 - s.ry * KY + sink, x0: -s.rx - 1 - Math.abs(lean), x1: s.rx + 1 + Math.abs(lean), y0: -s.ry - 1, y1: s.ry + 1, z1: s.z + sink + 1 }, (x, y, z) => {
      if (z < sink) return null;
      const xs = x - lean * (z / H) * (z / H);
      const q = inside(xs, y, z);
      if (q && cut) {
        const v = cut.n[0] * xs + cut.n[1] * y + cut.n[2] * z - cut.d;
        if (v > 0) return null;
        if (v > -0.5) { q.n = cut.n; q.c = R('stone', z < sink + 1.5 ? 3 : 5); }
        else if (v > -1.6) q.c = R('stone', 1);
      }
      if (q && p.wet) { q.s = 0.45; q.g = 0.65; }
      else if (q) { q.s = 0.12; q.g = 0.35; }
      return q;
    });
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) { b.hf[i] = Math.max(0, b.hf[i] - sink); b.data[i * 4] = Math.round(b.hf[i]); }
    // Subtle coherent top-left ridge highlight ONLY where 2+ adjacent top edge pixels exist (zero 1px crumbs)
    const rim = [];
    for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
      if (!b.covered(x, y) || b.hf[y * b.w + x] < 3) continue;
      if (!b.covered(x, y - 1) && (b.covered(x - 1, y) || b.covered(x + 1, y)) && (!b.covered(x - 1, y - 1) || !b.covered(x + 1, y - 1))) {
        rim.push(x, y);
      }
    }
    for (let j = 0; j < rim.length; j += 2) b.tint(rim[j], rim[j + 1], R('ash', p.dark ? 1 : 2));
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- tzihuactli: the spined plants of Mictlan ---------------------------------------------
// Rosette of stiff curved agave/cactus blades with cohesive 2px pale thorn tips (no 1px dots).
registerArt({
  id: 'mictlan.tzihuactli',
  kind: 'prop',
  size: { w: 34, h: 30 },
  anchor: { x: 17, y: 26 },
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }],
  notes: 'Spined rosette (tzihuactli, Primeros Memoriales). Read: clustered dark-green star of blades, coherent pale thorn tips.',
  cast: (p) => ({ dy: -1, rx: 3 + p.size * 1.5, ry: 2, h: 7 + p.size * 4 }),
  bake(p, rng) {
    const b = new PixelBuf(34, 30), cx = 17, cy = 25;
    const n = 7 + p.size * 2, L = 8 + p.size * 4;
    const blades = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng.range(-0.22, 0.22);
      const len = L * rng.range(0.72, 1.05), lift = rng.range(0.55, 1.1);
      blades.push({ a, len, lift, depth: Math.sin(a) });
    }
    blades.sort((p1, p2) => p1.depth - p2.depth);
    for (const bl of blades) {
      const ex = Math.cos(bl.a) * bl.len, ey = Math.sin(bl.a) * bl.len * KY, ez = bl.len * bl.lift * 0.75;
      const tone = bl.depth > 0.3 ? 3 : bl.depth > -0.4 ? 2 : 1;
      const bn = [Math.cos(bl.a) * 0.45, Math.sin(bl.a) * 0.35 + 0.25];
      curve(b, (t) => [cx + ex * t, cy + ey * t - ez * Math.sin(t * Math.PI * 0.6)], 2.8 + p.size * 0.5, 1.1, (x, y, t, s) => {
        const h = ez * Math.sin(t * Math.PI * 0.6) + 1;
        if (t > 0.82) return { c: R('bone', 4), h, n: bn };
        return { c: R('reed', tone + (s < -0.1 ? 1 : 0) - (t < 0.2 ? 1 : 0)), h, n: bn };
      }, 8);
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- thornbrush -----------------------------------------------------------------------------
// Dry nequametl thornbrush: dark gnarled silhouette mass with connected 2px barbs (no stray dots).
registerArt({
  id: 'mictlan.thornbrush',
  kind: 'prop',
  sway: 0.3,
  size: { w: 44, h: 36 },
  anchor: { x: 22, y: 32 },
  params: { size: 1, dark: false },
  variants: [{ size: 0 }, { size: 1 }, { size: 1, dark: true }],
  notes: 'Dry thornbrush (Primeros Memoriales). Read: dark gnarled tangle in broad strokes, quiet atmospheric frame.',
  cast: (p) => ({ dy: -1, rx: 5 + p.size * 4, ry: 2.5, h: 10 + p.size * 6 }),
  bake(p, rng) {
    const b = new PixelBuf(44, 36), cx = 22, cy = 31, base = p.dark ? 1 : 2;
    const grow = (x, y, a, len, w, depth) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      const bn = [Math.cos(a + 1.4) * 0.35, 0.4];
      blade(b, x, y, x1, y1, w, Math.max(1.2, w * 0.72), (X, Y, t, s) => ({
        c: R('stone', base + (s < -0.2 && depth < 2 ? 1 : 0)), h: cy - Y + 1, n: bn,
      }));
      if (depth < 2 && len > 4.5) {
        for (let k = 0; k < 2; k++) {
          grow(x + (x1 - x) * rng.range(0.45, 0.88), y + (y1 - y) * rng.range(0.45, 0.88), a + (k ? 1 : -1) * rng.range(0.5, 0.9), len * rng.range(0.52, 0.7), Math.max(1.3, w * 0.75), depth + 1);
        }
      } else if (rng.chance(0.45)) {
        const tx = Math.round(x1), ty = Math.round(y1);
        b.put(tx, ty - 1, { c: R('stone', base + 1), h: cy - ty + 2, n: [0, 0.35] });
        b.put(tx, ty, { c: R('stone', base + 1), h: cy - ty + 1, n: [0, 0.35] });
      }
    };
    const stems = 3 + p.size * 2;
    for (let i = 0; i < stems; i++) {
      grow(cx + rng.range(-2.5, 2.5) * (1 + p.size), cy, -Math.PI / 2 + (i - (stems - 1) / 2) * 0.44 + rng.range(-0.12, 0.12), (8 + p.size * 5) * rng.range(0.8, 1.1), 2.5, 0);
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- reeds ------------------------------------------------------------------------------------
// Lush clustered river rushes: broad 2-3px curved blades, one clean normal per blade so firelight
// shades whole leaves cleanly (zero wireframe rims, zero 1px orphan confetti).
registerArt({
  id: 'mictlan.reeds',
  kind: 'prop',
  sway: 1,
  size: { w: 26, h: 34 },
  anchor: { x: 13, y: 31 },
  params: { tall: false, dry: 0.25, rim: 0 },
  variants: [{ tall: false }, { tall: true }, { tall: true, rim: 1 }, { tall: true, rim: -1 }],
  notes: 'River rushes at the waterline. Read: cohesive dark clump of broad fanning blades, warm fire-lit tips, cattail heads.',
  cast: (p) => ({ dy: -1, rx: 4.5, ry: 2, h: p.tall ? 18 : 11 }),
  bake(p, rng) {
    const b = new PixelBuf(26, 34), cx = 13, cy = 31;
    const n = (p.tall ? 5 : 4) + rng.int(0, 1), H = (p.tall ? 22 : 14) * rng.range(0.88, 1.12);
    const blades = [];
    for (let i = 0; i < n; i++) {
      blades.push({
        x: cx + (i - (n - 1) / 2) * 1.65 + rng.range(-0.5, 0.5),
        lean: (i - (n - 1) / 2) * 2.1 + rng.range(-1.2, 1.2),
        hh: H * rng.range(0.58, 1),
        dry: rng.chance(p.dry ?? 0.2),
        droop: rng.chance(0.28),
      });
    }
    blades.sort((a, c) => c.hh - a.hh);
    const rimSide = Math.sign(p.rim ?? 0);
    blades.forEach((s, bi) => {
      const ramp = s.dry ? 'bone' : 'reed';
      const rimmed = rimSide !== 0 && bi === 0 && !s.dry;
      // Uniform normal across the blade prevents 1px light splitting across 2px stems
      const bn = [Math.sign(s.lean || 1) * 0.2, 0.45];
      curve(b, (t) => [
        s.x + s.lean * t * t + (s.droop ? Math.sign(s.lean || 1) * 2.6 * Math.max(0, t - 0.72) * 3 : 0),
        cy - s.hh * t + (s.droop ? Math.max(0, t - 0.76) * 10 : 0),
      ], 3.0, 1.4, (X, Y, t) => {
        // Coherent color bands along the leaf length (never per-pixel cross-width speckles)
        if (rimmed && t > 0.48) return { c: R('reed', t > 0.72 ? 5 : 4), h: s.hh * t + 1, n: bn, m: 2 };
        return { c: R(ramp, t < 0.28 ? 0 : t < 0.66 ? 1 : 2), h: s.hh * t + 1, n: bn, m: 2 };
      }, 8);
    });
    // Seed heads (cattails) on coherent 2px stems
    for (let k = 0; k < (p.tall ? 2 : 1); k++) {
      const x = cx + rng.range(-2.2, 2.2), top = cy - H * rng.range(0.92, 1.12);
      blade(b, x, cy - 3, x + rng.range(-0.8, 0.8), top + 4, 1.6, 1.3, (X, Y) => ({ c: R('reed', 1), h: (cy - Y) + 1, n: [0, 0.45], m: 2 }));
      blade(b, x, top, x, top + 4.5, 2.4, 2.2, () => ({ c: R('silt', 2), h: cy - top, n: [0, 0.45], m: 2 }));
    }
    despeckle(b);
    selout(b, dark);
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) b.aux[i * 4 + 1] = 2;
    return b;
  },
});

// ---- dry tufts ---------------------------------------------------------------------------------
registerArt({
  id: 'mictlan.tuft',
  kind: 'prop',
  size: { w: 12, h: 12 },
  anchor: { x: 6, y: 10 },
  sway: 0.8,
  params: { size: 0 },
  variants: [{ size: 0 }, { size: 1 }],
  notes: 'A tuft of dry grass. Read: three to five short broad blades from one root, dark, cohesive tips.',
  bake(p, rng) {
    const b = new PixelBuf(12, 12), n = 3 + p.size * 2;
    for (let i = 0; i < n; i++) {
      const lean = (i - (n - 1) / 2) * 1.4 + rng.range(-0.5, 0.5), hh = (4 + p.size * 2) * rng.range(0.75, 1.15), dry = rng.chance(0.3);
      curve(b, (t) => [6 + lean * t * t, 10 - hh * t], 1.8, 1.2, (X, Y, t) => ({
        c: dry ? R('bone', t > 0.62 ? 2 : 1) : R('reed', t > 0.62 ? 2 : 1), h: hh * t + 1, n: [0, 0.45], m: 2,
      }), 5);
    }
    despeckle(b);
    selout(b, dark);
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) b.aux[i * 4 + 1] = 2;
    return b;
  },
});

// ---- the offering fire (kin-fire pyre) ------------------------------------------------------
registerArt({
  id: 'mictlan.pyre',
  kind: 'prop',
  size: { w: 40, h: 30 },
  anchor: { x: 20, y: 24 },
  notes: 'A stack of split ocotl pine on river stones, burned down in the middle. Read: stone ring, charred crossed logs, glowing ember bed.',
  cast: { dy: -3, rx: 13, ry: 6, h: 5 },
  light: () => ({ dx: 0, dy: -3, z: 24, radius: 138, color: 0xffb066, intensity: 3.3, flicker: 0.13, glow: 0.16, embers: 0.16 }),
  bake(p, rng) {
    const b = new PixelBuf(40, 30), cx = 20, cy = 21;
    // warm packed ash hearth bed
    b.ellipse(cx + 1, cy, 10.8, 4.8, { c: R('silt', 4), h: 0.5, n: [0, 0] });
    // chunkier sculpted 9-stone hearth ring (cleaner normals, zero pebble noise)
    const ring = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.25; ring.push({ a, x: Math.cos(a) * 12.2, y: Math.sin(a) * 12.2 }); }
    ring.sort((p1, p2) => p1.y - p2.y);
    const drawStone = (st) => {
      const r = rng.range(2.8, 3.6), seedRng = rng.fork((st.a * 1000) | 0);
      const inside = rock({ rx: r, ry: r * 0.9, h: r * 1.2, facets: 5 }, seedRng, (k, x, y, z, n) => R('stone', n[2] > 0.72 ? 4 : n[1] > 0.3 ? 2 : 3));
      sculpt(b, { ox: cx + st.x, oy: cy + st.y * KY, x0: -r - 1, x1: r + 1, y0: -r - 1, y1: r + 1, z1: r * 1.2 + 1 }, inside);
    };
    ring.filter((st) => st.y < 0).forEach(drawStone);
    // ember core
    b.ellipse(cx, cy - 0.5, 8.6, 3.7, (x, y, u, v) => {
      const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      return { c: R('ember', d < 0.45 ? 5 : d < 0.8 ? 3 : 2), h: 1.5, e: d < 0.45 ? 0.9 : d < 0.8 ? 0.55 : 0.25, n: [0, 0] };
    });
    // crossed charred ocotl logs
    const log = (x0, y0, x1, y1) => blade(b, x0, y0, x1, y1, 3.2, 2.7, (X, Y, t, s) => {
      const char = Math.abs(t - 0.5) < 0.24;
      return { c: char ? R('ember', s < 0 ? 2 : 1) : R('silt', s < -0.2 ? 4 : s > 0.4 ? 1 : 2), h: 4 + (1 - Math.abs(s)) * 1.5, e: char ? 0.45 : 0, n: [0, s * 0.55] };
    });
    log(cx - 11, cy - 1, cx + 9, cy - 4); log(cx - 9, cy - 4, cx + 11, cy);
    log(cx - 3, cy + 2, cx + 6, cy - 6);
    ring.filter((st) => st.y >= 0 && Math.abs(st.x) > 8.5).forEach(drawStone);
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

/** Cel-shaded licking fire tongues with coherent 2px rising wisps (zero 1px orphan sparks). */
const FLAME_FRAMES = 8;
function bakeFlame(b, cx, base, w, hgt, frame, seed, rampName = 'ember', tones = [8, 6, 5, 3]) {
  const ph = (frame / FLAME_FRAMES) * Math.PI * 2;
  const tongues = [
    { x: 0, w: 1, h: 1, p: 0 },
    { x: -0.42, w: 0.62, h: 0.62, p: 2.1 },
    { x: 0.45, w: 0.58, h: 0.7, p: 4.2 },
  ];
  const field = (x, y) => {
    let best = 0;
    for (const t of tongues) {
      const hh = hgt * t.h * (0.84 + 0.16 * Math.sin(ph + t.p)), ww = w * t.w * 0.5;
      const up = (base - y) / hh;
      if (up < -0.15 || up > 1) continue;
      const lean = Math.sin(ph * 2 + t.p + up * 2.4) * ww * 0.48 * up;
      const half = ww * (up < 0.25 ? 0.76 + up : 1 - Math.pow((up - 0.25) / 0.75, 1.5));
      const dx = Math.abs(x - (cx + t.x * w * 0.5 + lean));
      if (dx > half) continue;
      const core = (1 - dx / Math.max(0.5, half)) * (1 - up * 0.75);
      best = Math.max(best, core);
    }
    return best;
  };
  for (let y = Math.floor(base - hgt - 1); y <= base + 1; y++) for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
    const f = field(x + 0.5, y + 0.5);
    if (f <= 0.03) continue;
    const ti = f > 0.62 ? tones[0] : f > 0.4 ? tones[1] : f > 0.2 ? tones[2] : tones[3];
    b.put(x, y, { c: R(rampName, ti), h: base - y + 3, e: 1, n: [0, 0] });
  }
  // Rising 2px vertical flame-wisp pair (never a stray 1px orphan dot)
  const life = ((frame + (seed % 5)) % FLAME_FRAMES) / FLAME_FRAMES;
  if (life < 0.72) {
    const sx = Math.round(cx + Math.sin(life * 3.6 + seed) * w * 0.34);
    const sy = Math.round(base - hgt * (0.88 + life * 0.55));
    const tc = R(rampName, life < 0.38 ? tones[1] : tones[2]);
    if (b.inside(sx, sy)) b.put(sx, sy, { c: tc, h: base - sy + 3, e: 1, n: [0, 0] });
    if (b.inside(sx, sy + 1)) b.put(sx, sy + 1, { c: tc, h: base - sy + 2, e: 1, n: [0, 0] });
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
  notes: 'Fire in crisp cel tones. Read: bright core, licking tongues, coherent rising wisp.',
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
  notes: 'Bundle of split ocotl pine bound with cotton cord, staked upright. Read: stake, cord binding, burning head.',
  cast: { dy: -1, rx: 2, ry: 1.2, h: 18 },
  light: () => ({ dx: 0, dy: 0, z: 26, radius: 68, color: 0xffb870, intensity: 1.25, flicker: 0.18, glow: 0.12, embers: 0.05 }),
  bake() {
    const b = new PixelBuf(12, 30);
    sculpt(b, { ox: 6, oy: 27, x0: -3, x1: 3, y0: -3, y1: 3, z1: 20 }, lathe((z) => (z < 14 ? 1.3 : z < 19 ? 2.15 : 1.4), 19.5, (x, y, z) => {
      if (z > 14.5) return R('ember', z > 17.5 ? 3 : 1);
      if (z > 11.4 && z < 13.6) return R('bone', 4);
      return R('silt', x < -0.3 ? 4 : 2);
    }));
    selout(b, dark);
    return b;
  },
});

// ---- the paper banner -----------------------------------------------------------------------
const BANNER_FRAMES = 6;
registerArt({
  id: 'mictlan.banner',
  kind: 'prop',
  size: { w: 26, h: 46 },
  anchor: { x: 6, y: 43 },
  params: { frame: 0 },
  frames: BANNER_FRAMES, frameTicks: 9,
  variants: [{ frame: 0 }, { frame: 2 }, { frame: 4 }],
  notes: 'Long strip of cut amatl paper on a pole, white cotton tuft and chili-red thread at top.',
  cast: { dy: -1, rx: 1.6, ry: 1.2, h: 34 },
  bake(p) {
    const b = new PixelBuf(26, 46), ph = (p.frame / BANNER_FRAMES) * Math.PI * 2;
    for (let y = 4; y <= 43; y++) {
      b.put(5, y, { c: R('silt', 4), h: 43 - y, n: [-0.35, 0.4] });
      b.put(6, y, { c: R('silt', 2), h: 43 - y, n: [0.35, 0.4] });
    }
    for (let k = 0; k < 30; k++) {
      const t = k / 29, sway = Math.sin(ph - t * 2.4) * (1.2 + t * 2.2) + t * 3.0;
      const y = 6 + k, x0 = 7 + Math.round(sway * 0.5), wdt = 7;
      for (let i = 0; i < wdt; i++) {
        const fold = Math.sin(ph - t * 2.4 + i * 0.45);
        const notch = k % 6 === 5 && (i === 0 || i === wdt - 1);
        const slit = k % 6 === 2 && i >= 2 && i <= 4;
        if (notch || slit) continue;
        b.put(x0 + i, y, { c: R('bone', fold > 0.42 ? 3 : fold < -0.45 ? 1 : 2), h: 43 - y, n: [fold * 0.4, 0.5] });
      }
    }
    b.ellipse(6, 5, 2.4, 2, { c: R('bone', 5), h: 39, n: [0, 0.4] });
    b.put(5, 8, { c: R('ember', 3), h: 36 }); b.put(6, 8, { c: R('ember', 3), h: 36 });
    b.put(5, 9, { c: R('ember', 2), h: 35 }); b.put(6, 9, { c: R('ember', 2), h: 35 });
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- comitl water jar (hand-thrown matte earthenware, NOT a shiny egg!) ---------------------
registerArt({
  id: 'mictlan.jar',
  kind: 'prop',
  size: { w: 18, h: 20 },
  anchor: { x: 9, y: 17 },
  notes: 'Comitl water jar given for the road (FC 3 App. fol. 25v). Read: flared terracotta rim, dark hollow mouth, clean horizontal bone band, twin handles.',
  cast: { dy: -1.5, rx: 4.8, ry: 2.3, h: 10 },
  bake() {
    const b = new PixelBuf(18, 20);
    sculpt(b, { ox: 9, oy: 17, x0: -7, x1: 7, y0: -7, y1: 7, z1: 13 }, lathe((z) => {
      if (z < 2.2) return 2.6 + z * 0.9;
      if (z < 7.2) return 4.6 + 1.1 * Math.sin(((z - 2.2) / 5.0) * Math.PI);
      if (z < 9.6) return 2.45;
      if (z < 11.4) return 3.4;
      return 0;
    }, 11.4, (x, y, z, d) => {
      if (z > 10.6 && d < 0.72) return R('umber', 0);                 // dark hollow mouth opening
      if (z > 9.5) return R('umber', 5);                              // flared terracotta lip
      if (z > 5.0 && z < 6.4) return R('bone', 4);                    // clean horizontal painted band
      if (z > 4.2 && z <= 5.0) return R('umber', 2);                  // dark painted trim line
      if (z < 2.2) return R('umber', 2);                              // grounded shaded belly base
      return R('umber', z > 6.4 ? 5 : 4);                             // smooth clay shaded by 3D normals
    }));
    // Small twin earthen loop handles at the shoulders
    for (const side of [-1, 1]) {
      const hx = 9 + side * 4;
      b.put(hx, 9, { c: R('umber', 4), h: 8, n: [side * 0.6, 0.3] });
      b.put(hx, 10, { c: R('umber', 3), h: 7, n: [side * 0.6, 0.3] });
      b.put(hx, 11, { c: R('umber', 2), h: 6, n: [side * 0.6, 0.3] });
    }
    // Matte earthenware clay finish (low specular so it never looks like glossy plastic)
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) { b.aux[i * 4] = 24; b.aux[i * 4 + 3] = 45; }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- half-burned chimalli war shield --------------------------------------------------------
registerArt({
  id: 'mictlan.shield',
  kind: 'prop',
  size: { w: 22, h: 22 },
  anchor: { x: 11, y: 19 },
  notes: 'Half-burned chimalli shield (FC 3 App. fol. 25v). Read: tilted round shield, turquoise/bone emblem, scorched lower crescent with glowing coal seam.',
  cast: { dy: -1, rx: 6, ry: 1.6, h: 12 },
  bake() {
    const b = new PixelBuf(22, 22);
    b.ellipse(11, 10.5, 8, 8.5, (x, y, u, v) => {
      const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      const cutY = 0.52 + Math.sin(x * 0.55) * 0.1;
      const burnt = v > cutY;
      let c = d > 0.82 ? R('silt', 5) : d > 0.6 ? R('umber', 5) : d > 0.32 ? R('bone', 4) : R('turq', 4);
      if (burnt) c = d > 0.82 ? R('silt', 1) : R('stone', 0);
      return { c, h: (19 - y) * 0.9 + 1, n: [(u - 0.5) * 0.45, 0.55] };
    });
    // Coherent 2px ember coal clusters eating along the scorched seam (zero 1px orphan dots)
    for (const [ex, ey, t] of [[8, 12, 4], [9, 12, 5], [13, 11, 4], [14, 11, 3]]) {
      b.put(ex, ey, { c: R('ember', t), h: 8, e: 0.78, n: [0, 0] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- amatl paper bundle --------------------------------------------------------------------
registerArt({
  id: 'mictlan.bundle',
  kind: 'prop',
  size: { w: 20, h: 14 },
  anchor: { x: 10, y: 11 },
  notes: 'Folded amatl bark-paper packet tied with white cotton and chili-red thread (FC 3 App. fol. 25v).',
  cast: { dy: -1, rx: 6, ry: 2.2, h: 4 },
  bake() {
    const b = new PixelBuf(20, 14);
    for (let k = 0; k < 3; k++) {
      const y = 9 - k * 2, x0 = 3 + k, w = 14 - k * 2;
      b.rect(x0, y, w, 2, (x, yy, u, v) => ({ c: R('bone', v < 0.5 ? 3 - (k === 0 ? 1 : 0) : 1), h: 2 + k * 2 - v, n: [0, v < 0.5 ? -0.1 : 0.55] }));
    }
    b.rect(9, 4, 2, 7, { c: R('ember', 3), h: 7, n: [0, 0.3] });
    b.rect(5, 6, 10, 1, { c: R('bone', 4), h: 7, n: [0, 0.2] });
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- the tawny river dog (coci) ------------------------------------------------------------
// Small, furred, tawny, a tuft of loose cotton at its neck (FC 3 App. fols. 26r-26v).
// Poses 0-2: sitting (watching, ear turned, blink); 3-4: standing & wagging; 5-6: swimming across ford!
const DOG_KEY = (h0) => ({
  o: (x, y) => ({ c: R('umber', 0), h: h0(y), n: [0, 0.5] }),
  d: (x, y) => ({ c: R('umber', 4), h: h0(y), n: [0.3, 0.5] }),
  t: (x, y) => ({ c: R('umber', 5), h: h0(y), n: [0, 0.5] }),
  l: (x, y) => ({ c: R('umber', 6), h: h0(y), n: [-0.3, 0.4] }),
  m: (x, y) => ({ c: R('umber', 7), h: h0(y), n: [0, 0.4] }),
  w: (x, y) => ({ c: R('bone', 5), h: h0(y), n: [0, 0.4] }),
  e: (x, y) => ({ c: R('ember', 7), h: h0(y), e: 0.9, n: [0, 0] }),
  n: (x, y) => ({ c: R('void', 0), h: h0(y), n: [0, 0.5] }),
  s: () => ({ c: R('silt', 0), h: 0, n: [0, 0] }),
  r: () => ({ c: R('water', 5), h: 1, n: [0, 0.2], s: 0.7, g: 0.8 }),  // bright river wake foam
  q: () => ({ c: R('water', 3), h: 0, n: [0, 0.2], s: 0.6, g: 0.7 }),  // darker river ripple
});
const DOG_BODY = [
  '.........owwwwtooo..',
  '........otwwwwto....',
  '.......otttwwtto....',
  '......ottttttlto....',
  '.....otttttttdlo....',
  '....ottttttddtlo....',
  '..ootttttttdddlto...',
  '.otoottttoodotllo...',
  '.ooo.ooooo..ooooo...',
  '..ssssssssssssss....',
];
const DOG_HEAD = [
  ['..........o...o.....', '.........oto.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttettmmo.', '.........ottttmmmno.'],
  ['..............o.....', '.........ooo.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttettmmo.', '.........ottttmmmno.'],
  ['..........o...o.....', '.........oto.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttdttmmo.', '.........ottttmmmno.'],
];
const DOG_STAND = (tail) => [
  '..............o..o..',
  '.............otootto',
  tail[0] + '.........ottttto',
  tail[1] + '.........otettmo',
  tail[2] + '.........ottmmno',
  '..otooooooowwwwtooo.',
  '..otttttttttwwwto...',
  '..otttttttttttwto...',
  '..otdttttttttttto...',
  '..otdooooooootdto...',
  '..oto.......oto.....',
  '..oto.......oto.....',
  '..olo.......olo.....',
  '..ooo.......ooo.....',
  '.ssssssssssssssss...',
];
const DOG_TAILS = [['.o..', 'oto.', '.oto'], ['..o.', '.oto', '.oto']];
// Swimming poses (5, 6): tawny head, ears, cotton collar & back cresting a shimmering water wake
const DOG_SWIM = (phase) => [
  '............o...o...',
  '...........oto.oto..',
  '...........otoootto.',
  '...........ottttttoo',
  '....oooo..ootttettmo',
  '..oottttoooowwwmmmno',
  phase === 0 ? '.rrqottttdtwwwwwtrr.' : '..rrqotttdtwwwwwtrq.',
  phase === 0 ? '..qqrrrrqqqqrrrrqq..' : '.qqqrrrrrqqqrrrrqq..',
];
registerArt({
  id: 'mictlan.dog',
  kind: 'actor',
  size: { w: 22, h: 18 },
  anchor: { x: 10, y: 16 },
  params: { pose: 0 },
  variants: [{ pose: 0 }, { pose: 1 }, { pose: 2 }, { pose: 3 }, { pose: 4 }, { pose: 5 }, { pose: 6 }],
  notes: 'The tawny river dog (coci, FC 3 App. fol. 26v). Poses 0-2 sitting, 3-4 standing/wagging, 5-6 swimming across the ford.',
  cast: { dy: -1, rx: 7, ry: 2, h: 11 },
  bake(p) {
    const b = new PixelBuf(22, 18);
    const rows = p.pose >= 5 ? DOG_SWIM((p.pose - 5) % 2) : p.pose >= 3 ? DOG_STAND(DOG_TAILS[(p.pose - 3) % 2]) : [...DOG_HEAD[p.pose % DOG_HEAD.length], ...DOG_BODY];
    grid(b, 1, 17 - rows.length, rows, DOG_KEY((y) => Math.max(0, 16 - y)));
    return b;
  },
});

// ============================================================================================
// NEW LORE-ACCURATE MICTLAN PROPS (OVERHAUL_SPEC.md Section 4.1)
// ============================================================================================

// ---- mictlan.cairn: stacked basalt cairn draped with folded amatl paper bundles -------------
registerArt({
  id: 'mictlan.cairn',
  kind: 'prop',
  size: { w: 34, h: 40 },
  anchor: { x: 17, y: 35 },
  params: { variant: 0, lit: false },
  variants: [{ variant: 0, lit: false }, { variant: 1, lit: false }, { variant: 0, lit: true }],
  notes: 'Stacked basalt cairn draped with folded amatl paper bundles & chili-red thread (FC 3 App. fol. 25v).',
  cast: { dy: -2, rx: 9, ry: 4.5, h: 20 },
  light: (p) => (p.lit ? { dx: 0, dy: -2, z: 22, radius: 58, color: 0xffb86c, intensity: 1.35, flicker: 0.14, glow: 0.14 } : null),
  bake(p, rng) {
    const b = new PixelBuf(34, 40);
    const tiers = p.variant === 1
      ? [{ z: 0, rx: 9.5, ry: 6.2, h: 8, dx: 0 }, { z: 7, rx: 6.8, ry: 4.8, h: 7, dx: -1 }, { z: 13, rx: 4.4, ry: 3.4, h: 6, dx: 0.5 }]
      : [{ z: 0, rx: 9.0, ry: 5.8, h: 7.5, dx: 0 }, { z: 6.5, rx: 6.5, ry: 4.5, h: 6.5, dx: 1 }, { z: 12, rx: 4.8, ry: 3.5, h: 6, dx: -0.5 }, { z: 17, rx: 3.0, ry: 2.4, h: 4.5, dx: 0 }];
    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti], sr = rng.fork(100 + ti * 37);
      const inside = rock({ rx: t.rx, ry: t.ry, h: t.h, facets: 6 }, sr, (k, x, y, z, n) => R('stone', n[2] > 0.72 ? 5 : n[0] < -0.2 ? 4 : n[1] > 0.35 ? 2 : 3));
      sculpt(b, { ox: 17 + t.dx, oy: 35 - t.z, x0: -t.rx - 1, x1: t.rx + 1, y0: -t.ry - 1, y1: t.ry + 1, z1: t.h + 1 }, inside);
    }
    // Folded amatl paper bundles tucked between tiers, bound with chili-red cotton thread
    b.rect(12, 23, 8, 3, (x, y, u, v) => ({ c: R('bone', v < 0.5 ? 4 : 2), h: 12, n: [0, 0.4] }));
    b.rect(15, 22, 2, 5, { c: R('ember', 3), h: 13, n: [0, 0.3] });
    // Draped cut-paper tongue hanging down the right side
    b.rect(19, 19, 4, 7, (x, y, u, v) => ({ c: R('bone', v < 0.5 ? 3 : 2), h: 16 - (y - 19), n: [0.35, 0.45] }));
    b.rect(19, 20, 4, 1, { c: R('ember', 3), h: 16, n: [0.3, 0.4] });
    if (p.lit) {
      // Warm glowing pine-resin ember cup at the crown of the cairn
      b.ellipse(17, 13, 2.8, 2.0, { c: R('ember', 5), h: 22, e: 0.9, n: [0, 0] });
      b.rect(16, 10, 2, 3, { c: R('ember', 7), h: 24, e: 1, n: [0, 0] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.brazier: carved stone basin with twin ocotl pine torches ----------------------
const BRAZIER_FRAMES = 4;
registerArt({
  id: 'mictlan.brazier',
  kind: 'prop',
  size: { w: 30, h: 40 },
  anchor: { x: 15, y: 35 },
  params: { lit: true, frame: 0 },
  frames: BRAZIER_FRAMES, frameTicks: 6,
  variants: [{ lit: true, frame: 0 }, { lit: true, frame: 2 }, { lit: false, frame: 0 }],
  notes: 'Carved basalt brazier holding twin crossed ocotl pine torches (FC 3 App. fol. 25v).',
  cast: { dy: -2, rx: 7.5, ry: 4, h: 18 },
  light: (p) => (p.lit !== false ? { dx: 0, dy: -2, z: 24, radius: 96, color: 0xffb268, intensity: 2.35, flicker: 0.16, glow: 0.16, embers: 0.1 } : null),
  bake(p, rng) {
    const b = new PixelBuf(30, 40);
    // Stepped carved basalt pedestal & wide fire bowl
    sculpt(b, { ox: 15, oy: 35, x0: -9, x1: 9, y0: -8, y1: 8, z1: 18 }, lathe((z) => {
      if (z < 3.5) return 7.4 - z * 0.35;
      if (z < 10.5) return 4.2 + (z - 3.5) * 0.12;
      if (z < 14.5) return 5.2 + (z - 10.5) * 0.72;
      if (z < 17.2) return 7.8;
      return 0;
    }, 17.2, (x, y, z, d) => {
      if (z > 15.8 && d < 0.76) return p.lit !== false ? R('ember', 3) : R('stone', 0);
      if (z > 13.8 && z < 15.6) return R('stone', x < 0 ? 5 : 3);      // carved rim lip
      if (z < 3.5) return R('stone', x < 0 ? 3 : 2);
      return R('stone', x < -1.2 ? 4 : x > 1.5 ? 2 : 3);
    }));
    // Twin crossed ocotl pine bundles resting in the stone basin
    blade(b, 9, 16, 18, 21, 2.4, 2.0, (x, y, t) => ({ c: R('silt', t < 0.4 ? 4 : 2), h: 17, n: [-0.3, 0.4] }));
    blade(b, 21, 16, 12, 21, 2.4, 2.0, (x, y, t) => ({ c: R('silt', t < 0.4 ? 4 : 2), h: 17, n: [0.3, 0.4] }));
    // Glowing ember bed & animated twin-tongue pine fire
    if (p.lit !== false) {
      b.ellipse(15, 19, 5.4, 2.2, { c: R('ember', 4), h: 18, e: 0.75, n: [0, 0] });
      bakeFlame(b, 15, 18, 10, 14, (p.frame ?? 0) * 2, rng.int(0, 99));
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.monolith: tall carved basalt/obsidian cover pillar ----------------------------
const MONO_SIZE = [
  { rx: 8.5, ry: 5.5, h: 24 },
  { rx: 11.0, ry: 7.0, h: 31 },
  { rx: 13.5, ry: 8.2, h: 38 },
];
registerArt({
  id: 'mictlan.monolith',
  kind: 'prop',
  size: { w: 42, h: 56 },
  anchor: { x: 21, y: 49 },
  params: { size: 1 },
  variants: [{ size: 0 }, { size: 1 }, { size: 2 }],
  notes: 'Tall carved basalt/obsidian pillar cover (h >= 24). Read: angular dark volcanic monolith with chiseled bevels & obsidian sheen.',
  cast: (p) => { const s = MONO_SIZE[p.size ?? 1] ?? MONO_SIZE[1]; return { dy: -2, rx: s.rx * 0.9, ry: s.ry * KY * 0.9, h: s.h * 0.95 }; },
  bake(p, rng) {
    const s = MONO_SIZE[p.size ?? 1] ?? MONO_SIZE[1], b = new PixelBuf(42, 56);
    const seed = rng.next(), bandZ = s.h * 0.56, slant = rng.range(-0.18, 0.18);
    const inside = rock({ rx: s.rx, ry: s.ry, h: s.h, facets: 6 }, rng, (k, x, y, z, n) => {
      const obsidianFace = (rand01(seed, k) > 0.55) && n[2] < 0.6;
      const ramp = obsidianFace ? 'obsidian' : 'stone';
      let idx = n[2] > 0.75 ? 5 : n[0] < -0.2 ? 4 : n[1] > 0.35 ? 2 : 3;
      if (z < 3.0) idx -= 1;
      // carved architectural stepped band across the shaft
      const dz = z - bandZ + x * slant;
      if (dz > 0 && dz < 2.0) idx = Math.max(1, idx - 2);
      else if (dz >= 2.0 && dz < 3.5) idx = Math.min(5, idx + 1);
      return R(ramp, Math.max(1, Math.min(6, idx)));
    });
    sculpt(b, { ox: 21, oy: 49 - s.ry * KY, x0: -s.rx - 2, x1: s.rx + 2, y0: -s.ry - 2, y1: s.ry + 2, z1: s.h + 2 }, (x, y, z) => {
      // slight inward architectural taper toward crown
      const t = Math.max(0, Math.min(1, z / s.h));
      const scale = 1.0 - t * 0.24;
      const q = inside(x / scale, y / scale, z);
      if (q) { q.s = 0.28; q.g = 0.62; }
      return q;
    });
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.driftwood: weathered river pilings / tangled driftwood barricade --------------
registerArt({
  id: 'mictlan.driftwood',
  kind: 'prop',
  size: { w: 46, h: 30 },
  anchor: { x: 23, y: 25 },
  params: { variant: 0 },
  variants: [{ variant: 0 }, { variant: 1 }, { variant: 2 }],
  notes: 'Weathered river pilings & pale-silt driftwood barricade wedged in mud (Apanohuayan water passage).',
  cast: (p) => (p.variant === 1 ? { dy: -2, rx: 9, ry: 4, h: 16 } : { dy: -2, rx: 14, ry: 4.5, h: 10 }),
  bake(p, rng) {
    const b = new PixelBuf(46, 30);
    if (p.variant === 1) {
      // Three weathered river pilings driven at slight angles, bound with pale cord
      const posts = [[-7, 25, -8, 9, 4.2], [0, 26, 1, 7, 4.6], [7, 24, 9, 11, 3.8]];
      for (const [x0, y0, x1, y1, w] of posts) {
        blade(b, 23 + x0, y0, 23 + x1, y1, w, w * 0.82, (x, y, t, s) => ({
          c: t > 0.86 ? R('silt', 5) : R('silt', s < -0.2 ? 4 : s > 0.35 ? 1 : 2), h: (y0 - y) + 2, n: [s * 0.55, 0.4],
        }));
      }
      // Wet reed & cotton lashing band
      blade(b, 14, 17, 32, 18, 2.2, 2.2, (x, y, t, s) => ({ c: R('bone', s < 0 ? 3 : 2), h: 10, n: [0, 0.5] }));
    } else {
      // Tangled horizontal river-bleached driftwood logs & splintered snag
      const flip = p.variant === 2 ? -1 : 1;
      blade(b, 23 - 17 * flip, 22, 23 + 16 * flip, 18, 5.2, 3.6, (x, y, t, s) => ({
        c: R('silt', s < -0.25 ? 4 : s > 0.35 ? 1 : 2), h: 5 + (1 - Math.abs(s)) * 2, n: [0, s * 0.65],
      }));
      blade(b, 23 - 10 * flip, 19, 23 + 12 * flip, 12, 3.6, 2.2, (x, y, t, s) => ({
        c: R('silt', s < -0.2 ? 5 : s > 0.3 ? 2 : 3), h: 8 + t * 4, n: [-0.2 * flip, s * 0.5],
      }));
      // Forked limb sticking up
      blade(b, 23 + 3 * flip, 16, 23 + 10 * flip, 7, 2.6, 1.5, (x, y, t, s) => ({
        c: R('bone', s < 0 ? 2 : 1), h: 12 + t * 5, n: [0.3 * flip, 0.3],
      }));
      // Damp moss/reed cluster at base
      b.ellipse(23 - 8 * flip, 23, 4.5, 2.0, { c: R('reed', 1), h: 2, n: [0, 0.4] });
      b.ellipse(23 + 9 * flip, 22, 3.8, 1.8, { c: R('reed', 2), h: 2, n: [0, 0.4] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.shrine: carved basalt deity shrine pedestal -----------------------------------
const SHRINE_LIGHT = {
  xiuhtecuhtli: { color: 0xffa652, radius: 88, intensity: 1.9, glow: 0.16 },
  itzpapalotl:  { color: 0x9fc6cc, radius: 74, intensity: 1.4, glow: 0.12 },
  ehecatl:      { color: 0x8be2cc, radius: 82, intensity: 1.55, glow: 0.14 },
  tezcatlipoca: { color: 0x7c86c4, radius: 78, intensity: 1.45, glow: 0.13 },
  offering:     { color: 0x7ad4a2, radius: 76, intensity: 1.45, glow: 0.12 },
};
registerArt({
  id: 'mictlan.shrine',
  kind: 'prop',
  size: { w: 36, h: 46 },
  anchor: { x: 18, y: 40 },
  params: { deity: 'offering', active: true },
  variants: [
    { deity: 'xiuhtecuhtli', active: true },
    { deity: 'itzpapalotl', active: true },
    { deity: 'ehecatl', active: true },
    { deity: 'tezcatlipoca', active: true },
    { deity: 'offering', active: true },
    { deity: 'xiuhtecuhtli', active: false },
  ],
  notes: 'Carved basalt deity altar pedestal with material emblem (hearth fire, obsidian butterfly, bored conch, smoking mirror, or chalchihuitl offering).',
  cast: { dy: -2, rx: 10, ry: 5, h: 24 },
  light: (p) => {
    if (p.active === false) return null;
    const L = SHRINE_LIGHT[p.deity] ?? SHRINE_LIGHT.offering;
    return { dx: 0, dy: -2, z: 24, radius: L.radius, color: L.color, intensity: L.intensity, flicker: 0.08, glow: L.glow };
  },
  bake(p) {
    const b = new PixelBuf(36, 46), on = p.active !== false, d = p.deity ?? 'offering';
    // Carved stepped stone plinth
    sculpt(b, { ox: 18, oy: 40, x0: -11, x1: 11, y0: -9, y1: 9, z1: 18 }, lathe((z) => {
      if (z < 3.5) return 9.6;
      if (z < 5.5) return 8.0;
      if (z < 14.2) return 6.2;
      if (z < 17.5) return 8.4;
      return 0;
    }, 17.5, (x, y, z) => {
      if (z > 14.2) return R('stone', x < -1.5 ? 5 : x > 2 ? 3 : 4);
      if (z < 3.5) return R('stone', x < 0 ? 3 : 2);
      // subtle recessed relief slot on pedestal shaft
      if (Math.abs(x) < 2.2 && z > 6.5 && z < 12.8) return R('stone', 1);
      return R('stone', x < -1.5 ? 4 : x > 1.8 ? 2 : 3);
    }));
    // Deity-specific material emblem atop the plinth (y ~ 10..23)
    const eAmt = on ? 0.85 : 0;
    if (d === 'xiuhtecuhtli') {
      // Turquoise hearth stone band + glowing ember bowl
      b.rect(12, 23, 12, 2, { c: R('turq', on ? 4 : 1), h: 17, e: on ? 0.35 : 0, n: [0, 0.4] });
      b.ellipse(18, 20, 6.0, 2.6, { c: R('ember', on ? 4 : 1), h: 19, e: on ? 0.65 : 0, n: [0, 0.3] });
      if (on) bakeFlame(b, 18, 19, 9, 13, 2, 7);
    } else if (d === 'itzpapalotl') {
      // Splayed knapped black obsidian butterfly wings with pale bone claw-tips
      const wing = [
        '.oo......oo.',
        'oLLo....oLLo',
        'oMMMo..oMMMo',
        'oDDMboobMDDo',
        '.oDDboobDDo.',
        '..oo.oo.oo..',
        '.oDMooooMDo.',
        '.oDDo..oDDo.',
        '..oo....oo..',
      ];
      grid(b, 12, 11, wing, {
        o: () => ({ c: R('obsidian', 1), h: 24, n: [0, 0.4], s: 0.7, g: 0.9 }),
        D: () => ({ c: R('obsidian', 2), h: 25, n: [0, 0.3], s: 0.8, g: 0.9 }),
        M: () => ({ c: R('obsidian', on ? 4 : 3), h: 26, e: on ? 0.28 : 0, n: [-0.2, 0.3], s: 0.9, g: 0.95 }),
        L: () => ({ c: R('bone', on ? 5 : 3), h: 27, e: on ? 0.55 : 0, n: [-0.2, 0.2] }),
        b: () => ({ c: R('obsidian', on ? 5 : 2), h: 25, e: on ? 0.4 : 0, n: [0, 0.3] }),
      });
    } else if (d === 'ehecatl') {
      // Spiral bone bored tecciztli conch shell with pale jade-wind sheen
      const conch = [
        '....oooo....',
        '..ooBBBBoo..',
        '.oBBLllLLBo.',
        'oBLlJJJJlLBo',
        'oBllJooJlLBo',
        '.oBLJooJLBo.',
        '..ooBJJBoo..',
        '....oooo....',
      ];
      grid(b, 12, 12, conch, {
        o: () => ({ c: R('bone', 1), h: 23, n: [0, 0.4] }),
        B: () => ({ c: R('bone', 3), h: 25, n: [-0.2, 0.3] }),
        L: () => ({ c: R('bone', on ? 5 : 4), h: 26, e: on ? 0.25 : 0, n: [-0.3, 0.2] }),
        l: () => ({ c: R('bone', on ? 6 : 4), h: 27, e: on ? 0.45 : 0, n: [-0.2, 0.2] }),
        J: () => ({ c: R('turq', on ? 5 : 2), h: 26, e: on ? 0.65 : 0, n: [0, 0.2] }),
      });
    } else if (d === 'tezcatlipoca') {
      // Polished black obsidian smoking mirror disc with silver-indigo reflection glint
      b.ellipse(18, 16, 6.2, 6.2, (x, y, u, v) => {
        const rd = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        if (rd > 0.82) return { c: R('stone', 4), h: 24, n: [0, 0.4] };
        const glint = Math.abs((u - v) - 0.15) < 0.14 && rd < 0.65;
        return {
          c: glint ? R('ash', on ? 4 : 2) : rd > 0.58 ? R('indigo', on ? 4 : 2) : R('obsidian', 1),
          h: 25, e: glint && on ? 0.85 : rd > 0.58 && on ? 0.35 : 0, n: [0, 0.3], s: 0.95, g: 0.98,
        };
      });
    } else {
      // Offering shrine: folded amatl packet + luminous chalchihuitl greenstone heart
      b.rect(13, 19, 10, 3, { c: R('bone', 3), h: 20, n: [0, 0.4] });
      b.rect(17, 19, 2, 3, { c: R('ember', 3), h: 21, n: [0, 0.3] });
      b.ellipse(18, 15, 3.6, 4.0, (x, y, u, v) => {
        const rd = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        return { c: R('jade', on ? (rd < 0.45 ? 6 : rd < 0.78 ? 4 : 2) : 2), h: 24, e: on ? (rd < 0.5 ? eAmt : 0.4) : 0, n: [-0.2, 0.3], s: 0.6, g: 0.8 };
      });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.exit_beacon: interactive next-room waystone cairn -----------------------------
const BEACON_STYLE = {
  boon:     { ramp: 'ember', color: 0xffb85c, tones: [8, 6, 5, 3] },
  artifact: { ramp: 'jade',  color: 0x74d8a2, tones: [6, 5, 4, 2] },
  event:    { ramp: 'turq',  color: 0x8be8d8, tones: [7, 5, 4, 2] },
  elite:    { ramp: 'ember', color: 0xff8c38, tones: [7, 5, 4, 2] },
  rest:     { ramp: 'amber', color: 0xffd068, tones: [4, 3, 2, 1] },
  boss:     { ramp: 'jade',  color: 0x5cd298, tones: [6, 5, 3, 2] },
  crossing: { ramp: 'turq',  color: 0x9ef0dc, tones: [7, 6, 5, 3] },
};
registerArt({
  id: 'mictlan.exit_beacon',
  kind: 'prop',
  size: { w: 28, h: 42 },
  anchor: { x: 14, y: 37 },
  params: { kind: 'boon', open: false, deity: '' },
  variants: [
    { kind: 'boon', open: false },
    { kind: 'boon', open: true },
    { kind: 'artifact', open: true },
    { kind: 'event', open: true },
    { kind: 'elite', open: true },
    { kind: 'rest', open: true },
    { kind: 'boss', open: true },
    { kind: 'crossing', open: true },
  ],
  notes: 'Road exit waystone cairn. Unlit dormant stone while locked; glowing colour-coded flame beacon when open.',
  cast: { dy: -2, rx: 7, ry: 3.5, h: 18 },
  light: (p) => {
    if (!p.open) return null;
    const st = BEACON_STYLE[p.kind] ?? BEACON_STYLE.boon;
    return { dx: 0, dy: -2, z: 22, radius: 74, color: st.color, intensity: 1.75, flicker: 0.14, glow: 0.18 };
  },
  bake(p) {
    const b = new PixelBuf(28, 42);
    const st = BEACON_STYLE[p.kind] ?? BEACON_STYLE.boon;
    // Tapered carved basalt waystone pillar with top fire-dish
    sculpt(b, { ox: 14, oy: 37, x0: -8, x1: 8, y0: -6, y1: 6, z1: 20 }, lathe((z) => {
      if (z < 4) return 6.8;
      if (z < 15) return 5.2 - (z - 4) * 0.1;
      if (z < 18.5) return 5.8;
      return 0;
    }, 18.5, (x, y, z, d) => {
      if (z > 17.2 && d < 0.7) return p.open ? R(st.ramp, st.tones[2]) : R('stone', 0);
      if (z > 15 && z <= 17.2) return R('stone', x < 0 ? 5 : 3);
      return R('stone', x < -1 ? 4 : x > 1.5 ? 2 : 3);
    }));
    // Tied paper & cord offering around the waystone waist
    b.rect(10, 27, 8, 2, { c: R('bone', p.open ? 4 : 2), h: 10, n: [0, 0.4] });
    // Glowing carved marker glyph on the shaft front
    const gColor = p.open ? R(st.ramp, st.tones[1]) : R('stone', 1);
    b.rect(13, 21, 2, 4, { c: gColor, h: 14, e: p.open ? 0.65 : 0, n: [0, 0.4] });
    if (p.open) {
      bakeFlame(b, 14, 18, 8, 12, 1, 13, st.ramp, st.tones);
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.loom_relic: half-burned tzotzopaztli weaving batten, cloth & scorched chimalli -
registerArt({
  id: 'mictlan.loom_relic',
  kind: 'prop',
  size: { w: 34, h: 24 },
  anchor: { x: 17, y: 20 },
  params: { variant: 0 },
  variants: [{ variant: 0 }, { variant: 1 }],
  notes: 'Half-burned tzotzopaztli weaving batten & red-striped cloth beside a scorched chimalli shield (FC 3 App. fols. 25v-26r).',
  cast: { dy: -1, rx: 10, ry: 4, h: 8 },
  bake(p) {
    const b = new PixelBuf(34, 24);
    // Low ash & scorched cloth base
    b.ellipse(17, 17, 12, 4.5, { c: R('ash', 1), h: 0.8, n: [0, 0] });
    // Woven bone-white cloth draped over earth with chili-red woven stripe, charred at one edge
    b.rect(7, 13, 13, 6, (x, y) => {
      const char = x < 10 && y > 15;
      if (char) return { c: R('stone', 0), h: 2, n: [0, 0.3] };
      if (y === 15) return { c: R('ember', 3), h: 3, n: [0, 0.35] };
      return { c: R('bone', y < 15 ? 4 : 3), h: 3, n: [0, 0.35] };
    });
    // Tapered wooden tzotzopaztli weaving batten lying diagonally across the cloth
    blade(b, 6, 17, 23, 10, 2.4, 2.0, (x, y, t, s) => ({
      c: t < 0.25 ? R('stone', 1) : R('umber', s < 0 ? 5 : 3), h: 5, n: [-0.2, 0.5],
    }));
    // Half-burned chimalli rim fragment leaning on the right (variant 0) or spindle & cotton (variant 1)
    if (p.variant === 0) {
      b.ellipse(24, 14, 5.5, 5.5, (x, y, u, v) => {
        const d = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
        const burnt = v > 0.55;
        return { c: burnt ? R('stone', 0) : d > 0.72 ? R('silt', 4) : R('turq', 3), h: (20 - y) * 0.8, n: [0.3, 0.5] };
      });
      b.rect(22, 15, 2, 1, { c: R('ember', 4), h: 6, e: 0.7, n: [0, 0] });
    } else {
      b.ellipse(24, 16, 4.0, 2.8, { c: R('bone', 5), h: 4, n: [0, 0.4] });
      b.rect(23, 15, 3, 2, { c: R('ember', 3), h: 5, n: [0, 0.4] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- mictlan.jar_shrine: comitl water-jar offering cluster on flat river stone --------------
registerArt({
  id: 'mictlan.jar_shrine',
  kind: 'prop',
  size: { w: 32, h: 24 },
  anchor: { x: 16, y: 20 },
  params: { variant: 0 },
  variants: [{ variant: 0 }, { variant: 1 }],
  notes: 'Comitl water-jar offering cluster resting on a flat river slab with folded amatl & loose cotton (FC 3 App. fol. 25v).',
  cast: { dy: -1.5, rx: 10, ry: 4.5, h: 11 },
  bake(p) {
    const b = new PixelBuf(32, 24);
    // Flat weathered river stone offering slab
    b.ellipse(16, 18, 12.5, 4.8, (x, y, u, v) => ({
      c: R('stone', v < 0.35 ? 4 : v > 0.72 ? 2 : 3), h: 2.2, n: [0, v > 0.72 ? 0.4 : 0],
    }));
    // Main upright comitl jar (left-center)
    sculpt(b, { ox: 12, oy: 18, x0: -6, x1: 6, y0: -6, y1: 6, z1: 12 }, lathe((z) => (z < 2 ? 2.4 + z * 0.8 : z < 6.8 ? 4.0 + Math.sin(((z - 2) / 4.8) * Math.PI) : z < 9.2 ? 2.2 : z < 10.8 ? 3.1 : 0), 10.8, (x, y, z, d) => {
      if (z > 10.0 && d < 0.68) return R('umber', 0);
      if (z > 9.0) return R('umber', 5);
      if (z > 4.6 && z < 6.0) return R('bone', 4);
      if (z < 2.2) return R('umber', 2);
      return R('umber', z > 6.0 ? 5 : 4);
    }));
    // Companion smaller water jar (right) + cotton tuft & amatl packet
    sculpt(b, { ox: 21, oy: 19, x0: -5, x1: 5, y0: -5, y1: 5, z1: 9 }, lathe((z) => (z < 5 ? 2.2 + Math.sin((z / 5) * Math.PI) * 1.4 : z < 7.2 ? 1.8 : z < 8.4 ? 2.4 : 0), 8.4, (x, y, z, d) => {
      if (z > 7.7 && d < 0.65) return R('umber', 0);
      return R('umber', z > 3.5 && z < 4.5 ? 6 : z < 2 ? 2 : 4);
    }));
    b.rect(15, 16, 6, 3, { c: R('bone', 4), h: 4, n: [0, 0.3] });
    b.rect(17, 16, 2, 3, { c: R('ember', 3), h: 5, n: [0, 0.3] });
    if (p.variant === 1) b.ellipse(16, 14, 2.2, 1.8, { c: R('jade', 4), h: 6, e: 0.35, n: [0, 0.3] });
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) { b.aux[i * 4] = 24; b.aux[i * 4 + 3] = 45; }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});
