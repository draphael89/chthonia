// One authored room: the river bank. The sockets (where you enter, where the fire burns,
// where the ford leaves) are fixed, so the composition is designed; the seed varies the
// rest (the shoreline's wander, which stones and reeds stand where, every painter's detail).
// DOM-free: the page, the checks and the capture tools all build the same room.

import { createRng, hashInts, vnoise } from '../engine/rng.js';

export const ROOM_W = 576, ROOM_H = 320;

/**
 * @typedef {{ art: string, x: number, y: number, params?: Record<string, any>, seed: number, solid?: { rx: number, ry: number } }} Prop
 *   x, y: the prop's base point (its art anchor) in room pixels; solid: blocking ellipse around the base
 */

/** @param {number} seed */
export function buildRoom(seed) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x6a9c));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 56, y: 214 },
    fire: { x: 252, y: 186 },
    ford: { x: 452, y: 0 },     // y filled in below: where the ford meets the bank
    exit: { x: 486, y: 30 },    // the far end of the ford
  };

  // water lies north of the shore; the bank bulges toward the fire and dips into a cove west of it
  const shore = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 110) - 0.5) * 34 + (vnoise(ns ^ 0x51, x, 0, 27) - 0.5) * 9 + (vnoise(ns ^ 0x77, x, 0, 9) - 0.5) * 3;
    const bulge = 16 * Math.exp(-(((x - 300) / 120) ** 2)) - 14 * Math.exp(-(((x - 120) / 60) ** 2));
    shore[x] = 100 - bulge + wander;
  }
  sockets.ford.y = Math.round(shore[sockets.ford.x]) + 6;

  // the south edge: a thicket of reeds and boulders the player cannot push through
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) south[x] = h - 44 + (vnoise(ns ^ 0x99, x, 0, 70) - 0.5) * 22 + (vnoise(ns ^ 0xa3, x, 0, 19) - 0.5) * 6;

  /** @type {Prop[]} */
  const props = [];
  const add = (art, x, y, params = {}, solid) => props.push({ art, x: Math.round(x), y: Math.round(y), params, seed: hashInts(seed, Math.round(x), Math.round(y)), solid });

  // sockets
  add('mictlan.hearth', sockets.fire.x, sockets.fire.y, {}, { rx: 11, ry: 6 });
  add('mictlan.torch', sockets.ford.x - 22, sockets.ford.y + 4, {}, { rx: 3, ry: 2 });
  add('mictlan.torch', sockets.ford.x + 24, sockets.ford.y + 1, {}, { rx: 3, ry: 2 });

  // the ford: flat stones stepping out across the water
  const stones = 7;
  for (let i = 0; i < stones; i++) {
    const t = (i + 0.5) / stones;
    const x = sockets.ford.x + (sockets.exit.x - sockets.ford.x) * t + rng.range(-3, 3);
    const y = sockets.ford.y - 10 + (sockets.exit.y - sockets.ford.y + 10) * t + rng.range(-2, 2);
    add('mictlan.fordstone', x, y, { size: rng.int(0, 2) });
  }

  // boulders: a few authored anchors that frame the fire, the rest scattered by the seed
  const boulderAt = (x, y, size) => add('mictlan.boulder', x, y, { size }, { rx: [7, 11, 17][size], ry: [4, 6, 8][size] });
  boulderAt(150, 150, 2); boulderAt(176, 160, 0);
  boulderAt(356, 232, 1);
  boulderAt(26, 150, 2); boulderAt(40, 262, 1);
  boulderAt(w - 30, 170, 2); boulderAt(w - 52, 250, 1);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(70, w - 70), y = rng.range(150, h - 70);
    if (Math.hypot(x - sockets.fire.x, (y - sockets.fire.y) * 1.6) < 62) continue;
    if (Math.hypot(x - sockets.entrance.x, y - sockets.entrance.y) < 40) continue;
    boulderAt(x, y, rng.int(0, 1));
  }

  // reeds: along the waterline, and a deep stand across the south edge
  for (let x = 10; x < w - 6; x += rng.int(9, 22)) {
    if (Math.abs(x - sockets.ford.x) < 34) continue;
    if (rng.chance(0.42)) continue;
    add('mictlan.reeds', x, shore[x | 0] + rng.range(-5, 7), { tall: rng.chance(0.4) });
  }
  for (let x = 4; x < w; x += rng.int(7, 13)) {
    const y = south[Math.min(w - 1, x | 0)] + rng.range(4, 34);
    add('mictlan.reeds', x, y, { tall: true });
  }

  // ---- collision: 1 = blocked, at pixel resolution ---------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    if (y < shore[x] + 5) s = 1;              // water (and the soft wet lip)
    if (y > south[x]) s = 1;                  // the reed thicket
    if (x < 14 || x > w - 14) s = 1;
    solid[y * w + x] = s;
  }
  for (const p of props) {
    if (p.art === 'mictlan.fordstone') {
      // stones are walkable islands in the water
      for (let y = Math.max(0, p.y - 9); y <= Math.min(h - 1, p.y + 5); y++) for (let x = Math.max(0, p.x - 12); x <= Math.min(w - 1, p.x + 12); x++) {
        if (((x - p.x) / 12) ** 2 + ((y - p.y + 2) / 7) ** 2 <= 1) solid[y * w + x] = 0;
      }
    }
  }
  for (const p of props) {
    if (!p.solid) continue;
    const { rx, ry } = p.solid;
    for (let y = Math.max(0, p.y - ry - 2); y <= Math.min(h - 1, p.y + ry); y++) for (let x = Math.max(0, p.x - rx); x <= Math.min(w - 1, p.x + rx); x++) {
      if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) solid[y * w + x] = 1;
    }
  }
  // the ford mouth: keep a walkable neck from the bank onto the first stone
  for (let y = sockets.ford.y - 16; y <= sockets.ford.y + 6; y++) for (let x = sockets.ford.x - 9; x <= sockets.ford.x + 11; x++) {
    if (y >= 0 && y < h && x >= 0 && x < w) solid[y * w + x] = 0;
  }

  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;
  return { id: 'mictlan.bank', seed: seed >>> 0, w, h, shore, south, waterline, sockets, props, solid, noiseSeed: ns };
}

/** problems with a room, as strings; an empty list means it is playable */
export function validateRoom(room) {
  const { w, h, solid, sockets } = room, problems = [];
  const open = (p) => p.x >= 0 && p.y >= 0 && p.x < w && p.y < h && !solid[Math.round(p.y) * w + Math.round(p.x)];
  if (!open(sockets.entrance)) problems.push('entrance is blocked');
  if (!open(sockets.exit)) problems.push('exit is blocked');
  // flood from the entrance on a 2 px lattice with a 3 px body radius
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
  if (!reach(sockets.exit)) problems.push('the ford cannot be walked from the entrance');
  if (!reach({ x: sockets.fire.x, y: sockets.fire.y + 14 })) problems.push('the fire cannot be reached');
  if (area * 4 < w * h * 0.22) problems.push(`walkable area is small (${Math.round((area * 400) / (w * h))}% of the room)`);
  return problems;
}
