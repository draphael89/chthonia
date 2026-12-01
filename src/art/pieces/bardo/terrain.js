// The Bardo's ground and its distances, painted in three buffers.
//
//   paintSky()     the far distance: the pale light that stands in the north with no source
//                  (docs/LORE.md), as layers of haze that darken toward the south; a broken
//                  viaduct and spires far off in it; stars only where it is darkest. Flat tones
//                  with cut edges. Drawn unlit (MATERIAL.sky), moved at half the camera's pace.
//   paintFar()     nearer than that: broken-off pieces of other terraces hanging in the air, each
//                  with what was left standing on it. Moved at three quarters of the camera's pace.
//   paintBardo()   the terraces: dressed stone with a bevel on every slab, paler toward the north
//                  and darker toward the south, the warm pools of the fire and the lanterns, a
//                  brass kerb round the hearth, two woven runners, the parapet, open where a
//                  bridge comes in, the stair down, and under every south-facing edge a rock face.
//
// The method is Emberwick's, studied and not copied (docs/DECISIONS.md D-03): one hue family for
// the place; depth in layers that move at their own pace and pale with distance; light in a few
// flat steps whose edges are pushed about by slow noise, never a smooth ring; and the colours
// that light makes on the stone kept as a ramp of their own (`mauve`), so every lit pixel is a
// colour someone chose. Here the pools are painted into the ground and not cast by the renderer:
// the joints stay dark through them and the bevels stay crisp. DOM-free and deterministic.

import { PixelBuf, MATERIAL } from '../../../engine/pixelbuf.js';
import { rand01, vnoise } from '../../../engine/rng.js';
import { R, KY } from '../../paintkit.js';
import { FACE, UNDER, groundAt, terraceDist, bridgeDist } from '../../../world/bardo.js';

const D = (i) => R('dusk', i), M = (i) => R('mauve', i);
/** the far distance's buffer: big enough for the camera's whole travel at half pace */
export const SKY_W = 768, SKY_H = 432, SKY_PACE = 0.5;
/** the nearer distance's buffer, for three quarters of the camera's travel */
export const FAR_W = 960, FAR_H = 540, FAR_PACE = 0.75;
const sky = (c) => ({ c, h: 0, n: [0, 0], m: MATERIAL.sky });

/**
 * The far distance. Twelve layers from the north (top) to the south, the palest two the light
 * itself. The layers lie on a great shallow dome, so the light is deepest overhead and thins to
 * either side. Each layer's upper edge is a long slow swell; thin lenses of haze lie along it.
 * @param {number} seed
 */
