// The Wayfarer: one of the dead, come down from the Bardo. A pale hood over a darker shoulder
// cape, a dark tunic, one turquoise sash knotted at the left hip, and a sword. Not Mexica: a
// guest on this road.
//
// Described once in its own frame (right, forward, up) and cast for each facing (rig.js).
// A pose is a small set of targets (feet, hands, sword direction, how the cloth lags); the
// animations below are lists of poses, and src/game/tuning.js says how many ticks each holds.
// Where projection hides the action from one side, a facing gets a small correction of its own
// (FACING_FIX), never a change of hand or of where the blade lands.
// The cast is the under-drawing: the blade and the sash tails are then inked as clean pixel
// lines, the silhouette gets one dark line, and the feet get a contact shadow.

import { registerArt } from '../../registry.js';
import { castFigure, cleanup, inkStroke, strokeScreen, frameFor, elbow, V, FACINGS } from '../../rig.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { RAMPS } from '../../../engine/palette.js';
import { R, KY } from '../../paintkit.js';

export { FACINGS };
export const HERO = { w: 92, h: 76, ox: 46, oy: 56 };
/** the hood's radius: a compact head, about six pixels across */
const HEAD_R = 3.2;
const HIP = 8.6, SHOULDER = 16.2, HEAD = 20.6, THIGH = 4.5, SHIN = 4.5, UPPER = 3.5, FORE = 3.6, BLADE = 13.5;
/** how far a hand can be from its shoulder */
export const ARM = UPPER + FORE;

const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a), p[2]];

// ---- poses --------------------------------------------------------------------------------
/**
 * @typedef {Object} Pose
 * @property {number} bob      whole body up (+) or down
 * @property {number} crouch   hips lowered, knees bent
 * @property {number} lean     upper body tipped forward (radians)
 * @property {number} twist    shoulders turned (radians, + toward the figure's left)
 * @property {number} drop     the right shoulder lowered (+) or raised, the left the other way
 * @property {number[]} footL @property {number[]} footR   ankle targets (right, forward, up)
 * @property {number[]} handL @property {number[]} handR
 * @property {number[]} sword  direction of the blade from the right hand
 * @property {number[]} cloak  how far the cape's and tunic's hems lag (right, forward)
 * @property {number[]} tails  where the sash's long tail streams (direction)
 * @property {number[]} tip    the hood's tail, from the back of the head
 * @property {number} [look]   the head turned this far (radians) beyond the shoulders' twist
 * @property {boolean} [level]  the head keeps its own line: it neither turns nor shifts with the
 *                              shoulders' twist (a runner's shoulders counter the hips; the gaze does
 *                              not), and it moves by whole pixels only, so its drawing is one cluster
 *                              carried through the bob and into the stop, never redrawn at each footfall
 * @property {number} [faceTurn] how far the face turns to the viewer side-on, instead of FACE_TURN (the
 *                              checks pass 0 for a control: the strict profile)
 * @property {number[]} [shadow] where the contact shadow sits (right, forward) instead of midway between the feet
 * @property {number} [toe]     how far forward of the ankle the boot's middle sits (0.9 unless given)
 * @property {boolean} [twoHand]  the left hand on the grip below the right
 * @property {boolean} [glint]  a star of light at the blade's tip
 * @property {number[]} [swordTo] a point on the figure's own ground frame the blade points at
 *                                (unlifted), instead of `sword`: a tip set in the ground
 */
/** @type {Pose} */
const STAND = {
  bob: 0, crouch: 0, lean: 0.04, twist: 0, drop: -0.5,
  // weight on the right foot, the left a little forward and out
  footL: [-2.4, 2.2, 0], footR: [2.2, -1.6, 0],
  // at rest the sword lies back over the right shoulder, so the blade stands clear of the
  // silhouette from every side
  handL: [-4.6, 0.2, 10.4], handR: [3.9, 2.2, 13.6],
  sword: [0.24, -0.46, 0.86],
  cloak: [0, 0], tails: [-0.6, -0.45, -0.66], tip: [-1.2, -1.3, -2.8],
};
const P = (o) => ({ ...STAND, ...o });

function idlePose(f) {
  // breath: the chest rises over two frames and settles over two; the cloth follows a beat late.
  // Poised forward-leaning combat stance with wind-swept rear cloak and turquoise sash tail so
  // every facing (including back 3/4 views NE, N, NW) reads unmistakably in silhouette alone.
  const b = [0, 0.45, 0.6, 0.2][f % 4], late = [0.2, 0, 0.45, 0.6][f % 4];
  return P({
    level: true, bob: b * 0.5, lean: 0.28,
    footL: [-2.3, 4.8, 0], footR: [2.2, -4.6, 0],
    handL: [-4.5, 6.0, 11.4 + b * 0.35], handR: [4.0, 5.2, 13.6 + b * 0.4],
    sword: [0.24, -0.46 - late * 0.03, 0.86],
    cloak: [0, -7.4 - late * 0.5],
    tails: [0.04 + late * 0.08, -0.99, -0.14 - late * 0.05],
    tip: [-0.2 + late * 0.15, -4.8, -1.6 + late * 0.25],
  });
}

// the idle gesture: the free hand finds the sash knot as the traveller settles, gives it a
// tug, and lets go; the sword hand does not move
const GESTURE = [
  P({ bob: 0.3, twist: 0.12, lean: 0.06, handL: [-5.0, 0.8, 11.8], tails: [-0.65, -0.4, -0.6], tip: [-1.0, -1.1, -2.9] }),
  P({ bob: -0.2, lean: 0.2, twist: 0.3, drop: -0.1, handL: [-3.7, -1.0, 10.8], tails: [-0.45, -0.2, -0.85], tip: [-0.6, -0.9, -3.1] }),
  P({ bob: -0.6, crouch: 0.6, lean: 0.18, twist: 0.22, drop: -0.1, handL: [-3.9, -1.0, 9.6], tails: [-0.2, -0.5, -0.85], tip: [-1.3, -1.5, -2.7] }),
  P({ bob: -0.2, lean: 0.08, twist: 0.08, handL: [-5.0, 0.4, 9.8], tails: [-0.8, -0.35, -0.5], tip: [-1.4, -1.3, -2.6] }),
];

function runPose(f) {
  const p = (f / 8) * Math.PI * 2, c = Math.cos(p), s = Math.sin(p);
  // a foot goes back on the ground (stance) and comes forward in the air (swing)
  const foot = (side, ph) => [side * 1.6, Math.cos(ph) * 5.8, Math.max(0, -Math.sin(ph)) * 3.6];
  return P({
    // two bounces a cycle: down on each contact, up through each passing; shoulders counter the hips
    bob: Math.abs(s) * 1.8 - 0.8, crouch: 0.8, lean: 0.36, twist: -c * 0.3, drop: 0, level: true,
    footR: foot(1, p), footL: foot(-1, p + Math.PI),
    handL: [-4.2, c * 3.8 + 0.4, 10.4 + Math.abs(s) * 0.8],          // swings with the right foot
    handR: [4.8, -1.4 - c * 1.6, 9.8 + Math.abs(s) * 0.5],            // the sword arm rides back and low
    sword: [0.62, -0.6 + c * 0.1, -0.5 + s * 0.1],                    // blade out and down behind the hip
    cloak: [s * 0.6, -2.3], tails: [-0.3 + s * 0.3, -1, 0.1 + 0.2 * Math.sin(p * 2)], tip: [-0.8 + s * 0.4, -1.8, -2.4 + 0.4 * Math.sin(p * 2 + 1)],
  });
}

// Toward and away from the viewer the camera halves the feet's forward-and-back travel while the
// body crosses the screen at full speed, so the side view's stride slides on the floor (D-46).
// These two views get a stride of their own, feet only (the body, the arms and the head are the
// run's). A foot carries the weight for three drawings: set down on the side the viewer can see
// (contact), on the same spot of floor while the body passes over it (weight over the boot), and
// a toe-off; then it is lifted and carried to the next contact, and for one drawing in between
// neither foot is down, as in any run. Three drawings, not four or five, because the longer the
// support the further the foot must reach, and a reach that plants a five-drawing support turns
// the leg into a stilt (D-46). On the floor it moves back by exactly what the body moves forward per drawing
// (STEP, in the rig's units: the camera halves it to the body's pixels). Seen from in front the
// reach is ahead of the body; seen from behind it trails, because that is the half the coat
// does not hide, and the boot sits back on the ankle so its heel shows past the calf.
// Per drawing, for the right foot (the left is four drawings on): how far forward, how high.
// Two blind rounds on stills preferred the side view's legs here; the review that watched it move
// kept this one (D-46). A bake that asks for `stride: 'side'` (the game: `?stride=side`) gets the old legs.
const STEP = (25.6 / 1.25 / 8) / 0.5;   // px of travel per drawing at these views' cadence (MOVE.cadence), over the camera's half scale
const support = (from) => [0, 1, 2].map((k) => from - k * STEP);
const [B0, B1, B2] = support(2.9);
const STRIDE = {
  // seen from in front the far reach is the contact, so the contact falls on the drawings where the
  // body is lowest (0 and 4): contact, weight over, toe-off | lift, carry, carry, carry, reach
  front: { fwd: [...support(7.4), -4.6, -2.6, 1.4, 5.2, 7.6], up: [0, 0, 0, 1.8, 3.4, 3.6, 2.8, 1.3], toe: 0.9, shadow: 3 },
  // seen from behind the far reach is the toe-off, so it is the toe-off that falls on the low
  // drawings: toe-off | lift, carry, carry, carry, reach | contact, weight over
  back: { fwd: [B2, -8.4, -5.4, -1.6, 1.6, 3.2, B0, B1], up: [0, 1.8, 3.4, 3.6, 2.8, 1.3, 0, 0], toe: -0.7, shadow: -2.2 },
};
/** a foot this low is carrying the weight */
export const PLANTED = 1.0;
function strideFeet(view, k) {
  // (1.5 to the side, not the run's 1.6: the boot is then centred on a pixel column, so its lowest row
  // keeps one middle pixel from drawing to drawing and the plant does not jitter sideways)
  const s = STRIDE[view], at = (side, j) => [side * 1.5, s.fwd[j], s.up[j]];
  // the shadow stays under the middle of the stride: the mean of the two feet would hop
  return { footR: at(1, k), footL: at(-1, (k + 4) % 8), shadow: [0, s.shadow], toe: s.toe };
}

