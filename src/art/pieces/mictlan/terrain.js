// The ground of Apanohuayan, painted as one room-sized layer. The room (src/world/room.js)
// says what kind of land each pixel is; this file says what that land looks like.
//
// Two rules keep it reading as painted ground and not as a lit plane:
//  - Tone changes come in shapes with a reason: a path worn pale, a hollow gone dark and wet,
//    a shelf with a lit lip and a dark foot. The open ground between them is calm.
//  - The land is divided into plates (irregular patches, about 17x10 px). Each plate has one
//    tilt, and the light pass lights the whole plate from its centre (see pixelbuf.setCell),
//    so firelight steps from plate to plate along seams that belong to the ground.

import { PixelBuf } from '../../../engine/pixelbuf.js';
import { fbm, vnoise, rand01, hashInts, createRng } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { R } from '../../paintkit.js';

const WATER = { m: 1, s: 0.8, g: 0.85 };
const SILT = RAMPS.silt;
/** height of the far bank's cut face (the room's FAR_FACE; repeated here so art never imports the world) */
const FAR_FACE = 5;
/** one step down the silt ramp (or unchanged if the colour is not silt) */
const darker = (c) => { const i = SILT.indexOf(c); return i > 0 ? SILT[i - 1] : c; };

/** @param {ReturnType<import('../../../world/room.js').buildRoom>} room */
export function paintBank(room) {
  const { w, h, shore, far, sockets, zone, shelfFoot, shelfHeight } = room, ns = hashInts(room.noiseSeed, 0x7e44);
  const b = new PixelBuf(w, h);
  b.ensureExtra();
  const F = sockets.fire, C = sockets.crossing;

  // ---- plates ---------------------------------------------------------------------------------
  const CW = 17, CH = 10;
  const plate = (x, y) => {
    // membership is decided in a warped space, so plate edges wander instead of running straight
    const wx = x + (vnoise(ns ^ 0xa1, x, y, 38) - 0.5) * 16, wy = y + (vnoise(ns ^ 0xa2, x, y, 38) - 0.5) * 9;
    const gx = Math.floor(wx / CW), gy = Math.floor(wy / CH);
    let best = 1e9, sx = 0, sy = 0, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const px = (gx + i + 0.2 + 0.6 * rand01(ns ^ 0xc1, gx + i, gy + j)) * CW, py = (gy + j + 0.2 + 0.6 * rand01(ns ^ 0xc2, gx + i, gy + j)) * CH;
      const d = Math.hypot(wx - px, (wy - py) * 1.5);
      if (d < best) { best = d; sx = px; sy = py; id = hashInts(gx + i, gy + j, 0x9d); }
    }
    return { sx, sy, id };
  };
  /** paint one land pixel as part of its plate: one tilt per plate, lit from the plate's centre */
  const land = (x, y, c, hgt, o = {}) => {
    const p = plate(x, y);
    const tone = o.calm ? 0 : (p.id % 6 === 0 ? 1 : p.id % 7 === 0 ? -1 : 0);
    const i = SILT.indexOf(c), col = i >= 0 && tone ? SILT[Math.max(0, Math.min(SILT.length - 1, i + tone))] : c;
    b.put(x, y, { c: col, h: hgt, n: [(rand01(ns ^ 0xd1, p.id) - 0.5) * 0.13, (rand01(ns ^ 0xd2, p.id) - 0.5) * 0.13], s: o.s ?? 0, g: o.g ?? 0.55 });
    b.setCell(x, y, p.sx - (x + 0.5), p.sy - (y + 0.5));
  };

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    if (z === 'far') {
      // the far bank: land, with a pale lip along the top of its cut face
      const lip = far[x] - FAR_FACE - y;
      if (lip < 1) b.put(x, y, { c: R('bone', 2), h: FAR_FACE, n: [0, 0.2] });
      else land(x, y, R('silt', lip < 3 ? 4 : 3), FAR_FACE);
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
    } else if (z === 'shelftop') {
      land(x, y, R('silt', 2), shelfHeight(x));
    } else if (z === 'shelfface') {
      // the cut bank behind the fire: a pale lip, a face of clay with rain-cut runnels, a dark foot
      const hS = shelfHeight(x), up = shelfFoot(x) - y;               // hS at the lip .. 0 at the ground
      const runnel = hS > 6 && vnoise(ns ^ 0x5f2, x, 0, 3.2) > 0.76 && up < hS - 2 && up > 1.5;
      const c = up > hS - 1.3 ? R('silt', 6) : up < 1.2 ? R('umber', 1) : runnel ? R('umber', 1) : R('umber', up > hS * 0.55 ? 3 : 2);
      b.put(x, y, { c, h: up, n: [0, up > hS - 1.3 ? 0.3 : 0.88] });
    } else {
      // the near bank
      const d = y - shore[x], foot = shelfFoot(x);
      const mound = 3.5 * Math.exp(-(((x - C.x) / 22) ** 2 + ((y - C.y - 14) / 18) ** 2));
      const under = foot !== null && shelfHeight(x) > 2 ? y - foot : 99;    // how far below the shelf's foot
      if (under < 2.2) { land(x, y, R('silt', under < 1.1 ? 0 : 1), 1, { calm: true }); continue; }   // its contact shadow
      // where the fire has burned before: ash, raked off toward the south-east
      const ax = x - F.x - 9, ay = y - F.y - 3 - ax * 0.1, fd = (ax / 26) ** 2 + (ay / 10.5) ** 2;
      if (fd < 1 && y > F.y - 7) { const fleck = rand01(ns ^ 0xa5, x >> 1, y >> 1) > 0.9; land(x, y, fleck ? R('bone', 1) : R('silt', fd < 0.6 ? 1 : 2), 1.5, { calm: true }); continue; }
      if (z === 'strand') {
        const wet = Math.max(0, 1 - d / 9);
        land(x, y, R('silt', wet > 0.6 ? 1 : 2), 1.5 + mound, { s: 0.25 + wet * 0.4, g: 0.6 });
      } else if (z === 'hollow') {
        // a damp hollow: dark, glossy, standing water in its lowest places
        const k = ((x - room.hollow.x) / room.hollow.rx) ** 2 + ((y - room.hollow.y) / room.hollow.ry) ** 2;
        if (k < 0.42 && vnoise(ns ^ 0x402, x, y * 1.8, 9) > 0.42) b.put(x, y, { c: R('water', 1), h: 0, n: [0, 0], ...WATER });
        else land(x, y, R('silt', k < 0.7 ? 1 : 2), 1, { calm: true, s: 0.6, g: 0.75 });
      } else if (z === 'path') {
        // worn pale and smooth by everyone who came this way: the quiet ground a figure reads on
        land(x, y, R('silt', 4), 2 + mound, { calm: true });
      } else {
        const patch = fbm(ns, x, y * 1.7, 58);
        land(x, y, R('silt', patch < 0.26 ? 2 : 3), 2 + mound);
      }
    }
  }

  // footprints down the path: others came this way, to the fire and on to the landing
  const rng = createRng(hashInts(ns, 0xf007));
  let side = 1;
  for (let k = 0; k + 1 < room.path.length; k++) {
    const [x0, y0] = room.path[k], [x1, y1] = room.path[k + 1], len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    for (let s = 2; s < len; s += 7) {
      side = -side;
      if (rng.chance(0.3)) continue;                                   // worn away in places
      const px = Math.round(x0 + ux * s - uy * side * 2.4 + rng.range(-0.6, 0.6)), py = Math.round(y0 + uy * s + ux * side * 1.7 + rng.range(-0.6, 0.6));
      for (const [dx, dy] of Math.abs(ux) > Math.abs(uy) ? [[0, 0], [1, 0], [2, 0]] : [[0, 0], [0, 1], [1, 0], [1, 1]]) {
        if (px + dx < 0 || py + dy < 0 || px + dx >= w || py + dy >= h || zone(px + dx, py + dy) !== 'path') continue;
        const q = b.get(px + dx, py + dy);
        if (q) b.tint(px + dx, py + dy, darker(q.c));
      }
    }
  }

  // pebbles: small water-worn stones gathered at the strand, each a cluster with a lit cap and a dark foot
  for (let k = 0; k < 120; k++) {
    const x = rng.int(4, w - 5), y = rng.int(0, h - 4), z = zone(x, y);
    if (z !== 'strand' && !(z === 'bank' && rng.chance(0.2))) continue;
    if (zone(x + 2, y + 2) !== z || Math.hypot(x - F.x, (y - F.y) * 1.6) < 50) continue;
    const big = rng.chance(0.3), t = rng.int(3, 4);
    const stone = (X, Y, i, hh) => { const q = b.get(X, Y); if (q && q.m === 0) { b.put(X, Y, { c: R('stone', i), h: hh }); b.setCell(X, Y, 0, 0); } };
    stone(x, y, t + 1, 2.4); stone(x + 1, y, t, 2.4);
    if (big) { stone(x, y + 1, t, 2); stone(x + 1, y + 1, t - 1, 2); stone(x + 2, y, t - 1, 2); }
    for (const dx of [0, 1]) { const q = b.get(x + dx, y + (big ? 2 : 1)); if (q && q.m === 0) b.tint(x + dx, y + (big ? 2 : 1), R('silt', 0)); }
  }

  b.deriveNormals({ strength: 0.6 });
  return b;
}
