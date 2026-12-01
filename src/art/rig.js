// A small ray-caster for figures. A character is described once, in its own frame (right,
// forward, up), as a handful of solids: ellipsoids, capsules, boxes and one lofted cloak.
// For a facing, the frame is turned and every pixel of the sprite casts one ray from the
// viewer; the nearest solid hit gives that pixel its colour, its exact height and its exact
// normal. One description gives all eight facings and every pose, lit correctly by any fire.
//
// The cast is only the under-drawing. cleanup() then does what a pixel artist does over a
// 3D render: removes stray pixels, draws the line between overlapping parts, and outlines
// the silhouette in each part's own dark.

import { PixelBuf } from '../engine/pixelbuf.js';
import { KY } from './paintkit.js';

export const FACINGS = 8;   // 0 = south (toward the viewer), then counter-clockwise on screen: 2 = east, 4 = north, 6 = west

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const V = { dot, sub, add, mul, len, unit, cross };

/** the view ray's direction: from the viewer (south and above) into the scene */
const RD = unit([0, -1, -KY]);

/**
 * The frame for a facing. local (right, forward, up) -> world (x east, y south, z up).
 * @param {number} facing 0..7, or any angle in eighths of a turn
 */
export function frameFor(facing) {
  const a = facing * (Math.PI / 4);
  const F = [Math.sin(a), Math.cos(a), 0], Rt = [-F[1], F[0], 0];
  return {
    F, R: Rt,
    /** local point -> world point */
    w: (p) => [Rt[0] * p[0] + F[0] * p[1], Rt[1] * p[0] + F[1] * p[1], p[2]],
    /** world direction -> local */
    l: (v) => [Rt[0] * v[0] + Rt[1] * v[1], F[0] * v[0] + F[1] * v[1], v[2]],
  };
}

// ---- solids: each returns { t, n } for the first hit along the ray, or null -------------

function hitEllipsoid(ro, s) {
  // s: c (centre, world), ax (three unit axes, world), r (three radii)
  const oc = sub(ro, s.c);
  const p = [dot(oc, s.ax[0]) / s.r[0], dot(oc, s.ax[1]) / s.r[1], dot(oc, s.ax[2]) / s.r[2]];
  const d = [dot(RD, s.ax[0]) / s.r[0], dot(RD, s.ax[1]) / s.r[1], dot(RD, s.ax[2]) / s.r[2]];
  const a = dot(d, d), b = dot(p, d), c = dot(p, p) - 1, h = b * b - a * c;
  if (h < 0) return null;
  const t = (-b - Math.sqrt(h)) / a;
  if (t < 0) return null;
  const q = add(p, mul(d, t));
  const n = unit(add(add(mul(s.ax[0], q[0] / s.r[0]), mul(s.ax[1], q[1] / s.r[1])), mul(s.ax[2], q[2] / s.r[2])));
  return { t, n };
}

function hitSphere(ro, c, r) {
  const oc = sub(ro, c), b = dot(RD, oc), cc = dot(oc, oc) - r * r, h = b * b - cc;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h);
  return t < 0 ? null : { t, n: unit(sub(add(ro, mul(RD, t)), c)) };
}

function hitCapsule(ro, s) {
  // s: a, b (ends, world), r
  const ba = sub(s.b, s.a), oa = sub(ro, s.a);
  const baba = dot(ba, ba), bard = dot(ba, RD), baoa = dot(ba, oa), rdoa = dot(RD, oa), oaoa = dot(oa, oa);
  const A = baba - bard * bard;
  let best = null;
  if (A > 1e-6) {
    const B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - s.r * s.r * baba, h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
      if (y > 0 && y < baba && t >= 0) {
        const pos = add(ro, mul(RD, t)), on = add(s.a, mul(ba, y / baba));
        best = { t, n: unit(sub(pos, on)) };
      }
    }
  }
  for (const end of [s.a, s.b]) { const k = hitSphere(ro, end, s.r); if (k && (!best || k.t < best.t)) best = k; }
  return best;
}

function hitBox(ro, s) {
  // s: c (centre), ax (three unit axes), h (three half sizes)
  const oc = sub(ro, s.c);
  let t0 = -Infinity, t1 = Infinity, axis = 0, sign = 1;
  for (let i = 0; i < 3; i++) {
    const p = dot(oc, s.ax[i]), d = dot(RD, s.ax[i]);
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > s.h[i]) return null; continue; }
    let a = (-s.h[i] - p) / d, b = (s.h[i] - p) / d, sg = -1;
    if (a > b) { const tmp = a; a = b; b = tmp; sg = 1; }
    if (a > t0) { t0 = a; axis = i; sign = sg; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (t0 < 0) return null;
  return { t: t0, n: mul(s.ax[axis], sign) };
}

