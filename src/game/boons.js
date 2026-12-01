// Unified Trigger x Effect Boons, Funerary Artifacts & Named Dual-Deity Synergies.
// Every deity domain and artifact traces to docs/LORE.md; all mechanical effects are OURS
// and run deterministically through src/engine/rng.js with zero DOM usage.

import { STATUS_TUNING } from './tuning.js';

export const DEITY_IDS = ['xiuhtecuhtli', 'itzpapalotl', 'ehecatl', 'tezcatlipoca'];

export const DEITIES = {
  xiuhtecuhtli: {
    id: 'xiuhtecuhtli',
    name: 'Xiuhtecuhtli',
    epithet: 'Lord of the Hearth & Year',
    status: 'burn',
    colorRamp: 'ember',
    tint: 'fire',
    icon: 'deity.xiuhtecuhtli',
    lore: 'Kin-fires carry warmth into the place with no fireplace (FC 3 App. fol. 26r).',
  },
  itzpapalotl: {
    id: 'itzpapalotl',
    name: 'Itzpapalotl',
    epithet: 'The Obsidian Butterfly',
    status: 'bleed',
    colorRamp: 'obsidian',
    tint: 'bleed',
    icon: 'deity.itzpapalotl',
    lore: 'Clawed warrior arrayed with knapped obsidian blades of transformation.',
  },
  ehecatl: {
    id: 'ehecatl',
    name: 'Ehecatl-Quetzalcoatl',
    epithet: 'Lord of the Wind',
    status: 'gale',
    colorRamp: 'turq',
    tint: 'wind',
    icon: 'deity.ehecatl',
    lore: 'Descended into Mictlan for the precious bones and sounded the bored conch (Leyenda).',
  },
  tezcatlipoca: {
    id: 'tezcatlipoca',
    name: 'Tezcatlipoca',
    epithet: 'The Smoking Mirror',
    status: 'mark',
    colorRamp: 'indigo',
    tint: 'shadow',
    icon: 'deity.tezcatlipoca',
    lore: 'The unseen lord who both afflicts and bestows along the road (FC 1 ch. 3).',
  },
};

