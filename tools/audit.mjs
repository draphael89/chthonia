// Pixel-discipline audit of a captured frame: the things a pixel artist checks by eye,
// measured, so a regression fails a command instead of waiting for a judge to notice.
// Numbers describe a frame; look decisions are still made blind (docs/DECISIONS.md).
//
//   node tools/audit.mjs frame.png [more.png ...] [--gate] [--grey out.png] [--notan out.png]
//                        [--allow-danger] [--place bardo]     (--place: which place's colour table; the river bank's by default)
//
//   onPalettePct  pixels whose colour is a scene palette entry (the snap makes this 100)
//   colours       distinct colours in the frame
//   orphanPct     pixels with no same-coloured pixel among their 8 neighbours: single stray
//                 pixels. Ordered dither and 1 px diagonals are not orphans; noise is.
//   isolatedPct   pixels with no same-coloured pixel among their 4 neighbours (dither and
//                 diagonals count): how much of the frame is not in clusters
//   checkerPct    pixels inside a 2x2 checker (50% dither)
//   dangerPx      pixels in the reserved danger hue. A frame with no telegraph must have 0.
//   values        share of the frame in four value bands (black / dark / mid / light)
//
// --gate exits 1 unless onPalettePct = 100, orphanPct < 1 and (without --allow-danger)
// dangerPx = 0. --grey writes the frame in grey values; --notan writes a quarter-size
// 4-value thumbnail (the composition test: it must still read).

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from './png.mjs';
import { DANGER, oklab, tableOf } from '../src/engine/palette.js';

const PLACE = process.argv.includes('--place') ? process.argv[process.argv.indexOf('--place') + 1] : 'mictlan';
const PAL = new Set(tableOf(PLACE).palette), DNG = new Set(DANGER);
/** OKLab lightness cut points for the four value bands */
const BANDS = [0.2, 0.42, 0.68];
const NOTAN = [0x0a0a0c, 0x4a4a50, 0x9a9aa0, 0xf0f0f0];

/** @param {{ w: number, h: number, rgba: Uint8Array }} img */
export function audit(img) {
  const { w, h, rgba } = img;
  const at = (x, y) => { const i = (y * w + x) * 4; return (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]; };
  const cols = new Set();
  let on = 0, orphan = 0, isolated = 0, checker = 0, danger = 0, inner = 0;
  const bands = [0, 0, 0, 0];
  const Lc = new Map();
  const light = (c) => { let v = Lc.get(c); if (v === undefined) { v = oklab(c >> 16, (c >> 8) & 255, c & 255)[0]; Lc.set(c, v); } return v; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y);
    cols.add(c);
    if (PAL.has(c)) on++;
    if (DNG.has(c)) danger++;
    const L = light(c);
    bands[L < BANDS[0] ? 0 : L < BANDS[1] ? 1 : L < BANDS[2] ? 2 : 3]++;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
    inner++;
    const n4 = c === at(x - 1, y) || c === at(x + 1, y) || c === at(x, y - 1) || c === at(x, y + 1);
    const nd = c === at(x - 1, y - 1) || c === at(x + 1, y - 1) || c === at(x - 1, y + 1) || c === at(x + 1, y + 1);
    if (!n4) isolated++;
    if (!n4 && !nd) orphan++;
    const right = at(x + 1, y);
    if (right !== c && at(x, y + 1) === right && at(x + 1, y + 1) === c) checker++;
  }
  const n = w * h, pct = (a, b) => Math.round((1000 * a) / Math.max(1, b)) / 10;
  return {
    size: `${w}x${h}`, colours: cols.size, onPalettePct: pct(on, n) === 100 && on !== n ? 99.9 : pct(on, n),
    orphanPct: pct(orphan, inner), isolatedPct: pct(isolated, inner), checkerPct: pct(checker, inner), dangerPx: danger,
    values: { black: pct(bands[0], n), dark: pct(bands[1], n), mid: pct(bands[2], n), light: pct(bands[3], n) },
  };
}

/** the frame in grey values (OKLab lightness), same size */
export function greyImage(img) {
  const out = new Uint8Array(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const v = Math.round(255 * Math.max(0, Math.min(1, oklab(img.rgba[i * 4], img.rgba[i * 4 + 1], img.rgba[i * 4 + 2])[0])));
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
  }
  return { w: img.w, h: img.h, rgba: out };
}

/** a 4-value thumbnail at 1/k size: mean lightness per block, cut into the four bands */
export function notanImage(img, k = 4) {
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const o = ((y * k + j) * img.w + x * k + i) * 4; s += oklab(img.rgba[o], img.rgba[o + 1], img.rgba[o + 2])[0]; }
    const L = s / (k * k), c = NOTAN[L < BANDS[0] ? 0 : L < BANDS[1] ? 1 : L < BANDS[2] ? 2 : 3];
    out.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], (y * w + x) * 4);
  }
  return { w, h, rgba: out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const flags = new Set(['--grey', '--notan', '--place']);
  const files = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1]));
  if (!files.length) { console.error('usage: node tools/audit.mjs frame.png [more.png ...] [--gate] [--grey out.png] [--notan out.png] [--allow-danger]'); process.exit(2); }
  let bad = 0;
  for (const f of files) {
    const img = decodePng(readFileSync(f)), a = audit(img);
    console.log(JSON.stringify({ file: f, ...a }));
    if (args.includes('--gate')) {
      const why = [];
      if (a.onPalettePct !== 100) why.push(`off-palette pixels (${a.onPalettePct}% on)`);
      if (a.orphanPct >= 1) why.push(`orphan pixels ${a.orphanPct}%`);
      if (a.dangerPx && !args.includes('--allow-danger')) why.push(`${a.dangerPx} danger-hue pixels with no telegraph`);
      if (why.length) { bad++; console.log(`  FAIL ${why.join('; ')}`); }
    }
    if (opt('--grey')) { const g = greyImage(img); writeFileSync(opt('--grey'), encodePng(g.w, g.h, g.rgba)); }
    if (opt('--notan')) { const g = notanImage(img); writeFileSync(opt('--notan'), encodePng(g.w, g.h, g.rgba)); }
  }
  if (bad) process.exit(1);
}
