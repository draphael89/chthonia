// The numbers of the other side of the fight: what each enemy is, how turns are taken and how
// the waves come. What the hero's own swings do, and how a hit is felt, live in tuning.js with
// the rest of the hero. docs/FRAMEDATA.md is generated from both files.

/**
 * The creatures of Mictlantecuhtli (docs/LORE.md, LL&M 1996).
 * speed px/s; r body radius; poise: a single blow below this does not instantly break a wind-up;
 * poiseMax: cumulative poise meter that breaks into a full stagger when depleted;
 * band: the distance it keeps while waiting its turn; attack: its primary move (and optional webAttack).
 * telegraph: ticks the shape is drawn before it lands; lock: the telegraph tick after which
 * the shape stops following the hero; active: ticks it can hurt; recovery: ticks it stands open.
 */
export const ENEMIES = {
  centipede: {
    hp: 36, speed: 46, r: 7, poise: 16, poiseMax: 34, band: [48, 64], spawn: 40, stagger: 26,
    // the lunge: the body travels the drawn line. The line is drawn a little wider than the
    // body, and it hurts exactly where it is drawn
    attack: { shape: 'line', reach: 84, width: 20, range: 66, telegraph: 44, lock: 22, active: 9, damage: 14, recovery: 48 },
  },
  owl: {
    // it waits close enough to be seen for what it is, not out over the water like a bird passing
    hp: 28, speed: 60, r: 6, poise: 16, poiseMax: 28, band: [62, 88], spawn: 40, stagger: 30, flies: true, hover: 14,
    // the stoop: a mark dropped on the hero, too wide to stroll out of at the last moment
    attack: { shape: 'circle', r: 24, range: 150, telegraph: 52, lock: 28, active: 6, damage: 16, recovery: 60 },
  },
  scorpion: {
    hp: 110, speed: 30, r: 11, poise: 40, poiseMax: 72, band: [40, 56], spawn: 40, stagger: 36,
    // the sweep: the tail goes all the way round. Standing beside it and swinging is not safe
    // from any side; nothing the hero has breaks it in one hit; and it is open for a full second after
    attack: { shape: 'circle', self: true, r: 46, range: 38, telegraph: 56, lock: 32, active: 5, damage: 24, recovery: 60 },
  },
  spider: {
    // Cave Spider (tocatl): agile stalker that alternates Web Snare zones with Fang Pounce lunges
    hp: 44, speed: 54, r: 7, poise: 18, poiseMax: 40, band: [54, 80], spawn: 40, stagger: 28,
    // Fang Pounce: straight line lunge (obeys D-49 stone clipping)
    attack: { shape: 'line', reach: 74, width: 18, range: 66, telegraph: 44, lock: 20, active: 8, damage: 14, recovery: 46 },
    // Web Snare: telegraphed crimson snare circle that drops a pale slowing web patch (cleared by dodge)
    webAttack: { shape: 'circle', web: true, r: 22, range: 126, telegraph: 48, lock: 24, active: 5, damage: 8, recovery: 44, webR: 22, webTicks: 240 },
  },
  bat: {
    // Underworld Bat (tzinacan): flies over low cover, emits an expanding hollow Sonic Ring, then flanks away
    hp: 34, speed: 66, r: 6, poise: 16, poiseMax: 32, band: [48, 72], spawn: 40, stagger: 28, flies: true, hover: 15,
    // Sonic Ring: hollow crimson pulse (safe inside innerR for Ghost-Step inward punishes, or outside r)
    attack: { shape: 'ring', self: true, innerR: 18, r: 56, range: 64, telegraph: 48, lock: 24, active: 7, damage: 14, recovery: 48 },
  },
};

/** Elite variant scaling and follow-up beat timings (strictly obeying minTelegraph >= 40, minWarning >= 22) */
export const ELITE = {
  hpMul: 1.65,
  poiseMul: 1.45,
  damageMul: 1.15,
  speedMul: 1.12,
  chalchihuitl: 12,
  followupTelegraph: 42,
  followupLock: 18,
};

