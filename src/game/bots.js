// Players made of rules, for measuring the fight and for showing it: the same code runs in the
// headless bot runs (tools/bots.mjs) and in the page (the demo, and captures of real fights).
//   skilled  reads telegraphs (line, circle, cone, ring), walks or dodges out on time (leveraging
//            Ghost-Step & Counter-Riposte), plays all 3 weapons ('sword', 'staff', 'daggers')
//            using their reach, multi-charge dodge, and branching heavy finishers, and handles
//            both regular bestiary creatures and Xochitonal cleanly.
//   mashers  four ways of not reading anything: attack only; heavy only; dodge at the enemy
//            and attack (the dash strike on repeat); and any button at random.
// DOM-free and deterministic.

import { hashInts, createRng } from '../engine/rng.js';
import { VERBS, HITS } from './tuning.js';
import { ENEMIES } from './fight-tuning.js';
import { telegraphAt } from './telegraph.js';
import { facingVec } from './player.js';

const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
/** snap a direction to the 8 the keys can make */
const eight = (v) => { const a = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4)) * (Math.PI / 4); return (Math.abs(v.x) + Math.abs(v.y) < 0.01) ? { x: 0, y: 0 } : unit(Math.round(Math.cos(a)), Math.round(Math.sin(a))); };
const radiusOf = (e) => e.r ?? ENEMIES[e.kind]?.r ?? 12;

/** All living combat targets (regular enemies + active boss) */
function live(S) {
  const out = S.enemies.filter((e) => e.state !== 'dead' && e.state !== 'spawn');
  if (S.boss && S.boss.state !== 'dead' && S.boss.state !== 'spawn') out.push(S.boss);
  return out;
}

/** Telegraphs associated with target e (supports single-tele enemies and multi-tele boss) */
function telegraphsOf(S, e) {
  if (e.boss && S.bossApi?.bossTelegraphs) return S.bossApi.bossTelegraphs(e) ?? [];
  return e.tele ? [e.tele] : [];
}

/** Remaining ticks before target e's current telegraph fires */
function ticksUntilStrike(e, T) {
  if (e.move === 'jawSlam' && e.teles?.length) {
    const item = e.teles.find((it) => it.tele === T);
    if (item) return Math.max(0, item.strike - e.t);
  }
  if (e.state === 'active') return 0;
  const spec = e.attackSpec ?? ENEMIES[e.kind]?.attack;
  if (spec?.telegraph !== undefined) return Math.max(0, spec.telegraph - e.t);
  if (T?.progress !== undefined) return Math.max(0, Math.round((1 - T.progress) * 48));
  return 20;
}

/** the way to walk toward a target: round obstacles (a flood from the target, redone as it moves), else straight */
function toward(S, mem, e, around = false) {
  const p = S.player, cell = S.nav.cellOf(e.x, e.y);
  if (mem.goal !== e.id || mem.goalCell !== cell) { mem.goal = e.id; mem.goalCell = cell; mem.flood = S.nav.flood(e.x, e.y); }
  const way = around || Math.hypot(e.x - p.x, e.y - p.y) > 24 ? S.nav.downhill(mem.flood, p.x, p.y) : null;
  return way ? eight({ x: way[0], y: way[1] }) : eight(unit(e.x - p.x, e.y - p.y));
}

const nearest = (S, list) => list.reduce((b, e) => { const d = Math.hypot(e.x - S.player.x, e.y - S.player.y); return !b || d < b.d ? { e, d } : b; }, null);

/**
 * The mashers: no reading. Each walks at the nearest enemy and, once that enemy is in reach of
 * the swing it favours, presses on every tick. None swings at empty air on the way.
 */
const mash = (pick) => (S, mem = {}) => {
  const n = nearest(S, live(S));
  if (!n) return { axis: { x: 0, y: 0 } };
  const hid = S.sheltered(n.e);
  const out = pick(S, mem, n, (reach) => !hid && n.d <= reach + radiusOf(n.e));
  if (hid) out.axis = toward(S, mem, n.e, true);
  return out;
};

