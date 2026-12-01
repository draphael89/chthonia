// The fight, as a pure simulation: hero, enemies, boss delegation, weapons, Ghost-Step,
// Wall-Slam physics, Poise/Stagger, Status Effects, Boons/Synergies, tokens, and waves or
// multi-room encounters, one fixed 60 Hz tick at a time. No drawing and no sound happen here;
// the game reads `events` after each step and makes them seen and heard, and the bots
// (tools/bots.mjs) play this same code headlessly. Deterministic: same seed + same inputs = same fight.

import { createRng, hashInts } from '../engine/rng.js';
import { STEP } from '../engine/loop.js';
import { createPlayer, facingVec, feetBlocked as boxBlocked } from './player.js';
import { BUFFER, HERO_STATS, FEEDBACK, GHOST_STEP, WALL_SLAM, POISE_RULES, FLOW, STATUS_TUNING } from './tuning.js';
import { ENEMIES, TOKENS, WAVES, tokensFor } from './fight-tuning.js';
import { spawnEnemy, updateEnemy, strikeEnemy, beginAttack, arcHits, facingOf } from './enemies.js';
import { spawnBoss, updateBoss, strikeBoss, bossTelegraphs } from './boss.js';
import { telegraphAt } from './telegraph.js';
import { buildNav } from './nav.js';
import { createCombatMods, SYNERGIES } from './boons.js';

const DEFAULT_BOSS_API = { spawnBoss, updateBoss, strikeBoss, bossTelegraphs };

const HEAVY_VERBS = new Set(['heavy', 'heavyChain', 'heavyL2', 'heavyL3']);
const FINISHER_VERBS = new Set(['light3', 'light4']);
const CHALCHIHUITL_BY_KIND = { centipede: 3, owl: 3, bat: 3, spider: 4, scorpion: 6 };

/**
 * @param {{
 *   seed: number,
 *   room: ReturnType<import('../world/room.js').buildRoom>,
 *   waves?: boolean,
 *   holds?: number,
 *   weapon?: 'sword' | 'staff' | 'daggers',
 *   temperTier?: number,
 *   runState?: any,
 *   encounter?: { waves?: Array<Array<string | { kind: string, elite?: boolean }>>, boss?: string | null, tokensMax?: number } | null,
 *   bossApi?: { spawnBoss: Function, updateBoss: Function, strikeBoss: Function, bossTelegraphs: Function } | null,
 *   spawnAtEntrance?: boolean,
 * }} o
 */
