// What the player needs and nothing else: their life, drawn as a row of small flames, and
// how many of this wave are left. Painted into the overlay buffer with exact palette colours.

import { RAMPS, DANGER } from '../engine/palette.js';

const FLAME = [' .o. ', '.oO. ', 'oOWo.', 'oOWOo', '.oOo.'];   // 5x5: o outer, O mid, W core
const TONE = { o: RAMPS.ember[4], O: RAMPS.ember[6], W: RAMPS.ember[8] }, OUT = { o: RAMPS.stone[2], O: RAMPS.stone[1], W: RAMPS.stone[1] };

/**
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf screen-sized overlay buffer
 * @param {{ hp: number, maxHp: number, wave?: number, waves?: number, left?: number, hurtFlash?: number }} s
 */
export function paintHud(buf, s) {
  const pips = 10, lit = Math.ceil((s.hp / s.maxHp) * pips);
  for (let i = 0; i < pips; i++) {
    const x0 = 6 + i * 6, y0 = 6, on = i < lit, hurt = on && s.hurtFlash > 0 && i === lit - 1;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const ch = FLAME[r][c];
      if (ch === ' ' || ch === '.') continue;
      buf.put(x0 + c, y0 + r, { c: hurt ? DANGER[3] : on ? TONE[ch] : OUT[ch] });
    }
  }
  // the wave: one small mark per enemy still standing
  for (let i = 0; i < (s.left ?? 0); i++) { buf.put(6 + i * 4, 14, { c: RAMPS.bone[4] }); buf.put(7 + i * 4, 14, { c: RAMPS.bone[2] }); }
}
