// The Bardo's ground and its far distance, painted in two buffers.
//
//   paintSky()     the void the terraces stand in: night, in banks of haze that pale toward the
//                  north, a great pale ring low in it, ruined spires far off with a lit window
//                  or two, and stars in the deep south. Flat tones with cut edges. Drawn unlit
//                  (MATERIAL.sky) and moved at half the camera's pace, so it reads as far.
//   paintBardo()   the terraces: dressed stone with a bevel on every slab, the warm pools of the
//                  fire and the lanterns, brass inlay round the hearth, two woven runners, the
//                  parapet, and under every south-facing edge a rock face hung with vine.
//
// The method is Emberwick's, studied and not copied (docs/DECISIONS.md D-03): one hue family for
// the place; light in a few flat steps whose edges are pushed about by slow noise, never a
// smooth ring; and the colours that light makes on the stone kept as a ramp of their own
// (`mauve`), so every lit pixel is a colour someone chose. Here the pools are painted into the
// ground and not cast by the renderer: the joints stay dark through them and the bevels stay
// crisp, which a light pass cannot promise. DOM-free and deterministic.

import { PixelBuf, MATERIAL } from '../../../engine/pixelbuf.js';
import { rand01, vnoise } from '../../../engine/rng.js';
import { R, KY } from '../../paintkit.js';
import { FACE, UNDER, groundAt, terraceDist } from '../../../world/bardo.js';

const D = (i) => R('dusk', i), M = (i) => R('mauve', i);
/** the sky's buffer: big enough for the camera's whole travel at half pace */
export const SKY_W = 768, SKY_H = 432, SKY_PACE = 0.5;

/**
 * The void. Nine banks from north (top) to south, each a flat tone; each nearer bank's top edge is
 * a row of rounded heads standing into the paler bank behind, rimmed with that bank's light, and
 * a second, lower row of heads inside the bank gives it depth. Behind the first banks, a pale ring;
 * on the middle banks, ruins; in the last three, stars.
 * @param {number} seed
 */