/** 16 build-defining Boons (4 per deity), each reading cleanly from its icon and one line. */
export const BOONS = {
  // ---- Xiuhtecuhtli (Burning / Fire) ----
  xiuh_hearth_edge: {
    id: 'xiuh_hearth_edge',
    deity: 'xiuhtecuhtli',
    name: 'Hearth-Lit Edge',
    desc: 'Light attacks ignite Burning; Burning foes take +12% weapon damage (+5%/lv).',
    icon: 'status.burn',
    triggers: ['onLight', 'onHit'],
    maxLevel: 3,
  },
  xiuh_kin_embers: {
    id: 'xiuh_kin_embers',
    deity: 'xiuhtecuhtli',
    name: 'Kin-Fire Burst',
    desc: 'Slain Burning foes erupt in embers, dealing fire damage and spreading Burning nearby.',
    icon: 'deity.xiuhtecuhtli',
    triggers: ['onKill'],
    maxLevel: 3,
  },
  xiuh_ocotl_wake: {
    id: 'xiuh_ocotl_wake',
    deity: 'xiuhtecuhtli',
    name: 'Ocotl Wake',
    desc: 'Dodging leaves a scorching pine-fire flare at your feet that ignites nearby foes.',
    icon: 'status.burn',
    triggers: ['onDash'],
    maxLevel: 3,
  },
  xiuh_turq_hearth: {
    id: 'xiuh_turq_hearth',
    deity: 'xiuhtecuhtli',
    name: 'Turquoise Hearth',
    desc: 'Heavy hits sear Burning foes for +10 bonus fire damage (+5/lv) and unleash an ember wave.',
    icon: 'deity.xiuhtecuhtli',
    triggers: ['onHeavy', 'onHit'],
    maxLevel: 3,
  },

  // ---- Itzpapalotl (Bleeding / Obsidian) ----
  itz_obsidian_wing: {
    id: 'itz_obsidian_wing',
    deity: 'itzpapalotl',
    name: 'Obsidian Wing',
    desc: 'Light attacks inflict stacking Bleed that slices foes over time (+1 max stack/lv).',
    icon: 'status.bleed',
    triggers: ['onLight', 'onHit'],
    maxLevel: 3,
  },
  itz_flayed_rupture: {
    id: 'itz_flayed_rupture',
    deity: 'itzpapalotl',
    name: 'Flayed Rupture',
    desc: 'Heavy strikes rupture all Bleed stacks at once for heavy burst and poise damage.',
    icon: 'deity.itzpapalotl',
    triggers: ['onHeavy', 'onHit'],
    maxLevel: 3,
  },
  itz_clawed_riposte: {
    id: 'itz_clawed_riposte',
    deity: 'itzpapalotl',
    name: 'Clawed Riposte',
    desc: 'Ghost-Step Counter-Riposte inflicts 3 Bleed stacks and deals +30% crit damage (+15%/lv).',
    icon: 'deity.itzpapalotl',
    triggers: ['onPerfectDodge', 'onCrit'],
    maxLevel: 3,
  },
  itz_blade_hunger: {
    id: 'itz_blade_hunger',
    deity: 'itzpapalotl',
    name: 'Obsidian Edge',
    desc: 'Gain +15% crit chance against Bleeding foes; critical hits inflict +2 Bleed stacks.',
    icon: 'status.bleed',
    triggers: ['onCrit', 'onHit'],
    maxLevel: 3,
  },

  // ---- Ehecatl-Quetzalcoatl (Gale / Knockback / Wall-Slam) ----
  ehec_conch_gust: {
    id: 'ehec_conch_gust',
    deity: 'ehecatl',
    name: 'Conch Gust',
    desc: 'Heavy strikes unleash a conch windwave, applying Gale and +45% knockback force.',
    icon: 'status.gale',
    triggers: ['onHeavy', 'onHit'],
    maxLevel: 3,
  },
  ehec_stone_breaker: {
    id: 'ehec_stone_breaker',
    deity: 'ehecatl',
    name: 'Stone-Breaker Wind',
    desc: 'Wall-Slams deal +60% crunch damage (+30%/lv), +15 poise, and a stone shockwave.',
    icon: 'deity.ehecatl',
    triggers: ['onWallSlam'],
    maxLevel: 3,
  },
  ehec_gale_step: {
    id: 'ehec_gale_step',
    deity: 'ehecatl',
    name: 'Gale Step',
    desc: 'Dodges travel +18% further and pull nearby foes with a swirling Gale vortex.',
    icon: 'status.gale',
    triggers: ['onDash'],
    maxLevel: 3,
  },
  ehec_tempest_rhythm: {
    id: 'ehec_tempest_rhythm',
    deity: 'ehecatl',
    name: 'Tempest Rhythm',
    desc: 'Light finishers and Dash-Strikes apply Gale; +50% Flow gain and +10% move speed.',
    icon: 'deity.ehecatl',
    triggers: ['onLight', 'onDash'],
    maxLevel: 3,
  },

  // ---- Tezcatlipoca (Mark & Shadow Echo) ----
  tezc_smoking_brand: {
    id: 'tezc_smoking_brand',
    deity: 'tezcatlipoca',
    name: 'Smoking Brand',
    desc: 'Light finishers and Dash-Strikes apply Mark; your next Heavy crits Marked foes for 1.6x.',
    icon: 'status.mark',
    triggers: ['onLight', 'onHit'],
    maxLevel: 3,
  },
  tezc_mirror_echo: {
    id: 'tezc_mirror_echo',
    deity: 'tezcatlipoca',
    name: 'Mirror Echo',
    desc: 'Heavy strikes and Ripostes summon a delayed Shadow Echo that strikes again 12 ticks later.',
    icon: 'deity.tezcatlipoca',
    triggers: ['onHeavy', 'onHit'],
    maxLevel: 3,
  },
  tezc_afflict_bestow: {
    id: 'tezc_afflict_bestow',
    deity: 'tezcatlipoca',
    name: 'Afflicts & Bestows',
    desc: 'Deal +28% (+10%/lv) damage and +10% crit chance, but take +15% damage when struck.',
    icon: 'deity.tezcatlipoca',
    triggers: ['onTakeDamage'],
    maxLevel: 3,
  },
  tezc_unseen_step: {
    id: 'tezc_unseen_step',
    deity: 'tezcatlipoca',
    name: 'Unseen Step',
    desc: 'Ghost-Step immediately Marks the attacker and strikes them with a Shadow Echo.',
    icon: 'status.mark',
    triggers: ['onPerfectDodge'],
    maxLevel: 3,
  },
};

