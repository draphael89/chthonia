// The ground of Apanohuayan, painted as one room-sized layer. The room (src/world/room.js)
// says what kind of land each pixel is; this file says what that land looks like.
//
// The ground is lit per pixel, and what keeps the firelight from drawing rings is the ground
// itself: packed earth with small raised forms on it (clods, low ridges, half-buried flat
// stones, the compacted lip of the path). Each form is a clean cluster of a few planes, so the
// low firelight rakes across it: the face toward the flame goes bright and warm, the back goes
// dark. Three rules decide where they go:
//  - Within about 30 px of the fire the ground is trampled flat: one calm golden pool.
//  - Relief grows stronger from 40 px out to the edge of the light, in fields with calm gaps.
//  - On the edge of the light a few larger stones (room.marks, placed by rule) catch the last of it.

import { PixelBuf } from '../../../engine/pixelbuf.js';
import { fbm, vnoise, rand01, hashInts, createRng } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { R } from '../../paintkit.js';

const WATER = { m: 1, s: 0.8, g: 0.85 };
/** height of the far bank's cut face (the room's FAR_FACE; repeated here so art never imports the world) */
const FAR_FACE = 5;
/** move a colour k steps along whichever ramp it belongs to (unchanged if it is on none) */
const step = (c, k) => {
  for (const name of ['silt', 'stone', 'umber', 'bone']) {
    const r = RAMPS[name], i = r.indexOf(c);
    if (i >= 0) return r[Math.max(0, Math.min(r.length - 1, i + k))];
  }
  return c;
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** distance from a point to a polyline (the path), and how far along it (0..1) */
function alongPath(pts, x, y) {
  let best = 1e9, at = 0, total = 0, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, len = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2));
    const d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
    if (d < best) { best = d; at = (run + len * t) / total; }
    run += len;
  }
  return { d: best, t: at };
}

