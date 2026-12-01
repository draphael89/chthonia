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
//   replay     the same seed and inputs give the same fight, and a fight it was (the run walked
//              from the arrival to the fire, a wave rose and blows landed); another seed differs
//   cover      tall stone stops a blade: a centipede behind the outcrop keeps all its health
//              from the heavy and from the quick cut, on seeds 7 and 21; one behind a low stone
//              is cut; one showing round the outcrop's edge is cut; on open ground it is cut;
//              control: with the room's cover taken away the sheltered one is cut too
//              a scorpion's sweep goes along the ground and stops at the outcrop: the hero
//              behind it keeps 100 and the sweep still strikes; on open ground, over a low
//              stone and one pixel into the ink at the shoulder it takes 24; an owl's stoop
//              still takes the sheltered hero to 84; a row of spots across the shoulder is
//              hurt exactly where the spot is in the shape; painted, the shape leaves no danger
//              colour on any pixel the stone hides from the scorpion and agrees pixel for
//              pixel with the blade's own path test; controls: with the cover taken away the
//              sheltered hero is hurt, and with the shade taken off the shape the wedge is painted
//              after a sweep the stone caught, the scorpion stands open for its whole recovery
//              without moving or turning, then comes round the rock and does not wind up
//              again until its whole body sees the hero; holding still, that second sweep
//              takes 24; a dodge toward it four ticks before the strike and a cut on landing
//              leaves the hero whole and takes 12; on open clay the sweep still lands on
//              tick 58 and the owl's stoop on 57; control: with that response switched off a
//              second wind-up begins from behind the stone
//              and the blocked swing's arc is not drawn across the stone: every pixel of the
//              heavy's arc that the outcrop covers is left out; control: with the outcrop not
//              marked tall, the arc is drawn across it
//   path       a centipede's lunge is one straight path that ends where its body meets anything
//              solid (D-49). The review's case, a ready centipede at (318,185) and the hero at
//              (279,149) across the basalt, seeds 7 and 21: the hero keeps 100 and the animal
//              stays on its side; a hero on the attacker's side of the same rock, inside the
//              lane, takes 14, and one stepped just past the stone on the lock tick keeps 100;
//              an unobstructed charge strikes and hurts on the ticks it always did; from
//              sixteen places round every tall stone and one low one, with the hero behind it,
//              nothing is hurt across the stone; a cut after the lock that shoves the animal
//              toward stone never puts it in one; it does not go through a gap narrower than
//              itself (two blocks set 3 px apart on open clay) though its nose would fit;
//              nothing is painted past the lane's end; and,
//              in the drawing, a lunge square into tall stone leaves no pixel standing more
//              than 2 px past the stone's face on any tick of the strike or the recovery.
//              controls: with the lane put back to its whole length as it locks, the hero
//              across the rock and the heroes behind the ring's stones are hurt and the warning
//              is painted past the stone, and the body goes through the gap; with the plain
//              drawings, the head stands in the stone

import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';
import { spawnEnemy, beginAttack, laneOf, facingOf } from '../src/game/enemies.js';
import { enemyDrawing } from '../src/game/foe-drawing.js';
import { CREATURE_SIZE } from '../src/art/pieces/mictlan/creatures.js';
import { ENEMIES, TOKENS, WAVES, tokensFor, validateFight } from '../src/game/fight-tuning.js';
import { VERBS, HERO_STATS } from '../src/game/tuning.js';
import { createRng } from '../src/engine/rng.js';
import { bakeRoom } from '../src/world/bake.js';
import { bakeArt, getArt } from '../src/art/registry.js';
import { smearHidden } from '../src/game/player.js';
import { telegraphAt, paintTelegraphs } from '../src/game/telegraph.js';
import { PixelBuf } from '../src/engine/pixelbuf.js';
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
  const play = (seed) => { const S = createSim({ seed, room: buildRoom(seed) }), mem = {}; for (let k = 0; k < 4000 && !S.result; k++) S.step(skilled(S, mem)); return { S, sig: `${S.tick}:${S.hp}:${S.wave}:${S.stats.hits}:${Math.round(S.player.x * 100)}` }; };
  const A = play(31), a = A.sig, b = play(31).sig, C = play(32), c = C.sig;
  // (a descent begins away from the fire: two runs that never woke the bank would be the same and prove nothing)
  const fought = [A.S, C.S].every((S) => S.wave >= 1 && S.stats.hits > 0);
  result('replay', a === b && a !== c && fought, !fought ? `the replay never fought (waves ${A.S.wave} and ${C.S.wave}, hits ${A.S.stats.hits} and ${C.S.stats.hits}), so it proves nothing` : a !== b ? 'the same seed played twice differed' : a === c ? 'two seeds gave the same fight' : `seed 31 twice: identical (wave ${A.S.wave}, ${A.S.stats.hits} hits in 4000 ticks); seed 32: different`);
}

