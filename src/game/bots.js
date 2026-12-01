// Players made of rules, for measuring the fight and for showing it: the same code runs in the
// headless bot runs (tools/bots.mjs) and in the page (the demo, and captures of real fights).
//   skilled  reads telegraphs, walks or dodges out on time, strikes during recoveries, chains
//            the string, ends it with the heavy on something open, and cancels into a dodge
//            when it has to
//   mashers  four ways of not reading anything: attack only; heavy only; dodge at the enemy
//            and attack (the dash strike on repeat); and any button at random
// Each takes the fight and a scratch object of its own, and returns one tick of input.
// DOM-free and deterministic.

import { hashInts, createRng } from '../engine/rng.js';
import { VERBS, HITS } from './tuning.js';
import { ENEMIES } from './fight-tuning.js';
import { telegraphAt } from './telegraph.js';
import { facingVec } from './player.js';

const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
/** snap a direction to the 8 the keys can make */
const eight = (v) => { const a = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) * (Math.PI / 4); return (Math.abs(v.x) + Math.abs(v.y) < 0.01) ? { x: 0, y: 0 } : unit(Math.round(Math.cos(a)), Math.round(Math.sin(a))); };
const live = (S) => S.enemies.filter((e) => e.state !== 'dead' && e.state !== 'spawn');
/** the way to walk toward a target: round obstacles (a flood from the target, redone as it moves), else straight */
function toward(S, mem, e, around = false) {
  const p = S.player, cell = S.nav.cellOf(e.x, e.y);
  if (mem.goal !== e.id || mem.goalCell !== cell) { mem.goal = e.id; mem.goalCell = cell; mem.flood = S.nav.flood(e.x, e.y); }
  // (close to, it walks straight at the target, unless a stone stands between them: then the way round, however near)
  const way = around || Math.hypot(e.x - p.x, e.y - p.y) > 24 ? S.nav.downhill(mem.flood, p.x, p.y) : null;
  return way ? eight({ x: way[0], y: way[1] }) : eight(unit(e.x - p.x, e.y - p.y));
}
const nearest = (S, list) => list.reduce((b, e) => { const d = Math.hypot(e.x - S.player.x, e.y - S.player.y); return !b || d < b.d ? { e, d } : b; }, null);

/**
 * The mashers: no reading. Each walks at the nearest enemy and, once that enemy is in reach of
 * the swing it favours, presses on every tick (a fresh press each tick, through the same
 * buffer a player's presses go through). None swings at empty air on the way.
 */
const mash = (pick) => (S, mem = {}) => {
  const n = nearest(S, live(S));
  if (!n) return { axis: { x: 0, y: 0 } };
  // (even a masher walks round a stone: it does not read attacks, but it can see what is in the way)
  const hid = S.sheltered(n.e);
  const out = pick(S, mem, n, (reach) => !hid && n.d <= reach + ENEMIES[n.e.kind].r);
  if (hid) out.axis = toward(S, mem, n.e, true);
  return out;
};
export const MASHERS = {
  attack: mash((S, mem, n, within) => { const in1 = within(HITS.light1.reach); return { axis: in1 ? { x: 0, y: 0 } : toward(S, mem, n.e), attack: in1 }; }),
  heavy: mash((S, mem, n, within) => { const in1 = within(HITS.heavy.reach - 4); return { axis: in1 ? { x: 0, y: 0 } : toward(S, mem, n.e), heavy: in1 }; }),
  // dodge straight at it whenever the dodge is ready, attack always: the dash strike on repeat
  dash: mash((S, mem, n, within) => ({ axis: toward(S, mem, n.e), dodge: n.d < 90, attack: within(70) })),
  // any button, at random, with the stick held at the enemy
  random: mash((S, mem, n, within) => { mem.rng ??= createRng(hashInts(mem.seed ?? 1, 0x3a5)); const k = mem.rng.int(0, 3), near = within(HITS.heavy.reach); return { axis: near && k !== 2 ? { x: 0, y: 0 } : toward(S, mem, n.e), attack: near && k === 0, heavy: near && k === 1, dodge: near && k === 2 }; }),
};
export const masher = MASHERS.attack;

/**
 * Whom the skilled bot means to hit, and how far off: the open ones first, then whoever is nearest
 * and not about to strike. (On its own so that a bot playing with a mouse can click the same body.)
 * @returns {{ e: any, d: number } | null}
 */
