// What the player needs and nothing else: their life as a row of small flames at the top left,
// and how far through the waves they are at the top right. Painted into an overlay buffer in
// exact palette colours. The danger colour is never used here: it means one thing only.
// And the reticle: where a mouse click would land.

import { RAMPS } from '../engine/palette.js';
import { PixelBuf } from '../engine/pixelbuf.js';

const FLAME = [' .o. ', '.oO. ', 'oOWo.', 'oOWOo', '.oOo.'];   // 5x5: o outer, O mid, W core
const TONE = { o: RAMPS.ember[4], O: RAMPS.ember[6], W: RAMPS.ember[8] }, OUT = { o: RAMPS.stone[2], O: RAMPS.stone[1], W: RAMPS.stone[1] };
const STRUCK = { o: RAMPS.bone[4], O: RAMPS.bone[5], W: RAMPS.bone[6] };

/**
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf screen-sized overlay buffer
 * @param {{ hp: number, maxHp: number, wave?: number, waves?: number, hurtFlash?: number }} s
 *   hurtFlash > 0: the flame just lost shows white for a moment
 */
export function paintHud(buf, s) {
  const pips = 10, lit = Math.ceil((s.hp / s.maxHp) * pips);
  for (let i = 0; i < pips; i++) {
    const x0 = 6 + i * 6, y0 = 6, on = i < lit, struck = !on && s.hurtFlash > 0 && i < lit + 3;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const ch = FLAME[r][c];
      if (ch === ' ' || ch === '.') continue;
      buf.put(x0 + c, y0 + r, { c: struck ? STRUCK[ch] : on ? TONE[ch] : OUT[ch] });
    }
  }
  // the waves, in the opposite corner so they are never read as something the hero spends: a
  // short tick for each, bright once it is behind you, the one in front of you taller
  for (let i = 0; i < (s.waves ?? 0); i++) {
    const x = buf.w - 6 - ((s.waves ?? 0) - i) * 3, done = i < (s.wave ?? 0) - 1, now = i === (s.wave ?? 0) - 1;
    const c = done ? RAMPS.bone[4] : now ? RAMPS.bone[6] : RAMPS.stone[2];
    buf.put(x, 9, { c }); buf.put(x, 8, { c }); if (now) { buf.put(x, 7, { c }); buf.put(x, 6, { c }); }
  }
}

/** the reticle's drawing is this many px square; its middle pixel is the one a click lands on */
export const RETICLE = { size: 11, anchor: 5 };
/**
 * The reticle: a centre pixel and four short arms in the palest bone, each with one dark pixel
 * below and to its right so it shows on firelit clay and on dark water alike. The system's own
 * arrow says nothing about where a sword will go; this marks the pixel that was meant.
 */
export function reticleBuf() {
  const b = new PixelBuf(RETICLE.size, RETICLE.size), m = RETICLE.anchor;
  const lit = [[0, 0], [0, -4], [0, -3], [0, 3], [0, 4], [-4, 0], [-3, 0], [3, 0], [4, 0]];
  for (const [dx, dy] of lit) b.put(m + dx + 1, m + dy + 1, { c: RAMPS.stone[0] });
  for (const [dx, dy] of lit) b.put(m + dx, m + dy, { c: RAMPS.bone[6] });
  return b;
}
