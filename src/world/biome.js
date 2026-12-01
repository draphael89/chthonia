// Apanohuayan (the Water Passage of Mictlan): six authored, seed-parametric room archetypes
// and encounter tables. Every room is composed — never scattered — with guaranteed entrance,
// reachable combat floor, cover sightlines, clear exit thresholds, and lore-faithful props
// (see docs/LORE.md & docs/OVERHAUL_SPEC.md). 100% DOM-free and deterministic.

import { createRng, hashInts, vnoise } from '../engine/rng.js';
import { boulderShape } from '../art/pieces/mictlan/props.js';
import { KY } from '../art/paintkit.js';

export const ROOM_W = 480;
export const ROOM_H = 216;
/** height of the far bank's cut face, in pixels */
export const FAR_FACE = 5;
/** px a stone must stand above the ground to be cover: about the hero's shoulder */
export const COVER_HEIGHT = 18;

/**
 * @typedef {{
 *   art: string, x: number, y: number, params?: Record<string, any>, seed: number,
 *   solid?: { rx: number, ry: number }, role?: string, mirror?: number, tall?: boolean, exitId?: string
 * }} Prop
 */

/**
 * Metadata and depth-tiered encounters for all six Apanohuayan room archetypes.
 * Enemies come exclusively from LL&M 1996 (centipede, owl, scorpion, spider, bat)
 * and Sahagún FC 3 App. fol. 25v (boss Xochitonal).
 */
export const ROOM_ARCHETYPES = {
  near_bank: {
    id: 'mictlan.apanohuayan.bank',
    archetype: 'near_bank',
    title: 'APANOHUAYAN — THE NEAR BANK',
    subtitle: 'The dark river and its offering fire',
    mood: 'near_bank',
    isSafe: false,
    encounters: {
      early: [
        { waves: [['centipede', 'centipede'], ['centipede', 'owl', 'spider']], tokensMax: 2 },
        { waves: [['centipede', 'bat'], ['centipede', 'owl', 'bat']], tokensMax: 2 },
      ],
      mid: [
        { waves: [['centipede', 'spider', 'bat'], ['scorpion', 'owl', 'centipede']], tokensMax: 2 },
      ],
      late: [
        { waves: [['scorpion', 'spider'], ['centipede', 'owl', 'bat', 'spider']], tokensMax: 3 },
      ],
    },
  },
  reed_shoals: {
    id: 'mictlan.apanohuayan.reed_shoals',
    archetype: 'reed_shoals',
    title: 'APANOHUAYAN — THE REED SHOALS',
    subtitle: 'Braided shallows and stepping-stone islets',
    mood: 'reed_shoals',
    isSafe: false,
    encounters: {
      early: [
        { waves: [['spider', 'centipede', 'bat'], ['owl', 'centipede', 'spider']], tokensMax: 2 },
        { waves: [['centipede', 'bat', 'bat'], ['spider', 'owl', 'centipede']], tokensMax: 2 },
      ],
      mid: [
        { waves: [['spider', 'bat', 'centipede'], ['scorpion', 'spider', 'bat'], ['owl', 'centipede', 'bat']], tokensMax: 2 },
        { waves: [['centipede', 'centipede', 'spider'], ['owl', 'owl', 'spider', 'bat']], tokensMax: 3 },
      ],
      late: [
        { waves: [['scorpion', 'spider', 'bat'], ['centipede', 'owl', 'spider', 'bat'], ['scorpion', 'owl', 'centipede']], tokensMax: 3 },
      ],
    },
  },
  basalt_cairn: {
    id: 'mictlan.apanohuayan.basalt_cairn',
    archetype: 'basalt_cairn',
    title: 'APANOHUAYAN — THE BASALT CAIRN',
    subtitle: 'Carved stone pillars draped in folded paper',
    mood: 'basalt_cairn',
    isSafe: false,
    encounters: {
      early: [
        { waves: [['scorpion', 'centipede'], ['owl', 'centipede', 'spider']], tokensMax: 2 },
        { waves: [['centipede', 'spider'], ['scorpion', 'bat', 'owl']], tokensMax: 2 },
      ],
      mid: [
        { waves: [['scorpion', 'bat'], ['centipede', 'spider', 'owl'], ['scorpion', 'centipede', 'bat']], tokensMax: 2 },
        { waves: [['scorpion', 'centipede'], ['spider', 'spider', 'owl'], ['scorpion', 'owl', 'bat']], tokensMax: 3 },
      ],
      late: [
        { waves: [['scorpion', 'scorpion'], ['centipede', 'spider', 'owl', 'bat'], ['scorpion', 'centipede', 'owl']], tokensMax: 3 },
      ],
    },
  },
  kin_fire: {
    id: 'mictlan.apanohuayan.kin_fire',
    archetype: 'kin_fire',
    title: 'APANOHUAYAN — KIN-FIRE CROSSING',
    subtitle: 'Where offerings from the living arrive',
    mood: 'kin_fire',
    isSafe: true,
    encounters: {
      early: [{ waves: [], tokensMax: 0 }],
      mid: [{ waves: [], tokensMax: 0 }],
      late: [{ waves: [], tokensMax: 0 }],
    },
  },
  obsidian_spit: {
    id: 'mictlan.apanohuayan.obsidian_spit',
    archetype: 'obsidian_spit',
    title: 'APANOHUAYAN — OBSIDIAN DRIFTWOOD SPIT',
    subtitle: 'A narrow dark tongue swept by cold wind',
    mood: 'obsidian_spit',
    isSafe: false,
    encounters: {
      early: [
        { waves: [[{ kind: 'centipede', elite: true }, 'bat', 'spider'], [{ kind: 'scorpion', elite: true }, 'owl']], tokensMax: 2 },
      ],
      mid: [
        { waves: [[{ kind: 'scorpion', elite: true }, 'bat', 'centipede'], [{ kind: 'spider', elite: true }, { kind: 'owl', elite: true }, 'centipede']], tokensMax: 3 },
        { waves: [[{ kind: 'spider', elite: true }, 'centipede', 'bat'], [{ kind: 'scorpion', elite: true }, { kind: 'bat', elite: true }, 'owl']], tokensMax: 3 },
      ],
      late: [
        { waves: [[{ kind: 'scorpion', elite: true }, { kind: 'spider', elite: true }, 'bat'], [{ kind: 'centipede', elite: true }, { kind: 'owl', elite: true }, 'scorpion']], tokensMax: 3 },
      ],
    },
  },
  boss_ford: {
    id: 'mictlan.apanohuayan.boss_ford',
    archetype: 'boss_ford',
    title: 'APANOHUAYAN — THE FORD OF XOCHITONAL',
    subtitle: 'Where the blue-green lizard guards the crossing',
    mood: 'boss_ford',
    isSafe: false,
    encounters: {
      early: [{ waves: [], boss: 'xochitonal', tokensMax: 2 }],
      mid: [{ waves: [], boss: 'xochitonal', tokensMax: 2 }],
      late: [{ waves: [], boss: 'xochitonal', tokensMax: 2 }],
    },
  },
};

/**
 * Deterministic encounter definition for a run graph node.
 * @param {{ archetype?: string, kind?: string, depth?: number, seed?: number }} node
 * @param {number} [seed]
 * @returns {{ waves: Array<Array<string | { kind: string, elite?: boolean }>>, boss?: 'xochitonal', tokensMax: number }}
 */
