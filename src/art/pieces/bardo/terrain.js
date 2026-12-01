// The Bardo's ground and its far distance, painted in two buffers.
//
//   paintSky()     what lies beyond and below the terraces: banks of cloud lit from the north,
//                  pale where the light is and going down to deep indigo and stars in the south.
//                  Flat tones with scalloped edges, as a pixel artist cuts cloud. It is drawn
//                  unlit (MATERIAL.sky) and moves at half the camera's pace, so it reads as far.
//   paintBardo()   the terraces themselves: the stone you walk on, the kerb round it, the rock
//                  face under every south-facing edge and the ragged underside below that.
//
// The light here has no source (docs/LORE.md), so nothing is shaded by a lamp: every tone is
// chosen by the painter. The floor is one tone with joints one step darker, a few slabs a step
// lighter or darker, and the ways out marked by a lighter run of slabs. Calm on purpose: the
// figures are the darkest things on it. DOM-free and deterministic.

import { PixelBuf, MATERIAL } from '../../../engine/pixelbuf.js';
import { hashInts, rand01, vnoise } from '../../../engine/rng.js';
import { R, KY } from '../../paintkit.js';
import { FACE, UNDER, groundAt, terraceDist } from '../../../world/bardo.js';

const P = (i) => R('pearl', i);
/** the sky's buffer: big enough for the camera's whole travel at half pace (see bardo camera in the game) */
export const SKY_W = 768, SKY_H = 432, SKY_PACE = 0.5;

/**
 * The far distance. Twelve banks from north (top) to south: each a flat tone, each nearer bank's
 * top edge a row of rounded heads standing into the paler bank behind it, with a one-pixel rim of
 * that paler bank's own light along the heads. Stars only in the deepest four.
 * @param {number} seed
 */
