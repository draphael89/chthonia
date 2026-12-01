// One authored room: Apanohuayan, the near bank of the water passage. The sockets (where you
// come down, where the offering burns, where the dog will come ashore) are fixed, so the
// composition is designed; the seed varies the rest (how the shoreline wanders, which stones
// and thorn stand where, every painter's detail). DOM-free: the page, the checks and the
// capture tools all build the same room.
//
// Layout, north to south, for a 384x216 view that pans 96 px east-west and not at all
// north-south, so the far bank and the foreground are in every frame:
//   y   0-21   the far bank: other fires, and the dog
//   y  21-72   the river
//   y  72-190  the bank you fight on
//   y 190-216  thorn and boulders in the foreground, never walkable

import { createRng, hashInts, vnoise } from '../engine/rng.js';
import { boulderShape } from '../art/pieces/mictlan/props.js';
import { KY } from '../art/paintkit.js';

export const ROOM_W = 480, ROOM_H = 216;

/**
 * @typedef {{ art: string, x: number, y: number, params?: Record<string, any>, seed: number, solid?: { rx: number, ry: number }, role?: string }} Prop
 *   x, y: the prop's base point (its art anchor) in room pixels; solid: blocking ellipse around the base
 */

/** @param {number} seed */
export function buildRoom(seed) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x6a9c));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 44, y: 140 },
    fire: { x: 176, y: 130 },
    crossing: { x: 346, y: 0 },    // the tip of the spit; y filled in below
    dog: { x: 318, y: 17 },
  };

  // the near shore: water lies north of it. A spit of clay reaches out toward the dog.
  const shore = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 96) - 0.5) * 14 + (vnoise(ns ^ 0x51, x, 0, 24) - 0.5) * 6 + (vnoise(ns ^ 0x77, x, 0, 7) - 0.5) * 2.4;
    const dx = (x - sockets.crossing.x) / 21;
    const spit = 23 * Math.exp(-(dx * dx)) * (1 + 0.12 * Math.sin(x * 0.7));
    const cove = 7 * Math.exp(-(((x - 96) / 44) ** 2));
    shore[x] = 73 + wander - spit + cove;
  }
  sockets.crossing.y = Math.round(shore[sockets.crossing.x]) + 5;
  // the far shore: water lies south of it
  const far = new Float32Array(w);
  for (let x = 0; x < w; x++) far[x] = 20 + (vnoise(ns ^ 0xfa2, x, 0, 60) - 0.5) * 7 + (vnoise(ns ^ 0xfa3, x, 0, 13) - 0.5) * 2.5 + 3 * Math.exp(-(((x - sockets.dog.x) / 26) ** 2));
  // the south edge of the walkable bank
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) south[x] = 191 + (vnoise(ns ^ 0x99, x, 0, 64) - 0.5) * 12 + (vnoise(ns ^ 0xa3, x, 0, 17) - 0.5) * 4;

  /** @type {Prop[]} */
  const props = [];
  const add = (art, x, y, params = {}, solid, role) => { const p = { art, x: Math.round(x), y: Math.round(y), params, seed: hashInts(seed, Math.round(x), Math.round(y)), solid, role }; props.push(p); return p; };
  const clear = (x, y, r) => props.every((p) => !p.solid || Math.hypot(p.x - x, (p.y - y) * 1.5) > r + p.solid.rx);
  // no two boulders alike: each gets its own scale and squatness, and its footprint follows
  const boulder = (x, y, size, wet = false, o = {}) => {
    const params = { size, wet, scale: o.scale ?? rng.range(0.7, 1.3), squat: o.squat ?? rng.range(0.55, 1.55), wide: o.wide ?? rng.range(0.75, 1.35), dark: !!o.dark };
    const sh = boulderShape(params);
    return add('mictlan.boulder', x, y, params, { rx: sh.rx * 0.92, ry: Math.max(2.5, sh.ry * KY * 0.8) });
  };
  /** a big stone with one or two small ones leaning on it: how stones actually lie */
  const cluster = (x, y, size, wet = false, o = {}) => {
    const big = boulder(x, y, size, wet, o), r = big.solid.rx;
    const n = rng.int(1, 2), side = rng.chance(0.5) ? 1 : -1;
    for (let i = 0; i < n; i++) boulder(x + side * (i ? -1 : 1) * (r + rng.range(1, 5)), y + rng.range(1, 5), Math.max(0, size - 1 - i), wet, { ...o, scale: rng.range(0.6, 0.95) });
  };

  // ---- the sockets and what stands at them -----------------------------------------------
  const F = sockets.fire;
  add('mictlan.pyre', F.x, F.y, {}, { rx: 14, ry: 6 }, 'fire');
  add('mictlan.flame', F.x, F.y - 4, { size: 1 }, undefined, 'flame');
  // what was burned for you, set around the fire
  add('mictlan.shield', F.x - 27, F.y - 6, {}, { rx: 6, ry: 2.5 });
  add('mictlan.jar', F.x + 26, F.y - 9, {}, { rx: 5, ry: 2.5 });
  add('mictlan.bundle', F.x + 22, F.y + 13, {}, { rx: 7, ry: 2.5 });

  // the crossing: two pine torches and the paper banner on the spit
  const C = sockets.crossing;
  add('mictlan.torch', C.x - 15, C.y + 13, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', C.x - 15, C.y + 13 - 19, { size: 0 }, undefined, 'flame');
  add('mictlan.torch', C.x + 16, C.y + 15, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', C.x + 16, C.y + 15 - 19, { size: 0 }, undefined, 'flame');
  add('mictlan.banner', C.x + 3, C.y + 4, {}, { rx: 2, ry: 1.5 }, 'banner');

  // the far bank: the dog beside its small fire, and two other people's fires down the shore
  add('mictlan.dog', sockets.dog.x, sockets.dog.y, {}, undefined, 'dog');
  const farFires = [sockets.dog.x - 26, 118];
  farFires.forEach((x, i) => {
    const fx = x + (i ? rng.range(-8, 8) : 0), fy = far[Math.round(Math.max(0, Math.min(w - 1, fx)))] - rng.range(4, 7);
    add('mictlan.flame', fx, fy, { size: 0 }, undefined, i ? 'farfire' : 'dogfire');
  });

  // stones on the far bank, by its fires, so the fires are plainly on land
  boulder(sockets.dog.x - 42, 15, 0, false, { scale: 0.9 }); boulder(sockets.dog.x + 24, 16, 0, true, { scale: 0.8 });
  boulder(96, 14, 0, false, { scale: 1 }); boulder(140, 16, 0, true, { scale: 0.75 }); boulder(238, 13, 1, false, { scale: 0.8, squat: 0.7 });

  // ---- boulders: authored anchors that frame the play, then seeded scatter ---------------
  cluster(20, 120, 2, false, { scale: 1.1, squat: 1.15 }); boulder(16, 168, 1); boulder(54, 104, 0);   // the way down, west
  cluster(104, 88, 1, true); boulder(232, 80, 0, true); cluster(290, 87, 1, true, { squat: 0.75 });      // on the wet shore
  cluster(w - 26, 128, 2, false, { scale: 1.2 }); boulder(w - 46, 176, 1); boulder(w - 72, 100, 1, true); // the east end
  cluster(266, 160, 1, false, { scale: 1.25, squat: 0.9 }); boulder(118, 172, 0);                       // cover on the bank
  for (let i = 0; i < 12 && props.length < 64; i++) {
    const x = rng.range(60, w - 60), y = rng.range(104, 182), size = rng.chance(0.3) ? 1 : 0;
    if (Math.hypot(x - F.x, (y - F.y) * 1.5) < 62 || Math.hypot(x - sockets.entrance.x, y - sockets.entrance.y) < 40) continue;
    if (Math.abs(x - C.x) < 34 && y < 120) continue;
    if (!clear(x, y, 34)) continue;
    boulder(x, y, size);
  }

  // ---- plants --------------------------------------------------------------------------------
  // rushes at the waterline, in a few stands with gaps between
  for (let x = 8; x < w - 6; x += rng.int(6, 11)) {
    if (Math.abs(x - C.x) < 30) continue;
    if (vnoise(ns ^ 0x7e, x, 0, 46) < 0.66) continue;
    add('mictlan.reeds', x, shore[x | 0] + rng.range(-3, 5), { tall: rng.chance(0.45) });
  }
  // spined rosettes and thornbrush on the dry ground, away from the middle of the fight
  for (let i = 0; i < 26; i++) {
    const x = rng.range(24, w - 24), y = rng.range(106, 186);
    const edge = Math.min(y - 98, 190 - y) < 20 || x < 70 || x > w - 80;
    if (!edge && rng.chance(0.75)) continue;
    if (Math.hypot(x - F.x, (y - F.y) * 1.5) < 56 || !clear(x, y, 12)) continue;
    if (Math.hypot(x - sockets.entrance.x, y - sockets.entrance.y) < 34) continue;   // keep the way down open
    if (Math.abs(x - C.x) < 30 && y < C.y + 56) continue;                             // and the way to the crossing
    if (rng.chance(0.72)) add('mictlan.tzihuactli', x, y, { size: rng.int(0, 2) }, { rx: 4, ry: 2 });
    else add('mictlan.thornbrush', x, y, { size: rng.int(0, 1) }, { rx: 5, ry: 2 });
  }
  // the foreground: a quiet dark frame of boulders, thorn and spines across the bottom
  for (let x = 6; x < w; x += rng.int(32, 52)) {
    const y = south[Math.min(w - 1, x | 0)] + rng.range(6, 20), k = rng.float();
    if (k < 0.5) cluster(x, y, rng.int(1, 2), false, { dark: true });
    else if (k < 0.8) add('mictlan.thornbrush', x, y, { size: 1, dark: true });
    else add('mictlan.tzihuactli', x, y, { size: 2 });
  }

  // ---- collision: 1 = blocked, at pixel resolution ---------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    if (y < shore[x] + 4) s = 1;              // water (and the soft wet lip)
    if (y > south[x]) s = 1;                  // the thorn
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  for (const p of props) {
    if (!p.solid) continue;
    if (p.art === 'mictlan.boulder' && Math.hypot(p.x - sockets.entrance.x, p.y - sockets.entrance.y) < 16) continue;
    const { rx, ry } = p.solid;
    // whole-pixel bounds: a fractional row here would index half a room sideways
    for (let y = Math.max(0, Math.floor(p.y - ry - 2)); y <= Math.min(h - 1, Math.ceil(p.y + ry)); y++) for (let x = Math.max(0, Math.floor(p.x - rx)); x <= Math.min(w - 1, Math.ceil(p.x + rx)); x++) {
      if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) solid[y * w + x] = 1;
    }
  }

  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;
  return { id: 'mictlan.apanohuayan.bank', seed: seed >>> 0, w, h, shore, far, south, waterline, sockets, props, solid, noiseSeed: ns, camMaxY: 0 };
}

