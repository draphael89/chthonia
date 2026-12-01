// Every number that decides how the hero feels, in one place. The simulation runs at 60 Hz,
// so every duration here is in ticks (1 tick = 16.7 ms). docs/FRAMEDATA.md is generated from
// this file by tools/framedata.mjs; tools/check.mjs fails if the two disagree.
//
// A verb is a list of phases. `frames` says which drawing shows for how many ticks, and its
// total must equal startup + active + recovery: the animation is the frame data, not a
// decoration laid over it.

export const HZ = 60;

export const MOVE = {
  speed: 96,          // px per second at a run
  accel: 1500,        // px per second per second
  friction: 2000,
  cycleDistance: 25.6,   // px of travel per 8-frame run cycle, so a planted foot does not slide
  /**
   * How fast the run's drawings turn over per pixel travelled, by facing (0 south, 2 east, 4 north,
   * 6 west). The hero crosses the screen at one speed in every direction, but the camera draws the
   * feet's forward-and-back travel at half scale, so toward and away from the viewer the stride has
   * to be quicker for a planted boot to hold its ground (D-46). South at 1.25 is a 20.48 px cycle.
   * The speed is not touched by this. `?stride=side` runs every facing at 1, on the side view's legs.
   */
  cadence: [1.25, 1, 1, 1, 1.25, 1, 1, 1],
  idleFrameTicks: 14,
};

/**
 * @typedef {Object} Verb
 * @property {string} anim                       animation in the hero's art
 * @property {number} startup                    ticks before the verb does anything
 * @property {number} active                     ticks it is live (hits land; a dodge travels)
 * @property {number} recovery                   ticks before the hero is free again
 * @property {Array<[number, number]>} frames    [drawing, ticks held], in order
 * @property {number} [travel]                   px moved during startup + active, along the facing
 * @property {number} [gather]                   of that travel, the px spent during startup (a slow lean
 *                                               in); the rest goes on the active ticks, fast then
 *                                               easing out. Without it the whole travel eases out
 *                                               over startup + active
 * @property {[number, number]} [invulnerable]   first and last tick (from 0) that cannot be hit
 * @property {{ dodge?: number, next?: number, heavy?: number }} [cancel]  earliest tick a dodge, the next
 *                                               swing (attack), or the heavy may interrupt
 * @property {string} [next]                     the verb a buffered attack press chains into
 * @property {string} [heavy]                    the verb a buffered heavy press chains into
 * @property {boolean} [commits]                 nothing cancels it: once pressed, it happens
 * @property {number} [every]                    (dodge) ticks from the press of one to the earliest press of
 *                                               the next, however the first ended
 * @property {number} [holdsDodge]               starting this verb keeps the dodge unavailable for at least
 *                                               this many ticks
 */
/** @type {Record<string, Verb>} */
export const VERBS = {
  // The dodge cannot be hit from the tick of the press. Pressing attack as it lands turns the
  // slide into a running cut.
  dodge: {
    anim: 'dodge', startup: 2, active: 12, recovery: 6,
    frames: [[0, 2], [1, 6], [2, 6], [3, 6]],
    travel: 62, invulnerable: [0, 12], cancel: { next: 14 }, next: 'dashStrike', every: 30,
  },
  // The string: two quick cuts and a chop. Either quick cut can turn into the heavy instead.
  light1: {
    anim: 'light1', startup: 5, active: 3, recovery: 13,
    frames: [[0, 5], [1, 3], [2, 5], [3, 8]],
    travel: 5, gather: 1.5, cancel: { dodge: 8, next: 13, heavy: 13 }, next: 'light2', heavy: 'heavyChain',
  },
  light2: {
    anim: 'light2', startup: 4, active: 3, recovery: 13,
    frames: [[0, 4], [1, 3], [2, 5], [3, 8]],
    travel: 5, gather: 1.5, cancel: { dodge: 7, next: 12, heavy: 12 }, next: 'light3', heavy: 'heavyChain',
  },
  light3: {
    anim: 'light3', startup: 9, active: 4, recovery: 20,
    frames: [[0, 5], [1, 4], [2, 4], [3, 8], [4, 12]],
    travel: 9, gather: 2, cancel: { dodge: 13 },
  },
  // The heavy: a wide cleave that breaks any wind-up it lands on. It commits: from the press
  // to the end of its recovery nothing gets the hero out of it.
  heavy: {
    anim: 'heavy', startup: 14, active: 4, recovery: 24,
    frames: [[0, 6], [1, 8], [2, 4], [3, 8], [4, 16]],
    travel: 10, gather: 2, commits: true,
  },
  // the same cleave out of a quick cut: the cut has already drawn the blade back, so it comes sooner
  heavyChain: {
    anim: 'heavy', startup: 9, active: 4, recovery: 24,
    frames: [[1, 9], [2, 4], [3, 8], [4, 16]],
    travel: 10, gather: 2, commits: true,
  },
  // out of the dodge: a low running cut that carries on into the string's second cut
  dashStrike: {
    anim: 'dash', startup: 3, active: 3, recovery: 14,
    frames: [[0, 3], [1, 3], [2, 6], [3, 8]],
    travel: 14, gather: 4, cancel: { dodge: 8, next: 10 }, next: 'light2',
  },
};

