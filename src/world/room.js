// Room entry point and playability validator.
// Calling buildRoom(seed) with one argument builds the iconic Apanohuayan Near Bank with
// full backward compatibility for existing checks, captures, and arena fights. Passing an
// archetype builds any of the six Apanohuayan road stages or the Bardo Threshold hub.
// DOM-free: the page, Node checks, and capture tools run the exact same code.

import { ROOM_W, ROOM_H, FAR_FACE, COVER_HEIGHT, ROOM_ARCHETYPES, buildBiomeRoom } from './biome.js';
import { buildBardoRoom } from './bardo.js';

export { ROOM_W, ROOM_H, FAR_FACE, COVER_HEIGHT, ROOM_ARCHETYPES };

/**
 * Build a deterministic room for the given seed and archetype.
 * @param {number} seed
 * @param {'bardo'|'near_bank'|'reed_shoals'|'basalt_cairn'|'kin_fire'|'obsidian_spit'|'boss_ford'} [archetype]
 * @param {Record<string, any>} [opts]
 */
export function buildRoom(seed, archetype = 'near_bank', opts = {}) {
  if (archetype === 'bardo') return buildBardoRoom(seed, opts?.meta ?? opts);
  return buildBiomeRoom(seed, archetype, opts);
}

/**
 * Problems with a room, as human-readable strings; an empty list means it is playable.
 * Verifies entrance clearance, cover-subset invariant, walkable area (>= 18%), reachability
 * of fire/crossing/exits/interactables, and far-bank dog headroom & paw clearance when present.
 * @param {ReturnType<typeof buildRoom>} room
 * @returns {string[]}
 */
export function validateRoom(room) {
  const { w, h, solid, sockets } = room;
  const problems = [];
  if (!solid || solid.length !== w * h) return ['solid map missing or wrong size'];

  const open = (p) => p && p.x >= 0 && p.y >= 0 && p.x < w && p.y < h && !solid[Math.round(p.y) * w + Math.round(p.x)];
  if (!open(sockets.entrance)) problems.push('entrance is blocked');

  if (room.cover) {
    if (room.cover.length !== w * h) problems.push('cover map has wrong size');
    let stray = 0, any = 0;
    for (let i = 0; i < w * h; i++) {
      if (room.cover[i]) {
        any++;
        if (!solid[i]) stray++;
      }
    }
    if (stray) problems.push(`${stray} px of cover are not solid ground`);
    if (!any && !room.isSafe && !room.isHub) problems.push('the combat room has no tall cover');
  }

  if (sockets.crossing && !open(sockets.crossing)) problems.push('the crossing is blocked');

  // Flood from the entrance on a 2 px lattice with body footprint clearance
  const seen = new Uint8Array(w * h);
  const stack = [Math.round(sockets.entrance.x), Math.round(sockets.entrance.y)];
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
    seen[y * w + x] = 1;
    area++;
    stack.push(x + 2, y, x - 2, y, x, y + 2, x, y - 2);
  }

  const reach = (p, rad = 6) => {
    if (!p) return false;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
        if (x >= 0 && y >= 0 && x < w && y < h && seen[y * w + x]) return true;
      }
    }
    return false;
  };

  if (sockets.crossing && !reach(sockets.crossing)) problems.push('the crossing cannot be walked to from the entrance');
  if (sockets.fire && !reach({ x: sockets.fire.x, y: sockets.fire.y + 16 }, 10)) problems.push('the focal hearth/fire cannot be reached');
  if (sockets.bossSpawn && !reach(sockets.bossSpawn, 10)) problems.push('boss spawn cannot be reached');

  for (const ex of room.exits ?? []) {
    if (!reach(ex, Math.min(12, ex.r ?? 12))) problems.push(`exit '${ex.id}' cannot be reached from entrance`);
  }
  for (const it of room.interactables ?? []) {
    if (!reach(it, Math.min(18, it.r ?? 18))) problems.push(`interactable '${it.id}' cannot be reached from entrance`);
  }

  if (area * 4 < w * h * 0.18) {
    problems.push(`walkable area is small (${Math.round((area * 400) / (w * h))}% of the room)`);
  }

  // Far-bank dog stage validation (Near Bank & Ford of Xochitonal)
  if (sockets.dog) {
    const d = sockets.dog;
    const dx = Math.max(0, Math.min(w - 1, Math.round(d.x)));
    if (d.y - 17 < 2) problems.push(`the dog's ears are ${d.y - 17} px from the top of the frame`);
    if (room.far[dx] - d.y < 6) problems.push('the dog has less than 6 px of bank in front of its paws');
  }

  return problems;
}
