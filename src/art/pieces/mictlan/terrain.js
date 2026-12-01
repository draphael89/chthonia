// Room ground painter for the Bardo Threshold and all six Apanohuayan road stages.
// The room (src/world/room.js, biome.js, bardo.js) declares what kind of land each pixel is
// via room.zone(x, y) and room.archetype; this file paints that land with sculpted strata,
// embedded basalt flagstones, river shoals, and clean cluster discipline (DOM-free).
//
// Design rules:
//  - Never paint abrupt concentric albedo bands around fires: let normal-mapped stone slabs,
//    packed clay terraces, and organic earth swells break firelight naturally without rings.
//  - Every texture mark is a coherent multi-pixel cluster (never 1px orphan confetti).
//  - Each of the 7 archetypes has its own unmistakable ground material & value hierarchy.

import { PixelBuf } from '../../../engine/pixelbuf.js';
import { fbm, vnoise, hashInts, createRng } from '../../../engine/rng.js';
import { RAMPS } from '../../../engine/palette.js';
import { R } from '../../paintkit.js';
import { getArt } from '../../registry.js';

const WATER = { m: 1, s: 0.78, g: 0.86 };
/** height of the far bank's cut face (mirrors room.js FAR_FACE so art stays world-independent) */
const FAR_FACE = 5;

const step = (c, k) => {
  for (const name of ['silt', 'stone', 'umber', 'bone', 'obsidian', 'jade', 'indigo']) {
    const r = RAMPS[name], i = r.indexOf(c);
    if (i >= 0) return r[Math.max(0, Math.min(r.length - 1, i + k))];
  }
  return c;
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Paint one sculpted ground cluster (clod, flat stepping flagstone, or raised bank lip)
 * with a clean fire-facing lit plane, rounded dark back, and grounded shadow behind it.
 */
function makeFormPainter(b, w, h, ns, at, land, taken, toFire) {
  let formId = 0;
  return (cx, cy, rx, ry, ang, o) => {
    const ca = Math.cos(ang), sa = Math.sin(ang), R0 = Math.ceil(Math.max(rx, ry)) + 3, fid = hashInts(ns, ++formId);
    const [fx, fy] = toFire(cx, cy), face = o.face ?? 0.45, shadeLen = o.shade ?? 1.6;
    const wander = o.flat ? 0.12 : Math.min(0.32, 0.08 * Math.min(rx, ry));
    const inside = (x, y) => {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
      return { dx, dy, r: Math.hypot(u, v) / (1 + (vnoise(fid, x, y, 4) - 0.5) * wander) };
    };
    const painted = [];
    for (let y = Math.floor(cy - R0); y <= cy + R0; y++) for (let x = Math.floor(cx - R0); x <= cx + R0; x++) {
      if (!land(at(x, y))) continue;
      const { dx, dy, r } = inside(x, y);
      if (r > 1) continue;
      const q = b.get(x, y);
      if (!q) continue;
      const dl = Math.hypot(dx, dy) || 1, t = (dx * fx + dy * fy) / dl;
      const lit = t > 1 - face * 2 && r > (o.flat ? 0.42 : 0.32);
      const n = o.flat
        ? (lit ? [fx * o.slope, fy * o.slope * 0.85] : [0, 0.08])
        : (lit ? [fx * o.slope, fy * o.slope * 0.85] : [(dx / dl) * o.slope * 0.25 * r, (dy / dl) * o.slope * 0.25 * r * 0.85]);
      painted.push([x, y, {
        c: lit ? o.lit(q.c, r) : o.body(q.c, r),
        h: Math.min(4, (q.h ?? 2) + o.hgt * (o.flat ? 0.85 : 1 - r * r * 0.45)),
        n, s: o.s ?? q.s, g: o.g ?? q.g,
      }]);
    }
    for (const [x, y, spec] of painted) { b.put(x, y, spec); taken[y * w + x] = 1; }
    if (shadeLen > 0) for (let y = Math.floor(cy - R0); y <= cy + R0; y++) for (let x = Math.floor(cx - R0); x <= cx + R0; x++) {
      if (!land(at(x, y)) || taken[y * w + x]) continue;
      const sx = x + fx * shadeLen, sy = y + fy * shadeLen;
      if (inside(Math.round(sx - 0.5), Math.round(sy - 0.5)).r > 1) continue;
      const q = b.get(x, y);
      if (q) { b.put(x, y, { ...q, c: step(q.c, -1), n: q.n ?? [0, 0] }); taken[y * w + x] = 2; }
    }
  };
}

/**
 * Paint a clean carved basalt/slate flagstone slab at (cx, cy) — horizontal top plane,
 * subtle beveled lit north-west/fire edge, crisp 1px recessed soil seam under the south edge.
 */
function paintSlab(b, w, h, cx, cy, rx, ry, at, land, taken, tone, edgeTone, seamTone) {
  const x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 1);
  const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 2);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h || !land(at(x, y))) continue;
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    const r = Math.max(Math.abs(dx) * 0.88 + Math.abs(dy) * 0.32, Math.hypot(dx, dy));
    if (r <= 1.0) {
      const topBevel = dy < -0.52 || dx < -0.62;
      const southLip = dy > 0.62;
      const c = southLip ? step(tone, -1) : topBevel ? edgeTone : tone;
      const n = southLip ? [0, 0.35] : topBevel ? [-0.22, -0.25] : [0, 0];
      b.put(x, y, { c, h: southLip ? 2.2 : 2.8, n, s: 0.14, g: 0.4 });
      taken[y * w + x] = 1;
    } else if (dy > 0.5 && r <= 1.24 && !taken[y * w + x]) {
      const q = b.get(x, y);
      if (q) { b.put(x, y, { ...q, c: seamTone, h: Math.max(0.8, (q.h ?? 1.5) - 0.4), n: [0, 0] }); taken[y * w + x] = 2; }
    }
  }
}

