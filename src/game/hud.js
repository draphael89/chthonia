// What the player needs and nothing else: their life as a row of small flames, how far through
// the waves they are, and how many of this wave still stand. Painted into an overlay buffer in
// exact palette colours. The danger colour is never used here: it means one thing only.

import { RAMPS } from '../engine/palette.js';

const FLAME = [' .o. ', '.oO. ', 'oOWo.', 'oOWOo', '.oOo.'];   // 5x5: o outer, O mid, W core
const TONE = { o: RAMPS.ember[4], O: RAMPS.ember[6], W: RAMPS.ember[8] }, OUT = { o: RAMPS.stone[2], O: RAMPS.stone[1], W: RAMPS.stone[1] };
const STRUCK = { o: RAMPS.bone[4], O: RAMPS.bone[5], W: RAMPS.bone[6] };

/**
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf screen-sized overlay buffer
 * @param {{ hp: number, maxHp: number, wave?: number, waves?: number, left?: number, hurtFlash?: number }} s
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
  // the waves: a short tick for each, bright once it is behind you, the one in front of you taller
  for (let i = 0; i < (s.waves ?? 0); i++) {
    const x = 6 + i * 3, done = i < (s.wave ?? 0) - 1, now = i === (s.wave ?? 0) - 1;
    const c = done ? RAMPS.bone[4] : now ? RAMPS.bone[6] : RAMPS.stone[2];
    buf.put(x, 15, { c }); buf.put(x, 14, { c }); if (now) { buf.put(x, 13, { c }); buf.put(x + 1, 14, { c: RAMPS.bone[3] }); }
  }
  // this wave: one small mark per enemy still standing
  for (let i = 0; i < (s.left ?? 0); i++) { buf.put(6 + i * 4, 19, { c: RAMPS.bone[4] }); buf.put(7 + i * 4, 19, { c: RAMPS.bone[2] }); }
}
