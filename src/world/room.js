// One authored room: Apanohuayan, the near bank of the water passage. The land is designed,
// not scattered: every large shape below has a job in the picture, and the seed only varies
// what is inside those shapes (how a shoreline wanders, which stems stand in a reed bed, the
// facets of a stone). DOM-free: the page, the checks and the capture tools build the same room.
//
// North to south, for a 384x216 view that pans east-west only:
//   the far bank   a strip of land with a cut face down to the water; the dog's stage
//   the river      clear water between the dog and the landing
//   the strand     wet clay at the water's edge, a line of reeds behind the fire
//   the bank       where you walk and fight; a worn path crosses it to the landing
//   the foreground two dark masses in the bottom corners, open ground between them

import { createRng, hashInts, vnoise } from '../engine/rng.js';
import { boulderShape } from '../art/pieces/mictlan/props.js';
import { KY } from '../art/paintkit.js';

export const ROOM_W = 480, ROOM_H = 216;
/** height of the far bank's cut face, in pixels */
export const FAR_FACE = 5;
/** px a stone must stand above the ground to be cover: about the hero's shoulder (the hero is 20 px tall) */
export const COVER_HEIGHT = 18;

/**
 * @typedef {{ art: string, x: number, y: number, params?: Record<string, any>, seed: number, solid?: { rx: number, ry: number }, role?: string, mirror?: number }} Prop
 *   x, y: the prop's base point (its art anchor) in room pixels; solid: blocking ellipse around
 *   the base; mirror: the y of the waterline its reflection folds about
 */

/** distance from a point to a polyline, and how far along it (0..1) */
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

