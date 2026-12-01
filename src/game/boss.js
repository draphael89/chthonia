// Biome Boss: Xochitonal, the Blue-Green Lizard of the Passage (FC 3 App. ch. 1, fol. 25v:
// "in xoxouhqui cuetzpalin, in xochitonal"). Guards the Ford of Xochitonal across Apanohuayan.
//
// Two-phase boss fight built on Chthonia's ironclad telegraph fairness rules:
//   - Every move telegraphs its full hit shape in cochineal DANGER for >= 40 ticks, locks
//     >= 22 ticks before any damage, and ends in >= 40 ticks of open recovery.
//   - Phase 1 (100% -> 55% HP):
//       1. Ford Charge (wide lane lunge; baiting Xochitonal into a tall basalt cover pillar
//          triggers a dramatic Pillar Crash: 90-tick self-stagger + 45 poise break + punish window!)
//       2. Sweeping Tail Lash (wide ground-swept 190-deg cone stopped by tall stone cover)
//       3. River Crest Ripple (expanding hollow ring telegraph rewarding inward Ghost-Step!)
//   - Phase 2 (<= 55% HP, dramatic Roar transition):
//       4. Twin Surge Lunge (two sequential locked lanes spaced >= 40 ticks apart; pillar-crashable)
//       5. Calling the Crossing (roar ring + summons 1-2 bats/spiders within add cap)
//       6. Crushing Jaw Slam (3 staggered non-overlapping circle shockwaves with guaranteed safe pockets)
//
// DOM-free and deterministic: page, bots, and Node checks run the same module.

import { TOKENS } from './fight-tuning.js';
import { laneOf, facingOf } from './enemies.js';
import { telegraphAt } from './telegraph.js';

const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
const D = Math.PI / 180;

export const BOSS_XOCHITONAL = {
  id: 'xochitonal',
  name: 'XOCHITONAL',
  subtitle: 'Blue-Green Lizard of the Passage',
  hp: 460,
  r: 18,
  speed: 36,
  speedP2: 44,
  poise: 55,
  poiseMax: 120,
  phase2Ratio: 0.55,
  band: [56, 104],
  spawn: 48,
  roarTicks: 54,
  stagger: 70,
  pillarStagger: 90,
  pillarPoiseLoss: 45,
  pillarSelfDamage: 18,
  summonCap: 2,
  summonCooldown: 480,
  chalchihuitl: 40,
  moves: {
    fordCharge: {
      shape: 'line', reach: 130, width: 28, range: 170,
      telegraph: 48, lock: 22, active: 12, damage: 20, recovery: 54,
    },
    tailLash: {
      shape: 'cone', reach: 62, half: 95, range: 66, self: true,
      telegraph: 50, lock: 24, active: 6, damage: 22, recovery: 52,
    },
    riverRipple: {
      shape: 'ring', self: true, innerR: 28, r: 68, range: 88,
      telegraph: 52, lock: 26, active: 8, damage: 18, recovery: 50,
    },
    twinSurge: {
      shape: 'line', reach: 120, width: 26, range: 170,
      telegraph: 44, lock: 20, active: 10, damage: 18, recovery: 54,
      followupTelegraph: 42, followupLock: 18, followupDamage: 20,
    },
    callCrossing: {
      shape: 'ring', self: true, innerR: 24, r: 54, range: 220,
      telegraph: 50, lock: 26, active: 6, damage: 14, recovery: 50,
    },
    jawSlam: {
      shape: 'circle', r: 24, range: 155,
      // 3 non-overlapping staggered shockwaves (beats start at t=0, 16, 32; each warns 26 ticks after lock)
      telegraph: 48, lock: 22, active: 6, damage: 22, recovery: 56,
      beats: [
        { start: 0, lock: 22, strike: 48, end: 54 },
        { start: 16, lock: 42, strike: 68, end: 74 },
        { start: 32, lock: 58, strike: 84, end: 90 },
      ],
    },
  },
};

/**
 * Create a fresh Xochitonal boss entity.
 * @param {number} id @param {string} kind @param {number} x @param {number} y @param {any} rng
 */
