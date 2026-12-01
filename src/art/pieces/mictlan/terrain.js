// The ground of Apanohuayan, painted as one room-sized layer instead of tiles: a bank is a
// landscape, so nothing here sits on a visible grid. North to south: the far bank, the river,
// a wet lip of clay, silt that dries and cracks as it leaves the water.
//
// Discipline: tone changes come in clusters (a patch, a crack cell, a pebble), never per
// pixel, and the open middle of the bank is kept calm so a fight reads on top of it.

import { PixelBuf } from '../../../engine/pixelbuf.js';
import { fbm, vnoise, rand01, hashInts, createRng } from '../../../engine/rng.js';
import { R } from '../../paintkit.js';

const WATER = { m: 1, s: 0.8, g: 0.85 };

/** @param {ReturnType<import('../../../world/room.js').buildRoom>} room */
export function paintBank(room) {
  const { w, h, shore, far, sockets } = room, ns = hashInts(room.noiseSeed, 0x7e44);
  const b = new PixelBuf(w, h);
  const F = sockets.fire;

  // dried-mud cells: nearest and second-nearest site on a jittered grid
  const CELL = 19;
  const site = (cx, cy) => [(cx + 0.15 + 0.7 * rand01(ns ^ 0xc1, cx, cy)) * CELL, (cy + 0.15 + 0.7 * rand01(ns ^ 0xc2, cx, cy)) * CELL * 0.62];
  const cells = (x, y) => {
    const gx = Math.floor(x / CELL), gy = Math.floor(y / (CELL * 0.62));
    let d1 = 1e9, d2 = 1e9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const [sx, sy] = site(gx + i, gy + j), d = Math.hypot(x - sx, (y - sy) * 1.6);
      if (d < d1) { d2 = d1; d1 = d; id = hashInts(gx + i, gy + j); } else if (d < d2) d2 = d;
    }
    return { edge: d2 - d1, id };
  };

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y < far[x]) {
      // the far bank: almost lost to the dark, a paler lip where it meets the water
      const lip = far[x] - y, n = fbm(ns ^ 0xf1, x, y * 2, 18);
      b.put(x, y, { c: R('silt', lip < 1.5 ? 2 : n > 0.6 ? 2 : 1), h: 1, s: lip < 3 ? 0.4 : 0, g: 0.6 });
      continue;
    }
    const d = y - shore[x];   // > 0 on the near bank, < 0 in the water
    if (d < 0) {
      // the river: darkest in the channel, paler in the shallows on either side
      const dn = -d, df = y - far[x], dd = Math.min(dn, df);
      let i = dd < 2 ? 3 : dd < 6 ? 2 : dd < 15 ? 1 : 0;
      // a broken pale line where the water touches the near clay
      if (dn < 1.2 && vnoise(ns ^ 0x33, x, 0, 5) > 0.42) i = 4;
      b.put(x, y, { c: R('water', i), h: 0, n: [0, 0], ...WATER });
      continue;
    }
    // the near bank
    const wet = Math.max(0, 1 - d / 17);
    const dry = Math.max(0, Math.min(1, (d - 30) / 40));
    const patch = fbm(ns, x, y * 1.7, 34);
    let i = 3 + (patch > 0.6 ? 1 : 0) - (patch < 0.34 ? 1 : 0);
    let hgt = 1, spec = wet * 0.55;
    if (wet > 0.72) i = 1; else if (wet > 0.3) i = 2;
    // cracks: the dry clay breaks into cells; each cell takes one tone, the gaps go dark
    if (dry > 0 && wet <= 0.3) {
      // only in patches, and each crack is a broken hairline, not a drawn grid
      const c = cells(x, y), on = vnoise(ns ^ 0x5d, x, y * 1.6, 52) < dry * 0.5;
      if (on) {
        if (c.edge < 0.62 && vnoise(ns ^ 0x6e, x, y, 9) > 0.3) { i -= 1; hgt = 0; }
        else if ((c.id & 7) === 0) i += 1;
      }
    }
    // the fire has burned here before: a scorched, ashy skirt around it
    const fd = Math.hypot((x - F.x) / 27, (y - F.y) / 12);
    if (fd < 1) { i = fd < 0.72 ? 1 : 2; spec = 0; if (rand01(ns ^ 0xa5, x >> 1, y >> 1) > 0.9) i = 3; }
    b.put(x, y, { c: R('silt', Math.max(0, Math.min(6, i))), h: hgt, s: spec, g: 0.55 });
  }

  // footprints: others came down here, went to the fire, and on to the crossing
  const rng = createRng(hashInts(ns, 0xf007));
  const C = sockets.crossing, E = sockets.entrance;
  const path = [[E.x - 20, E.y + 4], [E.x + 30, E.y - 2], [F.x - 10, F.y + 22], [F.x + 60, F.y + 6], [C.x - 4, C.y + 34], [C.x + 2, C.y + 8]];
  let side = 1, carry = 0;
  for (let k = 0; k + 1 < path.length; k++) {
    const [x0, y0] = path[k], [x1, y1] = path[k + 1], len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    for (let s = carry; s < len; s += 7) {
      if (rng.chance(0.22)) { side = -side; continue; }       // worn away in places
      const px = Math.round(x0 + ux * s - uy * side * 2.2 + rng.range(-0.6, 0.6)), py = Math.round(y0 + uy * s + ux * side * 1.6 + rng.range(-0.6, 0.6));
      for (const [dx, dy] of Math.abs(ux) > Math.abs(uy) ? [[0, 0], [1, 0], [2, 0]] : [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        const q = b.get(px + dx, py + dy);
        if (q && q.m === 0) b.put(px + dx, py + dy, { ...q, c: darker(q.c), h: 0 });
      }
      side = -side;
    }
    carry = 0;
  }

  // pebbles: small water-worn stones, each a cluster with a lit cap and a dark foot
  for (let k = 0; k < 150; k++) {
    const x = rng.int(4, w - 5), y = rng.int(0, h - 4);
    const q = b.get(x, y);
    if (!q || q.m !== 0 || y < shore[x] + 1) continue;
    const near = y - shore[x] < 22;
    if (!near && rng.chance(0.62)) continue;                    // most gather by the water
    if (Math.hypot(x - F.x, (y - F.y) * 1.6) < 46 && rng.chance(0.7)) continue;
    const big = rng.chance(0.3), t = rng.int(3, 4);
    b.put(x, y, { c: R('stone', t + 1), h: 2.4 });
    b.put(x + 1, y, { c: R('stone', t), h: 2.4 });
    if (big) { b.put(x, y + 1, { c: R('stone', t), h: 2 }); b.put(x + 1, y + 1, { c: R('stone', t - 1), h: 2 }); b.put(x + 2, y, { c: R('stone', t - 1), h: 2 }); }
    b.put(x, y + (big ? 2 : 1), { c: R('silt', 0), h: 0 }); b.put(x + 1, y + (big ? 2 : 1), { c: R('silt', 0), h: 0 });
  }

  b.deriveNormals({ strength: 0.55 });
  return b;
}

import { RAMPS } from '../../../engine/palette.js';
const SILT = RAMPS.silt;
/** one step down the silt ramp (or unchanged if the colour is not silt) */
function darker(c) { const i = SILT.indexOf(c); return i > 0 ? SILT[i - 1] : c; }
