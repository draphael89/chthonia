// Two bots play the fight headlessly, many seeds each, to answer the challenge bar with
// numbers instead of a feeling:
//   skilled  reads telegraphs, walks or dodges out on time, strikes during recoveries, chains
//            the string and cancels into a dodge when it has to
//   masher   walks at the nearest enemy and presses attack every tick; never dodges
// Targets, written before any tuning (docs/DESIGN.md): skilled clears at least 90% of seeds,
// masher at most 10%. Every run also checks the fairness rules: sim.violations must be empty.
//
//   node tools/bots.mjs [--seeds 200] [--bot skilled|masher|both] [--gate] [--verbose]

import { fileURLToPath } from 'node:url';
import { createSim } from '../src/game/sim.js';
import { buildRoom } from '../src/world/room.js';
import { hashInts } from '../src/engine/rng.js';
import { VERBS } from '../src/game/tuning.js';
import { ENEMIES, WAVES, HITS } from '../src/game/fight-tuning.js';
import { telegraphAt } from '../src/game/telegraph.js';
import { facingVec } from '../src/game/player.js';

const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
/** snap a direction to the 8 the keys can make */
const eight = (v) => { const a = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) * (Math.PI / 4); return (Math.abs(v.x) + Math.abs(v.y) < 0.01) ? { x: 0, y: 0 } : unit(Math.round(Math.cos(a)), Math.round(Math.sin(a))); };
const live = (S) => S.enemies.filter((e) => e.state !== 'dead' && e.state !== 'spawn');
/** the way to walk toward a target: round obstacles (a flood from the target, redone as it moves), else straight */
function toward(S, mem, e) {
  const p = S.player, cell = S.nav.cellOf(e.x, e.y);
  if (mem.goal !== e.id || mem.goalCell !== cell) { mem.goal = e.id; mem.goalCell = cell; mem.flood = S.nav.flood(e.x, e.y); }
  const way = Math.hypot(e.x - p.x, e.y - p.y) > 24 ? S.nav.downhill(mem.flood, p.x, p.y) : null;
  return way ? eight({ x: way[0], y: way[1] }) : eight(unit(e.x - p.x, e.y - p.y));
}
const nearest = (S, list) => list.reduce((b, e) => { const d = Math.hypot(e.x - S.player.x, e.y - S.player.y); return !b || d < b.d ? { e, d } : b; }, null);

/**
 * The masher: no reading, no dodging. It walks at the nearest enemy and, once that enemy is in
 * reach of a swing, presses attack on every tick (a fresh press each tick, through the same
 * buffer a player's presses go through). It does not swing at empty air on the way.
 */
export function masher(S, mem = {}) {
  const n = nearest(S, live(S));
  if (!n) return { axis: { x: 0, y: 0 } };
  const inReach = n.d <= HITS.light1.reach + ENEMIES[n.e.kind].r;
  return { axis: inReach ? { x: 0, y: 0 } : toward(S, mem, n.e), attack: inReach };
}

/** the skilled bot: what a player who has learned the three attacks does */
export function skilled(S, mem = {}) {
  const p = S.player, foes = live(S), out = { axis: { x: 0, y: 0 }, attack: false, heavy: false, dodge: false };
  mem.t = (mem.t ?? 0) + 1;
  // 1. is something about to land where I stand?
  let threat = null;
  for (const e of foes) {
    if (!e.tele) continue;
    const a = ENEMIES[e.kind].attack, left = e.state === 'active' ? 0 : a.telegraph - e.t;
    // look a little ahead of my feet too, so I don't stroll into a line that is about to fire
    const inside = telegraphAt(e.tele, p.x, p.y) >= 0 || (e.tele.shape === 'line' && telegraphAt({ ...e.tele, width: e.tele.width + 10 }, p.x, p.y) >= 0) || (e.tele.shape === 'circle' && Math.hypot(p.x - e.tele.x, p.y - e.tele.y) < e.tele.r + 6);
    if (inside && (!threat || left < threat.left)) threat = { e, left, a };
  }
  if (threat) {
    const T = threat.e.tele;
    // the way out: sideways off a line or cone, straight away from a circle
    let away;
    if (T.shape === 'circle') away = unit(p.x - T.x || 1, p.y - T.y);
    else { const side = (p.x - T.x) * -T.dir[1] + (p.y - T.y) * T.dir[0] >= 0 ? 1 : -1; away = { x: -T.dir[1] * side, y: T.dir[0] * side }; }
    out.axis = eight(away);
    // dodge late enough that the invulnerable ticks cover the strike, never early
    const canDodge = (!p.verb || (p.verb.cancel?.dodge !== undefined && p.t >= p.verb.cancel.dodge)) && p.state !== 'dodge' && p.cooldown === 0;
    if (threat.left <= 7 && canDodge && T.locked) out.dodge = true;
    else if (threat.left > 16 && !T.locked) { /* it is still following me: keep working, step 2 decides */ }
    if (threat.left <= 16 || T.locked) return out;
  }
  // 2. whom to hit: the open ones first, then whoever is nearest and not about to strike
  const open = foes.filter((e) => e.state === 'recover' || e.state === 'stagger');
  const safe = foes.filter((e) => e.state === 'idle' || (e.state === 'tele' && ENEMIES[e.kind].attack.telegraph - e.t > 24));
  const pick = nearest(S, open) ?? nearest(S, safe) ?? nearest(S, foes);
  if (!pick) return out;
  const { e, d } = pick, reach = HITS.light1.reach + ENEMIES[e.kind].r - 5;
  const to = unit(e.x - p.x, e.y - p.y);
  if (d > reach) { out.axis = toward(S, mem, e); return out; }
  // in reach: face it and keep the string going; a big one that is open gets the heavy
  out.axis = p.verb ? { x: 0, y: 0 } : eight(to);
  const F = facingVec(p.facing), facing = F.x * to.x + F.y * to.y > 0.6;
  if (!p.verb && !facing) return out;                               // turn first
  const left = e.state === 'recover' ? ENEMIES[e.kind].attack.recovery - e.t : 0;
  if (VERBS.heavy && e.kind === 'scorpion' && left > VERBS.heavy.startup + 8 && !p.verb) out.heavy = true;
  else if (S.buf.attack === 0) out.attack = true;
  return out;
}

