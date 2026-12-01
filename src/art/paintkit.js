// Painting tools shared by the pieces. Three ways to make a shape, each for what it is best at:
//   sculpt()   ray-casts a small 3D solid from the game's three-quarter view, so a rock or a
//              jar gets exact height and exact facet normals from one description
//   strokes    tapered blades and thick lines, for leaves, sticks, cloth edges
//   grid()     a hand-authored pixel grid (one character per pixel) for small iconic things
//              where every pixel is a decision: a face, a dog, a flame core
// Everything writes palette colours plus height, normal, emissive and specular.

import { PixelBuf } from '../engine/pixelbuf.js';
import { RAMPS } from '../engine/palette.js';

/** vertical squash of the ground under a volume: how much of its depth shows */
export const KY = 0.5;

/** a ramp colour by index, clamped */
export const R = (name, i) => { const r = RAMPS[name]; return r[Math.max(0, Math.min(r.length - 1, Math.round(i)))]; };

/**
 * Ray-cast a solid into `buf`. The solid lives in its own frame: x right, y toward the
 * viewer (south), z up, origin on the ground at the anchor (ox, oy). `inside(x, y, z)` returns
 * null outside, or the surface spec { c, n: [nx, ny, nz], e?, s?, g? } for that point; the
 * first point hit from the viewer's side is drawn, so overhangs and undercuts are right.
 * @param {PixelBuf} buf
 * @param {{ ox: number, oy: number, x0: number, x1: number, y0: number, y1: number, z1: number, step?: number, ky?: number }} o bounds of the solid
 * @param {(x: number, y: number, z: number) => (null | { c: number, n: number[], e?: number, s?: number, g?: number })} inside
 */
export function sculpt(buf, o, inside) {
  const ky = o.ky ?? KY, step = o.step ?? 0.25;
  const sx0 = Math.max(0, Math.floor(o.ox + o.x0)), sx1 = Math.min(buf.w - 1, Math.ceil(o.ox + o.x1));
  const sy0 = Math.max(0, Math.floor(o.oy + o.y0 * ky - o.z1)), sy1 = Math.min(buf.h - 1, Math.ceil(o.oy + o.y1 * ky));
  for (let sy = sy0; sy <= sy1; sy++) for (let sx = sx0; sx <= sx1; sx++) {
    const x = sx + 0.5 - o.ox, zoff = o.oy - (sy + 0.5);
    for (let y = o.y1; y >= o.y0; y -= step) {
      const z = ky * y + zoff;
      if (z < 0) break;            // further back only goes lower
      if (z > o.z1) continue;
      const q = inside(x, y, z);
      if (!q) continue;
      const n = q.n, l = Math.hypot(n[0], n[1], n[2]) || 1;
      buf.put(sx, sy, { c: q.c, h: z, n: [n[0] / l, n[1] / l], e: q.e, s: q.s, g: q.g });
      break;
    }
  }
}

/**
 * A rock as planes cut from a dome: crisp facets, each with one normal, the way a pixel
 * artist blocks a stone into planes. Returns the `inside` function for sculpt().
 * @param {{ rx: number, ry: number, h: number, facets?: number }} o footprint radii and height
 * @param {ReturnType<import('../engine/rng.js').createRng>} rng
 * @param {(facet: number, x: number, y: number, z: number, n: number[]) => number} colour
 */
