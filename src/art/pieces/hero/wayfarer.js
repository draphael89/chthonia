// The Wayfarer: one of the dead, come down from the Bardo. A pale hooded mantle, dark wraps,
// a turquoise sash whose tails trail every move, and a sword. Not Mexica: a guest on this road.
//
// Described once in its own frame (right, forward, up) and cast for each facing (rig.js).
// A pose is a small set of targets (feet, hands, sword direction, how the cloth lags); the
// animations below are lists of poses, and src/game/tuning.js says how many ticks each holds.

import { registerArt } from '../../registry.js';
import { castFigure, cleanup, frameFor, elbow, V, FACINGS } from '../../rig.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { RAMPS } from '../../../engine/palette.js';
import { R, KY } from '../../paintkit.js';

export { FACINGS };
export const HERO = { w: 64, h: 56, ox: 32, oy: 44 };
const HIP = 8.6, SHOULDER = 16.2, HEAD = 20.6, THIGH = 4.5, SHIN = 4.5, UPPER = 3.5, FORE = 3.6, BLADE = 13.5;

const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];
const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const lerpPose = (A, B, t) => Object.fromEntries(Object.keys(A).map((k) => [k, mix(A[k], B[k], t)]));

// ---- poses --------------------------------------------------------------------------------
/**
 * @typedef {Object} Pose
 * @property {number} bob      whole body up (+) or down
 * @property {number} crouch   hips lowered, knees bent
 * @property {number} lean     upper body tipped forward (radians)
 * @property {number} twist    shoulders turned (radians, + toward the figure's left)
 * @property {number[]} footL @property {number[]} footR   ankle targets (right, forward, up)
 * @property {number[]} handL @property {number[]} handR
 * @property {number[]} sword  direction of the blade from the right hand
 * @property {number[]} cloak  how far the mantle's hem lags (right, forward)
 * @property {number[]} tails  where the sash tails stream (direction)
 * @property {number[]} tip    the hood's tip, from the back of the head
 */
/** @type {Pose} */
const STAND = {
  bob: 0, crouch: 0, lean: 0.04, twist: 0,
  footL: [-1.7, 0.5, 0], footR: [1.7, -0.5, 0],
  handL: [-4.3, 0.8, 9.6], handR: [4.5, 1.6, 9.4],
  sword: [0.34, 0.52, -0.78],
  cloak: [0, 0], tails: [0.1, -0.55, -0.8], tip: [0, -2.2, -1.6],
};
const P = (o) => ({ ...STAND, ...o });

function idlePose(f) {
  // breath: the chest rises over two frames and settles over two; the cloth follows a beat late
  const b = [0, 0.45, 0.6, 0.2][f % 4], late = [0.2, 0, 0.45, 0.6][f % 4];
  return P({ bob: b * 0.7, handL: [-4.3, 0.8, 9.6 + b * 0.4], handR: [4.5, 1.6, 9.4 + b * 0.3], tails: [0.1 + late * 0.12, -0.55, -0.8], tip: [0, -2.2, -1.6 + late * 0.3] });
}

function runPose(f) {
  const p = (f / 8) * Math.PI * 2, c = Math.cos(p), s = Math.sin(p);
  // a foot goes back on the ground (stance) and comes forward in the air (swing)
  const foot = (side, ph) => [side * 1.6, Math.cos(ph) * 5.6, Math.max(0, -Math.sin(ph)) * 3.4];
  return P({
    bob: Math.abs(s) * 1.1 - 0.5, crouch: 0.7, lean: 0.34, twist: s * 0.2,
    footR: foot(1, p), footL: foot(-1, p + Math.PI),
    handL: [-4.2, c * 3.6 + 0.4, 10.4 + Math.abs(s) * 0.6],          // swings with the right foot
    handR: [4.6, -1.8 - c * 1.2, 9.8],                                // the sword arm stays back and low
    sword: [0.3, -0.86, -0.4],
    cloak: [s * 0.5, -2.2], tails: [s * 0.25, -1, 0.1 + 0.18 * Math.sin(p * 2)], tip: [s * 0.4, -3.6, 0.2 + 0.4 * Math.sin(p * 2 + 1)],
  });
}