/**
 * What each swing hits: a sector on the ground at the hero's feet, `reach` px long and `half`
 * degrees to either side of the facing. `tier` picks the feedback below. A blow whose damage
 * is at least an enemy's poise breaks the attack that enemy is winding up.
 */
export const HITS = {
  light1: { reach: 26, half: 75, damage: 10, knockback: 6, tier: 0 },
  light2: { reach: 26, half: 75, damage: 10, knockback: 6, tier: 0 },
  light3: { reach: 30, half: 35, damage: 18, knockback: 14, tier: 1 },
  dashStrike: { reach: 28, half: 40, damage: 12, knockback: 8, tier: 0 },
  heavy: { reach: 32, half: 110, damage: 34, knockback: 30, tier: 2 },
  heavyChain: { reach: 32, half: 110, damage: 34, knockback: 30, tier: 2 },
};

/**
 * The hero's body. `stun`: ticks without control after being hit. `protected`: ticks after a
 * hit during which nothing else can land. `shove`: px pushed away from the blow over
 * `shoveTicks`. A swing begun with no direction held, or held within `aimAngle` degrees of an
 * enemy closer than `aimRange` px, turns to face that enemy (a dodge never does). If that
 * enemy is a little out of the swing's reach, the swing steps up to `lunge` px further toward
 * it, so a cut aimed at something lands on it.
 */
export const HERO_STATS = { hp: 100, stun: 20, protected: 60, shove: 28, shoveTicks: 10, aimRange: 50, aimAngle: 45, lunge: 12,
  pointerHeight: 12,   // swing toward a click from the sword hand's height above the hero's feet
};

/**
 * How a hit is felt, by tier (0 quick cut, 1 chop, 2 heavy): `hitstop` ticks the world holds
 * still, `trauma` added to the shake (0 to 1; the shake is trauma squared times `shakePx`,
 * in whole pixels, and trauma drains at `decayPerSecond`), `kick` px the view is pushed along
 * the blow. `kill` is added when the blow kills, `last` when it ends the wave (and the world
 * runs at half speed for `slow` ticks). `hurt` is the hero being struck.
 */
export const FEEDBACK = {
  // quick cut about 1 px of shake, chop 2, heavy 4; each gone inside a quarter of a second
  tier: [{ hitstop: 3, trauma: 0.42, kick: 1 }, { hitstop: 5, trauma: 0.6, kick: 2 }, { hitstop: 8, trauma: 0.8, kick: 3 }],
  kill: { hitstop: 2, trauma: 0.15 },
  last: { hitstop: 6, trauma: 0.2, slow: 28 },
  hurt: { hitstop: 8, trauma: 0.85, kick: 3 },
  // an enemy's strike going off shakes the ground a little whether or not it finds the hero
  strike: { trauma: 0.3 },
  // the blade stopped by standing stone: a short catch and a small jar, never as much as the lightest hit
  stone: { hitstop: 2, trauma: 0.3 },
  // new combat juice hooks (ignored by framedata.mjs, read by sim.js / vfx.js)
  ghostStep: { hitstop: 2, trauma: 0.35 },
  wallSlam: { hitstop: 3, trauma: 0.55 },
  poiseBreak: { hitstop: 4, trauma: 0.5 },
  crit: { hitstop: 2, trauma: 0.2 },
  shakePx: 6, decayPerSecond: 2.6,
};