/** @param {ReturnType<import('../../../world/room.js').buildRoom>} room */
export function paintBank(room) {
  const { w, h, shore, far, sockets, zone } = room, ns = hashInts(room.noiseSeed, 0x7e44);
  const b = new PixelBuf(w, h);
  const F = sockets.fire, C = sockets.crossing;
  // where the light comes from: the pyre's light sits a little behind its base
  const LX = F.x, LY = F.y - 3;
  const fireD = (x, y) => Math.hypot(x - LX, y - LY);
  /** unit vector from a point toward the fire, on the ground */
  const toFire = (x, y) => { const d = fireD(x, y) || 1; return [(LX - x) / d, (LY - y) / d]; };

  // ---- the land's swell: broad low rises and dips, cut into a few planes ----------------------
  // Off the hearth the bank is never level. Its slopes are blocked into planes (six bearings, two
  // steepnesses), so a rise has a face toward the fire and a back away from it, with a clean edge
  // between, and the light's tone steps follow the land instead of drawing circles round the fire.
  const SWELL = 30;
  const U = (x, y) => fbm(ns ^ 0x31, x, y * 1.6, SWELL) + vnoise(ns ^ 0x32, x, y * 1.6, SWELL * 0.45) * 0.35;
  const swell = (x, y, amt) => {
    if (amt <= 0) return [0, 0];
    const gx = (U(x + 2, y) - U(x - 2, y)) / 4 * SWELL, gy = (U(x, y + 2) - U(x, y - 2)) / 4 * SWELL;
    const g = Math.hypot(gx, gy);
    if (g < 0.4) return [0, 0];
    const a = Math.round(Math.atan2(-gy, -gx) / (Math.PI / 3)) * (Math.PI / 3), sl = (g < 0.9 ? 0.13 : 0.24) * amt;
    return [Math.cos(a) * sl, Math.sin(a) * sl * 0.85];
  };

  // ---- the land ----------------------------------------------------------------------------------
  const kind = new Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    kind[y * w + x] = z;
    if (z === 'far') {
      // the far bank: dark land, with a pale lip along the top of its cut face
      const lip = far[x] - FAR_FACE - y;
      if (lip < 1) b.put(x, y, { c: R('bone', 2), h: FAR_FACE, n: [0, 0.2] });
      else b.put(x, y, { c: R('silt', lip < 3 ? 3 : fbm(ns ^ 0xfb, x, y * 2, 40) < 0.4 ? 1 : 2), h: FAR_FACE, n: [0, 0] });
    } else if (z === 'farface') {
      // its face: dark clay dropping to the water, a course of paler strata, a wet line at the foot
      const up = far[x] - y;                                           // FAR_FACE at the top .. 0 at the water
      const strata = up > 2 && up < 3.2 && vnoise(ns ^ 0xf7, x, 0, 9) > 0.4;
      b.put(x, y, { c: up < 1 ? R('water', 3) : strata ? R('umber', 2) : R('silt', up > 3.4 ? 1 : 0), h: up, n: [0, 0.85], s: up < 1 ? 0.6 : 0 });
    } else if (z === 'water') {
      // the river: darkest in the channel, paler in the shallows on either side
      const dn = shore[x] - y, df = y - far[x], dd = Math.min(dn, df);
      let i = dd < 2 ? 3 : dd < 6 ? 2 : dd < 15 ? 1 : 0;
      if (dn < 1.2 && vnoise(ns ^ 0x33, x, 0, 5) > 0.42) i = 4;        // a broken pale line at the near clay
      b.put(x, y, { c: R('water', i), h: 0, n: [0, 0], ...WATER });
    } else {
      // the near bank
      const d = y - shore[x], fd = fireD(x, y);
      // the foreground falls away toward the viewer and darkens: the light pool ends before the frame does
      // (the steps down follow a slow wander, so they are drifts of shade, not ruled lines or arcs)
      const wob = (fbm(ns ^ 0xd17, x, y * 1.5, 26) - 0.5) * 16;
      const fall = smooth(174, 206, y), dim = (y + wob > 186 ? 1 : 0) + (y + wob * 0.6 > 201 ? 1 : 0) + (fd + wob * 2 > 165 ? 1 : 0);
      const sw = swell(x, y, smooth(22, 38, fd) * (z === 'path' ? 0.6 : 1) * (1 - fall * 0.5));
      const tilt = [sw[0], sw[1] + fall * 0.42];
      // the hearth: trampled flat and swept, golden next to the stones, an ash collar raked south-east
      const ax = x - F.x - 4, ay = y - F.y - 2 - ax * 0.08;
      // One golden tone, broken by trampled patches that follow no circle; its edge wanders far.
      const hearth = Math.hypot(ax / 30, ay / 13) + (vnoise(ns ^ 0xa5, x, y, 9) - 0.5) * 0.55 + (vnoise(ns ^ 0xa6, x, y, 3) - 0.5) * 0.12;
      if (hearth < 1 && z !== 'strand') {
        const trod = fbm(ns ^ 0xa7, x, y * 1.4, 10);
        b.put(x, y, { c: hearth < 0.5 && trod > 0.42 ? R('silt', 6) : trod < 0.36 ? R('silt', 4) : R('silt', 5), h: 1.5, n: [0, 0] });
        continue;
      }
      // near the fire, path and bank are one trodden ground: no path edge drawn through the pool
      const near = fd + wob < 50;
      // the mound at the landing: a few broad planes, so the torches give it a lit face and a dark one
      const mx = (x - C.x) / 22, my = (y - C.y - 14) / 18, mk = mx * mx + my * my;
      const mound = 3.5 * Math.exp(-mk);
      let mn = null;
      if (mk < 2.2) {
        const a = Math.atan2(my, mx), facet = Math.round(a / (Math.PI / 3)) * (Math.PI / 3), sl = mk < 0.25 ? 0 : mk < 1 ? 0.3 : 0.18;
        mn = [Math.cos(facet) * sl, Math.sin(facet) * sl * 0.8];
      }
      if (z === 'strand') {
        const wet = Math.max(0, 1 - d / 9);
        b.put(x, y, { c: R('silt', wet > 0.6 ? 1 : 2), h: 1.5 + mound, n: mn ?? undefined, s: 0.25 + wet * 0.4, g: 0.6 });
      } else if (z === 'hollow') {
        // a damp hollow: dark, glossy, standing water in its lowest places
        const k = ((x - room.hollow.x) / room.hollow.rx) ** 2 + ((y - room.hollow.y) / room.hollow.ry) ** 2;
        if (k < 0.42 && vnoise(ns ^ 0x402, x, y * 1.8, 9) > 0.42) b.put(x, y, { c: R('water', 1), h: 0, n: [0, 0], ...WATER });
        else b.put(x, y, { c: R('silt', k < 0.7 ? 1 : 2), h: 1, n: [0, 0], s: 0.6, g: 0.75 });
      } else if (z === 'path' || near) {
        // worn pale and smooth by everyone who came this way: the quiet ground a figure reads on
        b.put(x, y, { c: step(R('silt', near && z !== 'path' ? 3 + (fbm(ns ^ 0xa8, x, y, 12) > 0.5 ? 1 : 0) : 4), -dim), h: 2 + mound, n: mn ?? tilt });
      } else {
        // packed earth in broad patches of two tones
        const patch = fbm(ns, x, y * 1.7, 58);
        b.put(x, y, { c: step(R('silt', patch < 0.3 ? 2 : 3), -dim), h: 2 + mound, n: mn ?? tilt });
      }
    }
  }
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? kind[y * w + x] : 'out');
  const land = (z) => z === 'bank' || z === 'path' || z === 'strand';

  // ---- relief ------------------------------------------------------------------------------------
  // A form is painted the way a pixel artist paints a clod under a low light: a lit face on the
  // side toward the fire (tilted to it, one step lighter), a body that rounds gently away, and a
  // short shade on the ground behind it. The outline wanders a little so no two are the same.
  const taken = new Uint8Array(w * h);
  let formId = 0;
  /**
   * @param {number} cx @param {number} cy centre
   * @param {number} rx @param {number} ry footprint radii (screen pixels), before rotation
   * @param {number} ang rotation of the footprint
   * @param {{ hgt: number, slope: number, lit: (base: number) => number, body: (base: number, r: number) => number, face?: number, shade?: number }} o
   *   face: how much of the form, from the fire side, is the lit face (0..1); shade: length of the shade behind
   */
  const form = (cx, cy, rx, ry, ang, o) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), R0 = Math.ceil(Math.max(rx, ry)) + 3, fid = hashInts(ns, ++formId);
    const [fx, fy] = toFire(cx, cy), face = o.face ?? 0.45, shadeLen = o.shade ?? 1.6, wander = Math.min(0.4, 0.09 * Math.min(rx, ry));
    const inside = (x, y) => {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
      // the outline wanders, but a thin form wanders less, or it breaks into crumbs
      return { dx, dy, r: Math.hypot(u, v) / (1 + (vnoise(fid, x, y, 3) - 0.5) * wander) };
    };
    const painted = [];
    for (let y = Math.floor(cy - R0); y <= cy + R0; y++) for (let x = Math.floor(cx - R0); x <= cx + R0; x++) {
      if (!land(at(x, y))) continue;
      const { dx, dy, r } = inside(x, y);
      if (r > 1) continue;
      const q = b.get(x, y);
      if (!q) continue;
      const dl = Math.hypot(dx, dy) || 1, t = (dx * fx + dy * fy) / dl;        // 1 on the side toward the fire
      const lit = t > 1 - face * 2 && r > 0.3;
      // the lit face turns to the fire; the body rounds away from the centre, gently
      const n = lit ? [fx * o.slope, fy * o.slope * 0.85] : [(dx / dl) * o.slope * 0.3 * r, (dy / dl) * o.slope * 0.3 * r * 0.85];
      painted.push([x, y, { c: lit ? o.lit(q.c) : o.body(q.c, r), h: Math.min(4, (q.h ?? 2) + o.hgt * (1 - r * r * 0.5)), n, s: q.s, g: q.g }]);
    }
    for (const [x, y, spec] of painted) { b.put(x, y, spec); taken[y * w + x] = 1; }
    // the shade it throws on the ground behind it, away from the fire
    if (shadeLen > 0) for (let y = Math.floor(cy - R0); y <= cy + R0; y++) for (let x = Math.floor(cx - R0); x <= cx + R0; x++) {
      if (!land(at(x, y)) || taken[y * w + x]) continue;
      const sx = x + fx * shadeLen, sy = y + fy * shadeLen;                   // step back toward the fire
      if (inside(Math.round(sx - 0.5), Math.round(sy - 0.5)).r > 1) continue;
      const q = b.get(x, y);
      if (q) { b.put(x, y, { ...q, c: step(q.c, -1), n: q.n ?? [0, 0] }); taken[y * w + x] = 2; }
    }
  };
  const lighter = (k) => (base) => step(base, k);
  const same = (base) => base;
  const clear = (x, y, r) => {
    for (let yy = Math.floor(y - r); yy <= y + r; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || taken[yy * w + xx]) return false;
    }
    return true;
  };

  const rng = createRng(hashInts(ns, 0x2e11ef));
  // fields: relief gathers where the ground was churned, and leaves calm gaps between
  const field = (x, y) => vnoise(ns ^ 0x4f1, x, y * 1.6, 34) * 0.7 + vnoise(ns ^ 0x4f2, x, y * 1.6, 13) * 0.3;
  /** how strong relief is at a distance from the fire: none on the hearth, most at the edge of the light */
  const strength = (d) => (d < 27 ? 0 : d < 120 ? 0.3 + 0.7 * smooth(28, 95, d) : 0.55);
  for (let k = 0; k < 1500; k++) {
    const x = rng.range(12, w - 12), y = rng.range(20, h - 6), z = at(x | 0, y | 0);
    const d = fireD(x, y), s = strength(d), f = field(x, y);
    const roll = rng.float(), size = rng.float(), turn = rng.float(), shape = rng.float(), tone = rng.float();
    if (!land(z) || s === 0 || f < 0.56 - s * 0.1 || roll > s * 0.6) continue;
    if (y > 200 || (z === 'path' && shape < 0.6)) continue;
    const [fx, fy] = toFire(x, y), across = Math.atan2(fy, fx) + Math.PI / 2 + (turn - 0.5) * 1.4;
    if (shape < 0.5 || shape >= 0.86) {
      // a clod of dried earth
      const r = 3 + size * 2.6 * (0.6 + s * 0.5);
      if (!clear(x, y, r + 2)) continue;
      form(x, y, r, r * 0.65, turn * 3, { hgt: 1 + size, slope: 0.4 + s * 0.25, lit: lighter(1), body: same });
    } else if (shape < 0.72) {
      // a low ridge of packed earth, lying across the line to the fire so the light rakes along it
      const L = 5 + size * 3 * (0.6 + s * 0.6), W = 3.2 + size * 1.4;
      if (!clear(x, y, L * 0.8 + 2)) continue;
      form(x, y, L, W, across, { hgt: 1 + size * 0.6, slope: 0.4 + s * 0.2, lit: lighter(1), body: same, face: 0.5 });
    } else if (d > 40) {
      // a half-buried flat stone, now and then: a flat top, its edge toward the fire catching the light
      const r = 2.6 + size * 2.2, t = tone < 0.5 ? 3 : 2;
      if (!clear(x, y, r + 2)) continue;
      form(x, y, r, r * 0.6, turn - 0.5, { hgt: 1.2, slope: 0.5, lit: () => R('stone', t + 1), body: (c, rr) => R('stone', rr < 0.55 ? t : t - 1), face: 0.35, shade: 1.2 });
    }
  }

  // the compacted edge of the path: a low lip where feet pushed the earth aside, broken into lengths
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (at(x, y) !== 'bank' || taken[y * w + x] || fireD(x, y) < 40) continue;
    let nearPath = null;
    for (const [dx, dy] of [[0, -2], [0, 2], [-2, 0], [2, 0], [0, -1], [0, 1]]) if (at(x + dx, y + dy) === 'path') { nearPath = [dx, dy]; break; }
    if (!nearPath || vnoise(ns ^ 0x9a7, x, y, 9) < 0.55) continue;
    const q = b.get(x, y), out = [-Math.sign(nearPath[0]), -Math.sign(nearPath[1])];
    const [fx, fy] = toFire(x, y), lit = out[0] * fx + out[1] * fy < -0.3;      // the lip's inner face looks at the fire
    b.put(x, y, { c: step(q.c, lit ? 1 : 0), h: (q.h ?? 2) + 1, n: [-out[0] * 0.45, -out[1] * 0.4] });
  }

  // ---- the stepping stones: on the edge of the light, larger things that catch the last of it ----
  for (const m of room.marks ?? []) {
    const [fx, fy] = toFire(m.x, m.y), facing = Math.atan2(fy, fx);
    if (m.kind === 'stone') {
      // a broad flat stone, sunk to its shoulders: a pale lit edge, a flat grey top
      form(m.x, m.y, m.r, m.r * 0.55, m.ang, { hgt: m.h, slope: 0.6, lit: () => R('bone', 2), body: (c, r) => R('stone', r < 0.6 ? 3 : 2), face: 0.4, shade: 2.2 });
    } else if (m.kind === 'lip') {
      // a raised lip of earth curling round toward the fire: a long lit face, a dark back
      form(m.x, m.y, m.r, m.r * 0.42, facing + Math.PI / 2 + m.ang * 0.4, { hgt: m.h, slope: 0.65, lit: lighter(2), body: same, face: 0.5, shade: 2.4 });
    } else {
      // the shoulder of a buried rock: a broad face square to the fire
      form(m.x, m.y, m.r, m.r * 0.62, m.ang, { hgt: m.h, slope: 0.65, lit: () => R('bone', 2), body: (c, r) => R('stone', r < 0.5 ? 2 : 1), face: 0.5, shade: 2.4 });
    }
  }

  // footprints down the path, away from the hearth: others came this way, to the fire and on
  let side = 1;
  for (let k = 0; k + 1 < room.path.length; k++) {
    const [x0, y0] = room.path[k], [x1, y1] = room.path[k + 1], len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    for (let s = 2; s < len; s += 7) {
      side = -side;
      if (rng.chance(0.45)) continue;                                  // worn away in places
      const px = Math.round(x0 + ux * s - uy * side * 2.4 + rng.range(-0.6, 0.6)), py = Math.round(y0 + uy * s + ux * side * 1.7 + rng.range(-0.6, 0.6));
      if (fireD(px, py) < 44) continue;
      for (const [dx, dy] of Math.abs(ux) > Math.abs(uy) ? [[0, 0], [1, 0], [2, 0]] : [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        if (at(px + dx, py + dy) !== 'path' || taken[(py + dy) * w + px + dx]) continue;
        const q = b.get(px + dx, py + dy);
        if (q) b.tint(px + dx, py + dy, step(q.c, -1));
      }
    }
  }

  b.deriveNormals({ strength: 0.6 });

  // last, a cleanup pass a pixel artist would make by hand: a land pixel that matches none of
  // its eight neighbours (in colour and in the way it faces) is a crumb, and takes the look of
  // the neighbour most of the others share. Marks are clusters; a lone pixel is noise.
  const key = (x, y) => { const o = (y * w + x) * 4; return ((b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2]) * 4099 + b.data[o + 2] * 257 + b.data[o + 3]; };
  const fixes = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!land(at(x, y))) continue;
    const k = key(x, y), count = new Map();
    let alone = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const kk = key(x + dx, y + dy);
      if (kk === k) { alone = false; break; }
      if (land(at(x + dx, y + dy)) && (dx === 0 || dy === 0)) count.set(kk, [(count.get(kk)?.[0] ?? 0) + 1, x + dx, y + dy]);
    }
    if (!alone || !count.size) continue;
    const [, sx, sy] = [...count.values()].sort((p, q) => q[0] - p[0])[0];
    fixes.push([x, y, sx, sy]);
  }
  for (const [x, y, sx, sy] of fixes) {
    const o = (y * w + x) * 4, so = (sy * w + sx) * 4;
    for (let c = 0; c < 3; c++) b.color[o + c] = b.color[so + c];
    b.data[o + 2] = b.data[so + 2]; b.data[o + 3] = b.data[so + 3];
  }

  // pebbles, after the cleanup so it leaves them be: about thirty, in groups of two or three,
  // most at the water's edge and along the path. Each is two pixels of one stone tone over a
  // two-pixel dark foot, so it reads as a mark, not a speck.
  const prng = createRng(hashInts(ns, 0x9eb));
  let laid = 0;
  for (let k = 0; k < 400 && laid < 30; k++) {
    const gx = prng.range(14, w - 14), gy = prng.range(40, 196), z = at(gx | 0, gy | 0);
    const byWater = z === 'strand', byPath = z === 'bank' && [[0, -4], [0, 4]].some(([dx, dy]) => at((gx | 0) + dx, (gy | 0) + dy) === 'path');
    if (!(byWater || (byPath && prng.chance(0.6))) || fireD(gx, gy) < 44) continue;
    const n = prng.chance(0.5) ? 2 : 3, t = prng.chance(0.5) ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const px = Math.round(gx + i * 3 + prng.range(-0.8, 0.8)), py = Math.round(gy + prng.range(-1.6, 1.6));
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => land(at(px + dx, py + dy)) && taken[(py + dy) * w + px + dx] === 0)) continue;
      const [fx] = toFire(px, py);
      for (const dx of [0, 1]) {
        b.put(px + dx, py, { c: R('stone', t), h: 3, n: [fx * 0.3, -0.25] });
        const q = b.get(px + dx, py + 1);
        if (q) b.put(px + dx, py + 1, { ...q, c: R('silt', 0), n: [0, 0] });
      }
      laid++;
    }
  }
  return b;
}

/** where a mark (room.marks) blocks light, for the occluder map: the stone itself, a little lower */
export const markCaster = (m) => ({ dx: 0, dy: 0, rx: m.r * 0.8, ry: m.r * 0.4, h: Math.max(1, Math.floor(m.h + 1)) });
