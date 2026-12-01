// Playable weapons of Chthonia: every verb, hit sector, dodge rhythm, and verb-changing
// Bardo Smith temper in one DOM-free module grounded in docs/LORE.md and docs/OVERHAUL_SPEC.md.
// All durations are in 60 Hz ticks and validated by validateVerbTable() from src/game/tuning.js.
//
// Default 'sword' references VERBS.dodge / VERBS.light1 / VERBS.heavy / VERBS.heavyChain / VERBS.dashStrike
// directly so tools/check.mjs (tuning, response, dodge-spam) and docs/FRAMEDATA.md stay 100% consistent.

import { VERBS, HITS, validateVerbTable } from './tuning.js';

export const WEAPON_IDS = ['sword', 'staff', 'daggers'];

/**
 * Sword branching heavy finishers (L2->H Crescent Sweep, L3->H Crushing Overhead).
 * L1->H uses the canonical VERBS.heavyChain (Lunging Pierce) so check.mjs light1>heavyChain holds.
 */
const SWORD_VERBS = {
  dodge: VERBS.dodge,
  light1: VERBS.light1,
  light2: { ...VERBS.light2, heavy: 'heavyL2' },
  light3: { ...VERBS.light3, cancel: { ...VERBS.light3.cancel, heavy: 16 }, heavy: 'heavyL3' },
  heavy: VERBS.heavy,
  heavyChain: VERBS.heavyChain,
  heavyL2: {
    anim: 'heavy', startup: 10, active: 4, recovery: 22,
    frames: [[1, 10], [2, 4], [3, 8], [4, 14]],
    travel: 11, gather: 2, commits: true,
  },
  heavyL3: {
    anim: 'light3', startup: 13, active: 4, recovery: 26,
    frames: [[0, 6], [1, 7], [2, 4], [3, 10], [4, 16]],
    travel: 12, gather: 3, commits: true,
  },
  dashStrike: VERBS.dashStrike,
};

const SWORD_HITS = {
  light1: { ...HITS.light1, poise: 4 },
  light2: { ...HITS.light2, poise: 4 },
  light3: { ...HITS.light3, poise: 20 },
  dashStrike: { ...HITS.dashStrike, poise: 6 },
  heavy: { ...HITS.heavy, poise: 34 },
  heavyChain: { ...HITS.heavyChain, poise: 32 },
  heavyL2: { reach: 35, half: 130, damage: 32, knockback: 34, poise: 28, tier: 2 },
  heavyL3: { reach: 34, half: 55, damage: 46, knockback: 38, poise: 44, tier: 2 },
};

const STAFF_VERBS = {
  dodge: {
    anim: 'dodge', startup: 2, active: 11, recovery: 7,
    frames: [[0, 2], [1, 6], [2, 5], [3, 7]],
    travel: 58, invulnerable: [0, 11], cancel: { next: 13 }, next: 'dashStrike', every: 30,
  },
  // Long-reach sweeping 3-hit arc: deliberate wide sweep -> reverse sweep -> overhead ash slam
  light1: {
    anim: 'light1', startup: 8, active: 4, recovery: 17,
    frames: [[0, 8], [1, 4], [2, 7], [3, 10]],
    travel: 5, gather: 1.5, cancel: { dodge: 12, next: 18, heavy: 18 }, next: 'light2', heavy: 'heavyChain',
  },
  light2: {
    anim: 'light2', startup: 7, active: 4, recovery: 17,
    frames: [[0, 7], [1, 4], [2, 7], [3, 10]],
    travel: 5, gather: 1.5, cancel: { dodge: 11, next: 17, heavy: 17 }, next: 'light3', heavy: 'heavyChain',
  },
  light3: {
    anim: 'light3', startup: 12, active: 4, recovery: 24,
    frames: [[0, 6], [1, 6], [2, 4], [3, 10], [4, 14]],
    travel: 9, gather: 2, cancel: { dodge: 16, heavy: 21 }, heavy: 'heavyChain',
  },
  // Heavy vault-shockwave: huge knockback, radial shockwave & wall-slam force
  heavy: {
    anim: 'heavy', startup: 17, active: 5, recovery: 26,
    frames: [[0, 8], [1, 9], [2, 5], [3, 9], [4, 17]],
    travel: 16, gather: 4, commits: true,
  },
  heavyChain: {
    anim: 'heavy', startup: 12, active: 5, recovery: 25,
    frames: [[1, 12], [2, 5], [3, 8], [4, 17]],
    travel: 14, gather: 3, commits: true,
  },
  // Sweeping dash-vault out of dodge
  dashStrike: {
    anim: 'dash', startup: 5, active: 4, recovery: 16,
    frames: [[0, 5], [1, 4], [2, 7], [3, 9]],
    travel: 16, gather: 4, cancel: { dodge: 10, next: 14, heavy: 15 }, next: 'light2', heavy: 'heavyChain',
  },
};

