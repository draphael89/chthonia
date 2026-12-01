// Diegetic pixel-art HUD & aim reticle painted into an overlay PixelBuf in 100% PALETTE colours.
// DOM-free so Node checks (tools/check.mjs overlay) run the exact same code.
// The reserved cochineal crimson DANGER ramp is NEVER used here.

import { RAMPS } from '../engine/palette.js';
import { PixelBuf } from '../engine/pixelbuf.js';

// ---- Crisp 3x5 / 4x5 pixel bitmap font (shared with vfx.js for floating callouts) --------
const GLYPHS = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '011', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['1001', '1101', '1011', '1001', '1001'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  Q: ['010', '101', '101', '111', '011'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['10001', '10001', '10101', '11011', '10001'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111'],
  '+': ['000', '010', '111', '010', '000'],
  '-': ['000', '000', '111', '000', '000'],
  '/': ['001', '001', '010', '100', '100'],
  '!': ['1', '1', '1', '0', '1'],
  ':': ['0', '1', '0', '1', '0'],
  '.': ['0', '0', '0', '0', '1'],
  '\'': ['1', '1', '0', '0', '0'],
  '·': ['0', '0', '1', '0', '0'],
  ' ': ['00', '00', '00', '00', '00'],
};

/** Width in pixels of `text` rendered with `paintPixelText`. */
export function measurePixelText(text, scale = 1) {
  const s = String(text ?? '').toUpperCase();
  let w = 0;
  for (let i = 0; i < s.length; i++) {
    const g = GLYPHS[s[i]] ?? GLYPHS[' '];
    w += (g[0].length + (i + 1 < s.length ? 1 : 0)) * scale;
  }
  return w;
}

/**
 * Paint crisp pixel-art text into `buf` using PALETTE colours only.
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf
 * @param {string} text
 * @param {number} x
 * @param {number} y
 * @param {number} color
 * @param {{ outline?: number, shadow?: number, align?: 'left'|'center'|'right', scale?: number }} [opts]
 */
export function paintPixelText(buf, text, x, y, color, opts = {}) {
  const s = String(text ?? '').toUpperCase();
  const scale = opts.scale ?? 1;
  const totalW = measurePixelText(s, scale);
  let cx = Math.round(opts.align === 'center' ? x - totalW / 2 : opts.align === 'right' ? x - totalW : x);
  const cy = Math.round(y);
  const putBlock = (px, py, c) => {
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) buf.put(px + dx, py + dy, { c });
  };
  // Pass 1: optional outline / drop shadow
  if (opts.outline !== undefined || opts.shadow !== undefined) {
    let tx = cx;
    for (let i = 0; i < s.length; i++) {
      const g = GLYPHS[s[i]] ?? GLYPHS[' '];
      const gw = g[0].length;
      for (let r = 0; r < 5; r++) for (let c = 0; c < gw; c++) {
        if (g[r][c] !== '1') continue;
        const px = tx + c * scale, py = cy + r * scale;
        if (opts.outline !== undefined) {
          putBlock(px - 1, py, opts.outline); putBlock(px + 1, py, opts.outline);
          putBlock(px, py - 1, opts.outline); putBlock(px, py + 1, opts.outline);
        } else if (opts.shadow !== undefined) {
          putBlock(px, py + 1, opts.shadow); putBlock(px + 1, py + 1, opts.shadow);
        }
      }
      tx += (gw + 1) * scale;
    }
  }
  // Pass 2: crisp glyph pixels
  for (let i = 0; i < s.length; i++) {
    const g = GLYPHS[s[i]] ?? GLYPHS[' '];
    const gw = g[0].length;
    for (let r = 0; r < 5; r++) for (let c = 0; c < gw; c++) {
      if (g[r][c] === '1') putBlock(cx + c * scale, cy + r * scale, color);
    }
    cx += (gw + 1) * scale;
  }
}

// ---- Stepped pixel-art plate helper ------------------------------------------------------
function drawPlate(buf, x, y, w, h, border = RAMPS.stone[2], fill = RAMPS.void[0], topLine = RAMPS.stone[1]) {
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const corner = (px === 0 || px === w - 1) && (py === 0 || py === h - 1);
    if (corner) continue; // chamfered pixel-art corner
    const edge = px === 0 || px === w - 1 || py === 0 || py === h - 1;
    const c = edge ? border : py === 1 ? topLine : fill;
    buf.put(x + px, y + py, { c });
  }
}