export function encounterForNode(node, seed = node?.seed ?? 1) {
  const arch = node?.archetype ?? 'near_bank';
  const kind = node?.kind ?? (arch === 'boss_ford' ? 'boss' : arch === 'kin_fire' ? 'rest' : arch === 'obsidian_spit' ? 'elite' : 'combat');
  if (kind === 'event' || kind === 'rest' || arch === 'kin_fire' || arch === 'bardo') {
    return { waves: [], tokensMax: 0 };
  }
  if (kind === 'boss' || arch === 'boss_ford') {
    return { waves: [], boss: 'xochitonal', tokensMax: 2 };
  }
  const meta = ROOM_ARCHETYPES[arch] ?? ROOM_ARCHETYPES.near_bank;
  const depth = node?.depth ?? 0;
  const tier = depth <= 1 ? 'early' : depth <= 3 ? 'mid' : 'late';
  const pool = meta.encounters[tier] ?? meta.encounters.early;
  const rng = createRng(hashInts(seed >>> 0, depth, 0x5ca1e));
  const picked = rng.pick(pool);
  return {
    waves: picked.waves.map((w) => w.map((e) => (typeof e === 'string' ? e : { ...e }))),
    ...(picked.boss ? { boss: picked.boss } : {}),
    tokensMax: picked.tokensMax ?? 2,
  };
}

// ---- Shared geometry & room assembly helpers ----------------------------------------------------

/** distance from a point to a polyline, and how far along it (0..1) */
export function alongPath(pts, x, y) {
  let best = 1e9, at = 0, total = 0, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  if (total <= 0) return { d: best, t: 0 };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, len = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (l2 || 1)));
    const d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
    if (d < best) { best = d; at = (run + len * t) / total; }
    run += len;
  }
  return { d: best, t: at };
}

/** Rasterise prop blocking ellipses into solid and (when tall) cover arrays */
function bakePropsIntoCollision(props, solid, cover, w, h) {
  for (const p of props) {
    if (!p.solid) continue;
    const { rx, ry } = p.solid;
    for (let y = Math.max(0, Math.floor(p.y - ry - 2)); y <= Math.min(h - 1, Math.ceil(p.y + ry)); y++) {
      for (let x = Math.max(0, Math.floor(p.x - rx)); x <= Math.min(w - 1, Math.ceil(p.x + rx)); x++) {
        if (((x - p.x) / rx) ** 2 + ((y - p.y + 1) / ry) ** 2 <= 1) {
          solid[y * w + x] = 1;
          if (p.tall) cover[y * w + x] = 1;
        }
      }
    }
  }
}

/** 2 px body-clearance flood from entrance, used to snap exit thresholds to 100% reachable ground */
function floodReachable(solid, w, h, startX, startY) {
  const seen = new Uint8Array(w * h);
  const free = (x, y) => {
    for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 2], [0, -2]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || solid[yy * w + xx]) return false;
    }
    return true;
  };
  let sx = Math.round(startX), sy = Math.round(startY);
  if (!free(sx, sy)) {
    outer: for (let r = 1; r <= 24; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (free(sx + dx, sy + dy)) { sx += dx; sy += dy; break outer; }
      }
    }
  }
  const stack = [sx, sy];
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x] || !free(x, y)) continue;
    seen[y * w + x] = 1;
    stack.push(x + 2, y, x - 2, y, x, y + 2, x, y - 2);
  }
  return seen;
}

/** Snap a desired point (tx, ty) to the nearest reachable pixel in `seen` */
function snapToReachable(seen, w, h, tx, ty) {
  const rx = Math.max(12, Math.min(w - 12, Math.round(tx)));
  const ry = Math.max(12, Math.min(h - 12, Math.round(ty)));
  if (seen[ry * w + rx]) return { x: rx, y: ry };
  let bestX = rx, bestY = ry, bestD = 1e9;
  for (let r = 2; r <= 64; r += 2) {
    for (let dy = -r; dy <= r; dy += 2) {
      for (let dx = -r; dx <= r; dx += 2) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const x = rx + dx, y = ry + dy;
        if (x < 12 || y < 12 || x >= w - 12 || y >= h - 12 || !seen[y * w + x]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; bestX = x; bestY = y; }
      }
    }
    if (bestD < 1e9) break;
  }
  return { x: bestX, y: bestY };
}

/**
 * Attach eastern exit thresholds, matching interactables, and (when requested) exit beacon props.
 * Never mutates the collision grid so legacy seeds stay byte-compatible.
 */
function attachExits(room, anchors, opts = {}, placeBeacons = true) {
  const seen = floodReachable(room.solid, room.w, room.h, room.sockets.entrance.x, room.sockets.entrance.y);
  const specExits = Array.isArray(opts.exits) && opts.exits.length ? opts.exits : null;
  const count = specExits ? Math.min(specExits.length, anchors.length) : anchors.length;
  const chosen = count === 1 && anchors.length >= 2
    ? [{ x: anchors[0].x, y: Math.round((anchors[0].y + anchors[1].y) * 0.5), dir: anchors[0].dir ?? 'east' }]
    : anchors.slice(0, count);

  const exits = [];
  for (let i = 0; i < chosen.length; i++) {
    const a = chosen[i];
    const snapped = snapToReachable(seen, room.w, room.h, a.x, a.y);
    const meta = specExits?.[i] ?? {};
    const id = meta.id ?? `exit_${i}`;
    const kind = meta.kind ?? meta.reward ?? (i === 0 ? 'boon' : 'artifact');
    const deity = meta.deity;
    const label = meta.label ?? (kind === 'boss' ? 'Ford of Xochitonal' : kind === 'rest' ? 'Kin-Fire Crossing' : kind === 'event' ? 'Road Encounter' : kind === 'elite' ? 'Obsidian Spit · Elite' : kind === 'artifact' ? 'Funerary Relic' : 'Deity Boon');
    exits.push({ id, x: snapped.x, y: snapped.y, r: 20, dir: a.dir ?? 'east', kind, ...(deity ? { deity } : {}), label });

    room.interactables.push({
      id: `exit_${id}`,
      kind: 'exit',
      x: snapped.x,
      y: snapped.y,
      r: 22,
      label,
      payload: { nodeId: id, reward: kind, ...(deity ? { deity } : {}) },
    });

    if (placeBeacons) {
      room.props.push({
        art: 'mictlan.exit_beacon',
        x: Math.min(room.w - 14, snapped.x + 8),
        y: snapped.y - 3,
        params: { kind, open: !!(opts.exitsOpen ?? room.isSafe), ...(deity ? { deity } : {}) },
        seed: hashInts(room.seed, snapped.x, snapped.y, i + 1),
        role: 'exit_beacon',
        exitId: id,
      });
    }
  }
  room.exits = exits;
}

/** Generate ground stepping-stone marks around a light focal point */
function buildMarks(seed, F, w, south, zone, props) {
  const marks = [];
  const mrng = createRng(hashInts(seed, 0x57e9));
  const LX = F.x, LY = F.y - 3;
  const hidden = (x, y, r) => props.some((p) => p.solid && Math.abs(p.x - x) < p.solid.rx + r + 3 && p.y - y > -5 && p.y - y < 30);
  [[-14, 'stone'], [24, 'lip'], [158, 'rock'], [200, 'stone'], [62, 'lip'], [110, 'rock'], [-40, 'stone'], [132, 'lip']].forEach(([deg, kind], i) => {
    if (i >= 5 && marks.length >= 4) return;
    const bearing = (deg + mrng.range(-9, 9)) * Math.PI / 180;
    const r = kind === 'lip' ? mrng.range(8.5, 10.5) : mrng.range(6.5, 8.5);
    const mh = kind === 'lip' ? 1.8 : 2.4;
    for (let d = 86 + mrng.range(-5, 0); d >= 64; d -= 3) {
      const x = LX + Math.cos(bearing) * d, y = LY + Math.sin(bearing) * d;
      if (x < 16 || x > w - 16 || y > south[Math.round(Math.max(0, Math.min(w - 1, x)))] - 6) continue;
      const ok = [[0, 0], [-r, 0], [r, 0], [0, -2], [0, 2]].every(([dx, dy]) => {
        const z = zone(x + dx, y + dy);
        return z === 'bank' || z === 'path' || z === 'strand' || z === 'islet' || z === 'stone_floor';
      });
      if (!ok || hidden(x, y, r) || marks.some((m) => Math.hypot(m.x - x, m.y - y) < 24)) continue;
      marks.push({ kind, x: Math.round(x), y: Math.round(y), r, h: mh, ang: mrng.range(-0.4, 0.4) });
      break;
    }
  });
  return marks;
}