const STAFF_HITS = {
  light1: { reach: 34, half: 90, damage: 10, knockback: 9, poise: 6, tier: 0 },
  light2: { reach: 36, half: 95, damage: 11, knockback: 11, poise: 7, tier: 0 },
  light3: { reach: 38, half: 65, damage: 22, knockback: 34, poise: 26, tier: 1, shockwaveR: 28 },
  dashStrike: { reach: 35, half: 85, damage: 12, knockback: 16, poise: 10, tier: 1 },
  heavy: { reach: 40, half: 155, damage: 34, knockback: 52, poise: 44, tier: 2, shockwaveR: 42, wallSlamBonus: 0.4 },
  heavyChain: { reach: 40, half: 155, damage: 32, knockback: 48, poise: 40, tier: 2, shockwaveR: 40, wallSlamBonus: 0.35 },
};

const DAGGERS_VERBS = {
  // Nimble double-charge dodge: 9 invulnerable ticks per 30-tick recharge (30% steady uptime < 50%)
  dodge: {
    anim: 'dodge', startup: 1, active: 8, recovery: 5,
    frames: [[0, 1], [1, 4], [2, 4], [3, 5]],
    travel: 50, invulnerable: [0, 8], cancel: { next: 10 }, next: 'dashStrike', every: 18, recharge: 30,
  },
  // Blistering 4-hit rapid chain: slash -> cross -> flurry -> rend
  light1: {
    anim: 'light1', startup: 3, active: 3, recovery: 11,
    frames: [[0, 3], [1, 3], [2, 5], [3, 6]],
    travel: 5, gather: 1, cancel: { dodge: 6, next: 10, heavy: 10 }, next: 'light2', heavy: 'heavyChain',
  },
  light2: {
    anim: 'light2', startup: 3, active: 3, recovery: 11,
    frames: [[0, 3], [1, 3], [2, 5], [3, 6]],
    travel: 5, gather: 1, cancel: { dodge: 6, next: 10, heavy: 10 }, next: 'light3', heavy: 'heavyChain',
  },
  light3: {
    anim: 'light1', startup: 3, active: 3, recovery: 11,
    frames: [[0, 3], [1, 3], [2, 5], [3, 6]],
    travel: 6, gather: 1.5, cancel: { dodge: 6, next: 10, heavy: 10 }, next: 'light4', heavy: 'heavyChain',
  },
  light4: {
    anim: 'light3', startup: 7, active: 4, recovery: 17,
    frames: [[0, 3], [1, 4], [2, 4], [3, 7], [4, 10]],
    travel: 10, gather: 2, cancel: { dodge: 11, heavy: 15 }, heavy: 'heavyChain',
  },
  // Heavy lunging lacerate: inflicts Bleed, bonus backstab & stagger execution damage
  heavy: {
    anim: 'heavy', startup: 10, active: 4, recovery: 21,
    frames: [[0, 4], [1, 6], [2, 4], [3, 8], [4, 13]],
    travel: 20, gather: 4, commits: true,
  },
  heavyChain: {
    anim: 'heavy', startup: 7, active: 4, recovery: 20,
    frames: [[1, 7], [2, 4], [3, 7], [4, 13]],
    travel: 16, gather: 3, commits: true,
  },
  dashStrike: {
    anim: 'dash', startup: 3, active: 3, recovery: 12,
    frames: [[0, 3], [1, 3], [2, 5], [3, 7]],
    travel: 14, gather: 3, cancel: { dodge: 7, next: 9, heavy: 9 }, next: 'light2', heavy: 'heavyChain',
  },
};

const DAGGERS_HITS = {
  light1: { reach: 22, half: 65, damage: 5, knockback: 3, poise: 3, tier: 0 },
  light2: { reach: 22, half: 70, damage: 6, knockback: 3, poise: 3, tier: 0 },
  light3: { reach: 24, half: 75, damage: 7, knockback: 4, poise: 4, tier: 0, applyBleed: 1 },
  light4: { reach: 26, half: 60, damage: 13, knockback: 10, poise: 18, tier: 1, applyBleed: 1, backstabMul: 1.45 },
  dashStrike: { reach: 24, half: 45, damage: 8, knockback: 4, poise: 5, tier: 0, applyBleed: 1, backstabMul: 1.4 },
  heavy: { reach: 28, half: 50, damage: 20, knockback: 14, poise: 24, tier: 2, applyBleed: 2, backstabMul: 1.6, staggerBonusMul: 1.45 },
  heavyChain: { reach: 28, half: 55, damage: 22, knockback: 14, poise: 26, tier: 2, applyBleed: 2, backstabMul: 1.6, staggerBonusMul: 1.45 },
};

