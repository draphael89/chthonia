// Checks on the fight, no browser. Each sets up a small scene, first proves the scene really
// produces the contact it is about (so an empty encounter can never pass), then proves the rule,
// then proves a deliberately broken version fails. Exit code 1 on any failure.
//
//   node tools/fight-check.mjs
//
//   tables     the fight tables are consistent (warning times, recoveries, wave lists)
//   lunge      a centipede's lunge hits a hero standing in its line, and only inside the ink;
//              control: with its lock moved late, the same hit is reported as unfair
//   graze      a hero the lunge passes over between two steps is still hit (swept, not sampled);
//              control: a hero one pixel outside the drawn line is not
//   dodge      a dodge timed to the strike takes no damage; controls: no dodge is hit, and a
//              dodge pressed too early has run out and is hit
//   mercy      after a hit the hero cannot be hit again for the protected ticks
//   tokens     live threats never exceed the tokens, across a full last wave; control: an
//              attack begun without a grant is flagged
//   release    an enemy killed on the last tick of its wind-up never strikes and frees its token
//   open       an enemy in recovery does not move, turn or attack, and takes the hit
//   replay     the same seed and inputs give the same fight; another seed differs
//   cover      tall stone stops a blade: a centipede behind the outcrop keeps all its health
//              from the heavy and from the quick cut, on seeds 7 and 21; one behind a low stone
//              is cut; one showing round the outcrop's edge is cut; on open ground it is cut;
//              control: with the room's cover taken away the sheltered one is cut too
//              a centipede's lunge at a hero behind the outcrop strikes and does not hurt (its
//              body stops at the stone); control: the same lunge on open ground hurts;
//              and the blocked swing's arc is not drawn across the stone: every pixel of the
//              heavy's arc that the outcrop covers is left out; control: with the outcrop not
//              marked tall, the arc is drawn across it

import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';
import { spawnEnemy, beginAttack } from '../src/game/enemies.js';
import { ENEMIES, TOKENS, WAVES, tokensFor, validateFight } from '../src/game/fight-tuning.js';
import { VERBS, HERO_STATS } from '../src/game/tuning.js';
import { createRng } from '../src/engine/rng.js';
import { bakeRoom } from '../src/world/bake.js';
import { bakeArt, getArt } from '../src/art/registry.js';
import { smearHidden } from '../src/game/player.js';
import { skilled } from './bots.mjs';