export function spawnBoss(id, kind = 'xochitonal', x = 320, y = 138, rng = null) {
  const B = BOSS_XOCHITONAL;
  return {
    id,
    kind: kind || 'xochitonal',
    name: B.name,
    subtitle: B.subtitle,
    boss: true,
    elite: false,
    r: B.r,
    x, y, px: x, py: y, z: 0, pz: 0,
    vx: 0, vy: 0,
    facing: 6, // faces west across the ford toward the arriving Wayfarer
    hp: B.hp, maxHp: B.hp,
    poise: B.poiseMax, poiseMax: B.poiseMax,
    phase: 1,
    pendingPhase2: false,
    state: 'spawn',
    t: 0, age: 0, flash: 0,
    cooldown: 70,
    strafe: rng ? (rng.chance(0.5) ? 1 : -1) : 1,
    strafeT: rng ? rng.int(60, 120) : 90,
    move: null,
    lastMove: null,
    comboStep: 0,
    summonCd: 180,
    tele: null,
    /** @type {any[]} */
    teles: [],
    attackSpec: null,
    landed: false,
    along: 0,
    stop: null,
    staggerTicks: B.stagger,
    pillarStunned: false,
    poiseBroken: false,
    status: { burn: null, bleed: null, gale: null, mark: null },
    wallSlamCd: 0,
    dead: 0,
    wants: false, token: false, waited: 0,
  };
}

/**
 * Return all currently visible/live Telegraph shapes belonging to the boss.
 * Used by renderer, bots, and fairness checks.
 */
export function bossTelegraphs(boss) {
  if (!boss || boss.state === 'dead' || boss.state === 'spawn' || boss.state === 'idle' || boss.state === 'recover' || boss.state === 'stagger' || boss.state === 'roar') return [];
  if (boss.move === 'jawSlam' && boss.teles.length) {
    return boss.teles.filter((item) => item.visible).map((item) => item.tele);
  }
  return boss.tele ? [boss.tele] : [];
}

/** build one telegraph shape for a boss move */
function bossShape(b, moveKey, dir, heroAt, w, beatOverride = null) {
  const B = BOSS_XOCHITONAL, m = beatOverride ?? B.moves[moveKey];
  if (m.shape === 'line') {
    const lane = laneOf(b.x, b.y, dir, B, w, m);
    return { shape: 'line', x: b.x, y: b.y, dir, width: m.width, ...lane };
  }
  if (m.shape === 'cone') {
    const was = b.tele?.shade;
    const shade = was && was.cx === b.x && was.cy === b.y ? was : w.shadeAt?.(b.x, b.y, m.reach) ?? null;
    return { shape: 'cone', self: true, x: b.x, y: b.y, dir, reach: m.reach, half: m.half * D, shade };
  }
  if (m.shape === 'ring') {
    return { shape: 'ring', self: true, x: b.x, y: b.y, innerR: m.innerR, r: m.r, shade: null };
  }
  return { shape: 'circle', self: false, x: heroAt[0], y: heroAt[1], r: m.r };
}

/** find a walkable spot inside the room near (tx, ty) for a jaw slam circle or summoned add */
function clampWalkable(tx, ty, w, margin = 22) {
  const x = Math.max(margin, Math.min(w.bounds.w - margin, tx));
  const y = Math.max(82, Math.min(w.bounds.h - 22, ty));
  if (!w.solidAt(Math.round(x), Math.round(y))) return [x, y];
  for (let r = 8; r <= 48; r += 8) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, nx = Math.max(margin, Math.min(w.bounds.w - margin, x + Math.cos(a) * r)), ny = Math.max(82, Math.min(w.bounds.h - 22, y + Math.sin(a) * r));
      if (!w.solidAt(Math.round(nx), Math.round(ny))) return [nx, ny];
    }
  }
  return [x, y];
}

