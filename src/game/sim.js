// The fight, as a pure simulation: hero, enemies, hits, tokens and waves, one fixed tick at a
// time, and the shape of a run round them (D-51): arrive at the room's edge, wake the bank at the
// fire, twelve waves, the quiet, and the crossing with the dog. No drawing and no sound happen here; the game reads `events` after each step and
// makes them seen and heard, and the bots (tools/bots.mjs) play this same code headlessly.
// Deterministic: the same seed and the same inputs give the same fight, on any machine.

import { createRng, hashInts } from '../engine/rng.js';
import { STEP } from '../engine/loop.js';
import { createPlayer, facingVec, feetBlocked as boxBlocked } from './player.js';
import { BUFFER, HERO_STATS, HITS, FEEDBACK } from './tuning.js';
import { ENEMIES, TOKENS, WAVES, DESCENT, tokensFor, fireReach, wakes } from './fight-tuning.js';
import { spawnEnemy, updateEnemy, strikeEnemy, beginAttack, arcHits, facingOf } from './enemies.js';
import { telegraphAt } from './telegraph.js';
import { buildNav } from './nav.js';
import { createDog, updateDog, approaching } from './dog.js';

/**
 * @param {{ seed: number, room: ReturnType<import('../world/room.js').buildRoom>, waves?: boolean, holds?: number }} o
 *   waves: false gives a calm room with nothing in it, the hero beside the fire and the dog as it
 *   always was (art, the tour, staged checks); otherwise a descent, from the room's arrival. holds: scales how long the world freezes
 *   on a blow and how long it runs slow (1 by default; 0.5 with reduced motion)
 */