export function paintSky(seed) {
  const b = new PixelBuf(SKY_W, SKY_H);
  const tones = [R('haze', 1), R('haze', 0), D(7), D(6), D(5), D(4), D(3), D(2), D(1), D(0), R('indigo', 0), R('void', 0)];
  const base = [38, 106, 122, 138, 156, 178, 204, 234, 268, 308, 356], DOME = 1100;
  const depth = (x, y) => Math.hypot(x + 0.5 - SKY_W / 2, y + 0.5 + DOME) - DOME;
  const edge = base.map((s0, i) => {
    const top = new Float32Array(SKY_W);
    for (let x = 0; x < SKY_W; x++) top[x] = s0 + (vnoise(seed ^ (0x51 + i * 977), x, 0, 150) - 0.5) * (9 + i) + (vnoise(seed ^ (0x52 + i * 977), x, 0, 41) - 0.5) * (4 + i * 0.4);
    return top;
  });
  const bandAt = (x, y) => { const s = depth(x, y); let k = 0; while (k < edge.length && s >= edge[k][x]) k++; return k; };
  // lenses: of a layer's own tone lying in the paler layer above its edge, or of the paler tone lying in it
  const lenses = tones.map(() => []);
  for (let i = 0; i < base.length; i++) for (let k = 0; k < 10; k++) {
    const above = rand01(seed ^ 0x77, i, k * 3) < 0.6, off = rand01(seed ^ 0x77, i, k * 3 + 2);
    lenses[above ? i : i + 1].push({ tone: above ? i + 1 : i, x: rand01(seed ^ 0x77, i, k * 3 + 1) * SKY_W, s: base[i] + (above ? -(3 + off * 9) : 5 + off * 8), len: 28 + rand01(seed ^ 0x78, i, k) * 74, th: 0.9 + rand01(seed ^ 0x79, i, k) * 1.4 });
  }
  for (let x = 0; x < SKY_W; x++) for (let y = 0; y < SKY_H; y++) {
    const s = depth(x, y); let band = 0; while (band < edge.length && s >= edge[band][x]) band++;
    let tone = band;
    for (const l of lenses[band]) { const u = (2 * (x + 0.5 - l.x)) / l.len; if (Math.abs(u) < 1 && Math.abs(s - l.s) < l.th * (1 - u * u)) { tone = l.tone; break; } }
    b.put(x, y, sky(tones[tone]));
  }
  // What stands far off is drawn two layers darker than the haze behind its top, its upper and west
  // edges a layer paler, and it is lost where the haze is as dark as it is: the haze hides its foot.
  const standing = (x0, y0, x1, y1, refX, refY, inside) => {
    const at = bandAt(refX, refY), deep = at < 5 ? 2 : 1;
    const body = tones[Math.min(11, at + deep)], lit = tones[Math.min(11, at + deep - 1)], dark = tones[Math.min(11, at + deep + 1)];
    for (let y = Math.max(0, y0); y <= Math.min(SKY_H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(SKY_W - 1, x1); x++) {
      const k = inside(x, y);
      if (!k || bandAt(x, y) >= at + deep) continue;
      b.put(x, y, sky(k === 2 ? lit : k === 3 ? dark : body));
    }
  };
  // a viaduct that once carried a way across the north: round arches on tall piers, broken in two places
  const V = { x0: 150, x1: 452, y: 119, pitch: 30, pier: 6, deck: 4, gaps: [[318, 366], [452, 999]] };
  standing(V.x0, V.y, V.x1, V.y + 60, 300, V.y, (x, y) => {
    let brk = 99; for (const [g0, g1] of V.gaps) { if (x > g0 && x < g1) return 0; brk = Math.min(brk, Math.abs(x - g0), Math.abs(x - g1)); }
    const rel = y - V.y, u = (x - V.x0) % V.pitch;
    if (rel < V.deck) return rel < (brk < 3 ? 2 : 0) ? 0 : rel === (brk < 3 ? 2 : 0) ? 2 : 1;   // the deck, stepped down at a broken end
    if (brk < 7 && u >= V.pier) return 0;                                                       // the arch has fallen with it
    if (u < V.pier) return u === 0 ? 2 : u === V.pier - 1 ? 3 : 1;
    const r = (V.pitch - V.pier) / 2, c = V.pier + r, rise = r - Math.sqrt(Math.max(0, r * r - (u - c) * (u - c)));
    return rel - V.deck < rise ? 1 : 0;
  });
  standing(338, V.y + 9, 343, V.y + 60, 340, V.y + 9, (x, y) => (y - V.y - 9 < (x - 338) % 3 ? 0 : x === 338 ? 2 : x === 343 ? 3 : 1));   // one pier still stands in the gap
  b.put(340, V.y + 7, sky(R('amber', 3))); b.put(341, V.y + 7, sky(R('amber', 2)));   // and someone keeps a light on it
  // broken spires, each with one shoulder higher than the other; a window still lit in some
  for (const [ix, iy, w0, hgt, lit] of [[176, 196, 12, 74, 1], [250, 292, 9, 40, 0], [552, 214, 9, 50, 0], [600, 204, 11, 66, 1], [700, 268, 12, 48, 0], [300, 340, 10, 38, 1], [500, 326, 12, 52, 0], [70, 150, 11, 60, 0], [690, 130, 9, 52, 1], [40, 330, 10, 40, 0], [420, 395, 9, 30, 1]]) {
    const halfAt = (k) => Math.max(1, Math.round((w0 * (1 - (k / hgt) * 0.55)) / 2 + (k / hgt < 0.12 ? 2 : 0)));
    standing(ix - 9, iy - hgt, ix + 9, iy, ix, iy - hgt + 2, (x, y) => {
      const k = iy - y, half = halfAt(k), cut = k > hgt - 7 ? Math.round((k - (hgt - 7)) * 0.9) : 0, dx = x - ix;
      if (k < 0 || k >= hgt || dx < -half || dx >= half - cut) return 0;
      return dx === -half ? 2 : dx >= half - cut - 2 ? 3 : 1;
    });
    if (lit && bandAt(ix, iy - Math.round(hgt * 0.62)) <= bandAt(ix, iy - hgt + 2)) { const wy = iy - Math.round(hgt * 0.62); b.put(ix - 1, wy, sky(R('amber', 3))); b.put(ix - 1, wy + 1, sky(R('amber', 1))); }
  }
  // stars: only in the four darkest layers. Most are one dim pixel; some brighter; a few with four short arms
  for (let gy = 0; gy * 16 < SKY_H; gy++) for (let gx = 0; gx * 20 < SKY_W; gx++) {
    if (rand01(seed ^ 0x57a2, gx, gy) > 0.62) continue;
    const x = gx * 20 + Math.floor(rand01(seed ^ 0x57a3, gx, gy) * 18) + 1, y = gy * 16 + Math.floor(rand01(seed ^ 0x57a4, gx, gy) * 14) + 1;
    if (x < 2 || y < 2 || x >= SKY_W - 2 || y >= SKY_H - 2) continue;
    const band = bandAt(x, y);
    if (band < 8 || b.get(x, y)?.c !== tones[band] || b.get(x + 1, y)?.c !== tones[band] || b.get(x, y + 1)?.c !== tones[band]) continue;
    const kind = rand01(seed ^ 0x57a5, gx, gy);
    b.put(x, y, sky(kind < 0.12 ? R('haze', 1) : kind < 0.45 ? D(6) : D(4)));
    if (kind < 0.12) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.put(x + dx, y + dy, sky(D(4)));
  }
  return b;
}

/**
 * The nearer distance: pieces of other terraces, broken off and hanging where they were. Each is a
 * slab of paving seen from above, a little rock under it, and one thing left standing. Dim, in four
 * tones, with no outline: they are behind the air.
 * @param {number} seed
 */
export function paintFar(seed) {
  const b = new PixelBuf(FAR_W, FAR_H);
  const put = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < FAR_W && y < FAR_H) b.put(x, y, sky(c)); };
  const col = (x, y0, hgt, w) => { for (let k = 0; k < hgt; k++) for (let dx = 0; dx < w; dx++) put(x + dx, y0 - k, dx === 0 ? D(3) : dx === w - 1 ? D(0) : D(2)); };
  const PIECES = [[312, 302, 26, 'pier'], [324, 196, 18, 'lamp'], [648, 214, 24, 'tree'], [640, 332, 32, 'arch'], [258, 250, 36, 'arch'], [250, 352, 20, 'stair'], [420, 394, 28, 'pier'], [566, 400, 22, 'tree'],
    [120, 120, 30, 'arch'], [520, 92, 24, 'pier'], [800, 140, 28, 'tree'], [860, 300, 36, 'arch'], [740, 440, 24, 'pier'], [150, 440, 30, 'stair'], [480, 500, 26, 'tree'], [60, 290, 22, 'lamp'], [900, 470, 20, 'pier'], [700, 60, 20, 'lamp']];
  PIECES.forEach(([cx, top, w, kind], k) => {
    const half = Math.floor(w / 2);
    for (let dx = -half; dx <= half; dx++) {
      const u = dx / (half + 0.5), lens = Math.round(2.6 * Math.sqrt(Math.max(0, 1 - u * u)));
      for (let dy = -lens; dy <= lens; dy++) put(cx + dx, top + dy, dy === -lens ? D(4) : (dx + k * 3) % 9 === 0 && lens > 1 ? D(1) : D(2));
      const hang = Math.round(w * 0.6 * (1 - u * u * 0.8) * (0.45 + 0.55 * rand01(seed ^ 0xf1, k, Math.floor((dx + 60) / 4))));
      for (let j = 1; j <= 5 + hang; j++) put(cx + dx, top + lens + j, j === 1 ? D(0) : j <= 5 ? D(1) : j > 3 + hang ? R('void', 0) : j < 8 ? D(0) : R('indigo', 0));
    }
    const side = rand01(seed ^ 0xf2, k, 0) < 0.5 ? -1 : 1, px = cx + side * Math.round(half * 0.4);
    if (kind === 'pier') {
      col(px - 2, top - 1, 15 + Math.round(rand01(seed ^ 0xf3, k, 0) * 9), 5);
      for (let dx = 0; dx < 3; dx++) put(px - 2 + (side > 0 ? dx : 4 - dx), top - 16 - Math.round(rand01(seed ^ 0xf3, k, 0) * 9), D(2));   // the higher shoulder of its broken top
      col(cx - side * Math.round(half * 0.5), top, 4, 4);
    } else if (kind === 'arch') {
      // a gate left standing: two piers and the round arch over them, whole, with nothing either side of it
      const gx = cx - 7;
      col(gx, top - 1, 14, 4); col(gx + 11, top - 1, 14, 4);
      for (let x = 0; x < 15; x++) { const u = (x - 7) / 7.5, rise = Math.round(7 * Math.sqrt(Math.max(0, 1 - u * u))); for (let j = 0; j < 3; j++) if (rise - j >= 0 && (j < 2 || Math.abs(x - 7) > 4)) put(gx + x, top - 15 - rise + j, j === 0 ? D(3) : x > 11 ? D(0) : D(2)); }
    } else if (kind === 'stair') {
      for (let s = 0; s < 5; s++) for (let dx = 0; dx < 4; dx++) for (let j = 0; j <= s * 2 + 1; j++) put(cx - 9 + s * 4 + dx, top - j, j === s * 2 + 1 ? D(3) : dx === 3 ? D(0) : D(1));
    } else if (kind === 'tree') {
      for (let j = 0; j < 12; j++) { put(px + Math.round(j * side * 0.25), top - 1 - j, R('umber', 1)); if (j < 5) put(px + 1 + Math.round(j * side * 0.25), top - 1 - j, R('umber', 0)); }
      for (const [dx, dy, r] of [[side * 5, -14, 5], [-side * 3, -18, 4], [side * 1, -21, 3]]) for (let y = -r; y <= r * 0.7; y++) for (let x = -r; x <= r; x++) if (x * x + (y * 1.3) ** 2 <= r * r) put(px + dx + x, top + dy + y, y < -r * 0.3 ? R('leaf', 2) : R('leaf', 1));
      put(px + side * 6, top - 8, R('leaf', 2)); put(px + side * 6, top - 7, R('leaf', 2)); put(px + side * 6, top - 6, R('turq', 5));   // one thread, one bud: it holds a little light still
    } else {
      for (let j = 0; j < 11; j++) put(px, top - 1 - j, D(1));
      for (const [dx, dy] of [[0, -13], [-1, -12], [0, -12], [1, -12], [0, -11]]) put(px + dx, top + dy, dx < 0 ? D(3) : D(2));    // a lamp, dark
    }
  });
  return b;
}