/** Shared prop-helper factory for the new biome rooms */
function makePropHelpers(seed, rng, F, props) {
  const add = (art, x, y, params = {}, solid, role, tall = false) => {
    const p = {
      art,
      x: Math.round(x),
      y: Math.round(y),
      params,
      seed: hashInts(seed, Math.round(x), Math.round(y)),
      solid,
      role,
      ...(tall ? { tall: true } : {}),
    };
    props.push(p);
    return p;
  };
  const clear = (x, y, r) => props.every((p) => !p.solid || Math.hypot(p.x - x, (p.y - y) * 1.5) > r + p.solid.rx);
  const boulder = (x, y, size, wet = false, o = {}) => {
    const params = {
      size,
      wet,
      scale: o.scale ?? rng.range(0.74, 1.3),
      squat: o.squat ?? rng.range(0.6, 1.5),
      wide: o.wide ?? rng.range(0.78, 1.3),
      dark: !!o.dark,
      ...(o.lean ? { lean: o.lean, broken: true } : {}),
    };
    const fd = Math.hypot(F.x - x, F.y - 3 - y);
    if (fd < 150 && fd > 1) params.fire = [(F.x - x) / fd, (F.y - 3 - y) / fd];
    const sh = boulderShape(params);
    const p = add(
      'mictlan.boulder',
      x,
      y,
      params,
      o.solid === false ? undefined : { rx: sh.rx * 0.92, ry: Math.max(2.5, sh.ry * KY * 0.8) },
      o.role,
      sh.z >= COVER_HEIGHT
    );
    return p;
  };
  const monolith = (x, y, size = 1, role = 'monolith') => {
    const rx = size === 0 ? 8.5 : size === 2 ? 12.5 : 10.5;
    const ry = size === 0 ? 4.2 : size === 2 ? 6 : 5;
    return add('mictlan.monolith', x, y, { size }, { rx, ry }, role, true);
  };
  return { add, clear, boulder, monolith };
}

// =================================================================================================
// 1. NEAR BANK (exact legacy geometry preserved so check.mjs & fight-check.mjs pass 100%)
// =================================================================================================

