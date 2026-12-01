// Turns a room description into what the renderer draws: one ground layer, y-sorted props
// (animated or static), static height/id occluder map, and point lights.
// Supports all Apanohuayan biome archetypes and the Bardo Threshold hub.
// DOM-free and deterministic for a given room seed.

import '../art/index.js';
import { artIds, bakeArt, getArt, artLight } from '../art/registry.js';
import { paintBank, markCaster } from '../art/pieces/mictlan/terrain.js';

/** fires that are only a flame: the ones on the far bank */
const FAR_LIGHT = {
  farfire: { dx: 0, dy: 2, z: 7, radius: 38, color: 0xffb060, intensity: 1.15, flicker: 0.25, glow: 0.2 },
  dogfire: { dx: 0, dy: 2, z: 8, radius: 46, color: 0xffb060, intensity: 1.45, flicker: 0.22, glow: 0.2 },
};

/**
 * Fallback art mappings used ONLY if a new overhaul prop piece has not yet been registered
 * (keeps isolated branch verification working cleanly before art-director merges). Once the
 * real art piece is registered in src/art/index.js, it is always used directly.
 */
const FALLBACK_ART = {
  'mictlan.cairn': { art: 'mictlan.boulder', params: { size: 1, squat: 1.15 } },
  'mictlan.brazier': { art: 'mictlan.torch', params: {} },
  'mictlan.monolith': { art: 'mictlan.boulder', params: { size: 2, squat: 1.45, wide: 0.72 } },
  'mictlan.driftwood': { art: 'mictlan.boulder', params: { size: 1, squat: 0.5, wide: 1.35 } },
  'mictlan.shrine': { art: 'mictlan.bundle', params: {} },
  'mictlan.exit_beacon': { art: 'mictlan.torch', params: {} },
  'mictlan.loom_relic': { art: 'mictlan.shield', params: {} },
  'mictlan.jar_shrine': { art: 'mictlan.jar', params: {} },
  'bardo.candle': { art: 'mictlan.torch', params: {} },
  'bardo.pedestal': { art: 'mictlan.bundle', params: {} },
  'bardo.smith': { art: 'mictlan.boulder', params: { size: 1, squat: 1.0 } },
  'bardo.chronicle': { art: 'mictlan.boulder', params: { size: 1, squat: 1.35, wide: 0.8 } },
  'bardo.gate': { art: 'mictlan.banner', params: {} },
};

/** Role/beacon light defaults when a prop's registered art does not already define light() */
function roleFallbackLight(p) {
  if (p.role === 'exit_beacon') {
    if (!p.params?.open) return null;
    const isBoss = p.params?.kind === 'boss';
    const isEvent = p.params?.kind === 'event' || p.params?.kind === 'rest';
    return {
      dx: 0,
      dy: -6,
      z: 20,
      radius: isBoss ? 68 : 54,
      color: isBoss ? 0xff9850 : isEvent ? 0x8be2cf : 0xffc078,
      intensity: isBoss ? 1.5 : 1.15,
      flicker: 0.14,
      glow: 0.16,
      embers: 0.05,
    };
  }
  if (p.art === 'bardo.candle') {
    return { dx: 0, dy: -4, z: 14, radius: p.params?.size ? 62 : 46, color: 0xffe4b8, intensity: 0.95, flicker: 0.08, glow: 0.12 };
  }
  if (p.art === 'bardo.gate' && p.params?.open !== false) {
    return { dx: 0, dy: -8, z: 24, radius: 74, color: 0x8ce8d4, intensity: 1.15, flicker: 0.06, glow: 0.18 };
  }
  if (p.art === 'mictlan.brazier' && p.params?.lit !== false) {
    return { dx: 0, dy: -6, z: 24, radius: 88, color: 0xffb466, intensity: 1.85, flicker: 0.16, glow: 0.15, embers: 0.12 };
  }
  if (p.art === 'mictlan.shrine' && p.params?.active !== false) {
    return { dx: 0, dy: -6, z: 18, radius: 64, color: 0x92e6d0, intensity: 1.05, flicker: 0.09, glow: 0.14 };
  }
  return null;
}

/** Paint room ground layer, mapping unregistered overhaul art/sockets only pre-merge */
function paintGround(room, registered) {
  const needsPropFallback = room.props.some((p) => !registered.has(p.art));
  const target = needsPropFallback
    ? {
        ...room,
        sockets: room.sockets?.crossing
          ? room.sockets
          : { ...room.sockets, crossing: room.sockets.fire ?? room.sockets.entrance },
        props: room.props.map((p) => {
          if (registered.has(p.art)) return p;
          const fb = FALLBACK_ART[p.art];
          return fb ? { ...p, art: fb.art, params: { ...fb.params, ...p.params } } : p;
        }),
      }
    : room;
  try {
    return paintBank(target);
  } catch (err) {
    if (!target.sockets?.crossing) {
      return paintBank({
        ...target,
        sockets: { ...target.sockets, crossing: target.sockets.fire ?? target.sockets.entrance },
      });
    }
    throw err;
  }
}