const DODGE = [
  // gather: weight drops onto the front foot
  P({ bob: -1.2, crouch: 2.6, lean: 0.5, drop: 0, footL: [-1.8, 2.6, 0], footR: [1.8, -3.2, 0], handL: [-4, 2.4, 8.6], handR: [4.4, -1.6, 9.6], sword: [0.5, -0.8, -0.3], cloak: [0, -1.4], tails: [-0.2, -1, -0.2], tip: [-0.5, -2, -2.2] }),
  // travel: one long line from the leading shoulder to the trailing boot
  P({ bob: -0.6, crouch: 2.0, lean: 0.58, twist: -0.25, drop: 0.4, footL: [-1.6, 3.6, 0.3], footR: [1.6, -7.4, 2.8], handL: [-3.6, 4.4, 10.2], handR: [4.1, -1.8, 11.3], sword: [0.3, -0.95, 0.05], cloak: [0, -2.2], tails: [-0.2, -1, 0.3], tip: [-0.4, -2.6, -1.6] }),
  // travel, tucked: knees drawn up under the body, arms in, the cloth streaming behind
  P({ bob: 0.4, crouch: 3.4, lean: 0.46, twist: 0.15, drop: 0.2, footL: [-1.5, 1.6, 2.6], footR: [1.5, -1.6, 3.2], handL: [-2.8, 3.4, 9.6], handR: [3.4, 0.6, 10.4], sword: [0.3, -0.95, 0.1], cloak: [0, -5], tails: [-0.1, -1, 0.42], tip: [-0.3, -2.8, -1.2] }),
  // the brake: front heel out, hips sunk low behind it, cloth thrown forward past the body
  P({ bob: -2.2, crouch: 3.6, lean: -0.12, twist: 0.3, drop: -0.2, footL: [-1.9, 7.2, 0.5], footR: [2, -2.4, 0], handL: [-4.8, 2, 10.2], handR: [4.6, 0.6, 9.4], sword: [0.6, -0.4, -0.7], cloak: [0, 3.6], tails: [-0.2, 1, -0.1], tip: [-0.3, 2.6, -1.2] }),
];

// the three-swing string: right to left, back again, then down from overhead
const LIGHT1 = [
  P({ crouch: 0.9, lean: -0.06, twist: -0.62, drop: 0, footL: [-1.6, 3.2, 0], footR: [2, -2.6, 0], handL: [-3.4, 3, 11], handR: [5.6, -3.4, 12.4], sword: [0.72, -0.62, 0.3], cloak: [-0.6, 0.6], tails: [-0.6, -0.4, -0.8] }),
  P({ crouch: 1.9, lean: 0.42, twist: 0.4, drop: 0.3, footL: [-1.8, 6.4, 0], footR: [2, -4.6, 0], handL: [-4.6, -1.2, 10], handR: [1.5, 7.2, 11], sword: [-0.45, 0.88, 0.02], cloak: [1.6, -1.6], tails: [0.4, -0.9, -0.1], tip: [1.4, -2.4, -1] }),
  P({ crouch: 1.5, lean: 0.3, twist: 0.86, drop: 0.3, footL: [-1.8, 6, 0], footR: [2, -4.2, 0], handL: [-4.4, -2.2, 10], handR: [-3.1, 4.6, 11], sword: [-0.86, 0.36, 0.2], cloak: [1.9, 0.4], tails: [1, -0.4, -0.2], tip: [1.6, -1.2, -1.6] }),
  P({ crouch: 0.6, lean: 0.12, twist: 0.4, footL: [-1.7, 3, 0], footR: [1.9, -2, 0], handL: [-4.4, -0.4, 9.8], handR: [-1.1, 3.5, 11.1], sword: [-0.62, 0.2, 0.76], cloak: [0.6, 0.6], tails: [0.6, 0.1, -0.8] }),
];
const LIGHT2 = [
  P({ crouch: 0.9, lean: 0, twist: 0.8, drop: 0, footL: [-1.8, -2.2, 0], footR: [1.8, 3.2, 0], handL: [-4.6, -2, 10.4], handR: [-3.2, 2.4, 12], sword: [-0.86, -0.36, 0.34], cloak: [0.8, 0.4], tails: [0.2, -0.6, -0.8] }),
  P({ crouch: 1.9, lean: 0.4, twist: -0.4, drop: 0.3, footL: [-1.8, -4.4, 0], footR: [1.8, 6.4, 0], handL: [-4.2, 2.4, 10.4], handR: [1.2, 7.2, 11], sword: [0.5, 0.86, 0.02], cloak: [-1.6, -1.6], tails: [-0.9, -0.7, 0], tip: [-1.4, -2.4, -1] }),
  P({ crouch: 1.5, lean: 0.28, twist: -0.8, drop: 0.3, footL: [-1.8, -4, 0], footR: [1.8, 6, 0], handL: [-4, 3, 10.6], handR: [5.8, 3, 10], sword: [0.92, 0.14, 0.2], cloak: [-1.9, 0.4], tails: [-1, -0.3, -0.3], tip: [-1.6, -1.2, -1.6] }),
  P({ crouch: 0.6, lean: 0.12, twist: -0.3, footL: [-1.7, -1.4, 0], footR: [1.8, 2.4, 0], handL: [-4.3, 1.4, 9.8], handR: [4.6, 2.2, 11.6], sword: [0.5, -0.2, 0.84], cloak: [-0.6, 0.6], tails: [-1, 0.2, -0.6] }),
];
const LIGHT3 = [
  // the heave: knees bent and braced under the lift
  P({ bob: 0.4, crouch: 1.4, lean: -0.14, twist: -0.1, drop: -0.3, footL: [-2.3, 3, 0], footR: [2.3, -3, 0], handL: [-1.2, 1.6, 16.4], handR: [2.4, -1.6, 18.6], sword: [0.1, -0.56, 0.82], cloak: [0, 1], tails: [-0.2, -0.2, -1], tip: [-0.4, -1.2, -3] }),
  P({ bob: 1.5, crouch: 0.4, lean: -0.2, twist: 0, drop: -0.4, footL: [-2.2, 3.2, 0], footR: [2.2, -3, 0.9], handL: [-0.6, 1, 18], handR: [2.2, -2, 20.4], sword: [0.06, -0.42, 0.9], cloak: [0, 1.4], tails: [-0.2, 0, -1], tip: [-0.4, -1, -3] }),
  P({ bob: -1.4, crouch: 2.6, lean: 0.62, twist: 0.1, drop: 0.6, footL: [-1.8, 5.6, 0], footR: [2, -3.8, 0], handL: [-1.6, 6.2, 8.4], handR: [1.6, 7, 8], sword: [0.02, 0.9, -0.44], cloak: [0, -3.2], tails: [-0.2, -0.9, 0.4], tip: [-0.3, -4, 0.4] }),
  P({ bob: -1.6, crouch: 2.8, lean: 0.56, twist: 0.1, drop: 0.6, footL: [-1.8, 5.4, 0], footR: [2, -3.8, 0], handL: [-2.1, 5.3, 8.7], handR: [1.9, 6, 7.9], sword: [0.04, 0.9, -0.42], cloak: [0, -0.6], tails: [-0.2, -0.3, 0.2], tip: [-0.3, -2.6, -1.4] }),
  P({ bob: -0.6, crouch: 1.3, lean: 0.22, twist: 0, drop: 0.2, footL: [-1.7, 3.2, 0], footR: [1.9, -2, 0], handL: [-4, 2, 9.4], handR: [3.4, 4, 9], sword: [0.22, 0.86, -0.46], cloak: [0, 0.8], tails: [-0.4, 0.4, -0.8] }),
];

