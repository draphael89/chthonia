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
import { fbm, vnoise, hashInts, createRng } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { R } from '../../paintkit.js';
import { getArt } from '../../registry.js';

const WATER = { m: 1, s: 0.38, g: 0.65 };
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

// Long, broken crests turn around the head of the landing and trail downstream. The gaps
// leave space for the animated fire reflections. Every stroke retains the water material.
function paintCurrents(buf, room, rng) {
  const { w, shore, far } = room;
  for (const [depth, stretch, tone] of [[0.18, 18, 3], [0.35, 32, 3], [0.57, 27, 4], [0.82, 15, 4]]) {
    const offset = rng.range(0, 5);
    for (let x = -30; x < w; ) {
      const length = rng.int(5, stretch), gap = rng.int(15, 46);
      for (let i = 0; i < length; i++) {
        const wx = x + i;
        if (wx < 0 || wx >= w) continue;
        const curve = 1.5 * Math.sin(wx / 31 + offset) + Math.sin(i / length * Math.PI);
        const y = Math.round(far[wx] + (shore[wx] - far[wx]) * depth + curve);
        const accent = i > length * 0.4 && i < length * 0.67;
        buf.put(wx, y, { c: R('water', tone + (accent ? 1 : 0)), n: [0, 0], ...WATER });
        if (i > length * 0.18 && i < length * 0.76) {
          buf.put(wx, y + 1, { c: R('water', tone - 1), n: [0, 0], ...WATER });
        }
      }
      x += length + gap;
    }
  }
}

// A cropped escarpment rises behind the opposite bank. Fractures share a prevailing
// slant; the shelf in front stays clear around the sheltered dog and its small fire.
function paintFarBluffs(buf, room, rng) {
  for (const [start, widths] of [[-5, [17, 13, 21, 10]], [126, [12, 21, 16]], [215, [20, 12, 11]], [363, [16, 21, 12]]]) {
    let x = start;
    for (const width of widths) {
      const foot = Math.round(room.far[Math.max(0, x)]) - rng.int(9, 14);
      const ridge = x + Math.round(width * 0.58), toe = ridge + rng.int(1, 4);
      const back = rng.int(5, 9), lip = rng.int(2, 4);
      const face = { c: R('obsidian', 2), h: 6, n: [-0.35, -0.15] };
      const seam = { c: R('obsidian', 3), h: 6, n: [-0.4, -0.15] };
      buf.poly([[x - back, -1], [ridge - 3, -1], [toe, foot - lip], [x, foot]], face);
      buf.poly([[ridge - 3, -1], [x + width - back, -1], [x + width, foot - 4],
        [toe, foot - lip]], { c: R('indigo', 1), h: 5, n: [0.4, 0] });
      if (width > 15) buf.line(x + 1, foot - 1, toe - 3, foot - lip, seam);
      x += width;
    }
  }
}

