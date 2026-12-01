// Seeded Apanohuayan descent graph, RunState machine, and Bardo Smith meta-progression.
// 100% DOM-free: localStorage access is strictly guarded so Node tools and private
// windows run cleanly with zero side effects. Every random decision flows through
// src/engine/rng.js so the same seed always builds the exact same descent road.

import { createRng, hashInts } from '../engine/rng.js';
import { ROOM_ARCHETYPES } from '../world/biome.js';

export const STORAGE_KEY = 'chthonia.meta.v1';
export const DEITY_IDS = ['xiuhtecuhtli', 'itzpapalotl', 'ehecatl', 'tezcatlipoca'];
export const WEAPON_IDS = ['sword', 'staff', 'daggers'];

/**
 * Bardo Smith weapon tempers: tier 1 / 2 / 3 costs [30, 65, 110] Chalchihuitl.
 * Each tier meaningfully transforms weapon verbs (paired with src/game/weapons.js).
 */
export const SMITH_UPGRADES = {
  sword: [
    { tier: 1, id: 'sword_t1_keen_step', name: 'Keen Dash-Thrust', cost: 30, desc: 'Dash-Strike reaches +8 px further, deals +5 damage, and chains into heavy pierce.' },
    { tier: 2, id: 'sword_t2_crescent_edge', name: 'Ringing Crescent', cost: 65, desc: 'Branching heavy finishers wind up 2 ticks faster and deal +25% poise damage.' },
    { tier: 3, id: 'sword_t3_bardo_edge', name: 'Clear-Light Edge', cost: 110, desc: 'Overhead finishers unleash a turquoise shockwave; Counter-Riposte deals 1.85x damage.' },
  ],
  staff: [
    { tier: 1, id: 'staff_t1_long_vault', name: 'Extended Pole-Vault', cost: 30, desc: 'Dash-Vault travels +10 px further and chains earlier into sweep or vault-slam.' },
    { tier: 2, id: 'staff_t2_stone_quake', name: 'Basalt Quake', cost: 65, desc: 'Vault-Shockwave expands +12 px wider and deals +50% Wall-Slam damage.' },
    { tier: 3, id: 'staff_t3_resin_flame', name: 'Ocotl Resin-Flame', cost: 110, desc: 'Heavy slams and ash-slams ignite Burning and deal +30% poise damage.' },
  ],
  daggers: [
    { tier: 1, id: 'daggers_t1_keen_flurry', name: 'Serrated Flurry', cost: 30, desc: 'Cross-Cut inflicts Bleed; Shadow Dart deals +4 damage with wider backstab angle.' },
    { tier: 2, id: 'daggers_t2_twin_shadow', name: 'Twin Shadow-Step', cost: 65, desc: 'Dodge charges refill 5 ticks faster; Ghost-Step restores both charges at once.' },
    { tier: 3, id: 'daggers_t3_obsidian_rend', name: 'Itztli Execution', cost: 110, desc: 'Heavy Lacerate ruptures Bleed for +40% bonus damage and deals 1.75x on backstab/stagger.' },
  ],
};

/**
 * @typedef {{
 *   version: number,
 *   chalchihuitl: number,
 *   weapon: 'sword' | 'staff' | 'daggers',
 *   tempers: { sword: number, staff: number, daggers: number },
 *   runs: number,
 *   clears: number,
 *   bestDepth: number,
 *   bestTimeTicks: number,
 *   totalKills: number,
 *   discoveredSynergies: string[],
 *   discoveredBoons: string[],
 *   discoveredArtifacts: string[],
 *   history: Array<{ seed: number, weapon: string, won: boolean, depth: number, kills: number, ticks: number, chalchihuitl: number, synergies: string[] }>
 * }} MetaState
 */

