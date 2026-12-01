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
 * @property {{ dodge?: number, next?: number }} [cancel]  earliest tick a dodge, or the next swing, may interrupt
 * @property {string} [next]                     the verb a buffered press chains into
 * @property {boolean} [commits]                 nothing cancels it
 */
/** @type {Record<string, Verb>} */
export const VERBS = {
  dodge: {
    anim: 'dodge', startup: 2, active: 12, recovery: 6,
    frames: [[0, 2], [1, 6], [2, 6], [3, 6]],
    travel: 62, invulnerable: [1, 13],
  },
  light1: {
    anim: 'light1', startup: 5, active: 3, recovery: 13,
    frames: [[0, 5], [1, 3], [2, 5], [3, 8]],
    travel: 5, gather: 1.5, cancel: { dodge: 8, next: 13 }, next: 'light2',
  },
  light2: {
    anim: 'light2', startup: 4, active: 3, recovery: 13,
    frames: [[0, 4], [1, 3], [2, 5], [3, 8]],
    travel: 5, gather: 1.5, cancel: { dodge: 7, next: 12 }, next: 'light3',
  },
  light3: {
    anim: 'light3', startup: 9, active: 4, recovery: 20,
    frames: [[0, 5], [1, 4], [2, 4], [3, 8], [4, 12]],
    travel: 9, gather: 2, cancel: { dodge: 13 },
  },
};

/** how long a press is remembered, in ticks: a press slightly early still counts */
export const BUFFER = { attack: 10, dodge: 8 };
/** ticks after a dodge before the next one */
export const DODGE_COOLDOWN = 10;
/** ticks the swing's smear outlives the active frames */
export const SMEAR_LINGER = 3;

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

/** problems in the table, as strings (checked by tools/check.mjs) */
export function validateTuning() {
  const out = [];
  for (const [name, v] of Object.entries(VERBS)) {
    const held = v.frames.reduce((s, f) => s + f[1], 0);
    if (held !== verbTicks(v)) out.push(`${name}: frames hold ${held} ticks but startup+active+recovery is ${verbTicks(v)}`);
    if (v.cancel?.dodge !== undefined && v.cancel.dodge < v.startup + v.active) out.push(`${name}: dodge may cancel before the active frames end`);
    if (v.invulnerable && (v.invulnerable[0] < 0 || v.invulnerable[1] >= verbTicks(v))) out.push(`${name}: invulnerable window outside the verb`);
    if (v.next && !VERBS[v.next]) out.push(`${name}: chains into unknown verb '${v.next}'`);
    if (v.gather !== undefined && !(v.gather >= 0 && v.gather <= (v.travel ?? 0))) out.push(`${name}: gather ${v.gather} px is outside its travel`);
  }
  return out;
}
