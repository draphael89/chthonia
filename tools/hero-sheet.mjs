// The hero, laid out for judging. One row per mode (albedo, snapped, silhouette), one column
// per facing or per frame, on the ground colour, at a whole-number scale.
//
//   node tools/hero-sheet.mjs --anim idle --frame 0                 eight facings of one frame
//   node tools/hero-sheet.mjs --anim run --facing 2                 every frame of one facing
//   node tools/hero-sheet.mjs --anim light1 --all                   every frame x every facing (albedo)
//   options: --scale 3  --modes albedo,snapped,silhouette  --out out/sheets/hero.png  --ground 0x48372b

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/art/index.js';
import { bakeArt } from '../src/art/registry.js';
import { ANIMS, HERO } from '../src/art/pieces/hero/wayfarer.js';
import { renderPreview } from '../src/art/preview.js';
import { RAMPS } from '../src/engine/palette.js';
import { encodePng } from './png.mjs';
import { Img } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const ANIM = arg('--anim', 'idle'), S = Number(arg('--scale', '3'));
const MODES = arg('--modes', 'albedo,snapped,silhouette').split(',');
const OUT = arg('--out', join(ROOT, 'out', 'sheets', `hero-${ANIM}.png`));
const GROUND = Number(arg('--ground', String(RAMPS.silt[3])));
const CROP = { x: HERO.ox - 23, y: HERO.oy - 37, w: 46, h: 42 };   // the part of the buffer the figure uses

const frames = ANIMS[ANIM].frames;
let cells;   // rows of { facing, frame }
if (has('--all')) cells = Array.from({ length: 8 }, (_, f) => Array.from({ length: frames }, (_, k) => ({ facing: f, frame: k })));
else if (arg('--facing', null) !== null) cells = [Array.from({ length: frames }, (_, k) => ({ facing: Number(arg('--facing', '0')), frame: k }))];
else cells = [Array.from({ length: 8 }, (_, f) => ({ facing: f, frame: Number(arg('--frame', '0')) }))];
const modes = has('--all') ? ['albedo'] : MODES;

const cols = cells[0].length, rows = cells.length * modes.length;
const cw = CROP.w * S, ch = CROP.h * S, pad = 2;
const img = new Img(pad + cols * (cw + pad), pad + rows * (ch + pad), 0x16151c);
function view(buf, mode) {
  if (mode !== 'silhouette') return renderPreview(buf, mode);
  const out = new Uint8ClampedArray(buf.w * buf.h * 4);
  for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3]) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 10; out[i * 4 + 3] = 255; }
  return out;
}
cells.forEach((row, r) => modes.forEach((mode, m) => row.forEach((c, k) => {
  const buf = bakeArt('hero.wayfarer', { anim: ANIM, ...c }, 1), px = view(buf, mode);
  const crop = new Uint8ClampedArray(CROP.w * CROP.h * 4);
  for (let y = 0; y < CROP.h; y++) crop.set(px.subarray(((y + CROP.y) * buf.w + CROP.x) * 4, ((y + CROP.y) * buf.w + CROP.x + CROP.w) * 4), y * CROP.w * 4);
  const x = pad + k * (cw + pad), y = pad + (r * modes.length + m) * (ch + pad);
  img.fill(x, y, cw, ch, mode === 'silhouette' ? 0xd8d4c8 : GROUND);
  img.blit(crop, CROP.w, CROP.h, x, y, S);
})));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, encodePng(img.w, img.h, img.rgba));
console.log(`${ANIM}: ${cols} x ${rows} -> ${OUT} (${img.w}x${img.h})`);