/** @returns {MetaState} */
export function defaultMeta() {
  return {
    version: 1,
    chalchihuitl: 0,
    weapon: 'sword',
    tempers: { sword: 0, staff: 0, daggers: 0 },
    runs: 0,
    clears: 0,
    bestDepth: 0,
    bestTimeTicks: 0,
    totalKills: 0,
    discoveredSynergies: [],
    discoveredBoons: [],
    discoveredArtifacts: [],
    history: [],
  };
}

/** Merge raw/partial saved data cleanly into a valid MetaState */
function normalizeMeta(raw) {
  const base = defaultMeta();
  if (!raw || typeof raw !== 'object') return base;
  const clampTier = (v) => Math.max(0, Math.min(3, Math.floor(Number(v) || 0)));
  return {
    version: 1,
    chalchihuitl: Math.max(0, Math.floor(Number(raw.chalchihuitl) || 0)),
    weapon: WEAPON_IDS.includes(raw.weapon) ? raw.weapon : 'sword',
    tempers: {
      sword: clampTier(raw.tempers?.sword),
      staff: clampTier(raw.tempers?.staff),
      daggers: clampTier(raw.tempers?.daggers),
    },
    runs: Math.max(0, Math.floor(Number(raw.runs) || 0)),
    clears: Math.max(0, Math.floor(Number(raw.clears) || 0)),
    bestDepth: Math.max(0, Math.floor(Number(raw.bestDepth) || 0)),
    bestTimeTicks: Math.max(0, Math.floor(Number(raw.bestTimeTicks) || 0)),
    totalKills: Math.max(0, Math.floor(Number(raw.totalKills) || 0)),
    discoveredSynergies: Array.isArray(raw.discoveredSynergies) ? [...new Set(raw.discoveredSynergies.map(String))] : [],
    discoveredBoons: Array.isArray(raw.discoveredBoons) ? [...new Set(raw.discoveredBoons.map(String))] : [],
    discoveredArtifacts: Array.isArray(raw.discoveredArtifacts) ? [...new Set(raw.discoveredArtifacts.map(String))] : [],
    history: Array.isArray(raw.history) ? raw.history.slice(0, 12) : [],
  };
}

/** Load Bardo meta-progression safely (returns defaultMeta when DOM/localStorage unavailable). */
export function loadMeta() {
  if (typeof localStorage === 'undefined') return defaultMeta();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultMeta();
    return normalizeMeta(JSON.parse(raw));
  } catch {
    return defaultMeta();
  }
}

/** Save Bardo meta-progression safely (no-op when DOM/localStorage unavailable). */
export function saveMeta(meta) {
  if (typeof localStorage === 'undefined' || !meta) return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeMeta(meta)));
    return true;
  } catch {
    return false;
  }
}

/** Next smith temper upgrade for `weapon`, or null if already maxed (tier 3). */
export function nextTemperFor(meta, weapon) {
  const list = SMITH_UPGRADES[weapon];
  if (!list) return null;
  const cur = Math.max(0, Math.min(3, Math.floor(meta?.tempers?.[weapon] ?? 0)));
  return cur < list.length ? list[cur] : null;
}

/** @param {MetaState} meta @param {string} weapon */
export function canBuyTemper(meta, weapon) {
  const next = nextTemperFor(meta, weapon);
  return !!next && (meta?.chalchihuitl ?? 0) >= next.cost;
}

/**
 * Purchase the next Smith weapon temper if affordable. Persists to localStorage when available.
 * @param {MetaState} meta @param {string} weapon
 */
export function buyTemper(meta, weapon) {
  const next = nextTemperFor(meta, weapon);
  if (!next || (meta?.chalchihuitl ?? 0) < next.cost) {
    return { ok: false, tier: meta?.tempers?.[weapon] ?? 0, cost: next?.cost ?? 0, upgrade: next, meta };
  }
  meta.chalchihuitl -= next.cost;
  meta.tempers[weapon] = next.tier;
  saveMeta(meta);
  return { ok: true, tier: next.tier, cost: next.cost, upgrade: next, meta };
}