// ---- Diegetic pixel sprites (100% PALETTE) ----------------------------------------------
const HEART = [
  ' .oo.oo. ',
  '.oOOoOOo.',
  'oOOWWOOOo',
  'oOOWOOOOo',
  '.oOOOOOo.',
  '..oOOOo..',
  '...oOo...',
  '....o....',
];

const WEAPON_GLYPHS = {
  sword: [
    '......2',
    '.....21',
    '....21.',
    '.3.21..',
    '..31...',
    '.13....',
    '1..3...',
  ],
  staff: [
    '.....33',
    '....323',
    '...12..',
    '..12...',
    '.12....',
    '12.....',
    '1......',
  ],
  daggers: [
    '2.....2',
    '12...21',
    '.12.21.',
    '..3.3..',
    '.31.13.',
    '.......',
    '.......',
  ],
};

const DEITY_GLYPHS = {
  xiuhtecuhtli: ['..3..', '.232.', '12321', '12221', '.111.'],
  itzpapalotl:  ['1...1', '21.12', '.232.', '21.12', '1...1'],
  ehecatl:      ['.222.', '23112', '21312', '2112.', '.22..'],
  tezcatlipoca: ['.121.', '12321', '23132', '12321', '.121.'],
};

const DEITY_TONES = {
  xiuhtecuhtli: { 1: RAMPS.ember[3], 2: RAMPS.ember[5], 3: RAMPS.ember[7] },
  itzpapalotl:  { 1: RAMPS.obsidian[2], 2: RAMPS.obsidian[4], 3: RAMPS.obsidian[6] },
  ehecatl:      { 1: RAMPS.turq[3], 2: RAMPS.turq[5], 3: RAMPS.bone[6] },
  tezcatlipoca: { 1: RAMPS.indigo[2], 2: RAMPS.indigo[4], 3: RAMPS.bone[6] },
};

function paintGlyph(buf, rows, x0, y0, map) {
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) {
    const ch = rows[r][c];
    if (ch === ' ' || ch === '.') continue;
    const col = map[ch];
    if (col !== undefined) buf.put(x0 + c, y0 + r, { c: col });
  }
}

function jadeRamp() {
  return RAMPS.jade ?? RAMPS.turq;
}

function paintChalchihuitlIcon(buf, x, y) {
  const j = jadeRamp();
  const g = ['..1..', '.121.', '12321', '.121.', '..1..'];
  paintGlyph(buf, g, x, y, { 1: j[2], 2: j[Math.min(4, j.length - 1)], 3: RAMPS.bone[6] });
}

function paintDodgePip(buf, x, y, ready, riposte, ticks) {
  const g = ['..1..', '.121.', '12321', '.121.', '..1..'];
  let map;
  if (riposte) {
    const bright = ((ticks ?? 0) >> 2) & 1;
    map = { 1: RAMPS.turq[4], 2: bright ? RAMPS.bone[6] : RAMPS.turq[6], 3: RAMPS.bone[6] };
  } else if (ready) {
    map = { 1: RAMPS.turq[2], 2: RAMPS.turq[5], 3: RAMPS.turq[7] };
  } else {
    map = { 1: RAMPS.stone[1], 2: RAMPS.stone[2], 3: RAMPS.stone[1] };
  }
  paintGlyph(buf, g, x, y, map);
}

/**
 * Paint the diegetic in-canvas HUD.
 * Backward compatible with legacy `{ hp, maxHp, wave, waves, hurtFlash }` calls in tools/check.mjs.
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf screen-sized overlay buffer (384x216)
 * @param {{
 *   hp: number, maxHp: number, wave?: number, waves?: number, hurtFlash?: number,
 *   mode?: 'bardo' | 'run' | 'arena', weapon?: 'sword' | 'staff' | 'daggers', temperTier?: number,
 *   dodgeCharges?: number, maxDodgeCharges?: number, dodgeCooldown?: number, riposteReady?: boolean,
 *   combo?: { count: number, timer: number, maxTimer: number, flow?: number } | null,
 *   chalchihuitl?: number, boons?: any[], artifacts?: any[], synergies?: string[],
 *   boss?: { name?: string, hp: number, maxHp: number, poise?: number, poiseMax?: number, phase?: number, staggered?: boolean } | null,
 *   depth?: number, totalDepth?: number, ticks?: number
 * }} s
 */