export function rock(o, rng, colour) {
  const planes = [];
  const nF = o.facets ?? 7;
  // a broad top, a ring of steep sides, and a ring of shoulders between them: a boulder,
  // not a pyramid
  planes.push({ n: norm([rng.range(-0.34, 0.34), rng.range(-0.2, 0.3), 1]), d: o.h * rng.range(0.82, 1) });
  const off = rng.range(0, Math.PI * 2);
  for (let i = 0; i < nF; i++) {
    const a = off + (i / nF) * Math.PI * 2 + rng.range(-0.22, 0.22);
    const ca = Math.cos(a), sa = Math.sin(a);
    const edge = 1 / Math.hypot(ca / o.rx, sa / o.ry) * rng.range(0.84, 1);     // footprint radius this way
    const side = norm([ca, sa, rng.range(0.08, 0.34)]);
    planes.push({ n: side, d: (side[0] * ca + side[1] * sa) * edge });
    if (i % 2 === 0 || nF < 7) {
      // a shoulder passes through a point just inside the edge, most of the way up
      const sh = norm([ca * rng.range(0.75, 1), sa * rng.range(0.75, 1), rng.range(0.8, 1.3)]);
      const ke = rng.range(0.84, 0.96), kh = rng.range(0.55, 0.78);
      planes.push({ n: sh, d: (sh[0] * ca + sh[1] * sa) * edge * ke + sh[2] * o.h * kh });
    }
  }
  return (x, y, z) => {
    let worst = -Infinity, k = -1;
    for (let i = 0; i < planes.length; i++) {
      const p = planes[i], v = p.n[0] * x + p.n[1] * y + p.n[2] * z - p.d;
      if (v > worst) { worst = v; k = i; }
    }
    if (worst > 0) return null;
    return { c: colour(k, x, y, z, planes[k].n), n: planes[k].n };
  };
}

/** a solid of revolution around the z axis: radius as a function of height */
export function lathe(radius, zTop, colour) {
  return (x, y, z) => {
    if (z > zTop) return null;
    const r = radius(z);
    if (r <= 0) return null;
    const d2 = x * x + y * y;
    if (d2 > r * r) return null;
    const d = Math.sqrt(d2) || 1e-6, slope = (radius(z + 0.5) - radius(z - 0.5));
    const top = z > zTop - 0.6 && d < r - 0.6;
    const n = top ? [0, 0, 1] : [x / d, y / d, -slope];
    return { c: colour(x, y, z, d / r), n };
  };
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * A tapered stroke from (x0, y0) to (x1, y1): width w0 at the start, w1 at the end.
 * paint(x, y, t, s) gets t in 0..1 along the stroke and s in -1..1 across it.
 */
export function blade(buf, x0, y0, x1, y1, w0, w1, paint) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  const pad = Math.max(w0, w1) / 2 + 1;
  const minX = Math.floor(Math.min(x0, x1) - pad), maxX = Math.ceil(Math.max(x0, x1) + pad);
  const minY = Math.floor(Math.min(y0, y1) - pad), maxY = Math.ceil(Math.max(y0, y1) + pad);
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = x + 0.5 - x0, py = y + 0.5 - y0;
    const t = (px * ux + py * uy) / len;
    if (t < 0 || t > 1) continue;
    const s = (px * -uy + py * ux), half = (w0 + (w1 - w0) * t) / 2;
    if (Math.abs(s) > Math.max(0.5, half)) continue;
    const spec = paint(x, y, t, half > 0 ? s / Math.max(0.5, half) : 0);
    if (spec) buf.put(x, y, spec);
  }
}

/**
 * A stroke along a curve: `at(t)` gives [x, y] for t in 0..1; width tapers w0 -> w1.
 * Drawn as short blades so the curve stays one clean line of clusters.
 */
export function curve(buf, at, w0, w1, paint, n = 12) {
  let [px, py] = at(0);
  for (let i = 1; i <= n; i++) {
    const t0 = (i - 1) / n, t1 = i / n, [x, y] = at(t1);
    blade(buf, px, py, x, y, w0 + (w1 - w0) * t0, w0 + (w1 - w0) * t1, (X, Y, t, s) => paint(X, Y, t0 + (t1 - t0) * t, s));
    px = x; py = y;
  }
}

/**
 * Stamp a hand-authored pixel grid. Each row is a string, one character per pixel; `key` maps
 * characters to specs or to functions of (x, y, row, col). '.' and ' ' are empty.
 * @param {PixelBuf} buf @param {number} x0 @param {number} y0 @param {string[]} rows
 * @param {Record<string, any>} key @param {{ flip?: boolean }} [o]
 */