// the heavy cleave: drawn back behind the right shoulder, coiled with the eyes still on the
// target, then one wide flat sweep across the front to the far side, both hands on the grip
const HEAVY = [
  P({ crouch: 1.3, lean: -0.04, twist: -0.95, look: 0.6, drop: 0.3, twoHand: true, footL: [-2.1, 3.0, 0], footR: [2.4, -3.4, 0], handR: [3.8, -2.4, 13.4], sword: [0.5, -0.8, 0.35], cloak: [-0.6, 0.8], tails: [-0.8, 0.0, -0.6], tip: [-0.5, -1.2, -2.8] }),
  // the coil: shoulders side-on, the blade drawn far back and low behind the body, the weight
  // sunk on a bent back knee, the front leg long, the free hand and the eyes on the target;
  // a glint at the tip so it reads even foreshortened
  P({ crouch: 2.4, lean: -0.12, twist: -1.45, look: 1.15, drop: 0.8, glint: true, footL: [-2.4, 4.6, 0], footR: [2.4, -4.2, 0], handL: [-0.5, 8.0, 13.6], handR: [3.6, -6.8, 11.2], sword: [0.15, -0.96, -0.24], cloak: [-1.4, 1.2], tails: [-0.9, 0.4, -0.5], tip: [-0.1, -1.4, -2.8] }),
  P({ bob: -0.4, crouch: 2.7, lean: 0.46, twist: 0.45, look: -0.25, drop: 0.5, twoHand: true, footL: [-2.2, 6.8, 0], footR: [2.4, -4.6, 0], handR: [-1.2, 7.2, 11.4], sword: [-0.5, 0.86, -0.02], cloak: [1.4, -1.6], tails: [0.6, -0.9, -0.1], tip: [1.4, -2.4, -1.2] }),
  P({ bob: -0.6, crouch: 2.9, lean: 0.42, twist: 0.95, look: -0.5, drop: 0.4, twoHand: true, footL: [-2.2, 6.4, 0], footR: [2.4, -4.2, 0.4], handR: [-2.6, 1.6, 10.8], sword: [-0.9, -0.3, -0.3], cloak: [2.2, 0.2], tails: [1, -0.6, -0.1], tip: [1.8, -1.2, -1.6] }),
  P({ crouch: 1.2, lean: 0.2, twist: 0.5, drop: 0.2, footL: [-1.9, 3.4, 0], footR: [2, -2, 0], handL: [-4.4, 1, 10], handR: [-1.2, 4.4, 9.6], swordTo: [-3.6, 15.4, 0.2], cloak: [0.8, 0.6], tails: [0.4, 0.2, -0.85] }),
];
// the dash cut: low out of the dodge, the blade whipped through to point along the travel
const DASH = [
  P({ bob: -0.6, crouch: 2.2, lean: 0.62, twist: -0.2, drop: 0.3, footL: [-1.6, 3.8, 0.3], footR: [1.6, -7, 2.6], handL: [-3.6, 4.2, 10], handR: [4.3, -2.2, 10.6], sword: [0.45, -0.85, -0.25], cloak: [0, -3.5], tails: [-0.2, -1, 0.3], tip: [-0.4, -2.6, -1.6] }),
  P({ bob: -0.8, crouch: 2.6, lean: 0.88, twist: 0.25, drop: 0.3, footL: [-1.6, 4.6, 0.4], footR: [1.6, -6.8, 2.4], handL: [-4, -1, 9], handR: [2.6, 8.4, 8.6], sword: [0.12, 0.98, -0.08], cloak: [0, -4.4], tails: [-0.1, -1, 0.42], tip: [-0.3, -2.8, -1.2] }),
  P({ bob: -0.6, crouch: 2.8, lean: 0.25, twist: -0.5, drop: 0.2, footL: [-1.9, 6.6, 0.4], footR: [2, -3, 0], handL: [-4.6, 2.4, 10], handR: [5.4, 3.2, 10.2], sword: [0.95, 0.15, -0.25], cloak: [0, 3], tails: [-0.3, 1, -0.1], tip: [-0.4, 1.6, -2.6] }),
  P({ crouch: 1.0, lean: 0.1, twist: -0.2, footL: [-1.9, 2, 0], footR: [2, -1.2, 0], handR: [4.4, 2.4, 12.2], sword: [0.4, -0.2, 0.9], cloak: [0, 1], tails: [-0.5, 0.2, -0.8] }),
];
// struck: thrown back off the facing, arms loose, a foot in the air; then gathering
const HURT = [
  P({ bob: 0.4, crouch: 0.4, lean: -0.38, twist: 0.25, look: -0.2, drop: -0.3, footL: [-2, -1.2, 0], footR: [1.8, 1.6, 1.8], handL: [-5.2, -0.6, 12], handR: [5, -0.4, 11.6], sword: [0.55, -0.4, -0.73], cloak: [0, 2.4], tails: [-0.3, 0.9, -0.3], tip: [-1, 1.4, -2.4] }),
  P({ bob: -0.4, crouch: 2.2, lean: 0.55, twist: -0.1, drop: 0.4, footL: [-2.2, 2.2, 0], footR: [2.2, -2.4, 0], handL: [-3.2, 3.8, 8.4], handR: [4.4, 2.2, 7.6], sword: [0.35, 0.55, -0.76], cloak: [0, -0.6], tails: [-0.4, -0.4, -0.8] }),
];
// the fall: a stagger, down on one knee leaning on the planted sword, then still on the ground
const FALL = [
  P({ crouch: 1.4, lean: -0.25, twist: 0.45, look: -0.3, drop: 0.6, footL: [-0.4, 1.6, 0], footR: [2.6, -1.4, 1.0], handL: [-5.4, 1, 11.4], handR: [5.2, 1.8, 9.6], sword: [0.6, 0.3, -0.75], cloak: [-1, 1.6], tails: [-0.2, 0.6, -0.8], tip: [-1.4, 0.6, -2.6] }),
  P({ crouch: 4.6, lean: 0.3, twist: 0.1, look: -0.1, drop: 0.8, footL: [-2, 4.2, 0], footR: [2, -5, -0.4], handL: [-2.6, 3.6, 9.8], handR: [3.0, 3.6, 17], swordTo: [3.4, 12.5, 0], cloak: [0, 0.4], tails: [-0.5, -0.2, -0.85], tip: [-1, -1, -3] }),
  P({ crouch: 7.2, lean: 1.5, twist: 0.1, drop: 0, footL: [-1.6, -8.5, 0], footR: [1.8, -8, 0.3], handL: [-5, 8, 8.4], handR: [5.2, 9, 8.4], sword: [0.25, 0.97, 0], cloak: [0, -1], tails: [-0.9, -0.4, -0.1], tip: [-0.8, -2, -0.4] }),
];

// the fourth rapid finisher (used by daggers 4-hit chain; clean lunge-rend for all weapons)
const LIGHT4 = [
  P({ crouch: 1.4, lean: 0.12, twist: -0.7, drop: 0.2, footL: [-2.0, 3.6, 0], footR: [2.2, -3.2, 0], handL: [-4.6, 3.2, 11.4], handR: [5.4, -2.4, 12.2], sword: [0.65, -0.68, 0.32], cloak: [-0.8, 0.6], tails: [-0.6, -0.5, -0.6] }),
  P({ bob: -0.6, crouch: 2.2, lean: 0.48, twist: 0.55, drop: 0.4, footL: [-2.0, 6.4, 0], footR: [2.2, -4.6, 0], handL: [-2.6, 6.4, 11.2], handR: [2.0, 7.6, 10.6], sword: [-0.25, 0.96, -0.06], cloak: [1.4, -2.2], tails: [0.3, -0.95, 0.1], tip: [1.2, -2.6, -1.0] }),
  P({ bob: -0.8, crouch: 2.4, lean: 0.4, twist: 0.85, drop: 0.4, footL: [-2.0, 6.0, 0], footR: [2.2, -4.2, 0], handL: [-4.8, 1.8, 10.6], handR: [-2.4, 5.0, 10.8], sword: [-0.82, 0.48, 0.18], cloak: [1.8, 0.4], tails: [0.9, -0.4, -0.2], tip: [1.4, -1.4, -1.6] }),
  P({ crouch: 0.8, lean: 0.14, twist: 0.35, footL: [-1.8, 3.2, 0], footR: [2.0, -2.2, 0], handL: [-4.4, 0.6, 10.2], handR: [-0.8, 3.8, 11.4], sword: [-0.54, 0.32, 0.78], cloak: [0.6, 0.6], tails: [0.5, 0.1, -0.8] }),
];

/**
 * Per-facing corrections: where the projection hides the action from one side, these targets
 * replace the pose's own for those facings. Same hand, same place the blade lands.
 * anim -> frame (or '*', every frame) -> [{ facings, turn?, ...targets }]
 */
const FACING_FIX = {
  // from behind, the overhead cut is lifted and brought down outside the right shoulder, so the
  // blade clears the head on the way up and the body on the way down; the striking shoulder
  // drops, the support knee shows, and the sash is still swinging after the wrist has stopped
  // run and dodge carry the blade low behind the right hip, which the body hides from the
  // south-west: there it is swung a little out from the body
  run: { '*': [{ facings: [7], turn: 20 }] },
  dodge: { 0: [{ facings: [7], sword: [0.4, -0.9, 0.2] }], 3: [{ facings: [7], turn: 35 }] },
  // the cuts, turned a little about the body for the one facing where the body hid the blade
  light1: {
    0: [{ facings: [7], handR: [6.43, -1.28, 12.4], sword: [0.89, -0.34, 0.3] }],
    1: [{ facings: [4], handR: [-1.5, 9.2, 13], sword: [-0.56, 0.82, -0.12] }, { facings: [3], handR: [1.5, 6.7, 11], sword: [-0.44, 0.9, 0.02] }],
    3: [{ facings: [3], handR: [-2.0, 3.0, 11.1], sword: [-0.7, -0.05, 0.72] }],
  },
  light2: {
    0: [{ facings: [2], handR: [-1.89, 3.53, 12], sword: [-0.93, 0.04, 0.34] }],
    1: [{ facings: [5], handR: [0.2, 6.2, 11], sword: [0.3, 0.91, 0.27] }],
    2: [{ facings: [6], handR: [6.52, 0.27, 10], sword: [0.89, -0.26, 0.2] }],
  },
  light4: {
    0: [{ facings: [7], handR: [6.2, -1.0, 12.2], sword: [0.86, -0.38, 0.32] }],
    1: [{ facings: [4], handR: [4.2, 8.2, 11.8], sword: [-0.15, 0.98, 0.1] }],
    2: [{ facings: [3], handR: [-2.8, 4.6, 11.2], sword: [-0.88, 0.36, 0.28] }],
    3: [{ facings: [3], handR: [-1.8, 3.2, 11.2], sword: [-0.68, 0.04, 0.74] }],
  },
  // the new verbs, where the body hides the blade from one side
  heavy: {
    0: [{ facings: [7], handR: [3.66, 0.48, 12.6], sword: [0.8, -0.45, 0.4] }],
    2: [{ facings: [3], handR: [-1.2, 8.2, 11.4], sword: [-0.42, 0.9, 0.12] }, { facings: [4], handR: [-1.2, 9.2, 14.4], sword: [-0.6, 0.77, -0.23] }],
    4: [{ facings: [4], handR: [0.6, 4.4, 9.8], swordTo: [4, 15, 0.2] }],
  },
  dash: {
    0: [{ facings: [7], sword: [0.45, -0.85, -0.1] }],
    1: [{ facings: [4], handR: [5.6, 9.4, 7.6], sword: [-0.08, 0.99, 0.12] }],
    2: [{ facings: [6], handR: [4.39, 4.49, 10.2], sword: [0.88, 0.39, -0.25] }],
  },
  hurt: {
    0: [{ facings: [6], handR: [4.85, -1.26, 11.6], sword: [0.47, -0.49, -0.73] }, { facings: [7], handR: [5.02, 0.04, 11.6], sword: [0.58, -0.35, -0.73] }],
    1: [{ facings: [5], handR: [1.96, 4.51, 7.6], sword: [-0.09, 0.65, -0.76] }],
  },
  fall: {
    0: [{ facings: [6], handR: [5.02, 2.25, 9.6], sword: [0.57, 0.35, -0.75] }],
    1: [{ facings: [4, 5], handR: [4.8, 1.6, 16.4], swordTo: [11, 3, 0] }],
    2: [{ facings: [5], handR: [5.96, 8.51, 8.4], sword: [0.33, 0.94, 0] }],
  },
  light3: {
    1: [{ facings: [3, 4], twist: -0.24, handR: [6, 0.2, 19.2], handL: [2.9, 0.5, 17.5], sword: [-0.2, -0.31, 0.93] }],
    2: [{ facings: [3, 4], twist: 0.26, lean: 0.72, drop: 0.9, handR: [6.6, 4.4, 11.8], handL: [1.2, 3.6, 13.2], sword: [0.25, 0.96, 0.12], footL: [-3.1, 5.6, 0], footR: [2.8, -3.8, 0], tails: [-0.5, -0.9, 0.3] }],
    3: [{ facings: [3, 4], twist: 0.31, lean: 0.67, drop: 0.9, handR: [6.3, 4.6, 9.8], handL: [1.6, 3.4, 11.7], sword: [0.58, 0.62, -0.62], footL: [-3.1, 5.6, 0], footR: [2.8, -3.8, 0], tails: [-0.9, -0.2, 0.1] }],
  },
};