/** px from a joint line through the hearth, measured on the screen (the ground is seen at KY) */
function jointGap(fx, fy, a) {
  const dx = Math.cos(a), dy = Math.sin(a) * KY, l = Math.hypot(dx, dy);
  return Math.abs(fx * dy - fy * KY * dx) / l;
}

/**
 * The hearth terrace's paving at one pixel: which stone it belongs to and where in that stone it is.
 * `tone` is the stone's own step on the dusk ramp, `edge` +1 on the stone's lit (north) edge, -1 on
 * its shaded (south) edge, `joint` true in the gap between stones, `inlay` what is set into the
 * floor there, `cloth` which part of a runner lies over it. A stone of the rings round the fire
 * also says where its middle is (`mx`, `my`): it takes the fire's light whole.
 */
function paving(x, y, t, seed) {
  const fx = x + 0.5 - t.cx, fy = (y + 0.5 - t.cy) / KY, rr = Math.hypot(fx, fy), ang = Math.atan2(fy, fx);
  const ring = (n, phase, r0, r1) => {
    const step = (Math.PI * 2) / n, k = Math.floor((ang - phase) / step), near = Math.round((ang - phase) / step);
    if (jointGap(fx, fy, near * step + phase) < 0.75) return { joint: true };
    // a cut stone of the ring: its north-facing edge lit, its south-facing edge shaded
    const inner = rr - r0 < 2.2, outer = r1 - rr < 2.2, am = (k + 0.5) * step + phase, rm = (r0 + r1) / 2;
    return { tone: rand01(seed ^ 0x21 ^ n, k, 0) < 0.3 ? 4 : 3, edge: (inner && fy > 0) || (outer && fy < 0) ? 1 : (inner && fy < 0) || (outer && fy > 0) ? -1 : 0, mx: t.cx + Math.cos(am) * rm, my: t.cy + Math.sin(am) * rm * KY };
  };
  if (rr < 31) return { tone: 4, edge: 0, body: true };             // the apron under the hearth
  if (rr < 33) return { joint: true };
  if (rr < 52) return ring(12, 0, 33, 52);
  if (rr < 53.4) return { joint: true };
  if (rr < 57.4) return { inlay: rr < 54.4 || rr > 56.4 ? 'brassEdge' : 'brass' };   // a plain kerb of brass let into the floor
  if (rr < 58.8) return { joint: true };
  if (rr < 80) return ring(20, Math.PI / 20, 58.8, 80);
  if (rr < 82) return { joint: true };
  // two woven runners on the east-west way, from the outer ring to the border course
  const ax = Math.abs(fx), ay = Math.abs(y + 0.5 - t.cy);
  if (ay < 9.5 && ax > 86 && ax < t.rx - 21) {
    if (ax < 88.5 || ax > t.rx - 23.5) return { cloth: (Math.floor(y) & 1) ? 'fringe' : 'fringeGap' };
    if (ay > 8) return { cloth: 'hem' };
    if (ay > 6.6) return { cloth: 'trim' };
    const u = Math.floor(ax) % 10, v = Math.floor(ay + 0.5);
    return { cloth: Math.abs(u - 5) + v === 5 || (u === 5 && v === 0) ? 'figure' : 'field' };
  }
  // The field: slabs 24 x 12 on the screen, in running bond, a step paler in the terrace's north and
  // a step darker in its south. The ways north and south are stack bond; the way south, the one
  // every run begins with, is the broader and is worn pale.
  const row = Math.floor((y - (t.cy - 6)) / 12), inY = y - (t.cy - 6) - row * 12;
  const southWay = fy > 0 && Math.abs(fx) < 17, northWay = fy < 0 && Math.abs(fx) < 12, way = southWay || northWay;
  const off = way ? 0 : (row & 1 ? 12 : 0), wide = southWay ? 17 : 24, x0 = southWay ? t.cx - 17 : t.cx - 12;
  const col = Math.floor((x - x0 + off) / wide), inX = x - x0 + off - col * wide;
  if (inY === 0 || inX === 0) return { joint: true };
  const k = rand01(seed ^ 0x51ab, col, row), g = (row * 12) / t.ry + (k - 0.5) * 0.5, shift = g < -0.42 ? 1 : g > 0.5 ? -1 : 0;
  const edge = inY === 1 ? 1 : inY === 11 ? -1 : 0;
  const glint = rand01(seed ^ 0x91f7, col, row);
  if (southWay) return { tone: k < 0.3 ? 5 : 4, edge, glint };
  return { tone: Math.max(2, (northWay ? 4 : k < 0.2 ? 2 : k > 0.86 ? 4 : 3) + shift), edge, glint };
}

