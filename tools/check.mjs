// Fast checks that need no browser. Exit code 1 on any failure. Every check that stands for
// something seen or felt carries a negative control: a deliberately broken version that must
// fail the same test, so a check that has stopped measuring anything fails loudly.
//
//   node tools/check.mjs [--rooms 200]
//
//   art          every piece bakes for its defaults and every variant, same bytes twice
//   palette      every palette colour survives the snap at all 16 dither positions
//   danger       the reserved danger hue is not in the scene palette, nor within reach of any
//                colour in it; control: a palette that includes it must fail
//   tuning       the frame-data table is consistent and docs/FRAMEDATA.md matches it;
//                control: a verb whose drawings don't add up must fail
//   rooms        N seeds all build playable rooms; same seed, same bytes; other seed, other room
//   walk         a random walk with swings and dodges never puts the hero's feet in a solid
//   hero-frames  every drawing of every animation bakes in all 8 facings and facings differ
//   run-motion   the legs really move between opposite strides; control: a frozen run must fail
//   sword-hand   the sword stays in the right hand from every facing; control: a mirrored
//                figure must fail
//   response     a press changes the hero on the tick it is read; dodge has the invulnerable
//                ticks the table says; dodge cancels a light's recovery but not its startup

import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artIds, getArt, bakeArt } from '../src/art/index.js';
import { PALETTE, DANGER, RAMPS, snap, buildLut, lutStats, oklab } from '../src/engine/palette.js';
import { createRng, hashInts } from '../src/engine/rng.js';
import { buildRoom, validateRoom } from '../src/world/room.js';
import { bakeRoom } from '../src/world/bake.js';
import { createPlayer } from '../src/game/player.js';
import { ANIMS, HERO } from '../src/art/pieces/hero/wayfarer.js';
import { VERBS, validateTuning, verbTicks } from '../src/game/tuning.js';
import { STEP } from '../src/engine/loop.js';
import { frameDataMarkdown } from './framedata.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROOMS = Number(arg('--rooms', '200'));
let failed = 0;
const result = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(12)} ${detail}`); };
function fnv(...arrays) {
  let h = 0x811c9dc5;
  for (const a of arrays) for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
const lab = (c) => oklab((c >> 16) & 255, (c >> 8) & 255, c & 255);
const dE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

// art
{
  const problems = [];
  for (const id of artIds()) {
    const def = getArt(id);
    for (const v of [{}, ...(def.variants ?? [])]) {
      try {
        const a = bakeArt(id, v, 3), b = bakeArt(id, v, 3);
        if (fnv(a.color, a.data, a.aux) !== fnv(b.color, b.data, b.aux)) problems.push(`${id} ${JSON.stringify(v)}: not deterministic`);
        let covered = 0, off = 0;
        for (let i = 0; i < a.w * a.h; i++) if (a.color[i * 4 + 3]) { covered++; if (!PALETTE.includes((a.color[i * 4] << 16) | (a.color[i * 4 + 1] << 8) | a.color[i * 4 + 2])) off++; }
        if (!covered) problems.push(`${id} ${JSON.stringify(v)}: paints nothing`);
        if (off) problems.push(`${id} ${JSON.stringify(v)}: ${off} pixels painted off the palette`);
      } catch (e) { problems.push(`${id} ${JSON.stringify(v)}: ${e.message}`); }
    }
  }
  result('art', !problems.length, problems.length ? problems.slice(0, 6).join('; ') : `${artIds().length} pieces bake the same twice, every pixel a palette colour`);
}

// palette
{
  const bad = [];
  for (const c of PALETTE) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    if (snap((c >> 16) & 255, (c >> 8) & 255, c & 255, x, y) !== c) { bad.push(c.toString(16).padStart(6, '0')); y = x = 4; }
  }
  const dup = PALETTE.length - new Set(PALETTE).size;
  const st = lutStats(buildLut());
  result('palette', !bad.length && !dup, bad.length ? `colours that do not survive the snap: ${bad.join(', ')}` : dup ? `${dup} duplicate colours` : `${PALETTE.length} colours stable; ${st.ditherPct}% of table cells dither`);
}

// danger hue
{
  const reach = (pal) => { let min = Infinity; for (const d of DANGER.slice(1)) for (const c of pal) min = Math.min(min, dE(d, c)); return min; };
  const real = reach(PALETTE), control = reach([...PALETTE, DANGER[3]]);
  const ok = !DANGER.some((d) => PALETTE.includes(d)) && real > 0.06;
  const controlCaught = !(control > 0.06);
  result('danger', ok && controlCaught, !controlCaught ? 'the control palette (danger hue added) passed, so this check is broken' : ok ? `nearest scene colour to any danger tone is dE ${real.toFixed(3)} away; a palette containing it fails as it should` : `a scene colour sits dE ${real.toFixed(3)} from the danger hue`);
}

// tuning
{
  const problems = validateTuning();
  const file = join(ROOT, 'docs', 'FRAMEDATA.md');
  if (!existsSync(file)) problems.push('docs/FRAMEDATA.md is missing (run node tools/framedata.mjs)');
  else if (readFileSync(file, 'utf8') !== frameDataMarkdown()) problems.push('docs/FRAMEDATA.md is stale (run node tools/framedata.mjs)');
  // control: break one verb's drawings and the same validator must object
  const keep = VERBS.light1.frames; VERBS.light1.frames = [[0, 1]];
  const controlCaught = validateTuning().length > 0; VERBS.light1.frames = keep;
  result('tuning', !problems.length && controlCaught, !controlCaught ? 'a verb with broken drawings passed validation, so this check is broken' : problems.length ? problems.join('; ') : `${Object.keys(VERBS).length} verbs consistent, table in docs matches; a broken verb fails as it should`);
}

// rooms
{
  const t0 = performance.now(), bad = [];
  for (let s = 0; s < ROOMS; s++) { const seed = hashInts(0xc0ffee, s); try { const p = validateRoom(buildRoom(seed)); if (p.length) bad.push(`${seed}: ${p.join('; ')}`); } catch (e) { bad.push(`${seed}: ${e.message}`); } }
  const sig = (seed) => { const b = bakeRoom(buildRoom(seed)); return fnv(b.layer.color, b.layer.data, b.layer.aux, b.occ.rgba, ...b.sprites.map((s) => s.buf.color)) + JSON.stringify(b.lights) + b.sprites.map((s) => `${s.art}@${s.x},${s.y}`).join('|'); };
  const a = sig(11), b = sig(11), c = sig(12);
  const ok = !bad.length && a === b && a !== c;
  result('rooms', ok, bad.length ? bad.slice(0, 4).join(' | ') : a !== b ? 'the same seed gave different rooms' : a === c ? 'different seeds gave the same room' : `${ROOMS} seeds playable (${((performance.now() - t0) / ROOMS).toFixed(1)} ms each); seed 11 twice identical, seed 12 different`);
}

// walk: random movement with swings and dodges
{
  const room = buildRoom(5), rng = createRng(99), p = createPlayer();
  const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  p.place(room.sockets.entrance.x, room.sockets.entrance.y);
  let axis = { x: 0, y: 0 }, inside = 0, moved = 0, verbs = new Set();
  for (let t = 0; t < 6000; t++) {
    if (t % 37 === 0) { const a = rng.int(0, 8); axis = a === 8 ? { x: 0, y: 0 } : { x: Math.round(Math.sin(a * Math.PI / 4) * 1000) / 1000, y: Math.round(Math.cos(a * Math.PI / 4) * 1000) / 1000 }; }
    const bx = p.x, by = p.y, attack = rng.chance(0.03), dodge = rng.chance(0.02);
    p.update(STEP, { axis, attack, dodge, consume() {} }, solidAt);
    verbs.add(p.state);
    moved += Math.hypot(p.x - bx, p.y - by);
    if (!Number.isFinite(p.x) || solidAt(Math.floor(p.x), Math.floor(p.y))) inside++;
  }
  result('walk', inside === 0 && moved > 400 && verbs.has('dodge') && verbs.has('light3'), `6000 ticks, ${Math.round(moved)} px travelled, states seen: ${[...verbs].join(' ')}; ${inside} tick(s) with feet inside a solid`);
}

// hero frames
const heroBuf = (anim, frame, facing) => bakeArt('hero.wayfarer', { anim, frame, facing }, 1);
{
  const problems = []; let n = 0;
  for (const [name, def] of Object.entries(ANIMS)) for (let f = 0; f < def.frames; f++) {
    const hs = new Set();
    for (let facing = 0; facing < 8; facing++) {
      const b = heroBuf(name, f, facing); n++;
      let covered = 0, edge = 0;
      for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.covered(x, y)) { covered++; if (x === 0 || y === 0 || x === b.w - 1 || y === b.h - 1) edge++; }
      if (covered < 120) problems.push(`${name}[${f}] facing ${facing}: only ${covered} pixels`);
      if (edge) problems.push(`${name}[${f}] facing ${facing}: clipped by its buffer (${edge} px on the edge)`);
      hs.add(fnv(b.color));
    }
    if (hs.size !== 8) problems.push(`${name}[${f}]: only ${hs.size} distinct facings`);
  }
  result('hero-frames', !problems.length, problems.length ? problems.slice(0, 6).join('; ') : `${n} drawings bake, none clipped, all 8 facings distinct in every one`);
}

// run motion: compare the lower body between opposite strides
{
  const MIN = 8;
  const lower = (b) => { const s = new Set(); for (let y = HERO.oy - 9; y <= HERO.oy + 2; y++) for (let x = 0; x < b.w; x++) if (b.covered(x, y)) s.add(y * b.w + x); return s; };
  const diff = (A, B) => { let k = 0; for (const i of A) if (!B.has(i)) k++; for (const i of B) if (!A.has(i)) k++; return k; };
  const moves = (frames) => { const z = frames.map(lower); return Math.min(diff(z[0], z[4]), diff(z[2], z[6])); };
  const stiff = []; let control = -Infinity;
  for (let facing = 0; facing < 8; facing++) {
    const m = moves(Array.from({ length: 8 }, (_, f) => heroBuf('run', f, facing)));
    if (m < MIN) stiff.push(`facing ${facing} (${m} px)`);
    const frozen = Array.from({ length: 8 }, (_, k) => { const b = heroBuf('run', 0, facing); b.put(k, 0, { c: 0xffffff, h: 1 }); return b; });
    control = Math.max(control, moves(frozen));
  }
  const controlCaught = control < MIN;
  result('run-motion', !stiff.length && controlCaught, !controlCaught ? 'the frozen-run control passed, so this check is broken' : stiff.length ? `legs barely move: ${stiff.join(', ')}` : `legs change by at least ${MIN} px between opposite strides in every facing; a frozen run fails as it should`);
}

// sword hand: the blade's pixels sit on the figure's right
{
  const blade = new Set([RAMPS.obsidian[5], RAMPS.obsidian[6]]);
  const side = (b) => { let sx = 0, n = 0; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const o = (y * b.w + x) * 4; if (b.color[o + 3] && blade.has((b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2])) { sx += x + 0.5 - HERO.ox; n++; } } return n ? sx / n : 0; };
  const wrong = []; let controlWrong = 0;
  for (const facing of [0, 1, 7, 3, 4, 5]) {
    // the figure's right is screen-left when it faces the viewer and screen-right when it faces away
    const want = -Math.cos(facing * Math.PI / 4);
    const b = heroBuf('idle', 0, facing), got = side(b);
    if (Math.sign(got) !== Math.sign(want) || Math.abs(got) < 1) wrong.push(`facing ${facing} (blade at ${got.toFixed(1)})`);
    // control: the mirror image of this drawing must fail
    if (Math.sign(-got) !== Math.sign(want)) controlWrong++;
  }
  result('sword-hand', !wrong.length && controlWrong === 6, controlWrong !== 6 ? 'a mirrored figure passed, so this check is broken' : wrong.length ? `sword on the wrong side: ${wrong.join(', ')}` : 'blade on the figure\'s right in the six facings where sides show; the mirrored figure fails as it should');
}

// response: presses, invulnerability, cancels
{
  const open = () => false, problems = [];
  const mk = () => { const p = createPlayer(); p.place(100, 100); return p; };
  const tick = (p, o = {}) => p.update(STEP, { axis: { x: 0, y: 0 }, attack: false, dodge: false, consume() {}, ...o }, open);
  // a press is acted on in the tick that reads it
  let p = mk(); tick(p, { attack: true });
  if (p.state !== 'light1' || p.anim().frame !== 0) problems.push(`attack press: state ${p.state} after one tick`);
  p = mk(); tick(p, { dodge: true });
  if (p.state !== 'dodge') problems.push(`dodge press: state ${p.state} after one tick`);
  // invulnerable ticks match the table
  let inv = 0; for (let k = 0; k < verbTicks(VERBS.dodge) + 2; k++) { if (p.state === 'dodge' && p.invulnerable) inv++; tick(p); }
  const want = VERBS.dodge.invulnerable[1] - VERBS.dodge.invulnerable[0] + 1;
  if (inv !== want) problems.push(`dodge: ${inv} invulnerable ticks, table says ${want}`);
  // dodge travels its distance
  p = mk(); p.facing = 2; tick(p, { dodge: true }); for (let k = 0; k < 30; k++) tick(p);
  if (Math.abs(p.x - 100 - VERBS.dodge.travel) > 1.5) problems.push(`dodge travelled ${(p.x - 100).toFixed(1)} px, table says ${VERBS.dodge.travel}`);
  // dodge cancels a light's recovery...
  p = mk(); tick(p, { attack: true }); while (p.t < VERBS.light1.cancel.dodge) tick(p);
  tick(p, { dodge: true });
  if (p.state !== 'dodge') problems.push('dodge did not cancel light1 recovery');
  // ...but not its startup (the control for the line above)
  p = mk(); tick(p, { attack: true }); tick(p, { dodge: true });
  const controlCaught = p.state === 'light1';
  // the string chains
  p = mk(); tick(p, { attack: true }); const seen = new Set();
  for (let k = 0; k < 120; k++) { tick(p, { attack: true }); seen.add(p.state); }
  if (!seen.has('light2') || !seen.has('light3')) problems.push(`string did not chain: saw ${[...seen].join(' ')}`);
  result('response', !problems.length && controlCaught, !controlCaught ? 'a dodge cancelled a swing during startup: swings must swing' : problems.length ? problems.join('; ') : 'presses act on the tick read; dodge is invulnerable for the table\'s ticks and travels its distance; dodge cancels recovery, never startup; the string chains');
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall checks passed');