/** choose the next boss move based on phase, distance, living adds, and variety */
function pickMove(b, dist, w) {
  const B = BOSS_XOCHITONAL;
  const liveAdds = (w.enemies ?? []).filter((e) => !e.boss && e.state !== 'dead').length;
  const pool = [];
  if (b.phase >= 2 && b.summonCd <= 0 && liveAdds < B.summonCap) {
    pool.push({ k: 'callCrossing', wt: 2.2 });
  }
  if (dist <= B.moves.tailLash.range) {
    pool.push({ k: 'tailLash', wt: 3.0 });
    pool.push({ k: 'riverRipple', wt: 2.2 });
    if (b.phase >= 2) pool.push({ k: 'jawSlam', wt: 1.6 });
    pool.push({ k: 'fordCharge', wt: 0.8 });
  } else if (dist <= 115) {
    pool.push({ k: b.phase >= 2 ? 'twinSurge' : 'fordCharge', wt: 3.2 });
    pool.push({ k: 'riverRipple', wt: 1.8 });
    if (b.phase >= 2) pool.push({ k: 'jawSlam', wt: 2.2 });
  } else {
    pool.push({ k: b.phase >= 2 ? 'twinSurge' : 'fordCharge', wt: 3.4 });
    if (b.phase >= 2) pool.push({ k: 'jawSlam', wt: 2.2 });
    pool.push({ k: 'riverRipple', wt: 0.8 });
  }
  // avoid repeating the exact same move twice in a row
  for (const item of pool) if (item.k === b.lastMove) item.wt *= 0.2;
  const total = pool.reduce((s, p) => s + p.wt, 0);
  let pick = w.rng.float() * total;
  for (const item of pool) { pick -= item.wt; if (pick <= 0) return item.k; }
  return pool[0].k;
}

/** begin one of Xochitonal's telegraphed attacks */
function beginBossMove(b, moveKey, w, comboStep = 0) {
  const B = BOSS_XOCHITONAL, m = B.moves[moveKey];
  const hx = w.hero.x - b.x, hy = w.hero.y - b.y, toHero = unit(hx, hy);
  b.move = moveKey;
  b.lastMove = moveKey;
  b.comboStep = comboStep;
  b.landed = false;
  b.along = 0;
  b.stop = null;
  b.pillarStunned = false;
  b.poiseBroken = false;
  b.teles = [];
  b.state = 'tele';
  b.t = 0;
  if (Math.hypot(hx, hy) > 1) b.facing = facingOf(toHero[0], toHero[1]);

  if (moveKey === 'jawSlam') {
    b.attackSpec = { ...m };
    const perp = [-toHero[1], toHero[0]];
    const c0 = clampWalkable(w.hero.x, w.hero.y, w);
    const c1 = clampWalkable(c0[0] + perp[0] * 56, c0[1] + perp[1] * 42, w);
    const c2 = clampWalkable(c0[0] - perp[0] * 56, c0[1] - perp[1] * 42, w);
    const pts = [c0, c1, c2];
    b.teles = m.beats.map((bt, idx) => ({
      ...bt,
      idx,
      visible: idx === 0,
      landed: false,
      struck: false,
      tele: {
        shape: 'circle', self: false, x: pts[idx][0], y: pts[idx][1], r: m.r,
        progress: 0, locked: false, lockTick: -1, start: w.tick + bt.start, flash: false,
      },
    }));
    b.tele = b.teles[0].tele;
  } else {
    const spec = moveKey === 'twinSurge' && comboStep === 1
      ? { ...m, telegraph: m.followupTelegraph, lock: m.followupLock, damage: m.followupDamage }
      : { ...m };
    b.attackSpec = spec;
    b.tele = {
      ...bossShape(b, moveKey, toHero, [w.hero.x, w.hero.y], w, spec),
      progress: 0, locked: false, lockTick: -1, start: w.tick, flash: false,
    };
  }
  w.emit({ type: 'tele', id: b.id, kind: 'xochitonal', boss: true, move: moveKey, x: b.x, y: b.y });
}

/** trigger dramatic Phase 2 roar transition */
function enterPhase2(b, w) {
  b.phase = 2;
  b.pendingPhase2 = false;
  b.state = 'roar';
  b.t = 0;
  b.tele = null;
  b.teles = [];
  b.move = null;
  b.stop = null;
  b.pillarStunned = false;
  b.poiseBroken = false;
  b.poise = BOSS_XOCHITONAL.poiseMax;
  b.summonCd = 90;
  w.emit({ type: 'bossPhase', id: b.id, kind: 'xochitonal', phase: 2, x: b.x, y: b.y });
}

/**
 * Advance Xochitonal by one fixed tick.
 * @param {ReturnType<typeof spawnBoss>} b
 * @param {any} w
 */