export const ANIMS = {
  idle: { frames: 4, pose: idlePose },
  run: { frames: 8, pose: runPose },
  dodge: { frames: DODGE.length, pose: (f) => DODGE[f] },
  light1: { frames: LIGHT1.length, pose: (f) => LIGHT1[f] },
  light2: { frames: LIGHT2.length, pose: (f) => LIGHT2[f] },
  light3: { frames: LIGHT3.length, pose: (f) => LIGHT3[f] },
  light4: { frames: LIGHT4.length, pose: (f) => LIGHT4[f] },
  gesture: { frames: GESTURE.length, pose: (f) => GESTURE[f] },
  heavy: { frames: HEAVY.length, pose: (f) => HEAVY[f] },
  dash: { frames: DASH.length, pose: (f) => DASH[f] },
  hurt: { frames: HURT.length, pose: (f) => HURT[f] },
  fall: { frames: FALL.length, pose: (f) => FALL[f] },
};
/**
 * @param {string} anim @param {number} frame @param {number} [facing] with a facing, that
 *   facing's correction (if any) is applied
 * @param {string} [stride] 'side': the front and back views run on the side view's legs, not their own stride (STRIDE)
 * @returns {Pose}
 */
export function poseFor(anim, frame, facing, stride) {
  const a = ANIMS[anim] ?? ANIMS.idle, k = ((frame % a.frames) + a.frames) % a.frames;
  let pose = a.pose(k);
  if (facing !== undefined) {
    const f = ((Math.round(facing) % 8) + 8) % 8;
    if (anim === 'run' && stride !== 'side' && (f === 0 || f === 4)) pose = { ...pose, ...strideFeet(f === 0 ? 'front' : 'back', k) };
    for (const fix of [...(FACING_FIX[anim]?.['*'] ?? []), ...(FACING_FIX[anim]?.[k] ?? [])]) {
      if (!fix.facings.includes(f)) continue;
      const { facings, turn, ...o } = fix;
      pose = { ...pose, ...o };
      // `turn`: the sword hand and blade swung that many degrees about the body, toward the viewer
      if (turn) { const a = (turn * Math.PI) / 180, rz = (q) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]]; pose.handR = rz(pose.handR); pose.sword = rz(pose.sword); }
    }
    // the front view's run: a pixel lower on each contact, so the stride lands
    if (anim === 'run' && (f === 0 || f === 4) && k % 4 === 0) pose = { ...pose, bob: pose.bob - 1 };
  }
  return pose;
}

/** the run drawings on which a foot comes down, for a facing: where the footfall is heard */
export function runContacts(facing, stride) {
  const out = [];
  for (let k = 0; k < 8; k++) {
    const now = poseFor('run', k, facing, stride), was = poseFor('run', (k + 7) % 8, facing, stride);
    if ((now.footR[2] < PLANTED && was.footR[2] >= PLANTED) || (now.footL[2] < PLANTED && was.footL[2] >= PLANTED)) out.push(k);
  }
  return out;
}

// ---- the figure -----------------------------------------------------------------------------
// Value plan, top to bottom: the hood is the brightest thing on the figure (the beacon), the
// face inside it two full steps darker with one cheek catching light, the cape a step down
// from the hood, the tunic dark, the sash knot the one saturated note.
const C = {
  hood: R('bone', 5), hoodHi: R('bone', 6), hoodFar: R('ash', 3), hoodRim: R('bone', 3), collar: R('bone', 0),
  cape: R('bone', 2), capeHi: R('bone', 3), sleeve: R('bone', 2), sleeveLo: R('bone', 1),
  skin: R('ash', 4), face: R('ash', 2), faceLo: R('ash', 1), cheek: R('ash', 3), cheekWarm: R('bone', 3), eye: R('indigo', 0),
  // the nearer leg a step lighter than before, so a stride reads against its own shadow
  thigh: R('indigo', 4), shin: R('indigo', 3), farLeg: R('indigo', 1), wrap: R('bone', 3), wrapLo: R('bone', 2), farWrap: R('bone', 1), sole: R('umber', 1),
  tunic: R('indigo', 3), tunicLo: R('indigo', 2), belt: R('turq', 2),
  sash: R('turq', 4), sashHi: R('turq', 5), sashTip: R('turq', 6),
  blade: R('obsidian', 3), bladeHi: R('obsidian', 6), guard: R('turq', 3), grip: R('indigo', 1),
  // weapon materials: charred ocotl pine ash-staff & knapped black itztli twin obsidian blades
  staffWood: R('silt', 3), staffDark: R('silt', 1), staffWrap: R('bone', 5), staffEmber: R('ember', 6), staffTip: R('ember', 8),
  daggerCore: R('obsidian', 1), daggerEdge: R('obsidian', 6), daggerGrip: R('turq', 4),
  line: R('umber', 0), shadow: R('silt', 0),
};
/** emissive (0..255) on the hood's outline: above the light pass's rim cut-off (0.3), so no rim */
const HOOD_LINE_E = 82;
/** how far (radians) the face turns toward the viewer under the cowl when the figure is seen side-on */
const FACE_TURN = 0.6;
/** the turned face: how high the opening reaches, and the cheek's patch (across from, across to, up from, up to) */
const OPEN_TOP = 1.9, CHEEK = [1.25, 2.1, -1.1, 0.6];
/** where the hood's light comes from: the viewer's upper left */
const HOOD_KEY = V.unit([-0.55, 0.45, 0.7]);
const rampIndex = new Map();
for (const r of Object.values(RAMPS)) r.forEach((c, i) => rampIndex.set(c, [r, i]));
const darker = (c) => { const k = rampIndex.get(c); return k ? k[0][Math.max(0, k[1] - 1)] : c; };

/** the hero's solids for a pose and facing, plus the points the inked strokes and accents need */
/**
 * @param {Pose} pose @param {number} facing
 * @param {'inside' | 'front'} [face] how the side-on face is painted (D-45). 'inside', the default:
 *   one patch of shadow under the dome with the cheek inside it. 'front': the cheek at the front of
 *   the opening, warm, the eye before it and the shadow behind; kept so the two can be compared in play.
 */