/** @param {number} seed */
export function buildRoom(seed) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x6a9c));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 30, y: 142 },
    fire: { x: 176, y: 136 },
    crossing: { x: 346, y: 0 },    // the tip of the landing; y filled in below
    dog: { x: 316, y: 0 },         // on the far bank; y filled in below
  };
  // where a descent begins (D-51): the way in at the west edge, unless moved here
  sockets.arrival = { ...sockets.entrance };
  const F = sockets.fire;

  // ---- the shorelines ----------------------------------------------------------------------
  // the near shore: water lies north of it. A spit of clay, the landing, reaches toward the dog.
  const shore = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 96) - 0.5) * 10 + (vnoise(ns ^ 0x51, x, 0, 24) - 0.5) * 5 + (vnoise(ns ^ 0x77, x, 0, 7) - 0.5) * 2;
    const dx = (x - sockets.crossing.x) / 20;
    const spit = 21 * Math.exp(-(dx * dx));
    const cove = 6 * Math.exp(-(((x - 84) / 40) ** 2));
    shore[x] = 79 + wander - spit + cove;
  }
  sockets.crossing.y = Math.round(shore[sockets.crossing.x]) + 5;
  // the far shore: water lies south of it. Where the dog waits, the bank steps forward and
  // lower into a small stage, with clear water in front of it.
  const far = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    // the stage is authored, not rolled: at the dog the bank is always 29 px deep, so its ears
    // clear the top of the frame on every seed; away from it the shore wanders
    const stage = Math.exp(-(((x - sockets.dog.x) / 24) ** 4));
    const wild = 23 + (vnoise(ns ^ 0xfa2, x, 0, 70) - 0.5) * 5 + (vnoise(ns ^ 0xfa3, x, 0, 13) - 0.5) * 2;
    far[x] = wild * (1 - stage) + (29 + (vnoise(ns ^ 0xfa3, x, 0, 13) - 0.5) * 1.2) * stage;
  }
  sockets.dog.y = Math.round(far[sockets.dog.x]) - FAR_FACE - 3;
  // the south edge of the walkable bank
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) south[x] = 195 + (vnoise(ns ^ 0x99, x, 0, 64) - 0.5) * 8 + (vnoise(ns ^ 0xa3, x, 0, 17) - 0.5) * 3;

  // ---- the path and the hollow ------------------------------------------------------------------
  const C = sockets.crossing, E = sockets.entrance;
  const path = [[-10, E.y + 2], [E.x + 30, E.y + 2], [F.x - 60, F.y + 22], [F.x + 6, F.y + 27], [F.x + 76, F.y + 16], [C.x - 32, C.y + 62], [C.x - 6, C.y + 30], [C.x, C.y + 4]];
  const hollow = { x: F.x - 62, y: F.y + 52, rx: 34, ry: 11 };
  /** which kind of ground a land pixel is (the painter and the collision both ask) */
  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    if (y < shore[xi]) return 'water';
    if (y < shore[xi] + 7) return 'strand';
    const hd = ((x - hollow.x) / hollow.rx) ** 2 + ((y - hollow.y) / hollow.ry) ** 2 + (vnoise(ns ^ 0x401, x, y, 13) - 0.5) * 0.5;
    if (hd < 1) return 'hollow';
    const p = alongPath(path, x, y), half = 9 + (vnoise(ns ^ 0x7a7, x, y, 17) - 0.5) * 5 - (p.t > 0.86 ? 2 : 0);
    if (p.d < half) return 'path';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  // which way a fire or torch lies from a reed clump near enough to light it (-1 west, 1 east, 0 none)
  const reedRim = (x, y) => {
    const lights = [[F.x, F.y - 3, 110], [C.x - 15, C.y + 14, 46], [C.x + 16, C.y + 16, 46]];
    let best = 0, side = 0;
    for (const [lx, ly, r] of lights) { const k = 1 - Math.hypot(lx - x, ly - y) / r; if (k > best) { best = k; side = lx - x >= 0 ? 1 : -1; } }
    // only every other clump catches it, so the lit edges gather in a few places
    return hashInts(seed, Math.round(x), 0x7ee) % 2 ? side : 0;
  };
  const add = (art, x, y, params = {}, solid, role) => {
    if (art === 'mictlan.reeds') params = { ...params, rim: reedRim(x, y) }; const p = { art, x: Math.round(x), y: Math.round(y), params, seed: hashInts(seed, Math.round(x), Math.round(y)), solid, role }; props.push(p); return p; };
  const clear = (x, y, r) => props.every((p) => !p.solid || Math.hypot(p.x - x, (p.y - y) * 1.5) > r + p.solid.rx);
  // no two boulders alike: each gets its own scale and squatness, and its footprint follows
  const boulder = (x, y, size, wet = false, o = {}) => {
    const params = { size, wet, scale: o.scale ?? rng.range(0.74, 1.3), squat: o.squat ?? rng.range(0.6, 1.5), wide: o.wide ?? rng.range(0.78, 1.3), dark: !!o.dark, ...(o.lean ? { lean: o.lean, broken: true } : {}) };
    // a stone near enough to the fire knows which way it lies, and paints its fire-facing edge warm
    const fd = Math.hypot(F.x - x, F.y - 3 - y);
    if (fd < 150 && fd > 1) params.fire = [(F.x - x) / fd, (F.y - 3 - y) / fd];
    const sh = boulderShape(params);
    const p = add('mictlan.boulder', x, y, params, o.solid === false ? undefined : { rx: sh.rx * 0.92, ry: Math.max(2.5, sh.ry * KY * 0.8) });
    // a stone that stands as tall as a person's shoulder is cover: nothing swung on one side of it reaches the other
    p.tall = sh.z >= COVER_HEIGHT;
    return p;
  };

  // ---- the fire, and what was burned for you -----------------------------------------------
  add('mictlan.pyre', F.x, F.y, {}, { rx: 13, ry: 6 }, 'fire');
  add('mictlan.flame', F.x, F.y - 4, { size: 1 }, undefined, 'flame');
  add('mictlan.shield', F.x - 28, F.y - 9, {}, { rx: 6, ry: 2.5 });
  add('mictlan.jar', F.x + 27, F.y - 11, {}, { rx: 5, ry: 2.5 });
  add('mictlan.bundle', F.x + 30, F.y + 6, {}, { rx: 7, ry: 2.5 });

  // ---- the landing: two pine torches and the paper banner ---------------------------------------
  add('mictlan.torch', C.x - 15, C.y + 14, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', C.x - 15, C.y + 14 - 19, { size: 0 }, undefined, 'flame');
  add('mictlan.torch', C.x + 16, C.y + 16, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', C.x + 16, C.y + 16 - 19, { size: 0 }, undefined, 'flame');
  add('mictlan.banner', C.x + 4, C.y + 5, {}, { rx: 2, ry: 1.5 }, 'banner');

  // ---- the far bank: the dog on its stage, one small fire beside it, one far down the shore ----
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };
  mirror(add('mictlan.dog', sockets.dog.x, sockets.dog.y, {}, undefined, 'dog'));
  mirror(add('mictlan.flame', sockets.dog.x - 30, far[sockets.dog.x - 30] - FAR_FACE - 3, { size: 0 }, undefined, 'dogfire'));
  mirror(add('mictlan.flame', 104, far[104] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(sockets.dog.x - 46, far[sockets.dog.x - 46] - FAR_FACE - 2, 0, false, { scale: 0.9, solid: false }));
  mirror(boulder(196, far[196] - FAR_FACE - 2, 0, false, { scale: 1.1, squat: 0.7, solid: false }));
  mirror(boulder(430, far[430] - FAR_FACE - 3, 1, false, { scale: 0.8, squat: 0.8, solid: false }));

  // ---- stone: one outcrop you can name, a mass at the way down, a little else ------------------
  // the outcrop: a big leaning stone with others stacked against it, south-east of the fire
  const OX = 300, OY = 172;
  boulder(OX, OY, 2, false, { scale: 1.25, squat: 1.35, wide: 0.9, lean: 0.38 });   // its peak off centre, one face broken
  boulder(OX - 22, OY + 5, 1, false, { scale: 1.1, squat: 0.8, wide: 1.2 });
  boulder(OX + 21, OY + 3, 1, false, { scale: 0.95, squat: 1.1 });
  boulder(OX + 6, OY + 10, 0, false, { scale: 1.1 });
  // the way down, in the west
  boulder(16, 116, 2, false, { scale: 1.1, squat: 1.2 }); boulder(36, 108, 0); boulder(14, 172, 1, false, { squat: 0.8 });
  // on the wet shore, east of the fire's reeds
  boulder(288, 88, 1, true, { squat: 0.7 }); boulder(302, 91, 0, true);
  boulder(w - 24, 124, 2, false, { scale: 1.15 }); boulder(w - 48, 176, 1);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(70, w - 70), y = rng.range(118, 186), z = zone(x, y);
    if (z !== 'bank' || Math.hypot(x - F.x, (y - F.y) * 1.5) < 70 || !clear(x, y, 40)) continue;
    boulder(x, y, 0, false, { scale: rng.range(0.7, 1.1) });
  }

  // ---- plants ----------------------------------------------------------------------------------
  // two reed beds, authored at bends in the shore; the seed varies the stems inside them
  for (const [x0, x1] of [[34, 104], [382, 452]]) {
    for (let x = x0; x <= x1; x += rng.int(7, 11)) add('mictlan.reeds', x + rng.range(-2, 2), shore[Math.round(x)] + rng.range(-2, 5), { tall: rng.chance(0.5) });
  }
  // the reed line behind the fire: four clumps standing in the shallows and on the lip, close
  // enough to the fire to catch it, so the shore reads as one warm band against dark water.
  // Where they stand is authored; the seed varies their widths and the stems inside them.
  // the clumps stand edge to edge with a little overlap, so no gap of open water shows between
  for (let k = 0, x0 = 110 + rng.range(0, 4); k < 4; k++) {
    const half = rng.range(18, 21), cx = x0 + half;
    x0 += half * 2 - 3;
    const n = rng.int(5, 6);
    for (let k = 0; k < n; k++) {
      const x = cx - half + (2 * half * (k + rng.range(0.25, 0.75))) / n, xi = Math.round(x);
      // stems in the middle of a clump stand tallest and furthest out in the water
      const mid = 1 - Math.abs((k + 0.5) / n - 0.5) * 2;
      add('mictlan.reeds', x, shore[xi] + rng.range(-3, 1) + (1 - mid) * 3, { tall: mid > 0.3 || rng.chance(0.4), dry: 0 });
    }
    // a low tuft or two at the clump's foot, on the clay
    for (let k = rng.int(1, 2); k > 0; k--) { const x = cx + rng.range(-half, half); add('mictlan.tuft', x, shore[Math.round(x)] + rng.range(4, 6), { size: 1 }); }
  }
  // spines and thorn at the margins of the bank, never in the open middle or on the path
  for (let i = 0; i < 30; i++) {
    const x = rng.range(24, w - 24), y = rng.range(112, 190);
    const edge = y > 172 || x < 64 || x > w - 80;
    if (!edge || zone(x, y) !== 'bank' || !clear(x, y, 14) || Math.hypot(x - F.x, y - F.y) < 52) continue;   // and never on the hearth
    if (rng.chance(0.7)) add('mictlan.tzihuactli', x, y, { size: rng.int(0, 2) }, { rx: 4, ry: 2 });
    else add('mictlan.thornbrush', x, y, { size: rng.int(0, 1) }, { rx: 5, ry: 2 });
  }
  // a few dry tufts beside the path, so its edge is drawn by things and not by a line
  for (let t = 0.08; t < 0.8; t += rng.range(0.07, 0.13)) {
    let run = 0, total = 0; for (let i = 0; i + 1 < path.length; i++) total += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    for (let i = 0; i + 1 < path.length; i++) {
      const len = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
      if ((run + len) / total >= t) { const k = (t * total - run) / len, side = rng.chance(0.5) ? 1 : -1, nx = -(path[i + 1][1] - path[i][1]) / len, ny = (path[i + 1][0] - path[i][0]) / len; const x = path[i][0] + (path[i + 1][0] - path[i][0]) * k + nx * side * 13, y = path[i][1] + (path[i + 1][1] - path[i][1]) * k + ny * side * 13; if (zone(x, y) === 'bank' && clear(x, y, 8)) add('mictlan.tuft', x, y, { size: 0 }); break; }
      run += len;
    }
  }
  // the foreground: a dark mass in each bottom corner, and open ground between them
  boulder(34, 206, 2, false, { dark: true, scale: 1.3, squat: 1.2 }); boulder(66, 212, 1, false, { dark: true }); add('mictlan.tzihuactli', 88, 206, { size: 2 }); add('mictlan.thornbrush', 12, 200, { size: 1, dark: true });
  boulder(w - 40, 207, 2, false, { dark: true, scale: 1.2 }); boulder(w - 78, 212, 1, false, { dark: true, squat: 0.7 }); add('mictlan.thornbrush', w - 104, 208, { size: 1, dark: true }); add('mictlan.tzihuactli', w - 14, 200, { size: 2 });
  boulder(232, 214, 1, false, { dark: true, squat: 0.6, wide: 1.3 }); add('mictlan.thornbrush', 262, 213, { size: 1, dark: true });

  // ---- collision: 1 = blocked, at pixel resolution ---------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = z === 'far' || z === 'farface' || z === 'water' ? 1 : 0;
    if (y < shore[x] + 4) s = 1;                                   // the soft wet lip
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  for (const p of props) {
    if (!p.solid) continue;
    const { rx, ry } = p.solid;
    // whole-pixel bounds: a fractional row here would index half a room sideways
    for (let y = Math.max(0, Math.floor(p.y - ry - 2)); y <= Math.min(h - 1, Math.ceil(p.y + ry)); y++) for (let x = Math.max(0, Math.floor(p.x - rx)); x <= Math.min(w - 1, Math.ceil(p.x + rx)); x++) {
      if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) solid[y * w + x] = 1;
    }
  }

  // ---- cover: the footprints of what stands tall enough to stop a blade. A subset of the solid
  // ground: low stones, jars and stakes block feet but a sword goes over them.
  const cover = new Uint8Array(w * h);
  for (const p of props) {
    if (!p.solid || !p.tall) continue;
    const { rx, ry } = p.solid;
    for (let y = Math.max(0, Math.floor(p.y - ry - 2)); y <= Math.min(h - 1, Math.ceil(p.y + ry)); y++) for (let x = Math.max(0, Math.floor(p.x - rx)); x <= Math.min(w - 1, Math.ceil(p.x + rx)); x++) {
      if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) cover[y * w + x] = 1;
    }
  }

  // ---- the stepping stones: on the edge of the firelight, 64 to 86 px out, a few larger things
  // (a flat stone, a raised lip of earth, the shoulder of a buried rock) catch the last of it.
  // Placed by rule, so every seed has them: one try per bearing, walking in from the far edge
  // until the spot is open ground that no standing thing hides. The terrain paints them.
  const marks = [], mrng = createRng(hashInts(seed, 0x57e9));
  const LX = F.x, LY = F.y - 3;
  const hidden = (x, y, r) => props.some((p) => p.solid && Math.abs(p.x - x) < p.solid.rx + r + 3 && p.y - y > -5 && p.y - y < 30);
  // five bearings round the fire, then spares for a seed whose stones or shore filled those
  [[-14, 'stone'], [24, 'lip'], [158, 'rock'], [200, 'stone'], [62, 'lip'], [110, 'rock'], [-40, 'stone'], [132, 'lip']].forEach(([deg, kind], i) => {
    if (i >= 5 && marks.length >= 4) return;
    const bearing = (deg + mrng.range(-9, 9)) * Math.PI / 180;
    const r = kind === 'lip' ? mrng.range(8.5, 10.5) : mrng.range(6.5, 8.5), mh = kind === 'lip' ? 1.8 : 2.4;
    for (let d = 86 + mrng.range(-5, 0); d >= 64; d -= 3) {
      const x = LX + Math.cos(bearing) * d, y = LY + Math.sin(bearing) * d;
      if (x < 16 || x > w - 16 || y > south[Math.round(Math.max(0, Math.min(w - 1, x)))] - 6) continue;
      const ok = [[0, 0], [-r, 0], [r, 0], [0, -2], [0, 2]].every(([dx, dy]) => { const z = zone(x + dx, y + dy); return z === 'bank' || z === 'path' || z === 'strand'; });
      if (!ok || hidden(x, y, r) || marks.some((m) => Math.hypot(m.x - x, m.y - y) < 24)) continue;
      marks.push({ kind, x: Math.round(x), y: Math.round(y), r, h: mh, ang: mrng.range(-0.4, 0.4) });
      break;
    }
  });

  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;
  return { id: 'mictlan.apanohuayan.bank', seed: seed >>> 0, w, h, shore, far, south, waterline, sockets, props, solid, cover, noiseSeed: ns, camMaxY: 0, zone, path, hollow, marks };
}

