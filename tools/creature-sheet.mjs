// The creatures, laid out for judging.
//
//   node tools/creature-sheet.mjs [--out DIR]
//     <name>-states.png  rows = move0, tele0, tele1, strike (last), recover0, recover1, columns =
//                   the 8 facings; albedo at 2x on dark clay, on firelit clay, then silhouettes
//     <name>-all.png  every drawing of every animation, 8 facings, at 1x on dark clay and on
//                   firelit clay, then at 2x snapped (the read the player gets)
//     <name>-wall.png  for a creature drawn against a wall (the centipede, whose lunge ends at stone): rows =
//                   strike (last), recover0, recover1 for the plain drawing and then each wall, columns =
//                   the 8 facings, at 2x snapped; a pale line marks where the wall stands
//     scale.png     the three creatures and the hero (idle, facing 0) side by side, 1x and 4x,
//                   on dark clay and on firelit clay
//     fx.png        fx.spawn's four frames and fx.shadow, at 1x and 4x
//   It also prints, per creature and facing, how much tele[1] and recover[1] differ from move[0]
//   in silhouette (share of move[0]'s area; 25% is the floor), and the slowest bake.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/art/index.js';
import { bakeArt, getArt } from '../src/art/registry.js';
import { CREATURE_ANIMS, CREATURE_SIZE, CREATURE_WALLS } from '../src/art/pieces/mictlan/creatures.js';
import { renderPreview } from '../src/art/preview.js';
import { encodePng } from './png.mjs';
import { Img } from './image.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', join(ROOT, 'out', 'sheets', 'creatures'));
const MID = 0x48372b, DARK = 0x241b17, FIRE = 0xc8854a, BG = 0x16151c;
mkdirSync(OUT, { recursive: true });

const sil = (buf) => {
  const out = new Uint8ClampedArray(buf.w * buf.h * 4);
  for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3]) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 10; out[i * 4 + 3] = 255; }
  return out;
};
const view = (buf, mode) => (mode === 'silhouette' ? sil(buf) : renderPreview(buf, mode));
const save = (img, name) => { writeFileSync(join(OUT, name), encodePng(img.w, img.h, img.rgba)); console.log(`-> ${join(OUT, name)} (${img.w}x${img.h})`); };

