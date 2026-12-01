// The hero: movement, the dodge and the sword string, as one small state machine driven by
// src/game/tuning.js. Input is read once per tick, and a press takes effect on that same
// tick's update, so its first drawing is on screen the next time the frame is drawn.

import { bakeArt, getArt } from '../art/registry.js';
import { MOVE, VERBS, BUFFER, DODGE_COOLDOWN, SMEAR_LINGER, IDLE_GESTURE, verbTicks, verbFrame, verbStep } from './tuning.js';

const FEET = { hw: 4, up: 3, down: 1 };   // collision box around the feet point
/** facing 0..7 -> unit vector on the ground (0 = south, 2 = east, 4 = north, 6 = west) */
export const facingVec = (f) => { const a = f * (Math.PI / 4); return { x: Math.sin(a), y: Math.cos(a) }; };
const facingOf = (x, y) => ((Math.round(Math.atan2(x, y) / (Math.PI / 4)) % 8) + 8) % 8;

const GESTURE_TICKS = IDLE_GESTURE.frames.reduce((s, f) => s + f[1], 0);
/** the idle gesture's drawing on this idle tick, or -1 while plainly standing */
export function gestureFrame(idleTicks) {
  let k = idleTicks % (IDLE_GESTURE.every + GESTURE_TICKS) - IDLE_GESTURE.every;
  if (idleTicks < IDLE_GESTURE.every || k < 0) return -1;
  for (const [frame, hold] of IDLE_GESTURE.frames) { if (k < hold) return frame; k -= hold; }
  return -1;
}