export function paintHud(buf, s) {
  const ticks = s.ticks ?? 0;
  const mode = s.mode ?? 'arena';
  const j = jadeRamp();

  // ---- Bardo Sanctuary Mode: quiet, minimal, unobstructed ------------------------------
  if (mode === 'bardo') {
    const wName = s.weapon === 'staff' ? 'ASH-STAFF' : s.weapon === 'daggers' ? 'TWIN BLADES' : 'BLADE';
    const plateW = 22 + measurePixelText(wName) + (s.temperTier ? 16 : 4);
    drawPlate(buf, 5, 5, Math.max(76, plateW), 14, RAMPS.stone[3], RAMPS.void[0], RAMPS.stone[1]);
    paintWeaponBadge(buf, s.weapon ?? 'sword', 8, 8);
    paintPixelText(buf, wName, 18, 9, RAMPS.bone[5]);
    if ((s.temperTier ?? 0) > 0) {
      const tx = 20 + measurePixelText(wName);
      for (let i = 0; i < Math.min(3, s.temperTier); i++) {
        buf.put(tx + i * 4, 11, { c: RAMPS.amber[4] });
        buf.put(tx + i * 4 + 1, 11, { c: RAMPS.amber[3] });
        buf.put(tx + i * 4, 12, { c: RAMPS.amber[3] });
      }
    }
    if (s.chalchihuitl !== undefined) {
      const txt = String(s.chalchihuitl);
      const cw = 15 + measurePixelText(txt);
      drawPlate(buf, buf.w - 5 - cw, 5, cw, 12, RAMPS.turq[2], RAMPS.void[0], RAMPS.stone[1]);
      paintChalchihuitlIcon(buf, buf.w - 2 - cw, 8);
      paintPixelText(buf, txt, buf.w - 8, 9, RAMPS.turq[6], { align: 'right' });
    }
    return;
  }

  // ---- Top-Left: Greenstone Heart + Segmented Hearth Health Bar + Dodge/Weapon ---------
  const maxHp = Math.max(1, s.maxHp ?? 100);
  const hp = Math.max(0, Math.min(maxHp, s.hp ?? 0));
  const frac = hp / maxHp;
  const struck = (s.hurtFlash ?? 0) > 0;
  const barW = 60, barH = 5;
  const hasExtended = s.weapon !== undefined || s.dodgeCharges !== undefined || s.combo !== undefined;
  const hpStr = `${Math.ceil(hp)}/${Math.round(maxHp)}`;
  const topW = 19 + barW + 4 + measurePixelText(hpStr) + 4;
  drawPlate(buf, 5, 5, topW, hasExtended ? 23 : 14, struck ? RAMPS.bone[5] : RAMPS.stone[2], RAMPS.void[0], RAMPS.stone[1]);

  // Greenstone heart emblem (FC 3 App. fol. 27r)
  const lowHp = frac > 0 && frac <= 0.3 && ((ticks >> 3) & 1) === 1;
  const heartTone = struck
    ? { o: RAMPS.bone[4], O: RAMPS.bone[6], W: RAMPS.bone[6] }
    : hp <= 0
      ? { o: RAMPS.stone[1], O: RAMPS.stone[2], W: RAMPS.stone[2] }
      : lowHp
        ? { o: RAMPS.amber[1], O: RAMPS.amber[3], W: RAMPS.ember[7] }
        : { o: j[2], O: j[Math.min(4, j.length - 1)], W: j[Math.min(6, j.length - 1)] };
  paintGlyph(buf, HEART, 8, 8, heartTone);

  // Segmented health bar
  const bx = 20, by = 9;
  const filled = Math.ceil(frac * barW);
  const flashEnd = struck ? Math.min(barW, filled + 8) : filled;
  for (let x = 0; x < barW; x++) {
    const notch = x > 0 && x % 10 === 0;
    for (let y = 0; y < barH; y++) {
      let c;
      if (notch && y > 0 && y < barH - 1) c = RAMPS.void[0];
      else if (x < filled) {
        c = y === 0 ? (frac <= 0.3 ? RAMPS.amber[4] : RAMPS.ember[7])
          : y < 3 ? (frac <= 0.3 ? RAMPS.amber[3] : RAMPS.ember[5])
          : (frac <= 0.3 ? RAMPS.amber[1] : RAMPS.ember[3]);
      } else if (x < flashEnd) {
        c = y < 3 ? RAMPS.bone[6] : RAMPS.bone[4];
      } else {
        c = y === 0 ? RAMPS.stone[0] : RAMPS.stone[1];
      }
      buf.put(bx + x, by + y, { c });
    }
  }
  paintPixelText(buf, hpStr, bx + barW + 4, 9, struck ? RAMPS.bone[6] : RAMPS.bone[5]);

  // Row 2: Weapon emblem, Dodge / Ghost-Step pips, Riposte indicator, Combo flow
  if (hasExtended) {
    paintWeaponBadge(buf, s.weapon ?? 'sword', 9, 18);
    const maxCh = Math.max(1, s.maxDodgeCharges ?? 1);
    const curCh = s.dodgeCharges ?? maxCh;
    let dx = 20;
    for (let i = 0; i < maxCh; i++) {
      paintDodgePip(buf, dx, 19, i < curCh, !!s.riposteReady, ticks);
      dx += 7;
    }
    if (s.riposteReady) {
      paintPixelText(buf, 'RIPOSTE', dx + 2, 19, ((ticks >> 2) & 1) ? RAMPS.bone[6] : RAMPS.turq[6]);
    } else if (s.combo && s.combo.count >= 2) {
      const cText = `X${s.combo.count}`;
      const hot = s.combo.count >= 6;
      paintPixelText(buf, cText, dx + 2, 19, hot ? RAMPS.turq[6] : RAMPS.amber[4]);
      // Compact draining rhythm bar
      const rx = dx + 4 + measurePixelText(cText);
      const rw = Math.max(14, topW - (rx - 5) - 4);
      const rf = Math.max(0, Math.min(1, s.combo.timer / Math.max(1, s.combo.maxTimer)));
      const rFill = Math.round(rf * rw);
      for (let i = 0; i < rw; i++) {
        buf.put(rx + i, 21, { c: i < rFill ? (hot ? RAMPS.turq[5] : RAMPS.amber[3]) : RAMPS.stone[1] });
        buf.put(rx + i, 22, { c: i < rFill ? (hot ? RAMPS.turq[3] : RAMPS.amber[1]) : RAMPS.stone[0] });
      }
    } else if ((s.temperTier ?? 0) > 0) {
      for (let i = 0; i < Math.min(3, s.temperTier); i++) {
        buf.put(dx + 2 + i * 4, 21, { c: RAMPS.amber[4] });
        buf.put(dx + 3 + i * 4, 21, { c: RAMPS.amber[3] });
      }
    }
  }

  // ---- Top-Right: Chalchihuitl + Road Progress Minimap (run) OR Wave Tallies (arena) ----
  let rightY = 5;
  if (s.chalchihuitl !== undefined) {
    const txt = String(s.chalchihuitl);
    const cw = 15 + measurePixelText(txt);
    drawPlate(buf, buf.w - 5 - cw, rightY, cw, 11, RAMPS.turq[2], RAMPS.void[0], RAMPS.stone[1]);
    paintChalchihuitlIcon(buf, buf.w - 2 - cw, rightY + 3);
    paintPixelText(buf, txt, buf.w - 8, rightY + 3, RAMPS.turq[6], { align: 'right' });
    rightY += 13;
  }

  if (mode === 'run' && (s.totalDepth ?? 0) > 0) {
    const total = s.totalDepth;
    const cur = Math.max(0, Math.min(total - 1, s.depth ?? 0));
    const mw = total * 8 + 6;
    const mx = buf.w - 5 - mw;
    drawPlate(buf, mx, rightY, mw, 11, RAMPS.stone[2], RAMPS.void[0], RAMPS.stone[1]);
    const my = rightY + 5;
    for (let i = 0; i < total; i++) {
      const nx = mx + 5 + i * 8;
      if (i + 1 < total) {
        const lineC = i < cur ? RAMPS.bone[3] : RAMPS.stone[2];
        for (let k = 2; k <= 6; k++) buf.put(nx + k, my, { c: lineC });
      }
      const isBoss = i === total - 1;
      const done = i < cur, now = i === cur;
      if (now) {
        const pulse = ((ticks >> 3) & 1) === 0;
        buf.put(nx, my - 2, { c: RAMPS.turq[5] }); buf.put(nx, my + 2, { c: RAMPS.turq[5] });
        buf.put(nx - 2, my, { c: RAMPS.turq[5] }); buf.put(nx + 2, my, { c: RAMPS.turq[5] });
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          buf.put(nx + dx, my + dy, { c: dx === 0 && dy === 0 ? (pulse ? RAMPS.bone[6] : RAMPS.turq[7]) : RAMPS.turq[5] });
        }
      } else if (isBoss) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          buf.put(nx + dx, my + dy, { c: dx === 0 && dy === 0 ? RAMPS.amber[4] : j[Math.min(4, j.length - 1)] });
        }
      } else {
        const c = done ? RAMPS.bone[4] : RAMPS.stone[3];
        buf.put(nx, my, { c: done ? RAMPS.bone[5] : RAMPS.stone[4] });
        buf.put(nx - 1, my, { c }); buf.put(nx + 1, my, { c });
        buf.put(nx, my - 1, { c }); buf.put(nx, my + 1, { c });
      }
    }
  } else if ((s.waves ?? 0) > 0) {
    const waves = s.waves;
    const ww = waves * 3 + 7;
    const wx = buf.w - 5 - ww;
    drawPlate(buf, wx, rightY, ww, 10, RAMPS.stone[2], RAMPS.void[0], RAMPS.stone[1]);
    for (let i = 0; i < waves; i++) {
      const x = wx + 4 + i * 3, done = i < (s.wave ?? 0) - 1, now = i === (s.wave ?? 0) - 1;
      const c = done ? RAMPS.bone[4] : now ? RAMPS.ember[6] : RAMPS.stone[2];
      buf.put(x, rightY + 6, { c }); buf.put(x, rightY + 5, { c });
      if (now) { buf.put(x, rightY + 4, { c: RAMPS.bone[6] }); buf.put(x, rightY + 3, { c: RAMPS.ember[7] }); }
    }
  }

  // ---- Under Top-Left Plate: Active Boons, Synergies & Artifact Strip (never overlaps bottom controls or Boss bar) ----
  const boons = s.boons ?? [];
  const synergies = s.synergies ?? [];
  const artifacts = s.artifacts ?? [];
  if (boons.length || synergies.length || artifacts.length) {
    const deityCounts = new Map();
    for (const b of boons) {
      const d = typeof b === 'string' ? deityFromBoonId(b) : (b?.deity ?? deityFromBoonId(b?.id ?? ''));
      if (d) deityCounts.set(d, (deityCounts.get(d) ?? 0) + 1);
    }
    const entries = [...deityCounts.entries()];
    const hasSyn = synergies.length > 0;
    const hasArt = artifacts.length > 0;
    let x = 5;
    const y = hasExtended ? 30 : 21;
    for (const [deity, count] of entries) {
      drawPlate(buf, x, y, 11, 11, DEITY_TONES[deity]?.[2] ?? RAMPS.stone[3], RAMPS.void[0], RAMPS.stone[1]);
      if (DEITY_GLYPHS[deity]) paintGlyph(buf, DEITY_GLYPHS[deity], x + 3, y + 3, DEITY_TONES[deity]);
      if (count > 1) paintPixelText(buf, String(count), x + 8, y + 6, RAMPS.bone[6], { outline: RAMPS.void[0] });
      x += 13;
    }
    if (hasSyn) {
      const st = `SYN ${synergies.length}`;
      const sw = measurePixelText(st) + 6;
      drawPlate(buf, x, y + 1, sw, 9, RAMPS.amber[3], RAMPS.void[0], RAMPS.stone[1]);
      paintPixelText(buf, st, x + 3, y + 3, RAMPS.amber[4]);
      x += sw + 2;
    }
    if (hasArt) {
      const at = `REL ${artifacts.length}`;
      const aw = measurePixelText(at) + 6;
      drawPlate(buf, x, y + 1, aw, 9, RAMPS.bone[3], RAMPS.void[0], RAMPS.stone[1]);
      paintPixelText(buf, at, x + 3, y + 3, RAMPS.bone[5]);
    }
  }

  // ---- Bottom-Center: Boss Health + Poise Bar ------------------------------------------
  if (s.boss && s.boss.hp > 0) {
    const b = s.boss;
    const bw = 172, bx0 = Math.round((buf.w - bw) / 2), by0 = buf.h - 23;
    const name = (b.name ?? 'XOCHITONAL') + ((b.phase ?? 1) >= 2 ? ' II' : '');
    paintPixelText(buf, name, buf.w / 2, by0 - 7, (b.phase ?? 1) >= 2 ? RAMPS.amber[4] : RAMPS.bone[6], { align: 'center', outline: RAMPS.void[0] });
    drawPlate(buf, bx0, by0, bw, 13, (b.phase ?? 1) >= 2 ? RAMPS.amber[3] : j[Math.min(4, j.length - 1)], RAMPS.void[0], RAMPS.stone[1]);

    // Boss HP fill (never DANGER crimson: verdigris-jade in P1, blazing ember-amber in P2)
    const innerW = bw - 6;
    const hpFill = Math.max(0, Math.min(innerW, Math.ceil((b.hp / Math.max(1, b.maxHp)) * innerW)));
    const phase2 = (b.phase ?? 1) >= 2;
    for (let x = 0; x < innerW; x++) {
      for (let y = 0; y < 4; y++) {
        const c = x < hpFill
          ? phase2
            ? (y === 0 ? RAMPS.ember[7] : y < 3 ? RAMPS.ember[5] : RAMPS.ember[3])
            : (y === 0 ? j[Math.min(6, j.length - 1)] : y < 3 ? j[Math.min(4, j.length - 1)] : j[2])
          : RAMPS.stone[1];
        buf.put(bx0 + 3 + x, by0 + 3 + y, { c });
      }
    }
    // Phase 2 threshold pip (55% HP)
    const p2x = bx0 + 3 + Math.round(innerW * 0.55);
    buf.put(p2x, by0 + 3, { c: RAMPS.bone[5] }); buf.put(p2x, by0 + 6, { c: RAMPS.bone[5] });

    // Boss Poise bar right underneath
    const pMax = Math.max(1, b.poiseMax ?? 100);
    const pFill = Math.max(0, Math.min(innerW, Math.round(((b.poise ?? pMax) / pMax) * innerW)));
    const pCol = b.staggered ? RAMPS.bone[6] : RAMPS.amber[3];
    const pHi = b.staggered ? RAMPS.turq[6] : RAMPS.amber[4];
    for (let x = 0; x < innerW; x++) {
      buf.put(bx0 + 3 + x, by0 + 8, { c: x < pFill ? pHi : RAMPS.stone[0] });
      buf.put(bx0 + 3 + x, by0 + 9, { c: x < pFill ? pCol : RAMPS.stone[0] });
    }
  }
}

function paintWeaponBadge(buf, weapon, x, y) {
  const g = WEAPON_GLYPHS[weapon] ?? WEAPON_GLYPHS.sword;
  const tones = weapon === 'staff'
    ? { 1: RAMPS.silt[5], 2: RAMPS.ember[5], 3: RAMPS.ember[7] }
    : weapon === 'daggers'
      ? { 1: RAMPS.obsidian[4], 2: RAMPS.obsidian[6], 3: RAMPS.turq[5] }
      : { 1: RAMPS.obsidian[4], 2: RAMPS.bone[6], 3: RAMPS.amber[3] };
  paintGlyph(buf, g, x, y, tones);
}

function deityFromBoonId(id) {
  if (!id) return '';
  if (id.startsWith('xiuh_')) return 'xiuhtecuhtli';
  if (id.startsWith('itz_')) return 'itzpapalotl';
  if (id.startsWith('ehec_')) return 'ehecatl';
  if (id.startsWith('tezc_')) return 'tezcatlipoca';
  return '';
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