/** Two-pass coherent cluster cleanup: removes any lone 1px crumb whose colour+normal matches no neighbour. */
function cleanLandCrumbs(b, w, h, at, land) {
  const key = (x, y) => {
    const o = (y * w + x) * 4;
    return ((b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2]) * 4099 + b.data[o + 2] * 257 + b.data[o + 3];
  };
  for (let pass = 0; pass < 2; pass++) {
    const fixes = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (!land(at(x, y))) continue;
      const k = key(x, y), count = new Map();
      let alone = true;
      for (let dy = -1; dy <= 1 && alone; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const kk = key(x + dx, y + dy);
        if (kk === k) { alone = false; break; }
        if (land(at(x + dx, y + dy)) && (dx === 0 || dy === 0)) {
          const prev = count.get(kk);
          count.set(kk, prev ? [prev[0] + 1, prev[1], prev[2]] : [1, x + dx, y + dy]);
        }
      }
      if (!alone || !count.size) continue;
      const [, sx, sy] = [...count.values()].sort((p, q) => q[0] - p[0])[0];
      fixes.push([x, y, sx, sy]);
    }
    if (!fixes.length) break;
    for (const [x, y, sx, sy] of fixes) {
      const o = (y * w + x) * 4, so = (sy * w + sx) * 4;
      for (let c = 0; c < 3; c++) b.color[o + c] = b.color[so + c];
      b.data[o + 2] = b.data[so + 2]; b.data[o + 3] = b.data[so + 3];
    }
  }
}