export function createPlayer() {
  const cache = new Map();
  const p = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
    facing: 0, state: 'idle', t: 0, walked: 0, idleTicks: 0, cooldown: 0,
    /** the swing's smear: which verb, and how many ticks it has been showing */
    smear: null,
    art: 'hero.wayfarer',

    place(x, y) { p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = 0; p.state = 'idle'; p.t = 0; },

    get verb() { return VERBS[p.state] ?? null; },
    /** true on ticks when nothing can hit the hero */
    get invulnerable() { const v = p.verb; return !!(v?.invulnerable && p.t >= v.invulnerable[0] && p.t <= v.invulnerable[1]); },

    /**
     * @param {number} dt
     * @param {{ axis: { x: number, y: number }, attack: boolean, dodge: boolean, consume: (a: string) => void }} inp
     *   attack / dodge: pressed within the buffer window and not yet used
     * @param {(x: number, y: number) => boolean} solidAt pixel test
     */
    update(dt, inp, solidAt) {
      p.px = p.x; p.py = p.y;
      if (p.cooldown > 0) p.cooldown--;
      if (p.smear && ++p.smear.t >= p.smear.ticks) p.smear = null;
      const axis = inp.axis, moving = axis.x !== 0 || axis.y !== 0;
      if (moving || inp.attack || inp.dodge) p.idleTicks = 0;   // any move or press ends the idle gesture at once
      const start = (name) => {
        p.state = name; p.t = 0; p.idleTicks = 0;
        if (moving) p.facing = facingOf(axis.x, axis.y);
        if (name === 'dodge') { const d = moving ? axis : facingVec(p.facing); const l = Math.hypot(d.x, d.y) || 1; p.dir = { x: d.x / l, y: d.y / l }; }
        else p.dir = facingVec(p.facing);
      };

      // ---- what the hero may do this tick ----
      const v = p.verb;
      if (!v) {
        if (inp.dodge && p.cooldown === 0) { inp.consume('dodge'); start('dodge'); }
        else if (inp.attack) { inp.consume('attack'); start('light1'); }
      } else {
        const done = p.t >= verbTicks(v);
        if (!v.commits && inp.dodge && p.state !== 'dodge' && v.cancel?.dodge !== undefined && p.t >= v.cancel.dodge && p.cooldown === 0) { inp.consume('dodge'); start('dodge'); }
        else if (inp.attack && v.next && v.cancel?.next !== undefined && p.t >= v.cancel.next) { inp.consume('attack'); start(v.next); }
        else if (done) {
          if (p.state === 'dodge') p.cooldown = DODGE_COOLDOWN;
          p.state = 'idle'; p.t = 0; p.idleTicks = 0;
          if (inp.attack) { inp.consume('attack'); start('light1'); }
        }
      }

      // ---- move ----
      const cur = p.verb;
      if (cur) {
        // a verb carries the hero along its facing: a little while it gathers, most on the release
        const sp = verbStep(cur, p.t) / dt;
        p.vx = p.dir.x * sp; p.vy = p.dir.y * sp;
        if (p.t === cur.startup && cur.anim.startsWith('light')) p.smear = { verb: p.state, facing: p.facing, t: 0, ticks: cur.active + SMEAR_LINGER, active: cur.active };
        p.t++;
      } else {
        const tx = axis.x * MOVE.speed, ty = axis.y * MOVE.speed;
        const approach = (vel, t) => { const a = (t !== 0 ? MOVE.accel : MOVE.friction) * dt; return vel < t ? Math.min(t, vel + a) : Math.max(t, vel - a); };
        p.vx = approach(p.vx, tx); p.vy = approach(p.vy, ty);
      }

      const blocked = (x, y) => {
        const x0 = Math.floor(x - FEET.hw), x1 = Math.floor(x + FEET.hw), y0 = Math.floor(y - FEET.up), y1 = Math.floor(y + FEET.down);
        // the box's corners, edge midpoints and the feet point itself, so a sliver of solid
        // narrower than the box cannot slip between the samples
        const xm = (x0 + x1) >> 1, ym = Math.floor(y);
        return solidAt(x0, y0) || solidAt(x1, y0) || solidAt(x0, y1) || solidAt(x1, y1) || solidAt(xm, y0) || solidAt(xm, y1) || solidAt(x0, ym) || solidAt(x1, ym) || solidAt(Math.floor(x), ym);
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

      if (!p.verb) {
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 14) {
          if (moving) p.facing = facingOf(axis.x, axis.y);
          if (p.state !== 'run') { p.state = 'run'; p.walked = 0; }
          p.walked += Math.hypot(p.x - p.px, p.y - p.py);
        } else { if (p.state !== 'idle') p.idleTicks = 0; p.state = 'idle'; p.idleTicks++; }
      }
    },

    /** which drawing: animation, frame and facing */
    anim() {
      const v = p.verb;
      if (v) return { anim: v.anim, frame: verbFrame(v, Math.max(0, p.t - 1)), facing: p.facing };
      if (p.state === 'run') return { anim: 'run', frame: Math.floor((p.walked / MOVE.cycleDistance) * 8) % 8, facing: p.facing };
      const g = gestureFrame(p.idleTicks);
      if (g >= 0) return { anim: 'gesture', frame: g, facing: p.facing };
      return { anim: 'idle', frame: Math.floor(p.idleTicks / MOVE.idleFrameTicks) % 4, facing: p.facing };
    },

    /** baked figure for the current drawing (cached) */
    pose() {
      const a = p.anim(), key = `${a.anim}:${a.frame}:${a.facing}`;
      let buf = cache.get(key);
      if (!buf) { buf = bakeArt(p.art, a, 1); cache.set(key, buf); }
      return { key, buf, anchor: getArt(p.art).anchor, ...a };
    },

    /**
     * Bake drawings ahead of need, a few milliseconds at a time, so the game is on screen at
     * once and play never hitches on a first use. Call once per drawn frame with a budget;
     * returns how many drawings are still to bake. Baking only fills a cache, so it cannot
     * change the simulation.
     */
    prebake(anims, budgetMs = 4) {
      if (!p._queue) { p._queue = []; for (const name of ['idle', 'run', 'dodge', 'light1', 'light2', 'light3', 'gesture']) for (let f = 0; f < (anims[name]?.frames ?? 0); f++) for (let facing = 0; facing < 8; facing++) p._queue.push({ anim: name, frame: f, facing }); }
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      while (p._queue.length) {
        const a = p._queue.shift(), key = `${a.anim}:${a.frame}:${a.facing}`;
        if (!cache.has(key)) cache.set(key, bakeArt(p.art, a, 1));
        if (typeof performance !== 'undefined' && performance.now() - t0 > budgetMs) break;
      }
      return p._queue.length;
    },
  };
  return p;
}