const DODGE = [
  P({ bob: -1.2, crouch: 2.6, lean: 0.5, footL: [-1.8, 2.6, 0], footR: [1.8, -3.2, 0], handL: [-4, 2.4, 8.4], handR: [4.6, -2.4, 8], sword: [0.25, -0.9, -0.3], cloak: [0, -1.4], tails: [0, -1, -0.2], tip: [0, -3, -0.6] }),
  P({ bob: -1.6, crouch: 3.2, lean: 0.95, footL: [-1.6, 4.6, 1.2], footR: [1.6, -6.4, 2.4], handL: [-3.6, 5, 8.6], handR: [4.4, -4.6, 9.4], sword: [0.2, -0.96, 0.1], cloak: [0, -4.2], tails: [0, -1, 0.16], tip: [0, -5, 0.8] }),
  P({ bob: -1.9, crouch: 3.4, lean: 0.9, footL: [-1.6, -5.4, 2.2], footR: [1.6, 5, 1], handL: [-3.8, 4.2, 8.2], handR: [4.4, -5, 9.8], sword: [0.2, -0.96, 0.16], cloak: [0, -4.6], tails: [0.1, -1, 0.24], tip: [0, -5.2, 1] }),
  P({ bob: -1, crouch: 2.4, lean: -0.08, footL: [-2.2, 4.4, 0], footR: [2, -2.6, 0], handL: [-4.8, 1, 9], handR: [4.8, 0.4, 8.8], sword: [0.4, 0.3, -0.86], cloak: [0, 2.4], tails: [0, 0.5, -0.8], tip: [0, -1, -1.8] }),
];

// the three-swing string: right to left, back again, then down from overhead
const LIGHT1 = [
  P({ crouch: 0.8, lean: -0.06, twist: -0.62, footL: [-1.6, 3, 0], footR: [2, -2.4, 0], handL: [-3.4, 3, 11], handR: [5.6, -3.4, 12.4], sword: [0.62, -0.72, 0.3], cloak: [-0.6, 0.6], tails: [-0.5, -0.4, -0.8] }),
  P({ crouch: 1.3, lean: 0.36, twist: 0.5, footL: [-1.6, 4.6, 0], footR: [2, -3.4, 0], handL: [-4.6, -1.2, 10], handR: [-0.6, 6.4, 10.6], sword: [-0.78, 0.62, -0.06], cloak: [1.6, -1.4], tails: [0.9, -0.6, 0], tip: [1.4, -2.4, -0.4] }),
  P({ crouch: 1.1, lean: 0.24, twist: 0.86, footL: [-1.6, 4.4, 0], footR: [2, -3.2, 0], handL: [-4.4, -2.2, 10], handR: [-4.6, 3.2, 9.8], sword: [-0.9, -0.34, -0.26], cloak: [1.9, 0.4], tails: [1, 0.1, -0.5], tip: [1.6, -1.2, -1] }),
  P({ crouch: 0.5, lean: 0.1, twist: 0.4, footL: [-1.7, 2.4, 0], footR: [1.9, -1.8, 0], handL: [-4.4, -0.4, 9.8], handR: [-1.6, 3.4, 9.2], sword: [-0.5, 0.36, -0.78], cloak: [0.6, 0.6], tails: [0.4, -0.3, -0.85] }),
];
const LIGHT2 = [
  P({ crouch: 0.9, lean: 0, twist: 0.8, footL: [-1.8, -2.2, 0], footR: [1.8, 3, 0], handL: [-4.6, -2, 10.4], handR: [-4.8, 2.4, 11.6], sword: [-0.8, -0.5, 0.34], cloak: [0.8, 0.4], tails: [0.5, -0.4, -0.8] }),
  P({ crouch: 1.3, lean: 0.34, twist: -0.4, footL: [-1.8, -3.4, 0], footR: [1.8, 4.8, 0], handL: [-4.2, 2.4, 10.4], handR: [3.6, 6, 10.4], sword: [0.72, 0.68, -0.08], cloak: [-1.6, -1.4], tails: [-0.9, -0.6, 0], tip: [-1.4, -2.4, -0.4] }),
  P({ crouch: 1.1, lean: 0.22, twist: -0.8, footL: [-1.8, -3.2, 0], footR: [1.8, 4.6, 0], handL: [-4, 3, 10.6], handR: [6, 1.6, 9.8], sword: [0.9, -0.3, -0.3], cloak: [-1.9, 0.4], tails: [-1, 0.1, -0.5], tip: [-1.6, -1.2, -1] }),
  P({ crouch: 0.5, lean: 0.1, twist: -0.3, footL: [-1.7, -1.4, 0], footR: [1.8, 2.2, 0], handL: [-4.3, 1.4, 9.8], handR: [5, 1.8, 9.2], sword: [0.5, 0.2, -0.84], cloak: [-0.6, 0.6], tails: [-0.3, -0.3, -0.85] }),
];
const LIGHT3 = [
  P({ bob: 1.2, crouch: 0, lean: -0.16, twist: -0.1, footL: [-1.6, 2.2, 0], footR: [1.8, -2, 0], handL: [-2.6, 1.6, 17.6], handR: [2.4, -1.6, 19.4], sword: [0.1, -0.56, 0.82], cloak: [0, 1], tails: [0, -0.2, -1], tip: [0, -1.6, -2] }),
  P({ bob: 1.6, crouch: 0, lean: -0.2, twist: 0, footL: [-1.6, 2.4, 0.8], footR: [1.8, -2, 0], handL: [-2.4, 1, 18.6], handR: [2.2, -2, 20.4], sword: [0.06, -0.42, 0.9], cloak: [0, 1.4], tails: [0, 0, -1], tip: [0, -1.2, -2.2] }),
  P({ bob: -1.4, crouch: 2.6, lean: 0.62, twist: 0.1, footL: [-1.8, 5.4, 0], footR: [2, -3.8, 0], handL: [-1.6, 6.2, 8.4], handR: [1.6, 7, 8], sword: [0.02, 0.9, -0.44], cloak: [0, -3.2], tails: [0, -0.9, 0.4], tip: [0, -4, 1.4] }),
  P({ bob: -1.6, crouch: 2.8, lean: 0.56, twist: 0.1, footL: [-1.8, 5.2, 0], footR: [2, -3.8, 0], handL: [-1.8, 5.6, 7.4], handR: [1.6, 6.4, 6.6], sword: [0.04, 0.82, -0.58], cloak: [0, -0.6], tails: [0, -0.6, -0.5], tip: [0, -2.6, -0.4] }),
  P({ bob: -0.6, crouch: 1.2, lean: 0.2, twist: 0, footL: [-1.7, 3, 0], footR: [1.9, -2, 0], handL: [-4, 2, 9.4], handR: [3.6, 4, 8.6], sword: [0.24, 0.6, -0.76], cloak: [0, 0.8], tails: [0, -0.4, -0.8] }),
];

