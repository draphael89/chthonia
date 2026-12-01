// Enemy attacks, drawn before they land. Every one uses the reserved danger colour and
// nothing else does, so a player learns one rule: that colour on the ground is about to hurt.
// A shape says three things, each in its own way:
//   where   its outline, there from the first tick
//   whether it is still following you   a thin dotted outline while it follows; the moment it
//           locks the outline goes solid and two pixels thick, with a bright flash on that tick
//   when    it fills like a clock: a line from the enemy outward (the way the body will come),
//           a circle from its rim inward (closing on whoever stands in it); full is the strike,
//           and the shape turns to a pale weave on exactly the ticks it can hurt
//   whose   a lane with chevrons is a lunge, a reticle with four ticks is something stooping
//           from above, a plain circle is swept round the enemy standing in it
// A sweep goes along the ground, so tall stone stops it: the part of its circle that cover hides
// from the sweeper's centre (the shape's `shade`) is not in the shape. It is not drawn and it does
// not hurt, by the one test below. What stoops from above is not stopped by a stone beside you.
// Painted into a screen-sized buffer that the renderer lays over the snapped frame, on the
// ground only, so the colour never passes through the palette or the lights. DOM-free.

import { DANGER } from '../engine/palette.js';

const HINT = DANGER[0], FILL = DANGER[1], LOOSE = DANGER[2], EDGE = DANGER[3], HOT = DANGER[4], WHITE = DANGER[5];
/** ticks the outline flashes when a shape locks */
const LOCK_FLASH = 4;

/**
 * @typedef {Object} Telegraph
 * @property {'line' | 'circle' | 'cone'} shape
 * @property {number} x @property {number} y   origin in world px (a circle's centre)
 * @property {number[]} [dir]   unit vector, for line and cone
 * @property {number} [reach]   length of a line (a lunge's lane ends where its body would: enemies.js, laneOf), reach of a cone
 * @property {number} [run]     for a lunge: how far the body's middle travels along the line
 * @property {boolean} [stone]  for a lunge: something solid, or the room's edge, cut the lane short
 * @property {number} [width]   of a line
 * @property {number} [half]    half-angle of a cone, radians
 * @property {number} [r]       radius of a circle
 * @property {number} progress  0..1 through the telegraph
 * @property {boolean} [flash]  the last ticks before it lands
 * @property {boolean} [self]   a circle swept around the enemy itself (else: a mark dropped on the hero)
 * @property {boolean} [locked] it has stopped following the hero: from here the shape is a promise
 * @property {number} [lockTick] the fight's tick on which it locked
 * @property {{ cx: number, cy: number, x0: number, y0: number, w: number, hid: Uint8Array } | null} [shade]
 *   for a sweep with cover in reach: a square of pixels from (x0, y0), 1 where tall stone hides the pixel from (cx, cy)
 */

/** does the shape's shade cover the pixel that world point (px, py) lies in? */
export function shadedAt(t, px, py) {
  const s = t.shade; if (!s) return false;
  const x = Math.floor(px) - s.x0, y = Math.floor(py) - s.y0;
  return x >= 0 && y >= 0 && x < s.w && y < s.w && s.hid[y * s.w + x] === 1;
}

/** is world point (px, py) inside the shape, and how far along its clock (0..1)? returns -1 outside */
export function telegraphAt(t, px, py) {
  const dx = px - t.x, dy = py - t.y;
  // (the shade is asked by whole pixel, so the ink and the hurt end on the same pixel)
  if (t.shape === 'circle') { const d = Math.hypot(dx, dy); return d <= t.r && !shadedAt(t, px, py) ? d / t.r : -1; }
  const a = dx * t.dir[0] + dy * t.dir[1], b = -dx * t.dir[1] + dy * t.dir[0];
  // (a lane cut short at the animal's own nose has no length: nothing is in it, and nothing is divided by it)
  if (t.shape === 'line') return t.reach > 0 && a >= 0 && a <= t.reach && Math.abs(b) <= t.width / 2 ? a / t.reach : -1;
  const d = Math.hypot(dx, dy);
  if (d > t.reach || d < 0.001) return d < 0.001 ? 0 : -1;
  return Math.acos(Math.max(-1, Math.min(1, a / d))) <= t.half ? d / t.reach : -1;
}

/**
 * Paint telegraphs into a screen-sized buffer (cleared by the caller).
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf @param {{ x: number, y: number }} cam @param {Telegraph[]} list
 * @param {number} [tick] the fight's tick, for the flash on the tick a shape locks
 */
export function paintTelegraphs(buf, cam, list, tick = 0) {
  for (const t of list) {
    const R = t.shape === 'circle' ? t.r : t.reach + (t.width ?? 0);
    const x0 = Math.max(0, Math.floor(t.x - R - cam.x)), x1 = Math.min(buf.w - 1, Math.ceil(t.x + R - cam.x));
    const y0 = Math.max(0, Math.floor(t.y - R - cam.y)), y1 = Math.min(buf.h - 1, Math.ceil(t.y + R - cam.y));
    const locked = !!t.locked, justLocked = locked && tick - (t.lockTick ?? -99) < LOCK_FLASH, thick = locked ? 2 : 1;
    const out = (wx, wy) => telegraphAt(t, wx + 0.5, wy + 0.5) < 0;
    for (let sy = y0; sy <= y1; sy++) for (let sx = x0; sx <= x1; sx++) {
      const wx = sx + cam.x, wy = sy + cam.y, f = telegraphAt(t, wx + 0.5, wy + 0.5);
      if (f < 0) continue;
      const edge = out(wx + thick, wy) || out(wx - thick, wy) || out(wx, wy + thick) || out(wx, wy - thick);
      // the clock: how much of the shape has filled, and where its leading edge is
      const done = t.shape === 'circle' ? 1 - f <= t.progress : f <= t.progress, lead = Math.abs((t.shape === 'circle' ? 1 - f : f) - t.progress) < 1.5 / R;
      // whose it is, said by the shape: a lunge's lane carries chevrons pointing the way the body
      // will come; a mark dropped from above is a reticle with four ticks; a sweep is a plain circle
      let owner = false;
      if (t.shape === 'line') { const dx = wx + 0.5 - t.x, dy = wy + 0.5 - t.y, a = dx * t.dir[0] + dy * t.dir[1], b2 = Math.abs(-dx * t.dir[1] + dy * t.dir[0]); owner = b2 < t.width / 2 - 2 && (((a - b2) % 14) + 14) % 14 < 1.4; }
      else if (t.shape === 'circle' && !t.self) { const dx = Math.abs(wx + 0.5 - t.x), dy = Math.abs(wy + 0.5 - t.y); owner = f > 0.62 && (dx < 1 || dy < 1); }
      let c = -1;
      if (edge) c = t.flash || justLocked ? WHITE : locked ? EDGE : ((wx + wy) & 1) ? LOOSE : -1;
      else if (owner && !t.flash) c = locked ? EDGE : LOOSE;
      else if (t.flash) c = (wx + wy) & 1 ? HOT : -1;                // the strike: a bright weave, never a slab, so what stands in it is still seen
      else if (lead && locked) c = HOT;
      else if (done) c = (wx + wy) & 1 ? (locked ? LOOSE : FILL) : -1;  // filled: a bright weave once it is a promise
      else if (((wx + wy * 2) & 3) === 0) c = HINT;                  // the part still to fill: a faint lattice
      if (c >= 0) buf.put(sx, sy, { c });
    }
  }
}