// cover: the outcrop south-east of the fire (room.js: OX 300, OY 172) and the low stone on its east shoulder
{
  const problems = []; const said = []; const enemySaid = [];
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
    // ---- enemies and cover (D-44): the scorpion's sweep goes along the ground, the owl's stoop comes from above
    /** one enemy, ready to act, and a hero standing still; runs until its first attack is over. `at`: move the hero there on the tick the shape locks */
    const attack = (kind, hero, foe, o = {}) => {
      const room = buildRoom(seed); if (o.strip) room.cover.fill(0);
      const S = createSim({ seed, room, waves: false }); S.player.place(hero[0], hero[1]); S.phase = 'fight';
      const e = spawnEnemy(S.nextId++, kind, foe[0], foe[1], createRng(3)); e.state = 'idle'; e.age = 999; e.cooldown = 0; S.enemies.push(e);
      let strikes = 0, T = null, hurtAt = -1;
      for (let t = 0; t < 160 && !(strikes && e.state === 'recover'); t++) {
        S.step(still); strikes += S.events.filter((x) => x.type === 'strike').length;
        if (hurtAt < 0 && S.events.some((x) => x.type === 'hurt')) hurtAt = t + 1;
        if (e.tele?.locked && !T) { T = { ...e.tele }; if (o.at) S.player.place(o.at[0], o.at[1]); }
      }
      return { hp: S.hp, strikes, T, S, room, broke: S.violations.length, hurtAt };
    };
    const sweep = ENEMIES.scorpion.attack.damage, stoop = ENEMIES.owl.attack.damage, hp0 = HERO_STATS.hp;
    const sb = attack('scorpion', ...behind), so = attack('scorpion', ...open), ob = attack('owl', behind[0], [behind[0][0], behind[0][1] - 45]), sc = attack('scorpion', ...behind, { strip: true });
    if (so.hp !== hp0 - sweep) problems.push(`seed ${seed}: on open ground the sweep left ${so.hp}, so the sweep cases prove nothing`);
    if (!sb.strikes) problems.push(`seed ${seed}: the scorpion never swept at the hero behind the outcrop, so that case is untested`);
    else if (sb.hp !== hp0) problems.push(`seed ${seed}: the sweep took the hero behind the outcrop to ${sb.hp}`);
    if (!sb.T?.shade) problems.push(`seed ${seed}: the sweep by the outcrop carries no shade`);
    if (ob.hp !== hp0 - stoop) problems.push(`seed ${seed}: the owl's stoop left the hero behind the outcrop on ${ob.hp} (it comes from above: should be ${hp0 - stoop})`);
    if (sc.hp !== hp0 - sweep) problems.push(`seed ${seed}: with the cover taken away the sweep still left the sheltered hero on ${sc.hp}, so this check proves nothing`);
    if (sb.broke + so.broke + ob.broke) problems.push(`seed ${seed}: a fairness rule was broken in the sweep cases`);
    if (low) { const r = attack('scorpion', ...low); if (r.hp !== hp0 - sweep) problems.push(`seed ${seed}: behind a low stone the sweep left ${r.hp}`); }
    if (so.hurtAt !== 58) problems.push(`seed ${seed}: on open clay the sweep hurt on tick ${so.hurtAt} (58 before the scorpion learned anything)`);
    if (ob.hurtAt !== 57) problems.push(`seed ${seed}: the owl's stoop hurt the sheltered hero on tick ${ob.hurtAt} (57)`);
    // ---- the scorpion's one response to a sweep the stone caught (D-48): the review's staging, the hero behind the outcrop
    /** `input(t)`: what the player does each tick (stands still unless given); `dull`: the response switched off, as it was before */
    const stand = (o = {}) => {
      const S = createSim({ seed, room: buildRoom(seed), waves: false }); S.player.place(behind[0][0], behind[0][1]); S.phase = 'fight';
      const e = spawnEnemy(S.nextId++, 'scorpion', behind[1][0], behind[1][1], createRng(3)); e.state = 'idle'; e.age = 999; e.cooldown = 0; S.enemies.push(e);
      const g = { teles: [], strikes: [], hurts: [], open: [], blind: 0 };
      for (let t = 1; t <= 330; t++) {
        if (o.dull) e.wary = false;
        S.step(o.input ? o.input(t) : still);
        for (const ev of S.events) { if (ev.type === 'tele') { g.teles.push(t); if (g.teles.length > 1 && !S.sight(e)) g.blind++; } if (ev.type === 'strike') g.strikes.push(t); if (ev.type === 'hurt') g.hurts.push(t); }
        if (e.state === 'recover' && g.strikes.length === 1) g.open.push(`${e.x},${e.y},${e.facing}`);
      }
      return { ...g, hp: S.hp, foe: e.hp, at: [e.x, e.y] };
    };
    const wait = stand(), dull = stand({ dull: true });
    if (wait.strikes[0] !== 57 || wait.hurts.some((t) => t < (wait.strikes[1] ?? 999))) problems.push(`seed ${seed}: the first sweep at the sheltered hero struck on tick ${wait.strikes[0]} and hurt on ${wait.hurts[0]}`);
    if (wait.open.length !== ENEMIES.scorpion.attack.recovery || new Set(wait.open).size !== 1) problems.push(`seed ${seed}: after the caught sweep the scorpion stood open for ${wait.open.length} ticks in ${new Set(wait.open).size} places or facings (its whole recovery, ${ENEMIES.scorpion.attack.recovery}, in one)`);
    if (wait.teles.length < 2) problems.push(`seed ${seed}: the scorpion never came round to sweep again, so its response is untested`);
    else {
      if (wait.blind) problems.push(`seed ${seed}: ${wait.blind} wind-up(s) after the first began with the stone still in the scorpion's line`);
      if (wait.hp !== hp0 - sweep || wait.hurts[0] !== wait.strikes[1] + 1) problems.push(`seed ${seed}: holding still, the hero is on ${wait.hp} and was hurt on tick ${wait.hurts[0]} (the second sweep struck on ${wait.strikes[1]})`);
      const press = wait.strikes[1] - 4, toward = { x: Math.sign(wait.at[0] - behind[0][0]), y: 0 };
      const dodge = stand({ input: (t) => ({ axis: t >= press && t < press + 14 ? toward : { x: 0, y: 0 }, dodge: t === press, attack: t === press + 12 }) });
      if (dodge.hp !== hp0 || dodge.foe !== ENEMIES.scorpion.hp - 12) problems.push(`seed ${seed}: a dodge toward the scorpion on tick ${press} and a cut on landing left the hero on ${dodge.hp} and the scorpion on ${dodge.foe}`);
      enemySaid.push(`seed ${seed}: after the caught sweep the scorpion stands open ${wait.open.length} ticks, comes round and winds up again on tick ${wait.teles[1]} with a clear line; holding still costs ${hp0 - wait.hp} on tick ${wait.hurts[0]}; a dodge toward it on tick ${press} and a cut on landing leaves the hero on ${dodge.hp} and the scorpion on ${dodge.foe}`);
    }
    if (dull.teles.length < 2 || !dull.blind) problems.push(`seed ${seed}: with the response switched off no second wind-up began from behind the stone, so this check proves nothing`);
    // the shoulder: a row of spots across the edge of the shade, each stood on from the lock; hurt exactly where the spot is in the shape
    let rowHurt = 0, rowSafe = 0, rowWrong = 0, rowY = -1;
    for (let y = behind[0][1] + 3; y <= behind[0][1] + 12 && !(rowHurt >= 3 && rowSafe >= 3); y++) {
      let h = 0, f = 0, w = 0;
      for (let x = behind[0][0] - 46; x <= behind[0][0]; x++) {
        if ([-4, 0, 4].some((d) => sb.room.solid[y * sb.room.w + x + d]) || Math.hypot(x - sb.T.x, y - sb.T.y) > sb.T.r) continue;
        const r = attack('scorpion', ...behind, { at: [x, y] }), inInk = telegraphAt(r.T, x, y) >= 0, hurt = r.hp < hp0;
        if (hurt !== inInk) w++; else if (hurt) h++; else f++;
      }
      if (h >= 3 && f >= 3 || w) { rowHurt = h; rowSafe = f; rowWrong = w; rowY = y; }
    }
    if (rowWrong) problems.push(`seed ${seed}: on the row y ${rowY} across the shoulder, ${rowWrong} spots were hurt outside the shape or spared inside it`);
    else if (rowHurt < 3 || rowSafe < 3) problems.push(`seed ${seed}: no row across the shoulder has both sheltered and exposed spots to stand on, so the edge is untested`);
    // painted: no danger colour where the stone hides the ground from the scorpion; the shape is the blade's own path test, pixel for pixel
    const T = sb.T, layer = new PixelBuf(sb.room.w, sb.room.h), bare = new PixelBuf(sb.room.w, sb.room.h);
    paintTelegraphs(layer, { x: 0, y: 0 }, [{ ...T, progress: 1 }], 999); paintTelegraphs(bare, { x: 0, y: 0 }, [{ ...T, shade: null, progress: 1 }], 999);
    let inWedge = 0, inArc = 0, bareWedge = 0, differ = 0, wedge = 0;
    for (let y = Math.floor(T.y - T.r); y <= Math.ceil(T.y + T.r); y++) for (let x = Math.floor(T.x - T.r); x <= Math.ceil(T.x + T.r); x++) {
      if (Math.hypot(x + 0.5 - T.x, y + 0.5 - T.y) > T.r) continue;
      const hidden = sb.room.cover[y * sb.room.w + x] === 1 || !!sb.S.coverBetween(T.x, T.y, x + 0.5, y + 0.5);
      if (hidden) wedge++;
      if (hidden === (telegraphAt(T, x + 0.5, y + 0.5) >= 0)) differ++;
      if (layer.covered(x, y)) { if (hidden) inWedge++; else inArc++; }
      if (hidden && bare.covered(x, y)) bareWedge++;
    }
    if (wedge < 200) problems.push(`seed ${seed}: the outcrop hides only ${wedge} pixels of the sweep, so the painted case is untested`);
    if (inWedge) problems.push(`seed ${seed}: ${inWedge} pixels of danger colour are painted where the stone hides the ground from the scorpion`);
    if (inArc < 300) problems.push(`seed ${seed}: only ${inArc} pixels of the exposed sweep are painted`);
    if (differ) problems.push(`seed ${seed}: the shape and the blade's path test disagree on ${differ} pixels`);
    if (!bareWedge) problems.push(`seed ${seed}: with the shade taken off the shape nothing is painted in the wedge, so the painted case proves nothing`);
    enemySaid.push(`seed ${seed}: the sweep leaves the hero behind the outcrop on ${sb.hp} and in the open on ${so.hp}, the stoop leaves the sheltered hero on ${ob.hp}; across the shoulder at y ${rowY}, ${rowHurt} spots hurt and ${rowSafe} spared, each as drawn; ${wedge} pixels sheltered, none painted (${bareWedge} painted without the shade)`);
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
    said.push(`seed ${seed}: behind the outcrop ${k.hp} and ${j.hp} of ${full}, in the open ${ko.hp} and ${jo.hp}, all ${crossing} pixels of the arc that cross the outcrop left out`);
  }
  result('cover', !problems.length, problems.length ? problems.join('; ') : `${said.join('; ')}; over a low stone and round the outcrop's edge the heavy lands; with the cover taken away the sheltered one is cut, and with the outcrop not marked tall the arc is drawn across it, as they should be. ${enemySaid.join('; ')}; with the cover taken away the sheltered hero is hurt, as it should be`);
}