export function updateBoss(b, w) {
  const B = BOSS_XOCHITONAL;
  b.px = b.x; b.py = b.y; b.pz = b.z; b.t++; b.age++;
  if (b.flash > 0) b.flash--;
  if (b.wallSlamCd > 0) b.wallSlamCd--;
  if (b.summonCd > 0) b.summonCd--;

  const hx = w.hero.x - b.x, hy = w.hero.y - b.y, dist = Math.hypot(hx, hy), toHero = unit(hx, hy);
  const go = (state) => { b.state = state; b.t = 0; };
  const move = (dx, dy) => {
    for (const [mx, my] of [[dx, 0], [0, dy]]) {
      const nx = b.x + mx, ny = b.y + my;
      const blocked = nx < 22 || ny < 72 || nx > w.bounds.w - 22 || ny > w.bounds.h - 16
        || w.solidAt(Math.round(nx + Math.sign(mx) * B.r * 0.65), Math.round(ny))
        || w.solidAt(Math.round(nx), Math.round(ny + Math.sign(my) * B.r * 0.45));
      if (!blocked) { b.x = nx; b.y = ny; }
    }
  };

  // knockback decays smoothly; during a committed lane charge it only pushes along the lane
  const lunging = b.state === 'active' && (b.move === 'fordCharge' || b.move === 'twinSurge') && !!b.tele;
  let shove = 0;
  if (b.vx || b.vy) {
    if (lunging) shove = b.vx * b.tele.dir[0] + b.vy * b.tele.dir[1];
    else move(b.vx, b.vy);
    b.vx *= 0.72; b.vy *= 0.72;
    if (Math.abs(b.vx) + Math.abs(b.vy) < 0.12) b.vx = b.vy = 0;
  }

  if (b.state === 'dead') { b.dead++; return; }
  if (b.state === 'spawn') { if (b.t >= B.spawn) go('idle'); return; }
  if (b.state === 'roar') {
    if (dist > 1) b.facing = facingOf(toHero[0], toHero[1]);
    if (b.t >= B.roarTicks) { go('idle'); b.cooldown = 36; }
    return;
  }
  if (b.state === 'stagger') {
    if (b.t >= b.staggerTicks) {
      b.pillarStunned = false;
      b.poiseBroken = false;
      b.stop = null;
      if (b.pendingPhase2 && b.phase === 1) { enterPhase2(b, w); return; }
      go('idle');
      b.cooldown = 42;
    }
    return;
  }

  // Trigger deferred Phase 2 roar once out of stagger/active (also handles DoT/echo crossing threshold)
  if (b.phase === 1 && (b.pendingPhase2 || b.hp <= b.maxHp * B.phase2Ratio) && b.state === 'idle') {
    enterPhase2(b, w);
    return;
  }

  if (b.state === 'idle') {
    if (dist > 1) b.facing = facingOf(toHero[0], toHero[1]);
    if (b.cooldown > 0) b.cooldown--;
    if (--b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = w.rng.int(60, 130); }
    const [near, far] = B.band, sp = (b.phase >= 2 ? B.speedP2 : B.speed) / 60;
    let mx = 0, my = 0;
    if (dist > far) { const way = (dist > 36 && w.path?.(b)) || toHero; mx = way[0]; my = way[1]; }
    else if (dist < near) { mx = -toHero[0] * 0.55; my = -toHero[1] * 0.55; }
    else { mx = -toHero[1] * b.strafe * 0.6; my = toHero[0] * b.strafe * 0.6; }
    move(mx * sp, my * sp);
    if (b.cooldown === 0 && w.heroOpen) {
      const next = pickMove(b, dist, w);
      beginBossMove(b, next, w, 0);
    }
    return;
  }

  // ---- Crushing Jaw Slam: 3 staggered non-overlapping circles with guaranteed safe pockets ----
  if (b.move === 'jawSlam' && (b.state === 'tele' || b.state === 'active')) {
    const m = B.moves.jawSlam;
    let anyActive = false;
    for (const item of b.teles) {
      if (b.t < item.start) continue;
      if (!item.visible && b.t < item.end) {
        item.visible = true;
        // re-anchor later beats relative to current hero position while keeping >= 54 px from earlier circles!
        if (item.idx > 0) {
          const prev = b.teles.slice(0, item.idx).map((p) => p.tele);
          const ang = (item.idx === 1 ? 1 : -1) * 0.85;
          const baseDir = unit(w.hero.x - b.x, w.hero.y - b.y);
          const rx = baseDir[0] * Math.cos(ang) - baseDir[1] * Math.sin(ang);
          const ry = baseDir[0] * Math.sin(ang) + baseDir[1] * Math.cos(ang);
          let [cx, cy] = clampWalkable(w.hero.x + rx * 38, w.hero.y + ry * 32, w);
          for (const pt of prev) {
            const pdx = cx - pt.x, pdy = cy - pt.y, pd = Math.hypot(pdx, pdy);
            if (pd < m.r * 2 + 6) {
              const pu = unit(pdx || rx, pdy || ry);
              [cx, cy] = clampWalkable(pt.x + pu[0] * (m.r * 2 + 8), pt.y + pu[1] * (m.r * 2 + 8), w);
            }
          }
          item.tele.x = cx; item.tele.y = cy;
        }
      }
      if (b.t >= item.end) { item.visible = false; item.tele.flash = false; continue; }
      const T = item.tele;
      // beat 0 tracks hero gently until lock; later beats lock cleanly after their tracking window
      if (b.t <= item.lock) {
        if (item.idx === 0) {
          if (dist > 1) b.facing = facingOf(toHero[0], toHero[1]);
          T.x = w.hero.x; T.y = w.hero.y;
        }
        if (b.t === item.lock) { T.locked = true; T.lockTick = w.tick; }
      }
      const dur = Math.max(1, item.strike - item.start);
      T.progress = Math.min(1, (b.t - item.start) / dur);
      if (b.t >= item.strike && b.t < item.end) {
        anyActive = true;
        T.flash = true;
        if (!item.struck) {
          item.struck = true;
          w.emit({ type: 'strike', id: b.id, kind: 'xochitonal', boss: true, move: 'jawSlam', x: T.x, y: T.y });
          w.emit({ type: 'land', id: b.id, kind: 'xochitonal', boss: true, x: T.x, y: T.y });
        }
        if (!item.landed && telegraphAt(T, w.hero.x, w.hero.y) >= 0) {
          item.landed = true;
          b.tele = T; // expose the exact locked telegraph that struck to sim.js fairness check
          w.hitHero(b, [T.x, T.y], b.attackSpec);
        }
      }
    }
    b.state = anyActive ? 'active' : 'tele';
    const lastEnd = m.beats[m.beats.length - 1].end;
    if (b.t >= lastEnd) {
      b.tele = null; b.teles = [];
      go('recover');
    }
    return;
  }

  // ---- Standard single-shape telegraphs: fordCharge, tailLash, riverRipple, twinSurge, callCrossing ----
  const spec = b.attackSpec ?? B.moves[b.move];
  if (b.state === 'tele') {
    if (b.t <= spec.lock) {
      if (dist > 1) b.facing = facingOf(toHero[0], toHero[1]);
      Object.assign(b.tele, bossShape(b, b.move, toHero, [w.hero.x, w.hero.y], w, spec));
      if (b.t === spec.lock) { b.tele.locked = true; b.tele.lockTick = w.tick; }
    }
    b.tele.progress = Math.min(1, b.t / spec.telegraph);
    if (b.t >= spec.telegraph) {
      go('active');
      b.tele.flash = true;
      w.emit({ type: 'strike', id: b.id, kind: 'xochitonal', boss: true, move: b.move, x: b.x, y: b.y });
      const T = b.tele;
      b.stop = T.shape === 'line' && T.stone ? { x: T.x + T.dir[0] * T.reach, y: T.y + T.dir[1] * T.reach, dir: T.dir, cover: !!T.cover } : null;
    }
    return;
  }

  if (b.state === 'active') {
    const T = b.tele;
    let reached = true;
    if (b.move === 'callCrossing' && b.t === 1) {
      const liveAdds = (w.enemies ?? []).filter((e) => !e.boss && e.state !== 'dead').length;
      const toSummon = Math.max(0, Math.min(2, B.summonCap - liveAdds));
      const spawns = [];
      for (let i = 0; i < toSummon; i++) {
        const kind = (i + (w.rng.chance(0.5) ? 1 : 0)) % 2 === 0 ? 'bat' : 'spider';
        const ang = (i === 0 ? -1 : 1) * 1.15 + Math.atan2(toHero[1], toHero[0]);
        const [sx, sy] = clampWalkable(b.x + Math.cos(ang) * 56, b.y + Math.sin(ang) * 40, w, 28);
        spawns.push({ kind, x: sx, y: sy });
        w.spawnAdd?.(kind, sx, sy, { fromBoss: true });
      }
      b.summonCd = B.summonCooldown;
      if (spawns.length) w.emit({ type: 'bossSummon', id: b.id, kind: 'xochitonal', spawns, x: b.x, y: b.y });
    }
    if (T.shape === 'line') {
      const step = spec.reach / spec.active, run = T.run ?? T.reach;
      if (b.t === 1) b.along = Math.max(0, Math.min(run, (b.x - T.x) * T.dir[0] + (b.y - T.y) * T.dir[1]));
      const was = b.along;
      b.along = Math.max(0, Math.min(run, was + step + shove));
      b.x = T.x + T.dir[0] * b.along; b.y = T.y + T.dir[1] * b.along;
      const ah = (w.hero.x - T.x) * T.dir[0] + (w.hero.y - T.y) * T.dir[1];
      reached = ah >= Math.min(was, b.along) - B.r && ah <= Math.max(was, b.along) + B.r;
      // Hit test BEFORE pillar crash cancels active state (so a hero standing in front of the pillar still gets hit fairly)
      if (!b.landed && reached && telegraphAt(T, w.hero.x, w.hero.y) >= 0) {
        b.landed = true;
        w.hitHero(b, [b.px, b.py], spec);
      }
      if (T.stone && !T.met && b.along >= run) {
        T.met = true;
        w.emit({ type: 'stopped', id: b.id, kind: 'xochitonal', boss: true, x: b.stop.x, y: b.stop.y, dir: T.dir });
        // SIGNATURE MECHANIC: crashing a Ford Charge / Twin Surge into a tall basalt cover pillar self-staggers Xochitonal!
        if (T.cover) {
          b.tele = null; b.teles = [];
          b.poise = Math.max(0, b.poise - B.pillarPoiseLoss);
          b.hp = Math.max(1, b.hp - B.pillarSelfDamage);
          b.pillarStunned = true;
          b.staggerTicks = B.pillarStagger;
          b.flash = 6;
          go('stagger');
          w.emit({ type: 'bossWallCrash', id: b.id, kind: 'xochitonal', x: b.stop.x, y: b.stop.y, dir: T.dir, damage: B.pillarSelfDamage, poiseLoss: B.pillarPoiseLoss });
          if (b.poise <= 0) {
            b.poise = B.poiseMax;
            b.poiseBroken = true;
            w.emit({ type: 'staggerBreak', id: b.id, kind: 'xochitonal', boss: true, x: b.x, y: b.y });
          }
          return;
        }
      }
    } else if (!b.landed && reached && telegraphAt(T, w.hero.x, w.hero.y) >= 0) {
      b.landed = true;
      w.hitHero(b, [T.x, T.y], spec);
    }
    if (b.t >= spec.active) {
      // Twin Surge Phase 2: chain directly into Surge 2 if Surge 1 did not crash into a pillar
      if (b.move === 'twinSurge' && b.comboStep === 0) {
        beginBossMove(b, 'twinSurge', w, 1);
        return;
      }
      b.tele = null; b.teles = [];
      go('recover');
    }
    return;
  }

  if (b.state === 'recover') {
    const rec = spec?.recovery ?? 52;
    if (b.t >= rec) {
      b.move = null; b.attackSpec = null; b.stop = null;
      if (b.pendingPhase2 && b.phase === 1) { enterPhase2(b, w); return; }
      go('idle');
      b.cooldown = w.rng.int(b.phase >= 2 ? 32 : 44, b.phase >= 2 ? 62 : 78);
    }
  }
}