export function buildFigure(pose, facing, face = 'inside', weapon = 'sword') {
  const fr = frameFor(facing), w = fr.w;
  const lift = pose.bob - pose.crouch;
  // upper body: tipped forward about the hips, turned by the twist
  const up = (p) => { const q = rot(p, pose.twist), dz = q[2] - HIP; return [q[0], q[1] + dz * Math.sin(pose.lean), HIP + lift + dz * Math.cos(pose.lean)]; };
  const hand = (p) => [p[0], p[1], p[2] + lift];
  const solids = [];
  const cap = (part, a, b, r, paint) => solids.push({ kind: 'capsule', part, a: w(a), b: w(b), r, paint });
  const ell = (part, c, r, paint) => solids.push({ kind: 'ellipsoid', part, c: w(c), ax: [fr.R, fr.F, [0, 0, 1]], r, paint });

  // legs and feet. The leg farther from the viewer is drawn a step darker, so the two never
  // merge into one mass as they pass; seen from straight in front or behind, the far one is
  // the one whose foot is farther away.
  const sideNear = fr.R[1];    // + when the figure's right side is toward the viewer
  const footY = (f) => w(f)[1];
  for (const [side, foot, other] of [[-1, pose.footL, pose.footR], [1, pose.footR, pose.footL]]) {
    const far = side * sideNear < -0.3 || (Math.abs(sideNear) <= 0.3 && footY(foot) < footY(other) - 1.5);
    const hip = [side * 1.5, 0, HIP + lift * 0.85], ankle = [foot[0], foot[1], foot[2] + 1.3];
    const knee = elbow(hip, ankle, THIGH, SHIN, [0, 1, 0.25]);
    const name = side < 0 ? 'legL' : 'legR';
    cap(name, hip, knee, 1.45, () => ({ c: far ? C.farLeg : C.thigh }));
    cap(name, knee, ankle, 1.35, (h) => ({ c: h.p[2] < 3.6 ? (far ? C.farWrap : C.wrap) : far ? C.farLeg : C.shin }));
    // the boot: a dark sole under a pale wrap
    ell(name, [foot[0], foot[1] + (pose.toe ?? 0.9), foot[2] + 1], [1.5, 2.3, 1.15], (h) => ({ c: h.p[2] < foot[2] + 0.55 || h.n[2] < -0.35 ? C.sole : far ? C.farWrap : h.n[2] > 0.5 ? C.wrap : C.wrapLo }));
  }

  const zTop = SHOULDER + lift + 0.9, tw = [Math.cos(pose.twist), Math.sin(pose.twist)];
  const tR = [fr.R[0] * tw[0] + fr.F[0] * tw[1], fr.R[1] * tw[0] + fr.F[1] * tw[1], 0], tF = [fr.F[0] * tw[0] - fr.R[0] * tw[1], fr.F[1] * tw[0] - fr.R[1] * tw[1], 0];
  const toWorld = (o) => [fr.R[0] * o[0] + fr.F[0] * o[1], fr.R[1] * o[0] + fr.F[1] * o[1]];
  const leanAt = (z) => (z - HIP - lift) * Math.sin(pose.lean);
  // the tunic: waist to mid-thigh, its hem lagging behind the hips; a muted belt, no trim
  const zWaist = HIP + lift + 5.4, zSkirt = HIP + lift - 2.6;
  const skirtK = (z) => Math.max(0, Math.min(1, (zWaist - z) / (zWaist - zSkirt)));
  const mB = (z) => 2.2 + skirtK(z) * 1.0;
  // near horizontal (a dash, a fall) the stacked slices no longer describe a body: the torso is
  // then two ellipsoids laid along the spine
  const flat = pose.lean > 0.8;
  if (flat) {
    const spine = w(rot([0, Math.sin(pose.lean), Math.cos(pose.lean)], pose.twist)), across = w(rot([1, 0, 0], pose.twist)), front = V.cross(spine, across);
    const hipC = up([0, 0, HIP]);
    const along = (h) => V.dot(V.sub(h.p, w(hipC)), spine);
    solids.push({ kind: 'ellipsoid', part: 'tunic', c: w(up([0, 0, HIP + 1.2])), ax: [across, front, spine], r: [3.5, 2.8, 4.6], paint: (h) => { const a = along(h); return { c: a > 1.5 && a < 2.5 ? C.belt : a < -1.6 ? C.tunicLo : C.tunic }; } });
    solids.push({ kind: 'ellipsoid', part: 'cape', c: w(up([0, -0.3, SHOULDER - 1.4])), ax: [across, front, spine], r: [5.0, 3.8, 3.0], paint: (h) => ({ c: h.n[2] > 0.55 ? C.capeHi : C.cape }) });
  }
  if (!flat) solids.push({
    kind: 'loft', part: 'tunic', c: [0, 0], R: tR, F: tF, z0: zSkirt, z1: zWaist,
    a: (z) => 2.7 + skirtK(z) * 1.2, b: mB,
    off: (z) => toWorld([pose.cloak[0] * 0.7 * skirtK(z) ** 2, leanAt(z) + pose.cloak[1] * 0.7 * skirtK(z) ** 2]),
    paint: (h) => {
      const d = zWaist - h.z;
      if (d > 3.1 && d < 4.1) return { c: C.belt };
      return { c: d > 4.4 ? C.tunicLo : C.tunic };
    },
  });
  // the shoulder cape: a step darker than the hood, with a dark collar where the hood sits in it
  const zCape = zTop - 4.6, capeK = (z) => Math.max(0, Math.min(1, (zTop - z) / 4.6));
  if (!flat) solids.push({
    kind: 'loft', part: 'cape', c: [0, 0], R: tR, F: tF, z0: zCape, z1: zTop,
    a: (z) => 3.5 + capeK(z) * 1.7, b: (z) => 2.7 + capeK(z) * 1.5,
    off: (z) => toWorld([pose.cloak[0] * capeK(z) ** 2, leanAt(z) + pose.cloak[1] * capeK(z) ** 2]),
    paint: (h) => ({ c: h.top ? (Math.hypot(h.r, h.f) < 3 ? C.collar : C.capeHi) : zTop - h.z < 0.9 ? C.capeHi : C.cape }),
  });
  // and one long fall of it down the left of the back, so no two back facings share an outline
  const fall = (k) => up([-2.5 - k * 0.5 + pose.cloak[0] * (0.2 + k * 0.4), -2.0 - k * 0.5 + pose.cloak[1] * (0.2 + k * 0.4), SHOULDER - 1.4 - k * 3.6]);
  cap('cape', fall(0), fall(1), 1.5, () => ({ c: C.cape }));
  cap('cape', fall(1), fall(1.45), 1.0, () => ({ c: C.sleeveLo }));

  // arms. A hand posed out of reach is pulled back along the line to its shoulder, so the
  // forearm never stretches; `arms` reports the posed distance for the checks.
  const sh = (side) => up([side * 3.6, 0, SHOULDER - 0.4 - side * pose.drop]);
  const reachFor = (s0, target) => { const d = V.sub(target, s0), l = V.len(d), r = ARM - 0.02; return { want: l, at: l > r ? V.add(s0, V.mul(d, r / l)) : target }; };
  const Rr = reachFor(sh(1), hand(pose.handR));
  // the sword's direction: given, or toward a point the tip must reach (`swordTo`, ground frame)
  const dir = pose.swordTo ? V.unit(V.sub(pose.swordTo, Rr.at)) : V.unit(pose.sword);
  // a two-handed grip puts the left hand on the grip just below the right
  const L = reachFor(sh(-1), pose.twoHand ? V.sub(Rr.at, V.mul(dir, 1.6)) : hand(pose.handL));
  const arms = { left: { shoulder: sh(-1), want: L.want, hand: L.at }, right: { shoulder: sh(1), want: Rr.want, hand: Rr.at } };
  const hL = L.at, hR = Rr.at;
  for (const [side, hnd, name] of [[-1, hL, 'armL'], [1, hR, 'armR']]) {
    const s0 = sh(side), el = elbow(s0, hnd, UPPER, FORE, [side * 0.7, -0.6, -0.5]);
    cap(name, s0, el, 1.25, () => ({ c: C.sleeve }));
    cap(name, el, hnd, 1.1, () => ({ c: C.sleeveLo }));
    ell(name, hnd, [1.25, 1.25, 1.25], () => ({ c: C.skin }));
  }

  // head and hood: one compact cowl, about six pixels across in every facing. The face is a
  // dark recess on the front edge with one cheek catching light inside it; the hood is shaded
  // in three planes (lit toward the viewer's upper left, a mid, and a cool shadow side two
  // steps down); the cowl comes to a point at the back that hangs, or trails in a run.
  // (`level`: the head is placed and turned as if the shoulders were square; the cowl's point
  // below still swings with them, a beat behind)
  const headTwist = pose.level ? 0 : pose.twist;
  const upHead = (p) => { const q = rot(p, headTwist), dz = q[2] - HIP; return [q[0], q[1] + dz * Math.sin(pose.lean), HIP + lift + dz * Math.cos(pose.lean)]; };
  let hc = upHead([0, 1.0, HEAD - 0.2]); const cheekSide = sideNear > 0.15 ? 1 : -1;
  // whole pixels only: the head sits on the pixel grid exactly as it does standing at rest, so
  // every level drawing of a facing shows the same head, moved and never reshaped
  let nudge = [0, 0, 0];
  if (pose.level) {
    const on = (p) => { const q = w(p); return [q[0], q[1] * KY - q[2]]; };
    const rest = on([0, 1.0 + (HEAD - 0.2 - HIP) * Math.sin(STAND.lean), HIP + (HEAD - 0.2 - HIP) * Math.cos(STAND.lean)]), at = on(hc);
    const snap = (v, r) => Math.round(v - r) + r;
    nudge = fr.l([snap(at[0], rest[0]) - at[0], 0, -(snap(at[1], rest[1]) - at[1])]);
    hc = V.add(hc, nudge);
  }
  const hoodTone = (n) => { const d = V.dot(n, HOOD_KEY); return d > 0.66 ? C.hoodHi : d > 0.32 ? C.hood : C.hoodFar; };
  // where the face points: with the shoulders, plus `look` when the head stays on the target
  // seen side-on, the face is turned a little toward the viewer under the cowl: in a strict
  // profile the opening is a sliver on the leading edge and the pale crown runs straight into
  // the shoulder; turned, it is a dark opening with a cheek in it, and it says where the
  // traveller looks without the sword's help. The cowl itself does not turn.
  const toViewer = Math.abs(sideNear) > 0.9 ? -Math.sign(sideNear) * (pose.faceTurn ?? FACE_TURN) : 0;
  const faceYaw = headTwist * 0.6 + (pose.look ?? 0) + toViewer, headYaw = pose.twist + (pose.look ?? 0);
  ell('head', hc, [HEAD_R, HEAD_R * 0.97, HEAD_R], (h) => {
    const l = fr.l(V.sub(h.p, w(hc)));
    const lt = rot(l, -faceYaw);
    // turned to the viewer the opening is taller (the shadow starts right under the pale dome, with
    // no rim between them) and the cheek sits inside it, shadow on every side, a step darker than
    // the cheek of the front views: that tone is also the hood's shadow side, and in the dark it
    // comes out as light as the dome, so a cheek in it would read as a piece of hood
    const cs = lt[0] * cheekSide, inside = toViewer !== 0 && face !== 'front', front = toViewer !== 0 && face === 'front';
    if (lt[1] > 1.0 && lt[2] < (inside ? OPEN_TOP : 1.15) && lt[2] > -2.4 && Math.abs(lt[0]) < 2.7) {
      if (inside ? cs > CHEEK[0] && cs < CHEEK[1] && lt[2] > CHEEK[2] && lt[2] < CHEEK[3] : lt[1] > 2.05 && lt[2] > -1.35 && lt[2] < 0.35 && cs > 0.1 && cs < 1.7) return { c: inside ? C.face : front ? C.cheekWarm : C.cheek };
      return { c: C.faceLo };                                              // the recess
    }
    // the opening's rim ('front': only the brow over it; a rim behind the opening is a strip mid-head)
    if (lt[1] > 0.55 && lt[2] < 1.8 && !(front && lt[2] < 1.15 && cs > 0)) return { c: C.hoodRim };
    if (lt[2] < -2.15) return { c: C.hoodRim };                           // and the hood's underside, over the collar
    return { c: hoodTone(h.n) };
  });
  // the brow and nose: a small plane that stands one pixel proud of the face in profile
  ell('head', V.add(hc, rot([0, HEAD_R * 0.9, -0.2], faceYaw)), [0.5, 0.8, 0.6], () => ({ c: C.faceLo }));
  // the cowl's point: off the back of the crown, down and a little left, then hanging (or
  // trailing behind a run) a beat behind the head
  const cw0 = V.add(upHead([-1.9, -HEAD_R * 0.5, HEAD - 0.2]), nudge), cw1 = V.add(cw0, rot([-1.6, -0.9, -1.5], headYaw));
  const cw2 = V.add(cw1, rot([-0.3 + pose.tip[0] * 0.25, -0.5 + pose.tip[1] * 0.35, -0.6 + pose.tip[2] * 0.45], pose.twist));
  // a step down from the dome, so it reads as its own fold even where it hangs in front of it
  cap('hood', cw0, cw1, 0.95, () => ({ c: C.hoodFar }));
  cap('hood', cw1, cw2, 0.65, () => ({ c: C.hoodFar }));

  // the sash: a muted belt, and one bright knot at the left hip with two tails. The short tail
  // lies over the tunic; the long one streams and breaks the silhouette.
  const zBelt = zWaist - 3.6;
  const knot = up([-3.0, -1.0, HIP + (zBelt - HIP - lift)]);
  ell('knot', knot, [0.95, 0.95, 0.85], (h) => ({ c: h.n[2] > 0.45 ? C.sashTip : C.sashHi, e: 0.08 }));
  const td = V.unit(pose.tails), lag = [pose.cloak[0] * 0.3, pose.cloak[1] * 0.3];
  const short = [V.add(knot, [-0.5, -0.3, -0.6]), V.add(knot, [-0.75 + lag[0] * 0.5, -0.4 + lag[1] * 0.5, -2.4])];
  const long = [V.add(knot, [-0.3, -0.6, -0.3])];
  // five short segments, each turned a little further than the last, so the turquoise sash
  // streams clearly in the wind and defines the hero's silhouette from behind
  for (let k = 1; k <= 5; k++) {
    const prev = long[k - 1], droop = td[2] > -0.5 ? -0.07 * k * k : 0, n = 1.75, d = rot(td, -0.22 * (k - 1));
    long.push([prev[0] + d[0] * n + lag[0] * 0.25, prev[1] + d[1] * n + lag[1] * 0.25, Math.max(1.1, prev[2] + d[2] * n + droop - 0.1 * (k - 1))]);
  }
  const tails = { short: short.map(w), long: long.map(w) };

  // weapon geometry: 'sword' (Wayfarer's Blade), 'staff' (Ocotl Ash-Staff), or 'daggers' (Itztli Twin Blades)
  const wd = w(dir), wh = w(hR), whL = w(hL);
  let bladeSeg, bladeL = null;
  if (weapon === 'staff') {
    // Long 22-unit charred ocotl stave extending both behind and far ahead of the grip, with cotton binding
    const sDir = V.unit([dir[0] * 0.9 - 0.15, dir[1], dir[2] * 0.85 + 0.12]);
    const swd = w(sDir);
    cap('hilt', V.add(hR, V.mul(sDir, -2.0)), V.add(hR, V.mul(sDir, 2.2)), 0.85, () => ({ c: C.staffWrap }));
    bladeSeg = [V.add(wh, V.mul(swd, -8.5)), V.add(wh, V.mul(swd, 15.5))];
  } else if (weapon === 'daggers') {
    // Paired compact black obsidian blades: right hand forward/angled, left hand mirrored guard blade
    const dDirL = V.unit([-dir[0] * 0.75 - 0.35, dir[1] * 0.65 + 0.45, dir[2] * 0.55 - 0.18]);
    const wdL = w(dDirL);
    cap('hilt', V.add(hR, V.mul(dir, -1.2)), V.add(hR, V.mul(dir, 0.8)), 0.72, () => ({ c: C.daggerGrip }));
    cap('hilt', V.add(hL, V.mul(dDirL, -1.2)), V.add(hL, V.mul(dDirL, 0.8)), 0.72, () => ({ c: C.daggerGrip }));
    bladeSeg = [V.add(wh, V.mul(wd, 1.1)), V.add(wh, V.mul(wd, 9.6))];
    bladeL = [V.add(whL, V.mul(wdL, 1.1)), V.add(whL, V.mul(wdL, 9.2))];
  } else {
    // Default 'sword': Wayfarer's Blade (hilt & guard solids, steel blade inked)
    let thin = V.cross(wd, [0, 0, 1]); if (V.len(thin) < 0.2) thin = V.cross(wd, [1, 0, 0]); thin = V.unit(thin);
    const wide = V.unit(V.cross(thin, wd));
    solids.push({ kind: 'box', part: 'hilt', c: V.add(wh, V.mul(wd, 1.3)), ax: [wd, wide, thin], h: [0.6, 2.2, 0.9], paint: () => ({ c: C.guard }) });
    cap('hilt', V.add(hR, V.mul(dir, -1.4)), V.add(hR, V.mul(dir, 1)), 0.75, () => ({ c: C.grip }));
    bladeSeg = [V.add(wh, V.mul(wd, 1.9)), V.add(wh, V.mul(wd, 1.9 + BLADE))];
  }

  return {
    solids, fr, tails, arms,
    blade: bladeSeg,
    bladeL,
    eyes: [-1.1, 1.1].map((r) => w(V.add(hc, rot([r, HEAD_R * 0.92, -0.4], faceYaw)))),
  };
}

