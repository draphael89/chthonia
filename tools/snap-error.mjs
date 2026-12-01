// Where the palette fails the scene. Compares a frame before the snap ('lit' view) with the
// same frame after it ('final'): how far each pixel had to travel to reach a palette colour
// (OKLab distance; 0.02 is just noticeable, 0.1 is a different colour), and which lit colours
// travelled furthest, clustered, so each line is a candidate ramp step the palette is missing.
//
//   node tools/snap-error.mjs lit.png final.png [--top 10]

import { readFileSync } from 'node:fs';
import { decodePng } from './png.mjs';
import { oklab, PALETTE, RAMPS } from '../src/engine/palette.js';

const args = process.argv.slice(2), files = args.filter((a) => !a.startsWith('--') && !/^\d+$/.test(a));
const top = Number(args[args.indexOf('--top') + 1]) || 10;
if (files.length < 2) { console.error('usage: node tools/snap-error.mjs lit.png final.png [--top 10]'); process.exit(2); }
const lit = decodePng(readFileSync(files[0])), fin = decodePng(readFileSync(files[1]));
if (lit.w !== fin.w || lit.h !== fin.h) { console.error('frames differ in size'); process.exit(2); }

const rampOf = new Map();
for (const [name, r] of Object.entries(RAMPS)) r.forEach((c, i) => rampOf.set(c, `${name}[${i}]`));
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const errs = [], buckets = new Map();
let sum = 0;
for (let i = 0; i < lit.w * lit.h; i++) {
  const o = i * 4;
  const a = oklab(lit.rgba[o], lit.rgba[o + 1], lit.rgba[o + 2]), b = oklab(fin.rgba[o], fin.rgba[o + 1], fin.rgba[o + 2]);
  const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  errs.push(d); sum += d;
  if (d < 0.045) continue;
  // bucket the lit colour coarsely (4 bits per channel)
  const key = ((lit.rgba[o] >> 4) << 8) | ((lit.rgba[o + 1] >> 4) << 4) | (lit.rgba[o + 2] >> 4);
  let k = buckets.get(key);
  if (!k) { k = { n: 0, r: 0, g: 0, b: 0, d: 0, to: new Map() }; buckets.set(key, k); }
  k.n++; k.r += lit.rgba[o]; k.g += lit.rgba[o + 1]; k.b += lit.rgba[o + 2]; k.d += d;
  const fc = (fin.rgba[o] << 16) | (fin.rgba[o + 1] << 8) | fin.rgba[o + 2];
  k.to.set(fc, (k.to.get(fc) ?? 0) + 1);
}
errs.sort((x, y) => x - y);
const n = errs.length, pct = (p) => errs[Math.min(n - 1, Math.floor(n * p))];
console.log(JSON.stringify({ palette: PALETTE.length, meanDE: +(sum / n).toFixed(4), p50: +pct(0.5).toFixed(4), p95: +pct(0.95).toFixed(4), max: +errs[n - 1].toFixed(4), over0045Pct: +((100 * errs.filter((e) => e >= 0.045).length) / n).toFixed(1) }));
console.log('largest gaps (lit colour the scene wants -> where the snap sent it):');
[...buckets.values()].sort((x, y) => y.n * y.d - x.n * x.d).slice(0, top).forEach((k) => {
  const [to] = [...k.to.entries()].sort((x, y) => y[1] - x[1])[0];
  console.log(`  ${hex(k.r / k.n, k.g / k.n, k.b / k.n)}  ${String(k.n).padStart(5)} px  mean dE ${(k.d / k.n).toFixed(3)}  -> ${rampOf.get(to) ?? '#' + to.toString(16).padStart(6, '0')}`);
});