export const MASHERS = {
  attack: mash((S, mem, n, within) => { const hits = S.player.hits ?? HITS; const in1 = within(hits.light1.reach); return { axis: in1 ? { x: 0, y: 0 } : toward(S, mem, n.e), attack: in1 }; }),
  heavy: mash((S, mem, n, within) => { const hits = S.player.hits ?? HITS; const in1 = within(hits.heavy.reach - 4); return { axis: in1 ? { x: 0, y: 0 } : toward(S, mem, n.e), heavy: in1 }; }),
  // dodge straight at it whenever the dodge is ready, attack always: the dash strike on repeat
  dash: mash((S, mem, n, within) => ({ axis: toward(S, mem, n.e), dodge: n.d < 90, attack: within(70) })),
  // any button, at random, with the stick held at the enemy
  random: mash((S, mem, n, within) => { const hits = S.player.hits ?? HITS; mem.rng ??= createRng(hashInts(mem.seed ?? 1, 0x3a5)); const k = mem.rng.int(0, 3), near = within(hits.heavy.reach); return { axis: near && k !== 2 ? { x: 0, y: 0 } : toward(S, mem, n.e), attack: near && k === 0, heavy: near && k === 1, dodge: near && k === 2 }; }),
};
export const masher = MASHERS.attack;

/** Is point (x, y) inside or closely threatened by telegraph T? */
function threatenedBy(T, x, y) {
  if (telegraphAt(T, x, y) >= 0) return true;
  if (T.shape === 'line') return telegraphAt({ ...T, width: T.width + 10 }, x, y) >= 0;
  if (T.shape === 'circle') return telegraphAt({ ...T, r: T.r + 6 }, x, y) >= 0;
  if (T.shape === 'ring') return telegraphAt({ ...T, r: T.r + 5, innerR: Math.max(0, (T.innerR ?? 0) - 5) }, x, y) >= 0;
  if (T.shape === 'cone') return telegraphAt({ ...T, reach: T.reach + 6 }, x, y) >= 0;
  return false;
}

/** Preferred escape vector from a telegraph shape */
function escapeDirFor(T, p) {
  if (T.shape === 'circle') return unit(p.x - T.x || 1, p.y - T.y);
  if (T.shape === 'ring') {
    const dx = p.x - T.x, dy = p.y - T.y, d = Math.hypot(dx, dy) || 1;
    const inner = T.innerR ?? 0, mid = (inner + T.r) * 0.5;
    // closer to inner safe pocket -> step inward; otherwise step outward
    return d < mid && inner >= 14 ? { x: -dx / d, y: -dy / d } : { x: dx / d, y: dy / d };
  }
  // line or cone: step sideways off the centreline
  const side = (p.x - T.x) * -T.dir[1] + (p.y - T.y) * T.dir[0] >= 0 ? 1 : -1;
  return { x: -T.dir[1] * side, y: T.dir[0] * side };
}

/**
 * Whom the skilled bot means to hit, and how far off: the open ones first, then whoever is nearest
 * and not about to strike. (On its own so that a bot playing with a mouse can click the same body.)
 * @returns {{ e: any, d: number } | null}
 */
export function skilledTarget(S) {
  const foes = live(S);
  const open = foes.filter((e) => e.state === 'recover' || e.state === 'stagger');
  const safe = foes.filter((e) => e.state === 'idle' || (e.state === 'tele' && ticksUntilStrike(e, e.tele) > 24));
  return nearest(S, open) ?? nearest(S, safe) ?? nearest(S, foes);
}