export const ANIMS = {
  idle: { frames: 4, pose: idlePose },
  run: { frames: 8, pose: runPose },
  dodge: { frames: DODGE.length, pose: (f) => DODGE[f] },
  light1: { frames: LIGHT1.length, pose: (f) => LIGHT1[f] },
  light2: { frames: LIGHT2.length, pose: (f) => LIGHT2[f] },
  light3: { frames: LIGHT3.length, pose: (f) => LIGHT3[f] },
};
/** @returns {Pose} */
export function poseFor(anim, frame) {
  const a = ANIMS[anim] ?? ANIMS.idle;
  return a.pose(((frame % a.frames) + a.frames) % a.frames);
}

// ---- the figure -----------------------------------------------------------------------------
const C = {
  mantle: R('bone', 5), mantleLo: R('bone', 4), mantleHi: R('bone', 6), hoodRim: R('bone', 3),
  sleeve: R('bone', 4), skin: R('ash', 3), skinLo: R('ash', 2), eye: R('indigo', 0),
  leg: R('indigo', 3), legLo: R('indigo', 2), wrap: R('bone', 4), wrapLo: R('bone', 3),
  tunic: R('indigo', 3), tunicLo: R('indigo', 2),
  sash: R('turq', 4), sashHi: R('turq', 5), sashTip: R('turq', 6), trim: R('turq', 3),
  blade: R('obsidian', 5), bladeHi: R('obsidian', 6), guard: R('turq', 3), grip: R('indigo', 1),
};
const rampIndex = new Map();
for (const r of Object.values(RAMPS)) r.forEach((c, i) => rampIndex.set(c, [r, i]));
const darker = (c) => { const k = rampIndex.get(c); return k ? k[0][Math.max(0, k[1] - 1)] : c; };
const darkest = (c) => { const k = rampIndex.get(c); return k ? k[0][k[1] > 2 ? 1 : 0] : c; };

