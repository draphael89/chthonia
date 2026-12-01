// Bots play the fight headlessly, many seeds each, to answer the challenge bar with numbers
// instead of a feeling:
//   skilled  reads telegraphs, walks or dodges out on time, strikes during recoveries, chains
//            the string, ends it with the heavy on something open, and cancels into a dodge
//            when it has to
//   mashers  four ways of not reading anything: attack only; heavy only; dodge at the enemy
//            and attack (the dash strike on repeat); and any button at random. None reads a
//            telegraph. The bar is the best of the four, so no button wins by being mashed.
// Every bot plays the whole descent (D-51): it begins at the room's arrival, walks to the fire,
// which wakes the bank, fights the twelve waves, and once the bank is quiet walks to the landing and
// crosses with the dog. A clear is that crossing. Targets, written before any tuning
// (docs/DESIGN.md): skilled clears at least 90% of seeds, the best masher at most 10%. Every run
// also checks the fairness rules (sim.violations must be empty), and that a run won was won only
// by the crossing after all twelve waves were cleared.
//
//   node tools/bots.mjs [--seeds 200] [--bot skilled|masher|both] [--gate] [--verbose]

import { fileURLToPath } from 'node:url';
import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';
import { hashInts } from '../src/engine/rng.js';
import { WAVES } from '../src/game/fight-tuning.js';
import { skilled, masher, MASHERS } from '../src/game/bots.js';

export { skilled, masher, MASHERS };

/** play one seed to the end; returns what happened */
export function play(seed, bot, maxTicks = 60 * 60 * 12) {
  const S = createSim({ seed, room: buildRoom(seed) }), mem = { seed };
  let steps = 0;
  while (!S.result && steps++ < maxTicks) S.step(bot(S, mem));
  // a win that is not a crossing after the twelfth wave is a broken rule, reported with the others
  const wrongWin = S.result === 'won' && (S.cleared !== WAVES.length || S.crossedAt < 0 || S.wave !== WAVES.length);
  return { seed, result: S.result ?? 'timeout', ticks: S.tick, hp: S.hp, wave: S.wave, cleared: S.cleared, wokeAt: S.wokeAt, crossedAt: S.crossedAt, violations: wrongWin ? [...S.violations, `won with ${S.cleared} of ${WAVES.length} waves cleared, crossing at ${S.crossedAt}`] : S.violations, stats: S.stats };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const N = Number(arg('--seeds', '200')), which = arg('--bot', 'both'), verbose = process.argv.includes('--verbose');
  const bots = { skilled, ...Object.fromEntries(Object.entries(MASHERS).map(([k, f]) => [`masher:${k}`, f])) }, report = {};
  const names = which === 'both' ? Object.keys(bots) : which === 'masher' ? Object.keys(bots).filter((k) => k.startsWith('masher')) : [which];
  for (const name of names) {
    const runs = [];
    for (let i = 0; i < N; i++) runs.push(play(hashInts(0xb07, i), bots[name]));
    const won = runs.filter((r) => r.result === 'won'), by = {}, hitsBy = {}, deaths = Array(WAVES.length + 1).fill(0);
    for (const r of runs) { for (const [k, v] of Object.entries(r.stats.damageBy)) by[k] = (by[k] ?? 0) + v; for (const [k, v] of Object.entries(r.stats.hitsBy)) hitsBy[k] = (hitsBy[k] ?? 0) + v; if (r.result !== 'won') deaths[r.wave]++; }
    const times = won.map((r) => r.ticks / 60).sort((a, b) => a - b);
    const again = play(hashInts(0xb07, 0), bots[name]);
    report[name] = {
      seeds: N, clearPct: +((100 * won.length) / N).toFixed(1), timeouts: runs.filter((r) => r.result === 'timeout').length,
      medianClearSeconds: times.length ? +times[times.length >> 1].toFixed(0) : null, meanHpLeftWhenCleared: won.length ? +(won.reduce((s, r) => s + r.hp, 0) / won.length).toFixed(0) : null,
      deathsByWave: deaths.slice(1).join(' '), damageTakenBy: by, hitsLandedBy: hitsBy, violations: runs.reduce((s, r) => s + r.violations.length, 0), firstViolation: runs.find((r) => r.violations.length)?.violations[0] ?? null,
      medianWakeSeconds: +(runs.map((r) => r.wokeAt / 60).sort((a, b) => a - b)[runs.length >> 1]).toFixed(1),
      wonWithoutCrossing: runs.filter((r) => r.result === 'won' && (r.cleared !== WAVES.length || r.crossedAt < 0)).length,
      deterministic: again.ticks === runs[0].ticks && again.hp === runs[0].hp && again.result === runs[0].result,
    };
    if (verbose) for (const r of runs.slice(0, 12)) console.log(name, r.seed, r.result, `wave ${r.wave}`, `${(r.ticks / 60).toFixed(0)} s`, `hp ${r.hp}`);
  }
  console.log(JSON.stringify(report, null, 1));
  if (process.argv.includes('--gate')) {
    const why = [], mashers = Object.entries(report).filter(([k]) => k.startsWith('masher'));
    if (report.skilled && report.skilled.clearPct < 90) why.push(`skilled bot clears ${report.skilled.clearPct}% (bar: at least 90)`);
    for (const [k, r] of mashers) if (r.clearPct > 10) why.push(`${k} clears ${r.clearPct}% (bar: at most 10)`);
    for (const [k, r] of Object.entries(report)) { if (r.violations) why.push(`${k}: ${r.violations} fairness violations, first: ${r.firstViolation}`); if (!r.deterministic) why.push(`${k}: the same seed played twice differed`); if (r.timeouts) why.push(`${k}: ${r.timeouts} run(s) never ended`); }
    if (why.length) { console.log(`FAIL  ${why.join('; ')}`); process.exit(1); }
    console.log(`PASS  skilled ${report.skilled?.clearPct}%, best masher ${Math.max(...mashers.map(([, r]) => r.clearPct))}%, no fairness violations, deterministic`);
  }
}