/** 6 Named Dual-Deity Synergies (auto-unlocked when combining boons from both deities). */
export const SYNERGIES = {
  syn_pyre_wind: {
    id: 'syn_pyre_wind',
    pair: ['xiuhtecuhtli', 'ehecatl'],
    name: 'Pyre-Wind',
    desc: 'Wall-Slamming or knocking a Burning foe triggers a Firestorm Whirlwind that ignites and shoves all nearby foes.',
    element: 'fire',
    icon: 'deity.xiuhtecuhtli',
  },
  syn_flayed_cinder: {
    id: 'syn_flayed_cinder',
    pair: ['xiuhtecuhtli', 'itzpapalotl'],
    name: 'Flayed Cinder',
    desc: 'Combining Burn and Bleed rupture erupts in a searing Cinder-Flay blast for +24 damage and stagger.',
    element: 'fire',
    icon: 'deity.itzpapalotl',
  },
  syn_hearth_mirrors: {
    id: 'syn_hearth_mirrors',
    pair: ['xiuhtecuhtli', 'tezcatlipoca'],
    name: 'Hearth of Mirrors',
    desc: 'Shadow Echoes blaze with kin-fire, igniting Burning and amplifying ember explosions by +50%.',
    element: 'fire',
    icon: 'deity.tezcatlipoca',
  },
  syn_obsidian_tempest: {
    id: 'syn_obsidian_tempest',
    pair: ['itzpapalotl', 'ehecatl'],
    name: 'Obsidian Tempest',
    desc: 'Gale vortexes and Wall-Slams fling razor obsidian shards, inflicting 2 Bleed stacks on struck foes.',
    element: 'bleed',
    icon: 'deity.ehecatl',
  },
  syn_mirror_cut: {
    id: 'syn_mirror_cut',
    pair: ['itzpapalotl', 'tezcatlipoca'],
    name: 'Mirror-Cut',
    desc: 'Consuming Mark with a Heavy or Riposte ruptures Bleed instantly and doubles Shadow Echo damage.',
    element: 'shadow',
    icon: 'deity.itzpapalotl',
  },
  syn_black_squall: {
    id: 'syn_black_squall',
    pair: ['ehecatl', 'tezcatlipoca'],
    name: 'Black Squall',
    desc: 'Ghost-Step unleashes a blinding Shadow Squall that Marks, shoves, and breaks poise on nearby foes.',
    element: 'wind',
    icon: 'deity.tezcatlipoca',
  },
};

/** 12 Passive Stacking Funerary Artifacts grounded in FC 3 App. fols. 25v-27r & Leyenda. */
export const ARTIFACTS = {
  chalchihuitl_heart: {
    id: 'chalchihuitl_heart',
    name: 'Chalchihuitl Heart',
    desc: '+15 Max HP (heals 15) and +20% Chalchihuitl earned.',
    lore: 'Greenstone placed in the mouth to become the heart (FC 3 App. fol. 27r).',
    icon: 'currency.chalchihuitl',
    maxHpBonus: 15,
  },
  itztli_chip: {
    id: 'itztli_chip',
    name: 'Itztli Heart-Chip',
    desc: '+12% critical strike chance and +15% critical damage.',
    lore: 'Obsidian heart-stone carried by commoners on the road (FC 3 App. fol. 27r).',
    icon: 'status.bleed',
  },
  amatl_bundle: {
    id: 'amatl_bundle',
    name: 'Amatl Paper Bundle',
    desc: 'First hit taken in each room deals 50% reduced damage.',
    lore: 'Folded fig-bark paper pass for each trial of Mictlan (FC 3 App. fol. 25v).',
    icon: 'room.artifact',
  },
  ocotl_torch: {
    id: 'ocotl_torch',
    name: 'Ocotl Pine Torch',
    desc: '+25% Burning damage and +12 px ember burst radius.',
    lore: 'Bundle of resinous pine torchwood offered to Mictlantecuhtli (FC 3 App. fol. 25v).',
    icon: 'status.burn',
  },
  chilli_thread: {
    id: 'chilli_thread',
    name: 'Chili-Red Cotton Thread',
    desc: '+12% weapon damage while Combo Flow is at 30 or above.',
    lore: 'Dyed cotton thread laid among the road offerings (FC 3 App. fol. 26r).',
    icon: 'room.artifact',
  },
  loose_cotton: {
    id: 'loose_cotton',
    name: 'Loose White Cotton',
    desc: 'Ghost-Step window +2 ticks wider; Counter-Riposte lasts +8 ticks longer.',
    lore: 'Unspun ichcatl cotton offered for the dark passage (FC 3 App. fol. 26r).',
    icon: 'room.artifact',
  },
  half_burned_chimalli: {
    id: 'half_burned_chimalli',
    name: 'Half-Burned Chimalli',
    desc: 'Reduce all incoming damage by 3 and extend post-hit protection by +15 ticks.',
    lore: 'Scorched shield cremated to shelter the dead from blade-wind (FC 3 App. fol. 26r).',
    icon: 'room.artifact',
  },
  tzotzopaztli_batten: {
    id: 'tzotzopaztli_batten',
    name: 'Tzotzopaztli Batten',
    desc: '+25% poise damage on all strikes; +15% execution damage against staggered foes.',
    lore: 'Wooden weaving batten carried against the cold wind (FC 3 App. fol. 26r).',
    icon: 'status.stagger',
  },
  bored_tecciztli: {
    id: 'bored_tecciztli',
    name: 'Bored Tecciztli',
    desc: '+25% knockback force and +10 flat Wall-Slam crunch damage.',
    lore: 'Conch bored by worms and sounded by bees in Mictlan (Leyenda pp. 120-121).',
    icon: 'status.gale',
  },
  comitl_jar: {
    id: 'comitl_jar',
    name: 'Comitl Water Jar',
    desc: 'Restore 12 HP whenever a combat room is cleared.',
    lore: 'Earthenware jar placed beside the dead for the four-year road (FC 3 App. fol. 25v).',
    icon: 'room.rest',
  },
  coci_collar: {
    id: 'coci_collar',
    name: "Dog's Cotton Collar",
    desc: '+10% movement speed and +10% dodge travel distance.',
    lore: 'Loose cotton thread tied round the tawny river dog (FC 3 App. fol. 26v).',
    icon: 'status.gale',
  },
  smoking_reeds: {
    id: 'smoking_reeds',
    name: 'Smoking Reeds',
    desc: 'First hit on an uninjured enemy applies Mark and deals +20% bonus damage.',
    lore: 'Aromatic acayetl reeds laid before the death lord (FC 3 App. fol. 25v).',
    icon: 'status.mark',
  },
};