/** the hero's solids for a pose and facing, plus the points the accents need */
export function buildFigure(pose, facing) {
  const fr = frameFor(facing), w = fr.w;
  const lift = pose.bob - pose.crouch;
  // upper body: tipped forward about the hips, turned by the twist
  const up = (p) => { const q = rot(p, pose.twist), dz = q[2] - HIP; return [q[0], q[1] + dz * Math.sin(pose.lean), HIP + lift + dz * Math.cos(pose.lean)]; };
  const hand = (p) => [p[0], p[1], p[2] + lift];
  const solids = [];
  const cap = (part, a, b, r, paint) => solids.push({ kind: 'capsule', part, a: w(a), b: w(b), r, paint });
  const ell = (part, c, r, paint) => solids.push({ kind: 'ellipsoid', part, c: w(c), ax: [fr.R, fr.F, [0, 0, 1]], r, paint });

  // legs and feet
  for (const [side, foot] of [[-1, pose.footL], [1, pose.footR]]) {
    const hip = [side * 1.5, 0, HIP + lift * 0.85], ankle = [foot[0], foot[1], foot[2] + 1.3];
    const knee = elbow(hip, ankle, THIGH, SHIN, [0, 1, 0.25]);
    const name = side < 0 ? 'legL' : 'legR';
    cap(name, hip, knee, 1.45, () => ({ c: C.legLo }));
    cap(name, knee, ankle, 1.35, (h) => ({ c: h.p[2] < 3.6 ? C.wrap : C.legLo }));
    ell(name, [foot[0], foot[1] + 0.9, foot[2] + 1], [1.5, 2.3, 1.15], (h) => ({ c: h.n[2] > 0.5 ? C.wrap : C.wrapLo }));
  }

  // The clothes are three masses, light over dark over light, so head, body and feet separate
  // by value from any side: a pale hood and shoulder cape, a dark tunic belted with the
  // turquoise sash, pale wrapped feet.
  const zTop = SHOULDER + lift + 0.9, tw = [Math.cos(pose.twist), Math.sin(pose.twist)];
  const tR = [fr.R[0] * tw[0] + fr.F[0] * tw[1], fr.R[1] * tw[0] + fr.F[1] * tw[1], 0], tF = [fr.F[0] * tw[0] - fr.R[0] * tw[1], fr.F[1] * tw[0] - fr.R[1] * tw[1], 0];
  const toWorld = (o) => [fr.R[0] * o[0] + fr.F[0] * o[1], fr.R[1] * o[0] + fr.F[1] * o[1]];
  const leanAt = (z) => (z - HIP - lift) * Math.sin(pose.lean);
  // the tunic: waist to mid-thigh, its hem lagging behind the hips
  const zWaist = HIP + lift + 5.4, zSkirt = HIP + lift - 2.6;
  const skirtK = (z) => Math.max(0, Math.min(1, (zWaist - z) / (zWaist - zSkirt)));
  solids.push({
    kind: 'loft', part: 'tunic', c: [0, 0], R: tR, F: tF, z0: zSkirt, z1: zWaist,
    a: (z) => 2.7 + skirtK(z) * 1.2, b: (z) => 2.2 + skirtK(z) * 1.0,
    off: (z) => toWorld([pose.cloak[0] * 0.7 * skirtK(z) ** 2, leanAt(z) + pose.cloak[1] * 0.7 * skirtK(z) ** 2]),
    paint: (h) => {
      const d = zWaist - h.z;
      if (d > 2.7 && d < 4.4) return { c: h.f < -1.3 ? C.sashHi : C.sash };   // the sash, knotted at the back
      if (d > 7.2) return { c: C.trim };                                       // a turquoise hem
      return { c: d > 4.4 ? C.tunicLo : C.tunic };
    },
  });
  // the shoulder cape: one cloth with the hood
  const zCape = zTop - 4.6, capeK = (z) => Math.max(0, Math.min(1, (zTop - z) / 4.6));
  const mB = (z) => 2.2 + skirtK(z) * 1.0;
  solids.push({
    kind: 'loft', part: 'cape', c: [0, 0], R: tR, F: tF, z0: zCape, z1: zTop,
    a: (z) => 3.5 + capeK(z) * 1.7, b: (z) => 2.7 + capeK(z) * 1.5,
    off: (z) => toWorld([pose.cloak[0] * capeK(z) ** 2, leanAt(z) + pose.cloak[1] * capeK(z) ** 2]),
    paint: (h) => ({ c: h.top ? C.mantleHi : zTop - h.z > 3.5 ? C.mantleLo : C.mantle }),
  });

  // arms
  const sh = (side) => up([side * 3.6, 0, SHOULDER - 0.4]);
  const hL = hand(pose.handL), hR = hand(pose.handR);
  for (const [side, hnd, name] of [[-1, hL, 'armL'], [1, hR, 'armR']]) {
    const s0 = sh(side), el = elbow(s0, hnd, UPPER, FORE, [side * 0.7, -0.6, -0.5]);
    cap(name, s0, el, 1.25, () => ({ c: C.sleeve }));
    cap(name, el, hnd, 1.1, () => ({ c: C.sleeve }));
    ell(name, hnd, [1.25, 1.25, 1.25], () => ({ c: C.skin }));
  }

  // head and hood
  const hc = up([0, 0.5, HEAD]);
  ell('head', hc, [3.95, 3.8, 3.95], (h) => {
    const l = fr.l(V.sub(h.p, w(hc)));
    const lt = rot(l, -pose.twist * 0.6);
    if (lt[1] > 1.7 && lt[2] < 1.4 && lt[2] > -2.9 && Math.abs(lt[0]) < 2.9) return { c: lt[2] < -1.7 ? C.skinLo : C.skin };   // the face
    if (lt[1] > 1.0 && lt[2] < 2.2) return { c: C.hoodRim };              // the hood's shadowed rim
    return { c: lt[2] > 2.3 ? C.mantleHi : C.mantle };
  });
  const tipA = up([0, -2.9, HEAD + 2.2]), tipB = V.add(tipA, rot(pose.tip, pose.twist));
  cap('hood', tipA, tipB, 1.15, (h) => ({ c: C.mantleLo }));

  // the sash tails: two ribbons from the knot at the small of the back
  const zBelt = zWaist - 3.5, back = -(mB(zBelt) + 0.2);
  const td = V.unit(pose.tails), lagB = [pose.cloak[0] * 0.36, (zBelt - HIP - lift) * Math.sin(pose.lean) + pose.cloak[1] * 0.36];
  for (const side of [-1, 1]) {
    let prev = [side * 0.9 + lagB[0], back + lagB[1], zBelt];
    for (let k = 1; k <= 3; k++) {
      const droop = td[2] > -0.5 ? -0.16 * k * k : 0;
      const next = [prev[0] + td[0] * 2.5 + side * 0.34, prev[1] + td[1] * 2.5, Math.max(0.9, prev[2] + td[2] * 2.5 + droop)];
      const tipSeg = k === 3;
      cap(side < 0 ? 'tailL' : 'tailR', rot(prev, pose.twist * 0.5), rot(next, pose.twist * 0.5), tipSeg ? 0.75 : 0.9, () => ({ c: tipSeg ? C.sashTip : C.sashHi, e: tipSeg ? 0.45 : 0.12 }));
      prev = next;
    }
  }

  // the sword
  const dir = V.unit(pose.sword), wd = w(dir), wh = w(hR);
  let thin = V.cross(wd, [0, 0, 1]); if (V.len(thin) < 0.2) thin = V.cross(wd, [1, 0, 0]); thin = V.unit(thin);
  const wide = V.unit(V.cross(thin, wd));
  solids.push({ kind: 'box', part: 'sword', c: V.add(wh, V.mul(wd, 1.6 + BLADE / 2)), ax: [wd, wide, thin], h: [BLADE / 2, 1.15, 0.7], paint: (h) => { const q = V.dot(V.sub(h.p, wh), wide); return { c: q > 0.2 ? C.bladeHi : C.blade, s: 1, g: 0.9 }; } });
  solids.push({ kind: 'box', part: 'hilt', c: V.add(wh, V.mul(wd, 1.3)), ax: [wd, wide, thin], h: [0.6, 2.4, 0.9], paint: () => ({ c: C.guard }) });
  cap('hilt', V.add(hR, V.mul(dir, -1.4)), V.add(hR, V.mul(dir, 1)), 0.75, () => ({ c: C.grip }));

  return { solids, fr, eyes: [-1.4, 1.4].map((r) => w(V.add(hc, rot([r, 3.6, -0.5], pose.twist * 0.6)))), swordTip: V.add(wh, V.mul(wd, 1.6 + BLADE)), hand: wh };
}