/** taking turns */
export const TOKENS = {
  // how many may be winding up or striking at once, as [from wave, how many]
  atOnce: [[1, 1], [3, 2], [8, 3]],
  gap: 20,                   // least ticks between two wind-ups starting
  impactGap: 30,             // least ticks between two strikes beginning: one dodge every 30 ticks can always answer
  fresh: 100,                // ticks from an enemy's spawn marker before it may take a turn (40 of marker, 60 standing)
  spawnDistance: 110,        // least px from the hero that anything rises
  spawnNearFire: 150,        // and, while there is room, no further than this from the fire
  lull: 120,                 // ticks of quiet between waves; the hero's health carries over
  minWarning: 22,            // least ticks between a shape locking and its first hit: a 250 ms reaction, the dodge, and margin
  minTelegraph: 40,          // least ticks a shape is drawn at all
};

// Twelve waves, about three minutes for a hand that knows the fight. Each kind arrives alone
// before it arrives in company; the tenth is a swarm, the last is everything.
export const WAVES = [
  ['centipede', 'centipede'],
  ['centipede', 'centipede', 'centipede'],
  ['centipede', 'centipede', 'owl'],
  ['scorpion', 'centipede', 'centipede'],
  ['owl', 'owl', 'centipede', 'centipede'],
  ['scorpion', 'owl', 'centipede', 'centipede', 'centipede'],
  ['scorpion', 'scorpion', 'centipede', 'centipede'],
  ['owl', 'owl', 'owl', 'centipede', 'centipede', 'centipede'],
  ['scorpion', 'scorpion', 'owl', 'owl', 'centipede'],
  ['centipede', 'centipede', 'centipede', 'centipede', 'centipede', 'centipede'],
  ['scorpion', 'scorpion', 'scorpion', 'owl', 'owl'],
  ['scorpion', 'scorpion', 'owl', 'owl', 'centipede', 'centipede', 'centipede', 'centipede'],
];

/** how many enemies may be winding up or striking at once in wave n (from 1) */
export const tokensFor = (n) => TOKENS.atOnce.reduce((k, [from, many]) => (n >= from ? many : k), 1);

/** validate one attack definition against fairness rules */
function validateAttack(label, d, a, out) {
  if (a.telegraph - a.lock < TOKENS.minWarning) out.push(`${label}: only ${a.telegraph - a.lock} ticks between lock and strike (rule: ${TOKENS.minWarning})`);
  if (a.telegraph < TOKENS.minTelegraph) out.push(`${label}: telegraph ${a.telegraph} ticks is under the ${TOKENS.minTelegraph} the rule asks`);
  if (a.recovery < 40) out.push(`${label}: recovery ${a.recovery} ticks is too short to punish`);
  // a circle around or on the hero must be escapable on foot between its lock and its strike
  if (a.shape === 'circle' && (a.telegraph - a.lock) * 1.6 < (a.self ? a.r - d.r - 4 : a.r)) out.push(`${label}: its circle cannot be walked out of after it locks`);
  // a hollow ring must have a real safe centre and be escapable either inward or outward after lock
  if (a.shape === 'ring') {
    const inner = a.innerR ?? 0;
    if (a.r <= inner + 8) out.push(`${label}: ring band is too thin (${inner}..${a.r})`);
    if ((a.telegraph - a.lock) * 1.6 < (a.r - inner) * 0.5) out.push(`${label}: ring band cannot be walked out of after lock`);
  }
}

/** problems in these tables, as strings */
export function validateFight() {
  const out = [];
  for (const [k, d] of Object.entries(ENEMIES)) {
    validateAttack(k, d, d.attack, out);
    if (d.webAttack) validateAttack(`${k}.webAttack`, d, d.webAttack, out);
  }
  if (ELITE.followupTelegraph < TOKENS.minTelegraph) out.push(`ELITE.followupTelegraph (${ELITE.followupTelegraph}) is under ${TOKENS.minTelegraph}`);
  if (ELITE.followupTelegraph - ELITE.followupLock < TOKENS.minWarning) out.push(`ELITE follow-up warning (${ELITE.followupTelegraph - ELITE.followupLock}) is under ${TOKENS.minWarning}`);
  for (const w of WAVES) for (const k of w) if (!ENEMIES[k]) out.push(`wave lists unknown enemy '${k}'`);
  // tokens are answerable: with n at once, strikes still land impactGap apart
  if (TOKENS.atOnce[0][0] !== 1) out.push('token table must start at wave 1');
  return out;
}