/** Paint the Bardo Threshold: quiet fitted cool-slate stone terrace rimmed by pale luminous mist. */
function paintBardo(room) {
  const { w, h, zone } = room, ns = hashInts(room.noiseSeed ?? room.seed ?? 1, 0xba4d0);
  const b = new PixelBuf(w, h);
  const kind = new Array(w * h);
  const cx = w * 0.5, cy = h * 0.54;

  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = zone ? zone(x, y) : 'stone_floor';
    kind[y * w + x] = z;
    if (z === 'void_edge' || z === 'water' || z === 'far' || z === 'farface') {
      // luminous mist chasm surrounding the stone terrace
      const edgeD = Math.hypot((x - cx) / (w * 0.52), (y - cy) / (h * 0.48));
      const mistTone = edgeD < 0.85 ? 2 : edgeD < 0.98 ? 1 : 0;
      const n = vnoise(ns ^ 0x41, Math.floor(x / 4), Math.floor(y / 2), 6);
      b.put(x, y, { c: R('indigo', Math.max(0, mistTone - (n > 0.65 ? 0 : 1))), h: 0, n: [0, 0] });
      continue;
    }
    // fitted dressed stone slabs on a quiet staggered masonry course (24x14 px courses)
    const row = Math.floor(y / 14);
    const stagger = (row & 1) * 12;
    const col = Math.floor((x + stagger) / 24);
    const lx = (x + stagger) % 24, ly = y % 14;
    const joint = lx === 0 || ly === 0;
    const tileHash = hashInts(ns, col, row);
    const toneVar = (tileHash & 7) === 0 ? 1 : (tileHash & 7) === 1 ? -1 : 0;
    const dCenter = Math.hypot((x - cx) / 140, (y - cy) / 70);
    const terraceDrop = dCenter > 0.92 ? -1 : 0;

    // subtle threshold walkway inlaid with cool pale-ash flagstones leading toward the east gate
    const onWalk = z === 'path' || (Math.abs(y - (room.sockets?.fire?.y ?? cy + 8)) < 14 && x > 56 && x < w - 36);
    if (joint) {
      b.put(x, y, { c: R('stone', Math.max(0, 1 + terraceDrop)), h: 1.4, n: [0, 0.15] });
    } else {
      const baseIdx = Math.max(1, Math.min(5, (onWalk ? 3 : 2) + toneVar + terraceDrop));
      const bevel = ly === 1 || lx === 1;
      const shade = ly === 13;
      const c = bevel ? R('stone', Math.min(5, baseIdx + 1)) : shade ? R('stone', Math.max(0, baseIdx - 1)) : R('stone', baseIdx);
      const n = bevel ? [-0.12, -0.18] : shade ? [0, 0.2] : [0, 0];
      b.put(x, y, { c, h: 2.2, n, s: onWalk ? 0.16 : 0.1, g: 0.35 });
    }
  }

  // subtle architectural stone curb where the terrace meets the mist drop-off
  const isFloor = (z) => z !== 'void_edge' && z !== 'water' && z !== 'far' && z !== 'farface' && z !== 'out';
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? kind[y * w + x] : 'out');
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    if (!isFloor(at(x, y))) continue;
    const edgeN = !isFloor(at(x, y - 2)), edgeS = !isFloor(at(x, y + 2));
    const edgeW = !isFloor(at(x - 2, y)), edgeE = !isFloor(at(x + 2, y));
    if (edgeN || edgeS || edgeW || edgeE) {
      b.put(x, y, { c: edgeS ? R('stone', 1) : R('ash', 1), h: 3.0, n: [edgeW ? -0.3 : edgeE ? 0.3 : 0, edgeS ? 0.45 : -0.25], s: 0.12, g: 0.3 });
    }
  }

  // quiet concentric inlaid slate ring around the sanctuary center (subtle architectural grounding)
  const fx = room.sockets?.fire?.x ?? Math.round(w * 0.5), fy = room.sockets?.fire?.y ?? Math.round(h * 0.52);
  for (let y = Math.max(2, fy - 34); y < Math.min(h - 2, fy + 34); y++) {
    for (let x = Math.max(2, fx - 64); x < Math.min(w - 2, fx + 64); x++) {
      if (!isFloor(at(x, y))) continue;
      const rd = Math.hypot((x - fx) / 52, (y - fy) / 24);
      if (Math.abs(rd - 1.0) < 0.055) {
        b.put(x, y, { c: R('obsidian', 3), h: 2.3, n: [0, 0], s: 0.25, g: 0.5 });
      }
    }
  }

  cleanLandCrumbs(b, w, h, at, isFloor);
  return b;
}