/** bake one frame: cast, clean up, then the accents a pixel artist would place by hand */
export function bakeHero(p) {
  const pose = p.pose ?? poseFor(p.anim, p.frame);
  const fig = buildFigure(pose, p.facing);
  const cast = castFigure(HERO.w, HERO.h, HERO.ox, HERO.oy, fig.solids, fig.fr);
  const buf = cleanup(cast, { darker, darkest });
  // eyes: only where the face really shows; one pixel each, the darkest thing on the head
  for (const e of fig.eyes) {
    const x = Math.floor(HERO.ox + e[0]), y = Math.floor(HERO.oy + e[1] * KY - e[2]);
    const q = buf.get(x, y);
    if (q && (q.c === C.skin || q.c === C.skinLo)) buf.tint(x, y, C.eye);
  }
  return buf;
}

registerArt({
  id: 'hero.wayfarer',
  kind: 'actor',
  size: { w: HERO.w, h: HERO.h },
  anchor: { x: HERO.ox, y: HERO.oy },
  params: { facing: 0, anim: 'idle', frame: 0 },
  variants: Array.from({ length: FACINGS }, (_, f) => ({ facing: f })),
  notes: 'Read at 1x: pale hooded figure, face in the hood, turquoise sash and hem, sword in the right hand, from every facing.',
  bake: (p) => bakeHero(p),
});