const BLADE_MIN = 7;
/** where the blade's hilt end and tip land in the hero's buffer, as the bake inks them */
export function bladeScreen(pose, facing, weapon = 'sword') {
  return strokeScreen(buildFigure(pose, facing, 'inside', weapon).blade, HERO.ox, HERO.oy, weapon === 'daggers' ? 5 : BLADE_MIN);
}

/**
 * The cluster pass a pixel artist makes after the cleanup: inside the figure, a pixel whose
 * colour matches none of its four neighbours takes the commonest of theirs (the blade and the
 * sash are lines and keep their own pixels); then every patch of one colour on one part gets
 * one normal, its average, so the room's light falls on it as a plane, not as speckle.
 * @param {PixelBuf} buf @param {ReturnType<typeof castFigure>} cast @param {number[][]} [keep] pixels left alone (the eyes)
 */
function tidy(buf, cast, keep = []) {
  const { w, h } = buf, part = cast.part;
  const skip = new Set(['blade', 'tail', 'knot'].map((n) => cast.names.indexOf(n)).filter((i) => i >= 0));
  const col = (i) => (buf.color[i * 4 + 3] ? (buf.color[i * 4] << 16) | (buf.color[i * 4 + 1] << 8) | buf.color[i * 4 + 2] : -1);
  const kept = new Set(keep.map(([x, y]) => y * w + x));
  for (let pass = 0; pass < 4; pass++) {
    let fixed = 0;   // in place, so two strays side by side do not just swap colours
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, c = col(i);
      if (c < 0 || skip.has(part[i]) || kept.has(i)) continue;
      const nb = [i - 1, i + 1, i - w, i + w];
      if (nb.some((j) => col(j) < 0) || nb.some((j) => col(j) === c)) continue;
      const count = new Map();
      for (const j of nb) if (!skip.has(part[j])) count.set(col(j), (count.get(col(j)) ?? 0) + 1 + (part[j] === part[i] ? 0.5 : 0));
      // hemmed in by the blade or the sash: join an orthogonal neighbour so no 4-isolated pixel remains
      if (!count.size) for (const j of nb) count.set(col(j), (count.get(col(j)) ?? 0) + 1);
      buf.tint(x, y, [...count.entries()].sort((a, b) => b[1] - a[1])[0][0]); fixed++;
    }
    if (!fixed) break;
  }
  // one normal per patch
  const seen = new Uint8Array(w * h);
  for (let s0 = 0; s0 < w * h; s0++) {
    if (seen[s0] || col(s0) < 0 || part[s0] < 0 || skip.has(part[s0]) || !buf.nlock[s0]) continue;
    const c = col(s0), p = part[s0], stack = [s0], cells = [];
    seen[s0] = 1;
    while (stack.length) {
      const i = stack.pop(); cells.push(i);
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && part[j] === p && col(j) === c && buf.nlock[j]) { seen[j] = 1; stack.push(j); }
    }
    let nx = 0, ny = 0;
    for (const i of cells) { nx += buf.data[i * 4 + 2]; ny += buf.data[i * 4 + 3]; }
    nx = Math.round(nx / cells.length); ny = Math.round(ny / cells.length);
    for (const i of cells) { buf.data[i * 4 + 2] = nx; buf.data[i * 4 + 3] = ny; }
  }
}

/**
 * Seen from behind and to the right (the figure heading north-west), the hood sits straight on
 * the trailing shoulder and the two read as one pale shape. A pixel artist takes one pixel out
 * of the shoulder where it meets the hood: the shoulder's top row stops one pixel short, and a
 * pixel of ground shows in the corner between them. Done on the cast, before the outline is
 * drawn, so the line goes round the notch. Only where the shoulder ends within two pixels of
 * the hood's edge; a longer run is an arm passing, and is left alone.
 * @param {ReturnType<typeof castFigure>} cast @returns {number[] | null} the pixel taken out
 */
