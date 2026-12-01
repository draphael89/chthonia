// Turns a room description into what the renderer draws: one big ground layer, the props as
// y-sorted sprites, and the lights. DOM-free and deterministic for a given room seed.

import '../art/index.js';
import { bakeArt, getArt, artLight } from '../art/registry.js';
import { paintBank, markCaster } from '../art/pieces/mictlan/terrain.js';
import { paintBardo } from '../art/pieces/bardo/terrain.js';

/** fires that are only a flame: the ones on the far bank */
const FAR_LIGHT = {
  farfire: { dx: 0, dy: 2, z: 7, radius: 38, color: 0xffb060, intensity: 1.15, flicker: 0.25, glow: 0.2 },
  dogfire: { dx: 0, dy: 2, z: 8, radius: 46, color: 0xffb060, intensity: 1.45, flicker: 0.22, glow: 0.2 },
};

/** @param {ReturnType<import('./room.js').buildRoom>} room */
export function bakeRoom(room) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  // each place has its own ground painter
  const layer = room.place === 'bardo' ? paintBardo(room) : paintBank(room);
  const sprites = [], lights = [];
  // static light blockers: r = height, g = shadow id (so a thing never shadows itself)
  const occ = { w: room.w, h: room.h, rgba: new Uint8Array(room.w * room.h * 4) };
  let nextId = 1;
  // the stepping stones painted into the ground block light too, low (id 251 is the land's own)
  for (const m of room.marks ?? []) {
    const c = markCaster(m);
    for (let y = Math.max(0, Math.floor(m.y - c.ry)); y <= Math.min(room.h - 1, Math.ceil(m.y + c.ry)); y++) for (let x = Math.max(0, Math.floor(m.x - c.rx)); x <= Math.min(room.w - 1, Math.ceil(m.x + c.rx)); x++) {
      if (((x + 0.5 - m.x) / c.rx) ** 2 + ((y + 0.5 - m.y) / c.ry) ** 2 > 1) continue;
      const o = (y * room.w + x) * 4;
      occ.rgba[o] = c.h; occ.rgba[o + 1] = 251; occ.rgba[o + 3] = 255;
    }
  }
  for (const p of room.props) {
    const def = getArt(p.art);
    // an animated piece bakes every frame once; the game picks one by the tick
    const frames = def.frames ? Array.from({ length: def.frames }, (_, f) => bakeArt(p.art, { ...p.params, frame: f }, p.seed)) : null;
    const buf = frames ? frames[0] : bakeArt(p.art, p.params, p.seed);
    const ax = def.anchor?.x ?? buf.w / 2, ay = def.anchor?.y ?? buf.h - 1;
    // the dog moves, so it shadows as a moving actor (game.js), not as part of the baked map
    const cast = p.role === 'dog' ? null : typeof def.cast === 'function' ? def.cast({ ...def.params, ...p.params }) : def.cast;
    const id = cast ? nextId : 0;
    if (cast) nextId = nextId >= 250 ? 1 : nextId + 1;
    sprites.push({ art: p.art, role: p.role, buf, frames, frameTicks: def.frameTicks ?? 6, phase: p.seed % 97, x: p.x - ax, y: p.y - ay, sortY: p.over ? 1e6 : p.y + (def.sortBias ?? 0) + (p.role === 'flame' ? 6 : 0), id, swayAmount: def.sway ?? 0, baseY: ay, mirror: p.mirror, px: p.x, py: p.y, tall: p.tall === true });
    for (const c of cast ? [cast].flat() : []) {
      const cx = p.x + (c.dx ?? 0), cy = p.y + (c.dy ?? 0);
      for (let y = Math.max(0, Math.floor(cy - c.ry)); y <= Math.min(room.h - 1, Math.ceil(cy + c.ry)); y++) {
        for (let x = Math.max(0, Math.floor(cx - c.rx)); x <= Math.min(room.w - 1, Math.ceil(cx + c.rx)); x++) {
          const r2 = ((x + 0.5 - cx) / c.rx) ** 2 + ((y + 0.5 - cy) / c.ry) ** 2;
          if (r2 > 1) continue;
          // a dome, highest in the middle, so a shadow narrows to its tip instead of running out square
          const o = (y * room.w + x) * 4, hh = Math.max(1, Math.round(c.h * (1 - 0.6 * r2)));
          if (occ.rgba[o] < hh) { occ.rgba[o] = Math.min(255, hh); occ.rgba[o + 1] = id; occ.rgba[o + 3] = 255; }
        }
      }
    }
    const L = FAR_LIGHT[p.role] ?? artLight(p.art, p.params);
    if (L) lights.push({ x: p.x + L.dx, y: p.y + L.dy, z: L.z ?? 30, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0, glow: L.glow ?? 0, embers: L.embers ?? 0, phase: (p.seed % 1000) / 1000 });
  }
  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return { room, layer, occ, sprites, lights, ms };
}