for (const name of Object.keys(CREATURE_ANIMS)) {
  const id = `mictlan.${name}`, S = CREATURE_SIZE[name], anims = Object.keys(CREATURE_ANIMS[name]);
  // timing: every drawing once to warm up, then timed; and none may touch its buffer's edge
  let worst = 0, total = 0, n = 0, clipped = [];
  for (const anim of anims) for (let fr = 0; fr < CREATURE_ANIMS[name][anim]; fr++) for (let f = 0; f < 8; f++) {
    const b = bakeArt(id, { facing: f, anim, frame: fr }, 1);
    let edge = 0; for (let x = 0; x < b.w; x++) edge += b.covered(x, 0) + b.covered(x, b.h - 1); for (let y = 0; y < b.h; y++) edge += b.covered(0, y) + b.covered(b.w - 1, y);
    if (edge) clipped.push(`${anim}[${fr}]@${f}`);
  }
  // against a wall: none may touch its buffer's edge either, and none may stand past the wall (2 px is the game's own allowance)
  let wallWorst = -99;
  for (const wall of CREATURE_WALLS[name] ?? []) for (const [anim, fr] of [['strike', CREATURE_ANIMS[name].strike - 1], ['recover', 0], ['recover', 1]]) for (let f = 0; f < 8; f++) {
    const b = bakeArt(id, { facing: f, anim, frame: fr, wall }, 1), a = (f * Math.PI) / 4, d = [Math.sin(a), Math.cos(a)];
    let edge = 0; for (let x = 0; x < b.w; x++) edge += b.covered(x, 0) + b.covered(x, b.h - 1); for (let y = 0; y < b.h; y++) edge += b.covered(0, y) + b.covered(b.w - 1, y);
    if (edge) clipped.push(`${anim}[${fr}]@${f} wall ${wall}`);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.covered(x, y)) wallWorst = Math.max(wallWorst, (x + 0.5 - S.ox) * d[0] + (y + 0.5 + b.heightAt(x, y) - S.oy) * d[1] - wall);
  }
  if (CREATURE_WALLS[name]) console.log(`${name}: against a wall (${CREATURE_WALLS[name].join(', ')} px), the furthest ground point under any pixel is ${wallWorst.toFixed(1)} px past it${wallWorst > 2 ? '  PAST THE WALL' : ''}`);
  if (clipped.length) console.log(`${name}: CLIPPED ${clipped.join(' ')}`);
  for (const anim of anims) for (let fr = 0; fr < CREATURE_ANIMS[name][anim]; fr++) for (let f = 0; f < 8; f++) {
    const t0 = performance.now(); bakeArt(id, { facing: f, anim, frame: fr }, 1); const dt = performance.now() - t0;
    worst = Math.max(worst, dt); total += dt; n++;
  }
  // silhouette distance from move[0], as a share of move[0]'s area: tele[1] and recover[1]
  // must each differ by at least 25% in every facing; tele[0] against tele[1] is printed too
  const silOf = (anim, fr, f) => { const b = bakeArt(id, { facing: f, anim, frame: fr }, 1), m = new Uint8Array(b.w * b.h); for (let i = 0; i < m.length; i++) m[i] = b.color[i * 4 + 3] ? 1 : 0; return m; };
  const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] !== b[i]; return d; };
  const area = (a) => a.reduce((s, v) => s + v, 0);
  const rows = { 'tele1': [], 'recover1': [], 'tele0-vs-tele1': [] };
  for (let f = 0; f < 8; f++) {
    const m0 = silOf('move', 0, f), A = area(m0), t0 = silOf('tele', 0, f), t1 = silOf('tele', 1, f), r1 = silOf('recover', 1, f);
    rows.tele1.push(diff(m0, t1) / A); rows.recover1.push(diff(m0, r1) / A); rows['tele0-vs-tele1'].push(diff(t0, t1) / A);
  }
  for (const [k, v] of Object.entries(rows)) {
    const worst = Math.min(...v), wf = v.indexOf(worst);
    console.log(`${name}: ${k.includes('-vs-') ? k : 'move0 vs ' + k} by facing ${v.map((x) => Math.round(x * 100) + '%').join(' ')}  worst ${Math.round(worst * 100)}% at facing ${wf}${k !== 'tele0-vs-tele1' && worst < 0.25 ? '  BELOW 25%' : ''}`);
  }
  console.log(`${name}: ${n} drawings, mean ${(total / n).toFixed(2)} ms, slowest ${worst.toFixed(2)} ms`);

  // the states sheet: rows move0, tele0, tele1, strike(last), recover0, recover1 across the 8
  // facings, on dark clay, then on firelit clay, then as silhouettes
  {
    const cells = [['move', 0], ['tele', 0], ['tele', 1], ['strike', CREATURE_ANIMS[name].strike - 1], ['recover', 0], ['recover', 1]];
    const sc = 2, pad = 2, cw = S.w * sc, ch = S.h * sc, blocks = [[DARK, 'albedo'], [FIRE, 'albedo'], [0xd8d4c8, 'silhouette']];
    const img = new Img(pad + 8 * (cw + pad), pad + blocks.length * cells.length * (ch + pad) + blocks.length * 6, BG);
    blocks.forEach(([ground, mode], bi) => cells.forEach(([anim, fr], r) => {
      const y = pad + (bi * cells.length + r) * (ch + pad) + bi * 6;
      for (let f = 0; f < 8; f++) {
        const buf = bakeArt(id, { facing: f, anim, frame: fr }, 1), x = pad + f * (cw + pad);
        img.fill(x, y, cw, ch, ground);
        img.blit(view(buf, mode), S.w, S.h, x, y, sc);
      }
    }));
    save(img, `${name}-states.png`);
  }
  // against a wall
  if (CREATURE_WALLS[name]) {
    const cells = [['strike', CREATURE_ANIMS[name].strike - 1], ['recover', 0], ['recover', 1]], walls = [0, ...CREATURE_WALLS[name]], sc = 2, pad = 2, cw = S.w * sc, ch = S.h * sc;
    const img = new Img(pad + 8 * (cw + pad), pad + cells.length * walls.length * (ch + pad) + cells.length * 6, BG);
    cells.forEach(([anim, fr], ci) => walls.forEach((wall, r) => {
      const y = pad + (ci * walls.length + r) * (ch + pad) + ci * 6;
      for (let f = 0; f < 8; f++) {
        const buf = bakeArt(id, { facing: f, anim, frame: fr, wall }, 1), x = pad + f * (cw + pad), a = (f * Math.PI) / 4, d = [Math.sin(a), Math.cos(a)];
        img.fill(x, y, cw, ch, MID);
        if (wall) for (let k = -12; k <= 12; k += 0.25) { const wx = Math.floor(S.ox + d[0] * (wall + 1) - d[1] * k), wy = Math.floor(S.oy + d[1] * (wall + 1) + d[0] * k); if (wx >= 0 && wy >= 0 && wx < S.w && wy < S.h) img.fill(x + wx * sc, y + wy * sc, sc, sc, 0x6f8fa8); }
        img.blit(view(buf, 'snapped'), S.w, S.h, x, y, sc);
      }
    }));
    save(img, `${name}-wall.png`);
  }
  // every drawing at 1x on both grounds, then at 2x snapped
  {
    const cells = anims.flatMap((anim) => Array.from({ length: CREATURE_ANIMS[name][anim] }, (_, fr) => ({ anim, fr })));
    const pad = 1, blocks = [[1, DARK, 'albedo'], [1, FIRE, 'albedo'], [2, MID, 'snapped']];
    let H = pad; for (const [sc] of blocks) H += cells.length * (S.h * sc + pad);
    const W = pad + 8 * (S.w * 2 + pad);
    const img = new Img(W, H, BG);
    let y = pad;
    for (const [sc, ground, mode] of blocks) for (const c of cells) {
      for (let f = 0; f < 8; f++) {
        const buf = bakeArt(id, { facing: f, anim: c.anim, frame: c.fr }, 1), x = pad + f * (S.w * sc + pad);
        img.fill(x, y, S.w * sc, S.h * sc, ground);
        img.blit(view(buf, mode), S.w, S.h, x, y, sc);
      }
      y += S.h * sc + pad;
    }
    save(img, `${name}-all.png`);
  }
}