/**
 * A blow from the hero onto Xochitonal. Returns true if it killed the boss.
 * @param {ReturnType<typeof spawnBoss>} b @param {{ damage: number, knockback?: number, poise?: number }} hit @param {number[]} dir @param {any} w
 */
export function strikeBoss(b, hit, dir, w) {
  const B = BOSS_XOCHITONAL;
  if (!b || b.state === 'dead' || b.state === 'spawn') return false;
  const open = b.state === 'recover' || b.state === 'stagger';
  const mult = b.state === 'roar' ? 0.35 : b.pillarStunned ? 1.35 : open ? 1.15 : 1;
  const dealt = Math.max(1, Math.round(hit.damage * mult));
  b.hp -= dealt;
  b.flash = 4;

  // Heavy body resists most knockback; never shoved off a committed charge lane
  const k = (hit.knockback ?? 0) * 0.08;
  b.vx += dir[0] * k; b.vy += dir[1] * k;

  if (b.hp <= 0) {
    b.hp = 0; b.tele = null; b.teles = []; b.state = 'dead'; b.t = 0; b.dead = 0;
    w.emit({ type: 'bossDead', id: b.id, kind: 'xochitonal', x: b.x, y: b.y, chalchihuitl: B.chalchihuitl });
    return true;
  }

  // Phase 2 threshold check: defer roar if currently staggered so player keeps their punish window!
  if (b.phase === 1 && b.hp <= b.maxHp * B.phase2Ratio) {
    if (b.state === 'stagger') b.pendingPhase2 = true;
    else if (b.state !== 'roar') enterPhase2(b, w);
  }

  // Cumulative poise depletion
  if (b.state !== 'roar' && b.state !== 'stagger') {
    const poiseDmg = hit.poise ?? hit.damage * 0.65;
    b.poise -= poiseDmg;
    if (b.poise <= 0) {
      b.poise = B.poiseMax;
      b.tele = null; b.teles = [];
      b.pillarStunned = false;
      b.poiseBroken = true;
      b.staggerTicks = B.stagger;
      b.state = 'stagger'; b.t = 0;
      w.emit({ type: 'staggerBreak', id: b.id, kind: 'xochitonal', boss: true, x: b.x, y: b.y });
    }
  }
  return false;
}

