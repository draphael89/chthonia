// Checks on the hero's drawings that the eye keeps missing, each with a control that must fail.
//
//   node tools/hero-check.mjs
//
//   blade        every drawing shows the blade: at least 10 pixels owned by the blade on each
//                drawing of a swing in its active ticks, at least 6 on every other drawing of
//                every animation, in all 8 facings. Control: the old north-facing overhead impact (0 pixels).
//   reach        no hand is posed farther from its shoulder than the arm can reach (upper arm +
//                forearm, +5%), in any drawing. The pose's own target is measured, not the
//                clamped hand, so a bad pose cannot hide behind the solver. Control: the old
//                dodge travel drawing (twice the forearm).
//   smear        the swing's smear meets the blade: on each active drawing, in all 8 facings,
//                the brightest leading pixels lie within 2 px of the blade's tip. Control: the
//                same smear shifted 8 px must fail.
//   speckle      clean clusters: for every drawing in every facing, pixels inside the figure
//                (all 4 neighbours covered: the silhouette line steps diagonally by design)
//                whose colour matches none of their 4 neighbours. The blade, the sash and the
//                two eyes are excepted: a blade or a ribbon is a line, an eye is one pixel on
//                purpose. Zero on idle and run; the worst drawing is reported. Control: the
//                same drawing with 5 scattered pixels recoloured must fail.
//   arc          every attack lands where the game hits: on its active drawing, in every facing,
//                the blade tip's ground position (from the feet, ground px) lies inside the
//                verb's sector: within the half-angle of the facing, no nearer than 40% of the
//                reach and no further than reach + 4. Control: the tip moved 12 px outward fails.
//   hoodline     the hood never merges with something bright behind it: in every drawing and
//                facing, every hood-coloured pixel of the head has its outline outside it (no
//                4-neighbour empty), and that line is lit enough (emissive >= 0.3) that the
//                light pass adds no rim to it. Control: the same drawing with the outline row
//                over the top of the hood removed must fail.
//   windup       the heavy's coil (heavy 1) reads as a big one: its silhouette differs from the
//                nearest of idle 0 and the three lights' first drawings by at least 60 px in
//                every facing. Control: the coil against itself (0 px) must fail.
//   bigarc       the heavy's smear covers at least 1.6 times light3's in every facing. Control:
//                light3's against itself (1.0) must fail.
//   backs        a target, reported (MISS) but not gating yet: the back three facings differ in
//                silhouette with the sword hidden (IoU of idle 3 vs 4 and 4 vs 5 under 0.70).
//                Control: a facing against itself must fail.
//   gaze         the running head says where it looks and is not redrawn at every footfall:
//                steady   across the eight run drawings (west, east, north-west; sword hidden)
//                         the head's own pixels, whole-pixel moves taken out, differ from
//                         drawing 0 on at most 2 (the cowl's point may swing across the head:
//                         pixels it covers are not counted). Control: the same poses with
//                         `level` off differ on 6 or more.
//                stop     the four idle drawings keep the head on one row, and the head in idle 0
//                         is the run's, within 2 pixels.
//                opening  west and east: all the shadow in the head is one 4-connected patch of
//                         at least 4 pixels on the leading side, with a cheek of at least 2
//                         pixels whose every neighbour is shadow or cheek. Control: the strict
//                         profile (face not turned) fails.
//                no beak  the turned head reaches no further forward than the strict profile.
//                         Control: the same head with one pixel added at the front fails.
//                notch    north-west run: the pixel beyond the hood's outline, level with the
//                         hood's trailing bottom pixel, is ground. Control: the shoulder left
//                         whole fails.
//   plant        a target, reported (MISS) but not gating: heading south and north, a boot
//                that carries the weight should stay on its spot of floor, and with the default
//                stride it slides. Measured on a real run through the sim on open floor, the
//                drawing the game shows on each tick at the integer position it draws at, the
//                whole figure (coat, shadow, sword), each boot's own visible surface, the middle
//                pixel of its lowest row: the greatest distance between samples within one
//                support. What does gate: the planted stride kept behind `?stride=planted`
//                (D-46) must hold 3 px or less for both feet (2 is the floor: a drawing is held
//                up to two ticks while the body moves 1.6 px a tick), show the boot on every
//                tick of the support, and show at least 2 of its pixels on the support's last
//                drawing. Control: the default stride fails that bar.
//   bake         a drawing bakes in under 2 ms on average.

