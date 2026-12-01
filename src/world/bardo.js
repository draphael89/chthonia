// The Bardo: the waiting place, and the hub. Six terraces of dressed stone standing in open air,
// joined by bridges, three screens wide and three tall. Nothing is fought here. Authored, like
// the river bank: every shape below has a job, and the seed only varies what is inside the
// shapes (which slab is a tone darker, how a tree's crown is cut). DOM-free: the page, the
// checks and the capture tools build the same place.
//
// The plan, north to south (docs/LORE.md, "What the hub is made of"):
//   the grove and the overlook   two terraces nearest the light in the north
//   the forge, the hearth, the yard   the middle row; you wake beside the hearth
//   the way down                 the south terrace, where the light gives out, and the stair that
//                                goes on down from its south edge (walking onto it is the descent)
// The fire and the head of that stair are on one line, about 230 px apart: the walk every run begins with.
//
// Only the hearth terrace is painted so far. The other five are laid out, walkable and drawn as
// plain stone, so the whole place can be walked and judged for size before it is painted.

import { createRng, hashInts } from '../engine/rng.js';

export const BARDO_W = 1152, BARDO_H = 648;
/** px of rock face shown under a terrace's south-facing edges, and of ragged underside below that */
export const FACE = 22, UNDER = 16;
/** px inside a terrace's edge that feet may not go (the kerb) */
const KERB = 5;

/**
 * A terrace: a rectangle with its corners cut, in ground pixels as drawn (the three-quarter
 * view is already in the numbers: `ry` is the half-depth as it appears on screen).
 * @typedef {{ id: string, name: string, cx: number, cy: number, rx: number, ry: number, cut: number, painted?: boolean }} Terrace
 */
/** @type {Terrace[]} */
export const TERRACES = [
  { id: 'hearth', name: 'the hearth', cx: 576, cy: 324, rx: 140, ry: 74, cut: 30, painted: true },
  { id: 'forge', name: 'the forge', cx: 196, cy: 324, rx: 112, ry: 70, cut: 28 },
  { id: 'yard', name: 'the yard', cx: 956, cy: 324, rx: 112, ry: 70, cut: 28 },
  // (the two northern terraces stand far enough off that nothing of their undersides hangs into the hearth's sky)
  { id: 'grove', name: 'the grove', cx: 424, cy: 90, rx: 128, ry: 62, cut: 26 },
  { id: 'overlook', name: 'the overlook', cx: 728, cy: 90, rx: 128, ry: 62, cut: 26 },
  { id: 'descent', name: 'the way down', cx: 576, cy: 556, rx: 100, ry: 54, cut: 24 },
];
/**
 * A bridge: a straight deck between two terraces, `half` px to either side of its line. `stair`:
 * the painter steps it (it is walked as a slope).
 * @typedef {{ id: string, x0: number, y0: number, x1: number, y1: number, half: number, stair?: boolean }} Bridge
 */
/** @type {Bridge[]} */
export const BRIDGES = [
  { id: 'west', x0: 296, y0: 324, x1: 448, y1: 324, half: 13 },
  { id: 'east', x0: 704, y0: 324, x1: 856, y1: 324, half: 13 },
  // the north way: one stem up from the hearth, and a crossbar between the two northern terraces
  { id: 'north', x0: 576, y0: 90, x1: 576, y1: 262, half: 13 },
  { id: 'crossbar', x0: 540, y0: 90, x1: 612, y1: 90, half: 12 },
  // the way down: broader than the others, and a stair
  { id: 'south', x0: 576, y0: 386, x1: 576, y1: 514, half: 21, stair: true },
  // the stair down off the south terrace's edge, into the dark: walking onto it is the descent
  // (it runs to the room's last row: every row of it that can be stood on has a step painted under it)
  { id: 'down', x0: 576, y0: 598, x1: 576, y1: BARDO_H, half: 17, stair: true },
];

/**
 * Those who wait, and where each one's lamp stands on the hearth terrace (px from its centre):
 * the keeper's by the way down, the smith's by the way west to the forge, the swordhand's by the
 * way east to the yard, the gardener's and the watcher's either side of the way north.
 */
export const RESIDENT_LAMPS = [['keeper', -100, 44], ['smith', -122, -16], ['swordhand', 122, -14], ['gardener', -22, -58], ['watcher', 58, -50]];

/** how far outside a terrace's edge a point is (negative inside), in px */
export function terraceDist(t, x, y) {
  const dx = Math.abs(x - t.cx), dy = Math.abs(y - t.cy);
  return Math.max(dx - t.rx, dy - t.ry, (dx + dy - (t.rx + t.ry - t.cut)) * Math.SQRT1_2);
}
/** how far outside a bridge's deck a point is (negative on it) */
export function bridgeDist(b, x, y) {
  const horizontal = b.y0 === b.y1;
  const along = horizontal ? Math.max(b.x0 - x, x - b.x1) : Math.max(b.y0 - y, y - b.y1);
  const across = (horizontal ? Math.abs(y - b.y0) : Math.abs(x - b.x0)) - b.half;
  return Math.max(along, across);
}