export function paintSky(seed) {
  const b = new PixelBuf(SKY_W, SKY_H);
  const tones = [R('dawn', 4), R('dawn', 3), R('dawn', 2), R('dawn', 1), R('dawn', 0), R('indigo', 5), R('indigo', 4), R('indigo', 3), R('indigo', 2), R('indigo', 1), R('indigo', 0), R('void', 0)];
  const base = [22, 52, 84, 118, 154, 192, 230, 270, 310, 350, 392];
  // each boundary: a run of cloud heads, wider and taller toward the viewer
  const edge = base.map((y0, i) => {
    const top = new Float32Array(SKY_W).fill(y0);
    const wide = 22 + i * 5, tall = 9 + i * 1.6;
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
  for (let x = 0; x < SKY_W; x++) {
    let band = 0;
    for (let y = 0; y < SKY_H; y++) {
      while (band < edge.length && y + 0.5 >= edge[band][x]) band++;
      // the rim: the first pixel of a bank, where it stands clear of its own base line, in the tone two banks paler
      const rim = band > 0 && band < 9 && y - 1 + 0.5 < edge[band - 1][x] && edge[band - 1][x] < base[band - 1] - 1.5;
      // inside a bank, a second row of heads a little way down, one tone paler: the bank has depth, it is not a stripe
      let puff = false;
      if (band > 0 && band < 10 && !rim) {
        const top0 = edge[band - 1][x], depth = y + 0.5 - top0, cell = Math.floor((x + band * 37) / (18 + band * 3)), cxp = (cell + 0.5) * (18 + band * 3) - band * 37;
        const r = (9 + band * 1.5) * (0.6 + 0.7 * rand01(seed ^ 0x9aff, cell, band)), u = (x + 0.5 - cxp) / r, lift = 3.5 * Math.sqrt(Math.max(0, 1 - u * u));
        puff = Math.abs(u) < 1 && depth > 9 - lift && depth < 10.5 - lift * 0.35 && rand01(seed ^ 0x9afe, cell, band) < 0.62;
      }
      b.put(x, y, { c: rim || puff ? tones[Math.max(0, band - (rim ? 2 : 1))] : tones[band], h: 0, n: [0, 0], m: MATERIAL.sky });
    }
  }
  // a few long thin clouds lying over the banks, each one tone paler than what it lies on: nearer than the banks, and still
  for (let k = 0; k < 26; k++) {
    const cx = rand01(seed ^ 0xc10d, k, 1) * SKY_W, cy = 30 + rand01(seed ^ 0xc10d, k, 2) * (SKY_H - 90), len = 22 + rand01(seed ^ 0xc10d, k, 3) * 46, thick = 1.2 + rand01(seed ^ 0xc10d, k, 4) * 1.6;
    for (let x = Math.floor(cx - len); x <= Math.ceil(cx + len); x++) {
      const u = (x + 0.5 - cx) / len, half = thick * (1 - u * u);
      if (x < 0 || x >= SKY_W || half < 0.45) continue;
      for (let y = Math.round(cy - half); y <= Math.round(cy + half * 0.6); y++) {
        if (y < 0 || y >= SKY_H) continue;
        const here = tones.indexOf(b.get(x, y)?.c ?? -1);
        if (here > 0) b.put(x, y, { c: tones[here - 1], h: 0, n: [0, 0], m: MATERIAL.sky });
      }
    }
  }
  // Other ground, far off: a few small islands standing in the cloud, each a flat shape two banks
  // darker than the bank behind it, with its top edge caught by the light. They say how far the
  // distance goes, and that the terraces are not the only ones.
  for (const [ix, iy, half, deep] of [[96, 118, 26, 20], [330, 70, 17, 13], [612, 96, 34, 24], [720, 214, 22, 17], [44, 262, 30, 22], [470, 300, 19, 15]]) {
    const at = tones.indexOf(b.get(ix, iy)?.c ?? -1);
    if (at < 1) continue;
    const body = tones[Math.min(tones.length - 1, at + 2)], lip = tones[Math.max(0, at - 1)], sp = (c) => ({ c, h: 0, n: [0, 0], m: MATERIAL.sky });
    for (let x = -half; x <= half; x++) {
      const u = x / half, cell = Math.floor((ix + x) / 4);
      // a flat top with a low rise in it, and an underside that hangs deepest near the middle, in blocks four pixels wide
      const rise = Math.round(2.5 * Math.max(0, 1 - Math.abs(u * 1.6 + 0.3)));
      const hang = Math.round(deep * (1 - u * u) * (0.45 + 0.55 * rand01(seed ^ 0x151e, cell, iy)));
      for (let y = -rise; y <= hang; y++) b.put(ix + x, iy + y, sp(y === -rise ? lip : body));
    }
  }
  // stars, in the deep south only: a sparse scatter, most a single pixel, a few with four short arms
  for (let gy = 0; gy * 22 < SKY_H; gy++) for (let gx = 0; gx * 26 < SKY_W; gx++) {
    if (rand01(seed ^ 0x57a2, gx, gy) > 0.42) continue;
    const x = gx * 26 + Math.floor(rand01(seed ^ 0x57a3, gx, gy) * 24) + 1, y = gy * 22 + Math.floor(rand01(seed ^ 0x57a4, gx, gy) * 20) + 1;
    if (x < 2 || y < 2 || x >= SKY_W - 2 || y >= SKY_H - 2) continue;
    let band = 0; while (band < edge.length && y + 0.5 >= edge[band][x]) band++;
    if (band < 8 || y + 4 >= (edge[band] ? edge[band][x] : SKY_H) || y - 4 < edge[band - 1][x]) continue;   // well inside one deep bank
    const big = rand01(seed ^ 0x57a5, gx, gy) < 0.14, spec = (c) => ({ c, h: 0, n: [0, 0], m: MATERIAL.sky });
    b.put(x, y, spec(big ? R('dawn', 4) : R('dawn', band > 9 ? 2 : 1)));
    if (big) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.put(x + dx, y + dy, spec(R('dawn', 0)));
  }
  return b;
}

/** px from a joint line through the hearth, measured on the screen (the ground is seen at KY) */
function jointGap(fx, fy, a) {
  const dx = Math.cos(a), dy = Math.sin(a) * KY, l = Math.hypot(dx, dy);
  return Math.abs(fx * dy - fy * KY * dx) / l;
}

/**
 * The hearth terrace's floor: the tone (a pearl step) of one pixel. A plain apron under the fire,
 * two rings of cut stones round it, then slabs in running bond; the four ways out are a lighter
 * run laid in stack bond, so each has two unbroken lines leading the eye along it.
 */
function hearthFloor(x, y, t, seed) {
  const fx = x + 0.5 - t.cx, fy = (y + 0.5 - t.cy) / KY, rr = Math.hypot(fx, fy), ang = Math.atan2(fy, fx);
  const ring = (n, phase) => { const step = (Math.PI * 2) / n, k = Math.round((ang - phase) / step); return { gap: jointGap(fx, fy, k * step + phase), k: Math.floor((ang - phase) / step) }; };
  // The fire's light is in the stone: the apron under it is the warmest, the first ring of cut
  // stones a step cooler, the second the terrace's own pale stone. Each step ends at a joint, so
  // the pool has the paving's edges and not a lamp's rings.
  if (rr < 31) return { warm: 5 };
  if (rr < 32.8) return { tone: 2 };
  if (rr < 52) { const j = ring(12, 0); return j.gap < 0.75 ? { tone: 2 } : { warm: 4 }; }
  if (rr < 53.8) return { tone: 2 };
  if (rr < 76) { const j = ring(20, Math.PI / 20); return j.gap < 0.75 ? { tone: 3 } : { tone: 5 }; }
  if (rr < 78.6) return { tone: 2 };
  // the field: slabs 28 x 14 on the screen; the row through the terrace's middle is whole
  const row = Math.floor((y - (t.cy - 7)) / 14), inRowY = y - (t.cy - 7) - row * 14;
  const ns = Math.abs(fx) < 14, ew = row === 0;
  const off = ns || ew ? 0 : (row & 1 ? 14 : 0);
  const col = Math.floor((x - (t.cx - 14) + off) / 28), inRowX = x - (t.cx - 14) + off - col * 28;
  if (inRowY === 0 || inRowX === 0) return { tone: 2 };
  if (ns || ew) return { tone: 4 };
  // one slab in fourteen a tone paler; none darker (a darker slab reads as a missing one)
  return { tone: rand01(seed ^ 0x51ab, col, row) > 0.93 ? 4 : 3 };
}

/**
 * @param {ReturnType<import('../../../world/bardo.js').buildBardo>} room
 * @returns {PixelBuf} the ground layer; empty wherever there is only open air
 */
export function paintBardo(room) {
  const { w, h } = room, b = new PixelBuf(w, h), seed = room.noiseSeed;
  // which pixels are a top face, and of what
  const top = new Array(w * h).fill(null);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) top[y * w + x] = groundAt(x + 0.5, y + 0.5);
  const isTop = (x, y) => x >= 0 && y >= 0 && x < w && y < h && top[y * w + x] !== null;
  const put = (x, y, c) => b.put(x, y, { c, h: 0, n: [0, 0] });

  // ---- the rock under every south-facing edge: a face in three courses, then a ragged underside ----
  // how far the rock hangs under a column: deepest under the middle of its terrace, in steps eleven pixels wide
  const teeth = (x) => {
    let u = 1; for (const t of room.terraces) { const k = Math.abs(x + 0.5 - t.cx) / t.rx; if (k < u) u = k; }
    const cell = Math.floor(x / 11), a = rand01(seed ^ 0x7ee7, cell, 0);
    return Math.round((UNDER + 14) * (1 - u * u * 0.85) * (0.55 + 0.45 * a));
  };
  for (let x = 0; x < w; x++) {
    let k = 1e9, bridge = false;
    for (let y = 0; y < h; y++) {
      const g = top[y * w + x];
      if (g) { k = 0; bridge = g.kind === 'bridge'; continue; }
      k++;
      if (bridge) {   // a deck is thin: a few pixels of edge and no rock under it
        if (k <= 5) put(x, y, P(k === 1 ? 1 : k === 5 ? 0 : 2));
        continue;
      }
      if (k <= FACE) {
        const course = Math.floor((k - 1) / 7), inCourse = (k - 1) % 7;
        const upright = (x + course * 9 + Math.floor(vnoise(seed ^ 0x90, x, course * 31, 40) * 6)) % 19 === 0;
        let tone = course === 0 ? 2 : course === 1 ? (vnoise(seed ^ 0x91, x, y, 22) > 0.62 ? 1 : 2) : 1;
        if (k === 1 || inCourse === 6 || upright) tone = 0;
        put(x, y, P(tone));
      } else {
        // the rock the terrace stands on: it narrows as it goes down, in long uneven steps, with a
        // paler west face on each step so it reads as stone and not as a row of teeth
        const hang = teeth(x), kk = k - FACE;
        if (kk <= hang) put(x, y, kk > hang - 2 ? R('indigo', 1) : rand01(seed ^ 0x7ee9, Math.floor(x / 11), 0) < 0.4 && (x % 11) < 3 ? P(1) : P(0));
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
      // a deck of cross-laid slabs between two low kerbs
      const kerb = g.d > -3;
      let tone = kerb ? 5 : along % 12 === 0 ? 2 : 3;
      if (kerb && g.d > -1 && !south) tone = 1;                       // its outer line, except where the edge face begins
      if (!kerb && g.d > -4) tone = 2;                                // the kerb's shade on the deck
      put(x, y, P(tone));
      continue;
    }
    const t = g.of, d = g.d;
    // the kerb: four pixels of lighter stone round the terrace, a dark line outside it (not on the
    // south, where the rock face begins) and its shade inside
    if (d > -1 && (north || side) && !south) { put(x, y, P(1)); continue; }
    if (d > -4.5) { put(x, y, P(d > -1.6 && north ? 6 : 5)); continue; }
    if (d > -5.6) { put(x, y, P(2)); continue; }
    if (!t.painted) { put(x, y, P(3)); continue; }                    // laid out, not yet painted: plain stone
    // a border course inside the kerb: plain stone, closed on the inside by one unbroken line
    if (d > -14) { put(x, y, P(3)); continue; }
    if (d > -15.2) { put(x, y, P(2)); continue; }
    const f = hearthFloor(x, y, t, seed);
    put(x, y, f.warm ? R('bone', f.warm) : P(f.tone));
  }

  // ---- what stands on the stone darkens it: one flat shape to the south-east of each thing, the
  // light being in the north-west. Painted, not cast: the Bardo's light has no lamp to cast from.
  const shade = (cx, cy, rx, ry, to) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (!isTop(x, y) || ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      const g = top[y * w + x];
      if (g.kind !== 'terrace' || terraceDist(g.of, x + 0.5, y + 0.5) > -5.6) continue;
      put(x, y, P(to));
    }
  };
  const pool = (cx, cy, rx, ry, c) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      if (!isTop(x, y) || ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 > 1) continue;
      const g = top[y * w + x];
      // light lies on the slabs and leaves the joints dark, so the paving still reads through it
      if (g.kind !== 'terrace' || terraceDist(g.of, x + 0.5, y + 0.5) > -5.6 || b.get(x, y)?.c === P(2)) continue;
      put(x, y, c);
    }
  };
  for (const p of room.props) {
    if (p.art === 'bardo.tree') {
      shade(p.x + 9, p.y + 3, 17 + (p.params?.size ?? 0) * 4, 6.5, 2); shade(p.x + 4, p.y + 1, 7, 3, 1);
      // blossom that has come down: a few knots of two pixels on the stone round the foot
      for (let k = 0; k < 9; k++) {
        const a = rand01(p.seed, k, 1) * Math.PI * 2, d = 8 + rand01(p.seed, k, 2) * 22, x = Math.round(p.x + Math.cos(a) * d), y = Math.round(p.y + 2 + Math.sin(a) * d * KY);
        if (!isTop(x, y) || !isTop(x + 1, y) || top[y * w + x].kind !== 'terrace' || terraceDist(top[y * w + x].of, x + 0.5, y + 0.5) > -7) continue;
        put(x, y, R('petal', 4)); put(x + 1, y, R('petal', 3));
      }
    } else if (p.art === 'bardo.hearth') shade(p.x + 5, p.y + 3, 24, 11, 3);
    else if (p.art === 'bardo.post' || p.art === 'bardo.brazier') shade(p.x + 3, p.y + 1, 4.5, 2, 1);
    else if (p.art === 'bardo.bench') shade(p.x + 3, p.y + 2, 13, 3.4, 2);
    else if (p.art === 'bardo.keeper') {
      // the keeper's mat: an oval of woven cloth, a dark hem, a pale band inside it, a lit edge to the north-west
      const rx = 13, ry = 5.5;
      for (let y = p.y - 6; y <= p.y + 6; y++) for (let x = p.x - 14; x <= p.x + 14; x++) {
        const u = (x + 0.5 - p.x) / rx, v = (y + 0.5 - p.y) / ry, q = u * u + v * v;
        if (q > 1 || !isTop(x, y)) continue;
        put(x, y, q > 0.8 ? R('petal', u + v < -0.3 ? 2 : 0) : q > 0.5 ? R('bone', 4) : R('petal', 1));
      }
      shade(p.x + 3, p.y + 1, 5.5, 2.2, 0);
    }
    else if (p.art === 'bardo.lamp') {
      // a lit lamp lays a small pool at its own foot, in two flat steps; a dark one only its shade
      if (p.params?.lit) { pool(p.x, p.y + 1, 17, 7.5, P(4)); pool(p.x, p.y + 1, 11, 4.6, R('dawn', 2)); pool(p.x, p.y + 1, 5.5, 2.2, R('turq', 7)); }
      shade(p.x + 3, p.y + 1, 4.5, 2, 1);
    }
  }
  return b;
}
