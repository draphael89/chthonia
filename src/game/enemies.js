// The creatures of the death lord, as state machines. Each one is slow to commit and plain
// about it: it takes a token, shows exactly what it will hit and when (the telegraph), does
// it, and then stands open for long enough to be punished. Numbers live in fight-tuning.js.
// Supports five Mictlan creatures (centipede, owl, scorpion, spider, bat), Elite modifiers
// with upgraded second attack beats, cumulative poise/stagger, wall-slam detection, and
// status slots. Preserves D-48 (scorpion walks round rock) and D-49 (straight stone-clipped lunge).
// DOM-free and deterministic: the page and the bots run the same code.

import { ENEMIES, ELITE, TOKENS } from './fight-tuning.js';
import { telegraphAt, shadedAt } from './telegraph.js';

const TAU = Math.PI * 2;
const WALL_SLAM_SPEED = 2.4;
const WALL_SLAM_CD = 20;
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
/** 8-way facing (0 = south, 2 = east, 4 = north, 6 = west) for a direction on the ground */
export const facingOf = (x, y) => ((Math.round(Math.atan2(x, y) / (Math.PI / 4)) % 8) + 8) % 8;

/**
 * Create a new enemy of `kind` at (x, y).
 * @param {number} id @param {string} kind @param {number} x @param {number} y @param {any} rng
 * @param {{ elite?: boolean }} [opts]
 */
export function spawnEnemy(id, kind, x, y, rng, opts = {}) {
  const d = ENEMIES[kind];
  const elite = !!opts.elite;
  const maxHp = Math.round(d.hp * (elite ? ELITE.hpMul : 1));
  const poiseMax = Math.round((d.poiseMax ?? d.poise * 2) * (elite ? ELITE.poiseMul : 1));
  return {
    id, kind, r: d.r, elite, boss: false,
    x, y, px: x, py: y, z: d.hover ?? 0, pz: d.hover ?? 0, vx: 0, vy: 0, facing: 0,
    hp: maxHp, maxHp, poise: poiseMax, poiseMax,
    state: 'spawn', t: 0, age: 0, flash: 0, token: false, cooldown: rng.int(20, 70),
    strafe: rng.chance(0.5) ? 1 : -1, strafeT: rng.int(50, 120),
    /** asking for a turn, and how long since its last one ended: the longest wait is served first */
    wants: false, waited: 0, along: 0,
    /** the attack in progress: its drawn shape, when it locked, and whether it has landed */
    tele: null, attackSpec: null, landed: false, dead: 0,
    /** its last sweep was caught by tall stone (the hero in reach, and in the stone's shade): it comes round before it sweeps again */
    wary: false, caught: false, side: 0,
    /** where its lunge met something solid, and the way it was going: set as it strikes, kept until it is up again (the drawing bunches against it) */
    stop: null, hitWallAt: -1,
    /** elite follow-up beat index (0 = opening beat, 1 = upgraded elite beat) */
    comboStep: 0,
    /** spider alternates Web Snare and Fang Pounce */
    nextWeb: kind === 'spider',
    /** bat agile flanking retreat ticks after recovery */
    flankT: 0, flankDir: [0, 0],
    /** poise-break flag, wall-slam cooldown, and elemental status slots */
    poiseBroken: false, wallSlamCd: 0,
    status: { burn: null, bleed: null, gale: null, mark: null },
  };
}

/**
 * The lunge's one path: from (x, y) along `dir`, how far the body can go before it meets anything solid or the room's
 * edge. What is marched, a pixel at a time, is the front that contact uses: the nose, the body's radius ahead of its
 * middle. It stops where the nose is in something solid, or where the body is pinched: solid on both sides at once,
 * 0.4 r from the nose, a gap narrower than the body. Stone on one side only does not stop it. It scrapes past, as a
 * walker's side does (D-49: stopping at any touch of a side ended four lunges in ten in open clay).
 * @param {number} x @param {number} y @param {number[]} dir @param {{ r: number, attack?: any }} d @param {any} w @param {any} [attackOverride]
 * @returns {{ reach: number, run: number, stone: boolean, cover: boolean }}
 */