/** @param {ReturnType<import('../../../world/room.js').buildRoom>} room */
export function paintBank(room) {
  const arch = room.archetype ?? 'near_bank';
  if (arch === 'bardo') return paintBardo(room);

  const { w, h, shore, far, sockets, zone } = room;
  const ns = hashInts(room.noiseSeed ?? room.seed ?? 1, 0x7e44);
  const b = new PixelBuf(w, h);
  const F = sockets?.fire ?? { x: Math.round(w * 0.38), y: Math.round(h * 0.62) };
  const C = sockets?.crossing ?? null;
  const LX = F.x, LY = F.y - 3;
  const fireD = (x, y) => Math.hypot(x - LX, y - LY);
  const toFire = (x, y) => { const d = fireD(x, y) || 1; return [(LX - x) / d, (LY - y) / d]; };

  // Archetype material tuning: every Apanohuayan stage has its own unmistakable ground personality
  const isStoneFloor = arch === 'basalt_cairn';
  const isObsidian = arch === 'obsidian_spit';
  const isShoals = arch === 'reed_shoals';
  const isKinFire = arch === 'kin_fire';
  const isFord = arch === 'boss_ford';

  // Broad earth swells: low-frequency slopes broken into 6 bearings so firelight rakes across land
  const SWELL = 34;
  const U = (x, y) => fbm(ns ^ 0x31, x, y * 1.6, SWELL) + vnoise(ns ^ 0x32, x, y * 1.6, SWELL * 0.48) * 0.3;
  const swell = (x, y, amt) => {
    if (amt <= 0) return [0, 0];
    const gx = (U(x + 3, y) - U(x - 3, y)) / 6 * SWELL, gy = (U(x, y + 3) - U(x, y - 3)) / 6 * SWELL;
    const g = Math.hypot(gx, gy);
    if (g < 0.45) return [0, 0];
    const a = Math.round(Math.atan2(-gy, -gx) / (Math.PI / 3)) * (Math.PI / 3), sl = (g < 0.95 ? 0.12 : 0.22) * amt;
    return [Math.cos(a) * sl, Math.sin(a) * sl * 0.85];
  };

  // Coherent 4px-quantized horizontal noise helper (prevents 1px shoreline/strata orphans)
  const qNoise = (s, x, y, sc) => vnoise(s, Math.floor(x / 4) * 4, y, sc);

  // Far fires: only near them does the far shore keep a warm lit lip
  const farFires = (room.props ?? []).filter((p) => p.role === 'farfire' || p.role === 'dogfire').map((p) => p.x);
  const nearFarFire = (x) => farFires.some((fx) => Math.abs(fx - x) < 20);

  const kind = new Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const zz = zone(x, y), z = zz === 'hollow' ? 'bank' : zz;
    kind[y * w + x] = z;

    if (z === 'far') {
      const fy = far ? far[x] : 22;
      const lip = fy - FAR_FACE - y;
      if (lip < 1.2) {
        const c = nearFarFire(x) ? R('bone', 2) : qNoise(ns ^ 0xf3, x, 0, 14) > 0.52 ? R('stone', 2) : R('silt', 2);
        b.put(x, y, { c, h: FAR_FACE, n: [0, 0.22] });
      } else {
        const ledge = fbm(ns ^ 0xfb, Math.floor(x / 3) * 3, y * 2, 36);
        b.put(x, y, { c: R('silt', lip < 3 ? 2 : ledge < 0.45 ? 0 : 1), h: FAR_FACE, n: [0, 0] });
      }
    } else if (z === 'farface') {
      const fy = far ? far[x] : 22;
      const up = fy - y;
      const strata = up >= 2 && up < 3.4 && qNoise(ns ^ 0xf7, x, 0, 12) > 0.42;
      const wetLine = up < 1.1 && (nearFarFire(x) || qNoise(ns ^ 0xf4, x, 0, 16) > 0.55);
      b.put(x, y, {
        c: wetLine ? R('water', 3) : up < 1.1 ? R('water', 1) : strata ? R('umber', 2) : R('silt', up > 3.5 ? 1 : 0),
        h: Math.max(0, up), n: [0, 0.85], s: up < 1.1 ? 0.55 : 0,
      });
    } else if (z === 'water') {
      const sy = shore ? shore[x] : 76, fy = far ? far[x] : 22;
      const dn = Math.abs(sy - y), df = Math.abs(y - fy), dd = Math.min(dn, df);
      // Ford & Shoals carry slightly brighter shallow turquoise-slate bars so shallows read immediately
      const shallowLift = (isShoals || isFord) && dd < 12 ? 1 : 0;
      let i = dd < 2.2 ? 3 : dd < 6.5 ? 2 : dd < 15 ? 1 : 0;
      if (isFord && dd < 4) i = Math.min(4, i + 1);
      if (dn < 1.5 && qNoise(ns ^ 0x33, x, 0, 14) > 0.42) i = 4;
      b.put(x, y, { c: R('water', Math.min(5, i + (shallowLift && dd < 5 ? 1 : 0))), h: 0, n: [0, 0], ...WATER });
    } else if (z === 'stone_floor' || (isStoneFloor && z !== 'strand')) {
      // Basalt Cairn volcanic stone pavement: broad fitted dark basalt plates with subtle joints
      const row = Math.floor(y / 16), col = Math.floor((x + (row & 1) * 14) / 28);
      const lx = (x + (row & 1) * 14) % 28, ly = y % 16;
      const joint = lx === 0 || ly === 0;
      const hsh = hashInts(ns ^ 0x570, col, row);
      const pathLift = z === 'path' ? 1 : 0;
      const wob = (fbm(ns ^ 0xd17, x, y * 1.5, 28) - 0.5) * 16;
      const dim = (y + wob > 188 ? 1 : 0) + (y + wob * 0.6 > 202 ? 1 : 0);
      if (joint) {
        b.put(x, y, { c: R('stone', 0), h: 1.4, n: [0, 0.15] });
      } else {
        const idx = Math.max(0, Math.min(4, 2 + pathLift + ((hsh & 3) === 0 ? 1 : 0) - dim));
        b.put(x, y, { c: R('stone', idx), h: 2.2, n: [0, 0], s: 0.14, g: 0.35 });
      }
    } else {
      // Near bank / islet / obsidian spit / kin-fire / boss ford earth
      const sy = shore ? shore[x] : 76;
      const d = Math.abs(y - sy), fd = fireD(x, y);
      const wob = (fbm(ns ^ 0xd17, x, y * 1.5, 28) - 0.5) * 18;
      const fall = smooth(174, 206, y);
      const dim = (y + wob > 188 ? 1 : 0) + (y + wob * 0.6 > 203 ? 1 : 0) + (fd + wob * 1.8 > 168 ? 1 : 0);
      const sw = swell(x, y, (z === 'path' ? 0.5 : 0.9) * (1 - fall * 0.5));
      const tilt = [sw[0], sw[1] + fall * 0.36];
      const patch = fbm(ns, x, y * 1.65, 38);
      const patch2 = fbm(ns ^ 0x4a, x, y * 1.4, 18);

      // Gentle landing mound relief (if crossing exists)
      let mound = 0, mn = null;
      if (C) {
        const mx = (x - C.x) / 24, my = (y - C.y - 14) / 18, mk = mx * mx + my * my;
        mound = 3.0 * Math.exp(-mk);
        if (mk < 2.0) {
          const a = Math.atan2(my, mx), facet = Math.round(a / (Math.PI / 3)) * (Math.PI / 3);
          const sl = mk < 0.28 ? 0 : mk < 1 ? 0.24 : 0.14;
          mn = [Math.cos(facet) * sl, Math.sin(facet) * sl * 0.8];
        }
      }

      if (z === 'strand') {
        const wet = Math.max(0, 1 - d / 8);
        const strandRamp = isObsidian ? 'obsidian' : 'silt';
        b.put(x, y, { c: R(strandRamp, wet > 0.55 ? 1 : 2), h: 1.4 + mound, n: mn ?? [0, 0.2], s: 0.3 + wet * 0.42, g: 0.62 });
      } else if (isObsidian) {
        // Wind-scoured dark obsidian-slate & scorched volcanic silt
        const idx = z === 'path' ? Math.max(1, 3 - dim) : Math.max(0, (patch > 0.58 ? 2 : 1) - dim);
        b.put(x, y, { c: patch2 > 0.64 && z !== 'path' ? R('obsidian', Math.max(0, idx)) : R('stone', idx), h: 2.0 + mound, n: mn ?? tilt, s: 0.22, g: 0.55 });
      } else if (isFord) {
        // Broad river ford: wet river-slate & compacted clay causeway leading into the water
        const idx = z === 'path' ? Math.max(1, 4 - dim) : Math.max(1, (patch > 0.55 ? 3 : 2) - dim);
        const useStone = z === 'path' ? patch2 > 0.52 : patch2 > 0.68;
        b.put(x, y, { c: R(useStone ? 'stone' : 'silt', idx), h: 2.0 + mound, n: mn ?? tilt, s: useStone ? 0.2 : 0.12, g: 0.45 });
      } else if (isShoals) {
        // Reed Shoals: rich dark wet river-silt islets with cool olive-silt dampness
        const idx = z === 'path' ? Math.max(1, 4 - dim) : Math.max(1, (patch > 0.56 ? 3 : 2) - dim);
        b.put(x, y, { c: R('silt', idx), h: 1.8 + mound, n: mn ?? tilt, s: 0.22, g: 0.5 });
      } else {
        // Near Bank & Kin-Fire: seamless packed river-clay earth — NO artificial stepped rust rings!
        // Real warm glow comes naturally from normal-mapped clay + firelight + sculpted hearth stones.
        const hearthClose = fd + (patch2 - 0.5) * 14 < (isKinFire ? 42 : 30);
        if (hearthClose) {
          // calm trampled hearth dust right beside the offering pyre
          b.put(x, y, { c: R('silt', patch2 > 0.58 ? 4 : 3), h: 1.8 + mound, n: [0, 0] });
        } else if (z === 'path') {
          // worn pilgrim clay trail: smooth, calm mid-tone so the Wayfarer & foes read cleanly on it
          const idx = Math.max(1, (patch > 0.62 ? 4 : 3) - dim);
          b.put(x, y, { c: R('silt', idx), h: 2.0 + mound, n: mn ?? tilt });
        } else {
          // sculpted river-clay earth with subtle warm umber drifts near fire and cool silt beyond
          const warmDrift = fd + (patch - 0.5) * 28 < 78 && patch2 > 0.44;
          const idx = Math.max(1, (patch < 0.34 ? 2 : 3) - dim);
          b.put(x, y, { c: warmDrift ? R('umber', Math.max(1, idx - 1)) : R('silt', idx), h: 2.0 + mound, n: mn ?? tilt });
        }
      }
    }
  }

  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? kind[y * w + x] : 'out');
  const land = (z) => z === 'bank' || z === 'path' || z === 'strand' || z === 'islet' || z === 'stone_floor';
  const taken = new Uint8Array(w * h);
  const form = makeFormPainter(b, w, h, ns, at, land, taken, toFire);
  const clear = (x, y, r) => {
    for (let yy = Math.floor(y - r); yy <= y + r; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || taken[yy * w + xx]) return false;
    }
    return true;
  };
  const rng = createRng(hashInts(ns, 0x2e11ef));

  // ---- Authored embedded flagstones along the path & crossing spit -----------------------------
  // Hand-shaped flat volcanic stepping slabs along the path and clay landing break up torchlight
  // naturally (ending the bullseye rings on the landing spit) and anchor the visual journey.
  const pathPts = room.path ?? [];
  if (pathPts.length >= 2) {
    for (let k = 0; k + 1 < pathPts.length; k++) {
      const [x0, y0] = pathPts[k], [x1, y1] = pathPts[k + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 1) continue;
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
      for (let s = 8; s < len; s += rng.range(16, 24)) {
        const px = x0 + ux * s + rng.range(-3.5, 3.5);
        const py = y0 + uy * s + rng.range(-2.2, 2.2);
        if (fireD(px, py) < 28 || !land(at(px | 0, py | 0)) || py > h - 14) continue;
        const nearLanding = C && Math.hypot(px - C.x, py - C.y) < 42;
        if (!nearLanding && rng.chance(0.32)) continue;
        const rx = rng.range(4.2, 7.2), ry = rng.range(2.4, 3.8);
        if (!clear(px, py, Math.max(rx, ry) + 1)) continue;
        const useWarm = fireD(px, py) < 76 || nearLanding;
        const baseTone = useWarm ? R('silt', 3) : R('stone', 2);
        const edgeTone = useWarm ? R('silt', 4) : R('stone', 3);
        const seamTone = R('silt', 1);
        paintSlab(b, w, h, px, py, rx, ry, at, land, taken, baseTone, edgeTone, seamTone);
      }
    }
  }

  // ---- Organic ground relief: river-clay ledges, weathered flats & buried stones ---------------
  // Scattered cleanly in organic clusters rather than uniform circles round the fire.
  const clodCount = isStoneFloor ? 6 : 16;
  for (let i = 0; i < clodCount; i++) {
    const cx = rng.range(24, w - 24), cy = rng.range(72, h - 20);
    const z = at(cx | 0, cy | 0);
    if (z !== 'bank' && z !== 'islet') continue;
    const fd = fireD(cx, cy);
    if (fd < 30 || fd > 145) continue;
    const rx = rng.range(5.5, 11.0), ry = rx * rng.range(0.45, 0.65);
    if (!clear(cx, cy, rx + 2)) continue;
    const [fx, fy] = toFire(cx, cy), ang = Math.atan2(fy, fx) + Math.PI / 2 + rng.range(-0.5, 0.5);
    if (rng.chance(0.4)) {
      // flat buried basalt flagstone catching a crisp fire-facing highlight
      form(cx, cy, rx * 0.85, ry * 0.85, ang, {
        hgt: 1.1, slope: 0.48, flat: true,
        lit: (c) => step(c, 1), body: (c) => (isObsidian ? R('stone', 2) : c),
        face: 0.45, shade: 1.8, s: 0.18, g: 0.4,
      });
    } else {
      // broad low river-clay swell tilting softly toward the hearth
      form(cx, cy, rx, ry, ang, {
        hgt: 0.9, slope: 0.34,
        lit: (c) => step(c, 1), body: (c) => c,
        face: 0.5, shade: 1.5,
      });
    }
  }

  // ---- Stepping stones & buried shoulders on the edge of the light (room.marks) ----------------
  for (const m of room.marks ?? []) {
    const [fx, fy] = toFire(m.x, m.y), facing = Math.atan2(fy, fx);
    if (m.kind === 'stone') {
      form(m.x, m.y, m.r, m.r * 0.56, m.ang, {
        hgt: m.h, slope: 0.55, flat: true,
        lit: () => R('umber', 3), body: (c, r) => R('stone', r < 0.65 ? 3 : 2),
        face: 0.48, shade: 2.2, s: 0.16, g: 0.45,
      });
    } else if (m.kind === 'lip') {
      form(m.x, m.y, m.r, m.r * 0.44, facing + Math.PI / 2 + m.ang * 0.4, {
        hgt: m.h, slope: 0.58,
        lit: (base) => step(base, 1), body: (base) => base,
        face: 0.5, shade: 2.2,
      });
    } else {
      form(m.x, m.y, m.r, m.r * 0.62, m.ang, {
        hgt: m.h, slope: 0.58, flat: true,
        lit: () => R('umber', 3), body: (c, r) => R('stone', r < 0.55 ? 3 : 1),
        face: 0.52, shade: 2.4, s: 0.15, g: 0.4,
      });
    }
  }

  // ---- Kin-Fire & Boss Ford ceremonial hearth stone paving ------------------------------------
  if (isKinFire || isFord) {
    const ringR = isFord ? 48 : 34;
    const count = isFord ? 12 : 9;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.3;
      const sx = F.x + Math.cos(a) * ringR, sy = F.y + Math.sin(a) * ringR * 0.52;
      if (!land(at(sx | 0, sy | 0)) || !clear(sx, sy, 6)) continue;
      paintSlab(b, w, h, sx, sy, 6.2, 3.2, at, land, taken, R('stone', 3), R('stone', 4), R('silt', 1));
    }
  }

  // ---- Grounded shadows cast away from the main hearth by nearby props -------------------------
  const shadowAt = (x0, y0, ux, uy, len, w0, c) => {
    const px = -uy, py = ux;
    for (let y = Math.floor(y0 - len - w0); y <= y0 + len + w0; y++) for (let x = Math.floor(x0 - len - w0); x <= x0 + len + w0; x++) {
      if (!land(at(x, y))) continue;
      const vx = x + 0.5 - x0, vy = (y + 0.5 - y0) * 2, a = vx * ux + vy * uy, cr = vx * px + vy * py;
      if (a < 0 || a > len || Math.abs(cr) > w0 * (1 - 0.7 * (a / len))) continue;
      const q = b.get(x, y);
      if (q) { b.put(x, y, { ...q, c, n: q.n ?? [0, 0] }); taken[y * w + x] = 3; }
    }
  };
  for (const p of room.props ?? []) {
    if (p.role === 'flame' || p.role === 'dog' || p.role === 'fire' || p.mirror !== undefined) continue;
    let def; try { def = getArt(p.art); } catch { continue; }
    const cast = typeof def.cast === 'function' ? def.cast({ ...def.params, ...p.params }) : def.cast;
    const d = fireD(p.x, p.y);
    if (!cast || d > 115 || d < 6) continue;
    const dl = Math.hypot(p.x - LX, (p.y - LY) * 2) || 1;
    const uxn = (p.x - LX) / dl, uyn = ((p.y - LY) * 2) / dl;
    const len = Math.max(9, Math.min(22, cast.h * 0.8 * (0.75 + 0.4 * smooth(28, 105, d))));
    shadowAt(p.x, p.y - 1, uxn, uyn, len, Math.max(2.6, cast.rx * 0.85), R('indigo', 1));
  }
  // Hearth stones cast crisp short shadow wedges outward from the pyre
  if (arch === 'near_bank' || arch === 'kin_fire') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.25, sx = Math.cos(a) * 12.5, sy = Math.sin(a) * 12.5;
      if (sy >= 0 && Math.abs(sx) <= 9) continue;
      const gx = F.x + sx, gy = F.y - 3 + sy * 0.5, l = Math.hypot(sx, sy);
      shadowAt(gx + (sx / l) * 2.5, gy + (sy / l) * 1.25, sx / l, sy / l, 6.5, 2.2, R('silt', 1));
    }
  }

  // Gentle derived normals only where height was not explicitly locked (keeps planes crisp!)
  b.deriveNormals({ strength: 0.42 });

  // Clean any single-pixel ground crumbs
  cleanLandCrumbs(b, w, h, at, land);

  // Coherent 2x2 river cobbles at the waterline (zero single-pixel crumbs)
  const prng = createRng(hashInts(ns, 0x9eb));
  let laid = 0;
  for (let k = 0; k < 320 && laid < 10; k++) {
    const gx = prng.range(16, w - 16), gy = prng.range(42, h - 18), z = at(gx | 0, gy | 0);
    if (z !== 'strand' || fireD(gx, gy) < 55) continue;
    const n = prng.chance(0.5) ? 2 : 3, t = prng.chance(0.5) ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const px = Math.round(gx + i * 3 + prng.range(-0.6, 0.6)), py = Math.round(gy + prng.range(-1.2, 1.2));
      if (![[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => land(at(px + dx, py + dy)) && taken[(py + dy) * w + px + dx] === 0)) continue;
      const [fx] = toFire(px, py);
      for (const dx of [0, 1]) {
        b.put(px + dx, py, { c: R('stone', t), h: 2.6, n: [fx * 0.28, -0.2] });
        const q = b.get(px + dx, py + 1);
        if (q) b.put(px + dx, py + 1, { ...q, c: R('silt', 0), n: [0, 0] });
      }
      laid++;
    }
  }
  return b;
}

/** where a mark (room.marks) blocks light, for the occluder map: the stone itself, a little lower */
export const markCaster = (m) => ({ dx: 0, dy: 0, rx: m.r * 0.8, ry: m.r * 0.4, h: Math.max(1, Math.floor(m.h + 1)) });