/**
 * Validate every Xochitonal move against Chthonia's fairness invariants.
 * Returns array of problem strings (empty = all pass).
 */
export function validateBoss() {
  const out = [];
  for (const [k, m] of Object.entries(BOSS_XOCHITONAL.moves)) {
    if (m.telegraph < TOKENS.minTelegraph) out.push(`boss.${k}: telegraph ${m.telegraph} < ${TOKENS.minTelegraph}`);
    if (m.telegraph - m.lock < TOKENS.minWarning) out.push(`boss.${k}: warning ${m.telegraph - m.lock} < ${TOKENS.minWarning}`);
    if (m.recovery < 40) out.push(`boss.${k}: recovery ${m.recovery} < 40`);
    if (m.followupTelegraph !== undefined) {
      if (m.followupTelegraph < TOKENS.minTelegraph) out.push(`boss.${k} followup: telegraph ${m.followupTelegraph} < ${TOKENS.minTelegraph}`);
      if (m.followupTelegraph - m.followupLock < TOKENS.minWarning) out.push(`boss.${k} followup: warning ${m.followupTelegraph - m.followupLock} < ${TOKENS.minWarning}`);
    }
    if (m.beats) {
      for (let i = 0; i < m.beats.length; i++) {
        const bt = m.beats[i];
        if (bt.strike - bt.start < TOKENS.minTelegraph) out.push(`boss.${k}[${i}]: telegraph ${bt.strike - bt.start} < ${TOKENS.minTelegraph}`);
        if (bt.strike - bt.lock < TOKENS.minWarning) out.push(`boss.${k}[${i}]: warning ${bt.strike - bt.lock} < ${TOKENS.minWarning}`);
      }
    }
    if (m.shape === 'ring') {
      if (m.r <= m.innerR + 8) out.push(`boss.${k}: ring too thin`);
      if ((m.telegraph - m.lock) * 1.6 < (m.r - m.innerR) * 0.5) out.push(`boss.${k}: ring cannot be exited after lock`);
    }
  }
  return out;
}