/** @param {ReturnType<import('./room.js').buildRoom>} room */
export function bakeRoom(room) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const registered = new Set(artIds());
  const layer = paintGround(room, registered);
  const sprites = [], lights = [];

  // static light blockers: r = height, g = shadow id (so a thing never shadows itself)
  const occ = { w: room.w, h: room.h, rgba: new Uint8Array(room.w * room.h * 4) };
  let nextId = 1;

  // stepping stones painted into the ground block light too, low (id 251 is the land's own)
  for (const m of room.marks ?? []) {
    const c = markCaster(m);
    for (let y = Math.max(0, Math.floor(m.y - c.ry)); y <= Math.min(room.h - 1, Math.ceil(m.y + c.ry)); y++) {
      for (let x = Math.max(0, Math.floor(m.x - c.rx)); x <= Math.min(room.w - 1, Math.ceil(m.x + c.rx)); x++) {
        if (((x + 0.5 - m.x) / c.rx) ** 2 + ((y + 0.5 - m.y) / c.ry) ** 2 > 1) continue;
        const o = (y * room.w + x) * 4;
        occ.rgba[o] = c.h; occ.rgba[o + 1] = 251; occ.rgba[o + 3] = 255;
      }
    }
  }

  for (const p of room.props) {
    const native = registered.has(p.art);
    const fb = native ? null : FALLBACK_ART[p.art];
    const resolvedArt = native ? p.art : (fb?.art ?? p.art);
    const resolvedParams = native ? p.params : { ...fb?.params, ...p.params };

    const def = getArt(resolvedArt);
    // an animated piece bakes every frame once; the game picks one by the tick
    const frames = def.frames ? Array.from({ length: def.frames }, (_, f) => bakeArt(resolvedArt, { ...resolvedParams, frame: f }, p.seed)) : null;
    const buf = frames ? frames[0] : bakeArt(resolvedArt, resolvedParams, p.seed);
    const ax = def.anchor?.x ?? buf.w / 2, ay = def.anchor?.y ?? buf.h - 1;

    // the dog moves, so it shadows as a moving actor (game.js), not as part of the baked map
    let cast = p.role === 'dog' ? null : typeof def.cast === 'function' ? def.cast({ ...def.params, ...resolvedParams }) : def.cast;
    // ensure tall cover pillars/monoliths always cast a crisp shadow dome in the occluder map
    if (!cast && p.tall && p.solid) {
      cast = { dx: 0, dy: -2, rx: p.solid.rx, ry: p.solid.ry, h: 26 };
    }
    const id = cast ? nextId : 0;
    if (cast) nextId = nextId >= 250 ? 1 : nextId + 1;

    sprites.push({
      art: p.art,
      role: p.role,
      exitId: p.exitId,
      params: p.params,
      buf,
      frames,
      frameTicks: def.frameTicks ?? 6,
      phase: p.seed % 97,
      x: p.x - ax,
      y: p.y - ay,
      sortY: p.y + (def.sortBias ?? 0) + (p.role === 'flame' ? 6 : 0),
      id,
      swayAmount: def.sway ?? 0,
      baseY: ay,
      mirror: p.mirror,
      px: p.x,
      py: p.y,
      tall: p.tall === true,
    });

    for (const c of cast ? [cast].flat() : []) {
      const cx = p.x + (c.dx ?? 0), cy = p.y + (c.dy ?? 0);
      for (let y = Math.max(0, Math.floor(cy - c.ry)); y <= Math.min(room.h - 1, Math.ceil(cy + c.ry)); y++) {
        for (let x = Math.max(0, Math.floor(cx - c.rx)); x <= Math.min(room.w - 1, Math.ceil(cx + c.rx)); x++) {
          const r2 = ((x + 0.5 - cx) / c.rx) ** 2 + ((y + 0.5 - cy) / c.ry) ** 2;
          if (r2 > 1) continue;
          const o = (y * room.w + x) * 4, hh = Math.max(1, Math.round(c.h * (1 - 0.6 * r2)));
          if (occ.rgba[o] < hh) { occ.rgba[o] = Math.min(255, hh); occ.rgba[o + 1] = id; occ.rgba[o + 3] = 255; }
        }
      }
    }

    const L = FAR_LIGHT[p.role] ?? (native ? artLight(p.art, p.params) : null) ?? roleFallbackLight(p) ?? (native ? null : artLight(resolvedArt, resolvedParams));
    if (L) {
      lights.push({
        x: p.x + L.dx,
        y: p.y + L.dy,
        z: L.z ?? 30,
        radius: L.radius,
        color: L.color,
        intensity: L.intensity,
        flicker: L.flicker ?? 0,
        glow: L.glow ?? 0,
        embers: L.embers ?? 0,
        phase: (p.seed % 1000) / 1000,
      });
    }
  }

  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return { room, layer, occ, sprites, lights, ms };
}