import '../src/art/index.js';
import { bakeArt } from '../src/art/registry.js';
import { ANIMS, HERO, poseFor, bakeHeroDetail, buildFigure, bladeScreen, ARM } from '../src/art/pieces/hero/wayfarer.js';
import { VERBS, verbFrame } from '../src/game/tuning.js';
import { RAMPS } from '../src/engine/palette.js';
import { frameFor, castFigure } from '../src/art/rig.js';
import { PLANTED } from '../src/art/pieces/hero/wayfarer.js';
import { MOVE } from '../src/game/tuning.js';
import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';

let failed = 0;
const result = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(6)} ${detail}`); if (!ok) failed++; };
const SWINGS = ['light1', 'light2', 'light3', 'heavy', 'dash'];
/**
 * The attacks: the drawing on screen in the active ticks, and the sector the game hits with
 * (reach from the feet in ground px, half-angle either side of the facing). The active drawing
 * comes from tuning.js where the verb is there; heavy and dash are fixed here as the game
 * indexes them (heavy 2, dash 1).
 */
const ATTACKS = { light1: { reach: 26, half: 75 }, light2: { reach: 26, half: 75 }, light3: { reach: 30, half: 35 }, dash: { reach: 28, half: 40, at: 1 }, heavy: { reach: 32, half: 110, at: 2 } };
const activeDrawings = (name) => {
  const v = VERBS[name];
  if (v?.anim === name && v.startup !== undefined && !ATTACKS[name]?.at) { const s = new Set(); for (let t = v.startup; t < v.startup + v.active; t++) s.add(verbFrame(v, t)); return s; }
  return new Set([ATTACKS[name].at]);
};

// ---- blade ----
const bladePx = (d) => { const id = d.cast.names.indexOf('blade'); let n = 0; if (id < 0) return 0; for (let i = 0; i < d.cast.part.length; i++) if (d.cast.part[i] === id) n++; return n; };
{
  const bad = []; let least = Infinity, where = '';
  for (const name of Object.keys(ANIMS)) {
    const act = SWINGS.includes(name) ? activeDrawings(name) : new Set();
    for (let f = 0; f < ANIMS[name].frames; f++) for (let facing = 0; facing < 8; facing++) {
      const n = bladePx(bakeHeroDetail({ anim: name, frame: f, facing })), floor = act.has(f) ? 10 : 6;
      if (act.has(f) && n < least) { least = n; where = `${name} f${f} F${facing}`; }
      if (n < floor) bad.push(`${name} f${f} F${facing} = ${n}${act.has(f) ? ' (active)' : ''}`);
    }
  }
  // how far a facing's correction moves the blade tip on an active drawing (rig units): the
  // contact point should stay put
  const tipOf = (q) => { const l = Math.hypot(...q.sword); return q.handR.map((x, i) => x + (q.sword[i] / l) * 15.4); };
  let moved = 0, movedAt = '';
  for (const name of SWINGS) for (const f of activeDrawings(name)) for (let facing = 0; facing < 8; facing++) {
    const a = tipOf(poseFor(name, f)), b = tipOf(poseFor(name, f, facing)), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (d > moved) { moved = d; movedAt = `${name} f${f} F${facing}`; }
  }
  // the control: the overhead impact as it was drawn before this pass, seen from behind
  const OLD = { bob: -1.4, crouch: 2.6, lean: 0.62, twist: 0.1, footL: [-1.8, 5.6, 0], footR: [2, -3.8, 0], handL: [-1.6, 6.2, 8.4], handR: [1.6, 7, 8], sword: [0.02, 0.9, -0.44], cloak: [0, -3.2], tails: [0, -0.9, 0.4], tip: [0, -4, 0.4] };
  const ctl = bladePx(bakeHeroDetail({ pose: { ...poseFor('idle', 0), ...OLD }, facing: 4 }));
  const caught = ctl < 10;
  result('blade', !bad.length && caught, !caught ? `the old north overhead shows ${ctl} blade px and passed, so this check is broken` : bad.length ? `too few blade pixels: ${bad.join(', ')}` : `every drawing shows its blade in all 8 facings; least on an active drawing ${least} px (${where}); the old north overhead shows ${ctl} and fails as it should. Largest tip shift from a facing correction on an active drawing: ${moved.toFixed(1)} units (${movedAt})`);
}

// ---- reach ----
{
  const over = []; let worst = 0, at = '';
  const reach = (pose, label) => {
    const fig = buildFigure(pose, 0);
    for (const [side, a] of Object.entries(fig.arms)) {
      const r = a.want / ARM;
      if (r > worst) { worst = r; at = `${label} ${side}`; }
      if (r > 1.05) over.push(`${label} ${side} ${(r * 100).toFixed(0)}%`);
    }
  };
  for (const [name, def] of Object.entries(ANIMS)) for (let f = 0; f < def.frames; f++) for (let facing = 0; facing < 8; facing++) reach(poseFor(name, f, facing), `${name} f${f}`);
  const OLD = { bob: -1.6, crouch: 3.2, lean: 0.95, footL: [-1.6, 4.6, 1.2], footR: [1.6, -6.4, 2.4], handL: [-3.6, 5, 8.6], handR: [4.4, -4.6, 9.4], sword: [0.36, -0.92, 0.1], cloak: [0, -4.2], tails: [0, -1, 0.16], tip: [0, -4.6, 0.6] };
  const cf = buildFigure({ ...poseFor('idle', 0), ...OLD }, 0), cr = cf.arms.right.want / ARM, caught = cr > 1.05;
  const uniq = [...new Set(over)];
  result('reach', !uniq.length && caught, !caught ? 'the old dodge arm passed, so this check is broken' : uniq.length ? `hands out of reach: ${uniq.slice(0, 8).join(', ')}${uniq.length > 8 ? ` and ${uniq.length - 8} more` : ''}` : `every hand within reach (worst ${(worst * 100).toFixed(0)}% of upper arm + forearm, ${at}); the old dodge arm at ${(cr * 100).toFixed(0)}% fails as it should`);
}

// ---- smear ----
{
  const LEAD = RAMPS.turq[7];
  const gap = (name, facing, shift = 0) => {
    const f = [...activeDrawings(name)][0];
    const tip = bladeScreen(poseFor(name, f, facing), facing)[1];
    const s = bakeArt('hero.slash', { anim: name, frame: 0, facing }, 1);
    let best = Infinity;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const o = (y * s.w + x) * 4;
      if (!s.color[o + 3] || ((s.color[o] << 16) | (s.color[o + 1] << 8) | s.color[o + 2]) !== LEAD) continue;
      best = Math.min(best, Math.hypot(x + 0.5 + shift - tip[0], y + 0.5 - tip[1]));   // the smear shares the hero's buffer and anchor
    }
    return best;
  };
  const bad = []; let worst = 0;
  for (const name of SWINGS) for (let facing = 0; facing < 8; facing++) { const g = gap(name, facing); worst = Math.max(worst, g); if (!(g <= 2)) bad.push(`${name} F${facing} ${g.toFixed(1)} px`); }
  const ctl = gap('light1', 2, 8), caught = !(ctl <= 2);
  result('smear', !bad.length && caught, !caught ? 'a smear shifted 8 px still met the tip, so this check is broken' : bad.length ? `leading edge away from the tip: ${bad.join(', ')}` : `leading edge within ${worst.toFixed(1)} px of the blade tip on every active drawing, 8 facings; shifted 8 px it is ${ctl.toFixed(1)} px away and fails as it should`);
}

// ---- speckle ----
/** isolated pixels in a bake: colour unlike all 4 neighbours, outside the blade, sash and eyes */
export function speckles(d, recolour = []) {
  const { buf, cast } = d, { w, h } = buf;
  const skip = new Set(['blade', 'tail', 'knot'].map((n) => cast.names.indexOf(n)).filter((i) => i >= 0));
  const eye = new Set((d.eyes ?? []).map(([x, y]) => y * w + x));
  const col = new Int32Array(w * h).fill(-1);
  for (let i = 0; i < w * h; i++) if (buf.color[i * 4 + 3]) col[i] = (buf.color[i * 4] << 16) | (buf.color[i * 4 + 1] << 8) | buf.color[i * 4 + 2];
  for (const [i, c] of recolour) col[i] = c;
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (col[i] < 0 || skip.has(cast.part[i]) || eye.has(i) || col[i - 1] < 0 || col[i + 1] < 0 || col[i - w] < 0 || col[i + w] < 0) continue;   // inside the figure only
    if (col[i - 1] !== col[i] && col[i + 1] !== col[i] && col[i - w] !== col[i] && col[i + w] !== col[i]) n++;
  }
  return n;
}
{
  let worst = -1, at = '', total = 0, drawings = 0; const strict = [];
  for (const name of Object.keys(ANIMS)) for (let f = 0; f < ANIMS[name].frames; f++) for (let facing = 0; facing < 8; facing++) {
    const n = speckles(bakeHeroDetail({ anim: name, frame: f, facing }));
    total += n; drawings++;
    if (n > worst) { worst = n; at = `${name} f${f} F${facing}`; }
    if ((name === 'idle' || name === 'run') && n > 0) strict.push(`${name} f${f} F${facing} = ${n}`);
  }
  // the control: a clean idle drawing with 5 scattered cloak and tunic pixels recoloured
  const d = bakeHeroDetail({ anim: 'idle', frame: 0, facing: 0 }), w = d.buf.w, picks = [];
  const inside = (i) => [i, i - 1, i + 1, i - w, i + w].every((j) => d.buf.color[j * 4 + 3]);
  for (let i = w; i < w * (d.buf.h - 1) && picks.length < 5; i++) if (inside(i) && ['cape', 'tunic', 'head'].includes(d.cast.names[d.cast.part[i]]) && picks.every(([j]) => Math.abs((j % w) - (i % w)) + Math.abs(((j / w) | 0) - ((i / w) | 0)) > 3)) picks.push([i, 0x00ff00 + picks.length]);
  const ctl = speckles(d, picks), caught = ctl >= 5;
  result('speckle', !strict.length && caught, !caught ? `5 recoloured pixels gave ${ctl} speckles, so this check is broken` : strict.length ? `isolated pixels on idle/run: ${strict.slice(0, 8).join(', ')}${strict.length > 8 ? ` and ${strict.length - 8} more` : ''}` : `no isolated pixels on idle or run; ${total} across all ${drawings} drawings, worst ${worst} (${at}); 5 recoloured pixels count ${ctl} and fail as they should`);
}

// ---- arc ----
{
  /** how far outside the sector the tip is (0 inside), its distance and angle */
  const judge = (name, facing, push = 0) => {
    const a = ATTACKS[name], t = buildFigure(poseFor(name, [...activeDrawings(name)][0], facing), facing).blade[1], F = frameFor(facing).F;
    let d = Math.hypot(t[0], t[1]); const ang = (Math.acos(Math.max(-1, Math.min(1, (t[0] * F[0] + t[1] * F[1]) / d))) * 180) / Math.PI;
    d += push;
    const out = Math.max(0, d - (a.reach + 4), a.reach * 0.4 - d) + Math.max(0, ang - a.half);
    return { out, d, ang };
  };
  const bad = [], worst = [];
  for (const name of Object.keys(ATTACKS)) {
    let w = null;
    for (let facing = 0; facing < 8; facing++) {
      const j = judge(name, facing), a = ATTACKS[name];
      // how near the edge: the smaller of the distance and angle margins, as a fraction
      const margin = Math.min((a.reach + 4 - j.d) / a.reach, (j.d - a.reach * 0.4) / a.reach, (a.half - j.ang) / a.half);
      if (!w || margin < w.margin) w = { margin, facing, ...j };
      if (j.out > 0) bad.push(`${name} F${facing} tip ${j.d.toFixed(1)} px at ${j.ang.toFixed(0)} deg`);
    }
    worst.push(`${name} ${w.d.toFixed(1)} px / ${w.ang.toFixed(0)} deg (F${w.facing}, sector ${ATTACKS[name].reach} px / ${ATTACKS[name].half} deg)`);
  }
  // the control: every tip pushed 12 px outward. The check must fail on it; the verbs it
  // catches are listed (a verb it misses lands well short of its reach)
  const caughtBy = Object.keys(ATTACKS).filter((name) => [...Array(8).keys()].some((facing) => judge(name, facing, 12).out > 0)), caught = caughtBy.length > 0;
  result('arc', !bad.length && caught, !caught ? 'tips pushed 12 px outward still landed inside, so this check is broken' : bad.length ? `tip outside the hit sector: ${bad.join(', ')}` : `every active tip inside its verb's sector in all 8 facings; worst per verb: ${worst.join('; ')}; pushed 12 px outward it fails as it should (on ${caughtBy.join(', ')})`);
}

