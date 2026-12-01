// The Bardo Threshold: the quiet waiting sanctuary between deaths (OURS, built on the
// Tibetan intermediate-state frame; see docs/LORE.md). Nothing is fought here, and no
// Mexica motifs appear inside the Bardo. The traveller chooses one of three weapons,
// speaks with the fellow dead smith to temper them with chalchihuitl, reads the
// Chronicle Stone, and steps through the Descent Gate into Apanohuayan.
// DOM-free and deterministic for a given seed.

import { createRng, hashInts, vnoise } from '../engine/rng.js';

export const BARDO_W = 480;
export const BARDO_H = 216;

/**
 * Distance from a point to a polyline, and normalised progress along it (0..1).
 * @param {number[][]} pts @param {number} x @param {number} y
 */
function alongPath(pts, x, y) {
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

/**
 * Build the Bardo Threshold sanctuary room.
 * @param {number} [seed]
 * @param {{ weapon?: string, tempers?: Record<string, number>, clears?: number } | null} [meta]
 */
export function buildBardoRoom(seed = 1, meta = null) {
  const w = BARDO_W, h = BARDO_H;
  const rng = createRng(hashInts(seed >>> 0, 0xba4d0));
  const ns = rng.next();
  const equippedWeapon = meta?.weapon ?? 'sword';

  const sockets = {
    entrance: { x: 196, y: 132 },
    fire: { x: 240, y: 92 },       // central smith anvil / silver candle focal point
    shrine: { x: 240, y: 108 },
  };

  // No river in the Bardo: zeroed shorelines and waterline
  const shore = new Float32Array(w);
  const far = new Float32Array(w);
  const south = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const wobble = (vnoise(ns ^ 0x19, x, 0, 48) - 0.5) * 4;
    south[x] = 186 + wobble;
  }

  // Carved dark stone terrace bounded by pale mist ('void_edge')
  const terrace = { x0: 36, x1: 444, y0: 46, y1: 186 };
  const path = [
    [94, 132],
    [156, 132],
    [240, 124],
    [320, 124],
    [408, 124],
  ];
  const hollow = { x: 240, y: 124, rx: 30, ry: 12 };

  /** @param {number} x @param {number} y */
  const inTerrace = (x, y) => {
    const ex = (vnoise(ns ^ 0x31, x, y, 36) - 0.5) * 6;
    const ey = (vnoise(ns ^ 0x57, x, y, 36) - 0.5) * 4;
    const lx = terrace.x0 + ex, rx = terrace.x1 + ex;
    const ty = terrace.y0 + ey, by = terrace.y1 + ey;
    if (x < lx || x > rx || y < ty || y > by) return false;
    // gently beveled corners so the sanctuary reads as an authored stone platform over mist
    const cx = Math.max(0, lx + 20 - x, x - (rx - 20));
    const cy = Math.max(0, ty + 18 - y, y - (by - 18));
    return cx + cy < 26;
  };

  /** @param {number} x @param {number} y */
  const zone = (x, y) => {
    if (!inTerrace(x, y)) return 'void_edge';
    const p = alongPath(path, x, y);
    if (p.d < 12) return 'path';
    // quiet alcoves under Smith, Chronicle, and Pedestals
    if (Math.hypot((x - 240) / 36, (y - 96) / 22) < 1) return 'path';
    return 'stone_floor';
  };

  /** @type {Array<{ art: string, x: number, y: number, params?: Record<string, any>, seed: number, solid?: { rx: number, ry: number }, role?: string, tall?: boolean }>} */
  const props = [];
  const add = (art, x, y, params = {}, solid, role, tall = false) => {
    const p = {
      art,
      x: Math.round(x),
      y: Math.round(y),
      params,
      seed: hashInts(seed >>> 0, Math.round(x), Math.round(y)),
      solid,
      role,
      ...(tall ? { tall: true } : {}),
    };
    props.push(p);
    return p;
  };

  // ---- West-center: Three Weapon Pedestals (clearly spaced, no overlapping prompts) ----
  const pedestals = [
    { id: 'pedestal_sword', weapon: 'sword', label: "Wayfarer's Blade", x: 96, y: 102 },
    { id: 'pedestal_staff', weapon: 'staff', label: 'Ocotl Ash-Staff', x: 138, y: 132 },
    { id: 'pedestal_daggers', weapon: 'daggers', label: 'Itztli Twin Blades', x: 96, y: 162 },
  ];
  for (const pd of pedestals) {
    add(
      'bardo.pedestal',
      pd.x,
      pd.y,
      { weapon: pd.weapon, equipped: equippedWeapon === pd.weapon },
      { rx: 8, ry: 4 },
      `pedestal_${pd.weapon}`
    );
  }

  // ---- North-center: The Bardo Smith (fellow dead, non-Mexica) & Chronicle Stone ----
  add('bardo.smith', 240, 80, {}, { rx: 12, ry: 5.5 }, 'smith');
  add('bardo.chronicle', 316, 84, {}, { rx: 9, ry: 4.5 }, 'chronicle', true);

  // ---- East: The Descent Gate into Apanohuayan ----
  add('bardo.gate', 420, 122, { open: true }, { rx: 9, ry: 5 }, 'gate', true);

  // ---- Quiet sanctuary candles framing the terrace ----
  const candleSpots = [
    { x: 70, y: 88, size: 0 },
    { x: 70, y: 170, size: 0 },
    { x: 212, y: 80, size: 1 },
    { x: 268, y: 80, size: 1 },
    { x: 340, y: 86, size: 0 },
    { x: 396, y: 94, size: 1 },
    { x: 396, y: 152, size: 1 },
    { x: 174, y: 170, size: 0 },
    { x: 306, y: 170, size: 0 },
  ];
  for (const c of candleSpots) {
    add('bardo.candle', c.x, c.y, { size: c.size }, { rx: 3, ry: 2 }, 'candle');
  }

  // ---- Collision & Cover ----
  const solid = new Uint8Array(w * h);
  const cover = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // keep 6 px inside terrace rim so the hero never steps off into mist
      const edgeBlocked = !inTerrace(x, y) || !inTerrace(x - 4, y) || !inTerrace(x + 4, y) || !inTerrace(x, y - 4) || !inTerrace(x, y + 4);
      solid[y * w + x] = edgeBlocked ? 1 : 0;
    }
  }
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

  // Subtle carved floor flagstones that catch candle light softly
  const marks = [
    { kind: 'stone', x: 172, y: 112, r: 8, h: 1.2, ang: 0 },
    { kind: 'stone', x: 240, y: 146, r: 9, h: 1.2, ang: 0.1 },
    { kind: 'stone', x: 350, y: 138, r: 8, h: 1.2, ang: -0.05 },
  ];

  // ---- Interactables (all positioned at guaranteed open approach points) ----
  const interactables = [
    ...pedestals.map((pd) => ({
      id: pd.id,
      kind: 'weapon_pedestal',
      x: pd.x,
      y: pd.y + 8,
      r: 24,
      label: pd.label,
      payload: { weapon: pd.weapon },
    })),
    {
      id: 'bardo_smith',
      kind: 'smith',
      x: 240,
      y: 94,
      r: 28,
      label: 'The Bardo Smith',
      payload: {},
    },
    {
      id: 'bardo_chronicle',
      kind: 'chronicle',
      x: 316,
      y: 98,
      r: 26,
      label: 'Chronicle Stone',
      payload: {},
    },
    {
      id: 'descent_gate',
      kind: 'descent_gate',
      x: 400,
      y: 124,
      r: 28,
      label: 'Descend into Apanohuayan',
      payload: { biome: 'apanohuayan' },
    },
  ];

  return {
    id: 'bardo.threshold',
    archetype: 'bardo',
    title: 'THE BARDO THRESHOLD',
    subtitle: 'The quiet place between deaths',
    mood: 'bardo_sanctuary',
    isHub: true,
    isSafe: true,
    seed: seed >>> 0,
    w,
    h,
    shore,
    far,
    south,
    waterline: 0,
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
}
