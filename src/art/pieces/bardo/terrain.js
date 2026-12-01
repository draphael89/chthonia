// The Bardo's ground and its distances, painted in three buffers.
//
//   paintSky()     the far distance: the pale light that stands in the north with no source
//                  (docs/LORE.md): haze in layers, palest in the far north and darkening to the
//                  south; a broken viaduct, a great tower and spires far off in it, each a
//                  little darker than the haze behind it; stars only where it is darkest. Flat tones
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
/**
 * The step a stair's first step is painted as, by bridge. The stair down off the south terrace
 * goes on where the hearth's stair ends up in the dark: its first step is already the tone of the
 * hearth stair's step 8, and it darkens from there.
 */
const STAIR_FROM = { down: 8 };
/** the far distance's buffer: big enough for the camera's whole travel at half pace */
export const SKY_W = 768, SKY_H = 432, SKY_PACE = 0.5;
/** the nearer distance's buffer, for three quarters of the camera's travel */
export const FAR_W = 960, FAR_H = 540, FAR_PACE = 0.75;
const sky = (c) => ({ c, h: 0, n: [0, 0], m: MATERIAL.sky });

/**
 * The far distance. Twelve layers of haze from the far north (the top) down, the palest two the
 * light itself, which is strongest beyond the northern terraces: from the hearth the north is a
 * pale dusk, not a white one (a white north was tried and read as "washed out"; a single bright
 * band low in the north was tried and fell south of the northern terraces, D-52). The layers lie
 * on a great shallow dome. Each layer's upper edge is a slow swell, and thin lenses of haze lie
 * along it. What stands far off is one tone darker than the haze behind it (two read as a wall, D-52)
 * and is lost where the haze is as dark as it is; nothing far is drawn in the dark south.
 * @param {number} seed
 */