const idOf = (x) => (typeof x === 'string' ? x : x?.id ?? '');

/**
 * Carry Chalchihuitl, discoveries, and records from a finished run home to the Bardo.
 * Safe against duplicate application on the same run object.
 * @param {MetaState} meta @param {ReturnType<typeof createRunState>} run
 */
export function applyRunToMeta(meta, run) {
  if (!meta || !run || run.metaApplied) return meta;
  run.metaApplied = true;
  const node = currentNode(run);
  const depthReached = Math.max(node?.depth ?? 0, (run.visited?.length ?? 1) - 1);
  const won = run.status === 'won';

  meta.runs += 1;
  if (won) meta.clears += 1;
  meta.chalchihuitl += Math.max(0, Math.floor(run.chalchihuitl ?? 0));
  meta.bestDepth = Math.max(meta.bestDepth, won ? (run.graph?.depths ?? 7) : depthReached + 1);
  meta.totalKills += Math.max(0, Math.floor(run.stats?.kills ?? 0));
  if (won && run.stats?.ticks > 0 && (meta.bestTimeTicks === 0 || run.stats.ticks < meta.bestTimeTicks)) {
    meta.bestTimeTicks = run.stats.ticks;
  }

  const mergeUnique = (arr, incoming) => {
    const set = new Set(arr);
    for (const item of incoming ?? []) {
      const id = idOf(item);
      if (id) set.add(id);
    }
    return [...set];
  };
  meta.discoveredSynergies = mergeUnique(meta.discoveredSynergies, run.synergies);
  meta.discoveredBoons = mergeUnique(meta.discoveredBoons, run.boons);
  meta.discoveredArtifacts = mergeUnique(meta.discoveredArtifacts, run.artifacts);

  meta.history = [
    {
      seed: run.seed >>> 0,
      weapon: run.weapon,
      won,
      depth: depthReached + 1,
      kills: run.stats?.kills ?? 0,
      ticks: run.stats?.ticks ?? 0,
      chalchihuitl: Math.max(0, Math.floor(run.chalchihuitl ?? 0)),
      synergies: (run.synergies ?? []).map(idOf).filter(Boolean),
    },
    ...(meta.history ?? []),
  ].slice(0, 12);

  saveMeta(meta);
  return meta;
}

// ---- Seeded 7-Depth Apanohuayan Descent Graph ---------------------------------------------------

/**
 * @typedef {{
 *   id: string,
 *   depth: number,
 *   lane: number,
 *   archetype: 'near_bank'|'reed_shoals'|'basalt_cairn'|'kin_fire'|'obsidian_spit'|'boss_ford',
 *   kind: 'combat'|'elite'|'event'|'rest'|'boss',
 *   reward: 'boon'|'artifact'|'event'|'rest'|'boss',
 *   deity?: string,
 *   next: string[],
 *   seed: number,
 *   title: string
 * }} RunNode
 */

/**
 * Generate a deterministic 7-depth branching descent DAG for Apanohuayan:
 *   Depth 0: Near Bank (Entry Fight · Boon)
 *   Depth 1: Branching Reed Shoals / Basalt Cairn (Boon vs Artifact)
 *   Depth 2: Branching Mythic Event (Kin-Fire) vs Combat (Boon)
 *   Depth 3: Branching Elite Trial (Obsidian Spit) vs Combat (Artifact)
 *   Depth 4: Branching Combat (Boon) vs Event/Elite (varied by seed)
 *   Depth 5: Kin-Fire Crossing (Rest & Shrine clearing before the Boss)
 *   Depth 6: Ford of Xochitonal (Biome Boss + Tawny Dog Crossing)
 * @param {number} seed
 */