export function laneOf(x, y, dir, d, w, attackOverride = null) {
  const a = attackOverride ?? d.attack, h = d.r * 0.4, far = a.reach + d.r;
  const pt = (f, k) => [Math.round(x + dir[0] * f - dir[1] * k), Math.round(y + dir[1] * f + dir[0] * k)];
  const solid = (f, k) => { const [px, py] = pt(f, k); return w.solidAt(px, py); };
  const isCov = (f, k) => { if (!w.coverAt) return false; const [px, py] = pt(f, k); return !!w.coverAt(px, py); };
  let face = far + 1;                                                // the first distance at which the front is stopped
  for (let f = 1; f <= far && face > far; f++) if (solid(f, 0) || (solid(f, -h) && solid(f, h))) face = f;
  let edge = 0;                                                      // how far the middle can go inside the room
  while (edge < a.reach) { const cx = x + dir[0] * (edge + 1), cy = y + dir[1] * (edge + 1); if (cx < 8 || cy < 4 || cx > w.bounds.w - 8 || cy > w.bounds.h - 6) break; edge++; }
  const run = Math.min(a.reach, Math.max(0, face - 1 - d.r), edge);
  // (`stone`: something solid cut it short, so there is a face to be drawn against; the room's edge alone is not one)
  const stone = run < a.reach && face - 1 - d.r <= edge;
  const cover = stone && (isCov(face, 0) || isCov(face, -h) || isCov(face, h) || isCov(face + 1, 0));
  return { run, reach: Math.min(a.reach, face - 1, edge + d.r), stone, cover };
}

/** resolve the attack specification for this enemy's current beat (base, web snare, or elite follow-up) */
function selectAttack(e, d, dist, comboStep = 0) {
  const dmgMul = e.elite ? ELITE.damageMul : 1;
  const scale = (base, extra = {}) => (dmgMul === 1 && !Object.keys(extra).length ? base : { ...base, ...extra, damage: Math.round((extra.damage ?? base.damage) * dmgMul) });
  if (comboStep === 1 && e.elite) {
    const f = { telegraph: ELITE.followupTelegraph, lock: ELITE.followupLock };
    if (e.kind === 'spider') return scale(d.attack, f);                        // Elite Spider: Web Snare -> Fang Pounce!
    if (e.kind === 'scorpion') return scale(d.attack, { ...f, r: 52 });        // Elite Scorpion: Double-Sweep (wider 2nd arc)!
    if (e.kind === 'owl') return scale(d.attack, { ...f, r: 26 });             // Elite Owl: Split-Stoop!
    if (e.kind === 'bat') return scale(d.attack, { ...f, innerR: 26, r: 70 }); // Elite Bat: Double-Ring (outer echo wave)!
    return scale(d.attack, f);                                                 // Elite Centipede: Rapid Double-Lunge!
  }
  if (e.kind === 'spider' && d.webAttack && e.nextWeb && dist >= 34) return scale(d.webAttack);
  return scale(d.attack);
}

/** the shape an enemy's attack will hit, from where it stands toward a direction or point */
function shapeFor(e, d, a, dir, at, w) {
  // a circle is either dropped on the hero (diver's mark / spider web snare) or swept around the enemy itself
  if (a.shape === 'circle' && a.self) {
    // swept along the ground, so tall stone shelters what is behind it: the shade is part of the
    // shape, always set (null with no cover in reach) and made again whenever the centre moves
    const was = e.tele?.shade, shade = was && was.cx === e.x && was.cy === e.y ? was : w.shadeAt?.(e.x, e.y, a.r) ?? null;
    return { shape: 'circle', self: true, x: e.x, y: e.y, r: a.r, shade };
  }
  if (a.shape === 'circle') return { shape: 'circle', self: false, web: !!a.web, x: at[0], y: at[1], r: a.r };
  if (a.shape === 'ring') return { shape: 'ring', self: !!a.self, x: a.self ? e.x : at[0], y: a.self ? e.y : at[1], innerR: a.innerR ?? 0, r: a.r, shade: null };
  // a lunge's lane ends where its body would: it is clipped while it still follows, so it does not shorten on the lock tick
  if (a.shape === 'line') return { shape: 'line', x: e.x, y: e.y, dir, width: a.width, ...laneOf(e.x, e.y, dir, d, w, a) };
  const shade = a.self ? (w.shadeAt?.(e.x, e.y, a.reach) ?? null) : null;
  return { shape: 'cone', self: !!a.self, x: e.x, y: e.y, dir, reach: a.reach, half: (a.half * Math.PI) / 180, shade };
}