/**
 * What stands at a pixel of the place: `top` (a terrace's or a bridge's upper face, with how far
 * inside its edge), or nothing (open air). The painter and the collision both ask.
 * @returns {{ kind: 'terrace' | 'bridge', of: Terrace | Bridge, d: number } | null}
 */
export function groundAt(x, y) {
  let best = null;
  for (const t of TERRACES) { const d = terraceDist(t, x, y); if (d < 0 && (!best || d < best.d)) best = { kind: 'terrace', of: t, d }; }
  if (best) return best;
  for (const b of BRIDGES) { const d = bridgeDist(b, x, y); if (d < 0 && (!best || d < best.d)) best = { kind: 'bridge', of: b, d }; }
  return best;
}

/**
 * @typedef {{ art: string, x: number, y: number, params?: Record<string, any>, seed: number, solid?: { rx: number, ry: number }, role?: string }} Prop
 */

/**
 * @param {number} [seed]
 * @param {{ home?: string[] }} [o] home: the ids of the travellers who have come back (their lamps are lit)
 */
export function buildBardo(seed = 1, o = {}) {
  const w = BARDO_W, h = BARDO_H, rng = createRng(hashInts(seed, 0xba2d0));
  const home = new Set(o.home ?? []);
  const H = TERRACES[0], D = TERRACES[5];
  const sockets = {
    hearth: { x: H.cx, y: H.cy },
    /** where the traveller wakes: south of the fire, just outside its rings, on the worn way that leads down */
    entrance: { x: H.cx, y: H.cy + 47 },
    /** the head of the stair down, at the south terrace's edge */
    descent: { x: D.cx, y: 600 },
  };
  /** @type {Prop[]} */
  const props = [];
  const add = (art, x, y, params = {}, solid, role) => { const p = { art, x: Math.round(x), y: Math.round(y), params, seed: hashInts(seed, Math.round(x), Math.round(y)), solid, role }; props.push(p); return p; };

  // ---- the hearth terrace ----------------------------------------------------------------------
  const F = sockets.hearth;
  add('bardo.hearth', F.x, F.y, {}, { rx: 20, ry: 9.5 }, 'hearth');
  add('mictlan.flame', F.x, F.y - 5, { size: 1 }, undefined, 'flame');   // (it stands in the bowl and is drawn after the ring)
  // A lamp for each of those who wait, standing at the mouth of the way that leads to their own
  // terrace. The keeper's, by the way down, burns from the first; the others stand dark until
  // their traveller comes home.
  for (const [who, dx, dy] of RESIDENT_LAMPS) add('bardo.lamp', H.cx + dx, H.cy + dy, { lit: who === 'keeper' || home.has(who) }, { rx: 2.5, ry: 1.5 }, `lamp:${who}`);
  // two trees in the north corners, well clear of the ways
  // one old tree in the north-west and a young one across from it, further south: not a mirror
  add('bardo.tree', H.cx - 88, H.cy - 10, { size: 1 }, { rx: 5, ry: 2.5 }, 'tree');
  add('bardo.tree', H.cx + 106, H.cy - 30, { size: 0 }, { rx: 4, ry: 2.5 }, 'tree');
  // what the keeper has gathered: a low table by the mat, pots by the old tree and at the east kerb
  add('bardo.table', F.x - 70, F.y + 16, {}, { rx: 9, ry: 3 }, 'table');
  add('bardo.pots', H.cx - 112, H.cy - 2, {}, { rx: 7, ry: 3 }, 'pots');
  add('bardo.pots', H.cx + 84, H.cy + 46, {}, { rx: 7, ry: 3 }, 'pots');
  // a string of small lanterns from the old tree across to the young one, over the north of the terrace
  props.push({ art: 'bardo.garland', x: H.cx - 76, y: H.cy - 73, params: { span: 170, sag: 15, lamps: 5 }, seed: 1, role: 'garland', over: true });
  // one bench, on the fire's east side; the keeper has the west
  add('bardo.bench', F.x + 66, F.y + 24, {}, { rx: 11, ry: 3 }, 'bench');
  // The terrace's own lanterns, which always burn: one at the mouth of the way west and one at the
  // way east. The way north has none: the light is there already. The way down has its braziers.
  add('bardo.lantern', H.cx - 116, H.cy + 20, { flip: false }, { rx: 2.5, ry: 1.5 }, 'lantern');
  add('bardo.lantern', H.cx + 118, H.cy + 22, { flip: true }, { rx: 2.5, ry: 1.5 }, 'lantern');
  // The way down is the way that matters, so it is the one that is marked: a brazier either side of
  // its mouth, the only other fires on the terrace.
  for (const sx of [-1, 1]) { add('bardo.brazier', H.cx + sx * 30, H.cy + H.ry - 11, {}, { rx: 3.5, ry: 2 }, 'brazier'); add('mictlan.flame', H.cx + sx * 30, H.cy + H.ry - 11 - 14, { size: 0 }, undefined, 'flame'); }
  // a short post at each of the terrace's eight corners, just inside the kerb
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    add('bardo.post', H.cx + sx * (H.rx - H.cut - 2), H.cy + sy * (H.ry - 9), {}, { rx: 3, ry: 1.8 }, 'post');
    add('bardo.post', H.cx + sx * (H.rx - 9), H.cy + sy * (H.ry - H.cut - 2), {}, { rx: 3, ry: 1.8 }, 'post');
  }
  // the keeper, who was here first: beside the fire, west of it, turned to whoever wakes
  add('bardo.keeper', F.x - 44, F.y + 6, {}, { rx: 4, ry: 2 }, 'resident:keeper');
  void rng;

  // ---- collision: 1 = blocked, at pixel resolution ------------------------------------------------
  const solid = new Uint8Array(w * h).fill(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let open = false;
    for (const t of TERRACES) if (terraceDist(t, x + 0.5, y + 0.5) < -KERB) { open = true; break; }
    // a bridge is open along its whole length and into the terraces it joins, short of its own edges
    if (!open) for (const b of BRIDGES) {
      const horizontal = b.y0 === b.y1, lo = horizontal ? b.x0 - KERB - 2 : b.y0 - KERB - 2, hi = horizontal ? b.x1 + KERB + 2 : b.y1 + KERB + 2;
      const along = horizontal ? x + 0.5 : y + 0.5, across = Math.abs((horizontal ? y + 0.5 - b.y0 : x + 0.5 - b.x0));
      if (along >= lo && along <= hi && across < b.half - 3) { open = true; break; }
    }
    if (open) solid[y * w + x] = 0;
  }
  for (const p of props) {
    if (!p.solid) continue;
    const { rx, ry } = p.solid;
    for (let y = Math.max(0, Math.floor(p.y - ry - 2)); y <= Math.min(h - 1, Math.ceil(p.y + ry)); y++) for (let x = Math.max(0, Math.floor(p.x - rx)); x <= Math.min(w - 1, Math.ceil(p.x + rx)); x++) {
      if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) solid[y * w + x] = 1;
    }
  }
  return { id: 'bardo.camp', place: 'bardo', seed: seed >>> 0, w, h, sockets, props, solid, cover: new Uint8Array(w * h), terraces: TERRACES, bridges: BRIDGES, home: [...home], noiseSeed: rng.next() };
}

