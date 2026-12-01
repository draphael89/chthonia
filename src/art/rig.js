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
// Hot-path ray intersections use scalar arithmetic and a shared scratch object to avoid
// per-pixel array allocations during figure casting (3-4x faster bakes, byte-identical output).
const RDx = RD[0], RDy = RD[1], RDz = RD[2];
const _n = [0, 0, 0];
const _hit = { t: 0, n: _n, top: false, r: 0, f: 0, z: 0 };

function hitEllipsoid(rx, ry, rz, s) {
  const ocx = rx - s.c[0], ocy = ry - s.c[1], ocz = rz - s.c[2];
  const a0 = s.ax[0], a1 = s.ax[1], a2 = s.ax[2], r0 = s.r[0], r1 = s.r[1], r2 = s.r[2];
  const px = (ocx * a0[0] + ocy * a0[1] + ocz * a0[2]) / r0;
  const py = (ocx * a1[0] + ocy * a1[1] + ocz * a1[2]) / r1;
  const pz = (ocx * a2[0] + ocy * a2[1] + ocz * a2[2]) / r2;
  const dx = (RDx * a0[0] + RDy * a0[1] + RDz * a0[2]) / r0;
  const dy = (RDx * a1[0] + RDy * a1[1] + RDz * a1[2]) / r1;
  const dz = (RDx * a2[0] + RDy * a2[1] + RDz * a2[2]) / r2;
  const a = dx * dx + dy * dy + dz * dz;
  const b = px * dx + py * dy + pz * dz;
  const c = px * px + py * py + pz * pz - 1;
  const h = b * b - a * c;
  if (h < 0) return null;
  const t = (-b - Math.sqrt(h)) / a;
  if (t < 0) return null;
  const qx = (px + dx * t) / r0, qy = (py + dy * t) / r1, qz = (pz + dz * t) / r2;
  const nx = a0[0] * qx + a1[0] * qy + a2[0] * qz;
  const ny = a0[1] * qx + a1[1] * qy + a2[1] * qz;
  const nz = a0[2] * qx + a1[2] * qy + a2[2] * qz;
  const nl = Math.hypot(nx, ny, nz) || 1;
  _n[0] = nx / nl; _n[1] = ny / nl; _n[2] = nz / nl;
  _hit.t = t; _hit.top = false; _hit.r = 0; _hit.f = 0; _hit.z = 0;
  return _hit;
}

function hitCapsule(rx, ry, rz, s) {
  const ax = s.a[0], ay = s.a[1], az = s.a[2];
  const bx = s.b[0], by = s.b[1], bz = s.b[2];
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const oax = rx - ax, oay = ry - ay, oaz = rz - az;
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * RDx + bay * RDy + baz * RDz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = RDx * oax + RDy * oay + RDz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const rr = s.r * s.r;
  const A = baba - bard * bard;
  let bestT = Infinity, bnx = 0, bny = 0, bnz = 0;
  if (A > 1e-6) {
    const B = baba * rdoa - baoa * bard;
    const C = baba * oaoa - baoa * baoa - rr * baba;
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
      if (y > 0 && y < baba && t >= 0) {
        const u = y / baba;
        const nx = (rx + RDx * t) - (ax + bax * u);
        const ny = (ry + RDy * t) - (ay + bay * u);
        const nz = (rz + RDz * t) - (az + baz * u);
        const nl = Math.hypot(nx, ny, nz) || 1;
        bestT = t; bnx = nx / nl; bny = ny / nl; bnz = nz / nl;
      }
    }
  }
  // end sphere a
  {
    const b = RDx * oax + RDy * oay + RDz * oaz, h = b * b - (oaoa - rr);
    if (h >= 0) {
      const t = -b - Math.sqrt(h);
      if (t >= 0 && t < bestT) {
        const nx = oax + RDx * t, ny = oay + RDy * t, nz = oaz + RDz * t, nl = Math.hypot(nx, ny, nz) || 1;
        bestT = t; bnx = nx / nl; bny = ny / nl; bnz = nz / nl;
      }
    }
  }
  // end sphere b
  {
    const obx = rx - bx, oby = ry - by, obz = rz - bz;
    const b = RDx * obx + RDy * oby + RDz * obz, h = b * b - (obx * obx + oby * oby + obz * obz - rr);
    if (h >= 0) {
      const t = -b - Math.sqrt(h);
      if (t >= 0 && t < bestT) {
        const nx = obx + RDx * t, ny = oby + RDy * t, nz = obz + RDz * t, nl = Math.hypot(nx, ny, nz) || 1;
        bestT = t; bnx = nx / nl; bny = ny / nl; bnz = nz / nl;
      }
    }
  }
  if (bestT === Infinity) return null;
  _n[0] = bnx; _n[1] = bny; _n[2] = bnz;
  _hit.t = bestT; _hit.top = false; _hit.r = 0; _hit.f = 0; _hit.z = 0;
  return _hit;
}