/**
 * @param {ReturnType<import('../../../world/bardo.js').buildBardo>} room
 * @returns {PixelBuf} the ground layer; empty wherever there is only open air
 */
export function paintBardo(room) {
  const { w, h } = room, b = new PixelBuf(w, h), seed = room.noiseSeed;
  const top = new Array(w * h).fill(null);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) top[y * w + x] = groundAt(x + 0.5, y + 0.5);
  const isTop = (x, y) => x >= 0 && y >= 0 && x < w && y < h && top[y * w + x] !== null;
  const put = (x, y, c, hh = 0) => b.put(x, y, { c, h: hh, n: [0, 0] });

  // ---- where the light falls ---------------------------------------------------------------------
  // Firelight here is not a tint laid over the floor. Three things take it. The stones of the rings
  // round the hearth take it whole, each stone one flat step, so the pool steps down ring by ring.
  // At the foot of a lantern or a brazier a small core of stone is warmed, one step, with a clean
  // edge. And everywhere else within a flame's reach the stone keeps its own colour and only the
  // bevel that faces the flame is lit, on fewer stones the further out: rose, then amber nearer in. Distances are on
  // the ground (the screen's y counts double). A soul's lamp cools the stone at its foot.
  const warmAt = [], coolAt = [];
  for (const p of room.props) {
    if (p.art === 'bardo.hearth') warmAt.push({ x: p.x, y: p.y, r: 112, reach: 134, k: 1 });
    else if (p.art === 'bardo.lantern') warmAt.push({ x: p.x + (p.params?.flip ? -6 : 6), y: p.y + 2, r: 30, reach: 36, k: 0.62, small: true });
    else if (p.art === 'bardo.brazier') warmAt.push({ x: p.x, y: p.y + 1, r: 30, reach: 34, k: 0.62, small: true });
    else if (p.art === 'bardo.lamp' && p.params?.lit) coolAt.push({ x: p.x, y: p.y + 1, r: 30, reach: 30, k: 0.8 });
  }
  /** the strongest flame at a pixel: how much of it arrives (0..1) by its pool `a` and by its reach `g` */
  const strongest = (list, x, y) => {
    let a = 0, g = 0, src = null;
    for (const l of list) {
      const q = (x + 0.5 - l.x) ** 2 + ((y + 0.5 - l.y) / KY) ** 2, d2 = q / (l.r * l.r), e2 = q / (l.reach * l.reach);
      const v = d2 < 1 ? l.k * (1 - d2) * (1 - d2) : 0, u = e2 < 1 ? l.k * (1 - e2) * (1 - e2) : 0;
      if (u > g) { g = u; a = v; src = l; }
    }
    return { a, g, src };
  };
  const levelOf = (a, cuts) => (a > cuts[2] ? 3 : a > cuts[1] ? 2 : a > cuts[0] ? 1 : 0);
  const WARM = [0.12, 0.4, 0.74];
  const warm = (x, y) => levelOf(strongest(warmAt, x, y).a, WARM);
  const cool = (x, y) => levelOf(strongest(coolAt, x, y).a, [0.3, 0.72, 2]);
  const clamp7 = (i) => Math.max(0, Math.min(7, Math.round(i)));
  /**
   * A stone's colour: its own step, then what the light does to it (see above). `o.mx`, `o.my` or
   * `o.body`: a stone that takes the fire whole. `o.edge`: which bevel this pixel is (+1 the north
   * one, -1 the south). `o.cold`: a wall's top, which takes no warmth: light lies on the floor.
   */
  const stone = (x, y, tone, o = {}) => {
    const tt = clamp7(tone);
    if (!o.cold) {
      if (o.mx !== undefined || o.body) {
        const wv = warm(o.mx ?? x, o.my ?? y);
        // plum at the pool's edge, rose inside that, old gold only close to the flame; a joint stays a step behind its stone
        if (wv) return M(clamp7(Math.round(tt - 2 + [0, 1, 2, 3.5][wv]) - (o.joint ? 1 : 0)));
      } else {
        const { a, g, src } = strongest(warmAt, x, y);
        if (src?.small && a > 0.4) return M(clamp7(tt + (o.joint ? 0 : 1)));
        const lv = g > 0.55 ? 3 : g > 0.22 ? 2 : g > 0.035 ? 1 : 0;
        // (not every stone's bevel is cut cleanly enough to catch it: all of them near the flame, one in four far out)
        if (lv && o.edge && (o.edge > 0) === (src.y < y) && (o.glint ?? 0) < 0.22 + g * 1.9) return M(clamp7(tt - o.edge + lv - 1));
      }
    }
    const cv = cool(x, y);
    // cool: a soul's lamp only lifts the stone a step, and two at its foot; its colour stays in the glass
    return D(Math.min(7, tt + cv));
  };
  /**
   * A bridge's deck at a pixel: a kerb of long stones down each side, and between them two courses
   * of slabs of unequal length, so no joint runs straight across. The way south is a stair: four
   * rows of tread and two of riser to a step, each pair of steps a tone darker than the pair above,
   * until it is the dark's own colour. That is where the light gives out. The way north does the
   * other thing: its stone pales as it goes, until it is the colour of the light it goes into.
   */
  const deck = (bd, x, y) => {
    const horizontal = bd.y0 === bd.y1, along = Math.floor(horizontal ? x - bd.x0 : y - bd.y0), a = horizontal ? y + 0.5 - bd.y0 : x + 0.5 - bd.x0, edgeIn = bd.half - Math.abs(a);
    const stair = bd.id === 'south' && along >= 12, step = stair ? Math.floor((along - 12) / 6) : 0, inStep = stair ? (along - 12) % 6 : 0, fall = stair ? Math.floor(step / 2) : 0;
    const rise = bd.id === 'north' ? Math.max(0, Math.min(3, Math.floor((bd.y1 - 12 - y) / 14))) : 0;
    if (edgeIn < 3) return { tone: Math.min(7, Math.max(1, ((along + (a < 0 ? 0 : 9)) % 18 === 0 ? 3 : 5) - fall) + rise), kerb: true, edgeIn, rise };
    if (edgeIn < 4) return { tone: 1 + rise, joint: true };
    if (stair) return inStep >= 4 ? { tone: Math.max(0, 2 - fall), joint: true } : { tone: Math.max(1, (inStep === 0 ? 6 : 5) - fall) };
    const course = a < 0 ? 0 : 1, len = course ? 22 : 17, at = along + (course ? 9 : 0), idx = Math.floor(at / len), inL = at - idx * len;
    if (inL === 0 || (a > 0 && a < 1)) return { tone: 1 + rise, joint: true };
    const k = rand01(seed ^ 0xb21d ^ course, idx, bd.x0 + bd.y0);
    return { tone: Math.min(7, (k < 0.22 ? 2 : k > 0.85 ? 4 : 3) + (inL === 1 ? 1 : inL === len - 1 ? -1 : 0) + rise) };
  };

  // ---- the rock under every south-facing edge: a face in three courses, hung with vine, then the
  // mass the terrace stands on, narrowing as it goes down and going into the void's own dark ----
  const hangOf = (x) => {
    let u = 1; for (const t of room.terraces) { const k = Math.abs(x + 0.5 - t.cx) / t.rx; if (k < u) u = k; }
    return Math.round((UNDER + 16) * (1 - u * u * 0.85) * (0.55 + 0.45 * rand01(seed ^ 0x7ee7, Math.floor(x / 11), 0)));
  };
  for (let x = 0; x < w; x++) {
    let k = 1e9, bridge = false;
    // a vine in these three columns: a stem down the middle one, a leaf to either side of it by turns,
    // how far it hangs (0: none), and whether it ends in a bud that holds a little light
    const vcell = Math.floor(x / 3), vpos = x % 3, vine = rand01(seed ^ 0x71e, vcell, 0) < 0.2 ? 6 + Math.floor(rand01(seed ^ 0x71e, vcell, 1) * 12) : 0, bud = rand01(seed ^ 0x71e, vcell, 2) < 0.25;
    for (let y = 0; y < h; y++) {
      const g = top[y * w + x];
      if (g) { k = 0; bridge = g.kind === 'bridge'; continue; }
      k++;
      if (bridge) { if (k <= 7) put(x, y, D(k === 1 ? 1 : k >= 6 ? 0 : k === 2 ? 3 : 2)); continue; }
      if (k <= FACE) {
        const course = Math.floor((k - 1) / 7), inCourse = (k - 1) % 7;
        const upright = (x + course * 9 + Math.floor(vnoise(seed ^ 0x90, x, course * 31, 40) * 6)) % 19 === 0;
        let tone = course === 0 ? 3 : course === 1 ? (vnoise(seed ^ 0x91, x, y, 22) > 0.6 ? 2 : 3) : 2;
        if (inCourse === 0 && k > 1) tone += 1;                       // each course's top edge catches a little light
        if (k === 1 || inCourse === 6 || upright) tone = 1;
        let c = D(tone);
        if (vine && k <= vine) {
          if (vpos === 1) c = k === vine && bud ? R('turq', 5) : R('leaf', 2);
          else if (k > 1 && k < vine && k % 4 === (vpos ? 3 : 1)) c = R('leaf', 3);
        }
        put(x, y, c);
      } else {
        const hang = hangOf(x), kk = k - FACE;
        // one dark mass with a broken lower edge; a paler facet here and there near the top, never a row of legs
        if (kk <= hang) put(x, y, kk > hang - 2 ? R('indigo', 0) : kk < 3 || (kk < 9 && vnoise(seed ^ 0x7ee9, x, kk * 3, 14) > 0.66) ? D(1) : D(0));
      }
    }
  }

  // ---- the top faces ---------------------------------------------------------------------------------
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = top[y * w + x];
    if (!g) continue;
    const north = !isTop(x, y - 1) || !isTop(x, y - 2), south = !isTop(x, y + 1), side = !isTop(x - 1, y) || !isTop(x + 1, y);
    if (g.kind === 'bridge') {
      const k = deck(g.of, x, y);
      if (k.kerb && k.edgeIn < 1 && !south) put(x, y, D(Math.min(5, (k.rise ?? 0) * 2))); else put(x, y, stone(x, y, k.tone, k));
      continue;
    }
    const t = g.of, d = g.d;
    // where a bridge comes in, the parapet is open and the bridge's deck runs in through it
    if (d > -12.5) {
      let mouth = null;
      for (const bd of room.bridges) if (bridgeDist(bd, x + 0.5, y + 0.5) < -3.2) { mouth = bd; break; }
      if (mouth) { const k = deck(mouth, x, y); put(x, y, stone(x, y, k.tone, k)); continue; }
    }
    // the north of a terrace has a little more of the light on it than the south
    const lift = y < t.cy - t.ry * 0.4 ? 1 : y > t.cy + t.ry * 0.45 ? -1 : 0;
    // the parapet: a low wall round the terrace. Its top is the palest stone here, a dark line outside
    // it (not on the south, where the rock face begins), its shade inside
    if (d > -1 && (north || side) && !south) { put(x, y, D(0), 4); continue; }
    if (d > -4.5) { put(x, y, stone(x, y, (d > -1.8 && north ? 6 : 5) + lift, { cold: true }), 4); continue; }
    if (d > -5.8) { put(x, y, stone(x, y, 1, { joint: true })); continue; }
    if (!t.painted) { put(x, y, D(t.id === 'descent' ? 2 : 3)); continue; }   // laid out, not yet painted: plain stone
    // a border course inside the parapet: long plain stones, closed on the inside by one unbroken joint
    if (d > -14) { put(x, y, stone(x, y, (d < -12.8 ? 2 : d > -7 ? 4 : 3) + lift)); continue; }
    if (d > -15.2) { put(x, y, stone(x, y, 1, { joint: true })); continue; }
    const f = paving(x, y, t, seed);
    if (f.joint) put(x, y, stone(x, y, 1, { joint: true, body: Math.hypot(x + 0.5 - t.cx, (y + 0.5 - t.cy) / KY) < 82 }));
    else if (f.inlay) put(x, y, f.inlay === 'brassEdge' ? R('gold', 1) : R('gold', warm(x, y) >= 2 ? 4 : 3));
    else if (f.cloth) {
      const lit = warm(x, y) >= 2 ? 1 : 0;
      put(x, y, f.cloth === 'hem' ? R('petal', 0) : f.cloth === 'trim' ? R('gold', 2 + lit) : f.cloth === 'figure' ? R('petal', 3 + lit) : f.cloth === 'fringe' ? R('gold', 2) : f.cloth === 'fringeGap' ? R('petal', 0) : R('petal', 1 + lit));
    } else put(x, y, stone(x, y, f.tone + (f.edge ?? 0), f));
  }

  // ---- what stands on the stone darkens it: one flat shape at the foot of each thing ----
  const steps = [0, 1, 2, 3, 4, 5, 6, 7];
  const onFloor = (x, y) => isTop(x, y) && top[y * w + x].kind === 'terrace' && terraceDist(top[y * w + x].of, x + 0.5, y + 0.5) < -5.8;
  const shade = (cx, cy, rx, ry) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (!onFloor(x, y) || ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      // a shade is the stone two steps down its own ramp, warm or cold as the stone was
      const c = b.get(x, y)?.c, mi = steps.find((i) => M(i) === c), di = steps.find((i) => D(i) === c);
      if (mi !== undefined) put(x, y, M(Math.max(0, mi - 2))); else if (di !== undefined) put(x, y, D(Math.max(0, di - 2)));
    }
  };
  /** a woven mat: a dark hem, a band of thread inside it, a weave in two tones */
  const mat = (cx, cy, rx, ry, hem, thread, a, c) => {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry, q = u * u + v * v;
      if (q > 1 || !onFloor(x, y)) continue;
      put(x, y, q > 0.82 ? hem : q > 0.6 ? thread : (Math.floor(x / 2) + y) % 3 === 0 ? c : a);
    }
  };
  for (const p of room.props) {
    if (p.art === 'bardo.tree') {
      shade(p.x + 2, p.y + 1, 7, 2.4);
      // blossom that has come down: two small drifts on the stone by the foot
      // (each a lens five or six pixels long, never a scatter of single ones)
      for (let drift = 0; drift < 2; drift++) {
        const a0 = rand01(p.seed, drift, 7) * Math.PI * 2, dd = 8 + drift * 5, cx0 = Math.round(p.x + Math.cos(a0) * dd), cy0 = Math.round(p.y + 3 + Math.abs(Math.sin(a0)) * dd * KY);
        for (let dx = -3; dx <= 2; dx++) for (let dy = 0; dy < (Math.abs(dx + 0.5) < 2 ? 2 : 1); dy++) if (onFloor(cx0 + dx, cy0 + dy)) put(cx0 + dx, cy0 + dy, R('petal', dy === 0 && dx < 1 ? 3 : 2));
      }
    } else if (p.art === 'bardo.hearth') shade(p.x + 6, p.y + 4, 25, 11);
    else if (p.art === 'bardo.bench') shade(p.x + 3, p.y + 2, 13, 3.4);
    else if (p.art === 'bardo.keeper') mat(p.x, p.y, 13, 5.5, R('petal', 0), R('gold', 2), R('petal', 2), R('petal', 3));
    else if (p.solid) shade(p.x + 3, p.y + 1, 4.5 + p.solid.rx * 0.3, 2.1);
  }
  return b;
}