// ---- hoodline ----
{
  const HOOD = new Set([RAMPS.bone[6], RAMPS.bone[5], RAMPS.ash[3]]);
  /** hood-coloured head pixels with an empty 4-neighbour, or an outline neighbour that will take a rim */
  const bare = (d) => {
    const b = d.buf, heads = new Set(['head', 'hood'].map((n) => d.cast.names.indexOf(n)).filter((i) => i >= 0));
    let n = 0;
    for (let y = 1; y < b.h - 1; y++) for (let x = 1; x < b.w - 1; x++) {
      const i = y * b.w + x, o = i * 4;
      if (!b.color[o + 3] || !heads.has(d.cast.part[i]) || !HOOD.has((b.color[o] << 16) | (b.color[o + 1] << 8) | b.color[o + 2])) continue;
      for (const j of [i - 1, i + 1, i - b.w, i + b.w]) if (!b.color[j * 4 + 3] || (d.cast.part[j] < 0 && b.data[j * 4 + 1] < 77)) { n++; break; }
    }
    return n;
  };
  const bad = []; let drawings = 0;
  for (const name of Object.keys(ANIMS)) for (let f = 0; f < ANIMS[name].frames; f++) for (let facing = 0; facing < 8; facing++) { drawings++; const n = bare(bakeHeroDetail({ anim: name, frame: f, facing })); if (n) bad.push(`${name} f${f} F${facing} = ${n}`); }
  // the control: idle facing 0 with the outline over the top of the hood cleared
  const d = bakeHeroDetail({ anim: 'idle', frame: 0, facing: 0 }), b = d.buf;
  for (let x = HERO.ox - 6; x <= HERO.ox + 6; x++) for (let y = 0; y < b.h; y++) if (b.covered(x, y)) { if (d.cast.part[y * b.w + x] < 0) b.clear(x, y); break; }
  const ctl = bare(d), caught = ctl > 0;
  result('hoodline', !bad.length && caught, !caught ? 'a hood with its top outline removed passed, so this check is broken' : bad.length ? `hood pixels without a dark outline outside them: ${bad.slice(0, 8).join(', ')}${bad.length > 8 ? ` and ${bad.length - 8} more` : ''}` : `every hood edge pixel has its outline (lit past the rim cut-off) in all ${drawings} drawings; with the top outline removed ${ctl} pixels are bare and it fails as it should`);
}