// path (D-49): the centipede's lunge is one straight path that ends where its body meets anything solid
{
  const problems = [], said = [];
  const A = ENEMIES.centipede.attack, R = ENEMIES.centipede.r, hp0 = HERO_STATS.hp, bite = A.damage, size = CREATURE_SIZE.centipede;
  const solidOf = (room) => (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  /** room to stand: nothing solid within 4 px to either side or 3 above and below */
  const free = (room, x, y) => { const so = solidOf(room); for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) if (so(Math.round(x) + i, Math.round(y) + j)) return false; return true; };
  /**
   * A ready centipede and a hero. `o.through`: the control, the lane put back to its whole length as it locks.
   * `o.at(T)`: where the hero steps on the lock tick. `o.input(t, S, e)`: what the player does. `o.hold`: keep the hero on a spot.
   */
  const charge = (seed, hero, foe, o = {}) => {
    const room = buildRoom(seed); o.build?.(room);
    const S = createSim({ seed, room, waves: false }), so = solidOf(room); S.player.place(hero[0], hero[1]); S.phase = 'fight';
    if (o.facing != null) S.player.facing = o.facing;
    const e = spawnEnemy(S.nextId++, 'centipede', foe[0], foe[1], createRng(3)); e.state = 'idle'; e.age = 999; e.cooldown = 0; S.enemies.push(e);
    const g = { strike: -1, hurt: -1, T: null, inSolid: 0, off: 0, shrugged: 0, stopped: 0, gap: 0, between: 0, body: null, pinched: 0 };
    for (let t = 1; t <= (o.ticks ?? 200) && !(g.strike > 0 && e.state === 'recover' && e.t >= (o.rest ?? 3)); t++) {
      if (o.hold) S.player.place(o.hold[0], o.hold[1]);
      S.step(o.input ? o.input(t, S, e) : still);
      if (e.tele?.locked && !g.T) { if (o.through) Object.assign(e.tele, { reach: A.reach, run: A.reach, stone: false }); g.T = e.tele; const at = o.at?.(e.tele); if (at) S.player.place(at[0], at[1]); }
      for (const ev of S.events) {
        if (ev.type === 'strike') g.strike = t; if (ev.type === 'hit' && ev.shrugged) g.shrugged++; if (ev.type === 'stopped') g.stopped++;
        if (ev.type === 'hurt' && g.hurt < 0) {
          g.hurt = t; g.gap = Math.hypot(e.x - S.player.x, e.y - S.player.y); g.body = [Math.round(e.x), Math.round(e.y)];
          // anything solid on the straight line from its middle to the hero as it bit?
          for (let k = 1; k < g.gap; k++) if (so(Math.round(e.x + ((S.player.x - e.x) * k) / g.gap), Math.round(e.y + ((S.player.y - e.y) * k) / g.gap))) g.between++;
        }
      }
      if (so(Math.round(e.x), Math.round(e.y))) g.inSolid++;
      // pinched: something solid on both sides of its middle at once, as far out as the body is wide
      if (g.T && e.state === 'active' && [-1, 1].every((k) => so(Math.round(e.x - g.T.dir[1] * k * R * 0.4), Math.round(e.y + g.T.dir[0] * k * R * 0.4)))) g.pinched++;
      // (from its first tick of travel: on the tick it strikes it has not moved yet, and stands wherever a shove left it)
      if (g.T && e.state === 'active' && e.t >= 1) g.off = Math.max(g.off, Math.abs((e.x - g.T.x) * g.T.dir[1] - (e.y - g.T.y) * g.T.dir[0]));
      if (o.each && g.T && (e.state === 'active' || e.state === 'recover')) o.each(e, g.T, so);
    }
    return { ...g, hp: S.hp, at: [e.x, e.y], broke: S.violations.length, S, room, e };
  };

  // an unobstructed charge is what it always was: the first stretch of seed 5 with nothing solid within 100 px either way
  {
    const room = buildRoom(5), so = solidOf(room); let O = null;
    for (let y = 190; y >= 120 && !O; y -= 2) for (let x = 110; x < room.w - 110 && !O; x += 2) { let clear = true; for (let yy = y - 14; yy <= y + 14 && clear; yy++) for (let xx = x - 100; xx <= x + 100; xx++) if (so(xx, yy)) { clear = false; break; } if (clear) O = [x, y]; }
    if (!O) problems.push('seed 5: no open stretch found, so the unobstructed charge is untested');
    else {
      const got = [[-44, 0], [40, 0], [-30, -10]].map(([dx, dy]) => { const r = charge(5, O, [O[0] + dx, O[1] + dy]); return `${r.strike}/${r.hurt}@${r.body}${r.T.stone || r.T.reach !== A.reach ? ' cut' : ''}`; }).join(' ');
      const want = `45/49@${O[0] - 7},${O[1]} 45/49@${O[0] + 3},${O[1]} 45/48@${O[0] - 3},${O[1] - 1}`;
      if (got !== want) problems.push(`seed 5, open ground at ${O}: strike/hurt@body was ${got} (as it always was: ${want})`);
      said.push(`on open ground the charge strikes on 45 and bites on 49, 49 and 48 with its whole lane, as before`);
      // a gap narrower than the body: two blocks on that open clay, 3 px apart, the animal 32 px before them and the hero 28 px past
      const gapAt = (room) => { for (let y = O[1] - 12; y <= O[1] + 12; y++) for (let x = O[0] - 4; x <= O[0] + 4; x++) if (Math.abs(y - O[1]) >= 2) room.solid[y * room.w + x] = 1; };
      const foe = [O[0] - 36, O[1]], hero = [O[0] + 28, O[1]], gp = charge(5, hero, foe, { build: gapAt }), gpThrough = charge(5, hero, foe, { build: gapAt, through: true });
      if (gp.strike < 0) problems.push('seed 5: the centipede never struck at the hero past the gap, so the gap is untested');
      else if (gp.hp !== hp0 || gp.pinched || gp.inSolid || !gp.T.stone || gp.T.reach > 34) problems.push(`seed 5: at a 3 px gap between two blocks the lane is ${gp.T.reach} px long, the body was between the blocks on ${gp.pinched} ticks and in one on ${gp.inSolid}, and the hero past it is on ${gp.hp}`);
      if (gpThrough.hp !== hp0 - bite || !gpThrough.pinched) problems.push(`seed 5: with the lane put back whole the body was between the blocks on ${gpThrough.pinched} ticks and the hero is on ${gpThrough.hp}, so the gap proves nothing`);
      said.push(`at a 3 px gap between two blocks it stops (lane ${gp.T.reach} px) though its nose would fit (whole, it goes through and bites)`);
    }
  }

  for (const seed of [7, 21]) {
    const room = buildRoom(seed), so = solidOf(room), world = { solidAt: so, bounds: { w: room.w, h: room.h } };
    // ---- the review's case: across the basalt, on the diagonal
    const hero = [279, 149], foe = [318, 185];
    const rv = charge(seed, hero, foe), rvThrough = charge(seed, hero, foe, { through: true });
    const heroAlong = (T, p) => (p[0] - T.x) * T.dir[0] + (p[1] - T.y) * T.dir[1];
    if (rv.strike < 0) problems.push(`seed ${seed}: the centipede never struck at the hero across the basalt, so the review's case is untested`);
    else {
      if (rv.hp !== hp0) problems.push(`seed ${seed}: the hero across the basalt was taken to ${rv.hp} on tick ${rv.hurt}, the animal ${rv.gap.toFixed(0)} px away`);
      if (!rv.T.stone || rv.T.reach >= heroAlong(rv.T, hero)) problems.push(`seed ${seed}: the lane at the hero across the basalt is ${rv.T.reach} px long and the hero is ${heroAlong(rv.T, hero).toFixed(0)} px along it`);
      if (Math.hypot(rv.at[0] - (rv.T.x + rv.T.dir[0] * rv.T.run), rv.at[1] - (rv.T.y + rv.T.dir[1] * rv.T.run)) > 0.01) problems.push(`seed ${seed}: the animal came to rest at ${rv.at.map((v) => v.toFixed(1))}, not at the end of its lane`);
      if (rv.stopped !== 1) problems.push(`seed ${seed}: the animal's meeting the basalt was told ${rv.stopped} times (once: the grit comes off the stone on that tick)`);
      if (rv.inSolid || rv.off > 0.01 || rv.broke) problems.push(`seed ${seed}: across the basalt the body was in a solid on ${rv.inSolid} ticks, up to ${rv.off.toFixed(1)} px off its lane, ${rv.broke} rules broken`);
    }
    if (rvThrough.hp !== hp0 - bite) problems.push(`seed ${seed}: with the lane put back to its whole length the hero across the basalt is on ${rvThrough.hp}, so the review's case proves nothing`);

    // ---- the near face: a hero between the animal and the stone, inside the lane
    let near = null;
    for (let fy = 130; fy <= 194 && !near; fy += 2) for (let fx = 250; fx <= 360 && !near; fx += 2) {
      if (!free(room, fx, fy)) continue;
      const dx = 300 - fx, dy = 172 - fy, l = Math.hypot(dx, dy); if (l < 30) continue;
      const dir = [dx / l, dy / l], L = laneOf(fx, fy, dir, ENEMIES.centipede, world);
      if (!L.stone || L.reach < 30 || L.reach > 56 || !room.cover[Math.round(fy + dir[1] * (L.reach + 1)) * room.w + Math.round(fx + dir[0] * (L.reach + 1))]) continue;
      const h = [Math.round(fx + dir[0] * (L.reach - 5)), Math.round(fy + dir[1] * (L.reach - 5))]; if (!free(room, h[0], h[1])) continue;
      // and somewhere to stand just past the stone, still inside the lane's old length
      let past = null; for (let k = L.reach + 8; k <= A.reach - 2 && !past; k++) { const q = [Math.round(fx + dir[0] * k), Math.round(fy + dir[1] * k)]; if (free(room, q[0], q[1])) past = q; }
      if (past) near = { foe: [fx, fy], hero: h, past, reach: L.reach };
    }
    if (!near) problems.push(`seed ${seed}: no place found by the outcrop with room for a hero between the animal and the stone and a spot just past it, so the near face is untested`);
    else {
      const nf = charge(seed, near.hero, near.foe), pf = charge(seed, near.hero, near.foe, { at: () => near.past }), pfThrough = charge(seed, near.hero, near.foe, { at: () => near.past, through: true });
      if (nf.hp !== hp0 - bite || nf.broke) problems.push(`seed ${seed}: a hero at ${near.hero} on the attacker's side of the stone, ${near.reach - 5} px along a lane ${nf.T.reach} px long, is on ${nf.hp} (${nf.broke} rules broken)`);
      if (pf.hp !== hp0) problems.push(`seed ${seed}: a hero stepped to ${near.past}, just past the stone, on the lock tick was taken to ${pf.hp}`);
      if (pfThrough.hp !== hp0 - bite) problems.push(`seed ${seed}: with the lane put back to its whole length the hero just past the stone is on ${pfThrough.hp}, so that case proves nothing`);
      // painted: the warning ends where the lane does
      const paint = (T) => { const layer = new PixelBuf(room.w, room.h); paintTelegraphs(layer, { x: 0, y: 0 }, [{ ...T, progress: 1 }], 999); let inside = 0, beyond = 0; for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) if (layer.covered(x, y)) { if ((x + 0.5 - T.x) * T.dir[0] + (y + 0.5 - T.y) * T.dir[1] > nf.T.reach + 0.5) beyond++; else inside++; } return { inside, beyond }; };
      const ink = paint(nf.T), inkThrough = paint({ ...nf.T, reach: A.reach });
      if (ink.beyond || ink.inside < 100) problems.push(`seed ${seed}: the cut lane paints ${ink.inside} pixels and ${ink.beyond} past its end`);
      if (!inkThrough.beyond) problems.push(`seed ${seed}: with the lane put back to its whole length nothing is painted past the stone, so the painted case proves nothing`);
      said.push(`seed ${seed}: across the basalt the hero keeps ${rv.hp} and the lane is ${rv.T.reach} px long (whole, it takes ${hp0 - rvThrough.hp}); at ${near.hero}, between the animal and the stone, it takes ${hp0 - nf.hp}; stepped past the stone on the lock, ${hp0 - pf.hp}; the warning is ${ink.inside} pixels and none past its end (${inkThrough.beyond} when whole)`);
    }

    // ---- a ring round every tall stone and one low one: sixteen places, the hero on the far side of its middle
    const blobs = (want) => {
      const seen = new Uint8Array(room.w * room.h), out = [];
      for (let y0 = 8; y0 < room.h - 8; y0++) for (let x0 = 8; x0 < room.w - 8; x0++) {
        if (seen[y0 * room.w + x0] || !want(x0, y0)) continue;
        const stack = [[x0, y0]], px = []; seen[y0 * room.w + x0] = 1; let edge = false;
        while (stack.length) { const [x, y] = stack.pop(); px.push([x, y]); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + i, ny = y + j; if (nx < 2 || ny < 2 || nx >= room.w - 2 || ny >= room.h - 2) { edge = true; continue; } if (!seen[ny * room.w + nx] && want(nx, ny)) { seen[ny * room.w + nx] = 1; stack.push([nx, ny]); } } }
        if (edge || px.length < 24) continue;
        const cx = px.reduce((a, q) => a + q[0], 0) / px.length, cy = px.reduce((a, q) => a + q[1], 0) / px.length;
        out.push({ cx, cy, r: Math.max(...px.map((q) => Math.hypot(q[0] - cx, q[1] - cy))), n: px.length });
      }
      return out;
    };
    // (a solid's blob: the whole thing a stone stands on; tall ones are those with cover in them)
    const all = blobs((x, y) => room.solid[y * room.w + x] === 1).filter((b) => b.r <= 48);
    const isTall = (b) => { for (let y = Math.floor(b.cy - b.r); y <= b.cy + b.r; y++) for (let x = Math.floor(b.cx - b.r); x <= b.cx + b.r; x++) if (room.cover[y * room.w + x]) return true; return false; };
    const stones = [...all.filter(isTall), ...all.filter((b) => !isTall(b)).slice(0, 1)];
    let tested = 0, cut = 0, hurtAcross = 0, bad = 0, throughHurt = 0, lowTested = 0, tallTested = 0;
    for (const b of stones) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, u = [Math.cos(a), Math.sin(a)], f = [Math.round(b.cx + u[0] * (b.r + 24)), Math.round(b.cy + u[1] * (b.r + 24))], h = [Math.round(b.cx - u[0] * (b.r + 12)), Math.round(b.cy - u[1] * (b.r + 12))];
      if (!free(room, f[0], f[1]) || !free(room, h[0], h[1])) continue;
      const r = charge(seed, h, f); if (r.strike < 0) continue;
      tested++; if (isTall(b)) tallTested++; else lowTested++; if (r.T.stone) cut++;
      if (r.hurt > 0 && (r.between || r.gap > 20)) hurtAcross++;
      if (r.inSolid || r.off > 0.01 || r.broke) bad++;
      // the control: the same charge with its lane whole goes through the stone and bites the hero the cut lane spared
      const t = charge(seed, h, f, { through: true }); if (t.hp < hp0 && r.hp === hp0) throughHurt++;
    }
    if (tested < 12 || !lowTested || tallTested < 6) problems.push(`seed ${seed}: only ${tested} places round ${stones.length} stones could be stood on (${tallTested} by tall ones, ${lowTested} by a low one), so the ring is untested`);
    if (hurtAcross) problems.push(`seed ${seed}: from ${hurtAcross} of ${tested} places round the stones the hero was bitten with something solid between them, or from more than 20 px`);
    if (bad) problems.push(`seed ${seed}: from ${bad} of ${tested} places the body was in a solid, off its lane, or a rule was broken`);
    if (!throughHurt) problems.push(`seed ${seed}: with the lanes put back to their whole length no hero behind a stone was bitten, so the ring proves nothing`);

    // ---- a cut after the lock shoves the body: toward stone, it is never put in one
    let shoved = null;
    for (let fy = 70; fy <= 190 && !shoved; fy += 4) for (let fx = 40; fx <= room.w - 40 && !shoved; fx += 4) {
      if (!free(room, fx, fy)) continue;
      for (let k = 0; k < 16 && !shoved; k++) {
        // p: the way the cut pushes, from the hero through the animal, with stone 3 to 8 px behind it
        const a = (k / 16) * Math.PI * 2, p = [Math.cos(a), Math.sin(a)], h = [Math.round(fx - p[0] * 22), Math.round(fy - p[1] * 22)];
        let stone = false; for (let d = 3; d <= 8; d++) if (so(Math.round(fx + p[0] * d), Math.round(fy + p[1] * d))) stone = true;
        if (!stone || !free(room, h[0], h[1])) continue;
        const r = charge(seed, h, [fx, fy], { facing: facingOf(p[0], p[1]), input: (t, S, e) => ({ axis: { x: 0, y: 0 }, attack: e.state === 'tele' && e.t === A.lock + 2 }) });
        if (r.shrugged) shoved = { h, f: [fx, fy], r };
      }
    }
    if (!shoved) problems.push(`seed ${seed}: no place found from which a cut after the lock shoves the animal toward stone, so that case is untested`);
    else if (shoved.r.inSolid || shoved.r.off > 0.01 || shoved.r.broke || shoved.r.hp !== hp0 - bite) problems.push(`seed ${seed}: cut from ${shoved.h} after its lock, the animal at ${shoved.f} was in a solid on ${shoved.r.inSolid} ticks and up to ${shoved.r.off.toFixed(1)} px off its lane; ${shoved.r.broke} rules broken; the hero in its lane is on ${shoved.r.hp}`);

    // ---- where the head stops, in the drawing: square into tall stone, each facing that has such a stone
    const bufs = new Map(), bufOf = (kind, anim, frame, facing, wall = 0) => { const key = `${anim}:${frame}:${facing}:${wall}`; let buf = bufs.get(key); if (!buf) { buf = bakeArt('mictlan.centipede', { anim, frame, facing, wall }, 1); bufs.set(key, buf); } return buf; };
    let faces = 0, worst = -99, worstPlain = 99, where = '', held = 0, lay = 0;
    for (let f = 0; f < 8; f++) {
      const a = (f * Math.PI) / 4, d = [Math.sin(a), Math.cos(a)]; let from = null;
      for (let y = 60; y < room.h - 12 && !from; y += 2) for (let x = 24; x < room.w - 24 && !from; x += 2) {
        if (!free(room, x, y)) continue;
        let face = -1; for (let k = 1; k <= 56; k++) { const px = Math.round(x + d[0] * k), py = Math.round(y + d[1] * k); if (so(px, py)) { face = room.cover[py * room.w + px] ? k : -1; break; } }
        if (face < 20 || face > 50) continue;
        if ([-4, 4].every((side) => { for (let k = face - 3; k <= face + 3; k++) if (so(Math.round(x + d[0] * k - d[1] * side), Math.round(y + d[1] * k + d[0] * side))) return true; return false; })) from = [x, y];
      }
      if (!from) continue;
      faces++;
      let past = -99, pastPlain = -99;
      const each = (e, T, so2) => {
        let face = 0; while (face < 120 && !so2(Math.round(T.x + T.dir[0] * (face + 1)), Math.round(T.y + T.dir[1] * (face + 1)))) face++;
        const reach = (anim, frame, wall) => { const buf = bufOf('centipede', anim, frame, e.facing, wall), x0 = Math.round(e.x) - size.ox, y0 = Math.round(e.y) - size.oy; let m = -99; for (let v = 0; v < buf.h; v++) for (let w = 0; w < buf.w; w++) if (buf.covered(w, v)) m = Math.max(m, (x0 + w + 0.5 - T.x) * T.dir[0] + (y0 + v + 0.5 + buf.heightAt(w, v) - T.y) * T.dir[1] - face); return m; };
        const [anim, frame, wall] = enemyDrawing(e, bufOf), [pa, pf] = enemyDrawing(e);
        const got = reach(anim, frame, wall); if (got > past) { past = got; if (got > worst) where = `seed ${seed} facing ${f} from ${from}, ${e.state} tick ${e.t}, ${anim}[${frame}] wall ${wall}`; }
        pastPlain = Math.max(pastPlain, reach(pa, pf, 0));
        if (e.state === 'recover' && e.t < 8 && anim === 'strike' && wall > 0) held++;
        if (e.state === 'recover' && e.t >= 8 && anim === 'recover' && wall > 0) lay++;
      };
      const hold = [from[0] + d[0] * 60, from[1] + d[1] * 60];
      charge(seed, hold, from, { hold, each, rest: A.recovery - 1, ticks: 240 });
      worst = Math.max(worst, past); worstPlain = Math.min(worstPlain, pastPlain);
    }
    if (faces < 5) problems.push(`seed ${seed}: tall stone to lunge square into was found for only ${faces} of the 8 facings, so the drawing is untested`);
    else {
      if (worst > 2) problems.push(`seed ${seed}: a pixel of the animal stands ${worst.toFixed(1)} px past the stone's face (${where})`);
      if (worstPlain <= 2) problems.push(`seed ${seed}: with the plain drawings the head is at most ${worstPlain.toFixed(1)} px past the face somewhere, so the drawing case proves nothing`);
      if (held < faces * 7 || lay < faces * 20) problems.push(`seed ${seed}: against the stone the bunched strike was held for ${held} recovery ticks and the body lay along it for ${lay}, over ${faces} lunges`);
    }
    said.push(`seed ${seed}: from ${tested} places round ${stones.length} stones (${cut} lanes cut short) nothing is bitten across a stone (whole, ${throughHurt} are); shoved toward stone after its lock it is never in one; square into tall stone from ${faces} facings the furthest pixel is ${worst.toFixed(1)} px past the face (${worstPlain.toFixed(1)} at the least with the plain drawings)`);
  }
  result('path', !problems.length, problems.length ? problems.join('; ') : `${said.join('; ')}`);
}

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall fight checks passed');
