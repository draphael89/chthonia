// Top-down movement with acceleration, 8-way facing and collision against the room's
// pixel-resolution solid mask. (Block-out version: movement only. The hero's verbs and
// their frame data arrive with the rig.)

import { bakeArt, artLight, getArt } from '../art/registry.js';
import { WALK_FRAMES } from '../art/pieces/hero/placeholder.js';

export const MOVE = { speed: 84, accel: 900, friction: 1100, stride: 7 };
const FEET = { hw: 4, up: 3, down: 1 };   // collision box around the feet point

export function createPlayer() {
  const cache = new Map();
  const p = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
    facing: 0, frame: 0, moving: false, walked: 0,
    art: 'hero.placeholder',

    place(x, y) { p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = 0; },

    /** @param {number} dt @param {{ x: number, y: number }} axis @param {(x: number, y: number) => boolean} solidAt pixel test */
    update(dt, axis, solidAt) {
      p.px = p.x; p.py = p.y;
      const tx = axis.x * MOVE.speed, ty = axis.y * MOVE.speed;
      const approach = (v, t) => { const a = (t !== 0 ? MOVE.accel : MOVE.friction) * dt; return v < t ? Math.min(t, v + a) : Math.max(t, v - a); };
      p.vx = approach(p.vx, tx); p.vy = approach(p.vy, ty);

      const blocked = (x, y) => {
        const x0 = Math.floor(x - FEET.hw), x1 = Math.floor(x + FEET.hw), y0 = Math.floor(y - FEET.up), y1 = Math.floor(y + FEET.down);
        // corners and edge midpoints of the feet box: enough for 1 px sub-steps
        return solidAt(x0, y0) || solidAt(x1, y0) || solidAt(x0, y1) || solidAt(x1, y1) || solidAt((x0 + x1) >> 1, y0) || solidAt((x0 + x1) >> 1, y1);
      };
      // move each axis in sub-steps of at most 1 px; on a block, try sliding one pixel
      // sideways so organic edges (a shoreline, a boulder) don't snag
      const moveAxis = (d, isX) => {
        const n = Math.ceil(Math.abs(d));
        for (let k = 0; k < n; k++) {
          const s = d / n, nx = isX ? p.x + s : p.x, ny = isX ? p.y : p.y + s;
          if (!blocked(nx, ny)) { p.x = nx; p.y = ny; continue; }
          let slid = false;
          for (const o of [1, -1]) {
            const sx = isX ? nx : p.x + o * Math.abs(s), sy = isX ? p.y + o * Math.abs(s) : ny;
            if (!blocked(sx, sy)) { p.x = sx; p.y = sy; slid = true; break; }
          }
          if (!slid) { if (isX) p.vx = 0; else p.vy = 0; return; }
        }
      };
      moveAxis(p.vx * dt, true);
      moveAxis(p.vy * dt, false);

      const sp = Math.hypot(p.vx, p.vy);
      p.moving = sp > 12;
      if (p.moving) {
        // 0 = south, then counter-clockwise on screen: east (2), north (4), west (6)
        const a = Math.atan2(p.vx, p.vy);
        p.facing = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
        p.walked += sp * dt;
        p.frame = Math.floor(p.walked / MOVE.stride) % WALK_FRAMES;
      } else { p.frame = 0; p.walked = 0; }
    },

    params() { return { facing: p.facing, frame: p.frame, moving: p.moving }; },

    /** baked figure for the current pose (cached) */
    pose() {
      const key = `${p.facing}:${p.frame}:${p.moving ? 1 : 0}`;
      let buf = cache.get(key);
      if (!buf) { buf = bakeArt(p.art, p.params(), 1); cache.set(key, buf); }
      return { key, buf, anchor: getArt(p.art).anchor };
    },

    light(alpha = 1) {
      const L = artLight(p.art, p.params());
      if (!L || !(L.intensity > 0)) return null;
      const x = p.px + (p.x - p.px) * alpha, y = p.py + (p.y - p.py) * alpha;
      return { x: x + L.dx, y: y + L.dy, z: L.z ?? 24, radius: L.radius, color: L.color, intensity: L.intensity, flicker: L.flicker ?? 0 };
    },
  };
  return p;
}