// ---- windup and bigarc ----
{
  const sil = (anim, frame, facing) => { const b = bakeArt('hero.wayfarer', { anim, frame, facing }, 1), s = new Set(); for (let i = 0; i < b.w * b.h; i++) if (b.color[i * 4 + 3]) s.add(i); return s; };
  const diff = (A, B) => { let n = 0; for (const k of A) if (!B.has(k)) n++; for (const k of B) if (!A.has(k)) n++; return n; };
  const area = (anim, facing) => { const b = bakeArt('hero.slash', { anim, frame: 0, facing }, 1); let n = 0; for (let i = 3; i < b.color.length; i += 4) if (b.color[i]) n++; return n; };
  const wind = [], arc = [];
  for (let facing = 0; facing < 8; facing++) {
    const h = sil('heavy', 1, facing);
    wind.push(Math.min(...[['idle', 0], ['light1', 0], ['light2', 0], ['light3', 0]].map(([a, f]) => diff(h, sil(a, f, facing)))));
    arc.push(area('heavy', facing) / area('light3', facing));
  }
  const wCtl = diff(sil('heavy', 1, 2), sil('heavy', 1, 2)), aCtl = area('light3', 2) / area('light3', 2);
  const wMin = Math.min(...wind), aMin = Math.min(...arc);
  result('windup', wMin >= 60 && !(wCtl >= 60), !(wCtl < 60) ? 'the coil against itself passed, so this check is broken' : `heavy 1 against the nearest of idle and the lights' first drawings, per facing: ${wind.join(' ')} px (least ${wMin}, F${wind.indexOf(wMin)}; target 60); against itself ${wCtl} and fails as it should`);
  result('bigarc', aMin >= 1.6 && !(aCtl >= 1.6), !(aCtl < 1.6) ? "light3's smear against itself passed, so this check is broken" : `heavy smear area over light3's, per facing: ${arc.map((r) => r.toFixed(2)).join(' ')} (least ${aMin.toFixed(2)}, F${arc.indexOf(aMin)}; target 1.6); light3 against itself ${aCtl.toFixed(2)} and fails as it should`);
}