export function createRunGraph(seed) {
  const s = seed >>> 0;
  const rng = createRng(hashInts(s, 0x9a74c));

  // Shuffle the 4 boon deities so each run weaves a fresh sequence of blessings & synergies
  const deities = [...DEITY_IDS];
  for (let i = deities.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [deities[i], deities[j]] = [deities[j], deities[i]];
  }
  let deityCursor = 0;
  const nextDeity = () => deities[deityCursor++ % deities.length];

  const combatArchPair = () => (rng.chance(0.5) ? ['reed_shoals', 'basalt_cairn'] : ['basalt_cairn', 'reed_shoals']);
  const maybeSwap = (a, b) => (rng.chance(0.5) ? [a, b] : [b, a]);

  /** @type {Record<string, RunNode>} */
  const nodes = {};
  /** @type {RunNode[]} */
  const list = [];
  /** @type {string[][]} */
  const layers = [];

  const mkNode = (id, depth, lane, archetype, kind, reward, deity, next) => {
    const node = {
      id,
      depth,
      lane,
      archetype,
      kind,
      reward,
      ...(deity ? { deity } : {}),
      next,
      seed: hashInts(s, depth + 1, lane + 1, 0x70de),
      title: ROOM_ARCHETYPES[archetype]?.title ?? archetype,
    };
    nodes[id] = node;
    list.push(node);
    return node;
  };

  // Depth 0: Near Bank entry fight
  mkNode('d0_0', 0, 0, 'near_bank', 'combat', 'boon', nextDeity(), ['d1_0', 'd1_1']);
  layers.push(['d0_0']);

  // Depth 1: Combat + Boon vs Combat + Artifact across Reed Shoals & Basalt Cairn
  const [a1, b1] = combatArchPair();
  const d1Specs = maybeSwap(
    { archetype: a1, kind: 'combat', reward: 'boon', deity: nextDeity() },
    { archetype: b1, kind: 'combat', reward: 'artifact', deity: undefined }
  );
  mkNode('d1_0', 1, 0, d1Specs[0].archetype, d1Specs[0].kind, d1Specs[0].reward, d1Specs[0].deity, ['d2_0', 'd2_1']);
  mkNode('d1_1', 1, 1, d1Specs[1].archetype, d1Specs[1].kind, d1Specs[1].reward, d1Specs[1].deity, ['d2_0', 'd2_1']);
  layers.push(['d1_0', 'd1_1']);

  // Depth 2: Mythic Event vs Combat + Boon
  const [a2] = combatArchPair();
  const d2Specs = maybeSwap(
    { archetype: 'kin_fire', kind: 'event', reward: 'event', deity: undefined },
    { archetype: a2, kind: 'combat', reward: 'boon', deity: nextDeity() }
  );
  mkNode('d2_0', 2, 0, d2Specs[0].archetype, d2Specs[0].kind, d2Specs[0].reward, d2Specs[0].deity, ['d3_0', 'd3_1']);
  mkNode('d2_1', 2, 1, d2Specs[1].archetype, d2Specs[1].kind, d2Specs[1].reward, d2Specs[1].deity, ['d3_0', 'd3_1']);
  layers.push(['d2_0', 'd2_1']);

  // Depth 3: Elite Trial (Obsidian Driftwood Spit) vs Combat + Artifact
  const [a3] = combatArchPair();
  const d3Specs = maybeSwap(
    { archetype: 'obsidian_spit', kind: 'elite', reward: 'boon', deity: nextDeity() },
    { archetype: a3, kind: 'combat', reward: 'artifact', deity: undefined }
  );
  mkNode('d3_0', 3, 0, d3Specs[0].archetype, d3Specs[0].kind, d3Specs[0].reward, d3Specs[0].deity, ['d4_0', 'd4_1']);
  mkNode('d3_1', 3, 1, d3Specs[1].archetype, d3Specs[1].kind, d3Specs[1].reward, d3Specs[1].deity, ['d4_0', 'd4_1']);
  layers.push(['d3_0', 'd3_1']);

  // Depth 4: Penultimate push — Combat + Boon vs Mythic Event or Second Elite Trial
  const [a4] = combatArchPair();
  const altD4 = rng.chance(0.55)
    ? { archetype: 'kin_fire', kind: 'event', reward: 'event', deity: undefined }
    : { archetype: 'obsidian_spit', kind: 'elite', reward: 'artifact', deity: undefined };
  const d4Specs = maybeSwap(
    { archetype: a4, kind: 'combat', reward: 'boon', deity: nextDeity() },
    altD4
  );
  mkNode('d4_0', 4, 0, d4Specs[0].archetype, d4Specs[0].kind, d4Specs[0].reward, d4Specs[0].deity, ['d5_0']);
  mkNode('d4_1', 4, 1, d4Specs[1].archetype, d4Specs[1].kind, d4Specs[1].reward, d4Specs[1].deity, ['d5_0']);
  layers.push(['d4_0', 'd4_1']);

  // Depth 5: Kin-Fire Crossing (Rest & Shrine clearing right before the Boss)
  mkNode('d5_0', 5, 0, 'kin_fire', 'rest', 'rest', nextDeity(), ['d6_0']);
  layers.push(['d5_0']);

  // Depth 6: Boss — Ford of Xochitonal
  mkNode('d6_0', 6, 0, 'boss_ford', 'boss', 'boss', undefined, []);
  layers.push(['d6_0']);

  return {
    seed: s,
    depths: layers.length,
    startId: 'd0_0',
    bossId: 'd6_0',
    nodes,
    list,
    layers,
  };
}