/** start an elite enemy's upgraded second attack beat without releasing its token */
function beginFollowup(e, d, dist, toHero, w) {
  const a = selectAttack(e, d, dist, 1);
  e.comboStep = 1;
  e.attackSpec = a;
  e.tele = { ...shapeFor(e, d, a, toHero, [w.hero.x, w.hero.y], w), progress: 0, locked: false, lockTick: -1, start: w.tick };
  e.landed = false; e.along = 0; e.stop = null; e.hitWallAt = -1;
  e.state = 'tele'; e.t = 0;
  if (d.flies && d.hover) e.z = Math.max(e.z, d.hover * 1.15);
  w.emit({ type: 'tele', id: e.id, kind: e.kind, elite: true, x: e.x, y: e.y });
}

/**
 * Advance one enemy by one tick.
 * @param {ReturnType<typeof spawnEnemy>} e
 * @param {{ tick: number, hero: { x: number, y: number }, heroOpen: boolean, tokens: { max: number, held: Set<number>, lastStart: number },
 *   rng: any, solidAt: (x: number, y: number) => boolean, coverAt?: (x: number, y: number) => boolean,
 *   bounds: { w: number, h: number }, emit: (ev: any) => void, addWeb?: (web: any) => void,
 *   onWallSlam?: (e: any, speed: number, dir: number[], isCover: boolean) => void,
 *   shadeAt?: (x: number, y: number, r: number) => any, sight?: (e: any) => boolean, sideToClear?: (e: any) => number,
 *   hitHero: (e: any, from: number[], attackSpec?: any) => void }} w
 */