export function paintSky(seed) {
  const b = new PixelBuf(SKY_W, SKY_H);
  /** every tone the sky uses, palest first: a layer's place in this list is how dark it is */
  const ORDER = [R('haze', 1), R('haze', 0), D(7), D(6), D(5), D(4), D(3), D(2), D(1), D(0), R('indigo', 0), R('void', 0)];
  // [how dark, where the layer ends (px down the middle of the buffer)]
  const LAYERS = [[0, 10], [1, 60], [2, 84], [3, 104], [4, 122], [5, 142], [6, 170], [7, 204], [8, 244], [9, 290], [10, 346], [11, 1e9]];
  const rank = LAYERS.map((l) => l[0]), base = LAYERS.slice(0, -1).map((l) => l[1]), DOME = 1100;
  const depth = (x, y) => Math.hypot(x + 0.5 - SKY_W / 2, y + 0.5 + DOME) - DOME;
  const thick = base.map((s0, i) => Math.min(s0 - (base[i - 1] ?? 0), (base[i + 1] ?? s0 + 60) - s0));
  const edge = base.map((s0, i) => {
    const top = new Float32Array(SKY_W), a1 = Math.min(10, thick[i] * 0.55), a2 = Math.min(5, thick[i] * 0.3);
    for (let x = 0; x < SKY_W; x++) top[x] = s0 + (vnoise(seed ^ (0x51 + i * 977), x, 0, 150) - 0.5) * 2 * a1 + (vnoise(seed ^ (0x52 + i * 977), x, 0, 41) - 0.5) * 2 * a2;
    return top;
  });
  const bandAt = (x, y) => { const s = depth(x, y); let k = 0; while (k < edge.length && s >= edge[k][x]) k++; return k; };
  const rankAt = (x, y) => rank[bandAt(x, y)];
  // lenses: of a layer's own tone lying in the layer above its edge, or of that layer's tone lying in it
  const lenses = LAYERS.map(() => []);
  for (let i = 0; i < base.length; i++) for (let k = 0; k < 10; k++) {
    const above = rand01(seed ^ 0x77, i, k * 3) < 0.6, off = rand01(seed ^ 0x77, i, k * 3 + 2), reach = 1 + off * Math.min(9, thick[i] * 0.6);
    lenses[above ? i : i + 1].push({ rank: rank[above ? i + 1 : i], x: rand01(seed ^ 0x77, i, k * 3 + 1) * SKY_W, s: base[i] + (above ? -reach : reach), len: 28 + rand01(seed ^ 0x78, i, k) * 74, th: Math.min(0.9 + rand01(seed ^ 0x79, i, k) * 1.4, Math.max(0.8, thick[i] * 0.3)) });
  }
  for (let x = 0; x < SKY_W; x++) for (let y = 0; y < SKY_H; y++) {
    const s = depth(x, y); let band = 0; while (band < edge.length && s >= edge[band][x]) band++;
    let r = rank[band];
    for (const l of lenses[band]) { const u = (2 * (x + 0.5 - l.x)) / l.len; if (Math.abs(u) < 1 && Math.abs(s - l.s) < l.th * (1 - u * u)) { r = l.rank; break; } }
    b.put(x, y, sky(ORDER[r]));
  }
  // A thing far off is one tone (`dk`: how dark), its upper and west edges a tone paler, its east edge
  // a tone darker, and it is drawn only where the haze behind it is paler than it is.
  const standing = (x0, y0, x1, y1, dk, inside) => {
    for (let y = Math.max(0, y0); y <= Math.min(SKY_H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(SKY_W - 1, x1); x++) {
      const k = inside(x, y);
      if (!k || rankAt(x, y) > dk - 1) continue;
      b.put(x, y, sky(ORDER[Math.min(11, k === 2 ? dk - 1 : k === 3 ? dk + 1 : dk)]));
    }
  };
  // a viaduct that once carried a way across the north: round arches on tall piers, broken in two places
  const V = { x0: 150, x1: 452, y: 119, pitch: 30, pier: 6, deck: 4, gaps: [[318, 366], [452, 999]] }, vdk = rankAt(300, 119) + 1;
  standing(V.x0, V.y, V.x1, V.y + 80, vdk, (x, y) => {
    let brk = 99; for (const [g0, g1] of V.gaps) { if (x > g0 && x < g1) return 0; brk = Math.min(brk, Math.abs(x - g0), Math.abs(x - g1)); }
    const rel = y - V.y, u = (x - V.x0) % V.pitch;
    if (rel < V.deck) return rel < (brk < 3 ? 2 : 0) ? 0 : rel === (brk < 3 ? 2 : 0) ? 2 : 1;   // the deck, stepped down at a broken end
    if (brk < 7 && u >= V.pier) return 0;                                                       // the arch has fallen with it
    if (u < V.pier) return u === 0 ? 2 : u === V.pier - 1 ? 3 : 1;
    const r = (V.pitch - V.pier) / 2, c = V.pier + r, rise = r - Math.sqrt(Math.max(0, r * r - (u - c) * (u - c)));
    return rel - V.deck < rise ? 1 : 0;
  });
  // Broken spires, each with one shoulder higher than the other; a window still lit in some. The
  // first is the great one. It stands in the viaduct's gap, nearer than the viaduct and a tone
  // darker for it, the tallest thing in the north, and the light in its window is the one somebody
  // still keeps.
  for (const [ix, iy, w0, hgt, lit, great] of [[342, 182, 18, 61, 1, 1], [176, 196, 12, 74, 1], [250, 292, 9, 40, 0], [552, 214, 9, 50, 0], [600, 204, 11, 66, 1], [700, 268, 12, 48, 0], [300, 340, 10, 38, 1], [500, 326, 12, 52, 0], [70, 190, 11, 60, 0], [690, 190, 9, 52, 1], [40, 330, 10, 40, 0], [420, 395, 9, 30, 1]]) {
    const halfAt = (k) => Math.max(1, Math.round((w0 * (1 - (k / hgt) * 0.55)) / 2 + (k / hgt < 0.12 ? 2 : 0)));
    const dk = great ? vdk + 1 : rankAt(ix, iy - hgt + 2) + 1;
    if (dk > 6) continue;   // nothing far is drawn against the dark: it only made black columns in the south
    standing(ix - 13, iy - hgt, ix + 13, iy, dk, (x, y) => {
      const k = iy - y, half = halfAt(k), cut = k > hgt - 7 ? Math.round((k - (hgt - 7)) * 0.9) : 0, dx = x - ix;
      if (k < 0 || k >= hgt || dx < -half || dx >= half - cut) return 0;
      return dx === -half ? 2 : dx >= half - cut - 2 ? 3 : 1;
    });
    const wy = iy - Math.round(hgt * (great ? 0.74 : 0.62));
    if (lit && rankAt(ix - 1, wy) <= dk - 1) { b.put(ix - 1, wy, sky(R('amber', 3))); b.put(ix - 1, wy + 1, sky(R('amber', 1))); }
  }
  // stars: only where the sky is at its darkest, in the far south. Most are one
  // dim pixel; some brighter; a few with four short arms
  for (let gy = 0; gy * 16 < SKY_H; gy++) for (let gx = 0; gx * 20 < SKY_W; gx++) {
    if (rand01(seed ^ 0x57a2, gx, gy) > 0.62) continue;
    const x = gx * 20 + Math.floor(rand01(seed ^ 0x57a3, gx, gy) * 18) + 1, y = gy * 16 + Math.floor(rand01(seed ^ 0x57a4, gx, gy) * 14) + 1;
    if (x < 2 || y < 2 || x >= SKY_W - 2 || y >= SKY_H - 2) continue;
    const r = rankAt(x, y), here = ORDER[r];
    if (r < 8 || b.get(x, y)?.c !== here || b.get(x + 1, y)?.c !== here || b.get(x, y + 1)?.c !== here) continue;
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
    const w0 = rand01(seed ^ 0x21 ^ n, k, 0), sunk = rand01(seed ^ 0x22 ^ n, k, 1) < 0.14 ? 1 : 0;
    return { tone: (w0 < 0.3 ? 4 : 3) - sunk, edge: (inner && fy > 0) || (outer && fy < 0) ? 1 : (inner && fy < 0) || (outer && fy > 0) ? -1 : 0, mx: t.cx + Math.cos(am) * rm, my: t.cy + Math.sin(am) * rm * KY };
  };
  if (rr < 31) return { tone: 4, edge: 0, body: true };             // the apron under the hearth
  if (rr < 33) return { joint: true };
  if (rr < 52) return ring(12, 0, 33, 52);
  if (rr < 53.4) return { joint: true };
  if (rr < 57.4) {                                                   // a plain kerb of brass let into the floor, old: lengths of it have lifted and gone
    if (rand01(seed ^ 0xb7a5, Math.floor((ang + Math.PI) / (Math.PI / 23)), 0) < 0.17) return { joint: true };
    return { inlay: rr < 54.4 || rr > 56.4 ? 'brassEdge' : 'brass' };
  }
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
  // The field: slabs 24 x 12 on the screen, in running bond, dark, a step darker again in the
  // terrace's south (a paler band in its north was tried and read as a wall standing behind the
  // fire). The seams are only a step under the stones and most bevels are worn flat: the floor is
  // one quiet dark mass, and it is the fire that picks the stones out of it. The ways north and south are stack bond; the way south, the one
  // every run begins with, is the broader and is worn pale.
  const row = Math.floor((y - (t.cy - 6)) / 12), inY = y - (t.cy - 6) - row * 12;
  const southWay = fy > 0 && Math.abs(fx) < 17, northWay = fy < 0 && Math.abs(fx) < 12, way = southWay || northWay;
  const off = way ? 0 : (row & 1 ? 12 : 0), wide = southWay ? 17 : 24, x0 = southWay ? t.cx - 17 : t.cx - 12;
  const col = Math.floor((x - x0 + off) / wide), inX = x - x0 + off - col * wide;
  if (inY === 0 || inX === 0) return { joint: true };
  const k = rand01(seed ^ 0x51ab, col, row), g = (row * 12) / t.ry + (k - 0.5) * 0.5, shift = g > 0.5 ? -1 : 0;
  const glint = rand01(seed ^ 0x91f7, col, row);
  // `edge` says which bevel a pixel is; `crisp` whether this stone's bevel is still cut cleanly enough to show without a flame
  const edge = inY === 1 ? 1 : inY === 11 ? -1 : 0, crisp = rand01(seed ^ 0x3c1, col, row) < 0.34;
  if (southWay) return { tone: k < 0.3 ? 4 : 3, edge, glint, crisp: true };
  return { tone: Math.max(1, (northWay ? 4 : k < 0.2 ? 1 : k > 0.86 ? 3 : 2) + shift), edge, glint, crisp };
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
  // A lantern or a brazier lays no pool at all (every shape tried for one was read as a decal,
  // D-52). Everywhere else within a flame's reach the stone keeps its own colour and only the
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
    const tt = clamp7(tone), flat = clamp7(tone - (o.edge && !o.crisp && o.crisp !== undefined ? o.edge : 0));
    if (!o.cold) {
      if (o.mx !== undefined || o.body) {
        const wv = warm(o.mx ?? x, o.my ?? y);
        // plum at the pool's edge, rose inside that, old gold only close to the flame; a joint stays a step behind its stone
        if (wv) return M(clamp7(Math.round(tt - 2 + [0, 1, 2, 3.5][wv]) - (o.joint ? 1 : 0)));
      } else {
        const { a, g, src } = strongest(warmAt, x, y);
        const lv = g > 0.55 ? 3 : g > 0.22 ? 2 : g > 0.035 ? 1 : 0;
        // (not every stone's bevel is cut cleanly enough to catch it: all of them near the flame, one in four far out)
        if (lv && o.edge && (o.edge > 0) === (src.y < y) && (o.glint ?? 0) < 0.22 + g * 1.9) return M(clamp7(tt - o.edge + lv - 1));
      }
    }
    const cv = cool(x, y);
    // cool: a soul's lamp only lifts the stone a step, and two at its foot; its colour stays in the glass
    return D(Math.min(7, flat + cv));
  };
  /**
   * A bridge's deck at a pixel: a kerb of long stones down each side, and between them two courses
   * of slabs of unequal length, so no joint runs straight across. A bridge marked `stair` is a stair: four
   * rows of tread and two of riser to a step, each pair of steps a tone darker than the pair above,
   * until it is the dark's own colour. That is where the light gives out. The way north does the
   * other thing: its stone pales as it goes, until it is the colour of the light it goes into.
   */
  const deck = (bd, x, y) => {
    const horizontal = bd.y0 === bd.y1, along = Math.floor(horizontal ? x - bd.x0 : y - bd.y0), a = horizontal ? y + 0.5 - bd.y0 : x + 0.5 - bd.x0, edgeIn = bd.half - Math.abs(a);
    // (a stair that goes on from where the hearth's ends in the dark begins at that stair's step, not its first)
    const stair = !!bd.stair && along >= 12, step = stair ? Math.floor((along - 12) / 6) + (STAIR_FROM[bd.id] ?? 0) : 0, inStep = stair ? (along - 12) % 6 : 0, fall = stair ? Math.floor(step / 2) : 0;
    const rise = bd.id === 'north' ? Math.max(0, Math.min(3, Math.floor((bd.y1 - 12 - y) / 14))) : 0;
    if (edgeIn < 3) return { tone: Math.min(7, Math.max(1, ((along + (a < 0 ? 0 : 9)) % 18 === 0 ? 3 : 5) - fall) + rise), kerb: true, edgeIn, rise };
    if (edgeIn < 4) return { tone: 1 + rise, joint: true };
    if (stair) return inStep >= 4 ? { tone: Math.max(0, 2 - fall), joint: true } : { tone: Math.max(1, (inStep === 0 ? 6 : 5) - fall) };
    const course = a < 0 ? 0 : 1, len = course ? 22 : 17, at = along + (course ? 9 : 0), idx = Math.floor(at / len), inL = at - idx * len;
    if (inL === 0 || (a > 0 && a < 1)) return { tone: 1 + rise, joint: true };
    const k = rand01(seed ^ 0xb21d ^ course, idx, bd.x0 + bd.y0);
    return { tone: Math.min(7, (k < 0.22 ? 1 : k > 0.85 ? 3 : 2) + (inL === 1 ? 1 : 0) + rise) };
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
        let tone = course === 0 ? 2 : course === 1 ? (vnoise(seed ^ 0x91, x, y, 22) > 0.6 ? 1 : 2) : 1;
        if (inCourse === 0 && k > 1) tone += 1;                       // each course's top edge catches a little light
        if (k === 1 || inCourse === 6 || upright) tone = 0;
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
    if (d > -14) { put(x, y, stone(x, y, Math.max(1, (d < -12.8 ? 1 : d > -7 ? 3 : 2) + lift))); continue; }
    if (d > -15.2) { put(x, y, stone(x, y, lift < 0 ? 0 : 1, { joint: true })); continue; }
    const f = paving(x, y, t, seed);
    if (f.joint) put(x, y, stone(x, y, lift < 0 ? 0 : 1, { joint: true, body: Math.hypot(x + 0.5 - t.cx, (y + 0.5 - t.cy) / KY) < 82 }));
    else if (f.inlay) put(x, y, f.inlay === 'brassEdge' ? R('gold', 1) : R('gold', warm(x, y) >= 2 ? 4 : 3));
    else if (f.cloth) {
      const lit = warm(x, y) >= 2 ? 1 : 0;
      put(x, y, f.cloth === 'hem' ? R('petal', 0) : f.cloth === 'trim' ? R('gold', 2 + lit) : f.cloth === 'figure' ? R('petal', 3 + lit) : f.cloth === 'fringe' ? R('gold', 2) : f.cloth === 'fringeGap' ? R('petal', 0) : R('petal', 1 + lit));
    } else put(x, y, stone(x, y, f.tone + (f.edge ?? 0), f));
  }

  // ---- moss at the foot of the parapet: where the wall meets the floor, in patches a hand long ----
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = top[y * w + x];
    if (!g || g.kind !== 'terrace' || !g.of.painted || g.d > -5.8 || g.d < -9.6) continue;
    const cellX = Math.floor(x / 15), cellY = Math.floor(y / 10);
    if (rand01(seed ^ 0x3055, cellX, cellY) > 0.36) continue;
    let mouth = false; for (const bd of room.bridges) if (bridgeDist(bd, x + 0.5, y + 0.5) < 2) { mouth = true; break; }
    const inX = x - cellX * 15, reach = 6.6 + 3 * Math.sin((inX / 15) * Math.PI) * rand01(seed ^ 0x3056, cellX, cellY);   // a patch is thickest in its middle
    if (mouth || inX < 1 || inX > 13 || -g.d > reach) continue;
    put(x, y, R('leaf', -g.d > reach - 1.2 ? 2 : 1));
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
      // the pit it grows from: a round of earth let into the paving, a kerb of cut stone round it
      for (let y = p.y - 5; y <= p.y + 4; y++) for (let x = p.x - 10; x <= p.x + 10; x++) {
        const q = ((x + 0.5 - p.x) / 9.5) ** 2 + ((y + 0.5 - p.y) / 4.2) ** 2;
        if (q > 1 || !onFloor(x, y)) continue;
        put(x, y, q > 0.72 ? D(y < p.y ? 5 : 2) : q > 0.56 ? D(1) : y >= p.y && Math.abs(x - p.x - 1) < 5 ? R('umber', 0) : (x * 3 + y * 5) % 7 === 0 ? R('umber', 2) : R('umber', 1));
      }
    } else if (p.art === 'bardo.hearth') shade(p.x + 6, p.y + 4, 25, 11);
    else if (p.art === 'bardo.bench') shade(p.x + 3, p.y + 2, 13, 3.4);
    else if (p.art === 'bardo.keeper') mat(p.x, p.y, 13, 5.5, R('petal', 0), R('gold', 2), R('petal', 2), R('petal', 3));
    else if (p.solid) shade(p.x + 3, p.y + 1, 4.5 + p.solid.rx * 0.3, 2.1);
  }
  return b;
}