/**
 * A lofted shell (a cloak, a skirt): elliptical slices stacked from z0 to z1. At height z
 * the slice has radii a(z) across and b(z) front-to-back in the given frame, and its centre
 * is shifted by off(z) (world x, y), which is how cloth lags behind a moving body.
 */
function hitLoft(ro, s) {
  // march only through the slab z0..z1
  const tA = (s.z1 - ro[2]) / RD[2], tB = (s.z0 - ro[2]) / RD[2];
  const tIn = Math.max(0, Math.min(tA, tB)), tOut = Math.max(tA, tB);
  for (let t = tIn; t <= tOut; t += 0.22) {
    const p = add(ro, mul(RD, t)), z = p[2];
    const o = s.off ? s.off(z) : [0, 0];
    const px = p[0] - s.c[0] - o[0], py = p[1] - s.c[1] - o[1];
    const r = px * s.R[0] + py * s.R[1], f = px * s.F[0] + py * s.F[1];
    const a = s.a(z), b = s.b(z);
    if (a <= 0 || b <= 0) continue;
    if ((r / a) ** 2 + (f / b) ** 2 > 1) continue;
    if (t === tIn) return { t, n: [0, 0, 1], top: true, r, f, z };          // entered through the top
    let nr = r / (a * a), nf = f / (b * b);
    const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
    const slope = (s.a(z + 0.5) - s.a(z - 0.5));                              // flares outward as it falls -> leans up
    return { t, n: unit([s.R[0] * nr + s.F[0] * nf, s.R[1] * nr + s.F[1] * nf, -slope]), r, f, z };
  }
  return null;
}

const HIT = { ellipsoid: hitEllipsoid, capsule: hitCapsule, box: hitBox, loft: hitLoft };

/**
 * @typedef {Object} Solid
 * @property {'ellipsoid' | 'capsule' | 'box' | 'loft'} kind
 * @property {string} part   name; cleanup draws a line where two parts overlap
 * @property {(hit: { p: number[], n: number[], local: number[], r?: number, f?: number, z?: number, top?: boolean }) => { c: number, e?: number, s?: number, g?: number }} paint
 */

/**
 * Cast solids into a buffer. Solids are in world axes relative to the figure's ground point.
 * @param {number} w @param {number} h @param {number} ox @param {number} oy anchor (feet) in the buffer
 * @param {Solid[]} solids @param {ReturnType<typeof frameFor>} fr
 */
export function castFigure(w, h, ox, oy, solids, fr) {
  const buf = new PixelBuf(w, h);
  const part = new Int16Array(w * h).fill(-1), depth = new Float32Array(w * h);
  /** how near each pixel's surface is to the viewer (world y: larger is nearer); -Infinity where empty */
  const near = new Float32Array(w * h).fill(-Infinity);
  const names = [...new Set(solids.map((s) => s.part))];
  // each solid's box on screen, so a pixel only tests the few solids that could cover it
  const ball = (c, r) => [ox + c[0] - r - 1, ox + c[0] + r + 1, oy + c[1] * KY - c[2] - r * 1.5 - 1, oy + c[1] * KY - c[2] + r * 1.5 + 1];
  const boxes = solids.map((s) => {
    if (s.kind === 'capsule') { const a = ball(s.a, s.r), b = ball(s.b, s.r); return [Math.min(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3])]; }
    if (s.kind === 'ellipsoid') return ball(s.c, Math.max(s.r[0], s.r[1], s.r[2]));
    if (s.kind === 'box') return ball(s.c, Math.hypot(s.h[0], s.h[1], s.h[2]));
    let R = 0, O = 0;
    for (const z of [s.z0, (s.z0 + s.z1) / 2, s.z1]) { R = Math.max(R, s.a(z), s.b(z)); const o = s.off ? s.off(z) : [0, 0]; O = Math.max(O, Math.hypot(o[0], o[1])); }
    R += O + 1;
    return [ox + s.c[0] - R, ox + s.c[0] + R, oy + (s.c[1] - R) * KY - s.z1 - 1, oy + (s.c[1] + R) * KY - s.z0 + 1];
  });
  let bx0 = w, bx1 = 0, by0 = h, by1 = 0;
  for (const b of boxes) { bx0 = Math.min(bx0, b[0]); bx1 = Math.max(bx1, b[1]); by0 = Math.min(by0, b[2]); by1 = Math.max(by1, b[3]); }
  for (let sy = Math.max(0, Math.floor(by0)); sy <= Math.min(h - 1, Math.ceil(by1)); sy++) for (let sx = Math.max(0, Math.floor(bx0)); sx <= Math.min(w - 1, Math.ceil(bx1)); sx++) {
    // the ray through this pixel: start well in front of the figure
    const Y0 = 40, ro = [sx + 0.5 - ox, Y0, KY * Y0 + (oy - (sy + 0.5))];
    let best = null, who = null;
    for (let si = 0; si < solids.length; si++) {
      const bb = boxes[si];
      if (sx + 1 < bb[0] || sx > bb[1] || sy + 1 < bb[2] || sy > bb[3]) continue;
      const s = solids[si];
      const k = HIT[s.kind](ro, s);
      if (k && (!best || k.t < best.t)) { best = k; who = s; }
    }
    if (!best) continue;
    const p = add(ro, mul(RD, best.t));
    if (p[2] < -0.5) continue;
    const spec = who.paint({ p, n: best.n, local: fr.l(p), r: best.r, f: best.f, z: best.z ?? p[2], top: best.top });
    if (!spec) continue;
    buf.put(sx, sy, { c: spec.c, h: Math.max(0, p[2]), n: [best.n[0], best.n[1]], e: spec.e, s: spec.s, g: spec.g });
    part[sy * w + sx] = names.indexOf(who.part); depth[sy * w + sx] = best.t; near[sy * w + sx] = p[1];
  }
  return { buf, part, depth, near, names, ox, oy };
}