export function createSim(o) {
  const room = o.room, rng = createRng(hashInts(o.seed, 0xc0ba7));
  const initWeapon = o.weapon ?? o.runState?.weapon ?? 'sword';
  const initTemper = o.temperTier ?? o.runState?.tempers?.[initWeapon] ?? 0;
  const player = createPlayer({ weapon: initWeapon, temperTier: initTemper });
  const hold = (n) => Math.ceil(n * S.holds);
  const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  const coverAt = (x, y) => !!(room.cover && x >= 0 && y >= 0 && x < room.w && y < room.h && room.cover[y * room.w + x] === 1);

  // Hero placement: in Near Bank legacy/arena mode, begin beside the kin-fire facing south
  // (exact legacy coordinates); in the Bardo hub or multi-room encounter rooms without legacy
  // near_bank framing, begin at the room entrance facing into the chamber.
  {
    const useEntrance = !!(o.spawnAtEntrance || room.isHub || (o.encounter && room.archetype && room.archetype !== 'near_bank'));
    const F = room.sockets?.fire ?? room.sockets.entrance;
    const E = room.sockets.entrance;
    if (useEntrance && E) {
      const tries = [[0, 0], [8, 0], [0, 8], [0, -8], [16, 0], [-8, 0]];
      const spot = tries.map(([dx, dy]) => [E.x + dx, E.y + dy]).find(([x, y]) => !boxBlocked(x, y, solidAt)) ?? [E.x, E.y];
      player.place(spot[0], spot[1]); player.facing = room.isHub ? 2 : 2;
    } else {
      const tries = [[0, 26], [26, 18], [-26, 18], [0, 34], [38, 8], [-38, 8]];
      const spot = tries.map(([dx, dy]) => [F.x + dx, F.y + dy]).find(([x, y]) => !boxBlocked(x, y, solidAt)) ?? [E.x, E.y];
      player.place(spot[0], spot[1]); player.facing = 0;
    }
  }

  /** the hero's feet box against the room (the same box player.js walks with) */
  const feetBlocked = (x, y) => boxBlocked(x, y, solidAt);

  /**
   * Cover. Stone that stands as tall as the hero's shoulder (room.cover) stops a blade: a swing
   * lands only if a straight path on the ground from the hero to some part of the enemy's body
   * is clear of it. Returns the first covered pixel on the way from (x0, y0) to (x1, y1), or null.
   */
  const coverBetween = (x0, y0, x1, y1, skip = 0) => {
    if (!room.cover) return null;
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d);
    for (let k = 1; k < n - skip; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n);
      if (x >= 0 && y >= 0 && x < room.w && y < room.h && room.cover[y * room.w + x]) return [x, y];
    }
    return null;
  };

  /** body radius helper supporting both regular enemies and the boss */
  const radiusOf = (e) => e.r ?? ENEMIES[e.kind]?.r ?? 12;

  /**
   * Is this target sheltered from the hero? Three paths are tried: middle and both flanks.
   */
  const sheltered = (e) => {
    const r = radiusOf(e), dx = e.x - player.x, dy = e.y - player.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const mid = coverBetween(player.x, player.y, e.x, e.y, r);
    if (!mid) return null;
    for (const side of [0.8, -0.8]) if (!coverBetween(player.x, player.y, e.x + nx * r * side, e.y + ny * r * side, 2)) return null;
    return mid;
  };

  const nav = buildNav(room);
  const coverPts = []; if (room.cover) for (let i = 0; i < room.cover.length; i++) if (room.cover[i]) coverPts.push(i % room.w, (i / room.w) | 0);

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

  const blocker = (e) => {
    const r = radiusOf(e), dx = player.x - e.x, dy = player.y - e.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    return coverBetween(e.x, e.y, player.x, player.y) ?? coverBetween(e.x + nx * r, e.y + ny * r, player.x, player.y) ?? coverBetween(e.x - nx * r, e.y - ny * r, player.x, player.y);
  };
  const sight = (e) => !blocker(e);

  const sideToClear = (e) => {
    const dx = player.x - e.x, dy = player.y - e.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const clear = (s, k) => { const x = e.x + nx * s * k, y = e.y + ny * s * k; return !solidAt(Math.round(x), Math.round(y)) && !coverBetween(x, y, player.x, player.y); };
    for (const k of [6, 12, 18, 24, 32, 40]) { const a = clear(1, k), b = clear(-1, k); if (a || b) return a ? 1 : -1; }
    return 0;
  };

  const mainGround = nav.flood(room.sockets.entrance.x, room.sockets.entrance.y);
  let heroFlood = null, heroCell = -2;

  const mods0 = createCombatMods(o.runState ?? null);
  const baseMaxHp = o.runState?.maxHp ?? (HERO_STATS.hp + mods0.maxHpBonus);
  const baseHp = o.runState?.hp !== undefined ? Math.min(baseMaxHp, o.runState.hp) : baseMaxHp;
  const encounter = o.encounter ?? null;
  const bossApi = o.bossApi ?? DEFAULT_BOSS_API;
  const isCalm = o.waves === false || !!room.isHub || !!room.isSafe;
  const waveList = encounter ? (encounter.waves ?? []) : WAVES;
  const hasBoss = !!(encounter?.boss && bossApi?.spawnBoss);

  /** @type {any} */
  const S = {
    tick: 0, calls: 0, room, player, solidAt, coverAt, nav,
    hp: baseHp, maxHp: baseMaxHp,
    stun: 0, mercy: 0, shove: null,
    enemies: /** @type {any[]} */ ([]), nextId: 1,
    boss: /** @type {any | null} */ (null),
    bossApi,
    encounter,
    webs: /** @type {Array<{ x: number, y: number, r: number, ticks: number, maxTicks: number }>} */ ([]),
    echoes: /** @type {Array<{ targetId: number, isBoss: boolean, x: number, y: number, delay: number, damage: number, fire: boolean, dir: number[] }>} */ ([]),
    combo: { count: 0, timer: 0, maxTimer: FLOW.decayTicks, flow: 0, variety: 0, lastVerb: null, recentVerbs: [] },
    mods: mods0,
    roomWard: mods0.roomWardCharges,
    tokens: { max: encounter?.tokensMax ?? 1, held: new Set(), lastStart: -999, lastImpact: -999 },
    wave: 0,
    totalWaves: waveList.length + (hasBoss ? 1 : 0),
    phase: isCalm ? 'calm' : 'lull',
    lull: encounter ? 45 : 150,
    result: null,
    roomCleared: isCalm,
    bossSpawned: false,
    hitstop: 0, slow: 0, holds: o.holds ?? 1, swing: 0, swingHit: new Set(), swingStone: -1, lastState: 'idle',
    buf: { attack: 0, heavy: 0, dodge: 0 },
    events: /** @type {any[]} */ ([]),
    violations: /** @type {string[]} */ ([]),
    stats: {
      hits: 0, hurts: 0, kills: 0, elites: 0, damageBy: {}, hitsBy: {},
      dodges: 0, perfectDodges: 0, wallSlams: 0, staggerBreaks: 0, crits: 0,
      stone: 0, chalchihuitl: 0,
    },
    /** Ghost-Step tracking: where the last dodge started and which enemy strikes already granted Ghost-Step */
    dodgeStart: null,
    ghostUsed: new Set(),

    heroInvulnerable() { return S.mercy > 0 || player.invulnerable; },
    sheltered: (e) => !!sheltered(e),
    coverBetween,
    shadeAt,
    sight,
    emit(ev) { S.events.push(ev); },

    /** Recompile boons/artifacts/synergies mid-run without recreating the sim */
    recomputeMods(runState) {
      S.mods = createCombatMods(runState);
      S.roomWard = Math.max(S.roomWard, S.mods.roomWardCharges);
      return S.mods;
    },
    refreshMods(runState) { return S.recomputeMods(runState); },

    /** Swap active weapon & Smith temper tier cleanly */
    setWeapon(weaponId, temperTier = 0) {
      return player.setWeapon(weaponId, temperTier);
    },

    /** All active enemy & boss telegraphs (consumed by renderer, bots, fairness checks) */
    allTelegraphs() {
      const list = [];
      for (const e of S.enemies) if (e.tele && e.state !== 'dead') list.push(e.tele);
      if (S.boss && S.boss.state !== 'dead') {
        const bt = bossApi?.bossTelegraphs ? bossApi.bossTelegraphs(S.boss) : (S.boss.tele ? [S.boss.tele] : []);
        for (const t of bt) if (t) list.push(t);
      }
      return list;
    },

    /** Proximity check against room.interactables (for HUD prompts / game.js) */
    nearbyInteractable() {
      const list = room.interactables;
      if (!list?.length) return null;
      let best = null, bestD = Infinity;
      for (const it of list) {
        const d = Math.hypot(player.x - it.x, player.y - it.y);
        if (d <= (it.r ?? 24) && d < bestD) { best = it; bestD = d; }
      }
      return best;
    },

    addWeb(web) {
      const entry = { x: web.x, y: web.y, r: web.r ?? 22, ticks: web.ticks ?? 240, maxTicks: web.maxTicks ?? web.ticks ?? 240 };
      S.webs.push(entry);
      S.emit({ type: 'web', ...(web.id !== undefined ? { id: web.id } : {}), ...(web.kind ? { kind: web.kind } : {}), x: entry.x, y: entry.y, r: entry.r, ticks: entry.ticks });
      return entry;
    },
  };

  const emit = S.emit;

  /** Ensure every enemy has poise, status, and wall-slam fields even with pre-merge enemies.js */
  function ensureCombatFields(e) {
    if (!e) return e;
    const d = ENEMIES[e.kind];
    if (e.maxHp === undefined) e.maxHp = e.hp;
    if (e.poiseMax === undefined) e.poiseMax = d ? Math.round(d.poise * (e.elite ? 3.4 : 2.75)) : 50;
    if (e.poise === undefined) e.poise = e.poiseMax;
    if (e.poiseRegenT === undefined) e.poiseRegenT = 0;
    if (e.poiseStaggerRem === undefined) e.poiseStaggerRem = 0;
    if (e.wallSlamCd === undefined) e.wallSlamCd = 0;
    if (e.cinderCd === undefined) e.cinderCd = 0;
    if (!e.status) e.status = { burn: null, bleed: null, gale: null, mark: null };
    return e;
  }

  /** All living damageable targets (regular enemies + active boss) */
  function livingTargets() {
    const out = [];
    for (const e of S.enemies) if (e.state !== 'dead' && e.state !== 'spawn') out.push(e);
    if (S.boss && S.boss.state !== 'dead' && S.boss.state !== 'spawn') out.push(S.boss);
    return out;
  }

  /** Compute Chalchihuitl earned for defeating an enemy or boss */
  function chalchihuitlFor(e) {
    if (e.boss) return Math.round(40 * S.mods.chalchihuitlMul);
    const base = CHALCHIHUITL_BY_KIND[e.kind] ?? 3;
    return Math.round(base * (e.elite ? 2.5 : 1) * S.mods.chalchihuitlMul);
  }

  /** Handle an enemy's death cleanly (tokens freed, kill event, boons, Chalchihuitl) */
  function onTargetKilled(e, dir) {
    if (e.token) { e.token = false; S.tokens.held.delete(e.id); }
    e.tele = null;
    if (e.teles) e.teles = [];
    e.state = 'dead';
    e.t = 0;
    e.dead = e.dead ?? 0;
    S.stats.kills++;
    if (e.elite) S.stats.elites++;
    const shards = chalchihuitlFor(e);
    S.stats.chalchihuitl += shards;
    emit({
      type: 'kill', x: e.x, y: e.y, z: e.z ?? 0, dir: dir ?? [0, 1],
      kind: e.kind, id: e.id, elite: !!e.elite, boss: !!e.boss, chalchihuitl: shards,
    });
    if (e.boss && !S.events.some((ev) => ev.type === 'bossDead' && ev.id === e.id)) {
      emit({ type: 'bossDead', id: e.id, kind: e.kind, x: e.x, y: e.y, chalchihuitl: shards });
    }
    S.mods.onKill({ sim: S, enemy: e, dir });
  }

  /** Trigger cumulative Poise Break stagger on an enemy or boss */
  function applyPoiseDamage(e, poiseAmt, dir) {
    if (!poiseAmt || e.state === 'dead' || e.state === 'spawn') return false;
    ensureCombatFields(e);
    e.poiseRegenT = POISE_RULES.regenDelay;
    if (e.state === 'stagger') return false;
    e.poise = Math.max(0, e.poise - poiseAmt);
    if (e.poise > 0) return false;

    // Poise shattered! Extended vulnerability stagger for Execution punishes.
    if (e.token) { e.token = false; S.tokens.held.delete(e.id); }
    e.tele = null;
    e.state = 'stagger';
    e.t = 0;
    e.poise = e.poiseMax;
    e.poiseBroken = true;
    e.poiseStaggerRem = POISE_RULES.staggerDuration;
    e.wary = false; e.caught = false; e.side = 0;
    S.stats.staggerBreaks++;
    addFlow(FLOW.staggerGain);
    S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.poiseBreak.hitstop));
    emit({ type: 'staggerBreak', id: e.id, kind: e.kind, boss: !!e.boss, x: e.x, y: e.y, z: e.z ?? 0, dir: dir ?? [0, 0] });
    return true;
  }

  /** Combo rhythm & Flow gain helper */
  function addFlow(amount, verb = null) {
    const c = S.combo;
    c.timer = FLOW.decayTicks;
    let gain = amount;
    if (verb) {
      c.count++;
      if (c.lastVerb && c.lastVerb !== verb) gain += FLOW.varietyBonus;
      c.lastVerb = verb;
      c.recentVerbs.push(verb);
      if (c.recentVerbs.length > 4) c.recentVerbs.shift();
      c.variety = new Set(c.recentVerbs).size;
    }
    c.flow = Math.min(FLOW.maxFlow, c.flow + gain * S.mods.flowGainMul);
  }

  /** Reset Flow & Combo when the hero takes damage */
  function resetFlow() {
    S.combo.count = 0;
    S.combo.timer = 0;
    S.combo.flow = 0;
    S.combo.variety = 0;
    S.combo.lastVerb = null;
    S.combo.recentVerbs = [];
  }

  // ---- Status Effects, Bonus Damage, Rupture, AoE & Echo Helpers (consumed by boons.js too) ----

  /** Apply one of the four status effects ('burn' | 'bleed' | 'gale' | 'mark') to an enemy/boss */
  S.applyStatus = function applyStatus(e, kind, opts = {}) {
    if (!e || e.state === 'dead' || e.state === 'spawn') return false;
    ensureCombatFields(e);
    const st = e.status;
    if (kind === 'burn') {
      const cfg = STATUS_TUNING.burn;
      const cur = st.burn;
      const stacks = Math.min(cfg.maxStacks, (cur?.stacks ?? 0) + (opts.stacks ?? 1));
      const power = Math.max(cur?.power ?? 1, opts.power ?? 1);
      st.burn = { ticks: cfg.duration, maxTicks: cfg.duration, tickT: cur?.tickT ?? cfg.tickEvery, stacks, power };
      // Synergy: Flayed Cinder — igniting a heavily Bleeding foe triggers a searing burst
      if (S.mods.synSet.has('syn_flayed_cinder') && st.bleed?.stacks >= 2 && (e.cinderCd ?? 0) <= 0) {
        e.cinderCd = 36;
        S.dealBonusDamage(e, 24, { element: 'fire', poise: 22, source: 'syn_flayed_cinder' });
        emit({ type: 'synergyProc', id: 'syn_flayed_cinder', name: SYNERGIES.syn_flayed_cinder.name, x: e.x, y: e.y });
      }
      return true;
    }
    if (kind === 'bleed') {
      const cfg = STATUS_TUNING.bleed;
      const maxS = cfg.maxStacks + (opts.maxBonus ?? 0);
      const cur = st.bleed;
      const stacks = Math.min(maxS, (cur?.stacks ?? 0) + (opts.stacks ?? 1));
      st.bleed = { ticks: cfg.duration, maxTicks: cfg.duration, tickT: cur?.tickT ?? cfg.tickEvery, stacks };
      return true;
    }
    if (kind === 'gale') {
      const cfg = STATUS_TUNING.gale;
      st.gale = { ticks: cfg.duration, maxTicks: cfg.duration };
      return true;
    }
    if (kind === 'mark') {
      const cfg = STATUS_TUNING.mark;
      st.mark = { ticks: cfg.duration, maxTicks: cfg.duration };
      return true;
    }
    return false;
  };

  /** Deal non-weapon elemental / synergy / wall-slam / echo damage cleanly */
  S.dealBonusDamage = function dealBonusDamage(e, rawDamage, opts = {}) {
    if (!e || e.state === 'dead' || e.state === 'spawn') return false;
    ensureCombatFields(e);
    const dmg = Math.max(1, Math.round(rawDamage));
    e.hp -= dmg;
    e.flash = Math.max(e.flash ?? 0, 3);
    if (opts.knockback && opts.dir) {
      const l = Math.hypot(opts.dir[0], opts.dir[1]) || 1;
      const k = opts.knockback * 0.18 * (e.status?.gale ? STATUS_TUNING.gale.kbMul : 1) * (e.boss ? 0.35 : 1);
      e.vx = (e.vx ?? 0) + (opts.dir[0] / l) * k;
      e.vy = (e.vy ?? 0) + (opts.dir[1] / l) * k;
    }
    if (e.hp <= 0) {
      onTargetKilled(e, opts.dir);
      return true;
    }
    if (opts.poise) applyPoiseDamage(e, opts.poise, opts.dir);
    return false;
  };

  /** Detonate all Bleed stacks on an enemy for massive burst & poise damage */
  S.ruptureBleed = function ruptureBleed(e, opts = {}) {
    if (!e || e.state === 'dead' || !e.status?.bleed?.stacks) return 0;
    const stacks = e.status.bleed.stacks;
    e.status.bleed = null;
    const cfg = STATUS_TUNING.bleed;
    const dmg = Math.round((cfg.ruptureBase + stacks * cfg.rupturePerStack) * (opts.mul ?? 1) * (1 + (player.kit.bleedRuptureBonus ?? 0)));
    emit({ type: 'bleedRupture', id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z ?? 0, stacks, damage: dmg });
    const killed = S.dealBonusDamage(e, dmg, { element: 'bleed', poise: cfg.rupturePoise + stacks * 4, dir: opts.dir, source: opts.source ?? 'rupture' });
    // Synergy: Flayed Cinder — rupturing Bleed on a Burning foe erupts!
    if (!killed && S.mods.synSet.has('syn_flayed_cinder') && e.status?.burn && (e.cinderCd ?? 0) <= 0) {
      e.cinderCd = 30;
      S.dealBonusDamage(e, 24, { element: 'fire', poise: 22, dir: opts.dir, source: 'syn_flayed_cinder' });
      emit({ type: 'synergyProc', id: 'syn_flayed_cinder', name: SYNERGIES.syn_flayed_cinder.name, x: e.x, y: e.y });
    }
    return dmg;
  };

  /** Radial elemental pulse (Ocotl Wake, Kin-Fire Burst, Pyre-Wind, Black Squall, Stone-Breaker) */
  S.aoePulse = function aoePulse(cx, cy, radius, opts = {}) {
    emit({ type: 'shockwave', element: opts.element ?? 'default', x: cx, y: cy, r: radius });
    for (const e of livingTargets()) {
      if (opts.excludeId !== undefined && e.id === opts.excludeId) continue;
      const dx = e.x - cx, dy = e.y - cy, dist = Math.hypot(dx, dy);
      if (dist > radius + radiusOf(e)) continue;
      const l = dist || 1, dir = [dx / l, dy / l];
      if (opts.applyBurn) S.applyStatus(e, 'burn', { stacks: opts.applyBurn });
      if (opts.applyBleed) S.applyStatus(e, 'bleed', { stacks: opts.applyBleed, maxBonus: S.mods.bleedMaxBonus });
      if (opts.applyGale) S.applyStatus(e, 'gale', { stacks: 1 });
      if (opts.applyMark) S.applyStatus(e, 'mark', { stacks: 1 });
      if (opts.damage) {
        const dead = S.dealBonusDamage(e, opts.damage, { element: opts.element, poise: opts.poise ?? 0, knockback: opts.knockback ?? 0, dir, source: opts.source });
        emit({ type: 'hit', x: e.x, y: e.y, z: e.z ?? 0, tier: 1, verb: opts.source ?? 'boon', weapon: player.weapon, damage: opts.damage, element: opts.element ?? 'default', dir, facing: player.facing, id: e.id, kind: e.kind, dead, boonHit: true });
      }
    }
  };

  /** Swirling Gale vortex pull toward (cx, cy) */
  S.vortexPull = function vortexPull(cx, cy, radius, pullForce, opts = {}) {
    emit({ type: 'shockwave', element: 'wind', x: cx, y: cy, r: radius });
    for (const e of livingTargets()) {
      const dx = cx - e.x, dy = cy - e.y, dist = Math.hypot(dx, dy);
      if (dist > radius + radiusOf(e) || dist < 4) continue;
      const l = dist || 1, k = (pullForce * 0.14) * (e.boss ? 0.25 : 1);
      e.vx = (e.vx ?? 0) + (dx / l) * k;
      e.vy = (e.vy ?? 0) + (dy / l) * k;
      if (opts.applyGale) S.applyStatus(e, 'gale', { stacks: 1 });
      if (opts.applyBleed) S.applyStatus(e, 'bleed', { stacks: opts.applyBleed, maxBonus: S.mods.bleedMaxBonus });
    }
  };

  /** Schedule a delayed Tezcatlipoca Shadow Echo strike */
  S.scheduleEcho = function scheduleEcho(e, damage, delay, opts = {}) {
    if (!e || e.state === 'dead') return;
    S.echoes.push({
      targetId: e.id, isBoss: !!e.boss, x: e.x, y: e.y,
      delay: Math.max(1, delay | 0), damage: Math.max(1, Math.round(damage)),
      fire: !!opts.fire, dir: opts.dir ?? [0, 1],
    });
  };

  /** Wall-Slam physics handler (called via w.onWallSlam from enemies.js or pre-merge fallback) */
  function handleWallSlam(e, speed, dir, isCover) {
    if (!e || e.state === 'dead' || e.boss) return;
    ensureCombatFields(e);
    if (!isCover || speed < WALL_SLAM.minSpeed || (e.wallSlamCd ?? 0) > 0) return;
    e.wallSlamCd = WALL_SLAM.cooldown;
    const galeMul = e.status?.gale ? (1 + STATUS_TUNING.gale.wallSlamBonus) : 1;
    const wepBonus = 1 + (player.kit.wallSlamBonus ?? 0);
    const dmg = Math.round((WALL_SLAM.damage + S.mods.wallSlamFlat) * S.mods.wallSlamDmgMul * wepBonus * galeMul);
    const poise = WALL_SLAM.poise + S.mods.wallSlamPoiseBonus;
    S.stats.wallSlams++;
    addFlow(FLOW.wallSlamGain);
    S.hitstop = Math.max(S.hitstop, hold(WALL_SLAM.hitstop));
    emit({ type: 'wallSlam', id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z ?? 0, damage: dmg, dir: dir ?? [0, 0] });
    const dead = S.dealBonusDamage(e, dmg, { element: 'stagger', poise, dir, source: 'wallSlam' });
    if (!dead) S.mods.onWallSlam({ sim: S, enemy: e, damage: dmg, speed, dir });
    else S.mods.onWallSlam({ sim: S, enemy: e, damage: dmg, speed, dir });
  }

  /** Trigger Ghost-Step (Perfect Dodge) once per enemy/boss strike */
  function triggerGhostStep(attacker, strikeKey) {
    if (S.ghostUsed.has(strikeKey)) return false;
    S.ghostUsed.add(strikeKey);
    if (S.ghostUsed.size > 64) {
      const first = S.ghostUsed.values().next().value;
      S.ghostUsed.delete(first);
    }
    S.stats.perfectDodges++;
    S.slow = Math.max(S.slow, hold(GHOST_STEP.slowTicks));
    S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.ghostStep.hitstop));
    player.refreshDodge(player.kit.ghostRestoreAll);
    player.riposteTicks = GHOST_STEP.riposteWindow + S.mods.riposteWindowBonus;
    addFlow(FLOW.ghostStepGain);
    emit({
      type: 'ghostStep', x: player.x, y: player.y, facing: player.facing,
      attackerId: attacker?.id ?? 0, attackerKind: attacker?.kind ?? '',
      dir: [player.dir?.x ?? 0, player.dir?.y ?? 0],
    });
    S.mods.onPerfectDodge({ sim: S, attacker, x: player.x, y: player.y });
    return true;
  }

  // ---- Spawning ----

  function findSpawnSpot(kind, nearPt = null) {
    const d = ENEMIES[kind];
    const F = room.sockets?.fire ?? { x: room.w / 2, y: room.h / 2 };
    let x = 0, y = 0, found = false;
    for (let tries = 0; tries < 200 && !found; tries++) {
      if (nearPt && tries < 60) {
        const ang = rng.range(0, Math.PI * 2), dist = rng.range(24, 68);
        x = Math.max(24, Math.min(room.w - 24, nearPt.x + Math.cos(ang) * dist));
        y = Math.max(28, Math.min(room.h - 20, nearPt.y + Math.sin(ang) * dist));
      } else {
        x = rng.range(24, room.w - 24);
        y = d.flies ? rng.range(36, 90) : rng.range(60, room.h - 24);
        if (!encounter && tries < 120 && Math.hypot(x - F.x, (y - F.y) * 1.3) > TOKENS.spawnNearFire) continue;
        if (!encounter && !d.flies && y < 100) continue;
      }
      const far = Math.hypot(x - player.x, y - player.y) >= TOKENS.spawnDistance - tries * 0.5;
      const clear = d.flies || (
        nav.reaches(mainGround, x, y, d.r) &&
        !solidAt(Math.round(x), Math.round(y)) &&
        !solidAt(Math.round(x + 8), Math.round(y)) &&
        !solidAt(Math.round(x - 8), Math.round(y)) &&
        !solidAt(Math.round(x), Math.round(y - 5))
      );
      const apart = S.enemies.every((e) => Math.hypot(e.x - x, e.y - y) > 26);
      found = far && clear && apart;
    }
    if (!found && !d.flies) {
      x = player.x + (player.x < room.w / 2 ? 60 : -60);
      y = player.y;
      if (!nearPt) S.violations.push(`tick ${S.tick}: no reachable place found for a ${kind} to rise`);
    }
    return [x, y];
  }

  function spawnOne(spec, nearPt = null) {
    const kind = typeof spec === 'string' ? spec : spec.kind;
    const elite = typeof spec === 'object' && !!spec.elite;
    // Merge-safe fallback if encounter lists spider/bat before foe-smith's branch is merged
    const safeKind = ENEMIES[kind] ? kind : (kind === 'bat' ? 'owl' : 'centipede');
    const [x, y] = findSpawnSpot(safeKind, nearPt);
    const e = spawnEnemy(S.nextId++, safeKind, x, y, rng, { elite });
    if (elite && !e.elite) {
      e.elite = true;
      e.hp = Math.round(e.hp * 1.5);
    }
    ensureCombatFields(e);
    S.enemies.push(e);
    emit({ type: 'spawn', id: e.id, kind: safeKind, x, y, elite: !!e.elite });
    return e;
  }

  function spawnWave(n) {
    if (encounter && n > waveList.length && hasBoss && !S.bossSpawned) {
      S.bossSpawned = true;
      S.tokens.max = encounter.tokensMax ?? 2;
      const bp = room.sockets?.bossSpawn ?? { x: Math.round(room.w * 0.65), y: Math.round(room.h * 0.56) };
      S.boss = bossApi.spawnBoss(S.nextId++, encounter.boss, bp.x, bp.y, rng);
      ensureCombatFields(S.boss);
      S.boss.boss = true;
      emit({ type: 'spawn', id: S.boss.id, kind: S.boss.kind, x: S.boss.x, y: S.boss.y, boss: true });
      emit({ type: 'wave', n, of: S.totalWaves, boss: S.boss.kind });
      return;
    }
    const list = waveList[n - 1] ?? [];
    S.tokens.max = encounter?.tokensMax ?? tokensFor(n);
    for (const spec of list) spawnOne(spec);
    // If boss encounter has 0 prelude waves, spawn boss alongside or immediately
    if (encounter && waveList.length === 0 && hasBoss && !S.bossSpawned) {
      S.bossSpawned = true;
      const bp = room.sockets?.bossSpawn ?? { x: Math.round(room.w * 0.65), y: Math.round(room.h * 0.56) };
      S.boss = bossApi.spawnBoss(S.nextId++, encounter.boss, bp.x, bp.y, rng);
      ensureCombatFields(S.boss);
      S.boss.boss = true;
      emit({ type: 'spawn', id: S.boss.id, kind: S.boss.kind, x: S.boss.x, y: S.boss.y, boss: true });
    }
    emit({ type: 'wave', n, of: S.totalWaves });
  }

  // ---- Hero Damage & Fairness Assertions ----

  function hurtHero(e, from, attackSpec = null) {
    const a = attackSpec ?? e.attackSpec ?? ENEMIES[e.kind]?.attack ?? { damage: 18 };
    // Resolve the telegraph matching this strike (supports single enemy tele and multi-telegraph boss moves)
    let T = e.tele ?? null;
    if (e.boss && bossApi?.bossTelegraphs) {
      const bt = bossApi.bossTelegraphs(e) ?? [];
      T = bt.find((t) => telegraphAt(t, player.x, player.y) >= 0) ?? bt[0] ?? T;
    }

    if (S.heroInvulnerable()) {
      // Ghost-Step Case 1: dodging reactively (post-lock) through an active locked strike inside the perfect window!
      const win = GHOST_STEP.window + S.mods.ghostWindowBonus;
      if (player.state === 'dodge' && player.invulnerable && T?.locked && S.dodgeStart && S.dodgeStart.tick >= T.lockTick && (S.tick - S.dodgeStart.tick) <= win) {
        triggerGhostStep(e, `${e.id}:${T.start ?? e.t}`);
      }
      return;
    }

    // Strict fairness assertions, checked on every hit that lands
    if (!T || !T.locked) S.violations.push(`tick ${S.tick}: ${e.kind} hit before its shape locked`);
    else {
      if (S.tick - T.lockTick < TOKENS.minWarning) S.violations.push(`tick ${S.tick}: ${e.kind} hit ${S.tick - T.lockTick} ticks after locking (rule: ${TOKENS.minWarning})`);
      if (telegraphAt(T, player.x, player.y) < 0) S.violations.push(`tick ${S.tick}: ${e.kind} hit the hero outside its drawn shape`);
      if (T.shape === 'line' && !e.boss) {
        const off = Math.abs((e.x - T.x) * T.dir[1] - (e.y - T.y) * T.dir[0]);
        if (off > 1) S.violations.push(`tick ${S.tick}: ${e.kind} hit with its body ${off.toFixed(1)} px off its lane`);
      }
    }

    const dmg = S.mods.onTakeDamage({ sim: S, damage: a.damage, attacker: e });
    S.hp -= dmg;
    S.stats.hurts++;
    S.stats.damageBy[e.kind] = (S.stats.damageBy[e.kind] ?? 0) + dmg;
    resetFlow();

    const [dx, dy] = (() => { const x = player.x - from[0], y = player.y - from[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; })();
    S.stun = HERO_STATS.stun;
    S.mercy = HERO_STATS.protected + S.mods.mercyBonus;
    S.shove = { dx, dy, t: 0, ticks: HERO_STATS.shoveTicks, px: HERO_STATS.shove };
    player.interrupt?.('hurt');
    S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.hurt.hitstop));
    emit({ type: 'hurt', x: player.x, y: player.y, dir: [dx, dy], by: e.kind, damage: dmg });
    if (S.hp <= 0) { S.hp = 0; S.phase = 'dead'; S.result = 'dead'; player.interrupt('dead'); emit({ type: 'dead' }); }
  }

  // ---- Main 60 Hz Fixed Step ----
  // A button press keeps the place the player clicked, even if the camera moves during hitstop.
  // A click on the body of a hovering owl, bat, or boss aims at its ground position, where a swing connects.
  const swingPoints = { attack: null, heavy: null };
  function swingAim(point, axis, targets) {
    let pointerFacing = null;
    if (point) {
      const dx = point.x - player.x, dy = point.y - (player.y - HERO_STATS.pointerHeight);
      pointerFacing = dx || dy ? facingOf(dx, dy) : player.facing;
    }
    let aim = pointerFacing, aimGap = null, nearest = HERO_STATS.aimRange;
    let underCursor = null, cursorDistance = Infinity;
    for (const e of targets) {
      const dx = e.x - player.x, dy = e.y - player.y, dist = Math.hypot(dx, dy);
      const r = radiusOf(e);
      if (dist >= HERO_STATS.aimRange + (e.boss ? r : 0)) continue;
      const facing = facingOf(dx, dy);
      if (point) {
        const cursorGap = Math.hypot(point.x - e.x, point.y - (e.y - (e.z ?? 0) - r / 2));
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
   * @param {{ axis: { x: number, y: number }, attack?: boolean, heavy?: boolean, dodge?: boolean, attackPoint?: {x: number, y: number} | null, heavyPoint?: {x: number, y: number} | null }} inp
   */
  function step(inp) {
    S.events = []; S.calls++;
    if (inp.attack) { S.buf.attack = BUFFER.attack; swingPoints.attack = inp.attackPoint ?? null; }
    if (inp.heavy) { S.buf.heavy = BUFFER.heavy; swingPoints.heavy = inp.heavyPoint ?? null; }
    if (inp.dodge) S.buf.dodge = BUFFER.dodge;
    // hitstop: the world holds its breath. Presses made now are kept; nothing else moves.
    if (S.hitstop > 0) { S.hitstop--; return S; }
    // slow motion (wave-end / Ghost-Step dilation): every other step is held
    if (S.slow > 0 && S.slow-- % 2 === 0) return S;
    if (S.result === 'dead') { S.tick++; player.wait(); return S; }
    S.tick++;
    for (const k of ['attack', 'heavy', 'dodge']) if (S.buf[k] > 0) S.buf[k]--;
    if (S.mercy > 0) S.mercy--;

    // Combo rhythm decay
    if (S.combo.timer > 0) {
      if (--S.combo.timer === 0) { S.combo.count = 0; S.combo.variety = 0; S.combo.lastVerb = null; S.combo.recentVerbs = []; }
    } else if (S.combo.flow > 0) {
      S.combo.flow = Math.max(0, S.combo.flow - 0.5);
    }

    // Spider web decay & dodge-clearing
    let inWeb = false;
    if (S.webs.length) {
      for (let i = S.webs.length - 1; i >= 0; i--) {
        const w = S.webs[i];
        w.ticks--;
        const d = Math.hypot(player.x - w.x, player.y - w.y);
        if (w.ticks <= 0 || (player.state === 'dodge' && d <= w.r + 6)) {
          S.webs.splice(i, 1);
          continue;
        }
        if (d <= w.r) inWeb = true;
      }
    }

    // ---- the hero ----
    const targets = livingTargets();
    const preDodgeX = player.x, preDodgeY = player.y;
    if (S.stun > 0) {
      S.stun--; player.wait();
      if (S.shove && S.shove.t < S.shove.ticks) {
        const k0 = S.shove.t / S.shove.ticks, k1 = (S.shove.t + 1) / S.shove.ticks, ease = (k) => 1 - (1 - k) * (1 - k), d = S.shove.px * (ease(k1) - ease(k0));
        for (const [mx, my] of [[S.shove.dx * d, 0], [0, S.shove.dy * d]]) { const nx = player.x + mx, ny = player.y + my; if (!feetBlocked(nx, ny)) { player.x = nx; player.y = ny; } }
        S.shove.t++;
      }
      if (S.stun === 0) player.interrupt?.('idle');
    } else {
      const speedMul = S.mods.moveSpeedMul * (inWeb ? 0.55 : 1);
      player.update(STEP, {
        axis: inp.axis, attack: S.buf.attack > 0, heavy: S.buf.heavy > 0, dodge: S.buf.dodge > 0,
        aimFor: (action) => swingAim(swingPoints[action], inp.axis, targets),
        speedMul, dodgeTravelMul: S.mods.dodgeTravelMul, slashTint: S.mods.slashTint,
        consume: (a) => { S.buf[a] = 0; },
      }, solidAt);
    }

    // a new verb is a new swing or dodge
    if (player.state !== S.lastState || (player.verb && player.t === 1)) {
      if (player.verb && player.t === 1) {
        S.swing++; S.swingHit = new Set();
        if (player.state === 'dodge') {
          S.stats.dodges++;
          S.dodgeStart = { tick: S.tick, x: preDodgeX, y: preDodgeY };
          emit({ type: 'dodge', verb: 'dodge', weapon: player.weapon, x: player.x, y: player.y, facing: player.facing });
          S.mods.onDash({ sim: S, x: preDodgeX, y: preDodgeY, facing: player.facing });
        } else {
          emit({ type: 'swing', verb: player.state, weapon: player.weapon, riposte: !!player.riposteActive, x: player.x, y: player.y, facing: player.facing });
        }
      }
      S.lastState = player.state;
    }

    // ---- active hero swing hits ----
    const v = player.verb, hit = v ? player.hit : null;
    if (hit && player.t - 1 >= v.startup && player.t - 1 < v.startup + v.active) {
      const F = facingVec(player.facing);
      const isFirstActive = player.t - 1 === v.startup;
      const isHeavy = HEAVY_VERBS.has(player.state);
      const isFinisher = FINISHER_VERBS.has(player.state);
      const isRiposte = !!player.riposteActive;
      let landed = false, killed = false, anyCrit = false, stone = null;

      // Weapon/Temper shockwave center (for Staff Vault-Shockwave / Sword T3 finishers)
      const swCenter = hit.shockwaveR ? { x: player.x + F.x * 16, y: player.y + F.y * 16 } : null;
      if (swCenter && isFirstActive) {
        emit({ type: 'shockwave', element: hit.element ?? (isRiposte ? 'ghost' : 'default'), x: swCenter.x, y: swCenter.y, r: hit.shockwaveR });
      }

      for (const e of targets) {
        if (S.swingHit.has(e.id) || e.state === 'dead' || e.state === 'spawn') continue;
        ensureCombatFields(e);
        const inSector = e.boss
          ? (() => {
            const r = radiusOf(e), dx = e.x - player.x, dy = e.y - player.y, dist = Math.hypot(dx, dy);
            if (dist - r > hit.reach) return false;
            if (dist < r + 2) return true;
            const ang = Math.acos(Math.max(-1, Math.min(1, (dx * F.x + dy * F.y) / dist)));
            return ang <= (hit.half * Math.PI) / 180 + Math.asin(Math.min(1, r / dist));
          })()
          : arcHits(player, F, hit.reach, hit.half, e);
        const inShockwave = !inSector && !!swCenter && (Math.hypot(e.x - swCenter.x, e.y - swCenter.y) <= hit.shockwaveR + radiusOf(e));
        if (!inSector && !inShockwave) continue;

        const at = sheltered(e);
        if (at) { stone ??= at; continue; }

        S.swingHit.add(e.id); landed = true;
        S.stats.hits++; S.stats.hitsBy[player.state] = (S.stats.hitsBy[player.state] ?? 0) + 1;

        const dx = e.x - player.x, dy = e.y - player.y, l = Math.hypot(dx, dy) || 1;
        const dir = inShockwave
          ? [dx / l, dy / l]
          : [(dx / l) * 0.6 + F.x * 0.4, (dy / l) * 0.6 + F.y * 0.4];

        // Compute damage with Flow, Backstab, Execution, Boons, Mark, and Counter-Riposte
        let dmg = hit.damage * (inShockwave ? 0.6 : 1);
        if (S.combo.flow >= FLOW.threshold) {
          const frac = (S.combo.flow - FLOW.threshold) / (FLOW.maxFlow - FLOW.threshold);
          dmg *= 1 + frac * FLOW.maxDmgBonus;
        }
        dmg *= S.mods.weaponDamageMul(e, S.combo.flow);

        // Backstab bonus (Daggers)
        let backstab = false;
        if (hit.backstabMul) {
          const ef = facingVec(e.facing ?? 0);
          const toHeroX = (player.x - e.x) / l, toHeroY = (player.y - e.y) / l;
          if (ef.x * toHeroX + ef.y * toHeroY < player.kit.backstabCos || e.state === 'stagger') {
            dmg *= hit.backstabMul;
            backstab = true;
          }
        }

        // Poise-Broken Execution bonus (ONLY on 'stagger', never on standard 'recover')
        if (e.state === 'stagger') {
          dmg *= (hit.staggerBonusMul ?? POISE_RULES.executionBonus) + S.mods.executionBonusAdd;
        }

        // Smoking Reeds first-hit Mark
        if (S.mods.firstHitMark && e.hp >= e.maxHp) {
          S.applyStatus(e, 'mark', { stacks: 1 });
        }

        // Critical Strike check (Counter-Riposte, Mark consumed on Heavy, or natural crit chance)
        const markConsumed = !!((isHeavy || isRiposte) && e.status?.mark);
        if (markConsumed) e.status.mark = null;
        let crit = isRiposte || markConsumed;
        if (!crit) {
          const flowCrit = S.combo.flow >= FLOW.threshold ? ((S.combo.flow - FLOW.threshold) / (FLOW.maxFlow - FLOW.threshold)) * FLOW.maxCritBonus : 0;
          const chance = S.mods.extraCritChance(e) + flowCrit;
          if (chance > 0 && rng.chance(chance)) crit = true;
        }
        if (crit) {
          anyCrit = true;
          S.stats.crits++;
          if (isRiposte) dmg *= (player.kit.riposteDmgMul ?? GHOST_STEP.riposteDmgMul) + S.mods.riposteCritBonus;
          else if (markConsumed) dmg *= STATUS_TUNING.mark.heavyCritMul;
          else dmg *= S.mods.critDmgMul;
        }
        const finalDamage = Math.max(1, Math.round(dmg));
        const kbMul = S.mods.knockbackMul * (e.status?.gale ? STATUS_TUNING.gale.kbMul : 1) * (inShockwave ? 0.8 : 1);
        const finalKb = hit.knockback * kbMul;
        const basePoise = (hit.poise ?? hit.damage * POISE_RULES.defaultPoiseRatio) * (inShockwave ? 0.6 : 1);
        const poiseDmg = Math.round(basePoise * S.mods.poiseMul + (isRiposte ? GHOST_STEP.ripostePoiseBonus : 0));

        const resolvedHit = { ...hit, damage: finalDamage, knockback: finalKb, poise: poiseDmg };
        const was = e.state;
        const prevPoise = e.poise;
        const prevEvLen = S.events.length;
        const dead = e.boss
          ? !!bossApi?.strikeBoss?.(e, resolvedHit, dir, S)
          : strikeEnemy(e, resolvedHit, dir, S);

        // Determine primary status applied & element for VFX/audio
        const statusApplied = [];
        if (!dead) {
          if (hit.applyBurn) { S.applyStatus(e, 'burn', { stacks: hit.applyBurn }); statusApplied.push('burn'); }
          if (hit.applyBleed) { S.applyStatus(e, 'bleed', { stacks: hit.applyBleed, maxBonus: S.mods.bleedMaxBonus }); statusApplied.push('bleed'); }
          if (hit.applyGale) { S.applyStatus(e, 'gale', { stacks: 1 }); statusApplied.push('gale'); }
          if (hit.applyMark) { S.applyStatus(e, 'mark', { stacks: 1 }); statusApplied.push('mark'); }
        }

        // Update Combo & Flow
        addFlow(FLOW.hitGain, player.state);

        // Cumulative Poise Break (merge-safe: skips double subtraction if strikeEnemy/strikeBoss already handled poise)
        const enemyHandledPoise = e.poise !== prevPoise || (was !== 'stagger' && e.state === 'stagger');
        const alreadyEmittedBreak = S.events.slice(prevEvLen).some((ev) => ev.type === 'staggerBreak' && ev.id === e.id);
        let broke = !dead && was !== 'stagger' && e.state === 'stagger';
        if (!dead && !enemyHandledPoise) {
          if (applyPoiseDamage(e, poiseDmg, dir)) broke = true;
        } else if (!dead && broke) {
          e.poise = e.poiseMax;
          e.poiseBroken = true;
          e.poiseStaggerRem = Math.max(e.poiseStaggerRem ?? 0, POISE_RULES.staggerDuration);
          S.stats.staggerBreaks++;
          addFlow(FLOW.staggerGain);
          S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.poiseBreak.hitstop));
          if (!alreadyEmittedBreak) {
            emit({ type: 'staggerBreak', id: e.id, kind: e.kind, boss: !!e.boss, x: e.x, y: e.y, z: e.z ?? 0, dir });
          }
        }

        // Daggers native heavy bleed rupture (even without Flayed Rupture boon!)
        if (!dead && player.weapon === 'daggers' && isHeavy && e.status?.bleed?.stacks >= 3 && !S.mods.boons.has('itz_flayed_rupture')) {
          S.ruptureBleed(e, { dir, mul: 0.75, source: 'daggers_heavy' });
        }

        const element = isRiposte ? 'ghost' : (hit.element ?? (S.mods.slashTint !== 'default' ? S.mods.slashTint : 'default'));
        emit({
          type: 'hit', x: e.x, y: e.y, z: e.z ?? 0, tier: hit.tier, verb: player.state, weapon: player.weapon,
          damage: finalDamage, crit, riposte: isRiposte, backstab, element,
          statusApplied: statusApplied.length ? statusApplied : undefined,
          combo: S.combo.count, dir, facing: player.facing, id: e.id, kind: e.kind, boss: !!e.boss,
          dead: dead || e.state === 'dead',
          broke,
          shrugged: !dead && was === 'tele' && e.state === 'tele',
        });

        // Fire unified boon trigger pipeline!
        const trigCtx = { sim: S, enemy: e, hit: resolvedHit, verb: player.state, damage: finalDamage, crit, riposte: isRiposte, markConsumed, dir, isHeavy, isLight: !isHeavy, isFinisher };
        if (!dead && e.state !== 'dead') {
          if (isHeavy) S.mods.onHeavy(trigCtx);
          else S.mods.onLight(trigCtx);
          S.mods.onHit(trigCtx);
          if (crit) S.mods.onCrit(trigCtx);
        }

        if (dead) {
          killed = true;
          onTargetKilled(e, dir);
        } else if (e.state === 'dead') {
          killed = true;
        }
      }

      // blade stopped by tall stone
      if (stone && !landed && S.swingStone !== S.swing) {
        S.swingStone = S.swing; S.stats.stone++;
        S.hitstop = Math.max(S.hitstop, hold(FEEDBACK.stone.hitstop));
        emit({ type: 'blocked', x: stone[0], y: stone[1], verb: player.state, weapon: player.weapon, tier: hit.tier, facing: player.facing, dir: [F.x, F.y] });
      }
      if (landed) {
        const allDead = S.enemies.every((e) => e.state === 'dead') && (!S.boss || S.boss.state === 'dead');
        const last = killed && S.phase === 'fight' && allDead;
        S.hitstop = Math.max(S.hitstop, hold(
          FEEDBACK.tier[hit.tier].hitstop +
          (anyCrit ? FEEDBACK.crit.hitstop : 0) +
          (killed ? FEEDBACK.kill.hitstop : 0) +
          (last ? FEEDBACK.last.hitstop : 0)
        ));
        if (last) { S.slow = Math.max(S.slow, hold(FEEDBACK.last.slow)); emit({ type: 'last', x: player.x, y: player.y }); }
      }
    }

    // ---- Status Effect Ticks & Delayed Shadow Echoes ----
    for (const e of livingTargets()) {
      ensureCombatFields(e);
      if (e.wallSlamCd > 0) e.wallSlamCd--;
      if (e.cinderCd > 0) e.cinderCd--;
      if (e.poiseRegenT > 0) e.poiseRegenT--;
      else if (e.state !== 'stagger' && e.poise < e.poiseMax) e.poise = Math.min(e.poiseMax, e.poise + POISE_RULES.regenPerTick);

      const st = e.status;
      if (st.burn) {
        st.burn.ticks--;
        if (--st.burn.tickT <= 0) {
          st.burn.tickT = STATUS_TUNING.burn.tickEvery;
          const dmg = Math.max(1, Math.round((STATUS_TUNING.burn.baseDmg + (st.burn.power - 1) * 2) * st.burn.stacks * S.mods.burnDmgMul));
          emit({ type: 'statusTick', status: 'burn', id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z ?? 0, damage: dmg });
          S.dealBonusDamage(e, dmg, { element: 'fire', source: 'burn' });
        }
        if (st.burn && st.burn.ticks <= 0) st.burn = null;
      }
      if (e.state !== 'dead' && st.bleed) {
        st.bleed.ticks--;
        if (--st.bleed.tickT <= 0) {
          st.bleed.tickT = STATUS_TUNING.bleed.tickEvery;
          const dmg = Math.max(1, STATUS_TUNING.bleed.dmgPerStack * st.bleed.stacks);
          emit({ type: 'statusTick', status: 'bleed', id: e.id, kind: e.kind, x: e.x, y: e.y, z: e.z ?? 0, damage: dmg });
          S.dealBonusDamage(e, dmg, { element: 'bleed', source: 'bleed' });
        }
        if (st.bleed && st.bleed.ticks <= 0) st.bleed = null;
      }
      if (st.gale && --st.gale.ticks <= 0) st.gale = null;
      if (st.mark && --st.mark.ticks <= 0) st.mark = null;
    }

    if (S.echoes.length) {
      for (let i = S.echoes.length - 1; i >= 0; i--) {
        const ec = S.echoes[i];
        if (--ec.delay > 0) continue;
        S.echoes.splice(i, 1);
        const target = ec.isBoss
          ? (S.boss && S.boss.id === ec.targetId && S.boss.state !== 'dead' ? S.boss : null)
          : S.enemies.find((q) => q.id === ec.targetId && q.state !== 'dead');
        const ex = target ? target.x : ec.x, ey = target ? target.y : ec.y;
        emit({ type: 'shadowEcho', id: ec.targetId, x: ex, y: ey, damage: ec.damage, fire: ec.fire });
        if (target) {
          if (ec.fire) S.applyStatus(target, 'burn', { stacks: 1 });
          S.dealBonusDamage(target, ec.damage, { element: ec.fire ? 'fire' : 'shadow', poise: 10, dir: ec.dir, source: 'shadowEcho' });
        }
      }
    }

    S.mods.onTick({ sim: S });

    // ---- enemies & boss ----
    const hc = nav.cellOf(player.x, player.y);
    if (hc !== heroCell) { heroCell = hc; heroFlood = nav.flood(player.x, player.y); }

    const wallSlammedThisTick = new Set();
    const world = {
      tick: S.tick, hero: player, heroOpen: S.phase === 'fight', tokens: S.tokens, rng,
      enemies: S.enemies,
      solidAt, coverAt,
      path: (e) => nav.downhill(heroFlood, e.x, e.y),
      bounds: { w: room.w, h: room.h },
      emit,
      hitHero: hurtHero,
      shadeAt, sight, sideToClear,
      addWeb: S.addWeb,
      spawnAdd: (kind, x, y, opts = {}) => spawnOne({ kind, elite: !!opts.elite }, { x, y }),
      onWallSlam: (e, speed, dir, isCover) => {
        wallSlammedThisTick.add(e.id);
        handleWallSlam(e, speed, dir, isCover);
      },
    };

    const win = GHOST_STEP.window + S.mods.ghostWindowBonus;
    for (const e of S.enemies) {
      ensureCombatFields(e);
      const prevState = e.state;
      const snap = { x: e.x, y: e.y, vx: e.vx, vy: e.vy, speed: Math.hypot(e.vx ?? 0, e.vy ?? 0) };
      updateEnemy(e, world);

      // Hold extended Poise-Break stagger duration cleanly until poiseStaggerRem expires
      if (e.poiseBroken && e.state !== 'dead') {
        if (e.poiseStaggerRem > 0) {
          e.poiseStaggerRem--;
          if (e.state === 'idle') { e.state = 'stagger'; e.t = 1; e.wants = false; }
        } else {
          e.poiseBroken = false;
        }
      }

      // Pre-merge Wall-Slam detection fallback (when enemies.js did not invoke w.onWallSlam)
      if (!wallSlammedThisTick.has(e.id) && e.state !== 'dead' && !ENEMIES[e.kind]?.flies && snap.speed >= WALL_SLAM.minSpeed && (e.wallSlamCd ?? 0) <= 0) {
        const d = ENEMIES[e.kind];
        const l = snap.speed || 1, ux = snap.vx / l, uy = snap.vy / l;
        const blockedX = Math.abs(snap.vx) > 0.5 && Math.abs((e.x - snap.x) - snap.vx) > Math.abs(snap.vx) * 0.4;
        const blockedY = Math.abs(snap.vy) > 0.5 && Math.abs((e.y - snap.y) - snap.vy) > Math.abs(snap.vy) * 0.4;
        if (blockedX || blockedY) {
          const bx = Math.round(e.x + ux * (d.r * 0.6 + 2)), by = Math.round(e.y + uy * (d.r * 0.4 + 2));
          const hitCover = coverAt(bx, by) || coverAt(Math.round(e.x + Math.sign(snap.vx) * (d.r * 0.6 + 2)), Math.round(e.y)) || coverAt(Math.round(e.x), Math.round(e.y + Math.sign(snap.vy) * (d.r * 0.4 + 2)));
          if (hitCover) handleWallSlam(e, snap.speed, [ux, uy], true);
        }
      }

      // Ghost-Step Case 2: enemy strike just fired and hero dodged cleanly OUT of its locked telegraph within the window!
      if (prevState === 'tele' && e.state === 'active' && e.tele?.locked && S.dodgeStart && S.dodgeStart.tick >= e.tele.lockTick && (S.tick - S.dodgeStart.tick) <= win) {
        if (telegraphAt(e.tele, S.dodgeStart.x, S.dodgeStart.y) >= 0 && telegraphAt(e.tele, player.x, player.y) < 0) {
          triggerGhostStep(e, `${e.id}:${e.tele.start ?? e.t}`);
        }
      }
    }

    // Update active Boss (delegated cleanly to boss.js via bossApi)
    if (S.boss && S.boss.state !== 'dead' && bossApi?.updateBoss) {
      const prevBossState = S.boss.state;
      bossApi.updateBoss(S.boss, world);
      if (prevBossState === 'tele' && S.boss.state === 'active' && S.dodgeStart && (S.tick - S.dodgeStart.tick) <= win) {
        const bts = bossApi.bossTelegraphs ? bossApi.bossTelegraphs(S.boss) : (S.boss.tele ? [S.boss.tele] : []);
        for (const T of bts) {
          if (T?.locked && S.dodgeStart.tick >= T.lockTick && telegraphAt(T, S.dodgeStart.x, S.dodgeStart.y) >= 0 && telegraphAt(T, player.x, player.y) < 0) {
            triggerGhostStep(S.boss, `${S.boss.id}:${T.start ?? S.boss.t}`);
            break;
          }
        }
      }
    }

    // turns: one grant a tick at most, to whoever has waited longest (ties to the older enemy)
    if (S.tokens.held.size < S.tokens.max && S.tick - S.tokens.lastStart >= TOKENS.gap) {
      let pick = null;
      for (const e of S.enemies) {
        if (!e.wants || e.state !== 'idle') continue;
        const teleTicks = e.attackSpec?.telegraph ?? ENEMIES[e.kind].attack.telegraph;
        if (S.tick + teleTicks < S.tokens.lastImpact + TOKENS.impactGap) continue;
        if (!pick || e.waited > pick.waited) pick = e;
      }
      if (pick) {
        beginAttack(pick, world);
        const teleTicks = pick.attackSpec?.telegraph ?? ENEMIES[pick.kind].attack.telegraph;
        S.tokens.lastImpact = S.tick + teleTicks;
      }
    }

    // strict token invariants
    const liveThreats = S.enemies.filter((e) => e.state === 'tele' || e.state === 'active').length + (S.boss && S.boss.token ? 1 : 0);
    if (liveThreats !== S.tokens.held.size) S.violations.push(`tick ${S.tick}: ${S.tokens.held.size} tokens held but ${liveThreats} enemies winding up or striking`);
    if (S.tokens.held.size > S.tokens.max) S.violations.push(`tick ${S.tick}: ${S.tokens.held.size} live threats with ${S.tokens.max} tokens`);

    // body separation
    const nudge = (e, mx, my) => { const nx = e.x + mx, ny = e.y + my; if (ENEMIES[e.kind]?.flies || !solidAt(Math.round(nx), Math.round(ny))) { e.x = nx; e.y = ny; } };
    const alive = S.enemies.filter((e) => e.state !== 'dead' && e.state !== 'spawn');
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i], ra = ENEMIES[a.kind].r;
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j], dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01, rb = ENEMIES[b.kind].r, need = (ra + rb) * (ra >= 10 && rb >= 10 ? 1.7 : 1.15);
        if (dist < need && a.state !== 'active' && b.state !== 'active') { const k = (need - dist) * 0.25 / dist; nudge(a, -dx * k, -dy * k); nudge(b, dx * k, dy * k); }
      }
      const dx = a.x - player.x, dy = a.y - player.y, dist = Math.hypot(dx, dy) || 0.01, need = ra + 4;
      if (dist < need && a.state !== 'active' && !ENEMIES[a.kind].flies) { const k = (need - dist) * 0.5 / dist; nudge(a, dx * k, dy * k); }
    }
    S.enemies = S.enemies.filter((e) => !(e.state === 'dead' && e.dead > 30));

    // ---- waves / room completion ----
    const allClear = S.enemies.every((e) => e.state === 'dead') && (!S.boss || S.boss.state === 'dead');
    if (S.phase === 'lull') {
      if (--S.lull <= 0) {
        if (S.wave >= S.totalWaves) {
          S.phase = 'won'; S.result = 'won'; S.roomCleared = true;
          if (S.mods.roomClearHeal > 0 && S.hp < S.maxHp) {
            const healed = Math.min(S.maxHp - S.hp, S.mods.roomClearHeal);
            S.hp += healed;
            emit({ type: 'heal', amount: healed, source: 'comitl_jar', x: player.x, y: player.y });
          }
          emit({ type: 'roomClear', archetype: room.archetype ?? 'near_bank', chalchihuitl: S.stats.chalchihuitl });
          emit({ type: 'win' });
        } else {
          S.wave++; S.phase = 'fight'; spawnWave(S.wave);
        }
      }
    } else if (S.phase === 'fight' && allClear) {
      if (encounter && S.wave >= S.totalWaves) {
        S.phase = 'won'; S.result = 'won'; S.roomCleared = true;
        if (S.mods.roomClearHeal > 0 && S.hp < S.maxHp) {
          const healed = Math.min(S.maxHp - S.hp, S.mods.roomClearHeal);
          S.hp += healed;
          emit({ type: 'heal', amount: healed, source: 'comitl_jar', x: player.x, y: player.y });
        }
        emit({ type: 'cleared', n: S.wave });
        emit({ type: 'roomClear', archetype: room.archetype ?? 'near_bank', chalchihuitl: S.stats.chalchihuitl });
        emit({ type: 'win' });
      } else {
        S.phase = 'lull';
        S.lull = encounter ? 40 : TOKENS.lull;
        emit({ type: 'cleared', n: S.wave });
      }
    }

    return S;
  }

  S.step = step;
  return S;
}
