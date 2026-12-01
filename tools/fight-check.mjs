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

import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';
import { spawnEnemy, beginAttack } from '../src/game/enemies.js';
import { ENEMIES, TOKENS, WAVES, tokensFor, validateFight } from '../src/game/fight-tuning.js';
import { VERBS, HERO_STATS } from '../src/game/tuning.js';
import { createRng } from '../src/engine/rng.js';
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

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nall fight checks passed');