export function updateEnemy(e, w) {
  const d = ENEMIES[e.kind], a = e.attackSpec ?? d.attack;
  e.px = e.x; e.py = e.y; e.pz = e.z; e.t++; e.age++;
  if (e.flash > 0) e.flash--;
  if (e.wallSlamCd > 0) e.wallSlamCd--;
  const hx = w.hero.x - e.x, hy = w.hero.y - e.y, dist = Math.hypot(hx, hy), toHero = unit(hx, hy);
  const release = () => { if (e.token) { e.token = false; w.tokens.held.delete(e.id); } };
  const go = (state) => { e.state = state; e.t = 0; };
  const move = (dx, dy, shoveSpeed = 0) => {
    // knockback and walking both stop at anything solid; a flier only stops at the room's edge
    let slammed = false;
    for (const [mx, my] of [[dx, 0], [0, dy]]) {
      const nx = e.x + mx, ny = e.y + my;
      const sx = Math.round(nx + Math.sign(mx) * d.r * 0.6), sy = Math.round(ny + Math.sign(my) * d.r * 0.4);
      const outBounds = nx < 8 || ny < 4 || nx > w.bounds.w - 8 || ny > w.bounds.h - 6;
      const hitX = !d.flies && w.solidAt(sx, Math.round(ny));
      const hitY = !d.flies && w.solidAt(Math.round(nx), sy);
      const blocked = outBounds || hitX || hitY;
      if (!blocked) { e.x = nx; e.y = ny; }
      else if (!slammed && !d.flies && !outBounds && shoveSpeed >= WALL_SLAM_SPEED && e.wallSlamCd <= 0) {
        slammed = true;
        e.wallSlamCd = WALL_SLAM_CD;
        const bx = hitX ? sx : Math.round(nx), by = hitX ? Math.round(ny) : sy;
        const isCover = !!w.coverAt?.(bx, by);
        const sdir = unit(e.vx, e.vy);
        if (w.onWallSlam) {
          w.onWallSlam(e, shoveSpeed, sdir, isCover);
        } else if (isCover) {
          e.hp -= 14; e.flash = 4; e.poise = Math.max(0, e.poise - 20);
          w.emit({ type: 'wallSlam', id: e.id, kind: e.kind, x: e.x, y: e.y, dir: sdir, damage: 14 });
          if (e.hp <= 0) { release(); e.tele = null; e.state = 'dead'; e.t = 0; e.dead = 0; }
          else if (e.poise <= 0) { release(); e.tele = null; e.poise = e.poiseMax; e.poiseBroken = true; go('stagger'); w.emit({ type: 'staggerBreak', id: e.id, kind: e.kind, x: e.x, y: e.y }); }
        }
        e.vx *= 0.25; e.vy *= 0.25;
      }
    }
  };
  // whatever else is happening, a shove carries through and dies away. A body in its lunge is committed to
  // its lane: a blow moves it along that lane, never off it
  const lunging = e.state === 'active' && a.shape === 'line' && !!e.tele;
  let shove = 0;
  if (e.vx || e.vy) {
    const spd = Math.hypot(e.vx, e.vy);
    if (lunging) shove = e.vx * e.tele.dir[0] + e.vy * e.tele.dir[1]; else move(e.vx, e.vy, spd);
    e.vx *= 0.78; e.vy *= 0.78; if (Math.abs(e.vx) + Math.abs(e.vy) < 0.15) e.vx = e.vy = 0;
  }

  if (e.state === 'dead') { e.dead++; return; }
  if (e.state === 'spawn') { if (e.t >= d.spawn) go('idle'); return; }
  if (e.state === 'stagger') { if (e.t >= d.stagger) { e.poiseBroken = false; go('idle'); e.cooldown = 30; } return; }

  if (e.state === 'idle') {
    if (dist > 1) e.facing = facingOf(toHero[0], toHero[1]);
    if (e.cooldown > 0) e.cooldown--;
    // hold a preferred distance and circle, so the ones waiting their turn are still alive on screen
    const [near, far] = d.band, sp = (d.speed * (e.elite ? ELITE.speedMul : 1)) / 60;
    const plan = e.kind === 'spider' ? selectAttack(e, d, dist, 0) : d.attack;
    if (--e.strafeT <= 0) { e.strafe = -e.strafe; e.strafeT = w.rng.int(60, 150); }
    let mx = 0, my = 0;
    const ready = e.cooldown === 0 && e.age >= TOKENS.fresh;
    const selfFlyer = !!(d.flies && plan.self);
    // Bat agile flanking retreat right after recovery (stays over walkable ground so melee can always reach it)
    if (e.flankT > 0) {
      e.flankT--;
      const fx = e.flankDir[0] * sp * 1.35, fy = e.flankDir[1] * sp * 1.35;
      if (selfFlyer && w.solidAt(Math.round(e.x + fx * 6), Math.round(e.y + fy * 6))) {
        e.flankT = 0;
      } else {
        move(fx, fy);
      }
      if (d.hover) e.z += (d.hover - e.z) * 0.16;
      e.waited++;
      e.wants = false;
      return;
    }
    // One sweep into stone teaches it. It does not swing at the rock again: it comes round a
    // shoulder by the way a walker would (the cooldown runs while it walks), and it asks for its
    // next turn only when its whole body has a clear line to the hero, so the player sees it
    // clear the edge before the tail goes up. Having come round it stands its ground: no
    // circling back behind the stone, no backing off.
    if (e.wary) {
      const sees = w.sight ? w.sight(e) : true;
      if (!sees) {
        // far off it takes the walker's path round. Close in, that path has nothing more to say (it is
        // beside the hero with a corner of stone still in the line): it steps sideways, the way that
        // clears the stone soonest, and keeps to that way until it can see or is far off again
        if (e.side && dist > 40) e.side = 0;
        let way = e.side || dist <= 24 ? null : w.path(e);
        if (!way) { e.side ||= (w.sideToClear ? w.sideToClear(e) : 0) || 1; way = [-toHero[1] * e.side, toHero[0] * e.side]; }
        mx = way[0]; my = way[1];
      } else {
        e.side = 0;
        if (dist > plan.range - 4) { mx = toHero[0]; my = toHero[1]; }
      }
      const fromX = e.x, fromY = e.y;
      move(mx * sp, my * sp);
      if (e.side && e.x === fromX && e.y === fromY) e.side = -e.side;         // that way is walled: the other
      e.waited++;
      e.wants = sees && ready && w.heroOpen && dist <= plan.range;
      return;
    }
    // when its turn could come, it closes to striking distance instead of idling out of reach forever
    // when it has to come to the hero it walks the way round (w.path), not into the shelf
    const overSolid = selfFlyer && w.solidAt(Math.round(e.x), Math.round(e.y));
    if (overSolid || dist > far || (ready && dist > plan.range - 4)) { const way = (!d.flies && dist > 28 && w.path(e)) || toHero; mx = way[0]; my = way[1]; }
    else if (dist < near && !ready) { mx = -toHero[0] * 0.7; my = -toHero[1] * 0.7; }
    else { mx = -toHero[1] * e.strafe * 0.55; my = toHero[0] * e.strafe * 0.55; }
    if (selfFlyer && !overSolid && w.solidAt(Math.round(e.x + mx * sp * 4), Math.round(e.y + my * sp * 4))) {
      mx = toHero[0] * 0.5; my = toHero[1] * 0.5;
    }
    move(mx * sp, my * sp);
    if (d.hover) e.z += (d.hover - e.z) * 0.12;
    e.waited++;
    // it asks; the fight (sim.js) grants turns, oldest wait first, so none is starved
    // a self-centered flyer (bat) must swoop over walkable ground before attacking so melee can always punish it
    e.wants = ready && w.heroOpen && dist <= plan.range && (!selfFlyer || !w.solidAt(Math.round(e.x), Math.round(e.y)));
    return;
  }

  if (e.state === 'tele') {
    // until the lock it follows the hero, so standing still is never safe; after it, the shape is a promise
    if (e.t <= a.lock) {
      if (dist > 1) e.facing = facingOf(toHero[0], toHero[1]);
      Object.assign(e.tele, shapeFor(e, d, a, toHero, [w.hero.x, w.hero.y], w));
      if (e.t === a.lock) { e.tele.locked = true; e.tele.lockTick = w.tick; }
    }
    if (a.shape === 'circle' && !a.self && !a.web) {                 // the diver climbs over its mark
      e.x += (e.tele.x - e.x) * 0.1; e.y += (e.tele.y - e.y) * 0.1; e.z += ((d.hover ?? 0) * 1.5 - e.z) * 0.1;
    } else if (a.shape === 'ring' && d.hover) {                      // the bat rises slightly to emit its sonic pulse
      e.z += (d.hover * 1.25 - e.z) * 0.12;
    }
    e.tele.progress = Math.min(1, e.t / a.telegraph);
    // the shape turns pale on exactly the ticks it can hurt, never before: what is seen and what is true are one tick
    if (e.t >= a.telegraph) {
      go('active'); e.tele.flash = true; w.emit({ type: 'strike', id: e.id, kind: e.kind, x: e.x, y: e.y });
      const T = e.tele; e.stop = T.shape === 'line' && T.stone ? { x: T.x + T.dir[0] * T.reach, y: T.y + T.dir[1] * T.reach, dir: T.dir } : null;
      e.hitWallAt = -1;
    }
    return;
  }

  if (e.state === 'active') {
    const T = e.tele;
    let reached = true;
    if (a.shape === 'line') {
      // the lunge: the body travels the drawn lane and nothing else. One straight path, set when the shape
      // locked: it ends where the lane ends, with the body's front against whatever cut it short. It is
      // placed by how far along it is, never stepped axis by axis, so it cannot slide off its own line
      const step = a.reach / a.active, run = T.run ?? T.reach;
      // (a shove or a neighbour may have moved it since the lock: it starts from the nearest point of its lane)
      if (e.t === 1) e.along = Math.max(0, Math.min(run, (e.x - T.x) * T.dir[0] + (e.y - T.y) * T.dir[1]));
      const was = e.along;
      e.along = Math.max(0, Math.min(run, was + step + shove));
      e.x = T.x + T.dir[0] * e.along; e.y = T.y + T.dir[1] * e.along;
      if (T.stone && !T.met && e.along >= run) { T.met = true; e.hitWallAt = e.t; w.emit({ type: 'stopped', id: e.id, kind: e.kind, x: e.stop.x, y: e.stop.y, dir: T.dir }); }
      // swept, not sampled: whatever the body passed over this tick, even if neither end touches it
      const ah = (w.hero.x - T.x) * T.dir[0] + (w.hero.y - T.y) * T.dir[1];
      reached = ah >= Math.min(was, e.along) - d.r && ah <= Math.max(was, e.along) + d.r;
    } else if (a.shape === 'circle' && !a.self && !a.web) {
      e.x = T.x; e.y = T.y; e.z = Math.max(0, e.z - (d.hover ?? 0) * 1.5 / Math.max(1, a.active - 2));
      reached = e.t >= a.active - 2;                                 // it lands at the end of the stoop
      if (e.t === a.active - 2) w.emit({ type: 'land', id: e.id, kind: e.kind, x: T.x, y: T.y });
    } else if (a.web && e.t === 1) {
      // spider casts a persistent pale web snare on the locked spot (slows hero, clearable by dodge)
      const web = { id: e.id, kind: e.kind, x: T.x, y: T.y, r: a.webR ?? a.r, ticks: a.webTicks ?? 240, maxTicks: a.webTicks ?? 240 };
      if (w.addWeb) w.addWeb(web);
      else w.emit({ type: 'web', id: e.id, kind: e.kind, x: web.x, y: web.y, r: web.r, ticks: web.ticks });
    } else if (a.shape === 'ring' && d.hover) {
      // bat swoops low as the sonic ring expands, leaving itself open to melee punish in the safe eye
      e.z = Math.max(3, e.z - (d.hover * 0.9) / Math.max(1, a.active));
    }
    // it hurts only inside the shape that was drawn, and only once
    if (!e.landed && reached && telegraphAt(T, w.hero.x, w.hero.y) >= 0) {
      e.landed = true; w.hitHero(e, a.shape === 'circle' || a.shape === 'ring' ? [T.x, T.y] : [e.px, e.py], a);
    }
    // a sweep the stone caught: the hero was in reach and in the stone's shade as it struck
    if (a.self && a.shape === 'circle' && e.t === 1 && Math.hypot(w.hero.x - T.x, w.hero.y - T.y) <= T.r && shadedAt(T, w.hero.x, w.hero.y)) e.caught = true;
    if (e.t >= a.active) {
      // caught: it has learned, and comes round. A sweep with nothing in its way, hit or miss, and it fights as before
      if (a.self && a.shape === 'circle') { e.wary = e.caught && !e.landed; e.caught = false; e.side = 0; }
      if (e.kind === 'spider') e.nextWeb = !a.web;
      // Elite upgraded beat: chains into a second fair telegraphed strike (unless scorpion sweep was caught by cover!)
      if (e.elite && e.comboStep === 0 && !e.wary) {
        beginFollowup(e, d, dist, toHero, w);
        return;
      }
      release(); e.tele = null; e.comboStep = 0; go('recover'); if (a.shape === 'circle' && !a.self && !a.web) e.z = 0;
    }
    return;
  }

  if (e.state === 'recover') {                                       // open: it cannot move, turn or attack
    if (e.t >= a.recovery) {
      go('idle');
      e.cooldown = w.rng.int(40, 90);
      e.stop = null; e.hitWallAt = -1; e.attackSpec = null; e.poiseBroken = false;
      // Underworld Bat performs an agile flanking retreat once recovery finishes
      if (e.kind === 'bat') {
        const side = e.strafe || 1;
        e.flankDir = unit(-toHero[0] * 0.65 - toHero[1] * side * 0.75, -toHero[1] * 0.65 + toHero[0] * side * 0.75);
        e.flankT = 26;
      }
    }
  }
}