/** problems with the place, as strings; an empty list means it can be walked */
export function validateBardo(room) {
  const { w, h, solid, sockets } = room, problems = [];
  const open = (p) => p.x >= 0 && p.y >= 0 && p.x < w && p.y < h && !solid[Math.round(p.y) * w + Math.round(p.x)];
  if (!open(sockets.entrance)) problems.push('the place where the traveller wakes is blocked');
  // flood from there on a 2 px lattice with the hero's feet box (the same box room.js uses)
  const seen = new Uint8Array(w * h), stack = [Math.round(sockets.entrance.x), Math.round(sockets.entrance.y)];
  const free = (x, y) => { for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 1], [0, -3]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || solid[yy * w + xx]) return false; } return true; };
  let area = 0;
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x] || !free(x, y)) continue;
    seen[y * w + x] = 1; area++;
    stack.push(x + 2, y, x - 2, y, x, y + 2, x, y - 2);
  }
  const reach = (p) => { for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy; if (x >= 0 && y >= 0 && x < w && y < h && seen[y * w + x]) return true; } return false; };
  for (const t of room.terraces) if (!reach({ x: t.cx, y: t.cy + (t.id === 'hearth' ? 30 : 0) })) problems.push(`${t.name} cannot be walked to from the hearth`);
  if (!reach(sockets.descent)) problems.push('the head of the way down cannot be reached');
  // the stair down itself, far enough onto it that the south terrace's own floor (open to about
  // y 605) cannot stand in for it: walking onto it is the descent (src/game/camp.js)
  const down = room.bridges.find((b) => b.id === 'down');
  if (!down || !reach({ x: down.x0, y: sockets.descent.y + 20 })) problems.push('the stair down cannot be walked onto');
  // every pixel that can be stood on has ground drawn under it
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (!solid[y * w + x] && !groundAt(x + 0.5, y + 0.5)) { problems.push(`open air can be stood on at ${x},${y}`); y = h; break; }
  if (area * 4 < 60000) problems.push(`very little can be walked (${area * 4} px)`);
  return problems;
}