/** problems with a room, as strings; an empty list means it is playable */
export function validateRoom(room) {
  const { w, h, solid, sockets } = room, problems = [];
  const open = (p) => p.x >= 0 && p.y >= 0 && p.x < w && p.y < h && !solid[Math.round(p.y) * w + Math.round(p.x)];
  if (!open(sockets.entrance)) problems.push('entrance is blocked');
  if (sockets.arrival && !open(sockets.arrival)) problems.push('the arrival is blocked');
  if (room.cover) { let stray = 0, any = 0; for (let i = 0; i < w * h; i++) if (room.cover[i]) { any++; if (!solid[i]) stray++; } if (stray) problems.push(`${stray} px of cover are not solid ground`); if (!any) problems.push('the room has no cover: the outcrop should be'); }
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
  if (!reach({ x: sockets.fire.x, y: sockets.fire.y + 16 })) problems.push('the fire cannot be reached');
  if (area * 4 < w * h * 0.18) problems.push(`walkable area is small (${Math.round((area * 400) / (w * h))}% of the room)`);
  // the dog needs a stage: headroom above it and land under its paws
  const d = sockets.dog;
  if (d.y - 17 < 2) problems.push(`the dog's ears are ${d.y - 17} px from the top of the frame`);
  if (room.far[d.x] - d.y < 6) problems.push('the dog has less than 6 px of bank in front of its paws');
  return problems;
}
