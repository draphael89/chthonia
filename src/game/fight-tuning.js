// The numbers of the other side of the fight: what each enemy is, how turns are taken and how
// the waves come. What the hero's own swings do, and how a hit is felt, live in tuning.js with
// the rest of the hero. docs/FRAMEDATA.md is generated from both files.

/**
 * The creatures. speed px/s; r body radius; poise: a blow below this does not break an attack
 * it has begun; band: the distance it keeps while waiting its turn; attack: its one move.
 * telegraph: ticks the shape is drawn before it lands; lock: the telegraph tick after which
 * the shape stops following the hero; active: ticks it can hurt; recovery: ticks it stands open.
 */
export const ENEMIES = {
  centipede: {
    hp: 36, speed: 46, r: 7, poise: 16, band: [48, 64], spawn: 40, stagger: 26,
    // the lunge: the body travels the drawn line. The line is drawn a little wider than the
    // body, and it hurts exactly where it is drawn
    attack: { shape: 'line', reach: 84, width: 20, range: 66, telegraph: 44, lock: 22, active: 9, damage: 14, recovery: 48 },
  },
  owl: {
    // it waits close enough to be seen for what it is, not out over the water like a bird passing
    hp: 28, speed: 60, r: 6, poise: 16, band: [62, 88], spawn: 40, stagger: 30, flies: true, hover: 14,
    // the stoop: a mark dropped on the hero, too wide to stroll out of at the last moment
    attack: { shape: 'circle', r: 24, range: 150, telegraph: 52, lock: 28, active: 6, damage: 16, recovery: 60 },
  },
  scorpion: {
    hp: 110, speed: 30, r: 11, poise: 40, band: [40, 56], spawn: 40, stagger: 36,
    // the sweep: the tail goes all the way round. Standing beside it and swinging is not safe
    // from any side; nothing the hero has breaks it; and it is open for a full second after
    attack: { shape: 'circle', self: true, r: 46, range: 38, telegraph: 56, lock: 32, active: 5, damage: 24, recovery: 60 },
  },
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

/** the shape of a run (D-51): arrive at the room's edge, wake the bank at the fire, fight, cross with the dog */
export const DESCENT = {
  wakeReach: 64,             // px from the fire (up-and-down counted 1.3 times, as where things rise) at which the bank wakes; east of the fire wakes it too
  firstLull: 90,             // ticks from waking to the first wave
  fade: 45,                  // ticks the picture takes to fade out on the crossing, before the run is won
};

/** the camp (src/game/camp.js) and the changes of place between it and the road */
export const CAMP = {
  fade: 45,                  // ticks the picture takes to go dark on the way down the stair
  rise: 30,                  // ticks the picture takes to come up from black after any change of place
  near: 28,                  // px on the ground within which the traveller is standing by someone
  hearthTop: 208,            // in the middle row (the hearth, the forge, the yard and the bridges between) the camera's top edge goes no further north than this row
  rowNorth: 246,             // feet north of this row have left the middle row: the camera may follow them north
  pan: 3,                    // px a tick the camp's camera may move up or down toward where it wants to be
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

/** how far (x, y) is from the fire, with the up-and-down distance counted 1.3 times: where things rise, and where the bank wakes */
export const fireReach = (fire, x, y) => Math.hypot(x - fire.x, (y - fire.y) * 1.3);
/** does a hero standing at (x, y) wake the bank? Within the reach of the fire, or anywhere east of it */
export const wakes = (fire, x, y) => x >= fire.x || fireReach(fire, x, y) <= DESCENT.wakeReach;

/** how many enemies may be winding up or striking at once in wave n (from 1) */
export const tokensFor = (n) => TOKENS.atOnce.reduce((k, [from, many]) => (n >= from ? many : k), 1);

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
  // a circle around the enemy must be escapable on foot from beside it, between its lock and its strike
  for (const [k, d] of Object.entries(ENEMIES)) { const a = d.attack; if (a.shape === 'circle' && (a.telegraph - a.lock) * 1.6 < (a.self ? a.r - d.r - 4 : a.r)) out.push(`${k}: its circle cannot be walked out of after it locks`); }
  // tokens are answerable: with n at once, strikes still land impactGap apart
  if (TOKENS.atOnce[0][0] !== 1) out.push('token table must start at wave 1');
  return out;
}