/** @param {number} seed @param {Record<string, any>} [opts] */
export function buildNearBank(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x6a9c));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 30, y: 142 },
    fire: { x: 176, y: 136 },
    crossing: { x: 346, y: 0 },    // the tip of the landing; y filled in below
    dog: { x: 316, y: 0 },         // on the far bank; y filled in below
    shrine: { x: 248, y: 146 },
  };
  const F = sockets.fire;

  // ---- the shorelines ----------------------------------------------------------------------
  const shore = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 96) - 0.5) * 10 + (vnoise(ns ^ 0x51, x, 0, 24) - 0.5) * 5 + (vnoise(ns ^ 0x77, x, 0, 7) - 0.5) * 2;
    const dx = (x - sockets.crossing.x) / 20;
    const spit = 21 * Math.exp(-(dx * dx));
    const cove = 6 * Math.exp(-(((x - 84) / 40) ** 2));
    shore[x] = 79 + wander - spit + cove;
  }
  sockets.crossing.y = Math.round(shore[sockets.crossing.x]) + 5;

  const far = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const stage = Math.exp(-(((x - sockets.dog.x) / 24) ** 4));
    const wild = 23 + (vnoise(ns ^ 0xfa2, x, 0, 70) - 0.5) * 5 + (vnoise(ns ^ 0xfa3, x, 0, 13) - 0.5) * 2;
    far[x] = wild * (1 - stage) + (29 + (vnoise(ns ^ 0xfa3, x, 0, 13) - 0.5) * 1.2) * stage;
  }
  sockets.dog.y = Math.round(far[sockets.dog.x]) - FAR_FACE - 3;

  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) south[x] = 195 + (vnoise(ns ^ 0x99, x, 0, 64) - 0.5) * 8 + (vnoise(ns ^ 0xa3, x, 0, 17) - 0.5) * 3;

  // ---- the path and the hollow ------------------------------------------------------------------
  const C = sockets.crossing, E = sockets.entrance;
  const path = [[-10, E.y + 2], [E.x + 30, E.y + 2], [F.x - 60, F.y + 22], [F.x + 6, F.y + 27], [F.x + 76, F.y + 16], [C.x - 32, C.y + 62], [C.x - 6, C.y + 30], [C.x, C.y + 4]];
  const hollow = { x: F.x - 62, y: F.y + 52, rx: 34, ry: 11 };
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
  const reedRim = (x, y) => {
    const lights = [[F.x, F.y - 3, 110], [C.x - 15, C.y + 14, 46], [C.x + 16, C.y + 16, 46]];
    let best = 0, side = 0;
    for (const [lx, ly, r] of lights) { const k = 1 - Math.hypot(lx - x, ly - y) / r; if (k > best) { best = k; side = lx - x >= 0 ? 1 : -1; } }
    return hashInts(seed, Math.round(x), 0x7ee) % 2 ? side : 0;
  };
  const add = (art, x, y, params = {}, solid, role) => {
    if (art === 'mictlan.reeds') params = { ...params, rim: reedRim(x, y) };
    const p = { art, x: Math.round(x), y: Math.round(y), params, seed: hashInts(seed, Math.round(x), Math.round(y)), solid, role };
    props.push(p);
    return p;
  };
  const clear = (x, y, r) => props.every((p) => !p.solid || Math.hypot(p.x - x, (p.y - y) * 1.5) > r + p.solid.rx);
  const boulder = (x, y, size, wet = false, o = {}) => {
    const params = { size, wet, scale: o.scale ?? rng.range(0.74, 1.3), squat: o.squat ?? rng.range(0.6, 1.5), wide: o.wide ?? rng.range(0.78, 1.3), dark: !!o.dark, ...(o.lean ? { lean: o.lean, broken: true } : {}) };
    const fd = Math.hypot(F.x - x, F.y - 3 - y);
    if (fd < 150 && fd > 1) params.fire = [(F.x - x) / fd, (F.y - 3 - y) / fd];
    const sh = boulderShape(params);
    const p = add('mictlan.boulder', x, y, params, o.solid === false ? undefined : { rx: sh.rx * 0.92, ry: Math.max(2.5, sh.ry * KY * 0.8) });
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

  // ---- the far bank -------------------------------------------------------------------------
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };
  mirror(add('mictlan.dog', sockets.dog.x, sockets.dog.y, {}, undefined, 'dog'));
  mirror(add('mictlan.flame', sockets.dog.x - 30, far[sockets.dog.x - 30] - FAR_FACE - 3, { size: 0 }, undefined, 'dogfire'));
  mirror(add('mictlan.flame', 104, far[104] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(sockets.dog.x - 46, far[sockets.dog.x - 46] - FAR_FACE - 2, 0, false, { scale: 0.9, solid: false }));
  mirror(boulder(196, far[196] - FAR_FACE - 2, 0, false, { scale: 1.1, squat: 0.7, solid: false }));
  mirror(boulder(430, far[430] - FAR_FACE - 3, 1, false, { scale: 0.8, squat: 0.8, solid: false }));

  // ---- stone: outcrop south-east of the fire, mass at the way down, singles ------------------
  const OX = 300, OY = 172;
  boulder(OX, OY, 2, false, { scale: 1.25, squat: 1.35, wide: 0.9, lean: 0.38 });
  boulder(OX - 22, OY + 5, 1, false, { scale: 1.1, squat: 0.8, wide: 1.2 });
  boulder(OX + 21, OY + 3, 1, false, { scale: 0.95, squat: 1.1 });
  boulder(OX + 6, OY + 10, 0, false, { scale: 1.1 });
  boulder(16, 116, 2, false, { scale: 1.1, squat: 1.2 }); boulder(36, 108, 0); boulder(14, 172, 1, false, { squat: 0.8 });
  boulder(288, 88, 1, true, { squat: 0.7 }); boulder(302, 91, 0, true);
  boulder(w - 24, 124, 2, false, { scale: 1.15 }); boulder(w - 48, 176, 1);
  for (let i = 0; i < 9; i++) {
    const x = rng.range(70, w - 70), y = rng.range(118, 186), z = zone(x, y);
    if (z !== 'bank' || Math.hypot(x - F.x, (y - F.y) * 1.5) < 70 || !clear(x, y, 40)) continue;
    boulder(x, y, 0, false, { scale: rng.range(0.7, 1.1) });
  }

  // ---- plants ----------------------------------------------------------------------------------
  for (const [x0, x1] of [[34, 104], [382, 452]]) {
    for (let x = x0; x <= x1; x += rng.int(7, 11)) add('mictlan.reeds', x + rng.range(-2, 2), shore[Math.round(x)] + rng.range(-2, 5), { tall: rng.chance(0.5) });
  }
  for (let k = 0, x0 = 110 + rng.range(0, 4); k < 4; k++) {
    const half = rng.range(18, 21), cx = x0 + half;
    x0 += half * 2 - 3;
    const n = rng.int(5, 6);
    for (let k2 = 0; k2 < n; k2++) {
      const x = cx - half + (2 * half * (k2 + rng.range(0.25, 0.75))) / n, xi = Math.round(x);
      const mid = 1 - Math.abs((k2 + 0.5) / n - 0.5) * 2;
      add('mictlan.reeds', x, shore[xi] + rng.range(-3, 1) + (1 - mid) * 3, { tall: mid > 0.3 || rng.chance(0.4), dry: 0 });
    }
    for (let k2 = rng.int(1, 2); k2 > 0; k2--) { const x = cx + rng.range(-half, half); add('mictlan.tuft', x, shore[Math.round(x)] + rng.range(4, 6), { size: 1 }); }
  }
  for (let i = 0; i < 30; i++) {
    const x = rng.range(24, w - 24), y = rng.range(112, 190);
    const edge = y > 172 || x < 64 || x > w - 80;
    if (!edge || zone(x, y) !== 'bank' || !clear(x, y, 14) || Math.hypot(x - F.x, y - F.y) < 52) continue;
    if (rng.chance(0.7)) add('mictlan.tzihuactli', x, y, { size: rng.int(0, 2) }, { rx: 4, ry: 2 });
    else add('mictlan.thornbrush', x, y, { size: rng.int(0, 1) }, { rx: 5, ry: 2 });
  }
  for (let t = 0.08; t < 0.8; t += rng.range(0.07, 0.13)) {
    let run = 0, total = 0; for (let i = 0; i + 1 < path.length; i++) total += Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    for (let i = 0; i + 1 < path.length; i++) {
      const len = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
      if ((run + len) / total >= t) {
        const k = (t * total - run) / len, side = rng.chance(0.5) ? 1 : -1;
        const nx = -(path[i + 1][1] - path[i][1]) / len, ny = (path[i + 1][0] - path[i][0]) / len;
        const x = path[i][0] + (path[i + 1][0] - path[i][0]) * k + nx * side * 13, y = path[i][1] + (path[i + 1][1] - path[i][1]) * k + ny * side * 13;
        if (zone(x, y) === 'bank' && clear(x, y, 8)) add('mictlan.tuft', x, y, { size: 0 });
        break;
      }
      run += len;
    }
  }
  boulder(34, 206, 2, false, { dark: true, scale: 1.3, squat: 1.2 }); boulder(66, 212, 1, false, { dark: true }); add('mictlan.tzihuactli', 88, 206, { size: 2 }); add('mictlan.thornbrush', 12, 200, { size: 1, dark: true });
  boulder(w - 40, 207, 2, false, { dark: true, scale: 1.2 }); boulder(w - 78, 212, 1, false, { dark: true, squat: 0.7 }); add('mictlan.thornbrush', w - 104, 208, { size: 1, dark: true }); add('mictlan.tzihuactli', w - 14, 200, { size: 2 });
  boulder(232, 214, 1, false, { dark: true, squat: 0.6, wide: 1.3 }); add('mictlan.thornbrush', 262, 213, { size: 1, dark: true });

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = z === 'far' || z === 'farface' || z === 'water' ? 1 : 0;
    if (y < shore[x] + 4) s = 1;
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const meta = ROOM_ARCHETYPES.near_bank;
  const room = {
    id: meta.id,
    archetype: 'near_bank',
    title: meta.title,
    subtitle: meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: false,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables: [],
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };

  // Only place exit beacon props when explicitly requested by a run node so legacy arena/check frames remain pure
  attachExits(room, [{ x: 444, y: 146, dir: 'east' }, { x: 444, y: 164, dir: 'east' }], opts, !!opts.exits);
  return room;
}

// =================================================================================================
// 2. REED SHOALS: braided shallow water, stepping-stone islets, narrow reed chokes & wide flanking bank
// =================================================================================================

