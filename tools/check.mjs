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
//   overlay      the hud and the reticle never use the danger colour and telegraphs use nothing
//                else; control: a hud with one danger pixel must fail
//   walk         a random walk with every verb, played through the fight itself (buffers and
//                all), never puts the hero's feet in a solid
//   hero-frames  every drawing of every animation bakes in all 8 facings and facings differ;
//                every drawing the frame data asks for exists
//   run-motion   the legs really move between opposite strides; control: a frozen run must fail
//   sword-hand   the sword stays in the right hand from every facing; control: a mirrored
//                figure must fail
//   response     through the fight: a press changes the hero on the tick it is read; dodge has
//                the invulnerable ticks the table says; dodge cancels a quick cut's recovery
//                but not its startup; the heavy commits; the chains chain; a press made while
//                the world is frozen by a hit keeps its target; a clicked owl is hit
//   mouse        independent left/right taps; movement, keyboard and scripted controls; a click
//                made from a script carries its place; clicks in a letterbox or during a pause
//                never attack
//   click-replay a whole fight played by clicking on the nearest enemy is the same fight twice;
//                control: with every click mirrored to the far side of the hero it must differ
//   dodge-spam   mashing dodge and attack leaves the hero hittable most of the time;
//                control: with no clock on the dodge the same test must fail
//   dog          the dog tells a passer-by from an arrival (seeds 7 and 21, walked through the
//                sim): running past the landing, 41 px or more from its tip, the dog stays
//                seated and silent with its ear turned for exactly as long as it has noticed
//                you; walking up between the torches it rises, with its stir and the arrival,
//                on the tick you enter the approach; a dodge onto the approach is answered on
//                its tick; back again while it waits at the edge nothing sounds; after it has
//                sat down again it gets up with a stir and no second arrival. Control: with the
//                approach as wide as the notice (the rule before) the first pass is welcomed
//   fight        tools/fight-check.mjs passes (fairness, tokens, replay)
//   bots         a short bot run: skilled clears, no masher does, no fairness violation
//                (the full bar is `node tools/bots.mjs --seeds 200 --gate`)

import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { artIds, getArt, bakeArt } from '../src/art/index.js';
import { PALETTE, DANGER, RAMPS, snap, buildLut, lutStats, oklab } from '../src/engine/palette.js';
import { createRng, hashInts } from '../src/engine/rng.js';
import { buildRoom, validateRoom } from '../src/world/room.js';
import { bakeRoom } from '../src/world/bake.js';
import { spawnSync } from 'node:child_process';
import { feetBlocked } from '../src/game/player.js';
import { ANIMS, HERO } from '../src/art/pieces/hero/wayfarer.js';
import { VERBS, HITS, REACTIONS, FEEDBACK, validateTuning, verbTicks } from '../src/game/tuning.js';
import { WAVES } from '../src/game/fight-tuning.js';
import { createSim } from '../src/game/sim.js';
import { createInput } from '../src/engine/input.js';
import { spawnEnemy } from '../src/game/enemies.js';
import { paintHud, reticleBuf } from '../src/game/hud.js';
import { skilled, skilledTarget } from '../src/game/bots.js';
import { paintTelegraphs } from '../src/game/telegraph.js';
import { PixelBuf } from '../src/engine/pixelbuf.js';
import { frameDataMarkdown } from './framedata.mjs';
import { DOG, createDog, updateDog, dogDrawing, noticed, approaching } from '../src/game/dog.js';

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

