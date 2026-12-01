// The river bank's ground, painted as one room-sized layer instead of tiles: a bank is a
// landscape, so nothing here sits on a visible grid. Water north of the shoreline, a wet
// lip where it meets the clay, then silt that dries and cracks toward the south.

import { PixelBuf } from '../../../engine/pixelbuf.js';
import { rampAt } from '../../../engine/palette.js';
import { fbm, vnoise, rand01, hashInts } from '../../../engine/rng.js';

/** @param {ReturnType<import('../../../world/room.js').buildRoom>} room */
export function paintBank(room) {
  const { w, h, shore } = room, ns = hashInts(room.noiseSeed, 0x7e44);
  const b = new PixelBuf(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = y - shore[x];   // > 0 on the bank, < 0 in the water
    if (d < 0) {
      // water: darkest in the deep, a paler band in the shallows
      const depth = -d;
      const i = depth < 3 ? 4 : depth < 8 ? 3 : depth < 22 ? 2 : depth < 60 ? 1 : 0;
      b.put(x, y, { c: rampAt('water', i), h: 0, n: [0, 0], m: 1, s: 0.7, g: 0.8 });
      continue;
    }
    // bank: wet and dark at the lip, drier and paler away from the water, in clustered patches
    const wet = Math.max(0, 1 - d / 26);
    const n = fbm(ns, x, y * 1.6, 22), n2 = vnoise(ns ^ 0x3f, x, y * 1.6, 7);
    let i = 3 + (n > 0.56 ? 1 : 0) + (n > 0.7 ? 1 : 0) - (n < 0.36 ? 1 : 0) - (wet > 0.35 ? 1 : 0) - (wet > 0.75 ? 1 : 0);
    if (n2 > 0.8 && wet < 0.5) i += 1;
    b.put(x, y, { c: rampAt('silt', Math.max(0, Math.min(6, i))), h: (n - 0.5) * 2.2, s: wet * 0.5, g: 0.6 });
    // scattered pebbles
    if (rand01(ns ^ 0x91, x >> 1, y >> 1) > 0.992 && d > 4) b.put(x, y, { c: rampAt('stone', 3 + (rand01(ns, x, y) > 0.5 ? 1 : 0)), h: 1.5 });
  }
  b.deriveNormals({ strength: 0.5 });
  return b;
}