/** grant this enemy its turn: it takes a token and starts to show what it will do */
export function beginAttack(e, w) {
  const d = ENEMIES[e.kind], hx = w.hero.x - e.x, hy = w.hero.y - e.y, dist = Math.hypot(hx, hy), toHero = unit(hx, hy);
  const a = selectAttack(e, d, dist, 0);
  e.token = true; e.wants = false; e.waited = 0; e.comboStep = 0; e.attackSpec = a;
  w.tokens.held.add(e.id); w.tokens.lastStart = w.tick;
  e.tele = { ...shapeFor(e, d, a, toHero, [w.hero.x, w.hero.y], w), progress: 0, locked: false, lockTick: -1, start: w.tick };
  e.landed = false; e.along = 0; e.stop = null; e.hitWallAt = -1; e.state = 'tele'; e.t = 0;
  w.emit({ type: 'tele', id: e.id, kind: e.kind, elite: e.elite, x: e.x, y: e.y });
}

/**
 * A blow from the hero. Returns true if it killed.
 * @param {ReturnType<typeof spawnEnemy>} e @param {{ damage: number, knockback: number, poise?: number }} hit @param {number[]} dir @param {any} w
 */
export function strikeEnemy(e, hit, dir, w) {
  const d = ENEMIES[e.kind];
  if (e.state === 'dead' || e.state === 'spawn') return false;
  const open = e.state === 'recover' || e.state === 'stagger';
  e.hp -= hit.damage * (open ? d.openBonus ?? 1 : 1);
  e.flash = 4;
  const heavy = hit.damage >= d.poise, k = (heavy ? 1 : 0.5) * hit.knockback * 0.24;
  e.vx += dir[0] * k; e.vy += dir[1] * k;
  if (e.hp <= 0) {
    if (e.token) { e.token = false; w.tokens.held.delete(e.id); }
    e.tele = null; e.attackSpec = null; e.state = 'dead'; e.t = 0; e.dead = 0;
    return true;
  }
  // cumulative poise depletion: triggers a full Poise Break stagger when depleted
  let brokePoise = false;
  if (e.poiseMax > 0 && e.state !== 'stagger') {
    const poiseDmg = hit.poise ?? hit.damage * 0.6;
    e.poise -= poiseDmg;
    if (e.poise <= 0) {
      e.poise = e.poiseMax;
      e.poiseBroken = true;
      brokePoise = true;
    }
  }
  // only a blow at least as heavy as its poise (or a full Poise Break) interrupts a wind-up
  if (brokePoise || (heavy && e.state === 'tele')) {
    if (e.token) { e.token = false; w.tokens.held.delete(e.id); }
    e.tele = null; e.attackSpec = null; e.comboStep = 0;
    e.state = 'stagger'; e.t = 0; e.wary = false; e.caught = false; e.side = 0;
    if (brokePoise) w.emit?.({ type: 'staggerBreak', id: e.id, kind: e.kind, x: e.x, y: e.y });
  }
  return false;
}

/** does the hero's swing (a sector at their feet) reach this enemy's or boss's body? */
export function arcHits(hero, facingDir, reach, halfDeg, e) {
  const r = e.r ?? ENEMIES[e.kind]?.r ?? 12;
  const dx = e.x - hero.x, dy = e.y - hero.y, dist = Math.hypot(dx, dy);
  if (dist - r > reach) return false;
  if (dist < r + 2) return true;
  const ang = Math.acos(Math.max(-1, Math.min(1, (dx * facingDir.x + dy * facingDir.y) / dist)));
  return ang <= (halfDeg * Math.PI) / 180 + Math.asin(Math.min(1, r / dist));
}
void TAU;