/**
 * Ghost-Step (Perfect Dodge): dodging cleanly through or just before a locked enemy strike
 * within `window` ticks of pressing dodge triggers a brief slow-motion dilation (`slowTicks`),
 * refreshes dodge cooldown, and empowers the next attack within `riposteWindow` ticks into a
 * guaranteed critical Counter-Riposte with bonus damage and poise break.
 */
export const GHOST_STEP = {
  window: 10,
  slowTicks: 16,
  riposteWindow: 24,
  riposteDmgMul: 1.5,
  ripostePoiseBonus: 20,
};

/**
 * Wall-Slam physics: knocking an enemy into solid stone/walls at >= `minSpeed` px/tick
 * triggers bonus crunch damage, heavy poise damage, extra hitstop, and a wallSlam event.
 */
export const WALL_SLAM = {
  minSpeed: 2.4,
  damage: 14,
  poise: 20,
  hitstop: 3,
  cooldown: 20,
};

/**
 * Poise, stagger & execution tuning. Poise damage accumulates on enemies alongside instant
 * heavy wind-up interruption; breaking poise triggers an extended stagger with execution bonus
 * damage (`executionBonus`, only while staggered, leaving standard recovery damage exact).
 */
export const POISE_RULES = {
  defaultPoiseRatio: 0.65,
  staggerDuration: 48,
  executionBonus: 1.35,
  regenDelay: 180,
  regenPerTick: 0.12,
};

/**
 * Combo rhythm & Flow meter: clean hit streaks and move variety build Flow (0..100),
 * resetting when the hero takes damage. Thresholded so opening swings keep exact base numbers.
 */
export const FLOW = {
  decayTicks: 180,
  maxFlow: 100,
  threshold: 45,
  hitGain: 10,
  varietyBonus: 6,
  ghostStepGain: 22,
  wallSlamGain: 15,
  staggerGain: 18,
  maxDmgBonus: 0.18,
  maxCritBonus: 0.12,
};

/** Shared status-effect durations and magnitudes for boons, weapons, and synergies. */
export const STATUS_TUNING = {
  burn: { duration: 180, tickEvery: 30, baseDmg: 4, maxStacks: 3, spreadRadius: 42 },
  bleed: { duration: 240, tickEvery: 45, dmgPerStack: 2, maxStacks: 5, ruptureBase: 14, rupturePerStack: 8, rupturePoise: 14 },
  gale: { duration: 120, kbMul: 1.45, wallSlamBonus: 0.5, vortexRadius: 58, vortexPull: 18 },
  mark: { duration: 300, heavyCritMul: 1.6, echoDelay: 12, echoDmgMul: 0.5 },
};

/** how long a press is remembered, in ticks: a press slightly early still counts */
export const BUFFER = { attack: 10, heavy: 10, dodge: 8 };
/** ticks the swing's smear outlives the active frames */
export const SMEAR_LINGER = 3;
/**
 * Drawings for what happens to the hero, as [drawing, ticks]: struck (it lasts HERO_STATS.stun
 * ticks, then control returns) and the fall (the last drawing holds).
 */
export const REACTIONS = { hurt: [[0, 9], [1, 11]], fall: [[0, 8], [1, 14], [2, 1]] };

/**
 * Standing still, now and then the free hand catches the sash knot as the traveller settles:
 * after `every` idle ticks, the gesture's drawings play for the ticks given, then the count
 * starts again. Any move or press cancels it on that tick.
 */
export const IDLE_GESTURE = { every: 300, frames: [[0, 7], [1, 9], [2, 16], [3, 9]] };

/**
 * px a verb moves the hero on tick t (from 0), along its facing. With `gather`, startup spends
 * that much evenly and the rest is spent over the active ticks, easing out; without it, the
 * whole travel eases out over startup + active.
 */