export function grid(buf, x0, y0, rows, key, o = {}) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[o.flip ? row.length - 1 - c : c];
      if (ch === '.' || ch === ' ') continue;
      const k = key[ch];
      if (k === undefined) throw new Error(`grid: no key for '${ch}'`);
      const spec = typeof k === 'function' ? k(x0 + c, y0 + r, r, c) : k;
      if (spec) buf.put(x0 + c, y0 + r, spec);
    }
  }
}

/**
 * Clear crumbs: a covered pixel whose colour and normal match none of its eight covered
 * neighbours takes those of the side neighbour most of the others share. Strokes that cross
 * leave such single pixels, and under light each one becomes a stray dot.
 * @param {PixelBuf} buf
 */
export function despeckle(buf) {
  const key = (x, y) => { const o = (y * buf.w + x) * 4; return ((buf.color[o] << 16) | (buf.color[o + 1] << 8) | buf.color[o + 2]) * 4099 + buf.data[o + 2] * 257 + buf.data[o + 3]; };
  const fixes = [];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y)) continue;
    const k = key(x, y), count = new Map();
    let alone = true, any = false;
    for (let dy = -1; dy <= 1 && alone; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !buf.covered(x + dx, y + dy)) continue;
      any = true;
      const kk = key(x + dx, y + dy);
      if (kk === k) { alone = false; break; }
      if (dx === 0 || dy === 0) { const c = count.get(kk); count.set(kk, c ? [c[0] + 1, c[1], c[2]] : [1, x + dx, y + dy]); }
    }
    if (!alone || !any || !count.size) continue;
    const [, sx, sy] = [...count.values()].sort((p, q) => q[0] - p[0])[0];
    fixes.push([x, y, sx, sy]);
  }
  for (const [x, y, sx, sy] of fixes) {
    const o = (y * buf.w + x) * 4, so = (sy * buf.w + sx) * 4;
    for (let c = 0; c < 3; c++) buf.color[o + c] = buf.color[so + c];
    buf.data[o + 2] = buf.data[so + 2]; buf.data[o + 3] = buf.data[so + 3];
  }
}

/**
 * Outline the silhouette in each edge pixel's own darkest tone instead of one black: the
 * line belongs to the thing it bounds. `dark(c)` maps a neighbour's colour to its line colour.
 * @param {PixelBuf} buf @param {(c: number) => number} dark @param {{ sides?: string }} [o]
 */
export function selout(buf, dark, o = {}) {
  const sides = o.sides ?? 'tblr', add = [];
  const N = [['b', 0, -1], ['t', 0, 1], ['r', -1, 0], ['l', 1, 0]];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (buf.covered(x, y)) continue;
    for (const [side, dx, dy] of N) {
      if (!sides.includes(side) || !buf.covered(x + dx, y + dy)) continue;
      const s = buf.get(x + dx, y + dy);
      if (s.e > 0.5) continue;                       // flames and glows keep a soft edge
      add.push([x, y, { c: dark(s.c), h: s.h, n: s.n ?? undefined, s: 0 }]);
      break;
    }
  }
  for (const [x, y, s] of add) buf.put(x, y, s);
}

/** for selout(): the darkest step of whichever ramp a colour belongs to (or `fallback`) */
export function darkestOf(fallback, lift = 0) {
  const map = new Map();
  for (const r of Object.values(RAMPS)) for (const c of r) map.set(c, r[Math.min(lift, r.length - 1)]);
  return (c) => map.get(c) ?? fallback;
}

/** a new buffer the same size with every covered pixel moved by (dx, dy) */
export function shifted(src, dx, dy) {
  const b = new PixelBuf(src.w, src.h);
  b.blit(src, dx, dy);
  return b;
}