// Low exposed shale, broken by long shallow steps. The rims are only a pixel high;
// these are layers of the ground itself, so the combat silhouettes still have room.
function paintStrata(buf, landAt, rng) {
  const beds = [[-6, 119, 85, 11], [29, 179, 57, 6], [87, 98, 66, 5],
    [201, 182, 86, 9], [247, 104, 56, 5], [291, 140, 71, 7],
    [354, 191, 94, 9], [416, 124, 77, 7]];
  for (const [left, y, width, depth] of beds) {
    const tilt = rng.range(-0.075, 0.05), phase = rng.range(0, 6);
    for (let i = 0; i < width; i++) {
      const x = left + i, t = i / width;
      const contour = y + i * tilt + 2.2 * Math.sin(t * Math.PI * 1.7 + phase);
      const top = Math.floor(contour + Math.abs(t - 0.4) * 4);
      const thickness = Math.floor(Math.min(1, t * 6, (1 - t) * 3) * depth);
      for (let j = 0; j < thickness; j++) {
        const py = top + j;
        if (landAt(x, py) !== 'bank') continue;
        const seam = j === 0 && (i < width * 0.34 || i > width * 0.64);
        const lower = j >= thickness - 2;
        buf.put(x, py, { c: R('obsidian', seam ? 4 : lower ? 1 : 2), h: lower ? 1 : 2,
          n: lower ? [0.1, 0.4] : [-0.08, -0.17], s: seam ? 0.25 : 0.05, g: 0.6 });
      }
    }
  }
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

  // distance from the fire as the bands see it: lobed by a large slow wander (about +-15 px), so
  // the edge between two bands is a shape of the ground, never a circle round the fire
  const bandR = (x, y) => Math.hypot(x - LX, (y - LY) * 1.15) + (fbm(ns ^ 0xb4d, x, y * 1.4, 30) - 0.5) * 34 + (vnoise(ns ^ 0xb4e, x, y, 9) - 0.5) * 6;

  // ---- the land ----------------------------------------------------------------------------------
  const kind = new Array(w * h);
  // the far fires: only near them does the far shore keep a lit rim
  const farFires = room.props.filter((p) => p.role === 'farfire' || p.role === 'dogfire').map((p) => p.x);
  const nearFarFire = (x) => farFires.some((fx) => Math.abs(fx - x) < 16);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const zz = zone(x, y), z = zz === 'hollow' ? 'bank' : zz;          // the hollow is plain bank now
    kind[y * w + x] = z;
    if (z === 'far') {
      // the far bank: dark land, with a pale lip along the top of its cut face
      const lip = far[x] - FAR_FACE - y;
      // the lip is a line only by the far fires; elsewhere it breaks into dark clusters and gaps
      if (lip < 1) b.put(x, y, { c: nearFarFire(x) ? R('bone', 2) : vnoise(ns ^ 0xf3, x, 0, 11) > 0.55 ? R('silt', 1) : R('silt', 3), h: FAR_FACE, n: [0, 0.2] });
      else b.put(x, y, { c: R('silt', lip < 3 ? 3 : fbm(ns ^ 0xfb, x, y * 2, 40) < 0.4 ? 1 : 2), h: FAR_FACE, n: [0, 0] });
    } else if (z === 'farface') {
      // its face: dark clay dropping to the water, a course of paler strata, a wet line at the foot
      const up = far[x] - y;                                           // FAR_FACE at the top .. 0 at the water
      const strata = up > 2 && up < 3.2 && vnoise(ns ^ 0xf7, x, 0, 9) > 0.4;
      const wetLine = up < 1 && (nearFarFire(x) || vnoise(ns ^ 0xf4, x, 0, 13) > 0.6);
      b.put(x, y, { c: wetLine ? R('water', 3) : up < 1 ? R('water', 1) : strata ? R('umber', 2) : R('silt', up > 3.4 ? 1 : 0), h: up, n: [0, 0.85], s: up < 1 ? 0.6 : 0 });
    } else if (z === 'water') {
      // the river: darkest in the channel, paler in the shallows on either side
      const dn = shore[x] - y, df = y - far[x], dd = Math.min(dn, df);
      const bank = vnoise(ns ^ 0x615, x, 0, 32);
      // Pale silt shelves curve into dark open water. Their edges describe the shape
      // below the surface while the live specular highlights move across it.
      const shelf = dn - 9 * bank - 3 * Math.sin(x * 0.045);
      let i = shelf < 3 ? 4 : shelf < 10 ? 3 : dd < 10 ? 2 : 1;
      if (df < 2.5) i = 1;
      if (dn < 1.2 && vnoise(ns ^ 0x33, x, 0, 11) > 0.45) i = 4;       // a broken pale line at the near clay, in lengths
      b.put(x, y, { c: R('water', i), h: 0, n: [0, 0], ...WATER });
    } else {
      // the near bank
      const d = y - shore[x], fd = fireD(x, y);
      // the foreground falls away toward the viewer and darkens: the light pool ends before the frame does
      // (the steps down follow a slow wander, so they are drifts of shade, not ruled lines or arcs)
      const wob = (fbm(ns ^ 0xd17, x, y * 1.5, 26) - 0.5) * 16;
      const fall = smooth(174, 206, y), dim = (y + wob > 186 ? 1 : 0) + (y + wob * 0.6 > 201 ? 1 : 0) + (fd + wob * 2 > 165 ? 1 : 0);
      // Ground near the fire is trampled smooth. Away from it the wash cuts through
      // the rougher stone and the firelight catches the silt in warmer patches.
      const rr = bandR(x, y);
      // Rain carried the ash downslope in long drifts. Running these through the
      // different firelit bands avoids a disk of brown in the centre of the arena.
      const drift = 136 + 20 * Math.sin(x * 0.021 - 1.7) - (x - F.x) * 0.12;
      const wash = Math.abs(y - drift) + (vnoise(ns ^ 0xed, x, y * 2, 23) - 0.5) * 15;
      const band = rr < 20 ? 0 : rr < 62 ? 1 : rr < 104 ? 2 : 3;
      const sw = band === 1 || band === 2 ? swell(x, y, (z === 'path' ? 0.6 : 1) * (1 - fall * 0.5)) : [0, 0];
      const tilt = [sw[0], sw[1] + fall * 0.42];
      if (band === 0 && z !== 'strand') {
        const trod = fbm(ns ^ 0xa7, x, y * 1.4, 13);
        b.put(x, y, { c: trod > 0.62 ? R('silt', 5) : R('silt', 4), h: 1.5, n: [0, 0] });
        continue;
      }
      // the mound at the landing: a few broad planes, so the torches give it a lit face and a dark one
      const mx = (x - C.x) / 22, my = (y - C.y - 14) / 18, mk = mx * mx + my * my;
      const mound = 3.5 * Math.exp(-mk);
      let mn = null;
      if (mk < 2.2) {
        const a = Math.atan2(my, mx), facet = Math.round(a / (Math.PI / 3)) * (Math.PI / 3), sl = mk < 0.25 ? 0 : mk < 1 ? 0.3 : 0.18;
        mn = [Math.cos(facet) * sl, Math.sin(facet) * sl * 0.8];
      }
      const patch = fbm(ns, x, y * 1.7, 40);
      if (z === 'strand') {
        const wet = Math.max(0, 1 - d / 9);
        b.put(x, y, { c: wet > 0.6 ? R('obsidian', 3) : R('silt', 3), h: 1.5 + mound, n: mn ?? undefined, s: 0.25 + wet * 0.4, g: 0.6 });
      } else if (band === 1) {
        b.put(x, y, { c: wash < 12 ? R('silt', 5) : wash < 29 ? R('silt', 4) : R('stone', patch > 0.62 ? 3 : 2), h: 2 + mound, n: mn ?? tilt });
      } else if (band === 2) {
        b.put(x, y, { c: wash < 19 ? R('silt', 4) : wash < 32 ? R('silt', 3) : R('stone', patch < 0.44 ? 2 : 3), h: 2 + mound, n: mn ?? tilt });
      } else if (z === 'path') {
        // worn pale and smooth by everyone who came this way: the quiet ground a figure reads on
        b.put(x, y, { c: step(R('stone', 4), -Math.min(1, dim)), h: 2 + mound, n: mn ?? tilt });
      } else {
        b.put(x, y, { c: wash < 25 ? R('silt', 3) : step(R('stone', patch < 0.3 ? 2 : 3), -Math.min(1, dim)), h: 2 + mound, n: mn ?? tilt });
      }
    }
  }
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? kind[y * w + x] : 'out');
  const land = (z) => z === 'bank' || z === 'path' || z === 'strand';

  paintFarBluffs(b, room, createRng(hashInts(ns, 0xb1aff)));
  paintCurrents(b, room, createRng(hashInts(ns, 0xbed)));
  paintStrata(b, at, createRng(hashInts(ns, 0x51a7e)));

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
  // The edges of the middle band are drawn by things in the ground, not by the light alone: low
  // ridges along its inner edge, clods and flat stones along its outer edge, each spaced along the
  // edge with gaps, lit faces toward the fire. Nothing else small stands in the pool.
  // walk out from the fire along a bearing to where the band edge really lies
  const edgeAt = (a, edge) => { for (let r = 10; r < 130; r += 1) { const x = LX + Math.cos(a) * r, y = LY + Math.sin(a) * r / 1.15; if (bandR(x, y) >= edge) return [x, y]; } return null; };
  const ring = (edge, n, chance, place) => {
    const off = rng.range(0, 6.3);
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2 + rng.range(-0.15, 0.15), roll = rng.float(), size = rng.float(), pt = edgeAt(a, edge);
      if (!pt || roll > chance || !land(at(pt[0] | 0, pt[1] | 0)) || pt[1] > 198) continue;
      place(pt[0], pt[1], a, size);
    }
  };
  // inner edge: short ridges lying round the fire, their lit faces drawing the core's edge
  ring(24, 9, 0.6, (x, y, a, size) => {
    const L = 5 + size * 2.5;
    if (!clear(x, y, L * 0.8 + 2)) return;
    form(x, y, L, 3.2 + size, a + Math.PI / 2, { hgt: 1, slope: 0.42, lit: same, body: same, face: 0.5, shade: 1.4 });
  });
  // outer edge: wedge-shaped clods and the odd flat stone, larger, a little way apart
  ring(62, 13, 0.65, (x, y, a, size) => {
    const r = 4.5 + size * 2.5;
    if (!clear(x, y, r + 2)) return;
    if (size > 0.75) form(x, y, r, r * 0.6, a, { hgt: 1.2, slope: 0.5, lit: () => R('umber', 3), body: (c, rr) => R('umber', rr < 0.55 ? 2 : 1), face: 0.4, shade: 2 });
    else form(x, y, r, r * 0.62, a + Math.PI / 2, { hgt: 1 + size, slope: 0.55, lit: same, body: same, face: 0.5, shade: 2 });
  });
  // outer band: a few large patches of ground that tilt to the fire and still catch it
  for (let i = 0, n = 5, off = rng.range(0, 6.3); i < n; i++) {
    const a = off + (i / n) * Math.PI * 2 + rng.range(-0.3, 0.3), rad = rng.range(76, 92);
    const cx = LX + Math.cos(a) * rad, cy = LY + Math.sin(a) * rad / 1.15;
    if (!land(at(cx | 0, cy | 0)) || cy > 196) continue;
    form(cx, cy, 15, 8, a + Math.PI / 2, { hgt: 0.5, slope: 0.22, lit: same, body: same, face: 0.75, shade: 0 });
  }

  // ---- the stepping stones: on the edge of the light, larger things that catch the last of it ----
  for (const m of room.marks ?? []) {
    const [fx, fy] = toFire(m.x, m.y), facing = Math.atan2(fy, fx);
    if (m.kind === 'stone') {
      // a broad flat stone, sunk to its shoulders: a pale lit edge, a flat grey top
      form(m.x, m.y, m.r, m.r * 0.55, m.ang, { hgt: m.h, slope: 0.6, lit: () => R('umber', 3), body: (c, r) => R('umber', r < 0.6 ? 2 : 1), face: 0.5, shade: 2.2 });
    } else if (m.kind === 'lip') {
      // a raised lip of earth curling round toward the fire: a long lit face, a dark back
      form(m.x, m.y, m.r, m.r * 0.42, facing + Math.PI / 2 + m.ang * 0.4, { hgt: m.h, slope: 0.65, lit: lighter(1), body: same, face: 0.5, shade: 2.4 });
    } else {
      // the shoulder of a buried rock: a broad face square to the fire
      form(m.x, m.y, m.r, m.r * 0.62, m.ang, { hgt: m.h, slope: 0.65, lit: () => R('umber', 3), body: (c, r) => R('stone', r < 0.5 ? 2 : 1), face: 0.55, shade: 2.4 });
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
      if (fireD(px, py) < 70) continue;
      for (const [dx, dy] of Math.abs(ux) > Math.abs(uy) ? [[0, 0], [1, 0], [2, 0]] : [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        if (at(px + dx, py + dy) !== 'path' || taken[(py + dy) * w + px + dx]) continue;
        const q = b.get(px + dx, py + dy);
        if (q) b.tint(px + dx, py + dy, step(q.c, -1));
      }
    }
  }

  // ---- shadows: what stands near the fire throws a short dark wedge straight away from it ------
  const shadowAt = (x0, y0, ux, uy, len, w0, c) => {
    const px = -uy, py = ux;
    for (let y = Math.floor(y0 - len - w0); y <= y0 + len + w0; y++) for (let x = Math.floor(x0 - len - w0); x <= x0 + len + w0; x++) {
      if (!land(at(x, y))) continue;
      const vx = x + 0.5 - x0, vy = (y + 0.5 - y0) * 2, a = vx * ux + vy * uy, cr = vx * px + vy * py;   // the ground is seen at half depth
      if (a < 0 || a > len || Math.abs(cr) > w0 * (1 - 0.72 * (a / len))) continue;
      const q = b.get(x, y);
      if (q) { b.put(x, y, { ...q, c, n: q.n ?? [0, 0] }); taken[y * w + x] = 3; }
    }
  };
  for (const p of room.props) {
    if (p.role === 'flame' || p.role === 'dog' || p.role === 'fire' || p.mirror !== undefined) continue;
    const def = getArt(p.art), cast = typeof def.cast === 'function' ? def.cast({ ...def.params, ...p.params }) : def.cast;
    const d = fireD(p.x, p.y);
    if (!cast || d > 105 || d < 6) continue;
    const dl = Math.hypot(p.x - LX, (p.y - LY) * 2), uxn = (p.x - LX) / dl, uy = ((p.y - LY) * 2) / dl;   // away from the fire, in ground depth
    const len = Math.max(8, Math.min(20, cast.h * 0.75 * (0.75 + 0.4 * smooth(30, 100, d))));
    shadowAt(p.x, p.y - 1, uxn, uy, len, Math.max(2.5, cast.rx * 0.85), R('indigo', 1));
  }
  // the hearth stones break the inner halo: each throws a short crisp wedge outward
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.2, sx = Math.cos(a) * 12.5, sy = Math.sin(a) * 12.5;
    if (sy >= 0 && Math.abs(sx) <= 9) continue;                     // the open front of the ring has no stones
    const gx = F.x + sx, gy = F.y - 3 + sy * 0.5, l = Math.hypot(sx, sy);
    shadowAt(gx + (sx / l) * 2.5, gy + (sy / l) * 1.25, sx / l, sy / l, 6, 2, R('silt', 2));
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
  for (let k = 0; k < 400 && laid < 12; k++) {
    const gx = prng.range(14, w - 14), gy = prng.range(40, 196), z = at(gx | 0, gy | 0);
    const byWater = z === 'strand', byPath = z === 'bank' && [[0, -4], [0, 4]].some(([dx, dy]) => at((gx | 0) + dx, (gy | 0) + dy) === 'path');
    if (!byWater || byPath || fireD(gx, gy) < 60) continue;
    const n = prng.chance(0.5) ? 2 : 3, t = prng.chance(0.5) ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const px = Math.round(gx + i * 3 + prng.range(-0.8, 0.8)), py = Math.round(gy + prng.range(-1.6, 1.6));
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => land(at(px + dx, py + dy)) && taken[(py + dy) * w + px + dx] === 0)) continue;
      const [fx] = toFire(px, py);
      for (const dx of [0, 1]) {
        b.put(px + dx, py, { c: R('umber', t), h: 3, n: [fx * 0.3, -0.25] });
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