let failed = 0;
const result = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(8)} ${detail}`); };
const still = { axis: { x: 0, y: 0 } };

/** the middle of the widest stretch of the bank with nothing solid for 100 px either side and 14 px above and below */
const OPEN = (() => {
  const room = buildRoom(5), solid = (x, y) => room.solid[y * room.w + x] === 1;
  for (let y = 190; y >= 120; y -= 2) for (let x = 110; x < room.w - 110; x += 2) {
    let clear = true;
    for (let yy = y - 14; yy <= y + 14 && clear; yy++) for (let xx = x - 100; xx <= x + 100; xx++) if (solid(xx, yy)) { clear = false; break; }
    if (clear) return { x, y };
  }
  throw new Error('fight-check: room 5 has no open stretch to stage a scene on');
})();
/** an open stretch of the bank with the hero at `at` and one enemy placed `dx, dy` from them, ready to act */
function scene(kind, dx, dy, at = OPEN) {
  const S = createSim({ seed: 5, room: buildRoom(5), waves: false });
  S.player.place(at.x, at.y); S.phase = 'fight';
  const e = spawnEnemy(S.nextId++, kind, at.x + dx, at.y + dy, createRng(3));
  e.state = 'idle'; e.age = 999; e.cooldown = 0; S.enemies.push(e);
  return { S, e };
}
/** run until the enemy's strike is over (or n ticks); returns how many times the hero was hurt */
function run(S, e, n = 220, each = () => still) { let k = 0; while (k++ < n && !(e.state === 'recover' && e.t > 2)) S.step(each(S, e)); return S.stats.hurts; }

// tables
{ const p = validateFight(); result('tables', !p.length, p.length ? p.join('; ') : `${Object.keys(ENEMIES).length} enemies, ${WAVES.length} waves; every strike is at least ${TOKENS.minWarning} ticks after its lock, every recovery at least 40`); }

// lunge: hit inside the ink, fairly; a late lock is caught
{
  // close enough that the strike lands on its first live tick: the least warning the table allows
  const a = scene('centipede', -16, 0); const hurts = run(a.S, a.e);
  const lock = ENEMIES.centipede.attack.lock; ENEMIES.centipede.attack.lock = ENEMIES.centipede.attack.telegraph - TOKENS.minWarning + 4;
  const b = scene('centipede', -16, 0); const hurtsB = run(b.S, b.e); ENEMIES.centipede.attack.lock = lock;
  const controlCaught = hurtsB === 1 && b.S.violations.length > 0;
  result('lunge', hurts === 1 && !a.S.violations.length && controlCaught, hurts !== 1 ? `the scene produced ${hurts} hits, so it proves nothing` : a.S.violations.length ? a.S.violations[0] : !controlCaught ? 'a lunge that locked too late passed, so this check is broken' : 'a standing hero is hit once, inside the drawn line, after fair warning; a late lock is reported');
}

// graze: swept contact, and nothing outside the ink. The line follows the hero until it locks,
// so the hero is set down beside the locked line on the tick it locks.
{
  const half = ENEMIES.centipede.attack.width / 2, A = ENEMIES.centipede.attack;
  const beside = (off) => { const s = scene('centipede', -44, 0); const y0 = s.S.player.y; run(s.S, s.e, 220, (S, e) => { if (e.state === 'tele' && e.t === A.lock) S.player.place(S.player.x, y0 + off); return still; }); return s; };
  const inside = beside(half - 1.5), outside = beside(half + 2);
  result('graze', inside.S.stats.hurts === 1 && outside.S.stats.hurts === 0 && !inside.S.violations.length, inside.S.stats.hurts !== 1 ? `a hero ${half - 1.5} px off the locked centreline was hit ${inside.S.stats.hurts} times: the sweep misses grazes` : outside.S.stats.hurts !== 0 ? `a hero ${half + 2} px off the centreline, outside the drawn line, was hit` : `hit ${half - 1.5} px off the locked centreline (inside the line), untouched ${half + 2} px off (outside it)`);
}

// dodge: timed, absent, and too early. The hero stands 10 px in front of the centipede and
// dodges straight down its line, ending at the line's far tip: still in the ink, so only the
// invulnerable ticks can save them.
{
  const A = ENEMIES.centipede.attack;
  const along = (lead) => { const s = scene('centipede', -10, 0); s.S.player.facing = 2; run(s.S, s.e, 240, (S, e) => ({ axis: { x: 0, y: 0 }, dodge: lead !== null && e.state === 'tele' && A.telegraph - e.t === lead })); return s.S.stats.hurts; };
  const good = along(2), none = along(null), early = along(A.telegraph - A.lock - 1);
  result('dodge', good === 0 && none === 1 && early === 1, good !== 0 ? 'a dodge pressed two ticks before the strike was hit' : none !== 1 ? `the no-dodge control was hit ${none} times, so the scene proves nothing` : early !== 1 ? 'a dodge pressed as the line locked still avoided a strike 21 ticks later: its window is longer than the table says' : 'a timed dodge rides down the lunge untouched; no dodge is hit; a dodge pressed as the line locks has run out and is hit');
}

// mercy: no second hit inside the protected ticks
{
  const s = scene('centipede', -50, 0); const e2 = spawnEnemy(s.S.nextId++, 'centipede', s.S.player.x + 50, s.S.player.y, createRng(4)); e2.state = 'idle'; e2.age = 999; e2.cooldown = 0; s.S.enemies.push(e2);
  s.S.tokens.max = 2; let first = -1, second = -1;
  for (let k = 0; k < 400 && second < 0; k++) { const h = s.S.stats.hurts; s.S.step(still); if (s.S.stats.hurts > h) { if (first < 0) first = s.S.tick; else second = s.S.tick; } }
  result('mercy', first > 0 && (second < 0 || second - first >= HERO_STATS.protected), first < 0 ? 'nobody hit the hero, so the scene proves nothing' : second > 0 && second - first < HERO_STATS.protected ? `hit again ${second - first} ticks after a hit (protected: ${HERO_STATS.protected})` : `after a hit, no other landed for ${second < 0 ? 'the rest of the run' : `${second - first} ticks`} (protected: ${HERO_STATS.protected})`);
}

// tokens: the last wave against a bot, and a control that begins an attack with no grant
{
  const S = createSim({ seed: 11, room: buildRoom(11) }), mem = {};
  let most = 0; for (let k = 0; k < 60 * 60 * 5 && !S.result; k++) { S.step(skilled(S, mem)); most = Math.max(most, S.enemies.filter((e) => e.state === 'tele' || e.state === 'active').length); }
  const c = scene('centipede', -50, 0); const e2 = spawnEnemy(c.S.nextId++, 'scorpion', c.S.player.x + 30, c.S.player.y, createRng(4)); e2.state = 'idle'; e2.age = 999; c.S.enemies.push(e2);
  c.S.step(still); c.S.step(still);
  const w = { tick: c.S.tick, hero: c.S.player, tokens: c.S.tokens, emit() {} };
  for (const e of c.S.enemies) if (e.state === 'idle') beginAttack(e, w);         // two at once with one token
  c.S.step(still);
  const controlCaught = c.S.violations.length > 0;
  const cap = tokensFor(WAVES.length);
  result('tokens', most >= 2 && most <= cap && !S.violations.length && controlCaught, !controlCaught ? 'two attacks begun on one token passed, so this check is broken' : S.violations.length ? S.violations[0] : most < 2 ? `at most ${most} threat was ever live, so the run proves nothing` : `a full run reached ${most} live threats, never more than the ${cap} the last wave allows; an attack with no grant is reported`);
}

// release: killed on the last tick of the wind-up
{
  const s = scene('centipede', -50, 0); const A = ENEMIES.centipede.attack;
  let killedAt = -1;
  for (let k = 0; k < 220; k++) { if (s.e.state === 'tele' && s.e.t === A.telegraph - 1 && killedAt < 0) { s.e.hp = 0; s.e.state = 'dead'; s.e.t = 0; s.e.token = false; s.S.tokens.held.delete(s.e.id); s.e.tele = null; killedAt = s.S.tick; } s.S.step(still); }
  result('release', killedAt > 0 && s.S.stats.hurts === 0 && s.S.tokens.held.size === 0 && !s.S.violations.length, killedAt < 0 ? 'the wind-up never reached its last tick' : s.S.stats.hurts ? 'a dead enemy struck' : s.S.tokens.held.size ? 'its token was never freed' : 'killed on the last tick of its wind-up: it never strikes and its token is free');
}

// open: recovery means recovery
{
  const s = scene('scorpion', -34, 0); let moved = 0, turned = 0, sawRecover = 0, hp0 = 0;
  for (let k = 0; k < 400; k++) {
    const was = { x: s.e.x, y: s.e.y, f: s.e.facing, st: s.e.state };
    s.S.step({ axis: { x: 0, y: 0 }, dodge: s.e.state === 'tele' && ENEMIES.scorpion.attack.telegraph - s.e.t === 2 });
    if (was.st === 'recover' && s.e.state === 'recover') { sawRecover++; moved += Math.hypot(s.e.x - was.x, s.e.y - was.y); turned += s.e.facing !== was.f ? 1 : 0; if (!hp0) hp0 = s.e.hp; }
  }
  result('open', sawRecover >= 40 && moved < 0.01 && turned === 0, sawRecover < 40 ? `only ${sawRecover} ticks of recovery seen` : moved >= 0.01 ? `it moved ${moved.toFixed(1)} px while recovering` : turned ? 'it turned while recovering' : `${sawRecover} ticks of recovery: it did not move or turn`);
}

// replay
{
  const play = (seed) => { const S = createSim({ seed, room: buildRoom(seed) }), mem = {}; for (let k = 0; k < 4000 && !S.result; k++) S.step(skilled(S, mem)); return `${S.tick}:${S.hp}:${S.wave}:${S.stats.hits}:${Math.round(S.player.x * 100)}`; };
  const a = play(31), b = play(31), c = play(32);
  result('replay', a === b && a !== c, a !== b ? 'the same seed played twice differed' : a === c ? 'two seeds gave the same fight' : 'seed 31 twice: identical; seed 32: different');
}

// cover: the outcrop south-east of the fire (room.js: OX 300, OY 172) and the low stone on its east shoulder
{
  const problems = []; const said = [];
  /** one swing at a recovering centipede; returns its health after, and whether the blade met stone */
  const swing = (seed, hero, foe, press, strip = false) => {
    const room = buildRoom(seed); if (strip) room.cover.fill(0);
    const S = createSim({ seed, room, waves: false });
    S.player.place(hero[0], hero[1]); S.player.facing = 0;
    const e = spawnEnemy(S.nextId++, 'centipede', foe[0], foe[1], createRng(3)); e.state = 'recover'; e.t = 0; e.age = 999; S.enemies.push(e);
    let stone = 0; for (let k = 0; k < 46; k++) { S.step({ axis: { x: 0, y: 0 }, [press]: k === 0 }); stone += S.events.filter((x) => x.type === 'blocked').length; }
    return { hp: e.hp, stone, S };
  };
  const full = ENEMIES.centipede.hp;
  for (const seed of [7, 21]) {
    const behind = [[295, 155], [295, 185]], open = [[245, 155], [245, 185]];
    const k = swing(seed, ...behind, 'heavy'), j = swing(seed, ...behind, 'attack'), ko = swing(seed, ...open, 'heavy'), jo = swing(seed, ...open, 'attack'), control = swing(seed, ...behind, 'heavy', true);
    if (k.hp !== full || j.hp !== full) problems.push(`seed ${seed}: behind the outcrop the heavy left ${k.hp} and the cut ${j.hp} of ${full}`);
    if (k.stone !== 1) problems.push(`seed ${seed}: the blocked heavy rang on stone ${k.stone} times (should be once)`);
    if (ko.hp !== full - 34 || jo.hp !== full - 10) problems.push(`seed ${seed}: on open ground the heavy left ${ko.hp} and the cut ${jo.hp}`);
    if (control.hp === full) problems.push(`seed ${seed}: with the cover taken away the sheltered one was still untouched, so this check proves nothing`);
    // a low stone is not cover: find a spot where solid, low ground lies between hero and enemy and nothing tall does
    const room = buildRoom(seed); let low = null, edge = null;
    const free = (x, y) => !room.solid[y * room.w + x] && !room.solid[y * room.w + x + 4] && !room.solid[y * room.w + x - 4];
    for (let x = 270; x <= 340 && !low; x += 2) for (let hy = 150; hy <= 166 && !low; hy += 2) {
      const ey = hy + 26; if (!free(x, hy) || !free(x, ey)) continue;
      let lowSolid = 0, tall = 0; for (let y = hy + 4; y < ey - 7; y++) { if (room.cover[y * room.w + x]) tall++; else if (room.solid[y * room.w + x]) lowSolid++; }
      if (lowSolid >= 3 && !tall) low = [[x, hy], [x, ey]];
    }
    // showing round the edge: the path to the middle of the body is blocked, a path to its flank is not
    const probe = createSim({ seed, room, waves: false });
    for (let hx = 268; hx <= 336 && !edge; hx += 2) for (let hy = 150; hy <= 164 && !edge; hy += 2) for (let ex = hx - 16; ex <= hx + 16 && !edge; ex += 2) {
      const ey = hy + 26; if (!free(hx, hy) || !free(ex, ey)) continue;
      probe.player.place(hx, hy);
      const e = { kind: 'centipede', x: ex, y: ey };
      if (probe.coverBetween(hx, hy, ex, ey, ENEMIES.centipede.r) && !probe.sheltered(e)) edge = [[hx, hy], [ex, ey]];
    }
    if (!low) problems.push(`seed ${seed}: no low stone found between two open spots by the outcrop, so that case is untested`);
    else { const r = swing(seed, ...low, 'heavy'); if (r.hp !== full - 34) problems.push(`seed ${seed}: over a low stone at x ${low[0][0]} the heavy left ${r.hp}`); }
    if (!edge) problems.push(`seed ${seed}: no spot found where an enemy shows round the outcrop's edge, so that case is untested`);
    else { const r = swing(seed, ...edge, 'heavy'); if (r.hp !== full - 34) problems.push(`seed ${seed}: an enemy showing round the edge (hero ${edge[0]}, enemy ${edge[1]}) kept ${r.hp}`); }
    // the other way round: a centipede's lunge is swept by its body, and its body stops at the stone
    const lunge = (hero, foe) => {
      const S = createSim({ seed, room: buildRoom(seed), waves: false }); S.player.place(hero[0], hero[1]); S.phase = 'fight';
      const e = spawnEnemy(S.nextId++, 'centipede', foe[0], foe[1], createRng(3)); e.age = 999; S.enemies.push(e);
      let strikes = 0; for (let t = 0; t < 400; t++) { S.step(still); strikes += S.events.filter((x) => x.type === 'strike').length; }
      return { strikes, hurts: S.stats.hurts };
    };
    const lb = lunge(behind[0], [behind[0][0], behind[0][1] + 50]), lo = lunge(open[0], [open[0][0], open[0][1] + 50]);
    if (!lo.hurts) problems.push(`seed ${seed}: on open ground the centipede's lunge never hurt (${lo.strikes} strikes), so the lunge case proves nothing`);
    if (!lb.strikes) problems.push(`seed ${seed}: the centipede never lunged at the hero behind the outcrop, so that case is untested`);
    else if (lb.hurts) problems.push(`seed ${seed}: a centipede's lunge hurt the hero through the outcrop ${lb.hurts} times`);
    // the arc of the blocked heavy, as the game draws it: what the outcrop covers must be left out
    const props = bakeRoom(buildRoom(seed)).sprites, arc = bakeArt('hero.slash', { anim: VERBS.heavy.anim, frame: 0, facing: 0 }, 1), anchor = getArt('hero.slash').anchor;
    /** arc pixels still drawn over a cover stone standing in front of a hero at (hx, hy), with `hidden` left out; counted here on its own, not by the game's code */
    const across = (hx, hy, hidden, list) => {
      const ax = hx - anchor.x, ay = hy - anchor.y, gone = new Set(); let n = 0;
      for (let i = 0; i < hidden.length; i += 2) gone.add(hidden[i + 1] * arc.w + hidden[i]);
      for (let y = 0; y < arc.h; y++) for (let x = 0; x < arc.w; x++) {
        if (!arc.covered(x, y) || gone.has(y * arc.w + x)) continue;
        if (list.some((q) => q.tall && q.sortY > hy && q.buf.covered(ax + x - Math.round(q.x), ay + y - Math.round(q.y)))) n++;
      }
      return n;
    };
    const [bx, by] = behind[0], at = [bx - anchor.x, by - anchor.y];
    const crossing = across(bx, by, [], props), left = across(bx, by, smearHidden(arc, ...at, by, props), props);
    const plain = props.map((q) => ({ ...q, tall: false })), leftControl = across(bx, by, smearHidden(arc, ...at, by, plain), props);
    // far from any tall stone the arc is whole
    let far = null; for (let x = 120; x <= 260 && !far; x += 4) if (!props.some((q) => q.tall && q.x < x + 60 && q.x + q.buf.w > x - 60 && q.y < by + 60 && q.y + q.buf.h > by - 60)) far = x;
    if (crossing < 20) problems.push(`seed ${seed}: the heavy's arc only crosses the outcrop on ${crossing} pixels, so the drawing case is untested`);
    else if (left) problems.push(`seed ${seed}: ${left} of ${crossing} pixels of the blocked heavy's arc are still drawn across the outcrop`);
    if (leftControl !== crossing) problems.push(`seed ${seed}: with the outcrop not marked tall the arc should be drawn across it whole (${crossing} pixels), but ${leftControl} are, so this check proves nothing`);
    if (far === null) problems.push(`seed ${seed}: no spot far from tall stone found, so the whole arc is untested`);
    else if (smearHidden(arc, far - anchor.x, by - anchor.y, by, props).length) problems.push(`seed ${seed}: at x ${far}, far from any tall stone, part of the arc is left out`);
    said.push(`seed ${seed}: behind the outcrop ${k.hp} and ${j.hp} of ${full}, in the open ${ko.hp} and ${jo.hp}, all ${crossing} pixels of the arc that cross the outcrop left out, and ${lb.strikes} lunges at the hero behind it hurt ${lb.hurts} times (in the open ${lo.hurts} of ${lo.strikes})`);
  }
  result('cover', !problems.length, problems.length ? problems.join('; ') : `${said.join('; ')}; over a low stone and round the outcrop's edge the heavy lands; with the cover taken away the sheltered one is cut, and with the outcrop not marked tall the arc is drawn across it, as they should be`);
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall fight checks passed');
