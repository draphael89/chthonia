// Things that stand on the river bank. Each is sculpted or stroked from one seeded
// description and carries height, normals and specular for the fires to work on.
// What each is, and why it is here, is in docs/LORE.md.

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rand01 } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { sculpt, rock, lathe, blade, curve, grid, selout, despeckle, darkestOf, R, KY } from '../../paintkit.js';

const VOID = R('void', 0);
// a prop's line is a dark tone of its own material, never black: black lines are for actors
const dark = darkestOf(VOID, 1);

// ---- boulders ---------------------------------------------------------------------------
// Basalt, blocked into planes. Each facet takes one tone, so firelight shades it in clean
// steps. No two are the same size, and each sits a little way into the clay, not on it.
const BOULDER = [
  { rx: 7.5, ry: 6, z: 9 },
  { rx: 12.5, ry: 8.5, z: 15 },
  { rx: 19, ry: 12, z: 24 },
];
/** footprint and height of a boulder for its params (the room uses this for collision too) */
export function boulderShape(p) {
  const s = BOULDER[p.size], k = p.scale ?? 1, squat = p.squat ?? 1, wide = p.wide ?? 1;
  return { rx: s.rx * k * wide, ry: s.ry * k / Math.sqrt(wide), z: s.z * k * squat };
}
registerArt({
  id: 'mictlan.boulder',
  kind: 'prop',
  size: { w: 64, h: 52 },
  anchor: { x: 32, y: 46 },
  params: { size: 1, wet: false, scale: 1, squat: 1, wide: 1, dark: false, lean: 0, broken: false },
  variants: [{ size: 0, scale: 0.8 }, { size: 1, scale: 1.2, squat: 0.55, wide: 1.3 }, { size: 2 }, { size: 1, wet: true, scale: 0.9, squat: 1.6, wide: 0.75 }, { size: 2, scale: 1.25, squat: 1.35, wide: 0.9, lean: 0.38, broken: true }],
  notes: 'River basalt in planes. Read: one mass, three or four facets, sunk a little into the ground; no two alike.',
  cast: (p) => { const s = boulderShape(p); return { dy: -s.ry * KY * 0.5, rx: s.rx * 0.92, ry: s.ry * KY * 0.9, h: s.z * 0.95 }; },
  bake(p, rng) {
    const s = boulderShape(p), b = new PixelBuf(64, 52);
    const seed = rng.next(), sink = Math.max(1.5, s.z * 0.14), strata = s.z * rng.range(0.3, 0.6), tiltS = rng.range(-0.18, 0.18);
    const tone = new Map();
    const inside = rock({ rx: s.rx, ry: s.ry, h: s.z + sink, facets: 6 + p.size }, rng, (k, x, y, z, n) => {
      if (!tone.has(k)) tone.set(k, (n[2] > 0.8 ? 6 : n[1] > 0.35 ? 3 : 4) + (rand01(seed, k) > 0.62 ? 1 : 0) - (p.wet ? 1 : 0) - (p.dark ? 2 : 0));
      let i = tone.get(k);
      if (z < sink + 1.4) i -= 1;                           // a darker foot where it meets the ground
      // a seam of strata across the side faces: one dark course with a lit lip above it
      if (n[2] < 0.6) { const zz = z - sink - strata + x * tiltS; if (zz > 0 && zz < 1) i -= 1; else if (zz >= 1 && zz < 2) i += 1; }
      return R('stone', Math.max(1, Math.min(7, i)));
    });
    // lean: the solid is sheared sideways with height, so its peak stands off centre; broken: one
    // upper corner (the one the peak leans away from, facing the viewer) is split off clean
    const H = s.z + sink, lean = (p.lean ?? 0) * s.rx;
    const cut = p.broken ? (() => {
      const n = [-Math.sign(lean || 1) * 0.62, 0.42, 0.66], l = Math.hypot(...n), nn = n.map((v) => v / l);
      const at = [-Math.sign(lean || 1) * s.rx * 0.2, s.ry * 0.15, H * 0.66];
      return { n: nn, d: nn[0] * at[0] + nn[1] * at[1] + nn[2] * at[2] };
    })() : null;
    // the bottom `sink` pixels of the solid are underground: cast it lower and keep what shows
    sculpt(b, { ox: 32, oy: 46 - s.ry * KY + sink, x0: -s.rx - 1 - Math.abs(lean), x1: s.rx + 1 + Math.abs(lean), y0: -s.ry - 1, y1: s.ry + 1, z1: s.z + sink + 1 }, (x, y, z) => {
      if (z < sink) return null;
      const xs = x - lean * (z / H) * (z / H);
      const q = inside(xs, y, z);
      if (q && cut) {
        const v = cut.n[0] * xs + cut.n[1] * y + cut.n[2] * z - cut.d;
        if (v > 0) return null;
        // the fresh break: one flat plane, a step paler than the weathered faces
        if (v > -0.45) { q.n = cut.n; q.c = R('stone', z < sink + 1.4 ? 3 : 5); }
        else if (v > -1.3) q.c = R('stone', 1);                          // the dark lip of the break

      }
      if (q && p.wet) { q.s = 0.5; q.g = 0.7; }
      return q;
    });
    // heights were measured from the buried base: bring them back to ground level
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) { b.hf[i] = Math.max(0, b.hf[i] - sink); b.data[i * 4] = Math.round(b.hf[i]); }
    // a cool rim along the upper-left of the silhouette, so even in the dark the stone's shape
    // reads against the ground (the night's fill comes from the north-west)
    const rim = [];
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
      if (!b.covered(x, y) || b.hf[y * b.w + x] < 2) continue;
      if (!b.covered(x, y - 1) || (!b.covered(x - 1, y) && b.covered(x, y - 1) && !b.covered(x - 1, y - 1))) rim.push(x, y);
    }
    for (let j = 0; j < rim.length; j += 2) b.tint(rim[j], rim[j + 1], R('ash', p.dark ? 1 : 2));
    // fire: the way to the fire (ground x, y). The edge of the stone that faces it, one or two
    // pixels deep and only on planes turned toward it, takes the warm of the firelight
    if (p.fire) {
      const [fx, fy] = p.fire, sx = fx, sy = fy * 0.5 - 0.35, sl = Math.hypot(sx, sy) || 1, ux = sx / sl, uy = sy / sl;
      const warm = [];
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
        if (!b.covered(x, y)) continue;
        const o = (y * b.w + x) * 4, nx = (b.data[o + 2] - 128) / 127, ny = (b.data[o + 3] - 128) / 127;
        if (nx * fx + ny * fy < 0.15) continue;                          // only planes turned toward the fire
        const out = (k) => !b.covered(Math.round(x + ux * k), Math.round(y + uy * k));
        if (out(1)) warm.push(x, y, 4); else if (out(2)) warm.push(x, y, 3);
      }
      for (let j = 0; j < warm.length; j += 3) b.tint(warm[j], warm[j + 1], R('umber', warm[j + 2] - (p.dark ? 1 : 0)));
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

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
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- thornbrush -----------------------------------------------------------------------------
// A dark mass first, branches second: stems two pixels thick, a few single-pixel thorn tips,
// nothing paler than slate. In the foreground it is a quiet frame, not a subject.
registerArt({
  id: 'mictlan.thornbrush',
  kind: 'prop',
  sway: 0.3,
  size: { w: 44, h: 36 },
  anchor: { x: 22, y: 32 },
  params: { size: 1, dark: false },
  variants: [{ size: 0 }, { size: 1 }, { size: 1, dark: true }],
  notes: 'Dry thornbrush. Read: a dark tangle in thick strokes, a few thorn tips; a silhouette, not foliage.',
  cast: (p) => ({ dy: -1, rx: 5 + p.size * 4, ry: 2.5, h: 10 + p.size * 6 }),
  bake(p, rng) {
    const b = new PixelBuf(44, 36), cx = 22, cy = 31, base = p.dark ? 1 : 2;
    const grow = (x, y, a, len, w, depth) => {
      const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
      blade(b, x, y, x1, y1, w, Math.max(1, w * 0.7), (X, Y, t, s) => ({ c: R('stone', base + (s < -0.2 && depth < 2 ? 1 : 0)), h: cy - Y + 1, n: [s * 0.5, 0.45] }));
      if (depth < 2 && len > 4) {
        for (let k = 0; k < 2; k++) grow(x + (x1 - x) * rng.range(0.45, 0.9), y + (y1 - y) * rng.range(0.45, 0.9), a + (k ? 1 : -1) * rng.range(0.5, 0.95), len * rng.range(0.5, 0.7), Math.max(1.2, w * 0.75), depth + 1);
      } else if (rng.chance(0.5)) b.put(Math.round(x1), Math.round(y1) - 1, { c: R('stone', base + 2), h: cy - y1 + 2, n: [0, 0.3] });   // a thorn tip
    };
    const stems = 3 + p.size * 2;
    for (let i = 0; i < stems; i++) grow(cx + rng.range(-2.5, 2.5) * (1 + p.size), cy, -Math.PI / 2 + (i - (stems - 1) / 2) * 0.44 + rng.range(-0.12, 0.12), (8 + p.size * 5) * rng.range(0.8, 1.1), 2.4, 0);
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- reeds ------------------------------------------------------------------------------------
// A clump is a few broad blades, not a hatch of lines: each blade two or three pixels wide,
// dark at the foot, one lighter tone toward the tip, and a seed head or two standing over them.
registerArt({
  id: 'mictlan.reeds',
  kind: 'prop',
  sway: 1,
  size: { w: 26, h: 34 },
  anchor: { x: 13, y: 31 },
  params: { tall: false, dry: 0.25, rim: 0, foot: 0 },
  variants: [{ tall: false }, { tall: true }, { tall: true, rim: 1 }, { tall: true, rim: -1 }],
  notes: 'Rushes at the waterline. Read: a dark clump of broad blades fanning from one foot, a seed head or two; a warm edge only where a fire faces it.',
  cast: (p) => ({ dy: -1, rx: 4.5, ry: 2, h: p.tall ? 18 : 11 }),
  bake(p, rng) {
    const b = new PixelBuf(26, 34), cx = 13, cy = 31;
    const n = (p.tall ? 5 : 4) + rng.int(0, 1), H = (p.tall ? 22 : 14) * rng.range(0.85, 1.15);
    const blades = [];
    // dry: the share of blades gone pale; a clump of mostly pale blades reads as a stray post, not a reed
    for (let i = 0; i < n; i++) blades.push({ x: cx + (i - (n - 1) / 2) * 1.7 + rng.range(-0.6, 0.6), lean: (i - (n - 1) / 2) * 2.2 + rng.range(-1.5, 1.5), hh: H * rng.range(0.55, 1), dry: rng.chance(p.dry ?? 0.25), droop: rng.chance(0.3) });
    blades.sort((a, c) => c.hh - a.hh);       // tallest first, shorter blades overlap them
    // rim: which way a fire or torch lies (-1 west, 1 east, 0 none). Only the tallest blade
    // catch it, on their side toward it: a few connected warm edges, not an outline on every blade
    const rimSide = Math.sign(p.rim ?? 0);
    blades.forEach((s, bi) => {
      const ramp = s.dry ? 'bone' : 'reed', rimmed = rimSide !== 0 && bi === 0 && !s.dry;
      curve(b, (t) => [s.x + s.lean * t * t + (s.droop ? Math.sign(s.lean || 1) * 3 * Math.max(0, t - 0.7) * 3 : 0), cy - s.hh * t + (s.droop ? Math.max(0, t - 0.75) * 12 : 0)], 2.8, 1.1,
        (X, Y, t, sd) => {
          // the mass in three greens from a dark foot; the lit edge in warm olive
          const edge = rimmed && t > 0.3 && sd * rimSide > 0.35;
          // foot: the lowest few pixels, by the fire, take its warmth off the clay
          if (p.foot && Y >= cy - 2) return { c: R('umber', 1), h: s.hh * t + 1, n: [sd * 0.5, 0.5], m: 2 };
          return { c: edge ? R('reed', t > 0.55 ? 5 : 4) : R(ramp, t < 0.25 ? 0 : t < 0.62 ? 1 : 2), h: s.hh * t + 1, n: [sd * 0.5, 0.5], m: 2 };
        }, 8);
    });
    // seed heads on thin stalks
    for (let k = 0; k < (p.tall ? 2 : 1); k++) {
      const x = cx + rng.range(-2.5, 2.5), top = cy - H * rng.range(0.95, 1.2);
      blade(b, x, cy - 3, x + rng.range(-1, 1), top + 4, 1, 1, (X, Y, t) => ({ c: R('reed', 1), h: (cy - Y) + 1, n: [0, 0.5], m: 2 }));
      blade(b, x, top, x, top + 4, 2, 2, () => ({ c: R('silt', 2), h: cy - top, n: [0, 0.5], m: 2 }));
    }
    despeckle(b);
    selout(b, dark);
    for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) b.aux[i * 4 + 1] = 2;   // the outline too: foliage
    return b;
  },
});

// ---- dry tufts ---------------------------------------------------------------------------------
// Low dry growth for the top of the shelf and the edges of the path: a few short dark blades.
registerArt({
  id: 'mictlan.tuft',
  kind: 'prop',
  size: { w: 12, h: 12 },
  anchor: { x: 6, y: 10 },
  sway: 0.8,
  params: { size: 0 },
  variants: [{ size: 0 }, { size: 1 }],
  notes: 'A tuft of dry grass. Read: three to five short blades from one root, dark, one paler tip.',
  bake(p, rng) {
    const b = new PixelBuf(12, 12), n = 3 + p.size * 2;
    for (let i = 0; i < n; i++) {
      const lean = (i - (n - 1) / 2) * 1.5 + rng.range(-0.6, 0.6), hh = (4 + p.size * 2) * rng.range(0.7, 1.2), dry = rng.chance(0.35);
      curve(b, (t) => [6 + lean * t * t, 10 - hh * t], 1.6, 1, (X, Y, t) => ({ c: dry ? R('bone', t > 0.7 ? 2 : 1) : R('reed', t > 0.7 ? 2 : 1), h: hh * t + 1, n: [0, 0.5] }), 5);
    }
    despeckle(b);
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
  light: () => ({ dx: 0, dy: -3, z: 24, radius: 124, color: 0xffb066, intensity: 3.3, flicker: 0.14, glow: 0.15, embers: 0.22 }),
  bake(p, rng) {
    const b = new PixelBuf(40, 30), cx = 20, cy = 21;
    // ash bed: one calm warm tone, no speckle (the ground's hearth runs on from it)
    b.ellipse(cx + 1, cy, 10.5, 4.6, { c: R('silt', 5), h: 0.5, n: [0, 0] });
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
    // the front of the ring is gone: the fire is open toward whoever comes to it
    ring.filter((st) => st.y >= 0 && Math.abs(st.x) > 9).forEach(drawStone);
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
  light: () => ({ dx: 0, dy: 0, z: 26, radius: 66, color: 0xffb870, intensity: 1.2, flicker: 0.2, glow: 0.12, embers: 0.06 }),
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
        b.put(x0 + i, y, { c: R('bone', fold > 0.45 ? 3 : fold < -0.5 ? 1 : 2), h: 43 - y, n: [fold * 0.5, 0.5] });
      }
    }
    // cotton tuft and chili-red thread
    b.ellipse(6, 5, 2.4, 2, { c: R('bone', 5), h: 39, n: [0, 0.4] });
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
      if (z > 9.5) return R('umber', 5);
      if (z > 4.4 && z < 5.6) return R('bone', 4);
      return R('umber', z < 1.5 ? 4 : 5);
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
      let c = d > 0.82 ? R('silt', 5) : d > 0.6 ? R('umber', 5) : d > 0.3 ? R('bone', 4) : R('turq', 3);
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
      b.rect(x0, y, w, 2, (x, yy, u, v) => ({ c: R('bone', v < 0.5 ? 1 - (k === 0 ? 1 : 0) : 0), h: 2 + k * 2 - v, n: [0, v < 0.5 ? -0.1 : 0.6] }));
    }
    b.rect(9, 4, 1, 7, { c: R('ember', 3), h: 7, n: [0, 0.3] });
    b.rect(5, 6, 10, 1, { c: R('bone', 2), h: 7, n: [0, 0.2] });
    selout(b, dark);
    return b;
  },
});

// ---- the dog ------------------------------------------------------------------------------------
// Small, furred, tawny, a tuft of loose cotton at its neck (LORE.md). Hand-authored pixel by
// pixel: at this size every pixel is a decision. It sits on the far bank and watches.
const DOG_KEY = (h0) => ({
  o: (x, y) => ({ c: R('umber', 0), h: h0(y), n: [0, 0.5] }),         // line
  d: (x, y) => ({ c: R('umber', 4), h: h0(y), n: [0.3, 0.5] }),       // shaded coat
  t: (x, y) => ({ c: R('umber', 5), h: h0(y), n: [0, 0.5] }),         // coat
  l: (x, y) => ({ c: R('umber', 6), h: h0(y), n: [-0.3, 0.4] }),      // lit coat
  m: (x, y) => ({ c: R('umber', 7), h: h0(y), n: [0, 0.4] }),         // pale muzzle
  w: (x, y) => ({ c: R('bone', 5), h: h0(y), n: [0, 0.4] }),          // cotton
  e: (x, y) => ({ c: R('ember', 7), h: h0(y), e: 0.9, n: [0, 0] }),   // eyes that catch the fire
  n: (x, y) => ({ c: R('void', 0), h: h0(y), n: [0, 0.5] }),          // nose
  s: () => ({ c: R('silt', 0), h: 0, n: [0, 0] }),                    // its shadow on the ground
});
// Sitting in profile, looking down the bank toward the crossing: ears up, a long muzzle, the
// cotton at its throat, back sloping to the haunch, tail curled on the ground behind.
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
  [ '..........o...o.....', '.........oto.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttettmmo.', '.........ottttmmmno.' ],   // watching
  [ '..............o.....', '.........ooo.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttettmmo.', '.........ottttmmmno.' ],   // an ear turns
  [ '..........o...o.....', '.........oto.oto....', '.........otoootto...', '.........ottttttoo..', '.........otttdttmmo.', '.........ottttmmmno.' ],   // blink
];
// On its feet, in profile, tail up: what it does when its master reaches the landing.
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
registerArt({
  id: 'mictlan.dog',
  kind: 'actor',
  size: { w: 22, h: 18 },
  anchor: { x: 10, y: 16 },
  params: { pose: 0 },
  // 0-2: sitting (watching, an ear turned, a blink); 3-4: standing, tail one way then the other
  variants: [{ pose: 0 }, { pose: 1 }, { pose: 2 }, { pose: 3 }, { pose: 4 }],
  notes: 'The dog that waits on the far bank. Read: a small dog in profile, ears up, the white tuft at its neck; it stands when you reach the landing.',
  cast: { dy: -1, rx: 7, ry: 2, h: 11 },
  bake(p) {
    const b = new PixelBuf(22, 18);
    const rows = p.pose >= 3 ? DOG_STAND(DOG_TAILS[(p.pose - 3) % 2]) : [...DOG_HEAD[p.pose % DOG_HEAD.length], ...DOG_BODY];
    grid(b, 1, 17 - rows.length, rows, DOG_KEY((y) => Math.max(0, 16 - y)));
    return b;
  },
});