function buildReedShoals(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x540a1));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 34, y: 146 },
    fire: { x: 168, y: 132 },
    shrine: { x: 256, y: 136 },
  };
  const F = sockets.fire;

  // Northern braided shore with two deep shallow bays pinching down toward the stepping islets
  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  const bay1X = 122 + rng.range(-10, 10);
  const bay2X = 336 + rng.range(-10, 10);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 72) - 0.5) * 9 + (vnoise(ns ^ 0x41, x, 0, 19) - 0.5) * 4;
    const bay1 = 22 * Math.exp(-(((x - bay1X) / 28) ** 2));
    const bay2 = 24 * Math.exp(-(((x - bay2X) / 30) ** 2));
    const isletPush = 14 * Math.exp(-(((x - 232) / 36) ** 2));
    shore[x] = 68 + wander + bay1 + bay2 - isletPush;
    far[x] = 19 + (vnoise(ns ^ 0xf02, x, 0, 64) - 0.5) * 4 + (vnoise(ns ^ 0xf03, x, 0, 15) - 0.5) * 2;
    south[x] = 194 + (vnoise(ns ^ 0x91, x, 0, 58) - 0.5) * 6;
  }

  // Two braided shallow water channels carved inside the bank, leaving two dry islets + wide southern flank
  const poolA = { x: 136 + rng.range(-6, 6), y: 102 + rng.range(-4, 4), rx: 28, ry: 12 };
  const poolB = { x: 318 + rng.range(-6, 6), y: 100 + rng.range(-4, 4), rx: 30, ry: 13 };
  const isletA = { x: 226 + rng.range(-6, 6), y: 98, rx: 46, ry: 20 };
  const isletB = { x: 392 + rng.range(-6, 6), y: 112, rx: 40, ry: 22 };

  // Two routes: northern stepping-stone causeway across the islets, and broad southern bank
  const path = [
    [-8, 146],
    [72, 146],
    [152, 152],
    [232, 150],
    [324, 156],
    [408, 146],
    [474, 134],
  ];
  const causeway = [
    [68, 140],
    [164, 128],
    [228, 108],
    [292, 124],
    [386, 118],
    [450, 116],
  ];
  const hollow = { x: 230, y: 106, rx: 36, ry: 14 };

  const inPool = (x, y, pool) => {
    const wob = (vnoise(ns ^ 0x227, x, y, 16) - 0.5) * 0.22;
    return ((x - pool.x) / pool.rx) ** 2 + ((y - pool.y) / pool.ry) ** 2 + wob < 1;
  };
  const inIslet = (x, y, isl) => ((x - isl.x) / isl.rx) ** 2 + ((y - isl.y) / isl.ry) ** 2 < 1;

  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    const onCauseway = alongPath(causeway, x, y).d < 14;
    const onSouthPath = alongPath(path, x, y).d < 13;
    if (y < shore[xi] && !inIslet(x, y, isletA) && !onCauseway) return 'water';
    if (!onCauseway && !onSouthPath && !inIslet(x, y, isletA) && (inPool(x, y, poolA) || inPool(x, y, poolB))) return 'water';
    if (y < shore[xi] + 6) return 'strand';
    if (onCauseway || onSouthPath) return 'path';
    if (inIslet(x, y, isletA) || inIslet(x, y, isletB)) return 'islet';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  const { add, clear, boulder } = makePropHelpers(seed, rng, F, props);
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };

  // Focal pyre & offerings on the west-central bank overlooking the shoals
  add('mictlan.pyre', F.x, F.y, {}, { rx: 12, ry: 5.5 }, 'fire');
  add('mictlan.flame', F.x, F.y - 4, { size: 1 }, undefined, 'flame');
  add('mictlan.jar', F.x - 24, F.y - 7, {}, { rx: 5, ry: 2.5 });
  add('mictlan.bundle', F.x + 24, F.y - 8, {}, { rx: 6, ry: 2.5 });

  // Twin pine torches marking the eastern stepping ford
  add('mictlan.torch', 356, 126, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', 356, 107, { size: 0 }, undefined, 'flame');
  add('mictlan.torch', 356, 166, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', 356, 147, { size: 0 }, undefined, 'flame');

  // Far-bank fires & silhouettes mirrored in the braided river
  mirror(add('mictlan.flame', 148, far[148] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(add('mictlan.flame', 344, far[344] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(88, far[88] - FAR_FACE - 2, 0, false, { scale: 0.9, solid: false }));
  mirror(boulder(252, far[252] - FAR_FACE - 2, 1, false, { scale: 0.85, squat: 0.75, solid: false }));
  mirror(boulder(416, far[416] - FAR_FACE - 2, 0, false, { scale: 1.0, solid: false }));

  // Tactical cover boulders + river driftwood pilings (leaving wide lanes everywhere)
  boulder(254, 168, 2, false, { scale: 1.15, squat: 1.35, wide: 0.9, lean: -0.3 });
  boulder(274, 174, 0, false, { scale: 0.9 });
  boulder(98, 174, 2, false, { scale: 1.05, squat: 1.3, wide: 0.95 });
  boulder(392, 172, 1, true, { scale: 1.1, squat: 1.35 });
  add('mictlan.driftwood', poolA.x + 12, poolA.y + 12, { variant: 0 }, { rx: 10, ry: 3.5 }, 'driftwood');
  add('mictlan.driftwood', poolB.x - 10, poolB.y + 13, { variant: 1 }, { rx: 10, ry: 3.5 }, 'driftwood');

  // Lush reed beds along the shorelines and around the shallow pools (non-solid so no snag traps)
  for (let x = 22; x <= w - 22; x += rng.int(10, 15)) {
    const sy = shore[Math.round(x)];
    const rim = Math.abs(x - F.x) < 95 ? (F.x >= x ? 1 : -1) : 0;
    add('mictlan.reeds', x + rng.range(-2, 2), sy + rng.range(-2, 4), { tall: rng.chance(0.55), rim });
  }
  for (const pool of [poolA, poolB]) {
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + rng.range(-0.2, 0.2);
      const rx = pool.x + Math.cos(a) * (pool.rx - 2), ry = pool.y + Math.sin(a) * (pool.ry - 1);
      add('mictlan.reeds', rx, ry, { tall: k % 2 === 0, rim: F.x >= rx ? 1 : -1 });
    }
  }
  // Tufts along the islets and dry foreground corners
  for (let i = 0; i < 16; i++) {
    const x = rng.range(48, w - 48), y = rng.range(92, 184);
    const z = zone(x, y);
    if ((z === 'islet' || z === 'bank') && clear(x, y, 10)) add('mictlan.tuft', x, y, { size: rng.int(0, 1) });
  }
  boulder(26, 206, 2, false, { dark: true, scale: 1.2 });
  boulder(w - 30, 207, 2, false, { dark: true, scale: 1.15 });
  add('mictlan.tzihuactli', 74, 204, { size: 1 });
  add('mictlan.thornbrush', w - 82, 205, { size: 1, dark: true });

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = (z === 'far' || z === 'farface' || z === 'water') ? 1 : 0;
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const meta = ROOM_ARCHETYPES.reed_shoals;
  const room = {
    id: meta.id,
    archetype: 'reed_shoals',
    title: meta.title,
    subtitle: meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: false,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables: [],
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };
  attachExits(room, [{ x: 446, y: 118, dir: 'east' }, { x: 446, y: 168, dir: 'east' }], opts, true);
  return room;
}

// =================================================================================================
// 3. BASALT CAIRN: tall obsidian-basalt monolith arena, twin braziers, hanging amatl banners
// =================================================================================================

function buildBasaltCairn(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0xba5a17));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 34, y: 132 },
    fire: { x: 240, y: 126 },
    shrine: { x: 240, y: 128 },
  };
  const F = sockets.fire;

  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const w1 = (vnoise(ns, x, 0, 80) - 0.5) * 6 + (vnoise(ns ^ 0x33, x, 0, 22) - 0.5) * 3;
    shore[x] = 48 + w1;
    far[x] = 15 + (vnoise(ns ^ 0xfa1, x, 0, 60) - 0.5) * 3;
    south[x] = 196 + (vnoise(ns ^ 0x89, x, 0, 56) - 0.5) * 5;
  }

  const path = [
    [-8, 132],
    [82, 130],
    [176, 128],
    [240, 126],
    [314, 128],
    [400, 132],
    [474, 132],
  ];
  const hollow = { x: 240, y: 128, rx: 40, ry: 18 };

  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    if (y < shore[xi]) return 'water';
    if (y < shore[xi] + 6) return 'strand';
    const p = alongPath(path, x, y);
    if (p.d < 13) return 'path';
    // Raised volcanic stone terrace across the central arena
    if (x > 36 && x < w - 36 && y > shore[xi] + 10 && y < south[xi] - 8) return 'stone_floor';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  const { add, clear, boulder, monolith } = makePropHelpers(seed, rng, F, props);
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };

  // Four monumental carved obsidian-basalt monoliths (cover sightlines & wall-slam targets!)
  const jitter = (a, b) => Math.round(rng.range(a, b));
  monolith(142 + jitter(-8, 8), 96 + jitter(-5, 5), 1);
  monolith(266 + jitter(-8, 8), 92 + jitter(-5, 5), 2);
  monolith(192 + jitter(-8, 8), 166 + jitter(-5, 5), 2);
  monolith(334 + jitter(-8, 8), 160 + jitter(-5, 5), 1);

  // Twin lit stone braziers framing the central corridor
  add('mictlan.brazier', 180, 124, { lit: true }, { rx: 8, ry: 4 }, 'brazier');
  add('mictlan.brazier', 300, 124, { lit: true }, { rx: 8, ry: 4 }, 'brazier');

  // Paper-draped basalt cairns at the ceremonial approaches
  add('mictlan.cairn', 82, 84, { variant: 0, lit: false }, { rx: 8, ry: 4 }, 'cairn', true);
  add('mictlan.cairn', 392, 82, { variant: 1, lit: false }, { rx: 8, ry: 4 }, 'cairn', true);
  add('mictlan.cairn', 96, 178, { variant: 1, lit: false }, { rx: 8, ry: 4 }, 'cairn');

  // Hanging amatl paper banners at safe perimeter posts (away from center lanes)
  add('mictlan.banner', 62, 68, {}, { rx: 2.5, ry: 1.5 }, 'banner');
  add('mictlan.banner', 416, 68, {}, { rx: 2.5, ry: 1.5 }, 'banner');

  // Offerings & distant far-bank fires
  add('mictlan.bundle', 240, 80, {}, { rx: 6, ry: 2.5 });
  mirror(add('mictlan.flame', 136, far[136] - FAR_FACE - 2, { size: 0 }, undefined, 'farfire'));
  mirror(add('mictlan.flame', 348, far[348] - FAR_FACE - 2, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(226, far[226] - FAR_FACE - 2, 0, false, { scale: 0.9, solid: false }));

  // Edge dark basalt boulders & sparse thornbrush
  boulder(18, 92, 2, false, { scale: 1.05, squat: 1.2 });
  boulder(18, 176, 1, false, { scale: 1.0 });
  boulder(30, 206, 2, false, { dark: true, scale: 1.2 });
  boulder(w - 34, 207, 2, false, { dark: true, scale: 1.2 });
  for (let i = 0; i < 12; i++) {
    const x = rng.range(36, w - 36), y = rng.range(64, 186);
    if ((y > 176 || y < 74) && clear(x, y, 16)) add('mictlan.tuft', x, y, { size: 0 });
  }

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = (z === 'far' || z === 'farface' || z === 'water') ? 1 : 0;
    if (y < shore[x] + 4) s = 1;
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const meta = ROOM_ARCHETYPES.basalt_cairn;
  const room = {
    id: meta.id,
    archetype: 'basalt_cairn',
    title: meta.title,
    subtitle: meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: false,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables: [],
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };
  attachExits(room, [{ x: 448, y: 102, dir: 'east' }, { x: 448, y: 164, dir: 'east' }], opts, true);
  return room;
}

