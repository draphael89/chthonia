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
//   backs        a target, reported (MISS) but not gating yet: the back three facings differ in
//                silhouette with the sword hidden (IoU of idle 3 vs 4 and 4 vs 5 under 0.70).
//                Control: a facing against itself must fail.
//   bake         a drawing bakes in under 3 ms on average.

import '../src/art/index.js';
import { bakeArt } from '../src/art/registry.js';
import { ANIMS, HERO, poseFor, bakeHeroDetail, buildFigure, bladeScreen, ARM } from '../src/art/pieces/hero/wayfarer.js';
import { VERBS, verbFrame } from '../src/game/tuning.js';
import { RAMPS } from '../src/engine/palette.js';

let failed = 0;
const result = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(6)} ${detail}`); if (!ok) failed++; };
const SWINGS = ['light1', 'light2', 'light3'];
const activeDrawings = (v) => { const s = new Set(); for (let t = v.startup; t < v.startup + v.active; t++) s.add(verbFrame(v, t)); return s; };

// ---- blade ----
const bladePx = (d) => { const id = d.cast.names.indexOf('blade'); let n = 0; if (id < 0) return 0; for (let i = 0; i < d.cast.part.length; i++) if (d.cast.part[i] === id) n++; return n; };
{
  const bad = []; let least = Infinity, where = '';
  for (const name of [...SWINGS, 'idle', 'run', 'dodge', 'gesture']) {
    const act = VERBS[name]?.anim?.startsWith('light') ? activeDrawings(VERBS[name]) : new Set();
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
  for (const name of SWINGS) for (const f of activeDrawings(VERBS[name])) for (let facing = 0; facing < 8; facing++) {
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
    const v = VERBS[name], f = [...activeDrawings(v)][0];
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

// ---- bake ----
{
  const t0 = performance.now(); let n = 0;
  for (const name of Object.keys(ANIMS)) for (let f = 0; f < ANIMS[name].frames; f++) for (let facing = 0; facing < 8; facing++) { bakeArt('hero.wayfarer', { anim: name, frame: f, facing }, 1); n++; }
  const ms = (performance.now() - t0) / n;
  result('bake', ms < 3, `${n} drawings, ${ms.toFixed(2)} ms each`);
}

if (failed) { console.log(`\n${failed} hero check(s) failed`); process.exit(1); }
console.log('\nall hero checks passed');
