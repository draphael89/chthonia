// The hero: movement, dodge (single or multi-charge), and weapon verb chains as one small state
// machine driven by src/game/tuning.js and src/game/weapons.js. Input is read once per tick, and
// a press takes effect on that same tick's update, so its first drawing is on screen at the next draw.

import { bakeArt, getArt } from '../art/registry.js';
import { MOVE, HERO_STATS, SMEAR_LINGER, IDLE_GESTURE, REACTIONS, verbTicks, verbFrame, verbStep } from './tuning.js';
import { resolveWeaponKit } from './weapons.js';

const FEET = { hw: 4, up: 3, down: 1 };   // collision box around the feet point
/** px to either side that the hero will step round a corner without being steered */
const CORNER = 6;
/** how far in front of the hero (px down-screen) a swing's arc is drawn over what stands there */
export const SMEAR_OVER = 34;

/**
 * A swing's arc is drawn over whatever low thing stands just in front of the hero: a blow hidden
 * behind a rock did not happen, to the eye. Stone tall enough to be cover is the exception. The
 * blade does not pass it, so its arc must not be seen across it. This lists the arc's pixels that
 * such a stone, standing in front of the hero, covers; the game leaves them out of the drawing.
 * @param {{ w: number, h: number, covered(x: number, y: number): boolean }} arc the arc's drawing
 * @param {number} ax @param {number} ay where its top-left pixel is in the room
 * @param {number} hy the hero's feet
 * @param {{ tall?: boolean, sortY: number, x: number, y: number, buf: { w: number, h: number, covered(x: number, y: number): boolean } }[]} props
 * @returns {number[]} x, y pairs in the arc's own pixels
 */
export function smearHidden(arc, ax, ay, hy, props) {
  const out = [];
  for (const p of props) {
    if (!p.tall || p.sortY <= hy || p.sortY > hy + SMEAR_OVER) continue;
    const px = Math.round(p.x), py = Math.round(p.y);
    const x0 = Math.max(ax, px), x1 = Math.min(ax + arc.w, px + p.buf.w), y0 = Math.max(ay, py), y1 = Math.min(ay + arc.h, py + p.buf.h);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (arc.covered(x - ax, y - ay) && p.buf.covered(x - px, y - py)) out.push(x - ax, y - ay);
  }
  return out;
}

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

/**
 * Would the hero's feet box at (x, y) overlap anything solid? The one test for everything that
 * moves the hero (walking, verbs, being shoved): if two tests disagreed, one could leave the
 * hero where the other never lets them move again.
 * @param {number} x @param {number} y @param {(x: number, y: number) => boolean} solidAt
 */
export function feetBlocked(x, y, solidAt) {
  const x0 = Math.floor(x - FEET.hw), x1 = Math.floor(x + FEET.hw), y0 = Math.floor(y - FEET.up), y1 = Math.floor(y + FEET.down);
  // every pixel of the box: a banner pole three pixels wide once slipped between sampled
  // corners and midpoints, and the hero stood inside it unable to leave
  for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) if (solidAt(px, py)) return true;
  return false;
}

/** baked hero drawings, kept for the life of the page: a new fight makes a new hero, not new drawings */
const cache = new Map();
const queues = new Map();

/**
 * @param {{ weapon?: 'sword' | 'staff' | 'daggers', temperTier?: number }} [opts]
 */