export function shoulderNotch(cast) {
  const { buf, part } = cast, w = buf.w, head = cast.names.indexOf('head');
  let xr = -1, yb = -1;
  for (let i = 0; i < part.length; i++) if (part[i] === head) { const x = i % w, y = (i / w) | 0; if (x > xr || (x === xr && y > yb)) { xr = x; yb = y; } }
  if (xr < 0) return null;
  const y = yb + 1, x = xr + 2, i = y * w + x;
  // the shoulder's top row under the hood's trailing edge: covered at xr + 1, ending at xr + 2 or xr + 3, nothing above it
  if (!buf.covered(x, y) || !buf.covered(x - 1, y) || buf.covered(x, y - 1) || buf.covered(x + 2, y) || part[i] === head) return null;
  for (let k = x; k <= x + 1; k++) if (buf.covered(k, y) && !buf.covered(k, y - 1) && k > x) return null;   // two pixels past the edge: leave it
  buf.clear(x, y); part[i] = -1;
  return [x, y];
}

/** bake one frame: cast, ink, clean up, then the accents a pixel artist would place by hand */
export function bakeHero(p) { return bakeHeroDetail(p).buf; }

/**
 * The bake, with what the checks measure: the cast (which part owns each pixel) and the figure.
 * p.pose overrides the animation's pose; p.noSword leaves the sword out (for the facing read);
 * p.noNotch leaves the north-west shoulder whole (the checks' control); p.face: 'front' paints the
 * side-on face the other way (see buildFigure); p.stride: 'side' runs the front and back views on
 * the side view's legs (see STRIDE).
 */
export function bakeHeroDetail(p) {
  const weapon = p.weapon ?? 'sword';
  const pose = p.pose ?? poseFor(p.anim, p.frame, p.facing, p.stride);
  const fig = buildFigure(pose, p.facing, p.face, weapon);
  if (p.noSword) fig.solids = fig.solids.filter((s) => s.part !== 'hilt');
  const cast = castFigure(HERO.w, HERO.h, HERO.ox, HERO.oy, fig.solids, fig.fr);
  // ink: the short tail darker and lying on the cloth, the long one bright to a glowing tip
  inkStroke(cast, fig.tails.short, { name: 'tail', width: 2, taper: 0.5, paint: (u) => ({ c: u > 0.6 ? C.sashHi : C.sash, e: 0.04 }) });
  // the long tail: two pixels wide from the knot, one at the end, its tip a step darker
  inkStroke(cast, fig.tails.long, { name: 'tail', width: 2, taper: 0.72, paint: (u) => ({ c: u > 0.8 ? C.sash : C.sashHi, e: 0.06 }) });
  // weapon inking: sword (steel & bright edge), staff (charred ocotl pine + cotton wrap + glowing ember tip), daggers (paired knapped obsidian)
  if (!p.noSword) {
    if (weapon === 'staff') {
      inkStroke(cast, fig.blade, {
        name: 'blade', width: 2, taper: 0.96, minLen: 12,
        paint: (u, second) => {
          if (u > 0.86) return { c: second ? C.staffEmber : C.staffTip, e: 0.9, n: [0, 0.2] };
          if (u > 0.30 && u < 0.44) return { c: second ? C.wrapLo : C.staffWrap, e: 0.18, n: [0, 0.35] };
          return { c: second ? C.staffDark : C.staffWood, e: 0.1, n: [0, 0.3] };
        },
      });
    } else if (weapon === 'daggers') {
      const paintDagger = (u, second, over) => (second
        ? { c: over ? C.line : C.daggerCore, s: 0.5, g: 0.95, n: [0, 0.3] }
        : { c: u > 0.72 ? C.daggerEdge : C.blade, e: u > 0.72 ? 0.55 : 0.22, s: 1, g: 0.95, n: [0, 0.3] });
      inkStroke(cast, fig.blade, { name: 'blade', width: 2, taper: 0.72, minLen: 5, paint: paintDagger });
      if (fig.bladeL) inkStroke(cast, fig.bladeL, { name: 'blade', width: 2, taper: 0.72, minLen: 5, paint: paintDagger });
    } else {
      inkStroke(cast, fig.blade, { name: 'blade', width: 2, taper: 0.86, minLen: BLADE_MIN, paint: (u, second, over) => (second ? { c: over ? C.line : C.blade, s: 0.2, g: 0.9, n: [0, 0.3] } : { c: C.bladeHi, e: 0.38, s: 1, g: 0.9, n: [0, 0.3] }) });
    }
  }
  if (!p.noNotch && pose.level && ((Math.round(p.facing ?? 0) % 8) + 8) % 8 === 5) shoulderNotch(cast);
  const buf = cleanup(cast, { darker, darkest: () => C.line, bare: ['blade'] });
  // the hood's outline stays dark in front of a fire: the light pass warms the edge of a thing
  // that faces a light (its rim), which would melt the pale hood into a bright brazier behind
  // it, so the line around the head carries just enough light of its own to be left alone
  const heads = new Set(['head', 'hood'].map((n) => cast.names.indexOf(n)).filter((i) => i >= 0));
  for (let y = 1; y < buf.h - 1; y++) for (let x = 1; x < buf.w - 1; x++) {
    const i = y * buf.w + x;
    if (!buf.color[i * 4 + 3] || cast.part[i] >= 0) continue;
    if ([i - 1, i + 1, i - buf.w, i + buf.w].some((j) => heads.has(cast.part[j]))) buf.data[i * 4 + 1] = Math.max(buf.data[i * 4 + 1], HOOD_LINE_E);
  }
  // the glint: four pixels in a small cross-armed L at the blade's tip, lit by themselves
  if (pose.glint && !p.noSword) {
    const tip = strokeScreen(fig.blade, HERO.ox, HERO.oy, BLADE_MIN)[1], tx = Math.floor(tip[0]), ty = Math.floor(tip[1]), id = cast.names.indexOf('blade');
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1]]) if (buf.inside(tx + dx, ty + dy)) { buf.put(tx + dx, ty + dy, { c: C.bladeHi, h: Math.max(0, fig.blade[1][2]), e: 0.9, n: [0, 0] }); cast.part[(ty + dy) * buf.w + tx + dx] = id; }
  }
  // eyes: only where the face really shows; one pixel each, the darkest thing on the head
  const eyes = [];
  for (const e of fig.eyes) {
    const x = Math.floor(HERO.ox + e[0]), y = Math.floor(HERO.oy + e[1] * KY - e[2]);
    const q = buf.get(x, y);
    if (q && q.c === C.faceLo) { buf.tint(x, y, C.eye); eyes.push([x, y]); }
  }
  // the hero is never lost in dark corners (without stamping a disc on the ground, D-42):
  // a calibrated brightness floor on the figure's own pixels (brighter on hood/sash/cape)
  const brightParts = new Set(['head', 'hood', 'knot', 'tail', 'cape'].map((n) => cast.names.indexOf(n)).filter((i) => i >= 0));
  for (let i = 0; i < buf.w * buf.h; i++) {
    if (!buf.color[i * 4 + 3]) continue;
    const floor = brightParts.has(cast.part[i]) ? 46 : 34;
    if (buf.data[i * 4 + 1] < floor) buf.data[i * 4 + 1] = floor;
  }
  // contact shadow: a dark ellipse under the feet, only on empty pixels
  const fx = pose.shadow ? pose.shadow[0] : (pose.footL[0] + pose.footR[0]) / 2, ff = pose.shadow ? pose.shadow[1] : (pose.footL[1] + pose.footR[1]) / 2, c0 = fig.fr.w([fx, ff, 0]);
  const cx = HERO.ox + c0[0], cy = HERO.oy + c0[1] * KY + 0.5;
  for (let y = Math.floor(cy - 3); y <= Math.ceil(cy + 3); y++) for (let x = Math.floor(cx - 8); x <= Math.ceil(cx + 8); x++) {
    const dx = (x + 0.5 - cx) / 6.6, dy = (y + 0.5 - cy) / 2.3;
    if (dx * dx + dy * dy <= 1 && buf.inside(x, y) && !buf.covered(x, y)) buf.put(x, y, { c: C.shadow, h: 0, n: [0, 0] });
  }
  tidy(buf, cast, eyes);
  return { buf, cast, fig, pose, eyes };
}

registerArt({
  id: 'hero.wayfarer',
  kind: 'actor',
  size: { w: HERO.w, h: HERO.h },
  anchor: { x: HERO.ox, y: HERO.oy },
  params: { facing: 0, anim: 'idle', frame: 0, weapon: 'sword' },
  variants: [
    ...Array.from({ length: FACINGS }, (_, f) => ({ facing: f, weapon: 'sword' })),
    { facing: 0, weapon: 'staff' }, { facing: 2, weapon: 'staff' }, { facing: 4, weapon: 'staff' },
    { facing: 0, weapon: 'daggers' }, { facing: 2, weapon: 'daggers' }, { facing: 4, weapon: 'daggers' },
  ],
  notes: 'Read at 1x: bright hood over a dark face, darker cape, flowing turquoise sash tail, wielding sword, ash-staff, or twin obsidian blades.',
  bake: (p) => bakeHero(p),
});