/** @type {Record<string, any>} */
export const WEAPONS = {
  sword: {
    id: 'sword',
    name: "Wayfarer's Blade",
    subtitle: 'Disciplined blade with branching heavy finishers',
    loreNote: 'Carried from the Bardo threshold; steel not forged in Mictlan.',
    icon: 'weapon.sword',
    verbs: SWORD_VERBS,
    hits: SWORD_HITS,
    dodgeCharges: 1,
    dodgeRecharge: VERBS.dodge.every,
    moveSpeedMul: 1.0,
    tempers: [
      {
        tier: 1, id: 'sword_t1_keen_step', cost: 30,
        name: 'Keen Dash-Thrust',
        desc: 'Dash-Strike reaches +8 px further, deals +5 damage, and chains into heavy pierce.',
      },
      {
        tier: 2, id: 'sword_t2_crescent_edge', cost: 65,
        name: 'Ringing Crescent',
        desc: 'Branching heavy finishers wind up 2 ticks faster and deal +25% poise damage.',
      },
      {
        tier: 3, id: 'sword_t3_bardo_edge', cost: 110,
        name: 'Clear-Light Edge',
        desc: 'Overhead finishers unleash a turquoise shockwave; Counter-Riposte deals 1.85x damage.',
      },
    ],
  },
  staff: {
    id: 'staff',
    name: 'Ocotl Ash-Staff',
    subtitle: 'Wide pine sweeps & seismic wall-slam shockwaves',
    loreNote: 'Charred ocotl pine bound in loose white cotton cord (FC 3 App. fol. 25v).',
    icon: 'weapon.staff',
    verbs: STAFF_VERBS,
    hits: STAFF_HITS,
    dodgeCharges: 1,
    dodgeRecharge: STAFF_VERBS.dodge.every,
    moveSpeedMul: 0.96,
    tempers: [
      {
        tier: 1, id: 'staff_t1_long_vault', cost: 30,
        name: 'Extended Pole-Vault',
        desc: 'Dash-Vault travels +10 px further and chains earlier into sweep or vault-slam.',
      },
      {
        tier: 2, id: 'staff_t2_stone_quake', cost: 65,
        name: 'Basalt Quake',
        desc: 'Vault-Shockwave expands +12 px wider and deals +50% Wall-Slam damage.',
      },
      {
        tier: 3, id: 'staff_t3_resin_flame', cost: 110,
        name: 'Ocotl Resin-Flame',
        desc: 'Heavy slams and ash-slams ignite Burning and deal +30% poise damage.',
      },
    ],
  },
  daggers: {
    id: 'daggers',
    name: 'Itztli Twin Blades',
    subtitle: '4-hit obsidian flurry, double-step dodge & bleed rend',
    loreNote: 'Paired knapped obsidian blades of the dark road (FC 3 App. fol. 27r).',
    icon: 'weapon.daggers',
    verbs: DAGGERS_VERBS,
    hits: DAGGERS_HITS,
    dodgeCharges: 2,
    dodgeRecharge: DAGGERS_VERBS.dodge.recharge,
    moveSpeedMul: 1.08,
    tempers: [
      {
        tier: 1, id: 'daggers_t1_keen_flurry', cost: 30,
        name: 'Serrated Flurry',
        desc: 'Cross-Cut inflicts Bleed; Shadow Dart deals +4 damage with wider backstab angle.',
      },
      {
        tier: 2, id: 'daggers_t2_twin_shadow', cost: 65,
        name: 'Twin Shadow-Step',
        desc: 'Dodge charges refill 5 ticks faster; Ghost-Step restores both charges at once.',
      },
      {
        tier: 3, id: 'daggers_t3_obsidian_rend', cost: 110,
        name: 'Itztli Execution',
        desc: 'Heavy Lacerate ruptures Bleed for +40% bonus damage and deals 1.75x on backstab/stagger.',
      },
    ],
  },
};

/** @param {string} id */
export function getWeapon(id) {
  return WEAPONS[id] ?? WEAPONS.sword;
}

/**
 * Resolve a weapon's live verb/hit kit with Bardo Smith tempers (tier 0..3) applied without
 * mutating the static base tables. At tier 0, 'sword' returns the base table directly so
 * VERBS.dodge references remain live for tools/check.mjs.
 * @param {string} weaponId
 * @param {number} [temperTier=0]
 */