// overlay: what is drawn over the snapped frame in exact colours
{
  const colours = (buf) => { const set = new Set(); for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3]) set.add((buf.color[i * 4] << 16) | (buf.color[i * 4 + 1] << 8) | buf.color[i * 4 + 2]); return set; };
  const hud = new PixelBuf(384, 216), bad = [];
  for (const st of [{ hp: 100, hurtFlash: 0 }, { hp: 37, hurtFlash: 9 }, { hp: 0, hurtFlash: 3 }]) { paintHud(hud, { maxHp: 100, wave: 5, waves: WAVES.length, ...st }); }
  // (the reticle is drawn in the same pass, over the same frame)
  const hudC = new Set([...colours(hud), ...colours(reticleBuf())]);
  if (!colours(reticleBuf()).size) bad.push('the reticle painted nothing');
  for (const c of hudC) { if (DANGER.includes(c)) bad.push(`the hud uses the danger colour ${c.toString(16)}`); else if (!PALETTE.includes(c)) bad.push(`the hud uses ${c.toString(16)}, which is not in the palette`); }
  const tele = new PixelBuf(384, 216);
  paintTelegraphs(tele, { x: 0, y: 0 }, [{ shape: 'circle', x: 100, y: 100, r: 30, progress: 0.5 }, { shape: 'line', x: 200, y: 100, dir: [1, 0], reach: 80, width: 20, progress: 0.9, flash: true }]);
  const teleC = colours(tele);
  if (!teleC.size) bad.push('telegraphs painted nothing');
  for (const c of teleC) if (!DANGER.includes(c)) bad.push(`a telegraph uses ${c.toString(16)}, which is not a danger tone`);
  // control: one danger pixel in the hud must be caught by the same scan
  hud.put(3, 3, { c: DANGER[3] });
  const controlCaught = [...colours(hud)].some((c) => DANGER.includes(c));
  result('overlay', !bad.length && controlCaught, !controlCaught ? 'a hud with a danger pixel passed, so this check is broken' : bad.length ? bad.slice(0, 3).join('; ') : `the hud and the reticle use ${hudC.size} palette colours and no danger tone; telegraphs use ${teleC.size} danger tones and nothing else; a danger pixel in the hud fails as it should`);
}

/** a quiet room with the fight's own rules running: every press goes through its buffers, as in play */
const quiet = (seed = 5) => createSim({ seed, room: buildRoom(seed), waves: false });
const NONE = { x: 0, y: 0 };
/** the middle of a stretch of room 5 with nothing solid for 100 px either side: where the staged scenes stand */
const OPEN = (() => {
  const room = buildRoom(5), solid = (x, y) => room.solid[y * room.w + x] === 1;
  for (let y = 190; y >= 120; y -= 2) for (let x = 110; x < room.w - 110; x += 2) {
    let clear = true;
    for (let yy = y - 14; yy <= y + 14 && clear; yy++) for (let xx = x - 100; xx <= x + 100; xx++) if (solid(xx, yy)) { clear = false; break; }
    if (clear) return { x, y };
  }
  throw new Error('check: room 5 has no open stretch to stage a scene on');
})();

