// The hero, laid out for judging. One row per mode (albedo, snapped, silhouette), one column
// per facing or per frame, on the ground colour, at a whole-number scale.
//
//   node tools/hero-sheet.mjs --anim idle --frame 0                 eight facings of one frame
//   node tools/hero-sheet.mjs --anim run --facing 2                 every frame of one facing
//   node tools/hero-sheet.mjs --anim light1 --all                   every frame x every facing (albedo)
//   node tools/hero-sheet.mjs --rows "run@2,light1@4+smear"         one row per anim@facing, every frame;
//                                                                    +smear lays the swing's smear over
//                                                                    the drawings it shows on
//   node tools/hero-sheet.mjs --cells "light3:2:4,idle:0:3;run:0:2"  rows (;) of anim:frame:facing cells
//   options: --scale 3  --modes albedo,snapped,game,silhouette (game: lit, snapped without dither, as the game draws sprites)  --out out/sheets/hero.png  --ground 0x48372b[,0xc8854a]
//            --no-sword (hide the sword, for the facing read)  --labels (name each row)  --head (crop to the head)

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/art/index.js';
import { bakeArt } from '../src/art/registry.js';
import { ANIMS, HERO } from '../src/art/pieces/hero/wayfarer.js';
import { renderPreview } from '../src/art/preview.js';
import { RAMPS, snap, buildLut } from '../src/engine/palette.js';
import { VERBS, SMEAR_LINGER, verbFrame } from '../src/game/tuning.js';
import { encodePng } from './png.mjs';
import { Img } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(k);
const ANIM = arg('--anim', 'idle'), S = Number(arg('--scale', '3'));
const MODES = arg('--modes', 'albedo,snapped,silhouette').split(',');
const OUT = arg('--out', join(ROOT, 'out', 'sheets', `hero-${ANIM}.png`));
const GROUNDS = arg('--ground', String(RAMPS.silt[3])).split(',').map(Number);   // several: one row per ground
const NOSWORD = has('--no-sword'), LABELS = has('--labels');
// the part of the buffer the figure uses; --head: the head alone, for judging the hood
const CROP = has('--head') ? { x: HERO.ox - 11, y: HERO.oy - 31, w: 22, h: 18 } : { x: HERO.ox - 28, y: HERO.oy - 42, w: 56, h: 58 };

/** which smear frame shows over a drawing of a swing, or -1: frame 0 over the active drawing, 1 over the next */
function smearOver(anim, frame) {
  const v = Object.values(VERBS).find((q) => q.anim === anim); if (!v || !['light1', 'light2', 'light3', 'heavy', 'dash'].includes(anim)) return -1;
  for (let t = v.startup; t < v.startup + v.active + SMEAR_LINGER; t++) if (verbFrame(v, t) === frame) return t < v.startup + v.active ? 0 : 1;
  return -1;
}

let cells, names = [];   // rows of { anim, facing, frame, smear }
if (arg('--rows', null)) {
  cells = arg('--rows').split(',').map((spec) => {
    const [a, rest] = spec.split('@'), smear = rest.includes('+smear'), facing = Number(rest.replace('+smear', ''));
    names.push(`${a} ${facing}${smear ? ' +smear' : ''}`);
    return Array.from({ length: ANIMS[a].frames }, (_, k) => ({ anim: a, facing, frame: k, smear }));
  });
} else if (arg('--cells', null)) {
  cells = arg('--cells').split(';').map((row) => row.split(',').map((c) => { const [anim, frame, facing] = c.split(':'); return { anim, frame: Number(frame), facing: Number(facing) }; }));
} else {
  const frames = ANIMS[ANIM].frames;
  if (has('--all')) cells = Array.from({ length: 8 }, (_, f) => Array.from({ length: frames }, (_, k) => ({ anim: ANIM, facing: f, frame: k })));
  else if (arg('--facing', null) !== null) cells = [Array.from({ length: frames }, (_, k) => ({ anim: ANIM, facing: Number(arg('--facing', '0')), frame: k }))];
  else cells = [Array.from({ length: 8 }, (_, f) => ({ anim: ANIM, facing: f, frame: Number(arg('--frame', '0')) }))];
}
const modes = (has('--all') ? ['albedo'] : MODES).flatMap((m) => (m === 'silhouette' ? [{ m, g: 0 }] : GROUNDS.map((g) => ({ m, g }))));

const cols = Math.max(...cells.map((r) => r.length)), rows = cells.length * modes.length;
const cw = CROP.w * S, ch = CROP.h * S, pad = 2, lw = LABELS ? 120 : 0;
const img = new Img(lw + pad + cols * (cw + pad), pad + rows * (ch + pad), 0x16151c);
const LUT = buildLut();
function view(buf, mode) {
  // 'game': lit and snapped the way the game draws a sprite, to the nearest palette colour
  // with no dither (the game dithers open ground only)
  if (mode === 'game') {
    const px = renderPreview(buf, 'lit');
    for (let i = 0; i < buf.w * buf.h; i++) if (px[i * 4 + 3]) { const c = snap(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], 0, 0, 0, LUT); px[i * 4] = c >> 16; px[i * 4 + 1] = (c >> 8) & 255; px[i * 4 + 2] = c & 255; }
    return px;
  }
  if (mode !== 'silhouette') return renderPreview(buf, mode);
  const out = new Uint8ClampedArray(buf.w * buf.h * 4);
  for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3]) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 10; out[i * 4 + 3] = 255; }
  return out;
}
const cropOf = (buf, px) => {
  const crop = new Uint8ClampedArray(CROP.w * CROP.h * 4);
  for (let y = 0; y < CROP.h; y++) crop.set(px.subarray(((y + CROP.y) * buf.w + CROP.x) * 4, ((y + CROP.y) * buf.w + CROP.x + CROP.w) * 4), y * CROP.w * 4);
  return crop;
};
cells.forEach((row, r) => modes.forEach(({ m: mode, g: ground }, m) => {
  const y = pad + (r * modes.length + m) * (ch + pad);
  if (LABELS && m === 0) img.text(names[r] ?? '', 4, y + 4, 0xd8d4c8, 2);
  row.forEach((c, k) => {
    const buf = bakeArt('hero.wayfarer', { anim: c.anim, frame: c.frame, facing: c.facing, noSword: NOSWORD }, 1);
    const x = lw + pad + k * (cw + pad);
    img.fill(x, y, cw, ch, mode === 'silhouette' ? 0xd8d4c8 : ground);
    img.blit(cropOf(buf, view(buf, mode)), CROP.w, CROP.h, x, y, S);
    const sf = c.smear ? smearOver(c.anim, c.frame) : -1;
    if (sf >= 0 && mode !== 'silhouette') {
      const sb = bakeArt('hero.slash', { anim: c.anim, frame: sf, facing: c.facing }, 1);
      img.blit(cropOf(sb, renderPreview(sb, 'albedo')), CROP.w, CROP.h, x, y, S);
    }
  });
}));
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, encodePng(img.w, img.h, img.rgba));
console.log(`${cells.length} row(s) x ${cols} -> ${OUT} (${img.w}x${img.h})`);