/** play one seed to the end; returns what happened */
export function play(seed, bot, maxTicks = 60 * 60 * 9) {
  const S = createSim({ seed, room: buildRoom(seed) }), mem = {};
  let steps = 0;
  while (!S.result && steps++ < maxTicks) S.step(bot(S, mem));
  return { seed, result: S.result ?? 'timeout', ticks: S.tick, hp: S.hp, wave: S.wave, violations: S.violations, stats: S.stats };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const N = Number(arg('--seeds', '200')), which = arg('--bot', 'both'), verbose = process.argv.includes('--verbose');
  const bots = { skilled, masher }, report = {};
  for (const name of which === 'both' ? ['skilled', 'masher'] : [which]) {
    const runs = [];
    for (let i = 0; i < N; i++) runs.push(play(hashInts(0xb07, i), bots[name]));
    const won = runs.filter((r) => r.result === 'won'), by = {}, deaths = Array(WAVES.length + 1).fill(0);
    for (const r of runs) { for (const [k, v] of Object.entries(r.stats.damageBy)) by[k] = (by[k] ?? 0) + v; if (r.result !== 'won') deaths[r.wave]++; }
    const times = won.map((r) => r.ticks / 60).sort((a, b) => a - b);
    const again = play(hashInts(0xb07, 0), bots[name]);
    report[name] = {
      seeds: N, clearPct: +((100 * won.length) / N).toFixed(1), timeouts: runs.filter((r) => r.result === 'timeout').length,
      medianClearSeconds: times.length ? +times[times.length >> 1].toFixed(0) : null, meanHpLeftWhenCleared: won.length ? +(won.reduce((s, r) => s + r.hp, 0) / won.length).toFixed(0) : null,
      deathsByWave: deaths.slice(1), damageTakenBy: by, violations: runs.reduce((s, r) => s + r.violations.length, 0), firstViolation: runs.find((r) => r.violations.length)?.violations[0] ?? null,
      deterministic: again.ticks === runs[0].ticks && again.hp === runs[0].hp && again.result === runs[0].result,
    };
    if (verbose) for (const r of runs.slice(0, 12)) console.log(name, r.seed, r.result, `wave ${r.wave}`, `${(r.ticks / 60).toFixed(0)} s`, `hp ${r.hp}`);
  }
  console.log(JSON.stringify(report, null, 1));
  if (process.argv.includes('--gate')) {
    const why = [];
    if (report.skilled && report.skilled.clearPct < 90) why.push(`skilled bot clears ${report.skilled.clearPct}% (bar: at least 90)`);
    if (report.masher && report.masher.clearPct > 10) why.push(`masher clears ${report.masher.clearPct}% (bar: at most 10)`);
    for (const [k, r] of Object.entries(report)) { if (r.violations) why.push(`${k}: ${r.violations} fairness violations, first: ${r.firstViolation}`); if (!r.deterministic) why.push(`${k}: the same seed played twice differed`); }
    if (why.length) { console.log(`FAIL  ${why.join('; ')}`); process.exit(1); }
    console.log('PASS  both bars met, no fairness violations, deterministic');
  }
}
