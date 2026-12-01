// Enemy attacks, drawn before they land. Every one uses the reserved danger colour and
// nothing else does, so a player learns one rule: that colour on the ground is about to hurt.
// The whole shape is outlined from the first tick (what will be hit), and fills like a clock
// (when), flashing on the last ticks. Painted into a screen-sized buffer that the renderer
// lays over the snapped frame, on the ground only, so the colour never passes through the
// palette or the lights. DOM-free.

import { DANGER } from '../engine/palette.js';

const EDGE = DANGER[3], FILL = DANGER[1], LEAD = DANGER[4], HOT = DANGER[4], HINT = DANGER[0];

/**
 * @typedef {Object} Telegraph
 * @property {'line' | 'circle' | 'cone'} shape
 * @property {number} x @property {number} y   origin in world px (a circle's centre)
 * @property {number[]} [dir]   unit vector, for line and cone
 * @property {number} [reach]   length of a line, reach of a cone
 * @property {number} [width]   of a line
 * @property {number} [half]    half-angle of a cone, radians
 * @property {number} [r]       radius of a circle
 * @property {number} progress  0..1 through the telegraph
 * @property {boolean} [flash]  the last ticks before it lands
 */

/** is world point (px, py) inside the shape, and how far along its clock (0..1)? returns -1 outside */
export function telegraphAt(t, px, py) {
  const dx = px - t.x, dy = py - t.y;
  if (t.shape === 'circle') { const d = Math.hypot(dx, dy); return d <= t.r ? d / t.r : -1; }
  const a = dx * t.dir[0] + dy * t.dir[1], b = -dx * t.dir[1] + dy * t.dir[0];
  if (t.shape === 'line') return a >= 0 && a <= t.reach && Math.abs(b) <= t.width / 2 ? a / t.reach : -1;
  const d = Math.hypot(dx, dy);
  if (d > t.reach || d < 0.001) return d < 0.001 ? 0 : -1;
  return Math.acos(Math.max(-1, Math.min(1, a / d))) <= t.half ? d / t.reach : -1;
}

/**
 * Paint telegraphs into a screen-sized buffer (cleared by the caller).
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf @param {{ x: number, y: number }} cam @param {Telegraph[]} list
 */
export function paintTelegraphs(buf, cam, list) {
  for (const t of list) {
    const R = t.shape === 'circle' ? t.r : t.reach + (t.width ?? 0);
    const x0 = Math.max(0, Math.floor(t.x - R - cam.x)), x1 = Math.min(buf.w - 1, Math.ceil(t.x + R - cam.x));
    const y0 = Math.max(0, Math.floor(t.y - R - cam.y)), y1 = Math.min(buf.h - 1, Math.ceil(t.y + R - cam.y));
    for (let sy = y0; sy <= y1; sy++) for (let sx = x0; sx <= x1; sx++) {
      const wx = sx + cam.x, wy = sy + cam.y, f = telegraphAt(t, wx + 0.5, wy + 0.5);
      if (f < 0) continue;
      const edge = telegraphAt(t, wx + 1.5, wy + 0.5) < 0 || telegraphAt(t, wx - 0.5, wy + 0.5) < 0 || telegraphAt(t, wx + 0.5, wy + 1.5) < 0 || telegraphAt(t, wx + 0.5, wy - 0.5) < 0;
      let c = -1;
      if (edge) c = t.flash ? HOT : EDGE;
      else if (f <= t.progress) c = t.flash ? ((wx + wy) & 1 ? HOT : EDGE) : Math.abs(f - t.progress) < 1.5 / R ? LEAD : (wx + wy) & 1 ? FILL : -1;
      else if (((wx + wy * 2) & 3) === 0) c = HINT;                  // the part still to fill: a faint lattice
      if (c >= 0) buf.put(sx, sy, { c });
    }
  }
}