// ---- the swing --------------------------------------------------------------------------------
// The blade's path, drawn as a crescent that tapers from a bright leading edge to nothing:
// the smear a pixel animator draws on the fast frame. It is light, so it glows and is not lit.
const SLASH = {
  light1: { from: 112, to: -84, z: 10.6, tilt: 0.1 },
  light2: { from: -112, to: 84, z: 10.4, tilt: -0.1 },
};
registerArt({
  id: 'hero.slash',
  kind: 'fx',
  size: { w: 80, h: 64 },
  anchor: { x: 40, y: 44 },
  params: { facing: 0, anim: 'light1', frame: 0 },
  variants: [{ facing: 0, anim: 'light1', frame: 0 }, { facing: 2, anim: 'light1', frame: 1 }, { facing: 4, anim: 'light2', frame: 0 }, { facing: 1, anim: 'light3', frame: 0 }],
  notes: 'A crescent along the blade path: white-turquoise leading edge, thinning tail. Two frames, then gone.',
  bake(p) {
    const b = new PixelBuf(80, 64), fr = frameFor(p.facing), OX = 40, OY = 44;
    const plot = (l, tone, e) => { const q = fr.w(l), x = Math.floor(OX + q[0]), y = Math.floor(OY + q[1] * KY - q[2]); if (b.inside(x, y)) b.put(x, y, { c: tone, h: Math.max(0, q[2]), e, n: [0, 0] }); };
    const fade = p.frame > 0;
    if (p.anim === 'light3') {
      // overhead: an arc in the vertical plane, from above and behind down to the ground ahead
      for (let k = 0; k <= 160; k++) {
        const u = k / 160, ang = (118 - u * 150) * Math.PI / 180, thick = (fade ? 1.1 : 2.4) * Math.sin(u * Math.PI) ** 0.7 * (0.35 + 0.65 * u);
        for (let rr = 17 - thick; rr <= 17; rr += 0.5) plot([1.6, Math.cos(ang) * rr + 2, Math.max(0.5, Math.sin(ang) * rr + 9)], u > 0.8 && !fade ? R('turq', 7) : u > 0.45 ? R('turq', fade ? 4 : 6) : R('turq', fade ? 3 : 4), 1);
      }
      return b;
    }
    const S = SLASH[p.anim] ?? SLASH.light1;
    for (let k = 0; k <= 220; k++) {
      const u = k / 220;                                              // 0 = where the swing began, 1 = its leading edge
      const ang = (S.from + (S.to - S.from) * u) * Math.PI / 180;
      const thick = (fade ? 1.6 : 3.4) * (u ** 1.5) * (u > 0.93 ? (1 - u) / 0.07 * 0.6 + 0.4 : 1);
      if (fade && u < 0.3) continue;
      for (let rr = 18.5 - thick; rr <= 18.5; rr += 0.5) {
        const edge = rr > 18.5 - Math.max(0.6, thick * 0.4);
        const tone = fade ? R('turq', edge ? 5 : 3) : u > 0.82 && edge ? R('turq', 7) : edge ? R('turq', 6) : R('turq', 4);
        plot([Math.sin(ang) * rr, Math.cos(ang) * rr + 1, S.z + Math.sin(ang) * rr * S.tilt], tone, 1);
      }
    }
    return b;
  },
});
