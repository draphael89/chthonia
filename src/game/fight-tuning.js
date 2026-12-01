// The numbers of the fight: what a hit does, what each enemy is, how turns are taken, how the
// waves come, and how hard each kind of blow is felt. docs/FRAMEDATA.md is generated from
// tuning.js and this file together. (Kept beside tuning.js while the hero's verbs are being
// reworked; the two are one table for every tool that reads them.)

/** the hero's body: what being hit does */
export const HERO_STATS = {
  hp: 100,
  // From the tick a hit is accepted: `protected` ticks that cannot be hit again, the first `stun`
  // of them with no control, the shove running through the first `shoveTicks`. All three hold
  // still during hitstop.
  stun: 20, protected: 60,
  shove: 28, shoveTicks: 10,
  aimRange: 50, aimAngle: 45,   // a swing (never a dodge) turns to face the nearest enemy this near, within this angle of the held direction
};

/**
 * What each of the hero's verbs hits: an arc at their feet (reach in px, half-angle in
 * degrees), for how much, with what shove, and which feedback tier it lands on.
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
 * The creatures. speed px/s; r body radius; poise: a blow below this does not break an attack
 * it has begun; band: the distance it keeps while waiting its turn; attack: its one move.
 * telegraph: ticks the shape is drawn before it lands; lock: the telegraph tick after which
 * the shape stops following the hero; active: ticks it can hurt; recovery: ticks it stands open.
 */
export const ENEMIES = {
  centipede: {
    hp: 36, speed: 46, r: 7, poise: 12, band: [48, 64], spawn: 40, stagger: 26,
    // the line is drawn as wide as the body that will travel it: nothing hurts outside the ink
    attack: { shape: 'line', reach: 72, width: 14, range: 66, telegraph: 44, lock: 22, active: 9, damage: 14, recovery: 48 },
  },
  owl: {
    hp: 28, speed: 60, r: 6, poise: 10, band: [90, 120], spawn: 40, stagger: 30, flies: true, hover: 14,
    attack: { shape: 'circle', r: 16, range: 150, telegraph: 52, lock: 28, active: 6, damage: 16, recovery: 60 },
  },
  scorpion: {
    hp: 110, speed: 30, r: 11, poise: 40, band: [40, 56], spawn: 40, stagger: 36,
    attack: { shape: 'cone', reach: 44, half: 40, range: 40, telegraph: 56, lock: 32, active: 5, damage: 24, recovery: 60 },
  },
};

/** taking turns */
export const TOKENS = {
  max: 2, oneUntilWave: 2,   // how many may be winding up or striking at once
  gap: 20,                   // least ticks between two wind-ups starting
  impactGap: 30,             // least ticks between two strikes beginning: one dodge every 30 ticks can always answer
  fresh: 100,                // ticks from an enemy's spawn marker before it may take a turn (40 of marker, 60 standing)
  spawnDistance: 110,
  lull: 120,                 // ticks of quiet between waves; the hero's health carries over
  minWarning: 22,            // least ticks between a shape locking and its first hit: a 250 ms reaction, the dodge, and margin
  minTelegraph: 40,          // least ticks a shape is drawn at all
};

export const WAVES = [
  ['centipede', 'centipede'],
  ['centipede', 'centipede', 'centipede'],
  ['centipede', 'centipede', 'owl'],
  ['scorpion', 'centipede', 'centipede'],
  ['owl', 'owl', 'centipede', 'centipede', 'centipede'],
  ['scorpion', 'scorpion', 'owl', 'owl', 'centipede', 'centipede'],
];

/** how hard each kind of blow is felt: ticks the world holds, and how much the screen is shaken (0..1) */
export const FEEDBACK = {
  tier: [{ hitstop: 3, trauma: 0.12 }, { hitstop: 5, trauma: 0.25 }, { hitstop: 7, trauma: 0.45 }],
  kill: { hitstop: 2, trauma: 0.1 },
  hurt: { hitstop: 8, trauma: 0.6 },
  shakePx: 4, decayPerSecond: 1.6,
};

/** problems in these tables, as strings */
export function validateFight() {
  const out = [];
  for (const [k, d] of Object.entries(ENEMIES)) {
    const a = d.attack;
    if (a.telegraph - a.lock < TOKENS.minWarning) out.push(`${k}: only ${a.telegraph - a.lock} ticks between lock and strike (rule: ${TOKENS.minWarning})`);
    if (a.telegraph < TOKENS.minTelegraph) out.push(`${k}: telegraph ${a.telegraph} ticks is under the ${TOKENS.minTelegraph} the rule asks`);
    if (a.recovery < 40) out.push(`${k}: recovery ${a.recovery} ticks is too short to punish`);
  }
  for (const w of WAVES) for (const k of w) if (!ENEMIES[k]) out.push(`wave lists unknown enemy '${k}'`);
  return out;
}