// ---- Run State Machine --------------------------------------------------------------------------

/**
 * Create a fresh deterministic RunState from a seed, Bardo meta-progression, and options.
 * @param {number} seed
 * @param {MetaState | null} [meta]
 * @param {{ weapon?: 'sword'|'staff'|'daggers', maxHp?: number }} [opts]
 */
export function createRunState(seed, meta = null, opts = {}) {
  const m = meta ?? loadMeta();
  const s = seed >>> 0;
  const weapon = WEAPON_IDS.includes(opts.weapon) ? opts.weapon : (WEAPON_IDS.includes(m.weapon) ? m.weapon : 'sword');
  const graph = createRunGraph(s);
  const maxHp = Math.max(40, Math.floor(opts.maxHp ?? 100));
  const tempers = {
    sword: Math.max(0, Math.min(3, Math.floor(m.tempers?.sword ?? 0))),
    staff: Math.max(0, Math.min(3, Math.floor(m.tempers?.staff ?? 0))),
    daggers: Math.max(0, Math.min(3, Math.floor(m.tempers?.daggers ?? 0))),
  };

  const run = {
    seed: s,
    weapon,
    tempers,
    get temperTier() {
      return this.tempers[this.weapon] ?? 0;
    },
    hp: maxHp,
    maxHp,
    chalchihuitl: 0,
    boons: /** @type {any[]} */ ([]),
    artifacts: /** @type {any[]} */ ([]),
    synergies: /** @type {string[]} */ ([]),
    curses: /** @type {string[]} */ ([]),
    graph,
    nodeId: graph.startId,
    visited: [graph.startId],
    usedEvents: /** @type {string[]} */ ([]),
    stats: {
      kills: 0,
      elites: 0,
      perfectDodges: 0,
      wallSlams: 0,
      roomsCleared: 0,
      ticks: 0,
    },
    status: /** @type {'active'|'won'|'dead'} */ ('active'),
    metaApplied: false,
  };
  return run;
}

/** @param {ReturnType<typeof createRunState>} run @returns {RunNode | null} */
export function currentNode(run) {
  return run?.graph?.nodes?.[run.nodeId] ?? null;
}

/** @param {ReturnType<typeof createRunState>} run @returns {RunNode[]} */
export function nextNodes(run) {
  const cur = currentNode(run);
  if (!cur) return [];
  return (cur.next ?? []).map((id) => run.graph.nodes[id]).filter(Boolean);
}