/** Normalize a run's boon list (accepts string[] or Array<{ id, level? }>) into a Map<id, level>. */
export function normalizeBoons(boonList) {
  const map = new Map();
  if (!boonList) return map;
  for (const b of boonList) {
    if (typeof b === 'string') { if (BOONS[b]) map.set(b, (map.get(b) ?? 0) + 1); }
    else if (b && BOONS[b.id]) map.set(b.id, Math.max(map.get(b.id) ?? 0, b.level ?? 1));
  }
  return map;
}

/** Normalize artifact list (accepts string[] or Array<{ id, count? }>) into a Map<id, count>. */
export function normalizeArtifacts(artifactList) {
  const map = new Map();
  if (!artifactList) return map;
  for (const a of artifactList) {
    if (typeof a === 'string') { if (ARTIFACTS[a]) map.set(a, (map.get(a) ?? 0) + 1); }
    else if (a && ARTIFACTS[a.id]) map.set(a.id, (map.get(a.id) ?? 0) + (a.count ?? 1));
  }
  return map;
}

/**
 * Determine which Dual-Deity Synergies are active given the player's current boons.
 * @param {Array<string | { id: string, level?: number }>} boonList
 * @returns {string[]}
 */
export function resolveSynergies(boonList) {
  const owned = normalizeBoons(boonList);
  const deities = new Set();
  for (const id of owned.keys()) if (BOONS[id]) deities.add(BOONS[id].deity);
  const active = [];
  for (const syn of Object.values(SYNERGIES)) {
    if (syn.pair.every((d) => deities.has(d))) active.push(syn.id);
  }
  return active;
}

/** Which synergy (if any) would newly unlock if the player gained a boon of `deity`? */
function synergyUnlockedByDeity(ownedDeities, activeSynergies, deity) {
  if (ownedDeities.has(deity)) return null;
  for (const syn of Object.values(SYNERGIES)) {
    if (activeSynergies.has(syn.id)) continue;
    if (syn.pair.includes(deity) && syn.pair.every((d) => d === deity || ownedDeities.has(d))) return syn;
  }
  return null;
}

/**
 * Deterministically roll 3 non-duplicate boon offers for a deity shrine (or mixed shrine).
 * Intelligently weights boons that complete new Dual-Deity Synergies!
 * @param {ReturnType<import('../engine/rng.js').createRng>} rng
 * @param {{ boons?: any[], synergies?: string[] } | null} runState
 * @param {string | null} [deity]
 */