export function createPlayer(opts = {}) {
  const initKit = resolveWeaponKit(opts.weapon ?? 'sword', opts.temperTier ?? 0);
  const p = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0,
    facing: 0, state: 'idle', t: 0, walked: 0, idleTicks: 0,
    cooldown: 0,
    weapon: initKit.id,
    temperTier: initKit.temperTier,
    kit: initKit,
    dodgeCharges: initKit.dodgeCharges,
    maxDodgeCharges: initKit.dodgeCharges,
    dodgeRechargeT: 0,
    /** ticks left where the next swing becomes an empowered Ghost-Step Counter-Riposte */
    riposteTicks: 0,
    /** true while the currently active swing is an empowered Counter-Riposte */
    riposteActive: false,
    /** active dodge travel multiplier (boons like Gale Step) */
    dodgeTravelMul: 1,
    /** the swing's smear: which verb, and how many ticks it has been showing */
    smear: null,
    art: 'hero.wayfarer',
    /** drawn without the sword (tools only: a cold read of which way the figure faces, `?sword=0`) */
    bare: false,
    /** the other painting of the side-on face, for comparing in play (`?face=front`, D-45); null: the default */
    face: null,
    /** the side view's legs and cadence in every facing, as before D-46, for comparing in play (`?stride=side`) */
    side: false,

    /** a drawing's bake parameters with switches and non-default weapon applied */
    variant(a) {
      const hasWep = p.weapon !== 'sword';
      if (!p.bare && !p.face && !p.side && !hasWep) return a;
      return {
        ...a,
        ...(hasWep ? { weapon: p.weapon } : {}),
        ...(p.bare ? { noSword: true } : {}),
        ...(p.face ? { face: p.face } : {}),
        ...(p.side ? { stride: 'side' } : {}),
      };
    },

    /** swap active weapon & smith temper tier cleanly */
    setWeapon(weaponId, temperTier = 0) {
      const kit = resolveWeaponKit(weaponId, temperTier);
      p.weapon = kit.id;
      p.temperTier = kit.temperTier;
      p.kit = kit;
      p.maxDodgeCharges = kit.dodgeCharges;
      p.dodgeCharges = kit.dodgeCharges;
      p.dodgeRechargeT = 0;
      p.cooldown = 0;
      p.riposteTicks = 0;
      p.riposteActive = false;
      if (!REACTIONS[p.state]) { p.state = 'idle'; p.t = 0; }
      p.smear = null;
      return kit;
    },

    /** refresh dodge cooldown / charge(s) on Ghost-Step */
    refreshDodge(all = false) {
      p.cooldown = 0;
      if (p.maxDodgeCharges <= 1) {
        p.dodgeCharges = 1;
        p.dodgeRechargeT = 0;
      } else {
        p.dodgeCharges = all ? p.maxDodgeCharges : Math.min(p.maxDodgeCharges, p.dodgeCharges + 1);
        if (p.dodgeCharges >= p.maxDodgeCharges) p.dodgeRechargeT = 0;
      }
    },

    place(x, y) { p.x = p.px = x; p.y = p.py = y; p.vx = p.vy = 0; p.state = 'idle'; p.t = 0; p.riposteActive = false; },

    get verbs() { return p.kit.verbs; },
    get hits() { return p.kit.hits; },
    get verb() { return p.kit.verbs[p.state] ?? null; },
    get hit() { return p.kit.hits[p.state] ?? null; },
    /** true on ticks when nothing can hit the hero. p.t is 1 once the press tick has run, so tick 0 of the table is the press itself */
    get invulnerable() { const v = p.verb, k = p.t - 1; return !!(v?.invulnerable && k >= v.invulnerable[0] && k <= v.invulnerable[1]); },

    /**
     * Something outside the hero's control takes over: 'hurt' (struck: the fight moves the
     * body and calls wait() until it hands control back with 'idle') or 'dead' (the fall).
     * Whatever verb was running ends at once, smear and all.
     */
    interrupt(state) { p.state = state === 'dead' ? 'fall' : state; p.t = 0; p.vx = p.vy = 0; p.smear = null; p.idleTicks = 0; p.riposteActive = false; },

    /** tick dodge cooldowns, multi-charge recharge, riposte window, and smear lifetime */
    tickTimers() {
      if (p.cooldown > 0) p.cooldown--;
      if (p.maxDodgeCharges <= 1) {
        p.dodgeCharges = p.cooldown === 0 ? 1 : 0;
      } else if (p.dodgeCharges < p.maxDodgeCharges) {
        if (p.dodgeRechargeT > 0) p.dodgeRechargeT--;
        if (p.dodgeRechargeT <= 0) {
          p.dodgeCharges++;
          p.dodgeRechargeT = p.dodgeCharges < p.maxDodgeCharges ? p.kit.dodgeRecharge : 0;
        }
      }
      if (p.riposteTicks > 0) p.riposteTicks--;
      if (p.smear && ++p.smear.t >= p.smear.ticks) p.smear = null;
    },

    /** a tick with no control: time still passes for the drawing and the dodge's clock */
    wait() { p.px = p.x; p.py = p.y; p.t++; p.tickTimers(); },

    /**
     * @param {number} dt
     * @param {{ axis: { x: number, y: number }, attack: boolean, heavy?: boolean, dodge: boolean, aim?: number | null, aimGap?: number | null, aimFor?: (action: string) => { aim: number | null, aimGap: number | null }, speedMul?: number, dodgeTravelMul?: number, slashTint?: string, consume: (a: string) => void }} inp
     *   attack / heavy / dodge: pressed within the buffer window and not yet used.
     *   aim: the facing a swing should take (the fight's aim assist), or null to use the held direction.
     *   aimGap: px from the hero to the near side of what it is aimed at, for the lunge
     * @param {(x: number, y: number) => boolean} solidAt pixel test
     */
    update(dt, inp, solidAt) {
      if (REACTIONS[p.state]) { p.wait(); return; }   // struck or fallen: no control until the fight gives it back
      p.px = p.x; p.py = p.y;
      p.tickTimers();
      const verbs = p.kit.verbs, hits = p.kit.hits;
      const axis = inp.axis, moving = axis.x !== 0 || axis.y !== 0;
      if (moving || inp.attack || inp.heavy || inp.dodge) p.idleTicks = 0;   // any move or press ends the idle gesture at once
      const canDodge = p.maxDodgeCharges <= 1 ? p.cooldown === 0 : (p.dodgeCharges > 0 && p.cooldown === 0);

      const start = (name, press) => {
        p.state = name; p.t = 0; p.idleTicks = 0;
        if (name === 'dodge') {
          // a dodge goes where the stick points, never where the aim does; its clock starts at the press
          if (moving) p.facing = facingOf(axis.x, axis.y);
          const d = moving ? axis : facingVec(p.facing), l = Math.hypot(d.x, d.y) || 1;
          p.dir = { x: d.x / l, y: d.y / l };
          p.cooldown = verbs.dodge.every;
          if (p.maxDodgeCharges <= 1) {
            p.dodgeCharges = p.cooldown === 0 ? 1 : 0;
          } else {
            p.dodgeCharges = Math.max(0, p.dodgeCharges - 1);
            if (p.dodgeRechargeT <= 0) p.dodgeRechargeT = p.kit.dodgeRecharge;
          }
          p.lunge = 0;
          p.riposteActive = false;
          p.dodgeTravelMul = inp.dodgeTravelMul ?? 1;
        } else {
          if (verbs[name].holdsDodge) p.cooldown = Math.max(p.cooldown, verbs[name].holdsDodge);
          const { aim, aimGap } = inp.aimFor ? inp.aimFor(press) : inp;
          if (aim !== null && aim !== undefined) p.facing = aim; else if (moving) p.facing = facingOf(axis.x, axis.y);
          p.dir = facingVec(p.facing);
          // aimed at something just out of reach: step that much further in, up to the table's lunge
          const hit = hits[name];
          p.lunge = hit && aimGap !== null && aimGap !== undefined ? Math.max(0, Math.min(HERO_STATS.lunge, aimGap - hit.reach + 5)) : 0;
          if (hit && p.riposteTicks > 0) { p.riposteActive = true; p.riposteTicks = 0; }
          else p.riposteActive = false;
        }
      };
      const use = (press, name) => { start(name, press); inp.consume(press); };
      /** from standing or running: dodge first, then the heavy, then the string */
      const fresh = () => {
        if (inp.dodge && canDodge) use('dodge', 'dodge');
        else if (inp.heavy) use('heavy', 'heavy');
        else if (inp.attack) use('attack', 'light1');
      };

      // ---- what the hero may do this tick ----
      const v = p.verb;
      if (!v) fresh();
      else {
        const c = v.cancel ?? {};
        if (inp.dodge && canDodge && c.dodge !== undefined && p.t >= c.dodge) use('dodge', 'dodge');
        else if (inp.heavy && v.heavy && p.t >= c.heavy) use('heavy', v.heavy);
        else if (inp.attack && v.next && p.t >= c.next) use('attack', v.next);
        else if (p.t >= verbTicks(v)) { p.state = 'idle'; p.t = 0; p.idleTicks = 0; p.riposteActive = false; fresh(); }
      }

      // ---- move ----
      const cur = p.verb;
      if (cur) {
        // a verb carries the hero along its facing: a little while it gathers, most on the release
        const live = cur.startup + cur.active;
        const travelMul = p.state === 'dodge' ? (p.dodgeTravelMul ?? 1) : 1;
        const sp = (verbStep(cur, p.t) * travelMul + (p.lunge && p.t < live ? p.lunge / live : 0)) / dt;
        p.vx = p.dir.x * sp; p.vy = p.dir.y * sp;
        if (p.t === cur.startup && hits[p.state]) {
          p.smear = {
            verb: p.state, anim: cur.anim, weapon: p.weapon, facing: p.facing,
            t: 0, ticks: cur.active + SMEAR_LINGER, active: cur.active,
            riposte: !!p.riposteActive, tint: p.riposteActive ? 'ghost' : (inp.slashTint ?? 'default'),
          };
        }
        p.t++;
      } else {
        const moveMul = p.kit.moveSpeedMul * (inp.speedMul ?? 1);
        const tx = axis.x * MOVE.speed * moveMul, ty = axis.y * MOVE.speed * moveMul;
        const approach = (vel, t) => { const a = (t !== 0 ? MOVE.accel : MOVE.friction) * dt; return vel < t ? Math.min(t, vel + a) : Math.max(t, vel - a); };
        p.vx = approach(p.vx, tx); p.vy = approach(p.vy, ty);
      }

      const blocked = (x, y) => feetBlocked(x, y, solidAt);
      // move each axis in sub-steps of at most 1 px; on a block, step a whole pixel (then two)
      // sideways and carry on, so a one-pixel jog in a shoreline or a shelf never stops a run.
      const moveAxis = (d, isX) => {
        const n = Math.ceil(Math.abs(d));
        for (let k = 0; k < n; k++) {
          const s = d / n, nx = isX ? p.x + s : p.x, ny = isX ? p.y : p.y + s;
          if (!blocked(nx, ny)) { p.x = nx; p.y = ny; continue; }
          let slid = false;
          for (const o of [1, -1, 2, -2]) {
            const sx = isX ? nx : p.x + o, sy = isX ? p.y + o : ny;
            // never slide through a wall: the pixel between must be clear too
            if (Math.abs(o) === 2 && blocked(isX ? p.x : p.x + o / 2, isX ? p.y + o / 2 : p.y)) continue;
            if (!blocked(sx, sy)) { p.x = sx; p.y = sy; slid = true; break; }
          }
          // a corner a little wider than that: walk sideways toward the nearest clear lane within
          // CORNER px, at the pace of the step that was blocked, and go on once it opens
          if (!slid) for (const side of [1, -1]) {
            let lane = 0;
            for (let o = 3; o <= CORNER && !lane; o++) {
              let clear = true;
              for (let k2 = 1; k2 <= o && clear; k2++) clear = !blocked(isX ? p.x : p.x + side * k2, isX ? p.y + side * k2 : p.y);
              if (!clear) break;
              if (!blocked(isX ? nx : p.x + side * o, isX ? p.y + side * o : ny)) lane = o;
            }
            if (lane) { const step = side * Math.min(1, Math.abs(s) || 1); if (isX) p.y += step; else p.x += step; slid = true; break; }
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
          // (counted in strides, not pixels: toward and away from the viewer the drawings turn over sooner)
          p.walked += Math.hypot(p.x - p.px, p.y - p.py) * (p.side ? 1 : MOVE.cadence[p.facing]);
        } else { if (p.state !== 'idle') p.idleTicks = 0; p.state = 'idle'; p.idleTicks++; }
      }
    },

    /** which drawing: animation, frame and facing */
    anim() {
      const v = p.verb, held = REACTIONS[p.state];
      if (held) { let k = p.t, f = held[held.length - 1][0]; for (const [frame, ticks] of held) { if (k < ticks) { f = frame; break; } k -= ticks; } return { anim: p.state, frame: f, facing: p.facing }; }
      if (v) return { anim: v.anim, frame: verbFrame(v, Math.max(0, p.t - 1)), facing: p.facing };
      if (p.state === 'run') return { anim: 'run', frame: Math.floor((p.walked / MOVE.cycleDistance) * 8) % 8, facing: p.facing };
      const g = gestureFrame(p.idleTicks);
      if (g >= 0) return { anim: 'gesture', frame: g, facing: p.facing };
      return { anim: 'idle', frame: Math.floor(p.idleTicks / MOVE.idleFrameTicks) % 4, facing: p.facing };
    },

    /** baked figure for the current drawing (cached) */
    pose() {
      const a = p.anim(), wep = p.weapon !== 'sword' ? `:${p.weapon}` : '';
      const key = `${a.anim}:${a.frame}:${a.facing}${wep}${p.bare ? ':bare' : ''}${p.face ? ':' + p.face : ''}${p.side ? ':side' : ''}`;
      let buf = cache.get(key);
      if (!buf) { buf = bakeArt(p.art, p.variant(a), 1); cache.set(key, buf); }
      return { key, buf, anchor: getArt(p.art).anchor, ...a };
    },

    /**
     * Bake drawings ahead of need, a few milliseconds at a time, so the game is on screen at
     * once and play never hitches on a first use. Baking only fills a cache, so it cannot
     * change the simulation.
     */
    prebake(anims, budgetMs = 4) {
      const qKey = `${p.weapon}:${p.bare}:${p.face}:${p.side}`;
      let queue = queues.get(qKey);
      if (!queue) {
        queue = [];
        for (const name of Object.keys(anims)) for (let f = 0; f < (anims[name]?.frames ?? 0); f++) for (let facing = 0; facing < 8; facing++) queue.push({ anim: name, frame: f, facing });
        queues.set(qKey, queue);
      }
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      const wep = p.weapon !== 'sword' ? `:${p.weapon}` : '';
      while (queue.length) {
        const a = queue.shift(), key = `${a.anim}:${a.frame}:${a.facing}${wep}${p.bare ? ':bare' : ''}${p.face ? ':' + p.face : ''}${p.side ? ':side' : ''}`;
        if (!cache.has(key)) cache.set(key, bakeArt(p.art, p.variant(a), 1));
        if (typeof performance !== 'undefined' && performance.now() - t0 > budgetMs) break;
      }
      return queue.length;
    },
  };
  return p;
}