/** problems with a room, as strings; an empty list means it is playable */
export function validateRoom(room) {
  const { w, h, solid, sockets } = room, problems = [];
  const open = (p) => p.x >= 0 && p.y >= 0 && p.x < w && p.y < h && !solid[Math.round(p.y) * w + Math.round(p.x)];
  if (!open(sockets.entrance)) problems.push('entrance is blocked');
  if (!open(sockets.crossing)) problems.push('the crossing is blocked');
  // flood from the entrance on a 2 px lattice with a small body radius
  const seen = new Uint8Array(w * h), stack = [Math.round(sockets.entrance.x), Math.round(sockets.entrance.y)];
  const free = (x, y) => {
    for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 2], [0, -2]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || solid[yy * w + xx]) return false;
    }
    return true;
  };
  let area = 0;
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x] || !free(x, y)) continue;
    seen[y * w + x] = 1; area++;
    stack.push(x + 2, y, x - 2, y, x, y + 2, x, y - 2);
  }
  const reach = (p) => {
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
      if (x >= 0 && y >= 0 && x < w && y < h && seen[y * w + x]) return true;
    }
    return false;
  };
  if (!reach(sockets.crossing)) problems.push('the crossing cannot be walked to from the entrance');
  if (!reach({ x: sockets.fire.x, y: sockets.fire.y + 14 })) problems.push('the fire cannot be reached');
  if (area * 4 < w * h * 0.2) problems.push(`walkable area is small (${Math.round((area * 400) / (w * h))}% of the room)`);
  return problems;
}