export function verbStep(v, t) {
  if (!v.travel) return 0;
  const out = (k) => 1 - (1 - k) * (1 - k);
  if (v.gather === undefined) {
    const span = v.startup + v.active;
    return t < span ? v.travel * (out((t + 1) / span) - out(t / span)) : 0;
  }
  if (t < v.startup) return v.gather / v.startup;
  const k = t - v.startup;
  return k < v.active ? (v.travel - v.gather) * (out((k + 1) / v.active) - out(k / v.active)) : 0;
}

/** total ticks of a verb */
export const verbTicks = (v) => v.startup + v.active + v.recovery;

/** the drawing shown on tick t of a verb */
export function verbFrame(v, t) {
  let acc = 0;
  for (const [frame, hold] of v.frames) { acc += hold; if (t < acc) return frame; }
  return v.frames[v.frames.length - 1][0];
}

/**
 * Validate any weapon's verb and hit tables against Chthonia's frame-data invariants.
 * @param {Record<string, Verb>} verbs
 * @param {Record<string, any>} hits
 * @param {{ prefix?: string, dodgeCharges?: number, dodgeRecharge?: number }} [opts]
 * @returns {string[]}
 */
export function validateVerbTable(verbs, hits, opts = {}) {
  const out = [], pre = opts.prefix ? `${opts.prefix}.` : '';
  for (const [name, v] of Object.entries(verbs)) {
    const held = v.frames.reduce((s, f) => s + f[1], 0);
    if (held !== verbTicks(v)) out.push(`${pre}${name}: frames hold ${held} ticks but startup+active+recovery is ${verbTicks(v)}`);
    if (v.cancel?.dodge !== undefined && v.cancel.dodge < v.startup + v.active) out.push(`${pre}${name}: dodge may cancel before the active frames end`);
    if (v.invulnerable && (v.invulnerable[0] < 0 || v.invulnerable[1] >= verbTicks(v))) out.push(`${pre}${name}: invulnerable window outside the verb`);
    if (v.next && !verbs[v.next]) out.push(`${pre}${name}: chains into unknown verb '${v.next}'`);
    if (v.heavy && !verbs[v.heavy]) out.push(`${pre}${name}: its heavy chains into unknown verb '${v.heavy}'`);
    if (v.commits && v.cancel) out.push(`${pre}${name}: commits, but has a cancel window`);
    if (v.next && v.cancel?.next === undefined) out.push(`${pre}${name}: chains into ${v.next} but has no tick for it`);
    if (v.heavy && v.cancel?.heavy === undefined) out.push(`${pre}${name}: chains into ${v.heavy} but has no tick for it`);
    if (v.invulnerable && verbTicks(v) + (v.invulnerable[0] - v.invulnerable[1] - 1) < 0) out.push(`${pre}${name}: invulnerable longer than the verb`);
    if (v.gather !== undefined && !(v.gather >= 0 && v.gather <= (v.travel ?? 0))) out.push(`${pre}${name}: gather ${v.gather} px is outside its travel`);
  }
  for (const name of Object.keys(hits)) if (!verbs[name]) out.push(`${pre}hit table names unknown verb '${name}'`);
  for (const [name, h] of Object.entries(hits)) if (!FEEDBACK.tier[h.tier]) out.push(`${pre}${name}: no feedback for tier ${h.tier}`);
  if (verbs.dodge?.invulnerable) {
    const inv = verbs.dodge.invulnerable[1] - verbs.dodge.invulnerable[0] + 1;
    const period = (opts.dodgeCharges ?? 1) > 1 ? (opts.dodgeRecharge ?? verbs.dodge.recharge ?? verbs.dodge.every) : verbs.dodge.every;
    if (inv * 2 > period) out.push(`${pre}dodge: invulnerable ${inv} of every ${period} ticks under spam, more than half`);
  }
  return out;
}

/** problems in the table, as strings (checked by tools/check.mjs) */
export function validateTuning() {
  const out = validateVerbTable(VERBS, HITS);
  if (HERO_STATS.protected <= HERO_STATS.stun) out.push('the hero is released from a hit with no protection left');
  if (REACTIONS.hurt.reduce((n, f) => n + f[1], 0) !== HERO_STATS.stun) out.push('the struck drawings do not last exactly the stun');
  return out;
}