// =================================================================================================
// 4. KIN-FIRE CROSSING: serene non-combat shrine & mythic event clearing
// =================================================================================================

function buildKinFire(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x41af1));
  const ns = rng.next();
  const isEvent = opts.kind === 'event' || opts.node?.kind === 'event' || !!opts.eventId;

  const sockets = {
    entrance: { x: 38, y: 138 },
    fire: { x: 204, y: 128 },
    shrine: { x: 302, y: 126 },
  };
  const F = sockets.fire;

  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 88) - 0.5) * 7 + (vnoise(ns ^ 0x22, x, 0, 22) - 0.5) * 3;
    const cove = 7 * Math.exp(-(((x - 240) / 90) ** 2));
    shore[x] = 68 + wander - cove;
    far[x] = 22 + (vnoise(ns ^ 0xf12, x, 0, 68) - 0.5) * 4;
    south[x] = 192 + (vnoise(ns ^ 0x77, x, 0, 64) - 0.5) * 6;
  }

  const path = [
    [-8, 138],
    [96, 138],
    [204, 146],
    [302, 142],
    [392, 138],
    [474, 136],
  ];
  const hollow = { x: 204, y: 132, rx: 46, ry: 22 };

  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    if (y < shore[xi]) return 'water';
    if (y < shore[xi] + 7) return 'strand';
    if (Math.hypot((x - F.x) / 56, (y - F.y) / 28) < 1) return 'path';
    if (alongPath(path, x, y).d < 12) return 'path';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  const { add, clear, boulder } = makePropHelpers(seed, rng, F, props);
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };

  // Central offering hearth & kin-burned funerary goods
  add('mictlan.pyre', F.x, F.y, {}, { rx: 13, ry: 6 }, 'fire');
  add('mictlan.flame', F.x, F.y - 4, { size: 1 }, undefined, 'flame');
  add('mictlan.jar_shrine', F.x - 32, F.y - 10, { variant: 0 }, { rx: 7, ry: 3 }, 'jar_shrine');
  add('mictlan.loom_relic', F.x + 30, F.y - 14, { variant: 0 }, { rx: 8, ry: 3.5 }, 'loom_relic');
  add('mictlan.bundle', F.x - 28, F.y + 12, {}, { rx: 6, ry: 2.5 });

  // Focal Shrine or Mythic Event Altar
  const altarX = sockets.shrine.x, altarY = sockets.shrine.y;
  const deity = opts.deity ?? 'xiuhtecuhtli';
  if (isEvent) {
    const evArt = opts.eventPropArt ?? 'mictlan.shrine';
    const evParams = evArt === 'mictlan.shrine'
      ? { deity: 'offering', active: true }
      : evArt === 'mictlan.monolith'
        ? { size: 1 }
        : evArt === 'mictlan.cairn'
          ? { variant: 0, lit: true }
          : evArt === 'mictlan.loom_relic' || evArt === 'mictlan.jar_shrine'
            ? { variant: 0 }
            : {};
    add(evArt, altarX, altarY, evParams, { rx: 10, ry: 5 }, 'event_altar');
  } else {
    add('mictlan.shrine', altarX, altarY, { deity, active: true }, { rx: 10, ry: 5 }, 'shrine');
  }

  // Warm pine torches framing the quiet clearing
  add('mictlan.torch', 132, 102, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', 132, 83, { size: 0 }, undefined, 'flame');
  add('mictlan.torch', 348, 102, {}, { rx: 2.5, ry: 1.5 }, 'torch');
  add('mictlan.flame', 348, 83, { size: 0 }, undefined, 'flame');
  add('mictlan.cairn', 102, 166, { variant: 0, lit: false }, { rx: 8, ry: 4 }, 'cairn');

  // Quiet shoreline reeds & framing stones
  for (const [x0, x1] of [[24, 120], [358, 456]]) {
    for (let x = x0; x <= x1; x += rng.int(8, 12)) add('mictlan.reeds', x, shore[Math.round(x)] + rng.range(-2, 4), { tall: rng.chance(0.5), rim: F.x >= x ? 1 : -1 });
  }
  boulder(20, 106, 2, false, { scale: 1.1, squat: 1.25 });
  boulder(36, 206, 2, false, { dark: true, scale: 1.2 });
  boulder(w - 38, 206, 2, false, { dark: true, scale: 1.2 });
  for (let i = 0; i < 10; i++) {
    const x = rng.range(48, w - 48), y = rng.range(92, 182);
    if (clear(x, y, 16) && Math.hypot(x - F.x, y - F.y) > 48) add('mictlan.tuft', x, y, { size: 0 });
  }

  // Calm far-bank fires
  mirror(add('mictlan.flame', 164, far[164] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(add('mictlan.flame', 320, far[320] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(240, far[240] - FAR_FACE - 2, 0, false, { scale: 0.9, solid: false }));

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = (z === 'far' || z === 'farface' || z === 'water') ? 1 : 0;
    if (y < shore[x] + 4) s = 1;
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const interactables = isEvent
    ? [
        {
          id: 'event_altar',
          kind: 'event_altar',
          x: altarX,
          y: altarY + 12,
          r: 28,
          label: opts.eventTitle ?? 'Examine the Road Offering',
          payload: { eventId: opts.eventId ?? null },
        },
      ]
    : [
        {
          id: 'kin_fire_hearth',
          kind: 'shrine',
          x: F.x,
          y: F.y + 18,
          r: 26,
          label: 'Warm by the Kin-Fire (Restore 40% HP)',
          payload: { action: 'rest_heal', healFrac: 0.4 },
        },
        {
          id: 'kin_fire_shrine',
          kind: 'shrine',
          x: altarX,
          y: altarY + 12,
          r: 28,
          label: 'Receive Offering at the Shrine',
          payload: { action: 'shrine_offer', deity },
        },
      ];

  const meta = ROOM_ARCHETYPES.kin_fire;
  const room = {
    id: meta.id,
    archetype: 'kin_fire',
    title: meta.title,
    subtitle: isEvent ? 'A quiet turning along the water passage' : meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: true,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables,
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };
  attachExits(room, [{ x: 446, y: 120, dir: 'east' }, { x: 446, y: 158, dir: 'east' }], { ...opts, exitsOpen: true }, true);
  return room;
}

// =================================================================================================
// 5. OBSIDIAN DRIFTWOOD SPIT: narrow dark peninsula with driftwood barricades & tzihuactli (Elite)
// =================================================================================================

function buildObsidianSpit(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x0b51d));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 34, y: 124 },
    fire: { x: 248, y: 120 },
    shrine: { x: 256, y: 124 },
  };
  const F = sockets.fire;

  // Water both north AND south, pinching the dark peninsula gently toward the middle-east
  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const pinch = Math.exp(-(((x - 280) / 145) ** 2));
    const nWob = (vnoise(ns, x, 0, 70) - 0.5) * 7 + (vnoise(ns ^ 0x45, x, 0, 18) - 0.5) * 3;
    const sWob = (vnoise(ns ^ 0x88, x, 0, 68) - 0.5) * 7 + (vnoise(ns ^ 0x91, x, 0, 20) - 0.5) * 3;
    shore[x] = 58 + pinch * 12 + nWob;
    far[x] = 16 + (vnoise(ns ^ 0xfa4, x, 0, 64) - 0.5) * 3.5;
    south[x] = 186 - pinch * 14 + sWob;
  }

  const path = [
    [-8, 124],
    [94, 122],
    [198, 120],
    [296, 122],
    [396, 124],
    [474, 124],
  ];
  const hollow = { x: 248, y: 120, rx: 32, ry: 12 };

  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    if (y < shore[xi]) return 'water';
    if (y < shore[xi] + 6) return 'strand';
    if (y > south[xi] + 6) return 'water';
    if (y > south[xi] - 2) return 'strand';
    if (alongPath(path, x, y).d < 11) return 'path';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  const { add, clear, boulder, monolith } = makePropHelpers(seed, rng, F, props);
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };

  // Sharp obsidian monolith spikes along the spit (cover & wall-slam anchors)
  const j = (a, b) => Math.round(rng.range(a, b));
  monolith(148 + j(-6, 6), 98 + j(-4, 4), 1);
  monolith(252 + j(-6, 6), 146 + j(-4, 4), 2);
  monolith(352 + j(-6, 6), 102 + j(-4, 4), 1);

  // Twin stark braziers lighting the wind-swept spine
  add('mictlan.brazier', 194, 120, { lit: true }, { rx: 8, ry: 4 }, 'brazier');
  add('mictlan.brazier', 306, 122, { lit: true }, { rx: 8, ry: 4 }, 'brazier');

  // Weathered driftwood barricades flanking the water edges (never blocking the central aisle)
  add('mictlan.driftwood', 102, shore[102] + 10, { variant: 0 }, { rx: 11, ry: 3.5 }, 'driftwood');
  add('mictlan.driftwood', 214, south[214] - 10, { variant: 1 }, { rx: 11, ry: 3.5 }, 'driftwood');
  add('mictlan.driftwood', 318, south[318] - 10, { variant: 2 }, { rx: 11, ry: 3.5 }, 'driftwood');
  add('mictlan.cairn', 74, 152, { variant: 1, lit: false }, { rx: 7.5, ry: 3.5 }, 'cairn');

  // Spiny tzihuactli and dry thornbrush thickets at the outer margins (Primeros Memoriales)
  for (let i = 0; i < 24; i++) {
    const x = rng.range(36, w - 50), y = rng.range(74, 174);
    const xi = Math.round(x);
    const nearEdge = y < shore[xi] + 18 || y > south[xi] - 14;
    if (!nearEdge || zone(x, y) !== 'bank' || !clear(x, y, 14)) continue;
    if (rng.chance(0.65)) add('mictlan.tzihuactli', x, y, { size: rng.int(0, 2) }, { rx: 4, ry: 2 });
    else add('mictlan.thornbrush', x, y, { size: rng.int(0, 1) }, { rx: 5, ry: 2 });
  }
  // Wet shore boulders & sparse reeds
  boulder(66, shore[66] + 4, 1, true, { squat: 0.7 });
  boulder(392, shore[392] + 5, 1, true, { squat: 0.7 });
  for (let x = 28; x <= 140; x += rng.int(12, 16)) add('mictlan.reeds', x, shore[Math.round(x)] + 1, { tall: false });
  for (let x = 350; x <= 452; x += rng.int(12, 16)) add('mictlan.reeds', x, shore[Math.round(x)] + 1, { tall: false });

  // Distant far-bank fires mirrored across the dark north water
  mirror(add('mictlan.flame', 120, far[120] - FAR_FACE - 2, { size: 0 }, undefined, 'farfire'));
  mirror(add('mictlan.flame', 364, far[364] - FAR_FACE - 2, { size: 0 }, undefined, 'farfire'));

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = (z === 'far' || z === 'farface' || z === 'water') ? 1 : 0;
    if (y < shore[x] + 4 || y > south[x] - 2) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const meta = ROOM_ARCHETYPES.obsidian_spit;
  const room = {
    id: meta.id,
    archetype: 'obsidian_spit',
    title: meta.title,
    subtitle: meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: false,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables: [],
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };
  attachExits(room, [{ x: 444, y: 108, dir: 'east' }, { x: 444, y: 142, dir: 'east' }], opts, true);
  return room;
}

