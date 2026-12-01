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

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (y < far[x]) {
      // the far bank: ground, with a pale lip where it meets the water, so a fire on it is
      // plainly standing on land
      const lip = far[x] - y, n = fbm(ns ^ 0xf1, x, y * 2, 18);
      b.put(x, y, { c: lip < 1.2 ? R('bone', 2) : R('silt', lip < 3 ? 4 : n > 0.58 ? 6 : 5), h: 1 + n, s: lip < 3 ? 0.4 : 0, g: 0.6 });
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
    // the near bank. It is not flat: long low swells run across it, so a fire's light breaks
    // along the ground's own shapes instead of in rings.
    const wet = Math.max(0, 1 - d / 17);
    // one ground tone, with only a few broad lighter and darker passages: calm under a fight
    const patch = fbm(ns, x, y * 1.7, 52);
    let i = 3 + (patch > 0.7 ? 1 : 0) - (patch < 0.24 ? 1 : 0);
    let hgt = 4 + (vnoise(ns ^ 0x2b, x, y * 1.9, 44) - 0.5) * 7.5 + (vnoise(ns ^ 0x2c, x, y * 1.9, 15) - 0.5) * 2.6, spec = wet * 0.55;
    if (wet > 0.72) i = 1; else if (wet > 0.3) i = 2;
    // drift lines: where the water has stood and left its edge, following the shore
    const wob = (vnoise(ns ^ 0x71, x, 0, 30) - 0.5) * 5;
    for (const [at, gap] of [[11, 0.36], [19, 0.5], [31, 0.62]]) {
      if (Math.abs(d - at - wob) < 0.6 && vnoise(ns ^ (0x80 + at), x, 0, 11) > gap) { i -= 1; hgt -= 0.8; }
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

  b.deriveNormals({ strength: 0.6 });
  return b;
}

import { RAMPS } from '../../../engine/palette.js';
const SILT = RAMPS.silt;
/** one step down the silt ramp (or unchanged if the colour is not silt) */
function darker(c) { const i = SILT.indexOf(c); return i > 0 ? SILT[i - 1] : c; }