/**
 * Where a stroke's points land on screen (buffer pixels, with the anchor at ox, oy). A
 * foreshortened two-point stroke still has to read, so it is stretched to `minLen` on screen.
 * The hero's blade and the swing's smear both place themselves with this, so they meet.
 * @param {number[][]} pts world points @param {number} ox @param {number} oy @param {number} [minLen]
 */
export function strokeScreen(pts, ox, oy, minLen) {
  const scr = pts.map((p) => [ox + p[0], oy + p[1] * KY - p[2]]);
  if (minLen && pts.length === 2) {
    let dx = scr[1][0] - scr[0][0], dy = scr[1][1] - scr[0][1], l = Math.hypot(dx, dy);
    if (l < 0.5) { dx = -0.7; dy = -0.7; l = 1; }
    if (l < minLen) scr[1] = [scr[0][0] + (dx / l) * minLen, scr[0][1] + (dy / l) * minLen];
  }
  return scr;
}

/**
 * Draw a line of clean pixels through 3D points, over a cast figure: the stroke a pixel
 * artist inks by hand where a ray-cast would leave a ragged sliver (a blade, a ribbon).
 * One pixel per step along the line (no doubled corners), `width` 1 or 2, tapering to a
 * single pixel at the far end; hidden wherever the figure is nearer the viewer.
 * @param {ReturnType<typeof castFigure>} cast
 * @param {number[][]} pts world points, in order
 * @param {{ width?: number, taper?: number, minLen?: number, name: string,
 *   paint: (u: number, second: boolean) => { c: number, e?: number, s?: number, g?: number, n?: number[] } }} o
 *   paint gets u in 0..1 along the whole stroke and whether this is the second (inner) row
 */
export function inkStroke(cast, pts, o) {
  const { buf, part, depth, near, names, ox, oy } = cast, w = buf.w;
  let id = names.indexOf(o.name); if (id < 0) { names.push(o.name); id = names.length - 1; }
  const scr = strokeScreen(pts, ox, oy, o.minLen);
  const total = scr.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - scr[i][0], q[1] - scr[i][1]), 0) || 1;
  let run = 0;
  const cells = [];   // [x, y, u, worldY, height]
  for (let k = 0; k + 1 < scr.length; k++) {
    const x0 = Math.floor(scr[k][0]), y0 = Math.floor(scr[k][1]), x1 = Math.floor(scr[k + 1][0]), y1 = Math.floor(scr[k + 1][1]);
    const seg = Math.hypot(scr[k + 1][0] - scr[k][0], scr[k + 1][1] - scr[k][1]);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, n = Math.max(dx, -dy) || 1;
    let err = dx + dy, x = x0, y = y0;
    for (let i = 0; ; i++) {
      const t = i / n, P = [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, pts[k][2] + (pts[k + 1][2] - pts[k][2]) * t];
      if (!(k > 0 && i === 0)) cells.push([x, y, (run + seg * t) / total, P[1], Math.max(0, P[2]), dx >= -dy]);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
    run += seg;
  }
  const put = (x, y, u, wy, hgt, second) => {
    if (!buf.inside(x, y)) return;
    const i = y * w + x;
    if (near[i] > wy + 0.4) return;                                   // the figure is in front here
    const s = o.paint(u, second, buf.covered(x, y));    // `over`: this pixel crosses the figure
    buf.put(x, y, { c: s.c, h: hgt, n: s.n ?? [0, 0.4], e: s.e, s: s.s, g: s.g });
    part[i] = id; near[i] = wy; depth[i] = -wy;
  };
  const taper = o.taper ?? 0.8;
  for (const [x, y, u, wy, hgt, flat] of cells) {
    if ((o.width ?? 1) > 1 && u < taper) put(flat ? x : x + 1, flat ? y + 1 : y, u, wy, hgt, true);
    put(x, y, u, wy, hgt, false);
  }
}