/**
 * Advance run state to a connected next node in the descent DAG.
 * @param {ReturnType<typeof createRunState>} run @param {string} nodeId
 * @returns {RunNode | null}
 */
export function advanceToNode(run, nodeId) {
  if (!run?.graph?.nodes?.[nodeId]) return null;
  const cur = currentNode(run);
  if (cur && cur.next.length && !cur.next.includes(nodeId)) {
    throw new Error(`run: node '${nodeId}' is not reachable from '${cur.id}'`);
  }
  run.nodeId = nodeId;
  if (run.visited[run.visited.length - 1] !== nodeId) run.visited.push(nodeId);
  return run.graph.nodes[nodeId];
}

const DEITY_LABEL = {
  xiuhtecuhtli: 'Xiuhtecuhtli',
  itzpapalotl: 'Itzpapalotl',
  ehecatl: 'Ehecatl',
  tezcatlipoca: 'Tezcatlipoca',
};

const ARCH_SHORT = {
  near_bank: 'Near Bank',
  reed_shoals: 'Reed Shoals',
  basalt_cairn: 'Basalt Cairn',
  kin_fire: 'Kin-Fire',
  obsidian_spit: 'Obsidian Spit',
  boss_ford: 'Ford of Xochitonal',
};

/**
 * Format the current node's outgoing branches as `opts.exits` for `buildRoom(...)`.
 * @param {ReturnType<typeof createRunState>} run
 */
export function exitSpecsForRun(run) {
  return nextNodes(run).map((n) => {
    const place = ARCH_SHORT[n.archetype] ?? n.archetype;
    const tag = n.kind === 'boss'
      ? 'Boss Crossing'
      : n.kind === 'elite'
        ? `Elite · ${n.deity ? DEITY_LABEL[n.deity] : 'Relic'}`
        : n.kind === 'event'
          ? 'Mythic Event'
          : n.kind === 'rest'
            ? 'Hearth & Shrine'
            : n.reward === 'boon' && n.deity
              ? `Boon · ${DEITY_LABEL[n.deity]}`
              : 'Funerary Relic';
    return {
      id: n.id,
      kind: n.kind === 'elite' ? 'elite' : n.reward,
      reward: n.reward,
      nodeKind: n.kind,
      archetype: n.archetype,
      ...(n.deity ? { deity: n.deity } : {}),
      label: `${place} — ${tag}`,
    };
  });
}

/**
 * Apply numeric, curse, and temper effects from a Mythic Event outcome cleanly to `run`.
 * (Boon drafts & artifact grants remain returned for the caller/UI to present or resolve.)
 * @param {ReturnType<typeof createRunState>} run
 * @param {import('../world/events.js').EventOutcome} outcome
 */
export function applyEventOutcome(run, outcome) {
  if (!run || !outcome) return run;
  if (outcome.maxHpDelta) {
    run.maxHp = Math.max(20, run.maxHp + outcome.maxHpDelta);
    run.hp = Math.min(run.maxHp, run.hp);
  }
  if (outcome.hpCost) {
    run.hp = Math.max(1, run.hp - Math.abs(outcome.hpCost));
  }
  if (outcome.heal) {
    run.hp = Math.min(run.maxHp, run.hp + Math.max(0, outcome.heal));
  }
  if (outcome.chalchihuitl) {
    run.chalchihuitl = Math.max(0, run.chalchihuitl + outcome.chalchihuitl);
  }
  if (outcome.curse && !run.curses.includes(outcome.curse)) {
    run.curses.push(outcome.curse);
  }
  if (outcome.temperDelta) {
    const w = run.weapon;
    run.tempers[w] = Math.max(0, Math.min(3, (run.tempers[w] ?? 0) + outcome.temperDelta));
  }
  return run;
}