// ---- backs ----
{
  const sil = (facing) => { const b = bakeArt('hero.wayfarer', { anim: 'idle', frame: 0, facing, noSword: true }, 1); const s = new Set(); for (let y = 0; y < HERO.oy - 1; y++) for (let x = 0; x < b.w; x++) if (b.covered(x, y)) s.add(y * b.w + x); return s; };
  const iou = (a, b) => { let i = 0; for (const k of a) if (b.has(k)) i++; return i / (a.size + b.size - i); };
  const S = [3, 4, 5].map(sil), a = iou(S[0], S[1]), b = iou(S[1], S[2]), self = iou(S[1], sil(4));
  const caught = !(self < 0.7);
  // a target, reported but not gating: the back facings are still too alike (see the report)
  if (!caught) result('backs', false, 'the self control passed, so this check is broken');
  else console.log(`${a < 0.7 && b < 0.7 ? 'PASS' : 'MISS'}  backs  idle silhouette IoU, sword hidden: 3 vs 4 ${a.toFixed(2)}, 4 vs 5 ${b.toFixed(2)} (target under 0.70); a facing against itself scores 1.00 and fails as it should`);
}

// ---- gaze ----
{
  const colOf = (b, i) => (b.color[i * 4] << 16) | (b.color[i * 4 + 1] << 8) | b.color[i * 4 + 2];
  const SHADOW = new Set([RAMPS.ash[1], RAMPS.indigo[0]]), CHEEK = RAMPS.ash[2];
  const headOf = (p) => {
    const d = bakeHeroDetail({ ...p, noSword: true }), w = d.buf.w, hid = d.cast.names.indexOf('head'), cid = d.cast.names.indexOf('hood'), px = new Map(), cowl = new Set();
    for (let i = 0; i < d.cast.part.length; i++) { if (d.cast.part[i] === hid) px.set(i, colOf(d.buf, i)); else if (d.cast.part[i] === cid) cowl.add(i); }
    return { d, w, px, cowl };
  };
  /** head pixels that differ between two drawings with whole-pixel moves taken out, not counting where the cowl's point lies over either */
  const differ = (a, b) => {
    let best = 1e9;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const off = dy * a.w + dx; let n = 0;
      for (const [i, c] of a.px) { const j = i + off; if (b.px.get(j) !== c && !b.cowl.has(j)) n++; }
      for (const [j] of b.px) if (!a.px.has(j - off) && !a.cowl.has(j - off)) n++;
      best = Math.min(best, n);
    }
    return best;
  };
  const problems = [], said = [];
  // steady, and its control
  for (const facing of [6, 2, 5]) {
    const run = (o) => Array.from({ length: 8 }, (_, f) => headOf({ anim: 'run', frame: f, facing, ...(o ? { pose: { ...poseFor('run', f, facing), ...o } } : {}) }));
    const now = run(null), loose = run({ level: false });
    const worst = Math.max(...now.map((h) => differ(now[0], h))), ctl = Math.max(...loose.map((h) => differ(loose[0], h)));
    if (worst > 2) problems.push(`facing ${facing}: the running head differs from drawing 0 on up to ${worst} pixels`);
    if (ctl < 6) problems.push(`facing ${facing}: with level off the head differs on only ${ctl} pixels, so the steady check proves nothing`);
    // the stop
    const idle = Array.from({ length: 4 }, (_, f) => headOf({ anim: 'idle', frame: f, facing })), rows = idle.map((h) => Math.min(...[...h.px.keys()].map((i) => (i / h.w) | 0)));
    if (new Set(rows).size > 1) problems.push(`facing ${facing}: the idle head changes row (${rows.join(' ')})`);
    const stop = differ(now[0], idle[0]);
    if (stop > 2) problems.push(`facing ${facing}: the head in idle differs from the run's on ${stop} pixels`);
    said.push(`facing ${facing}: run ${worst} px (level off ${ctl}), into the stop ${stop} px`);
  }
  // the opening, and that it is no beak
  const opening = (h, facing) => {
    const shadow = [...h.px].filter(([, c]) => SHADOW.has(c)).map(([i]) => i), cheek = [...h.px].filter(([, c]) => c === CHEEK).map(([i]) => i), S = new Set(shadow), Ck = new Set(cheek);
    let parts = 0; const seen = new Set();
    for (const s0 of shadow) { if (seen.has(s0)) continue; parts++; const st = [s0]; seen.add(s0); while (st.length) { const i = st.pop(); for (const j of [i - 1, i + 1, i - h.w, i + h.w]) if (S.has(j) && !seen.has(j)) { seen.add(j); st.push(j); } } }
    const loose = cheek.filter((i) => [i - 1, i + 1, i - h.w, i + h.w].some((j) => !S.has(j) && !Ck.has(j))).length;
    const mean = (l) => l.reduce((a, i) => a + (i % h.w), 0) / Math.max(1, l.length), lead = (mean(shadow) - mean([...h.px.keys()])) * (facing === 6 ? -1 : 1);
    return { shadow: shadow.length, parts, cheek: cheek.length, loose, ok: shadow.length >= 4 && parts === 1 && cheek.length >= 2 && loose === 0 && lead > 0 };
  };
  /** how far forward the head reaches from the middle of its top row (px) */
  const reach = (h, facing, extra = 0) => {
    const xs = [...h.px.keys()].map((i) => i % h.w), top = Math.min(...[...h.px.keys()].map((i) => (i / h.w) | 0)), tx = [...h.px.keys()].filter((i) => ((i / h.w) | 0) === top).map((i) => i % h.w);
    const mid = (Math.min(...tx) + Math.max(...tx)) / 2;
    return (facing === 6 ? mid - Math.min(...xs) : Math.max(...xs) - mid) + extra;
  };
  for (const facing of [6, 2]) for (const [anim, frame] of [['run', 3], ['idle', 0]]) {
    const turned = headOf({ anim, frame, facing }), plain = headOf({ anim, frame, facing, pose: { ...poseFor(anim, frame, facing), faceTurn: 0 } });
    const o = opening(turned, facing), c = opening(plain, facing);
    if (!o.ok) problems.push(`${anim} ${frame} facing ${facing}: shadow ${o.shadow} px in ${o.parts} patch(es), cheek ${o.cheek} px with ${o.loose} touching the hood`);
    if (c.ok) problems.push(`${anim} ${frame} facing ${facing}: the strict profile passed the opening check, so it proves nothing`);
    const rt = reach(turned, facing), rp = reach(plain, facing);
    if (rt > rp) problems.push(`${anim} ${frame} facing ${facing}: the turned head reaches ${rt} px forward, the strict profile ${rp}`);
    if (!(reach(turned, facing, 1) > rp)) problems.push(`${anim} ${frame} facing ${facing}: a head one pixel longer in front still passed (${rt} against ${rp}), so the beak check proves nothing`);
    if (anim === 'run') said.push(`facing ${facing}: opening ${o.shadow} px of shadow in one patch round a cheek of ${o.cheek} (strict profile: ${c.shadow} in ${c.parts}, cheek ${c.cheek}); reach ${rt} px against ${rp}`);
  }
  // the north-west notch
  {
    const open = (o) => { let n = 0; for (let f = 0; f < 8; f++) { const h = headOf({ anim: 'run', frame: f, facing: 5, ...o }); let xr = -1, yb = -1; for (const i of h.px.keys()) { const x = i % h.w, y = (i / h.w) | 0; if (x > xr || (x === xr && y > yb)) { xr = x; yb = y; } } if (!h.d.buf.covered(xr + 2, yb)) n++; } return n; };
    const cut = open({}), whole = open({ noNotch: true });
    if (cut < 8) problems.push(`north-west: ground shows between hood and shoulder in only ${cut} of 8 run drawings`);
    if (whole > 0) problems.push(`north-west: with the shoulder left whole, ground still shows in ${whole} drawings, so the notch check proves nothing`);
    said.push(`north-west: ground between hood and trailing shoulder in ${cut} of 8 run drawings (${whole} with the shoulder whole)`);
  }
  result('gaze', !problems.length, problems.length ? problems.join('; ') : said.join('; '));
}