export function resolveWeaponKit(weaponId, temperTier = 0) {
  const base = getWeapon(weaponId);
  const tier = Math.max(0, Math.min(3, temperTier | 0));
  if (tier === 0) {
    return {
      id: base.id,
      weapon: base,
      temperTier: 0,
      verbs: base.verbs,
      hits: base.hits,
      dodgeCharges: base.dodgeCharges,
      dodgeRecharge: base.dodgeRecharge,
      moveSpeedMul: base.moveSpeedMul,
      riposteDmgMul: null,
      wallSlamBonus: 0,
      bleedRuptureBonus: 0,
      ghostRestoreAll: false,
      backstabCos: 0.15,
    };
  }
  const verbs = Object.fromEntries(Object.entries(base.verbs).map(([k, v]) => [k, { ...v, frames: v.frames.map((f) => [...f]), ...(v.cancel ? { cancel: { ...v.cancel } } : {}) }]));
  const hits = Object.fromEntries(Object.entries(base.hits).map(([k, h]) => [k, { ...h }]));
  let dodgeCharges = base.dodgeCharges, dodgeRecharge = base.dodgeRecharge, moveSpeedMul = base.moveSpeedMul;
  let riposteDmgMul = null, wallSlamBonus = 0, bleedRuptureBonus = 0, ghostRestoreAll = false, backstabCos = 0.15;

  const shortenStartup = (v, delta) => {
    const d = Math.min(delta, Math.max(0, v.startup - 2));
    if (!d) return;
    v.startup -= d;
    let rem = d;
    for (let i = 0; i < v.frames.length && rem > 0; i++) {
      const cut = Math.min(rem, v.frames[i][1] - 1);
      v.frames[i][1] -= cut;
      rem -= cut;
    }
    if (v.cancel) {
      for (const k of Object.keys(v.cancel)) v.cancel[k] = Math.max(v.startup + v.active, v.cancel[k] - d);
    }
  };

  if (base.id === 'sword') {
    if (tier >= 1) {
      hits.dashStrike.reach += 8;
      hits.dashStrike.damage += 5;
      verbs.dashStrike.heavy = 'heavyChain';
      verbs.dashStrike.cancel.heavy = 10;
    }
    if (tier >= 2) {
      for (const k of ['heavyChain', 'heavyL2', 'heavyL3']) {
        shortenStartup(verbs[k], 2);
        hits[k].poise = Math.round((hits[k].poise ?? 20) * 1.25);
      }
    }
    if (tier >= 3) {
      hits.light3.shockwaveR = 30;
      hits.heavyL3.shockwaveR = 40;
      hits.heavyL3.element = 'ghost';
      riposteDmgMul = 1.85;
    }
  } else if (base.id === 'staff') {
    if (tier >= 1) {
      verbs.dashStrike.travel += 10;
      verbs.dashStrike.cancel.next = 10;
      verbs.dashStrike.cancel.heavy = 11;
    }
    if (tier >= 2) {
      hits.heavy.shockwaveR = (hits.heavy.shockwaveR ?? 46) + 12;
      hits.heavyChain.shockwaveR = (hits.heavyChain.shockwaveR ?? 44) + 12;
      wallSlamBonus += 0.5;
    }
    if (tier >= 3) {
      for (const k of ['light3', 'heavy', 'heavyChain']) {
        hits[k].applyBurn = 1;
        hits[k].element = 'fire';
        hits[k].poise = Math.round((hits[k].poise ?? 25) * 1.3);
      }
    }
  } else if (base.id === 'daggers') {
    if (tier >= 1) {
      hits.light2.applyBleed = 1;
      hits.dashStrike.damage += 4;
      backstabCos = -0.15; // wider flank/backstab cone
    }
    if (tier >= 2) {
      dodgeRecharge = Math.max(24, dodgeRecharge - 6); // 9 / 24 = 37.5% < 50%
      verbs.dodge.recharge = dodgeRecharge;
      ghostRestoreAll = true;
    }
    if (tier >= 3) {
      bleedRuptureBonus += 0.4;
      hits.heavy.backstabMul = 1.75;
      hits.heavy.staggerBonusMul = 1.75;
      hits.heavyChain.backstabMul = 1.75;
      hits.heavyChain.staggerBonusMul = 1.75;
    }
  }

  return {
    id: base.id, weapon: base, temperTier: tier, verbs, hits,
    dodgeCharges, dodgeRecharge, moveSpeedMul, riposteDmgMul,
    wallSlamBonus, bleedRuptureBonus, ghostRestoreAll, backstabCos,
  };
}

/** Validate all 3 weapons at every Smith temper tier (0..3). */
export function validateWeapons() {
  const out = [];
  for (const id of WEAPON_IDS) {
    const w = WEAPONS[id];
    if (!w) { out.push(`missing weapon '${id}'`); continue; }
    if (!w.tempers || w.tempers.length !== 3) out.push(`${id}: expected 3 smith tempers`);
    for (let tier = 0; tier <= 3; tier++) {
      const kit = resolveWeaponKit(id, tier);
      out.push(...validateVerbTable(kit.verbs, kit.hits, {
        prefix: `${id}[t${tier}]`,
        dodgeCharges: kit.dodgeCharges,
        dodgeRecharge: kit.dodgeRecharge,
      }));
    }
  }
  return out;
}