export function paintSky(seed) {
  const b = new PixelBuf(SKY_W, SKY_H);
  const sky = (c) => ({ c, h: 0, n: [0, 0], m: MATERIAL.sky });
  const tones = [D(6), D(5), D(4), D(3), D(2), D(1), D(0), R('indigo', 0), R('void', 0)];
  const base = [34, 76, 120, 166, 214, 264, 318, 376];
  const edge = base.map((y0, i) => {
    const top = new Float32Array(SKY_W).fill(y0);
    const wide = 24 + i * 6, tall = 9 + i * 2;
    for (let cx = -wide, k = 0; cx < SKY_W + wide; k++) {
      const r = wide * (0.55 + 0.75 * rand01(seed ^ (i * 977), k, 1)), hgt = tall * (0.45 + 0.8 * rand01(seed ^ (i * 977), k, 2));
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(SKY_W - 1, Math.ceil(cx + r)); x++) {
        const u = (x + 0.5 - cx) / r, head = y0 - hgt * Math.sqrt(Math.max(0, 1 - u * u));
        if (head < top[x]) top[x] = head;
      }
      cx += r * (1.1 + 0.7 * rand01(seed ^ (i * 977), k, 3));
    }
    return top;
  });
  const bandAt = (x, y) => { let k = 0; while (k < edge.length && y + 0.5 >= edge[k][x]) k++; return k; };
  for (let x = 0; x < SKY_W; x++) for (let y = 0; y < SKY_H; y++) {
    const band = bandAt(x, y);
    const rim = band > 0 && band < 7 && y - 0.5 < edge[band - 1][x] && edge[band - 1][x] < base[band - 1] - 1.5;
    let puff = false;
    if (band > 0 && band < 7 && !rim) {
      const depth = y + 0.5 - edge[band - 1][x], step = 20 + band * 4, cell = Math.floor((x + band * 37) / step), cxp = (cell + 0.5) * step - band * 37;
      const r = (10 + band * 1.6) * (0.6 + 0.7 * rand01(seed ^ 0x9aff, cell, band)), u = (x + 0.5 - cxp) / r, lift = 4 * Math.sqrt(Math.max(0, 1 - u * u));
      puff = Math.abs(u) < 1 && depth > 11 - lift && depth < 12.6 - lift * 0.4 && rand01(seed ^ 0x9afe, cell, band) < 0.6;
    }
    b.put(x, y, sky(rim || puff ? tones[Math.max(0, band - 1)] : tones[band]));
  }
  // The ring: a pale annulus low in the sky, behind everything from the fourth bank on. No source is
  // named for the Bardo's light (docs/LORE.md); this is where it stands thickest.
  const RX = 236, RY = 150, R1 = 34, R0 = 27;
  for (let y = RY - R1 - 6; y <= RY + R1 + 6; y++) for (let x = RX - R1 - 6; x <= RX + R1 + 6; x++) {
    if (x < 0 || y < 0 || x >= SKY_W || y >= SKY_H || bandAt(x, y) > 3) continue;
    const d = Math.hypot(x + 0.5 - RX, y + 0.5 - RY);
    if (d <= R1 && d >= R0) b.put(x, y, sky(d > R1 - 1.4 || d < R0 + 1.2 ? D(7) : d > R1 - 3.2 ? R('haze', 0) : R('haze', 1)));
    else if (d > R1 && d <= R1 + 3.5 && bandAt(x, y) >= 2) b.put(x, y, sky(tones[Math.max(0, bandAt(x, y) - 1)]));   // a breath of its light on the haze round it
  }
  // Ruins, far off: broken spires standing out of the haze, each one bank darker than the bank
  // behind it, its west side caught by the light, one window still lit in some of them.
  for (const [ix, iy, w0, hgt, lit] of [[548, 214, 9, 46, 1], [572, 220, 6, 27, 0], [70, 250, 11, 38, 0], [420, 150, 7, 30, 1], [690, 300, 12, 44, 0], [180, 330, 8, 26, 1]]) {
    const at = bandAt(ix, iy - hgt + 2);
    const body = tones[Math.min(tones.length - 1, at + 1)], side = tones[at] ?? body, dark = tones[Math.min(tones.length - 1, at + 2)];
    for (let k = 0; k < hgt; k++) {
      const y = iy - k, t = k / hgt, half = Math.max(1, Math.round((w0 * (1 - t * 0.55)) / 2 + (t < 0.12 ? 2 : 0)));
      const cut = k > hgt - 7 ? Math.round((k - (hgt - 7)) * 0.9) : 0;   // the top is broken: one shoulder higher than the other
      for (let dx = -half; dx < half - cut; dx++) {
        const x = ix + dx;
        if (x < 0 || x >= SKY_W || y < 0 || y >= SKY_H || bandAt(x, y) > at + 1) continue;       // the haze in front of it hides its foot
        b.put(x, y, sky(dx === -half ? side : dx >= half - cut - 2 ? dark : body));
      }
    }
    if (lit) { const wy = iy - Math.round(hgt * 0.62); b.put(ix - 1, wy, sky(R('amber', 3))); b.put(ix - 1, wy + 1, sky(R('amber', 1))); }
  }
  // stars: in the three deepest banks, sparse, most a single pixel, a few with four short arms
  for (let gy = 0; gy * 20 < SKY_H; gy++) for (let gx = 0; gx * 24 < SKY_W; gx++) {
    if (rand01(seed ^ 0x57a2, gx, gy) > 0.5) continue;
    const x = gx * 24 + Math.floor(rand01(seed ^ 0x57a3, gx, gy) * 22) + 1, y = gy * 20 + Math.floor(rand01(seed ^ 0x57a4, gx, gy) * 18) + 1;
    if (x < 2 || y < 2 || x >= SKY_W - 2 || y >= SKY_H - 2) continue;
    const band = bandAt(x, y);
    if (band < 6 || bandAt(x, y + 3) !== band || bandAt(x, y - 3) !== band || b.get(x, y)?.c !== tones[band]) continue;
    const big = rand01(seed ^ 0x57a5, gx, gy) < 0.16;
    b.put(x, y, sky(big ? R('haze', 1) : D(band > 7 ? 5 : 6)));
    if (big) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.put(x + dx, y + dy, sky(D(4)));
  }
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
 * floor there (brass, a turquoise stud), `cloth` which part of a runner lies over it.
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
  if (rr < 31) return { tone: 4, edge: 0 };                         // the apron under the hearth
  if (rr < 33) return { joint: true };
  if (rr < 52) return ring(12, 0, 33, 52);
  if (rr < 53.4) return { joint: true };
  if (rr < 57.4) {                                                   // a band of brass set into the floor, a turquoise stud at each twelfth
    const step = Math.PI / 6, near = Math.round(ang / step) * step;
    if (jointGap(fx, fy, near) < 1.5 && rr > 54 && rr < 56.8) return { inlay: 'stud' };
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
  // the field: slabs 24 x 12 on the screen, in running bond; the ways north and south are stack bond and a tone paler
  const row = Math.floor((y - (t.cy - 6)) / 12), inY = y - (t.cy - 6) - row * 12;
  const ns = Math.abs(fx) < 12;
  const off = ns ? 0 : (row & 1 ? 12 : 0);
  const col = Math.floor((x - (t.cx - 12) + off) / 24), inX = x - (t.cx - 12) + off - col * 24;
  if (inY === 0 || inX === 0) return { joint: true };
  const k = rand01(seed ^ 0x51ab, col, row);
  return { tone: ns ? 4 : k < 0.2 ? 2 : k > 0.86 ? 4 : 3, edge: inY === 1 ? 1 : inY === 11 ? -1 : 0, mx: x - inX + 12, my: y - inY + 6 };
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
  // Every fire and lantern warms the stone round it in three flat steps; a soul's lamp cools it in
  // two. How far each step reaches is pushed in and out by slow noise, so a pool has a cut, uneven
  // edge. Distances are on the ground (the screen's y counts double).
  const warmAt = [], coolAt = [];
  for (const p of room.props) {
    if (p.art === 'bardo.hearth') warmAt.push({ x: p.x, y: p.y, r: 104, k: 1 });
    else if (p.art === 'bardo.lantern') warmAt.push({ x: p.x + (p.params?.flip ? -6 : 6), y: p.y + 2, r: 44, k: 0.62 });
    else if (p.art === 'bardo.brazier') warmAt.push({ x: p.x, y: p.y + 1, r: 38, k: 0.6 });
    else if (p.art === 'bardo.lamp' && p.params?.lit) coolAt.push({ x: p.x, y: p.y + 1, r: 30, k: 0.8 });
  }
  const level = (list, x, y, cuts) => {
    let a = 0;
    for (const l of list) { const d2 = ((x + 0.5 - l.x) ** 2 + ((y + 0.5 - l.y) / KY) ** 2) / (l.r * l.r); if (d2 < 1) a = Math.max(a, l.k * (1 - d2) * (1 - d2)); }
    if (a <= 0) return 0;
    a += (vnoise(seed ^ 0xa11, x, y / KY, 26) * 0.65 + vnoise(seed ^ 0xa12, x, y / KY, 9) * 0.35 - 0.5) * 0.3 * (1 - a);
    return a > cuts[2] ? 3 : a > cuts[1] ? 2 : a > cuts[0] ? 1 : 0;
  };
  const warm = (x, y) => level(warmAt, x, y, [0.12, 0.4, 0.74]);
  const cool = (x, y) => level(coolAt, x, y, [0.3, 0.72, 2]);
  /**
   * A stone's colour: its own step, then what the light does to it. A whole stone takes one level of
   * light, decided at its middle (`o.mx`, `o.my`), so a pool's edge runs along the joints, stone by
   * stone, the way light lies on real paving; where no middle is given the pixel decides for itself.
   */
  const stone = (x, y, tone, o = {}) => {
    const lx = o.mx ?? x, ly = o.my ?? y;
    const wv = warm(lx, ly), cv = wv ? 0 : cool(x, y), tt = Math.max(0, Math.min(7, tone));
    // warm: plum at the pool's edge, rose inside that, old gold only close to a flame; a joint stays a step behind its stone
    if (wv) return M(Math.max(0, Math.min(7, Math.round(tt - 2 + [0, 1, 2, 3.5][wv]) - (o.joint ? 1 : 0))));
    // cool: a soul's lamp only lifts the stone a step, and two at its foot; its colour stays in the glass
    if (cv) return D(Math.min(7, tt + cv));
    return D(tt);
  };

  // ---- the rock under every south-facing edge: a face in three courses, hung with vine, then the
  // mass the terrace stands on, narrowing as it goes down and going into the void's own dark ----
  const hangOf = (x) => {
    let u = 1; for (const t of room.terraces) { const k = Math.abs(x + 0.5 - t.cx) / t.rx; if (k < u) u = k; }
    return Math.round((UNDER + 16) * (1 - u * u * 0.85) * (0.55 + 0.45 * rand01(seed ^ 0x7ee7, Math.floor(x / 11), 0)));
  };
  for (let x = 0; x < w; x++) {
    let k = 1e9, bridge = false;
    // a vine in this column: how far it hangs (0: none), and whether it ends in a lit bud
    const vcell = Math.floor(x / 2), vine = rand01(seed ^ 0x71e, vcell, 0) < 0.16 ? 5 + Math.floor(rand01(seed ^ 0x71e, vcell, 1) * 13) : 0, bud = rand01(seed ^ 0x71e, vcell, 2) < 0.3;
    for (let y = 0; y < h; y++) {
      const g = top[y * w + x];
      if (g) { k = 0; bridge = g.kind === 'bridge'; continue; }
      k++;
      if (bridge) { if (k <= 5) put(x, y, D(k === 1 ? 1 : k === 5 ? 0 : 2)); continue; }
      if (k <= FACE) {
        const course = Math.floor((k - 1) / 7), inCourse = (k - 1) % 7;
        const upright = (x + course * 9 + Math.floor(vnoise(seed ^ 0x90, x, course * 31, 40) * 6)) % 19 === 0;
        let tone = course === 0 ? 3 : course === 1 ? (vnoise(seed ^ 0x91, x, y, 22) > 0.6 ? 2 : 3) : 2;
        if (inCourse === 0 && k > 1) tone += 1;                       // each course's top edge catches a little light
        if (k === 1 || inCourse === 6 || upright) tone = 1;
        let c = D(tone);
        if (vine && k <= vine) c = k === vine && bud ? R('turq', 5) : R('leaf', (x & 1) ? 2 : 3);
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
      const bd = g.of, horizontal = bd.y0 === bd.y1, along = horizontal ? x - bd.x0 : y - bd.y0;
      const kerb = g.d > -3;
      let tone = kerb ? 5 : along % 12 === 0 ? 1 : along % 12 === 1 ? 4 : 3;      // cross-laid slabs, each with a lit leading edge
      if (kerb && g.d > -1 && !south) tone = 0;
      if (!kerb && g.d > -4) tone = 2;
      put(x, y, stone(x, y, tone, { joint: tone <= 1 }));
      continue;
    }
    const t = g.of, d = g.d;
    // the parapet: a low wall round the terrace. Its top is the palest stone here, a dark line outside
    // it (not on the south, where the rock face begins), its shade inside
    if (d > -1 && (north || side) && !south) { put(x, y, D(0), 4); continue; }
    if (d > -4.5) { put(x, y, stone(x, y, d > -1.8 && north ? 6 : 5), 4); continue; }
    if (d > -5.8) { put(x, y, stone(x, y, 1, { joint: true })); continue; }
    if (!t.painted) { put(x, y, D(3)); continue; }                    // laid out, not yet painted: plain stone
    // a border course inside the parapet: long plain stones, closed on the inside by one unbroken joint
    if (d > -14) { put(x, y, stone(x, y, d < -12.8 ? 2 : d > -7 ? 4 : 3)); continue; }
    if (d > -15.2) { put(x, y, stone(x, y, 1, { joint: true })); continue; }
    const f = paving(x, y, t, seed);
    if (f.joint) put(x, y, stone(x, y, 1, { joint: true }));
    else if (f.inlay) put(x, y, f.inlay === 'stud' ? R('turq', 5) : f.inlay === 'brassEdge' ? R('gold', 1) : R('gold', warm(x, y) >= 2 ? 4 : 3));
    else if (f.cloth) {
      const lit = warm(x, y) >= 2 ? 1 : 0;
      put(x, y, f.cloth === 'hem' ? R('petal', 0) : f.cloth === 'trim' ? R('gold', 2 + lit) : f.cloth === 'figure' ? R('petal', 3 + lit) : f.cloth === 'fringe' ? R('gold', 2) : f.cloth === 'fringeGap' ? R('petal', 0) : R('petal', 1 + lit));
    } else put(x, y, stone(x, y, f.tone + (f.edge ?? 0), f));
  }

  // ---- what stands on the stone darkens it: one flat shape to the south-east of each thing ----
  const steps = [0, 1, 2, 3, 4, 5, 6, 7];
  const shade = (cx, cy, rx, ry) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (!isTop(x, y) || ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      const g = top[y * w + x];
      if (g.kind !== 'terrace' || terraceDist(g.of, x + 0.5, y + 0.5) > -5.8) continue;
      // a shade is the stone two steps down its own ramp, warm or cold as the stone was
      const c = b.get(x, y)?.c, mi = steps.find((i) => M(i) === c), di = steps.find((i) => D(i) === c);
      if (mi !== undefined) put(x, y, M(Math.max(0, mi - 2))); else if (di !== undefined) put(x, y, D(Math.max(0, di - 2)));
    }
  };
  for (const p of room.props) {
    if (p.art === 'bardo.tree') {
      shade(p.x + 10, p.y + 4, 20 + (p.params?.size ?? 0) * 5, 7.5);
      // blossom that has come down: a few knots of two pixels on the stone round the foot
      for (let k = 0; k < 11; k++) {
        const a = rand01(p.seed, k, 1) * Math.PI * 2, dd = 8 + rand01(p.seed, k, 2) * 24, x = Math.round(p.x + Math.cos(a) * dd), y = Math.round(p.y + 2 + Math.sin(a) * dd * KY);
        if (!isTop(x, y) || !isTop(x + 1, y) || top[y * w + x].kind !== 'terrace' || terraceDist(top[y * w + x].of, x + 0.5, y + 0.5) > -7) continue;
        put(x, y, R('petal', 5)); put(x + 1, y, R('petal', 4));
      }
    } else if (p.art === 'bardo.hearth') shade(p.x + 6, p.y + 4, 25, 11);
    else if (p.art === 'bardo.bench') shade(p.x + 3, p.y + 2, 13, 3.4);
    else if (p.art === 'bardo.keeper') {
      // the keeper's mat: an oval of woven cloth, a dark hem, a brass band inside it
      for (let y = p.y - 6; y <= p.y + 6; y++) for (let x = p.x - 14; x <= p.x + 14; x++) {
        const u = (x + 0.5 - p.x) / 13, v = (y + 0.5 - p.y) / 5.5, q = u * u + v * v;
        if (q > 1 || !isTop(x, y)) continue;
        put(x, y, q > 0.82 ? R('petal', 0) : q > 0.6 ? R('gold', 2) : (Math.floor(x / 2) + y) % 3 === 0 ? R('petal', 3) : R('petal', 2));
      }
    } else if (p.solid) shade(p.x + 3, p.y + 1, 4.5 + p.solid.rx * 0.3, 2.1);
  }
  return b;
}