// ---- the swing --------------------------------------------------------------------------------
// The smear is the weapon's own path, tinted cleanly by active deity boon (zero DANGER pixels).
const SWING = {
  light1: { from: 0, at: 1, to: 2, turn: 'yaw' },
  light2: { from: 0, at: 1, to: 2, turn: 'yaw' },
  light3: { from: 1, at: 2, to: 3, turn: 'arc' },
  light4: { from: 0, at: 1, to: 2, turn: 'yaw' },
  heavy: { from: 1, at: 2, to: 3, turn: 'yaw', spin: -1, bold: true },
  dash: { from: 0, at: 1, to: 2, turn: 'streak', len: 26 },
};
/** On-palette elemental smear tints (strictly PALETTE ramps, never DANGER). */
const SLASH_TINTS = {
  default: { 7: R('turq', 7), 6: R('turq', 6), 5: R('turq', 5), 4: R('turq', 4), 3: R('turq', 3), core: R('bone', 6), coreFade: R('bone', 5) },
  fire:    { 7: R('ember', 8), 6: R('ember', 6), 5: R('ember', 5), 4: R('ember', 4), 3: R('ember', 2), core: R('ember', 8), coreFade: R('ember', 6) },
  bleed:   { 7: R('bone', 6), 6: R('obsidian', 6), 5: R('obsidian', 4), 4: R('obsidian', 3), 3: R('obsidian', 1), core: R('bone', 6), coreFade: R('obsidian', 4) },
  wind:    { 7: R('bone', 6), 6: R('jade', 6), 5: R('jade', 4), 4: R('water', 5), 3: R('water', 3), core: R('bone', 6), coreFade: R('jade', 5) },
  shadow:  { 7: R('ash', 4), 6: R('indigo', 5), 5: R('indigo', 4), 4: R('indigo', 3), 3: R('obsidian', 2), core: R('ash', 4), coreFade: R('indigo', 4) },
  ghost:   { 7: R('turq', 7), 6: R('turq', 6), 5: R('turq', 5), 4: R('turq', 4), 3: R('turq', 2), core: R('turq', 7), coreFade: R('turq', 5) },
};
function turnTo(a, b, u, mode, spin) {
  if (mode === 'yaw') {
    const ya = Math.atan2(a[0], a[1]), yb = Math.atan2(b[0], b[1]);
    let dy = yb - ya; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    if (spin && Math.sign(dy) !== spin) dy += spin * 2 * Math.PI;
    const la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1]), pa = Math.atan2(a[2], la), pb = Math.atan2(b[2], lb);
    const y = ya + dy * u, pt = pa + (pb - pa) * u, r = V.len(a) + (V.len(b) - V.len(a)) * u;
    return [Math.sin(y) * Math.cos(pt) * r, Math.cos(y) * Math.cos(pt) * r, Math.sin(pt) * r];
  }
  const la = V.len(a), lb = V.len(b), ua = V.unit(a), ub = V.unit(b), c = Math.max(-1, Math.min(1, V.dot(ua, ub))), th = Math.acos(c);
  const s = Math.sin(th) || 1e-6, ka = Math.sin((1 - u) * th) / s, kb = Math.sin(u * th) / s;
  return V.mul(V.add(V.mul(ua, ka), V.mul(ub, kb)), la + (lb - la) * u);
}
function lerpPose(A, B, u, mode, spin) {
  const out = {};
  for (const k of Object.keys(A)) {
    const a = A[k], b = B[k];
    out[k] = Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * u) : typeof a === 'number' ? a + ((b ?? 0) - a) * u : u < 0.5 ? a : b;
  }
  out.look = (A.look ?? 0) + ((B.look ?? 0) - (A.look ?? 0)) * u;
  out.twoHand = A.twoHand && B.twoHand;
  delete out.swordTo;
  out.sword = turnTo(A.sword, B.sword, u, mode, spin);
  const chest = [0, 0, SHOULDER - 1.5];
  out.handR = V.add(chest, turnTo(V.sub(A.handR, chest), V.sub(B.handR, chest), u, mode, spin));
  return out;
}

function boldSmear(p, S, fade, plot, pal, weapon) {
  const A = poseFor(p.anim, S.from, p.facing), B = poseFor(p.anim, S.at, p.facing), N = 90;
  const minL = weapon === 'staff' ? 12 : weapon === 'daggers' ? 5 : BLADE_MIN;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const u = i / N, fig = buildFigure(i === N ? B : lerpPose(A, B, u, S.turn, S.spin), p.facing, 'inside', weapon);
    const blade = fig.blade, scr = strokeScreen(blade, HERO.ox, HERO.oy, minL);
    const len = Math.hypot(scr[1][0] - scr[0][0], scr[1][1] - scr[0][1]) || 1;
    const widthScale = weapon === 'staff' ? 1.18 : 1.0;
    const px = Math.min(len * 0.95, u < 0.06 ? 0 : (2.5 + 9 * Math.sin(Math.min(1, (u - 0.06) / 0.84) * Math.PI * 0.62) ** 0.7) * widthScale);
    const at = (k) => [scr[1][0] + (scr[0][0] - scr[1][0]) * (k / len), scr[1][1] + (scr[0][1] - scr[1][1]) * (k / len)];
    const cur = { u, px, at, z: blade[1][2] };
    if (fade) {
      if (prev && u > 0.15) for (let t = 0; t <= 1; t += 0.1) { const a = prev.at(0), c = at(0); plot(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, cur.z, 0, 2, u > 0.4 ? pal.core : pal.coreFade); }
      prev = cur; continue;
    }
    if (prev && px > 0) {
      for (let t = 0; t <= 1; t += 0.2) for (let k = 0; k <= px; k += 0.4) {
        const a = prev.at(Math.min(k, prev.px)), c = at(k), x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, s = k / px, uu = prev.u + (u - prev.u) * t;
        if (s < 0.3) plot(x, y, cur.z, 7, uu > 0.9 ? 5 : 4, uu > 0.9 ? undefined : pal.core);
        else plot(x, y, cur.z, s < 0.65 ? 5 : uu > 0.5 ? 4 : 3, s < 0.65 ? 3 : 2);
      }
    }
    prev = cur;
  }
}

registerArt({
  id: 'hero.slash',
  kind: 'fx',
  size: { w: HERO.w, h: HERO.h },
  anchor: { x: HERO.ox, y: HERO.oy },
  params: { facing: 0, anim: 'light1', frame: 0, weapon: 'sword', tint: 'default' },
  variants: [
    { facing: 0, anim: 'light1', frame: 0 },
    { facing: 2, anim: 'light1', frame: 1 },
    { facing: 4, anim: 'light2', frame: 0 },
    { facing: 1, anim: 'light3', frame: 0 },
    { facing: 2, anim: 'heavy', frame: 0, weapon: 'staff', tint: 'fire' },
    { facing: 0, anim: 'light1', frame: 0, weapon: 'daggers', tint: 'bleed' },
    { facing: 2, anim: 'dash', frame: 0, weapon: 'sword', tint: 'ghost' },
  ],
  notes: 'Weapon swing smear sampled from the weapon path, supporting sword, ash-staff, and twin blades plus elemental deity tints.',
  bake(p) {
    const weapon = p.weapon ?? 'sword';
    const pal = SLASH_TINTS[p.tint] ?? (weapon === 'staff' && !p.tint ? SLASH_TINTS.default : SLASH_TINTS.default);
    const b = new PixelBuf(HERO.w, HERO.h), S = SWING[p.anim] ?? SWING.light1, fade = p.frame > 0;
    const A = poseFor(p.anim, fade ? S.at : S.from, p.facing), B = poseFor(p.anim, fade ? S.to : S.at, p.facing);
    const rank = new Int8Array(b.w * b.h);
    const plot = (x, y, z, tone, r, c) => {
      x = Math.floor(x); y = Math.floor(y);
      if (!b.inside(x, y) || rank[y * b.w + x] > r) return;
      rank[y * b.w + x] = r;
      b.put(x, y, { c: c ?? pal[tone] ?? pal[4], h: Math.max(0, z), e: 1, n: [0, 0] });
    };
    if (S.bold) return boldSmear(p, S, fade, plot, pal, weapon), b;
    const N = S.band ? 56 : 36;
    const minL = weapon === 'staff' ? 12 : weapon === 'daggers' ? 5 : BLADE_MIN;
    if (S.turn === 'streak') {
      const fr = frameFor(p.facing), fig = buildFigure(B, p.facing, 'inside', weapon), tip = fig.blade[1];
      const lanes = weapon === 'daggers' ? [[0, 1, true], [-3.2, 0.85, true], [2.4, 0.65, false]] : [[0, 1, true], [-1.6, 0.7, false], [1.6, 0.55, false]];
      for (const [side, len, hot] of lanes) {
        const n = 60;
        for (let i = 0; i <= n; i++) {
          const u = i / n, back = u * S.len * len * (fade ? 0.55 : 1) + (fade ? 3 : 0);
          const q = [tip[0] + fr.R[0] * side - fr.F[0] * back, tip[1] + fr.R[1] * side - fr.F[1] * back, tip[2] - Math.abs(side) * 0.3];
          const x = HERO.ox + q[0], y = HERO.oy + q[1] * KY - q[2];
          if (fade) { if (u > 0.2) plot(x, y, q[2], hot ? 5 : 3, hot ? 2 : 1); continue; }
          plot(x, y, q[2], hot ? (u < 0.25 ? 7 : u < 0.6 ? 6 : 4) : u < 0.4 ? 5 : 3, hot ? (u < 0.25 ? 4 : 3) : 2);
        }
      }
      return b;
    }
    const sweepSeg = (getSeg, wideMul) => {
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const fig = buildFigure(i === N ? B : lerpPose(A, B, u, S.turn, S.spin), p.facing, 'inside', weapon);
        const seg = getSeg(fig);
        if (!seg) continue;
        const scr = strokeScreen(seg, HERO.ox, HERO.oy, minL);
        if (fade ? u < 0.15 || u > 0.85 : u < 0.12) continue;
        const wide = (S.band ?? 1) * wideMul;
        const band = Math.min(0.95, (fade ? 0.12 + 0.16 * u : 0.1 + 0.5 * u ** 1.4) * wide);
        const len = Math.hypot(scr[1][0] - scr[0][0], scr[1][1] - scr[0][1]);
        for (let s = 0; s <= 1; s += 0.3 / Math.max(1, len * band)) {
          const k = 1 - band * s, x = scr[0][0] + (scr[1][0] - scr[0][0]) * k, y = scr[0][1] + (scr[1][1] - scr[0][1]) * k, z = seg[0][2] + (seg[1][2] - seg[0][2]) * k;
          if (fade) { plot(x, y, z, s < 0.35 ? 5 : 3, s < 0.35 ? 2 : 1); continue; }
          const edge = s < 0.3;
          plot(x, y, z, edge ? (u > 0.82 ? 7 : 6) : u > 0.5 ? 4 : 3, edge ? (u > 0.82 ? 4 : 3) : u > 0.5 ? 2 : 1);
        }
      }
    };
    sweepSeg((fig) => fig.blade, weapon === 'staff' ? 1.22 : 1.0);
    if (weapon === 'daggers') sweepSeg((fig) => fig.bladeL, 0.82);
    return b;
  },
});