// =================================================================================================
// 6. FORD OF XOCHITONAL: dramatic boss crossing arena + basalt pillars + waiting tawny river dog
// =================================================================================================

function buildBossFord(seed, opts = {}) {
  const w = ROOM_W, h = ROOM_H;
  const rng = createRng(hashInts(seed, 0x70c41));
  const ns = rng.next();

  const sockets = {
    entrance: { x: 38, y: 138 },
    fire: { x: 224, y: 138 },
    bossSpawn: { x: 296, y: 138 },
    crossing: { x: 356, y: 0 },   // filled in from shore below
    dog: { x: 342, y: 0 },        // authored far-bank stage, filled below
    shrine: { x: 224, y: 138 },
  };
  const F = sockets.fire;

  // Broad river overlooking the far bank where the tawny river dog waits to carry the Wayfarer across
  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wander = (vnoise(ns, x, 0, 84) - 0.5) * 6 + (vnoise(ns ^ 0x55, x, 0, 20) - 0.5) * 2.5;
    const pier = 14 * Math.exp(-(((x - sockets.crossing.x) / 26) ** 2));
    shore[x] = 66 + wander - pier;

    const stage = Math.exp(-(((x - sockets.dog.x) / 26) ** 4));
    const wild = 22 + (vnoise(ns ^ 0xfa7, x, 0, 66) - 0.5) * 4;
    // Guaranteed 30 px far-bank depth at the dog stage so headroom and paws bank always pass
    far[x] = wild * (1 - stage) + (30 + (vnoise(ns ^ 0xfa8, x, 0, 14) - 0.5) * 1.0) * stage;
    south[x] = 198 + (vnoise(ns ^ 0x93, x, 0, 62) - 0.5) * 4;
  }
  sockets.crossing.y = Math.round(shore[sockets.crossing.x]) + 6;
  sockets.dog.y = Math.round(far[sockets.dog.x]) - FAR_FACE - 3;

  const C = sockets.crossing;
  const path = [
    [-8, 138],
    [82, 138],
    [186, 138],
    [282, 136],
    [346, 112],
    [C.x, C.y + 4],
  ];
  const hollow = { x: 224, y: 138, rx: 64, ry: 28 };

  const zone = (x, y) => {
    const xi = Math.max(0, Math.min(w - 1, x | 0));
    if (y < far[xi] - FAR_FACE) return 'far';
    if (y < far[xi]) return 'farface';
    if (y < shore[xi]) return 'water';
    if (y < shore[xi] + 7) return 'strand';
    if (alongPath(path, x, y).d < 14) return 'path';
    // Expansive stone-and-clay ford floor in the central boss arena
    if (x > 58 && x < 424 && y > shore[xi] + 10 && y < south[xi] - 8) return 'stone_floor';
    return 'bank';
  };

  /** @type {Prop[]} */
  const props = [];
  const { add, boulder, monolith } = makePropHelpers(seed, rng, F, props);
  const mirror = (p) => { p.mirror = far[Math.max(0, Math.min(w - 1, p.x))]; return p; };

  // Four monumental basalt cover pillars for baiting Xochitonal's Ford Charge into bossWallCrash!
  const j = (a, b) => Math.round(rng.range(a, b));
  monolith(132 + j(-4, 4), 108 + j(-3, 3), 2, 'boss_pillar');
  monolith(136 + j(-4, 4), 174 + j(-3, 3), 2, 'boss_pillar');
  monolith(320 + j(-4, 4), 110 + j(-3, 3), 2, 'boss_pillar');
  monolith(316 + j(-4, 4), 176 + j(-3, 3), 2, 'boss_pillar');

  // Four dramatic stone braziers illuminating the ford and crossing pier
  add('mictlan.brazier', 76, 98, { lit: true }, { rx: 8, ry: 4 }, 'brazier');
  add('mictlan.brazier', 76, 174, { lit: true }, { rx: 8, ry: 4 }, 'brazier');
  add('mictlan.brazier', C.x - 22, C.y + 14, { lit: true }, { rx: 7, ry: 3.5 }, 'brazier');
  add('mictlan.brazier', C.x + 22, C.y + 14, { lit: true }, { rx: 7, ry: 3.5 }, 'brazier');

  // Paper banners and offering cairns flanking the western ford approach
  add('mictlan.banner', C.x + 30, C.y + 8, {}, { rx: 2, ry: 1.5 }, 'banner');
  add('mictlan.cairn', 408, 134, { variant: 0, lit: true }, { rx: 8, ry: 4 }, 'cairn');
  add('mictlan.jar_shrine', 58, 118, { variant: 1 }, { rx: 6, ry: 3 }, 'jar_shrine');

  // Far bank: the tawny river dog waits on its stage beside its fire to swim across after victory!
  mirror(add('mictlan.dog', sockets.dog.x, sockets.dog.y, {}, undefined, 'dog'));
  mirror(add('mictlan.flame', sockets.dog.x - 32, far[sockets.dog.x - 32] - FAR_FACE - 3, { size: 0 }, undefined, 'dogfire'));
  mirror(add('mictlan.flame', 112, far[112] - FAR_FACE - 3, { size: 0 }, undefined, 'farfire'));
  mirror(boulder(208, far[208] - FAR_FACE - 2, 0, false, { scale: 1.0, solid: false }));
  mirror(boulder(424, far[424] - FAR_FACE - 2, 1, false, { scale: 0.85, squat: 0.75, solid: false }));

  // Shoreline reeds away from the crossing pier sightline + foreground dark boulders
  for (const [x0, x1] of [[24, 128], [404, 458]]) {
    for (let x = x0; x <= x1; x += rng.int(9, 13)) add('mictlan.reeds', x, shore[Math.round(x)] + rng.range(-2, 3), { tall: rng.chance(0.5) });
  }
  boulder(26, 206, 2, false, { dark: true, scale: 1.25 });
  boulder(w - 30, 207, 2, false, { dark: true, scale: 1.2 });
  boulder(444, 152, 2, false, { scale: 1.1, squat: 1.2 });

  // ---- collision & cover -------------------------------------------------------------------
  const solid = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone(x, y);
    let s = (z === 'far' || z === 'farface' || z === 'water') ? 1 : 0;
    if (y < shore[x] + 4) s = 1;
    if (y > south[x]) s = 1;
    if (x < 10 || x > w - 10) s = 1;
    solid[y * w + x] = s;
  }
  const cover = new Uint8Array(w * h);
  bakePropsIntoCollision(props, solid, cover, w, h);

  const marks = buildMarks(seed, F, w, south, zone, props);
  let waterline = 0; for (let x = 0; x < w; x++) waterline += shore[x] / w;

  const meta = ROOM_ARCHETYPES.boss_ford;
  return {
    id: meta.id,
    archetype: 'boss_ford',
    title: meta.title,
    subtitle: meta.subtitle,
    mood: meta.mood,
    isHub: false,
    isSafe: false,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline,
    sockets,
    exits: [],
    interactables: [
      {
        id: 'crossing_dog',
        kind: 'crossing_dog',
        x: C.x,
        y: C.y + 8,
        r: 28,
        label: 'Cross the River with the Tawny Dog',
        payload: { requiresClear: true },
      },
    ],
    props,
    solid,
    cover,
    noiseSeed: ns,
    camMaxY: 0,
    zone,
    path,
    hollow,
    marks,
  };
}

/**
 * Build any of the six Apanohuayan biome rooms deterministically from seed & archetype.
 * @param {number} seed
 * @param {'near_bank'|'reed_shoals'|'basalt_cairn'|'kin_fire'|'obsidian_spit'|'boss_ford'} [archetype]
 * @param {Record<string, any>} [opts]
 */
export function buildBiomeRoom(seed, archetype = 'near_bank', opts = {}) {
  switch (archetype) {
    case 'near_bank':
    case 'bank':
      return buildNearBank(seed, opts);
    case 'reed_shoals':
      return buildReedShoals(seed, opts);
    case 'basalt_cairn':
      return buildBasaltCairn(seed, opts);
    case 'kin_fire':
      return buildKinFire(seed, opts);
    case 'obsidian_spit':
      return buildObsidianSpit(seed, opts);
    case 'boss_ford':
      return buildBossFord(seed, opts);
    default:
      return buildNearBank(seed, opts);
  }
}