// walk: random movement with every verb, through the fight
{
  const S = quiet(5), rng = createRng(99), p = S.player;
  let axis = NONE, inside = 0, moved = 0; const verbs = new Set();
  for (let t = 0; t < 6000; t++) {
    if (t % 37 === 0) { const a = rng.int(0, 8); axis = a === 8 ? NONE : { x: Math.round(Math.sin(a * Math.PI / 4) * 1000) / 1000, y: Math.round(Math.cos(a * Math.PI / 4) * 1000) / 1000 }; }
    const bx = p.x, by = p.y;
    S.step({ axis, attack: rng.chance(0.04), heavy: rng.chance(0.012), dodge: rng.chance(0.025) });
    verbs.add(p.state);
    moved += Math.hypot(p.x - bx, p.y - by);
    if (!Number.isFinite(p.x) || feetBlocked(p.x, p.y, S.solidAt)) inside++;
  }
  const want = ['dodge', 'light3', 'heavy', 'heavyChain', 'dashStrike'], missing = want.filter((v) => !verbs.has(v));
  result('walk', inside === 0 && moved > 400 && !missing.length, missing.length ? `the walk never reached: ${missing.join(', ')}` : `6000 ticks through the fight, ${Math.round(moved)} px travelled, states seen: ${[...verbs].join(' ')}; ${inside} tick(s) with any part of the feet box inside a solid`);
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
  // the frame data may only ask for drawings that exist
  for (const [name, v] of Object.entries(VERBS)) for (const [f] of v.frames) if (!(ANIMS[v.anim]?.frames > f)) problems.push(`verb ${name} asks for ${v.anim}[${f}], which is not drawn`);
  for (const [name, list] of Object.entries(REACTIONS)) for (const [f] of list) if (!(ANIMS[name]?.frames > f)) problems.push(`${name} asks for drawing ${f}, which is not drawn`);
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

// response: presses, invulnerability, cancels and chains, all through the fight
{
  const problems = [];
  const mk = () => { const S = quiet(5); S.player.place(OPEN.x - 40, OPEN.y); S.player.facing = 2; return S; };
  const tick = (S, o = {}) => S.step({ axis: NONE, ...o });
  // a press is acted on in the tick that reads it
  let S = mk(); tick(S, { attack: true });
  if (S.player.state !== 'light1' || S.player.anim().frame !== VERBS.light1.frames[0][0]) problems.push(`attack press: state ${S.player.state} after one tick`);
  S = mk(); tick(S, { heavy: true });
  if (S.player.state !== 'heavy') problems.push(`heavy press: state ${S.player.state} after one tick`);
  // A nearby bird is drawn above its feet. Clicking its body while backing away aims at the bird.
  S = mk();
  const owl = spawnEnemy(S.nextId++, 'owl', S.player.x + 9, S.player.y, createRng(8));
  owl.state = 'recover'; S.enemies.push(owl);
  const owlBody = { x: owl.x, y: owl.y - owl.z - 3 };
  tick(S, { axis: { x: -1, y: 0 }, heavy: true, heavyPoint: owlBody });
  if (S.player.facing !== 2) problems.push('right-clicking the owl while moving west missed its ground position');
  for (let i = 0; i < VERBS.heavy.startup + VERBS.heavy.active; i++) tick(S);
  if (owl.hp > 0) problems.push('the aimed heavy never hit the nearby owl');
  S = mk(); tick(S, { dodge: true });
  if (S.player.state !== 'dodge') problems.push(`dodge press: state ${S.player.state} after one tick`);
  // invulnerable ticks match the table
  let inv = 0; for (let k = 0; k < verbTicks(VERBS.dodge) + 2; k++) { if (S.player.state === 'dodge' && S.player.invulnerable) inv++; tick(S); }
  const want = VERBS.dodge.invulnerable[1] - VERBS.dodge.invulnerable[0] + 1;
  if (inv !== want) problems.push(`dodge: ${inv} invulnerable ticks, table says ${want}`);
  // dodge travels its distance
  S = mk(); const x0 = S.player.x; tick(S, { dodge: true }); for (let k = 0; k < 30; k++) tick(S);
  if (Math.abs(S.player.x - x0 - VERBS.dodge.travel) > 1.5) problems.push(`dodge travelled ${(S.player.x - x0).toFixed(1)} px, table says ${VERBS.dodge.travel}`);
  // dodge cancels a quick cut's recovery...
  S = mk(); tick(S, { attack: true }); while (S.player.t < VERBS.light1.cancel.dodge) tick(S);
  tick(S, { dodge: true });
  if (S.player.state !== 'dodge') problems.push('dodge did not cancel light1 recovery');
  // ...but not its startup (the control for the line above): pressed on tick 1, it must wait for the window
  S = mk(); tick(S, { attack: true }); tick(S, { dodge: true });
  const controlCaught = S.player.state === 'light1';
  // the heavy commits: a dodge pressed during it does nothing until it is over
  S = mk(); tick(S, { heavy: true }); let escaped = false;
  for (let k = 0; k < verbTicks(VERBS.heavy) - 2; k++) { tick(S, { dodge: k % 4 === 0 }); if (S.player.state !== 'heavy') escaped = true; }
  if (escaped) problems.push('a dodge got the hero out of the heavy');
  // the chains
  const chain = (presses) => { const T = mk(), seen = []; for (let k = 0; k < 200; k++) { tick(T, presses(T, k)); if (seen[seen.length - 1] !== T.player.state) seen.push(T.player.state); } return seen.filter((x) => VERBS[x]).join('>'); };
  const str = chain(() => ({ attack: true }));
  if (!str.startsWith('light1>light2>light3')) problems.push(`string did not chain: ${str}`);
  const hc = chain((T) => (T.player.state === 'idle' ? { attack: true } : T.player.state === 'light1' ? { heavy: true } : {}));
  if (!hc.startsWith('light1>heavyChain')) problems.push(`heavy out of a cut did not chain: ${hc}`);
  const ds = chain((T, k) => (k === 0 ? { dodge: true } : T.player.state === 'dodge' ? { attack: T.player.t === 10 } : T.player.state === 'dashStrike' ? { attack: T.player.t === 6 } : {}));
  if (!ds.startsWith('dodge>dashStrike>light2')) problems.push(`dash strike did not chain: ${ds}`);
  // a press made while the world is frozen by a hit is kept and acted on when it moves again
  S = mk(); const foe = spawnEnemy(S.nextId++, 'scorpion', S.player.x + 22, S.player.y, createRng(3)); foe.state = 'idle'; foe.age = 0; foe.cooldown = 999; S.enemies.push(foe); S.phase = 'fight';
  tick(S, { attack: true }); let guard = 0; while (S.hitstop === 0 && guard++ < 30) tick(S);
  if (S.hitstop === 0) problems.push('the staged cut never landed, so the frozen-press test proves nothing');
  else {
    const frozenAt = S.tick;
    const west = { x: S.player.x - 60, y: S.player.y - 12 };
    tick(S, { attack: true, attackPoint: west });                     // turn away from the scorpion on the next cut
    if (S.tick !== frozenAt) problems.push('the world moved during hitstop');
    let chained = false; for (let k = 0; k < 40; k++) {
      tick(S);
      if (S.player.state === 'light2' && S.player.facing === 6) chained = true;
    }
    if (!chained) problems.push('the cut buffered during hitstop did not chain toward its click');
  }
  result('response', !problems.length && controlCaught, !controlCaught ? 'a dodge cancelled a swing during startup: swings must swing' : problems.length ? problems.join('; ') : 'through the fight: presses act on the tick read; dodge is invulnerable for the table\'s ticks and travels its distance; dodge cancels recovery, never startup; the heavy commits; light>light>light, light>heavy and dodge>dash>light chain; a press during hitstop is kept');
}

// Each mouse button shares the fight entry point with the keyboard and the scripted input.
{
  const problems = [], win = new EventTarget(), canvas = new EventTarget();
  let active = true;
  canvas.focus = () => {};
  const input = createInput(win, {
    canvas, enabled: () => active,
    worldPoint: (x, y) => x < 0 ? null : { x: OPEN.x + x, y: OPEN.y + y },
  });
  const send = (target, name, props) => target.dispatchEvent(Object.assign(new Event(name, { cancelable: true }), props));
  const press = (button, x) => send(canvas, 'mousedown', { button, clientX: x, clientY: -12 });
  const key = (type, code) => send(win, type, { code });
  const sample = () => {
    input.update();
    return { axis: input.axis(), attack: input.pressed('attack'), attackPoint: input.point('attack'),
      heavy: input.pressed('heavy'), heavyPoint: input.point('heavy'), dodge: input.pressed('dodge') };
  };
  key('keydown', 'KeyA');
  const stage = () => { const s = quiet(); s.player.place(OPEN.x, OPEN.y); s.player.facing = 4; return s; };
  const read = (s) => { s.step(sample()); return [s.player.state, s.player.facing].join('/'); };
  let s = stage();
  press(0, 55);
  if (read(s) !== 'light1/2') problems.push('left mouse did not cut east while walking west');
  press(0, 50);
  const second = sample();
  if (!second.attack || second.attackPoint?.x !== OPEN.x + 50) problems.push('a second left press on the next tick was lost');
  if (sample().attack) problems.push('one click fired again without another press');
  s = stage(); press(2, 42);
  if (read(s) !== 'heavy/2') problems.push('right mouse did not cleave east');
  if (send(canvas, 'contextmenu', { clientX: 42, clientY: -12 })) problems.push('the browser menu opened on a combat click');
  s = stage(); key('keydown', 'KeyJ');
  const keyboard = sample(); s.step(keyboard);
  if (keyboard.attackPoint || s.player.state !== 'light1' || s.player.facing !== 6) problems.push('keyboard cut inherited the last click');
  key('keyup', 'KeyJ'); sample();
  s = stage(); input.script.tap('heavy');
  if (read(s) !== 'heavy/6') problems.push('scripted heavy inherited the last click');
  input.script.releaseAll(); key('keyup', 'KeyA'); sample();
  // a click made from a script is a click: it brings its place, once, and the press after it brings none
  s = stage(); input.script.click('heavy', { x: OPEN.x + 40, y: OPEN.y - 12 });
  if (read(s) !== 'heavy/2') problems.push('a scripted right click did not cleave toward its place');
  s = stage(); input.script.tap('attack');
  const after = sample(); s.step(after);
  if (after.attackPoint || after.heavyPoint) problems.push('a scripted press inherited the place of the scripted click before it');
  input.script.releaseAll(); sample();
  active = false; press(2, 42);
  if (sample().heavy) problems.push('click while paused reached combat');
  active = true; press(0, -1);
  if (sample().attack) problems.push('click in the letterbox reached combat');
  result('mouse', problems.length === 0, problems.length ? problems.join('; ') :
    'left cuts and right cleaves toward the click while moving away; consecutive taps, letterbox and pause checked; keyboard and scripted blows follow their own direction; a scripted click carries its place');
}

// click-replay: a fight aimed with the mouse can be played again. The skilled bot's moves, with
// every swing given a place to aim at as a hand on a mouse would give it: the body of the enemy
// the bot means to hit. The places are input like any other, so the same seed must give the same fight.
{
  const clicker = (mirror) => (S, mem) => {
    const inp = skilled(S, mem);
    if (!inp.attack && !inp.heavy) return inp;
    const near = skilledTarget(S)?.e;
    if (!near) return inp;
    // mirrored: the same click, put on the far side of the hero from what it was meant for
    const p = mirror ? { x: 2 * S.player.x - near.x, y: 2 * S.player.y - near.y } : { x: near.x, y: near.y - near.z };
    return { ...inp, attackPoint: inp.attack ? p : null, heavyPoint: inp.heavy ? p : null };
  };
  const play = (seed, bot) => { const S = createSim({ seed, room: buildRoom(seed) }), mem = { seed }; let n = 0; while (!S.result && n++ < 60 * 60 * 12) S.step(bot(S, mem)); return S; };
  const sum = (S) => [S.result, S.tick, S.hp, S.wave, S.stats.hits, S.stats.hurts, S.player.x.toFixed(3), S.player.y.toFixed(3)].join(' ');
  const seed = hashInts(0xc11c, 1), a = play(seed, clicker(false)), b = play(seed, clicker(false)), other = play(hashInts(0xc11c, 2), clicker(false)), wrong = play(seed, clicker(true));
  const same = sum(a) === sum(b), seedMatters = sum(a) !== sum(other), controlCaught = sum(a) !== sum(wrong) && wrong.stats.hits < a.stats.hits;
  result('click-replay', same && seedMatters && controlCaught && !a.violations.length,
    !controlCaught ? `mirroring every click changed nothing that was measured (${a.stats.hits} hits against ${wrong.stats.hits}): the clicks are not reaching the fight` : !same ? `the same clicked fight played twice differed: ${sum(a)} | ${sum(b)}` : !seedMatters ? 'two seeds gave the same clicked fight' : a.violations.length ? `fairness: ${a.violations[0]}` :
    `a fight aimed by clicking is the same twice (${a.result} at tick ${a.tick}, ${a.stats.hits} hits, wave ${a.wave}); another seed differs; with every click mirrored away it lands ${wrong.stats.hits} hits and differs, as it should`);
}

// dodge-spam: the dodge and the dash strike, mashed, must not make the hero safe
{
  const share = () => { const S = quiet(5); S.player.place(OPEN.x, OPEN.y); let inv = 0; const N = 900; for (let k = 0; k < N; k++) { S.step({ axis: k % 120 < 60 ? { x: 1, y: 0 } : { x: -1, y: 0 }, dodge: true, attack: true }); if (S.player.invulnerable) inv++; } return inv / N; };
  const real = share(), cap = (VERBS.dodge.invulnerable[1] - VERBS.dodge.invulnerable[0] + 1) / VERBS.dodge.every;
  const keep = VERBS.dodge.every; VERBS.dodge.every = 0; const control = share(); VERBS.dodge.every = keep;
  const ok = real <= cap + 0.01 && real < 0.5, controlCaught = !(control <= cap + 0.01);
  result('dodge-spam', ok && controlCaught, !controlCaught ? `with no clock on the dodge the hero was safe only ${(control * 100).toFixed(0)}% of the time, so this check is broken` : ok ? `mashing dodge and attack: safe ${(real * 100).toFixed(0)}% of ticks (the table allows ${(cap * 100).toFixed(0)}%); with no clock on the dodge it is ${(control * 100).toFixed(0)}% and fails as it should` : `mashing dodge and attack leaves the hero safe ${(real * 100).toFixed(0)}% of the time (the table allows ${(cap * 100).toFixed(0)}%)`);
}

// dog: a glance for a passer-by, the welcome for an arrival, once
{
  const R = { x: 1, y: 0 }, L = { x: -1, y: 0 }, U = { x: 0, y: -1 }, D = { x: 0, y: 1 }, O = { x: 0, y: 0 };
  /** the review's walk and what follows, through the sim; returns one record per tick */
  const walk = (seed) => {
    const room = buildRoom(seed), S = createSim({ seed, room, waves: false }), tip = room.sockets.crossing, dog = createDog(), log = [];
    const tick = (inp, phase) => { S.step(inp); const sounds = updateDog(dog, S.player, tip); log.push({ phase, state: dog.state, glance: dog.glance, drawing: dogDrawing(dog, log.length), sounds, near: noticed(S.player, tip), on: approaching(S.player, tip), e: Math.hypot((S.player.x - tip.x) / DOG.approach.rx, (S.player.y - (tip.y + DOG.approach.dy)) / DOG.approach.ry), tipDist: Math.hypot(S.player.x - tip.x, S.player.y - tip.y) }); };
    S.player.place(292, 107);
    for (let t = 1; t <= 131; t++) tick({ axis: t <= 80 ? R : L }, 'pass');            // past the landing and back to it
    for (let t = 0; t < 110; t++) tick({ axis: t < 24 ? U : O }, 'arrive');              // up between the torches, and wait there
    for (let t = 0; t < 120; t++) tick({ axis: t < 40 ? D : t < 60 ? O : t < 100 ? U : O }, 'again');   // down the path and back: it is still at the edge
    S.player.place(100, 150); for (let t = 0; t < 420; t++) tick({ axis: O }, 'gone');   // a long time away
    S.player.place(346, 107); for (let t = 0; t < 60; t++) tick({ axis: t < 24 ? U : O }, 'return');
    return log;
  };
  /** a fresh dog and a dodge north onto the approach from 20 px below it, so the dodge is under way when it gets there */
  const dodgeIn = (seed) => {
    const room = buildRoom(seed), S = createSim({ seed, room, waves: false }), tip = room.sockets.crossing, dog = createDog();
    S.player.place(tip.x, tip.y + DOG.approach.dy + DOG.approach.ry + 20); S.player.facing = 4;
    const outside = !approaching(S.player, tip); let entered = -1, answered = -1, state = '';
    for (let t = 1; t <= 30 && answered < 0; t++) { S.step({ axis: U, dodge: t === 1 }); const snd = updateDog(dog, S.player, tip); if (entered < 0 && approaching(S.player, tip)) { entered = t; state = S.player.state; } if (snd.includes('arrive')) answered = t; }
    return { entered, answered, state, outside };
  };
  const problems = [], said = [];
  for (const seed of [7, 21]) {
    const log = walk(seed), of = (ph) => log.filter((r) => r.phase === ph), pass = of('pass'), arrive = of('arrive');
    // (the walk is noticed twice: running past, and again coming back to stand below the landing)
    const nearTicks = pass.filter((r) => r.near).length, first = pass.findIndex((r) => r.near), last = pass.findIndex((r, i) => i > first && !r.near) - 1;
    if (nearTicks < 10) problems.push(`seed ${seed}: the pass is noticed on only ${nearTicks} ticks, so the glance is untested`);
    if (pass.some((r) => r.state !== 'wait' || r.sounds.length)) problems.push(`seed ${seed}: the dog got up or made a sound for a traveller who only ran past`);
    // the glance, read from its cause: the ear is turned on exactly the ticks within DOG.glance of a tick on which the traveller was noticed
    const wrong = pass.filter((r, i) => (r.glance > 0) !== pass.slice(Math.max(0, i - DOG.glance + 1), i + 1).some((q) => q.near)).length;
    if (wrong) problems.push(`seed ${seed}: on ${wrong} ticks of the pass the ear was turned without cause, or not turned with it`);
    if (pass.some((r) => r.glance > 0 && r.drawing !== 1)) problems.push(`seed ${seed}: the dog had noticed and the turned ear was not drawn`);
    const clear = Math.min(...pass.map((r) => r.e)), tipClear = Math.min(...pass.map((r) => r.tipDist));
    if (clear < 1.3) problems.push(`seed ${seed}: the pass comes within ${clear.toFixed(2)} of the approach's radius, so it does not test a passer-by`);
    const on = arrive.findIndex((r) => r.on), up = arrive.findIndex((r) => r.state === 'rise');
    if (on < 0) problems.push(`seed ${seed}: walking up between the torches never reaches the approach`);
    else if (up !== on || arrive[on].sounds.join() !== 'dogStir,arrive') problems.push(`seed ${seed}: the approach is entered ${on + 1} ticks into the turn and the dog rose at ${up + 1} with [${arrive[on].sounds}]`);
    if (!arrive.some((r) => r.state === 'edge')) problems.push(`seed ${seed}: the dog never reached the water's edge`);
    if (of('again').some((r) => r.sounds.length || r.state !== 'edge')) problems.push(`seed ${seed}: back at the landing while the dog waits at the edge, it made a sound or left`);
    if (!of('gone').some((r) => r.state === 'wait')) problems.push(`seed ${seed}: after a long time away the dog had not sat down again, so the second rise is untested`);
    const ret = of('return'), again = ret.flatMap((r) => r.sounds);
    if (again.join() !== 'dogStir') problems.push(`seed ${seed}: coming back after it sat down, the sounds were [${again}] (a stir and nothing else)`);
    const arrivals = log.flatMap((r) => r.sounds).filter((x) => x === 'arrive').length;
    if (arrivals !== 1) problems.push(`seed ${seed}: the arrival was heard ${arrivals} times`);
    const dz = dodgeIn(seed);
    if (!dz.outside || dz.state !== 'dodge' || dz.entered < 2) problems.push(`seed ${seed}: the dodge case did not start outside the approach and reach it with the dodge under way (outside ${dz.outside}, ${dz.state}, entered on tick ${dz.entered})`);
    else if (dz.answered !== dz.entered) problems.push(`seed ${seed}: a dodge reached the approach on tick ${dz.entered} and was answered on ${dz.answered}`);
    // the control: the rule before, everything on the notice circle
    const keep = { ...DOG.approach }; Object.assign(DOG.approach, { dy: DOG.notice.dy, rx: DOG.notice.r, ry: DOG.notice.r });
    const before = walk(seed).filter((r) => r.phase === 'pass'); Object.assign(DOG.approach, keep);
    if (!before.some((r) => r.sounds.includes('arrive'))) problems.push(`seed ${seed}: with the approach as wide as the notice the pass was still not welcomed, so this check proves nothing`);
    said.push(`seed ${seed}: the pass, ${tipClear.toFixed(0)} px from the tip and ${clear.toFixed(2)} of the approach's radius away at its nearest, is noticed for ticks ${first + 1} to ${last + 1} (ear turned, no sound, seated); walking up, the dog rises with its stir and the arrival on tick ${131 + on + 1}, the tick the approach is entered; a dodge begun 20 px short reaches it on the dodge's tick ${dz.entered} and is answered on that tick`);
  }
  result('dog', !problems.length, problems.length ? problems.join('; ') : `${said.join('; ')}; back while it waits at the edge nothing sounds; after it has sat down again it rises with a stir and no second arrival; with the approach as wide as the notice the pass is welcomed, as it should be`);
}

// the fight's own checks, and a short bot run (the full bar takes minutes: node tools/bots.mjs --seeds 200 --gate)
{
  const r = spawnSync(process.execPath, [join(ROOT, 'tools', 'fight-check.mjs')], { encoding: 'utf8' });
  const fails = r.stdout.split('\n').filter((l) => l.startsWith('FAIL'));
  result('fight', r.status === 0, r.status === 0 ? `${r.stdout.split('\n').filter((l) => l.startsWith('PASS')).length} fairness, token and replay checks pass, each with its control` : fails.join(' | ') || r.stderr.slice(0, 300));
  const N = Number(arg('--bots', '10'));
  const b = spawnSync(process.execPath, [join(ROOT, 'tools', 'bots.mjs'), '--seeds', String(N)], { encoding: 'utf8', maxBuffer: 1 << 24 });
  let rep = null; try { rep = JSON.parse(b.stdout.slice(0, b.stdout.lastIndexOf('}') + 1)); } catch { /* reported below */ }
  if (!rep) result('bots', false, `the bot run did not report: ${b.stderr.slice(0, 300)}`);
  else {
    const mash = Object.entries(rep).filter(([k]) => k.startsWith('masher')), best = Math.max(...mash.map(([, v]) => v.clearPct)), bad = Object.entries(rep).filter(([, v]) => v.violations || v.timeouts || !v.deterministic).map(([k]) => k);
    // ten seeds is a smoke test, with wide margins; the bar itself is measured on 200
    result('bots', rep.skilled.clearPct >= 70 && best <= 30 && !bad.length, bad.length ? `violations, stalemates or a replay that differed: ${bad.join(', ')}` : `${N} seeds: skilled clears ${rep.skilled.clearPct}% (median ${rep.skilled.medianClearSeconds} s), best masher ${best}%; no fairness violation, no stalemate, replays identical`);
  }
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall checks passed');