export function createSim(o) {
  const room = o.room, rng = createRng(hashInts(o.seed, 0xc0ba7));
  const player = createPlayer(), hold = (n) => Math.ceil(n * S.holds);
  const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  const calm = o.waves === false;
  // A descent begins at the room's arrival (the west entrance unless moved), facing east toward
  // the fire that was lit for them; nothing rises until they reach it (D-51).
  if (!calm) { const A = room.sockets.arrival ?? room.sockets.entrance; player.place(A.x, A.y); player.facing = 2; }
  // A calm room shows the hero beside that fire, in its light and facing out of the picture, so
  // the first thing seen is who you are. (The first clear spot of a few tried around the hearth;
  // the way in at the room's edge if none is.) Art captures and blind tests depend on this start.
  else {
    const F = room.sockets.fire, tries = [[0, 26], [26, 18], [-26, 18], [0, 34], [38, 8], [-38, 8]];
    const spot = tries.map(([dx, dy]) => [F.x + dx, F.y + dy]).find(([x, y]) => !boxBlocked(x, y, solidAt)) ?? [room.sockets.entrance.x, room.sockets.entrance.y];
    player.place(spot[0], spot[1]); player.facing = 0;
  }

  /** the hero's feet box against the room (the same box player.js walks with) */
  const feetBlocked = (x, y) => boxBlocked(x, y, solidAt);
  /**
   * Cover. Stone that stands as tall as the hero's shoulder (room.cover) stops a blade: a swing
   * lands only if a straight path on the ground from the hero to some part of the enemy's body
   * is clear of it. Returns the first covered pixel on the way from (x0, y0) to (x1, y1), or
   * null; the last `skip` px before the far end are not tested (the body being reached for).
   */
  const coverBetween = (x0, y0, x1, y1, skip = 0) => {
    if (!room.cover) return null;
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d);
    for (let k = 1; k < n - skip; k++) { const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n); if (room.cover[y * room.w + x]) return [x, y]; }
    return null;
  };
  /**
   * Is this enemy sheltered from the hero? Three paths are tried: to the middle of its body and
   * to either flank, so one that shows round the edge of a stone can still be cut. Returns
   * null if any is clear, else where the middle path meets the stone.
   */
  const sheltered = (e) => {
    const r = ENEMIES[e.kind].r, dx = e.x - player.x, dy = e.y - player.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const mid = coverBetween(player.x, player.y, e.x, e.y, r);
    if (!mid) return null;
    for (const side of [0.8, -0.8]) if (!coverBetween(player.x, player.y, e.x + nx * r * side, e.y + ny * r * side, 2)) return null;
    return mid;
  };
  const nav = buildNav(room);
  /** every pixel of cover, listed once (x, y pairs): a sweep asks which of them stand within its reach */
  const coverPts = []; if (room.cover) for (let i = 0; i < room.cover.length; i++) if (room.cover[i]) coverPts.push(i % room.w, (i / room.w) | 0);
  /**
   * What tall stone shelters from something swept along the ground round (cx, cy): every pixel
   * within r whose straight path from the centre crosses cover (coverBetween, the test a blade's
   * path is put to), and the stone itself. Null when no cover stands in reach, which is most of
   * the time. Asked once per wind-up, and again only if the sweeper is moved.
   */
  const shadeAt = (cx, cy, r) => {
    let any = false;
    for (let i = 0; i < coverPts.length && !any; i += 2) any = Math.hypot(coverPts[i] + 0.5 - cx, coverPts[i + 1] + 0.5 - cy) <= r + 1;
    if (!any) return null;
    const R = Math.ceil(r) + 1, x0 = Math.floor(cx) - R, y0 = Math.floor(cy) - R, w = 2 * R + 1, hid = new Uint8Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const wx = x0 + x, wy = y0 + y;
      if (wx < 0 || wy < 0 || wx >= room.w || wy >= room.h || Math.hypot(wx + 0.5 - cx, wy + 0.5 - cy) > r + 1) continue;
      if (room.cover[wy * room.w + wx] || coverBetween(cx, cy, wx + 0.5, wy + 0.5)) hid[y * w + x] = 1;
    }
    return { cx, cy, x0, y0, w, hid };
  };
  /**
   * Can this enemy see the hero with its whole body: a straight path on the ground from its
   * middle and from both edges of its body to where the hero stands, none of them crossing cover?
   * (What a sweep needs before it is worth winding up again; D-48.)
   */
  const blocker = (e) => {
    const r = ENEMIES[e.kind].r, dx = player.x - e.x, dy = player.y - e.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    return coverBetween(e.x, e.y, player.x, player.y) ?? coverBetween(e.x + nx * r, e.y + ny * r, player.x, player.y) ?? coverBetween(e.x - nx * r, e.y - ny * r, player.x, player.y);
  };
  const sight = (e) => !blocker(e);
  /**
   * Which way should this enemy step sideways to get the stone out of its line to the hero? +1 or -1
   * along the left-hand perpendicular of that line: the side on which a spot it could stand on has
   * a clear line soonest. 0 when neither side clears within reach.
   */
  const sideToClear = (e) => {
    const dx = player.x - e.x, dy = player.y - e.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const clear = (s, k) => { const x = e.x + nx * s * k, y = e.y + ny * s * k; return !solidAt(Math.round(x), Math.round(y)) && !coverBetween(x, y, player.x, player.y); };
    for (const k of [6, 12, 18, 24, 32, 40]) { const a = clear(1, k), b = clear(-1, k); if (a || b) return a ? 1 : -1; }
    return 0;
  };
  /** walking distance from the room's entrance: the open bank, as against the pockets behind stones and reeds */
  const mainGround = nav.flood(room.sockets.entrance.x, room.sockets.entrance.y);
  /** walking distances to the hero, redone when the hero changes cell */
  let heroFlood = null, heroCell = -2;
  const S = {
    /** `tick` counts the fight's own time; `calls` counts every step, frozen or not: the clock effects are drawn on */
    tick: 0, calls: 0, room, player, solidAt, nav,
    hp: HERO_STATS.hp, maxHp: HERO_STATS.hp,
    /** ticks of no control after being hit; ticks left of invulnerability; the shove in progress */
    stun: 0, mercy: 0, shove: null,
    enemies: /** @type {ReturnType<typeof spawnEnemy>[]} */ ([]), nextId: 1,
    tokens: { max: 1, held: new Set(), lastStart: -999, lastImpact: -999 },
    /** phases: 'calm' (no waves), or a descent: 'arrive' > 'lull' > 'fight' (> 'lull' > 'fight' ...) > 'quiet' > 'crossing' > 'won'; or 'dead' */
    wave: 0, phase: calm ? 'calm' : 'arrive', lull: 0, result: null,
    /** waves emptied; the tick the bank woke, the crossing began (-1: not yet); ticks into the crossing's fade */
    cleared: 0, wokeAt: -1, crossedAt: -1, fade: 0,
    /** the dog on the far bank (dog.js): one dog, in the fight, so a bot meets the dog a player meets */
    dog: createDog(),
    /** steps left frozen after a blow; steps left at half speed after the blow that ends a wave */
    hitstop: 0, slow: 0, holds: o.holds ?? 1, swing: 0, swingHit: new Set(), swingStone: -1, lastState: 'idle',
    /** a press is remembered here, and the count does not run down while the world is frozen */
    buf: { attack: 0, heavy: 0, dodge: 0 },
    events: /** @type {any[]} */ ([]),
    /** anything that broke a fairness rule, for the checks: this must stay empty */
    violations: /** @type {string[]} */ ([]),
    stats: { hits: 0, hurts: 0, kills: 0, damageBy: {}, hitsBy: {}, dodges: 0, stone: 0 },
    heroInvulnerable() { return S.mercy > 0 || player.invulnerable; },
    /** tall stone stands between the hero and every part of this enemy (bots, and the page's tools) */
    sheltered: (e) => !!sheltered(e),
    coverBetween,
    /** what tall stone shelters from a sweep round a point (the tools time it and check it) */
    shadeAt,
    /** whether an enemy sees the hero with its whole body clear of cover (tools) */
    sight,
  };
  const emit = (ev) => S.events.push(ev);

  function spawnWave(n) {
    const list = WAVES[n - 1];
    S.tokens.max = tokensFor(n);
    // nothing rises where the open bank cannot be walked to from, or the wave could never end
    const reach = mainGround;
    for (const kind of list) {
      // rise somewhere open, well away from the hero
      let x = 0, y = 0, found = false;
      for (let tries = 0; tries < 200 && !found; tries++) {
        x = rng.range(24, room.w - 24); y = ENEMIES[kind].flies ? rng.range(36, 70) : rng.range(100, 190);
        // they rise at the edge of the firelight, so the fight is seen: within reach of the fire
        // while there is room there, anywhere on the bank once there is not
        if (tries < 120 && fireReach(room.sockets.fire, x, y) > TOKENS.spawnNearFire) continue;
        const far = Math.hypot(x - player.x, y - player.y) >= TOKENS.spawnDistance - tries * 0.5;
        const clear = ENEMIES[kind].flies || (nav.reaches(reach, x, y, ENEMIES[kind].r) && !solidAt(Math.round(x), Math.round(y)) && !solidAt(Math.round(x + 8), Math.round(y)) && !solidAt(Math.round(x - 8), Math.round(y)) && !solidAt(Math.round(x), Math.round(y - 5)));
        const apart = S.enemies.every((e) => Math.hypot(e.x - x, e.y - y) > 26);
        found = far && clear && apart;
      }
      // no such place in 200 tries (it has never happened): rise beside the hero's own ground, never in a pocket
      if (!found && !ENEMIES[kind].flies) { x = player.x + (player.x < room.w / 2 ? 60 : -60); y = player.y; S.violations.push(`tick ${S.tick}: no reachable place found for a ${kind} to rise`); }
      const e = spawnEnemy(S.nextId++, kind, x, y, rng);
      S.enemies.push(e); emit({ type: 'spawn', id: e.id, kind, x, y });
    }
    emit({ type: 'wave', n, of: WAVES.length });
  }

  function hurtHero(e, from) {
    const a = ENEMIES[e.kind].attack;
    if (S.heroInvulnerable()) return;
    // the fairness rules, checked on every hit that lands
    const T = e.tele;
    if (!T || !T.locked) S.violations.push(`tick ${S.tick}: ${e.kind} hit before its shape locked`);
    else {
      if (S.tick - T.lockTick < TOKENS.minWarning) S.violations.push(`tick ${S.tick}: ${e.kind} hit ${S.tick - T.lockTick} ticks after locking (rule: ${TOKENS.minWarning})`);
      if (telegraphAt(T, player.x, player.y) < 0) S.violations.push(`tick ${S.tick}: ${e.kind} hit the hero outside its drawn shape`);
      // a lunge is its body: it hurts from its lane, not from wherever a wall slid it to
      if (T.shape === 'line') { const off = Math.abs((e.x - T.x) * T.dir[1] - (e.y - T.y) * T.dir[0]); if (off > 1) S.violations.push(`tick ${S.tick}: ${e.kind} hit with its body ${off.toFixed(1)} px off its lane`); }
    }
    S.hp -= a.damage; S.stats.hurts++; S.stats.damageBy[e.kind] = (S.stats.damageBy[e.kind] ?? 0) + a.damage;
    const [dx, dy] = (() => { const x = player.x - from[0], y = player.y - from[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; })();
    S.stun = HERO_STATS.stun; S.mercy = HERO_STATS.protected;
    S.shove = { dx, dy, t: 0, ticks: HERO_STATS.shoveTicks, px: HERO_STATS.shove };
    player.interrupt?.('hurt');
    S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.hurt.hitstop));
    emit({ type: 'hurt', x: player.x, y: player.y, dir: [dx, dy], by: e.kind, damage: a.damage });
    if (S.hp <= 0) { S.hp = 0; S.phase = 'dead'; S.result = 'dead'; player.interrupt('dead'); emit({ type: 'dead' }); }
  }

  // A button press keeps the place the player clicked, even if the camera moves during hitstop.
  // A click on the body of a hovering owl aims at its ground position, where a swing connects.
  const swingPoints = { attack: null, heavy: null };
  function swingAim(point, axis) {
    let pointerFacing = null;
    if (point) {
      const dx = point.x - player.x, dy = point.y - (player.y - HERO_STATS.pointerHeight);
      pointerFacing = dx || dy ? facingOf(dx, dy) : player.facing;
    }
    let aim = pointerFacing, aimGap = null, nearest = HERO_STATS.aimRange;
    let underCursor = null, cursorDistance = Infinity;
    for (const e of S.enemies) {
      if (e.state === 'dead' || e.state === 'spawn') continue;
      const dx = e.x - player.x, dy = e.y - player.y, dist = Math.hypot(dx, dy);
      if (dist >= HERO_STATS.aimRange) continue;
      const facing = facingOf(dx, dy), r = ENEMIES[e.kind].r;
      if (point) {
        const cursorGap = Math.hypot(point.x - e.x, point.y - (e.y - e.z - r / 2));
        if (cursorGap <= r && cursorGap < cursorDistance && !sheltered(e)) {
          cursorDistance = cursorGap;
          underCursor = { aim: facing, aimGap: dist - r };
        }
        if (facing !== pointerFacing) continue;
      } else if ((axis.x || axis.y) && (dx * axis.x + dy * axis.y) / (dist || 1) < Math.cos(HERO_STATS.aimAngle * Math.PI / 180)) continue;
      if (dist >= nearest || sheltered(e)) continue;
      nearest = dist; aim = facing; aimGap = dist - r;
    }
    return underCursor ?? { aim, aimGap };
  }

  /**
   * One tick. `inp`: axis as a unit-or-zero vector, and whether attack, heavy and dodge were
   * pressed on this tick (edges, not holds). A mouse press also brings its world point.
   * interact: pressed on this tick; at the landing, with the bank quiet and the dog at the edge, it crosses.
   * @param {{ axis: { x: number, y: number }, attack?: boolean, heavy?: boolean, dodge?: boolean, interact?: boolean, attackPoint?: {x: number, y: number} | null, heavyPoint?: {x: number, y: number} | null }} inp
   */
  function step(inp) {
    S.events = []; S.calls++;
    if (inp.attack) { S.buf.attack = BUFFER.attack; swingPoints.attack = inp.attackPoint ?? null; }
    if (inp.heavy) { S.buf.heavy = BUFFER.heavy; swingPoints.heavy = inp.heavyPoint ?? null; }
    if (inp.dodge) S.buf.dodge = BUFFER.dodge;
    // hitstop: the world holds its breath. Presses made now are kept; nothing else moves.
    if (S.hitstop > 0) { S.hitstop--; return S; }
    // after the blow that ends a wave the world runs at half speed for a moment: every other step is held
    if (S.slow > 0 && S.slow-- % 2 === 0) return S;
    if (S.result === 'dead') { S.tick++; player.wait(); return S; }
    S.tick++;
    for (const k of ['attack', 'heavy', 'dodge']) if (S.buf[k] > 0) S.buf[k]--;
    if (S.mercy > 0) S.mercy--;

    // ---- the hero ----
    const before = { x: player.x, y: player.y };
    if (S.stun > 0) {
      S.stun--; player.wait();
      if (S.shove && S.shove.t < S.shove.ticks) {
        const k0 = S.shove.t / S.shove.ticks, k1 = (S.shove.t + 1) / S.shove.ticks, ease = (k) => 1 - (1 - k) * (1 - k), d = S.shove.px * (ease(k1) - ease(k0));
        // the shove is stopped by whatever the hero's feet would be stopped by: never into a wall
        for (const [mx, my] of [[S.shove.dx * d, 0], [0, S.shove.dy * d]]) { const nx = player.x + mx, ny = player.y + my; if (!feetBlocked(nx, ny)) { player.x = nx; player.y = ny; } }
        S.shove.t++;
      }
      if (S.stun === 0) player.interrupt?.('idle');
    } else if (S.phase === 'crossing' || S.phase === 'won') {
      // the crossing has begun: the traveller stands at the water while the picture goes
      player.update(STEP, { axis: { x: 0, y: 0 }, attack: false, heavy: false, dodge: false, consume: () => {} }, solidAt);
    } else {
      player.update(STEP, {
        axis: inp.axis, attack: S.buf.attack > 0, heavy: S.buf.heavy > 0, dodge: S.buf.dodge > 0,
        aimFor: (action) => swingAim(swingPoints[action], inp.axis),
        consume: (a) => { S.buf[a] = 0; },
      }, solidAt);
    }
    // a new verb is a new swing: it may hit each enemy once
    if (player.state !== S.lastState || (player.verb && player.t === 1)) {
      if (player.verb && player.t === 1) { S.swing++; S.swingHit = new Set(); emit({ type: player.state === 'dodge' ? 'dodge' : 'swing', verb: player.state, x: player.x, y: player.y, facing: player.facing }); if (player.state === 'dodge') S.stats.dodges++; }
      S.lastState = player.state;
    }
    const v = player.verb, hit = v ? HITS[player.state] : null;
    if (hit && player.t - 1 >= v.startup && player.t - 1 < v.startup + v.active) {
      const F = facingVec(player.facing);
      let landed = false, killed = false, stone = null;
      for (const e of S.enemies) {
        if (S.swingHit.has(e.id) || e.state === 'dead' || e.state === 'spawn' || !arcHits(player, F, hit.reach, hit.half, e)) continue;
        // in the arc, but behind tall stone: the blade meets the stone instead (tested every live tick, so one that steps out is still cut)
        const at = sheltered(e);
        if (at) { stone ??= at; continue; }
        S.swingHit.add(e.id); landed = true; S.stats.hits++; S.stats.hitsBy[player.state] = (S.stats.hitsBy[player.state] ?? 0) + 1;
        const dx = e.x - player.x, dy = e.y - player.y, l = Math.hypot(dx, dy) || 1, dir = [(dx / l) * 0.6 + F.x * 0.4, (dy / l) * 0.6 + F.y * 0.4];
        const was = e.state, dead = strikeEnemy(e, hit, dir, S);
        emit({ type: 'hit', x: e.x, y: e.y, z: e.z, tier: hit.tier, verb: player.state, dir, facing: player.facing, id: e.id, kind: e.kind, dead, broke: !dead && was === 'tele' && e.state === 'stagger', shrugged: !dead && was === 'tele' && e.state === 'tele' });
        if (dead) { killed = true; S.stats.kills++; emit({ type: 'kill', x: e.x, y: e.y, z: e.z, dir, kind: e.kind, id: e.id }); }
      }
      // once a swing, and only if it found nothing else: the ring of the blade on stone
      if (stone && !landed && S.swingStone !== S.swing) {
        S.swingStone = S.swing; S.stats.stone++;
        S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.stone.hitstop));
        emit({ type: 'blocked', x: stone[0], y: stone[1], verb: player.state, tier: hit.tier, facing: player.facing, dir: [F.x, F.y] });
      }
      if (landed) {
        // the blow that empties the wave lands hardest of all
        const last = killed && S.phase === 'fight' && S.enemies.every((e) => e.state === 'dead');
        S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.tier[hit.tier].hitstop + (killed ? FEEDBACK.kill.hitstop : 0) + (last ? FEEDBACK.last.hitstop : 0)));
        if (last) { S.slow = hold(FEEDBACK.last.slow); emit({ type: 'last', x: player.x, y: player.y }); }
      }
    }

    // ---- the shape of the run ----
    const F = room.sockets.fire, tip = room.sockets.crossing;
    // arriving: the bank wakes when the traveller reaches the fire, or passes it
    if (S.phase === 'arrive' && wakes(F, player.x, player.y)) { S.phase = 'lull'; S.lull = DESCENT.firstLull; S.wokeAt = S.tick; emit({ type: 'wake', x: player.x, y: player.y }); }
    // the dog: in a calm room as it always was; in a descent it welcomes nobody until the bank is quiet
    for (const sound of updateDog(S.dog, player, tip, calm || S.phase === 'quiet' || S.phase === 'crossing')) emit({ type: 'dog', sound });
    // the crossing: at the landing, the bank quiet, the dog at the water's edge, and the press
    if (S.phase === 'quiet' && inp.interact && S.dog.state === 'edge' && approaching(player, tip)) { S.phase = 'crossing'; S.fade = 0; S.crossedAt = S.tick; emit({ type: 'cross', x: player.x, y: player.y }); }
    else if (S.phase === 'crossing' && ++S.fade >= DESCENT.fade) { S.phase = 'won'; S.result = 'won'; emit({ type: 'win' }); }

    // ---- the others ----
    const hc = nav.cellOf(player.x, player.y);
    if (hc !== heroCell) { heroCell = hc; heroFlood = nav.flood(player.x, player.y); }
    const world = {
      tick: S.tick, hero: player, heroOpen: S.phase === 'fight', tokens: S.tokens, rng, solidAt,
      path: (e) => nav.downhill(heroFlood, e.x, e.y),
      bounds: { w: room.w, h: room.h }, emit, hitHero: hurtHero, shadeAt, sight, sideToClear,
    };
    for (const e of S.enemies) updateEnemy(e, world);
    // turns: one grant a tick at most, to whoever has waited longest (ties to the older enemy), and
    // only if its strike would begin far enough after the last one that a dodge can answer both
    if (S.tokens.held.size < S.tokens.max && S.tick - S.tokens.lastStart >= TOKENS.gap) {
      let pick = null;
      for (const e of S.enemies) {
        if (!e.wants || e.state !== 'idle') continue;
        if (S.tick + ENEMIES[e.kind].attack.telegraph < S.tokens.lastImpact + TOKENS.impactGap) continue;
        if (!pick || e.waited > pick.waited) pick = e;
      }
      if (pick) { beginAttack(pick, world); S.tokens.lastImpact = S.tick + ENEMIES[pick.kind].attack.telegraph; }
    }
    // the tokens held must be exactly the enemies winding up or striking: no leaks, no strays
    const liveThreats = S.enemies.filter((e) => e.state === 'tele' || e.state === 'active').length;
    if (liveThreats !== S.tokens.held.size) S.violations.push(`tick ${S.tick}: ${S.tokens.held.size} tokens held but ${liveThreats} enemies winding up or striking`);
    if (S.tokens.held.size > S.tokens.max) S.violations.push(`tick ${S.tick}: ${S.tokens.held.size} live threats with ${S.tokens.max} tokens`);
    // bodies do not stack: push apart, gently, never through anything solid, and never hurt by touching
    const nudge = (e, mx, my) => { const nx = e.x + mx, ny = e.y + my; if (ENEMIES[e.kind].flies || !solidAt(Math.round(nx), Math.round(ny))) { e.x = nx; e.y = ny; } };
    const alive = S.enemies.filter((e) => e.state !== 'dead' && e.state !== 'spawn');
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i], ra = ENEMIES[a.kind].r;
      for (let j = i + 1; j < alive.length; j++) {
        // (two big bodies keep further apart than they strictly must, so two never read as one)
        const b = alive[j], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, rb = ENEMIES[b.kind].r, need = (ra + rb) * (ra >= 10 && rb >= 10 ? 1.7 : 1.15);
        if (dist < need && a.state !== 'active' && b.state !== 'active') { const k = (need - dist) * 0.25 / dist; nudge(a, -dx * k, -dy * k); nudge(b, dx * k, dy * k); }
      }
      const dx = a.x - player.x, dy = a.y - player.y, dist = Math.hypot(dx, dy) || 0.01, need = ra + 4;
      if (dist < need && a.state !== 'active' && !ENEMIES[a.kind].flies) { const k = (need - dist) * 0.5 / dist; nudge(a, dx * k, dy * k); }
    }
    S.enemies = S.enemies.filter((e) => !(e.state === 'dead' && e.dead > 30));

    // ---- waves ----
    if (S.phase === 'lull') {
      if (--S.lull <= 0) { S.wave++; S.phase = 'fight'; spawnWave(S.wave); }
    } else if (S.phase === 'fight' && S.enemies.every((e) => e.state === 'dead')) {
      S.cleared++; emit({ type: 'cleared', n: S.wave });
      // after the last wave the fight does not end: the bank is quiet, and the dog may come to the water
      if (S.wave >= WAVES.length) { S.phase = 'quiet'; emit({ type: 'quiet' }); } else { S.phase = 'lull'; S.lull = TOKENS.lull; }
    }
    void before;
    return S;
  }

  S.step = step;
  return S;
}