export function rollBoonOffers(rng, runState, deity = null) {
  const owned = normalizeBoons(runState?.boons);
  const ownedDeities = new Set([...owned.keys()].map((id) => BOONS[id].deity));
  const activeSynergies = new Set(resolveSynergies(runState?.boons ?? []));
  const pool = Object.values(BOONS).filter((b) => {
    if (deity && b.deity !== deity) return false;
    const lv = owned.get(b.id) ?? 0;
    return lv < (b.maxLevel ?? 3);
  });
  // Fallback if a single deity is maxed out: open all deities
  const candidates = pool.length >= 3 ? pool : Object.values(BOONS).filter((b) => (owned.get(b.id) ?? 0) < (b.maxLevel ?? 3));
  const weighted = candidates.map((b) => {
    const lv = owned.get(b.id) ?? 0;
    const syn = synergyUnlockedByDeity(ownedDeities, activeSynergies, b.deity);
    let w = lv === 0 ? 10 : 5;
    if (syn) w += 9; // strongly favor synergy completions
    if (!deity && ownedDeities.size === 1 && !ownedDeities.has(b.deity)) w += 4;
    return { b, lv, syn, w };
  });

  const picked = [];
  const chosenIds = new Set();
  for (let k = 0; k < 3 && weighted.length > 0; k++) {
    let total = 0;
    for (const item of weighted) total += item.w;
    let roll = rng.float() * total, idx = 0;
    for (let i = 0; i < weighted.length; i++) {
      roll -= weighted[i].w;
      if (roll <= 0) { idx = i; break; }
    }
    const [item] = weighted.splice(idx, 1);
    if (chosenIds.has(item.b.id)) continue;
    chosenIds.add(item.b.id);
    picked.push({
      id: item.b.id,
      deity: item.b.deity,
      name: item.b.name,
      desc: item.b.desc,
      level: item.lv + 1,
      isUpgrade: item.lv > 0,
      isSynergy: !!item.syn,
      synergyId: item.syn?.id ?? null,
      synergyName: item.syn?.name ?? null,
      synergyDesc: item.syn?.desc ?? null,
      synergyPair: item.syn ? [...item.syn.pair] : null,
      icon: item.b.icon,
    });
  }
  return picked;
}

/**
 * Deterministically roll `count` non-duplicate artifact offers, preferring unowned relics first.
 * @param {ReturnType<import('../engine/rng.js').createRng>} rng
 * @param {{ artifacts?: any[] } | null} runState
 * @param {number} [count=3]
 */
export function rollArtifactOffers(rng, runState, count = 3) {
  const owned = normalizeArtifacts(runState?.artifacts);
  const all = Object.values(ARTIFACTS);
  const unowned = all.filter((a) => !owned.has(a.id));
  const pool = unowned.length >= count ? [...unowned] : [...all];
  const out = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = rng.int(0, pool.length - 1);
    const [a] = pool.splice(idx, 1);
    out.push({ ...a, ownedCount: owned.get(a.id) ?? 0 });
  }
  return out;
}

/**
 * Compile a RunState's active boons, artifacts, synergies, and curses into a fast,
 * deterministic combat modifier + unified trigger pipeline consumed by sim.js.
 *
 * Trigger context shape passed by sim.js:
 *   { sim, enemy?, hit?, verb?, damage?, crit?, riposte?, dir?, x?, y?, speed?, isHeavy?, isLight?, isFinisher? }
 * @param {{ boons?: any[], artifacts?: any[], synergies?: string[], curses?: string[] } | null} [runState]
 */