function hitBox(rx, ry, rz, s) {
  const ocx = rx - s.c[0], ocy = ry - s.c[1], ocz = rz - s.c[2];
  let t0 = -Infinity, t1 = Infinity, axis = 0, sign = 1;
  for (let i = 0; i < 3; i++) {
    const ax = s.ax[i], p = ocx * ax[0] + ocy * ax[1] + ocz * ax[2], d = RDx * ax[0] + RDy * ax[1] + RDz * ax[2], hi = s.h[i];
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > hi) return null; continue; }
    let a = (-hi - p) / d, b = (hi - p) / d, sg = -1;
    if (a > b) { const tmp = a; a = b; b = tmp; sg = 1; }
    if (a > t0) { t0 = a; axis = i; sign = sg; }
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  if (t0 < 0) return null;
  const ax = s.ax[axis];
  _n[0] = ax[0] * sign; _n[1] = ax[1] * sign; _n[2] = ax[2] * sign;
  _hit.t = t0; _hit.top = false; _hit.r = 0; _hit.f = 0; _hit.z = 0;
  return _hit;
}

/**
 * A lofted shell (a cloak, a skirt): elliptical slices stacked from z0 to z1. At height z
 * the slice has radii a(z) across and b(z) front-to-back in the given frame, and its centre
 * is shifted by off(z) (world x, y), which is how cloth lags behind a moving body.
 */
function hitLoft(rx, ry, rz, s) {
  const tA = (s.z1 - rz) / RDz, tB = (s.z0 - rz) / RDz;
  const tIn = Math.max(0, Math.min(tA, tB)), tOut = Math.max(tA, tB);
  const cx = s.c[0], cy = s.c[1], R0 = s.R[0], R1 = s.R[1], F0 = s.F[0], F1 = s.F[1];
  for (let t = tIn; t <= tOut; t += 0.22) {
    const px0 = rx + RDx * t, py0 = ry + RDy * t, z = rz + RDz * t;
    const o = s.off ? s.off(z) : null;
    const px = px0 - cx - (o ? o[0] : 0), py = py0 - cy - (o ? o[1] : 0);
    const r = px * R0 + py * R1, f = px * F0 + py * F1;
    const a = s.a(z), b = s.b(z);
    if (a <= 0 || b <= 0) continue;
    if ((r * r) / (a * a) + (f * f) / (b * b) > 1) continue;
    if (t === tIn) {
      _n[0] = 0; _n[1] = 0; _n[2] = 1;
      _hit.t = t; _hit.top = true; _hit.r = r; _hit.f = f; _hit.z = z;
      return _hit;
    }
    let nr = r / (a * a), nf = f / (b * b);
    const nl = Math.hypot(nr, nf) || 1; nr /= nl; nf /= nl;
    const slope = s.a(z + 0.5) - s.a(z - 0.5);
    const nx = R0 * nr + F0 * nf, ny = R1 * nr + F1 * nf, nz = -slope;
    const nlen = Math.hypot(nx, ny, nz) || 1;
    _n[0] = nx / nlen; _n[1] = ny / nlen; _n[2] = nz / nlen;
    _hit.t = t; _hit.top = false; _hit.r = r; _hit.f = f; _hit.z = z;
    return _hit;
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
  const partIds = solids.map((s) => names.indexOf(s.part));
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
  const hitFns = solids.map((s) => HIT[s.kind]);
  const Y0 = 40;
  const bestN = [0, 0, 0], pt = [0, 0, 0], loc = [0, 0, 0], putN = [0, 0];
  const Rt0 = fr.R[0], Rt1 = fr.R[1], F0 = fr.F[0], F1 = fr.F[1];
  const arg = { p: pt, n: bestN, local: loc, r: 0, f: 0, z: 0, top: false };
  const yStart = Math.max(0, Math.floor(by0)), yEnd = Math.min(h - 1, Math.ceil(by1));
  const xStart = Math.max(0, Math.floor(bx0)), xEnd = Math.min(w - 1, Math.ceil(bx1));
  for (let sy = yStart; sy <= yEnd; sy++) {
    const rz = KY * Y0 + (oy - (sy + 0.5));
    for (let sx = xStart; sx <= xEnd; sx++) {
      const rx = sx + 0.5 - ox;
      let bestT = Infinity, whoIdx = -1, bestTop = false, bestR = 0, bestF = 0, bestZ = 0;
      for (let si = 0; si < solids.length; si++) {
        const bb = boxes[si];
        if (sx + 1 < bb[0] || sx > bb[1] || sy + 1 < bb[2] || sy > bb[3]) continue;
        const k = hitFns[si](rx, Y0, rz, solids[si]);
        if (k && k.t < bestT) {
          bestT = k.t; whoIdx = si;
          bestN[0] = k.n[0]; bestN[1] = k.n[1]; bestN[2] = k.n[2];
          bestTop = k.top; bestR = k.r; bestF = k.f; bestZ = k.z;
        }
      }
      if (whoIdx < 0) continue;
      pt[0] = rx + RDx * bestT; pt[1] = Y0 + RDy * bestT; pt[2] = rz + RDz * bestT;
      if (pt[2] < -0.5) continue;
      loc[0] = Rt0 * pt[0] + Rt1 * pt[1]; loc[1] = F0 * pt[0] + F1 * pt[1]; loc[2] = pt[2];
      arg.r = bestR; arg.f = bestF; arg.z = bestZ || pt[2]; arg.top = bestTop;
      const spec = solids[whoIdx].paint(arg);
      if (!spec) continue;
      putN[0] = bestN[0]; putN[1] = bestN[1];
      buf.put(sx, sy, { c: spec.c, h: Math.max(0, pt[2]), n: putN, e: spec.e, s: spec.s, g: spec.g });
      const idx = sy * w + sx;
      part[idx] = partIds[whoIdx]; depth[idx] = bestT; near[idx] = pt[1];
    }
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