export function skilledTarget(S) {
  const foes = live(S);
  const open = foes.filter((e) => e.state === 'recover' || e.state === 'stagger');
  const safe = foes.filter((e) => e.state === 'idle' || (e.state === 'tele' && ENEMIES[e.kind].attack.telegraph - e.t > 24));
  return nearest(S, open) ?? nearest(S, safe) ?? nearest(S, foes);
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
    const inside = telegraphAt(e.tele, p.x, p.y) >= 0 || (e.tele.shape === 'line' && telegraphAt({ ...e.tele, width: e.tele.width + 10 }, p.x, p.y) >= 0) || (e.tele.shape === 'circle' && telegraphAt({ ...e.tele, r: e.tele.r + 6 }, p.x, p.y) >= 0);
    if (inside && (!threat || left < threat.left)) threat = { e, left, a };
  }
  if (threat) {
    const T = threat.e.tele;
    // the way out: sideways off a line or cone, straight away from a circle
    let away;
    if (T.shape === 'circle') away = unit(p.x - T.x || 1, p.y - T.y);
    else { const side = (p.x - T.x) * -T.dir[1] + (p.y - T.y) * T.dir[0] >= 0 ? 1 : -1; away = { x: -T.dir[1] * side, y: T.dir[0] * side }; }
    // ...unless that way is a wall or the water: then whichever of the eight ways gets clear of
    // every drawn shape soonest without walking into something (what a cornered player does)
    const shapes = foes.filter((e) => e.tele).map((e) => e.tele);
    const walk = (dir) => { let x = p.x, y = p.y; for (let k = 1; k <= 40; k++) { const nx = x + dir.x * 1.6, ny = y + dir.y * 1.6; if (S.solidAt(Math.round(nx + dir.x * 4), Math.round(ny + dir.y * 3))) return 99 + (40 - k); x = nx; y = ny; if (shapes.every((t) => telegraphAt(t, x, y) < 0)) return k; } return 80; };
    let bestDir = eight(away), best = walk(bestDir);
    if (best > 24) for (let a = 0; a < 8; a++) { const d = unit(Math.round(Math.sin(a * Math.PI / 4)), Math.round(Math.cos(a * Math.PI / 4))), w = walk(d); if (w < best) { best = w; bestDir = d; } }
    out.axis = bestDir;
    // dodge late enough that the invulnerable ticks cover the strike, never early
    const canDodge = (!p.verb || (p.verb.cancel?.dodge !== undefined && p.t >= p.verb.cancel.dodge)) && p.state !== 'dodge' && p.cooldown === 0;
    if (threat.left <= 7 && canDodge && T.locked) out.dodge = true;
    else if (threat.left > 16 && !T.locked) { /* it is still following me: keep working, step 2 decides */ }
    if (threat.left <= 16 || T.locked) return out;
  }
  // 2. whom to hit
  const pick = skilledTarget(S);
  if (!pick) return out;
  const { e, d } = pick, reach = HITS.light1.reach + ENEMIES[e.kind].r - 5;
  const to = unit(e.x - p.x, e.y - p.y);
  // out of reach, or within it but behind tall stone: go to it, round the stone if need be
  const hid = S.sheltered(e);
  if (d > reach || hid) { out.axis = toward(S, mem, e, hid); return out; }
  // in reach: face it and keep the string going; a big one that is open gets the heavy
  out.axis = p.verb ? { x: 0, y: 0 } : eight(to);
  const F = facingVec(p.facing), facing = F.x * to.x + F.y * to.y > 0.6;
  if (!p.verb && !facing) return out;                               // turn first
  // how long it will stay open: time enough for the heavy means the heavy
  const left = e.state === 'recover' ? ENEMIES[e.kind].attack.recovery - e.t : e.state === 'stagger' ? ENEMIES[e.kind].stagger - e.t : 0;
  const worth = e.hp > HITS.light1.damage * 2;
  if (!p.verb && worth && left > VERBS.heavy.startup + 6) out.heavy = true;
  else if (p.verb?.heavy && worth && left > VERBS.heavyChain.startup + 4 && S.buf.heavy === 0 && p.t >= p.verb.cancel.heavy - 4) out.heavy = true;
  else if (S.buf.attack === 0) out.attack = true;
  return out;
}