export function createCombatMods(runState = null) {
  const boons = normalizeBoons(runState?.boons);
  const artifacts = normalizeArtifacts(runState?.artifacts);
  const synList = resolveSynergies(runState?.boons ?? []);
  if (Array.isArray(runState?.synergies)) {
    for (const s of runState.synergies) if (SYNERGIES[s] && !synList.includes(s)) synList.push(s);
  }
  const syns = new Set(synList);
  const curses = new Set(runState?.curses ?? []);

  const bLv = (id) => boons.get(id) ?? 0;
  const aCnt = (id) => artifacts.get(id) ?? 0;

  // Primary slash tint reflects the strongest offensive deity present
  let slashTint = 'default';
  const deityOrder = ['xiuhtecuhtli', 'itzpapalotl', 'ehecatl', 'tezcatlipoca'];
  let bestCount = 0;
  for (const dId of deityOrder) {
    let c = 0;
    for (const [id, lv] of boons) if (BOONS[id].deity === dId) c += lv;
    if (c > bestCount) { bestCount = c; slashTint = DEITIES[dId].tint; }
  }

  const mods = {
    boons,
    artifacts,
    synergies: synList,
    synSet: syns,
    curses,
    slashTint,

    // Compiled passive modifiers
    dmgMul: 1 + (bLv('tezc_afflict_bestow') ? 0.28 + (bLv('tezc_afflict_bestow') - 1) * 0.1 : 0) + (curses.has('mirror_pact') ? 0.25 : 0),
    flowDmgBonus: aCnt('chilli_thread') * 0.12,
    critChance: aCnt('itztli_chip') * 0.12 + (bLv('tezc_afflict_bestow') ? 0.10 : 0),
    critDmgMul: 1.5 + aCnt('itztli_chip') * 0.15,
    poiseMul: 1 + aCnt('tzotzopaztli_batten') * 0.25,
    executionBonusAdd: aCnt('tzotzopaztli_batten') * 0.15,
    knockbackMul: 1 + aCnt('bored_tecciztli') * 0.25,
    wallSlamDmgMul: 1 + (bLv('ehec_stone_breaker') ? 0.6 + (bLv('ehec_stone_breaker') - 1) * 0.3 : 0),
    wallSlamFlat: aCnt('bored_tecciztli') * 10,
    wallSlamPoiseBonus: bLv('ehec_stone_breaker') ? 15 : 0,
    burnDmgMul: 1 + aCnt('ocotl_torch') * 0.25,
    burnSpreadBonus: aCnt('ocotl_torch') * 12,
    bleedMaxBonus: Math.max(0, bLv('itz_obsidian_wing') - 1),
    bleedRuptureMul: 1 + (bLv('itz_flayed_rupture') ? 0.25 + (bLv('itz_flayed_rupture') - 1) * 0.2 : 0),
    moveSpeedMul: 1 + (bLv('ehec_tempest_rhythm') ? 0.10 : 0) + aCnt('coci_collar') * 0.10,
    dodgeTravelMul: 1 + (bLv('ehec_gale_step') ? 0.18 + (bLv('ehec_gale_step') - 1) * 0.06 : 0) + aCnt('coci_collar') * 0.10,
    flowGainMul: 1 + (bLv('ehec_tempest_rhythm') ? 0.5 : 0),
    ghostWindowBonus: aCnt('loose_cotton') * 2,
    riposteWindowBonus: aCnt('loose_cotton') * 8,
    riposteCritBonus: bLv('itz_clawed_riposte') ? 0.30 + (bLv('itz_clawed_riposte') - 1) * 0.15 : 0,
    damageTakenMul: 1 + (bLv('tezc_afflict_bestow') ? 0.15 : 0) + (curses.has('mirror_pact') ? 0.25 : 0) + (curses.has('glass_heart') ? 0.20 : 0),
    damageFlatReduce: aCnt('half_burned_chimalli') * 3,
    mercyBonus: aCnt('half_burned_chimalli') * 15,
    roomWardCharges: aCnt('amatl_bundle'),
    roomClearHeal: aCnt('comitl_jar') * 12,
    firstHitMark: aCnt('smoking_reeds') > 0,
    firstHitDmgMul: aCnt('smoking_reeds') ? 1 + 0.20 * aCnt('smoking_reeds') : 1,
    chalchihuitlMul: 1 + aCnt('chalchihuitl_heart') * 0.20,
    maxHpBonus: aCnt('chalchihuitl_heart') * 15,

    // ---- Unified Trigger Pipeline ----

    /** Triggered when a light or dashStrike lands on an enemy */
    onLight(ctx) {
      const { sim, enemy, isFinisher, verb } = ctx;
      if (bLv('xiuh_hearth_edge')) sim.applyStatus(enemy, 'burn', { stacks: 1, power: bLv('xiuh_hearth_edge') });
      if (bLv('itz_obsidian_wing')) sim.applyStatus(enemy, 'bleed', { stacks: 1, maxBonus: mods.bleedMaxBonus });
      if (bLv('ehec_tempest_rhythm') && (isFinisher || verb === 'dashStrike')) {
        sim.applyStatus(enemy, 'gale', { stacks: 1 });
      }
      if (bLv('tezc_smoking_brand') && (isFinisher || verb === 'dashStrike')) {
        sim.applyStatus(enemy, 'mark', { stacks: 1 });
      }
    },

    /** Triggered when a heavy / branching heavy finisher lands on an enemy */
    onHeavy(ctx) {
      const { sim, enemy, damage, dir } = ctx;
      // Ehecatl Conch Gust: extra knockback + Gale + radial push
      if (bLv('ehec_conch_gust')) {
        sim.applyStatus(enemy, 'gale', { stacks: 1 });
        const push = (0.45 + (bLv('ehec_conch_gust') - 1) * 0.15) * 4.5;
        if (dir) { enemy.vx += dir[0] * push; enemy.vy += dir[1] * push; }
        sim.emit({ type: 'shockwave', element: 'wind', x: enemy.x, y: enemy.y, r: 44 });
      }
      // Xiuhtecuhtli Turquoise Hearth: sear Burning foes for bonus fire burst
      if (bLv('xiuh_turq_hearth') && enemy.status?.burn) {
        const bonus = 10 + (bLv('xiuh_turq_hearth') - 1) * 5;
        sim.dealBonusDamage(enemy, bonus, { element: 'fire', poise: 8, dir, source: 'xiuh_turq_hearth' });
        sim.emit({ type: 'shockwave', element: 'fire', x: enemy.x, y: enemy.y, r: 40 });
      }
      // Itzpapalotl Flayed Rupture: detonate all Bleed stacks
      if (bLv('itz_flayed_rupture') && enemy.status?.bleed?.stacks > 0) {
        sim.ruptureBleed(enemy, { dir, mul: mods.bleedRuptureMul, source: 'itz_flayed_rupture' });
      }
      // Tezcatlipoca Mirror Echo: schedule delayed shadow strike
      if (bLv('tezc_mirror_echo')) {
        const echoMul = (STATUS_TUNING.mark.echoDmgMul + (bLv('tezc_mirror_echo') - 1) * 0.15) * (ctx.markConsumed && syns.has('syn_mirror_cut') ? 2.0 : 1.0);
        sim.scheduleEcho(enemy, Math.max(4, Math.round(damage * echoMul)), STATUS_TUNING.mark.echoDelay, {
          fire: syns.has('syn_hearth_mirrors'),
          dir,
        });
      }
    },

    /** Triggered on starting a dodge */
    onDash(ctx) {
      const { sim, x, y } = ctx;
      // Xiuhtecuhtli Ocotl Wake: scorching pine burst behind the dodge
      if (bLv('xiuh_ocotl_wake')) {
        const r = 38 + (bLv('xiuh_ocotl_wake') - 1) * 6;
        const dmg = 8 + (bLv('xiuh_ocotl_wake') - 1) * 4;
        sim.aoePulse(x, y, r, { damage: dmg, poise: 6, element: 'fire', applyBurn: 1, source: 'xiuh_ocotl_wake' });
      }
      // Ehecatl Gale Step: pull nearby foes toward the wake and apply Gale
      if (bLv('ehec_gale_step')) {
        const r = STATUS_TUNING.gale.vortexRadius;
        const bleedShards = syns.has('syn_obsidian_tempest') ? 2 : 0;
        sim.vortexPull(x, y, r, STATUS_TUNING.gale.vortexPull, { applyGale: true, applyBleed: bleedShards });
        if (bleedShards) sim.emit({ type: 'synergyProc', id: 'syn_obsidian_tempest', name: SYNERGIES.syn_obsidian_tempest.name, x, y });
      }
    },

    /** Triggered on Ghost-Step (Perfect Dodge) */
    onPerfectDodge(ctx) {
      const { sim, attacker, x, y } = ctx;
      if (bLv('tezc_unseen_step') && attacker && attacker.state !== 'dead') {
        sim.applyStatus(attacker, 'mark', { stacks: 1 });
        sim.scheduleEcho(attacker, 16 + (bLv('tezc_unseen_step') - 1) * 6, 8, {
          fire: syns.has('syn_hearth_mirrors'),
          dir: [attacker.x - x, attacker.y - y],
        });
      }
      // Synergy: Black Squall (Ehecatl + Tezcatlipoca)
      if (syns.has('syn_black_squall')) {
        sim.aoePulse(x, y, 64, { damage: 14, poise: 26, knockback: 26, element: 'wind', applyMark: 1, applyGale: 1, source: 'syn_black_squall' });
        sim.emit({ type: 'synergyProc', id: 'syn_black_squall', name: SYNERGIES.syn_black_squall.name, x, y });
      }
    },

    /** Triggered on every weapon hit (damage modifiers & cross-status checks) */
    onHit(ctx) {
      const { sim, enemy, riposte, damage, dir } = ctx;
      // Riposte extra effects
      if (riposte && bLv('itz_clawed_riposte')) {
        sim.applyStatus(enemy, 'bleed', { stacks: 3, maxBonus: mods.bleedMaxBonus });
      }
      if (riposte && bLv('tezc_mirror_echo') && !ctx.isHeavy) {
        sim.scheduleEcho(enemy, Math.max(6, Math.round(damage * 0.65)), STATUS_TUNING.mark.echoDelay, {
          fire: syns.has('syn_hearth_mirrors'),
          dir,
        });
      }
      // Synergy: Mirror-Cut (Itzpapalotl + Tezcatlipoca) — consuming Mark instantly ruptures Bleed
      if (ctx.markConsumed && syns.has('syn_mirror_cut') && enemy.status?.bleed?.stacks > 0) {
        sim.ruptureBleed(enemy, { dir, mul: mods.bleedRuptureMul * 1.25, source: 'syn_mirror_cut' });
        sim.emit({ type: 'synergyProc', id: 'syn_mirror_cut', name: SYNERGIES.syn_mirror_cut.name, x: enemy.x, y: enemy.y });
      }
      // Synergy: Pyre-Wind (Xiuhtecuhtli + Ehecatl) — heavy knockback on Burning foe triggers Firestorm
      if (ctx.isHeavy && syns.has('syn_pyre_wind') && enemy.status?.burn) {
        sim.aoePulse(enemy.x, enemy.y, 58, { damage: 14, poise: 14, knockback: 22, element: 'fire', applyBurn: 1, applyGale: 1, excludeId: enemy.id, source: 'syn_pyre_wind' });
        sim.emit({ type: 'synergyProc', id: 'syn_pyre_wind', name: SYNERGIES.syn_pyre_wind.name, x: enemy.x, y: enemy.y });
      }
    },

    /** Triggered on any critical hit (natural, Marked heavy, or Ghost-Step Counter-Riposte) */
    onCrit(ctx) {
      const { sim, enemy } = ctx;
      if (bLv('itz_blade_hunger')) {
        sim.applyStatus(enemy, 'bleed', { stacks: 2, maxBonus: mods.bleedMaxBonus });
      }
    },

    /** Triggered when an enemy dies */
    onKill(ctx) {
      const { sim, enemy } = ctx;
      // Xiuhtecuhtli Kin-Fire Burst: slain Burning foes explode in embers
      if (bLv('xiuh_kin_embers') && enemy.status?.burn) {
        const radius = STATUS_TUNING.burn.spreadRadius + mods.burnSpreadBonus + (bLv('xiuh_kin_embers') - 1) * 8;
        const base = (16 + (bLv('xiuh_kin_embers') - 1) * 8) * (syns.has('syn_hearth_mirrors') ? 1.5 : 1);
        sim.aoePulse(enemy.x, enemy.y, radius, { damage: Math.round(base), poise: 12, element: 'fire', applyBurn: 1, excludeId: enemy.id, source: 'xiuh_kin_embers' });
        if (syns.has('syn_hearth_mirrors')) {
          sim.emit({ type: 'synergyProc', id: 'syn_hearth_mirrors', name: SYNERGIES.syn_hearth_mirrors.name, x: enemy.x, y: enemy.y });
        }
      }
    },

    /** Triggered when an enemy slams into solid stone/walls */
    onWallSlam(ctx) {
      const { sim, enemy } = ctx;
      if (bLv('ehec_stone_breaker')) {
        sim.aoePulse(enemy.x, enemy.y, 44, { damage: 10 + (bLv('ehec_stone_breaker') - 1) * 5, poise: 14, element: 'wind', excludeId: enemy.id, source: 'ehec_stone_breaker' });
      }
      // Synergy: Pyre-Wind (Xiuhtecuhtli + Ehecatl)
      if (syns.has('syn_pyre_wind') && enemy.status?.burn) {
        sim.aoePulse(enemy.x, enemy.y, 58, { damage: 18, poise: 18, knockback: 24, element: 'fire', applyBurn: 1, source: 'syn_pyre_wind' });
        sim.emit({ type: 'synergyProc', id: 'syn_pyre_wind', name: SYNERGIES.syn_pyre_wind.name, x: enemy.x, y: enemy.y });
      }
      // Synergy: Obsidian Tempest (Itzpapalotl + Ehecatl)
      if (syns.has('syn_obsidian_tempest')) {
        sim.applyStatus(enemy, 'bleed', { stacks: 2, maxBonus: mods.bleedMaxBonus });
        sim.emit({ type: 'synergyProc', id: 'syn_obsidian_tempest', name: SYNERGIES.syn_obsidian_tempest.name, x: enemy.x, y: enemy.y });
      }
    },

    /** Triggered when the hero takes damage; returns modified damage */
    onTakeDamage(ctx) {
      let dmg = ctx.damage;
      dmg = Math.round(dmg * mods.damageTakenMul);
      if (mods.damageFlatReduce > 0) dmg = Math.max(4, dmg - mods.damageFlatReduce);
      if (ctx.sim.roomWard > 0) {
        ctx.sim.roomWard--;
        dmg = Math.max(1, Math.round(dmg * 0.5));
      }
      return dmg;
    },

    /** Per-tick hook for status-driven synergies */
    onTick(_ctx) {
      // Reserved for time-based boon ticks; status DoTs & echoes tick directly in sim.js
    },

    /** Extra weapon damage multiplier based on target status / flow */
    weaponDamageMul(enemy, flow) {
      let m = mods.dmgMul;
      if (bLv('xiuh_hearth_edge') && enemy.status?.burn) {
        m *= 1 + 0.12 + (bLv('xiuh_hearth_edge') - 1) * 0.05;
      }
      if (mods.flowDmgBonus > 0 && flow >= 30) m *= 1 + mods.flowDmgBonus;
      if (mods.firstHitDmgMul > 1 && enemy.hp >= (enemy.maxHp ?? enemy.hp)) m *= mods.firstHitDmgMul;
      return m;
    },

    /** Extra crit chance based on target status */
    extraCritChance(enemy) {
      let c = mods.critChance;
      if (bLv('itz_blade_hunger') && enemy.status?.bleed?.stacks > 0) {
        c += 0.15 + (bLv('itz_blade_hunger') - 1) * 0.05;
      }
      return c;
    },
  };

  return mods;
}
