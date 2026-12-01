// Contact sheets, no browser: every variant of a piece in albedo, lit and palette-snapped
// form, at 1x on the ground colour it will stand on (the honest view) and at 4x (to count
// pixels), plus its normals and its silhouette. Judge at 1x; the 4x is for finding the pixel.
//
//   node tools/sheet.mjs [--only id[,id]] [--out out/sheets] [--seed 3] [--params '{"facing":2}']

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/art/index.js';
import { artIds, getArt, bakeArt } from '../src/art/registry.js';
import { renderPreview } from '../src/art/preview.js';
import { RAMPS } from '../src/engine/palette.js';
import { encodePng } from './png.mjs';
import { Img } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', join(ROOT, 'out', 'sheets'));
const ONLY = arg('--only', '');
const SEED = Number(arg('--seed', '3'));
const EXTRA = JSON.parse(arg('--params', '{}'));
const GROUND = RAMPS.silt[3], BG = 0x16151c;

mkdirSync(OUT, { recursive: true });
const ids = artIds().filter((id) => !ONLY || ONLY.split(',').some((p) => id === p || id.startsWith(p)));

/** black-on-ground silhouette of a buffer */
function silhouette(buf) {
  const out = new Uint8ClampedArray(buf.w * buf.h * 4);
  for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3]) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 8; out[i * 4 + 3] = 255; }
  return out;
}

for (const id of ids) {
  const def = getArt(id);
  const variants = (def.variants ?? [{}]).map((v) => ({ ...v, ...EXTRA }));
  const bufs = variants.map((v, i) => bakeArt(id, v, SEED + i));
  const cw = Math.max(...bufs.map((b) => b.w)), ch = Math.max(...bufs.map((b) => b.h));
  const modes = ['albedo', 'snapped', 'normal'];
  const pad = 6, S = 4;
  const colW = cw + pad + (cw * S + pad) * modes.length + cw * S + pad * 2;
  const W = pad + variants.length * colW, H = 14 + ch * S + pad * 2;
  const img = new Img(W, H, BG);
  variants.forEach((v, i) => {
    const b = bufs[i], x0 = pad + i * colW;
    img.text(Object.entries(v).map(([k, val]) => `${k}=${val}`).join(' ') || id.split('.')[1], x0, 3, 0x9aa2aa, 1);
    // 1x on the ground colour: albedo above, snapped below
    img.fill(x0, 14, cw, ch * S, GROUND);
    img.blit(renderPreview(b, 'albedo'), b.w, b.h, x0, 14, 1);
    img.blit(renderPreview(b, 'snapped'), b.w, b.h, x0, 14 + ch + 4, 1);
    img.blit(silhouette(b), b.w, b.h, x0, 14 + (ch + 4) * 2, 1);
    let x = x0 + cw + pad;
    for (const m of modes) {
      img.fill(x, 14, cw * S, ch * S, m === 'normal' ? 0x8080ff : GROUND);
      img.blit(renderPreview(b, m), b.w, b.h, x, 14, S);
      x += cw * S + pad;
    }
    img.fill(x, 14, cw * S, ch * S, 0xd8d4c8);
    img.blit(silhouette(b), b.w, b.h, x, 14, S);
  });
  const file = join(OUT, `${id}.png`);
  writeFileSync(file, encodePng(img.w, img.h, img.rgba));
  console.log(`${id}: ${variants.length} variant(s) -> ${file}`);
}