/** the skilled bot: reads telegraphs, times dodges, and plays sword, staff, or daggers cleanly */
export function skilled(S, mem = {}) {
  const p = S.player, verbs = p.verbs ?? VERBS, hits = p.hits ?? HITS;
  const foes = live(S), out = { axis: { x: 0, y: 0 }, attack: false, heavy: false, dodge: false };
  mem.t = (mem.t ?? 0) + 1;
  const dodgeReady = p.maxDodgeCharges > 1 ? (p.dodgeCharges > 0 && p.cooldown === 0) : p.cooldown === 0;

  // 1. Is any enemy or boss telegraph about to land where I stand?
  let threat = null;
  const shapes = [];
  for (const e of foes) {
    for (const T of telegraphsOf(S, e)) {
      shapes.push(T);
      const left = ticksUntilStrike(e, T);
      if (threatenedBy(T, p.x, p.y) && (!threat || left < threat.left)) {
        threat = { e, T, left };
      }
    }
  }

  if (threat) {
    const T = threat.T;
    const away = escapeDirFor(T, p);
    const walk = (dir) => {
      let x = p.x, y = p.y;
      for (let k = 1; k <= 40; k++) {
        const nx = x + dir.x * 1.6, ny = y + dir.y * 1.6;
        if (S.solidAt(Math.round(nx + dir.x * 4), Math.round(ny + dir.y * 3))) return 99 + (40 - k);
        x = nx; y = ny;
        if (shapes.every((t) => telegraphAt(t, x, y) < 0)) return k;
      }
      return 80;
    };
    let bestDir = eight(away), best = walk(bestDir);
    if (best > 24) {
      for (let a = 0; a < 8; a++) {
        const d = unit(Math.round(Math.sin(a * Math.PI / 4)), Math.round(Math.cos(a * Math.PI / 4))), w = walk(d);
        if (w < best) { best = w; bestDir = d; }
      }
    }
    out.axis = bestDir;
    const canDodge = (!p.verb || (p.verb.cancel?.dodge !== undefined && p.t >= p.verb.cancel.dodge)) && p.state !== 'dodge' && dodgeReady;
    // Dodge late enough that invulnerable ticks cover the strike (and trigger Ghost-Step!)
    const dodgeLead = p.weapon === 'daggers' ? 6 : 7;
    if (threat.left <= dodgeLead && canDodge && T.locked) out.dodge = true;
    else if (threat.left > 16 && !T.locked) { /* still tracking: keep working, step 2 decides */ }
    if (threat.left <= 16 || T.locked) return out;
  }
  // 2. Whom to hit: staggered / open foes first, then safe nearest foe
  const pick = skilledTarget(S);
  if (!pick) return out;

  const { e, d } = pick;
  const baseReach = hits.light1.reach + radiusOf(e) - 5;
  const to = unit(e.x - p.x, e.y - p.y);
  const hid = S.sheltered(e);

  // If trapped in a spider web and trying to close distance, dodge through to clear it
  if (S.webs?.length && dodgeReady && !p.verb && d > baseReach && S.webs.some((w) => Math.hypot(p.x - w.x, p.y - w.y) <= w.r)) {
    out.axis = toward(S, mem, e, hid);
    out.dodge = true;
    return out;
  }

  if (d > baseReach || hid) {
    out.axis = toward(S, mem, e, hid);
    return out;
  }

  // In reach: face target and execute optimal weapon combo!
  out.axis = p.verb ? { x: 0, y: 0 } : eight(to);
  const F = facingVec(p.facing), facing = F.x * to.x + F.y * to.y > 0.6;
  if (!p.verb && !facing) return out;

  // Never commit to a slow heavy if another enemy is winding up or striking soon!
  const otherThreatSoon = foes.some((f) => f.id !== e.id && (f.state === 'active' || (f.state === 'tele' && ticksUntilStrike(f, f.tele) < 34)));

  const spec = e.attackSpec ?? ENEMIES[e.kind]?.attack;
  const left = e.state === 'recover' ? ((spec?.recovery ?? 50) - e.t) : e.state === 'stagger' ? (e.poiseStaggerRem || ((ENEMIES[e.kind]?.stagger ?? 40) - e.t)) : 0;
  const heavyVerb = verbs.heavy;
  const chainHeavyName = p.verb?.heavy;
  const chainHeavyVerb = chainHeavyName ? verbs[chainHeavyName] : null;
  const worthHeavy = !otherThreatSoon && (e.hp > hits.light1.damage * 2 || e.boss || (p.weapon === 'daggers' && e.status?.bleed?.stacks >= 2));

  // Cash in Counter-Riposte cleanly without over-committing into a second threat
  if (p.riposteTicks > 0 && !p.verb) {
    if (worthHeavy && left > heavyVerb.startup + 6) out.heavy = true;
    else out.attack = true;
    return out;
  }

  if (!p.verb && worthHeavy && left > heavyVerb.startup + 6) out.heavy = true;
  else if (chainHeavyVerb && worthHeavy && left > chainHeavyVerb.startup + 6 && S.buf.heavy === 0 && p.t >= p.verb.cancel.heavy - 4) out.heavy = true;
  else if (S.buf.attack === 0) out.attack = true;
  return out;
}