// ---- plant ----
{
  /** each boot in a drawing: the middle pixel of the lowest row of its own visible surface, how much of it shows, and whether it carries the weight */
  const bootsOf = (d, facing) => {
    const fig = buildFigure(d.pose, facing), out = {};
    for (const side of ['legL', 'legR']) {
      const boot = fig.solids.filter((s) => s.part === side && s.kind === 'ellipsoid').pop(), alone = castFigure(HERO.w, HERO.h, HERO.ox, HERO.oy, [boot], fig.fr), id = d.cast.names.indexOf(side), px = [];
      for (let i = 0; i < alone.part.length; i++) if (alone.part[i] >= 0 && d.cast.part[i] === id && Math.abs(d.cast.depth[i] - alone.depth[i]) < 0.02) px.push([i % HERO.w, (i / HERO.w) | 0]);
      let mark = null; if (px.length) { const low = Math.max(...px.map((q) => q[1])), row = px.filter((q) => q[1] === low).map((q) => q[0]).sort((a, b) => a - b); mark = [row[row.length >> 1], low]; }
      out[side] = { mark, shown: px.length, down: (side === 'legL' ? d.pose.footL : d.pose.footR)[2] < PLANTED };
    }
    return out;
  };
  /** a run on open floor, with the default stride or the planted one */
  const run = (facing, planted) => {
    const room = buildRoom(7); room.solid.fill(0); if (room.cover) room.cover.fill(0);
    const S = createSim({ seed: 7, room, waves: false }), axis = facing === 0 ? { x: 0, y: 1 } : { x: 0, y: -1 };
    S.player.place(190, facing === 0 ? 40 : 190); S.player.planted = planted;
    const cache = new Map(), sup = { legL: [], legR: [] }, open = { legL: null, legR: null };
    for (let t = 1; t <= 64; t++) {
      S.step({ axis });
      const a = S.player.anim(); if (a.anim !== 'run') continue;
      if (!cache.has(a.frame)) cache.set(a.frame, bootsOf(bakeHeroDetail({ anim: 'run', frame: a.frame, facing, ...(planted ? { stride: 'planted' } : {}) }), facing));
      const b = cache.get(a.frame), x = Math.round(S.player.x), y = Math.round(S.player.y);
      for (const side of ['legL', 'legR']) {
        if (!b[side].down) { if (open[side] && open[side].t0 > 10) sup[side].push(open[side]); open[side] = null; continue; }
        open[side] ??= { t0: t, pts: [], ticks: 0, last: 0 };
        open[side].ticks++; open[side].last = b[side].shown; if (b[side].mark) open[side].pts.push([x - HERO.ox + b[side].mark[0], y - HERO.oy + b[side].mark[1]]);
      }
    }
    const slip = (o) => { let m = 0; for (const p of o.pts) for (const q of o.pts) m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1])); return m; };
    const of = (side) => ({ n: sup[side].length, slip: Math.max(0, ...sup[side].map(slip)), unseen: Math.max(0, ...sup[side].map((o) => o.ticks - o.pts.length)), toe: Math.min(99, ...sup[side].map((o) => o.last)) });
    return { R: of('legR'), L: of('legL') };
  };
  const problems = [], misses = [], said = [];
  for (const [name, facing] of [['south', 0], ['north', 4]]) {
    const now = run(facing, false), pl = run(facing, true);
    for (const [foot, r] of [['right', pl.R], ['left', pl.L]]) {
      if (r.n < 3) problems.push(`${name}, planted stride: only ${r.n} supports of the ${foot} foot seen, so it is untested`);
      if (r.slip > 3) problems.push(`${name}, planted stride: the ${foot} boot slides ${r.slip.toFixed(1)} px on the floor`);
      if (r.unseen > 0) problems.push(`${name}, planted stride: the ${foot} boot is hidden on ${r.unseen} tick(s) of a support`);
      if (r.toe < 2) problems.push(`${name}, planted stride: on the support's last drawing only ${r.toe} px of the ${foot} boot show`);
    }
    if (Math.min(now.R.slip, now.L.slip) <= 3) problems.push(`${name}: the default stride slid only ${now.R.slip.toFixed(1)} and ${now.L.slip.toFixed(1)} px here, so the planted stride's check proves nothing`);
    else misses.push(`${name} ${now.R.slip.toFixed(1)} and ${now.L.slip.toFixed(1)} px`);
    said.push(`${name} ${pl.R.slip.toFixed(1)} and ${pl.L.slip.toFixed(1)} px, the boot shown on every tick, ${Math.min(pl.R.toe, pl.L.toe)} px of it or more on the last drawing`);
  }
  if (problems.length) result('plant', false, problems.join('; '));
  else console.log(`MISS  plant  a planted boot slides with the default stride (target 3 px): ${misses.join('; ')}. Behind ?stride=planted, right and left: ${said.join('; ')}; that stride lost its blind test (D-46)`);
}

// ---- bake ----
{
  const t0 = performance.now(); let n = 0;
  for (const name of Object.keys(ANIMS)) for (let f = 0; f < ANIMS[name].frames; f++) for (let facing = 0; facing < 8; facing++) { bakeArt('hero.wayfarer', { anim: name, frame: f, facing }, 1); n++; }
  const ms = (performance.now() - t0) / n;
  result('bake', ms < 2, `${n} drawings, ${ms.toFixed(2)} ms each`);
}

if (failed) { console.log(`\n${failed} hero check(s) failed`); process.exit(1); }
console.log('\nall hero checks passed');