/**
 * The cleanup pass over a cast figure.
 *  1. stray pixels: a pixel whose colour matches none of its 8 neighbours takes its
 *     commonest neighbour's colour (it keeps its own height and normal)
 *  2. inner lines: where a nearer part overlaps a farther one, the farther part's edge pixel
 *     goes one tone darker, so an arm reads across a body without a black line
 *  3. the silhouette is outlined in each edge pixel's own darkest tone
 * @param {ReturnType<typeof castFigure>} cast
 * @param {{ darker: (c: number) => number, darkest: (c: number) => number, keep?: (x: number, y: number) => boolean, bare?: string[] }} o
 *   bare: parts that get no silhouette line (a blade inked with its own dark edge)
 */
export function cleanup(cast, o) {
  const { buf, part, depth } = cast, { w, h } = buf;
  const col = (x, y) => (buf.covered(x, y) ? (buf.color[(y * w + x) * 4] << 16) | (buf.color[(y * w + x) * 4 + 1] << 8) | buf.color[(y * w + x) * 4 + 2] : -1);
  // 1. strays (two passes: fixing one can expose another)
  for (let pass = 0; pass < 2; pass++) {
    const fix = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = col(x, y);
      if (c < 0 || (o.keep && o.keep(x, y)) || buf.data[(y * w + x) * 4 + 1] > 100) continue;
      const count = new Map(); let same = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const k = col(x + dx, y + dy);
        if (k < 0) continue;
        n++; if (k === c) same++; else count.set(k, (count.get(k) ?? 0) + 1);
      }
      if (same === 0 && n >= 3) { const [k] = [...count.entries()].sort((a, b) => b[1] - a[1])[0]; fix.push(x, y, k); }
    }
    for (let i = 0; i < fix.length; i += 3) buf.tint(fix[i], fix[i + 1], fix[i + 2]);
  }
  // 2. inner lines
  const line = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (part[i] < 0 || buf.data[i * 4 + 1] > 100) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (y + dy) * w + x + dx;
      if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h || part[j] < 0 || part[j] === part[i]) continue;
      if (cast.near[i] < cast.near[j] - 1.1) { line.push(x, y); break; }   // this pixel is the farther one
    }
  }
  for (let i = 0; i < line.length; i += 2) buf.tint(line[i], line[i + 1], o.darker(col(line[i], line[i + 1])));
  // 3. silhouette
  const edge = [], bare = new Set((o.bare ?? []).map((n) => cast.names.indexOf(n)).filter((i) => i >= 0));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (buf.covered(x, y)) continue;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      if (!buf.covered(x + dx, y + dy)) continue;
      const s = buf.get(x + dx, y + dy);
      if (s.e > 0.4 || bare.has(part[(y + dy) * w + x + dx])) continue;
      edge.push([x, y, { c: o.darkest(s.c), h: s.h, n: s.n }]);
      break;
    }
  }
  for (const [x, y, s] of edge) buf.put(x, y, s);
  return buf;
}

/** two-bone IK in a plane: the joint between `a` and `c`, bent toward `pole` */
export function elbow(a, c, l1, l2, pole) {
  const ac = sub(c, a), d = Math.min(len(ac), l1 + l2 - 0.01) || 0.01, dir = unit(ac);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  // the bend direction: the pole, made perpendicular to the limb
  const pl = unit(sub(pole, mul(dir, dot(pole, dir))));
  return add(add(a, mul(dir, x)), mul(pl, hh));
}