// scale: three creatures and the hero, 1x and 4x, on both grounds
{
  const items = [['hero.wayfarer', { facing: 0, anim: 'idle', frame: 0 }], ...Object.keys(CREATURE_ANIMS).map((n) => [`mictlan.${n}`, { facing: 0, anim: 'move', frame: 0 }])];
  const bufs = items.map(([id, p]) => bakeArt(id, p, 1));
  // line every piece up on a common ground line, cropped to its own covered box
  const boxes = bufs.map((b) => { let x0 = b.w, x1 = 0, y0 = b.h, y1 = 0; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.covered(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; });
  const anchors = items.map(([id], i) => (id === 'hero.wayfarer' ? getArt(id).anchor : { x: CREATURE_SIZE[id.split('.')[1]].ox, y: CREATURE_SIZE[id.split('.')[1]].oy }));
  const above = Math.max(...boxes.map((b, i) => anchors[i].y - b.y0)), below = Math.max(...boxes.map((b, i) => b.y1 - anchors[i].y)) + 1;
  const widths = boxes.map((b) => b.x1 - b.x0 + 1), gap = 6;
  const stripW = widths.reduce((a, b) => a + b + gap, gap), stripH = above + below + 4;
  const img = new Img(stripW * 4 + stripW + 12, (stripH * 4 + 4) * 2, BG);
  [DARK, FIRE].forEach((ground, gi) => {
    for (const sc of [1, 4]) {
      const bx = sc === 1 ? 2 : stripW + 8, by = gi * (stripH * 4 + 4);
      img.fill(bx, by, stripW * sc, stripH * sc, ground);
      let x = gap;
      bufs.forEach((b, i) => {
        const bb = boxes[i], px = renderPreview(b, 'albedo'), w = widths[i], h = bb.y1 - bb.y0 + 1;
        const crop = new Uint8ClampedArray(w * h * 4);
        for (let yy = 0; yy < h; yy++) crop.set(px.subarray(((yy + bb.y0) * b.w + bb.x0) * 4, ((yy + bb.y0) * b.w + bb.x0 + w) * 4), yy * w * 4);
        img.blit(crop, w, h, bx + x * sc, by + (2 + above - (anchors[i].y - bb.y0)) * sc, sc);
        x += w + gap;
      });
    }
  });
  save(img, 'scale.png');
}

// effects
{
  const fx = [0, 1, 2, 3].map((f) => bakeArt('fx.spawn', { frame: f }, 1)).concat([bakeArt('fx.shadow', { rx: 7, ry: 3 }, 1)]);
  const cw = 30, ch = 34, img = new Img(fx.length * (cw * 5 + 4), ch * 4 + 4 + ch + 4, BG);
  fx.forEach((b, i) => {
    for (const [sc, ground, yy] of [[1, DARK, 2], [4, FIRE, ch + 4]]) {
      const x = i * (cw * 5 + 4) + (sc === 1 ? 2 : cw + 4);
      img.fill(x, yy, cw * sc, ch * sc, ground);
      img.blit(renderPreview(b, 'albedo'), b.w, b.h, x, yy, sc);
    }
  });
  save(img, 'fx.png');
}
