// The creatures the sources tie to the death lord (docs/LORE.md, LL&M 1996): the centipede,
// the owl and the scorpion. Not the human dead, not monsters of spectacle: animals of the dark.
// The hero is the only pale cool-white thing in the game, so each creature has its own family:
// the centipede a dark warm chain (silt and umber plates) with a pale bone fringe of legs, the
// scorpion a dark cold shell (obsidian and indigo, one row of stone highlights, an ember sting),
// the owl the palest of the three but in ash greys with dark indigo wing-tips. Each has two
// ember eyes, dark while it lies open after a miss.
//
// What each state must say from the body alone, before the ground telegraph:
//   move      circling, waiting its turn
//   tele 0    a gather; tele 1 the coiled extreme, pulled back from its facing, weapon cocked
//   strike    the attack itself
//   recover 1 a collapse: lower and wider than move, head or sting on the ground, eyes dark;
//   recover 0 half way there (also the struck drawing)
//
// Each is described once in its own frame (right, forward, up) as a few solids and cast for
// every facing by the rig. Legs and antennae are inked as clean one-pixel lines. A drawing is
// a set of targets per animation (spine, wing angles, tail curve, claw spread); the game picks
// the drawing with { facing, anim, frame }.

import { registerArt } from '../../registry.js';
import { castFigure, cleanup, inkStroke, frameFor, V, FACINGS } from '../../rig.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { RAMPS } from '../../../engine/palette.js';
import { R, KY } from '../../paintkit.js';

/** frame counts per animation: a contract with the game code */
export const CREATURE_ANIMS = {
  centipede: { move: 4, tele: 2, strike: 2, recover: 2 },
  owl: { move: 4, tele: 2, strike: 1, recover: 2 },
  scorpion: { move: 4, tele: 2, strike: 2, recover: 2 },
};
/** buffer size and anchor (the ground point under the body's centre) */
/**
 * Drawn against a wall: how many px of ground ahead of its middle, the way it faces, the wall stands; tightest last
 * (the `wall` param; 0 or absent is the plain drawing). Only the centipede has these: its lunge ends where its body meets stone (D-49), and
 * the game picks the loosest one that fits the ground it has (game/foe-drawing.js).
 */
export const CREATURE_WALLS = { centipede: [20, 14, 10, 7, 4] };
export const CREATURE_SIZE = {
  centipede: { w: 64, h: 48, ox: 32, oy: 30 },
  owl: { w: 52, h: 46, ox: 26, oy: 36 },
  scorpion: { w: 76, h: 60, ox: 38, oy: 40 },
};

const C = {
  line: R('umber', 0), shadow: R('silt', 0),
  eye: R('ember', 6), eyeOut: R('indigo', 0),
  // centipede: a dark warm chain with a pale fringe
  cTop: R('silt', 4), cTop2: R('umber', 3), cRidge: R('umber', 5), cSide: R('silt', 3), cUnder: R('silt', 1),
  cHead: R('umber', 2), cHeadHi: R('umber', 4), cHeadLo: R('silt', 1),
  cLeg: R('bone', 3), cLegHi: R('bone', 4), cFang: R('bone', 5),
  // scorpion: a dark cold shell, one row of stone along the plates, an ember sting
  sTop: R('obsidian', 3), sTop2: R('indigo', 3), sRidge: R('stone', 6), sSide: R('obsidian', 2), sUnder: R('indigo', 1),
  sClaw: R('obsidian', 3), sClawHi: R('obsidian', 4), sFinger: R('indigo', 1), sFingerHi: R('obsidian', 1),
  sLeg: R('stone', 4), sLegHi: R('stone', 5),
  sSting: R('ember', 3), sStingHi: R('ember', 4), sStingTip: R('ember', 5),
  // owl: the palest, ash greys, dark indigo wing-tips, a dark rim round the disc
  oBreast: R('ash', 2), oBreastLo: R('ash', 1), oBack: R('ash', 1), oBackLo: R('ash', 0),
  oDisc: R('ash', 3), oDiscLo: R('ash', 2), oRim: R('indigo', 1), oTuft: R('indigo', 2), oBeak: R('stone', 2),
  oWing: R('ash', 2), oWingHi: R('ash', 3), oTip: R('indigo', 1), oTipHi: R('indigo', 2), oUnder: R('ash', 0),
  oLeg: R('ash', 3), oClaw: R('indigo', 0),
};
const EYE_E = 0.7, FLOOR_E = 26;

const rampIndex = new Map();
for (const r of Object.values(RAMPS)) r.forEach((c, i) => rampIndex.set(c, [r, i]));
const darker = (c) => { const k = rampIndex.get(c); return k ? k[0][Math.max(0, k[1] - 1)] : c; };
const UP = [0, 0, 1];
const clampFrame = (n, f) => ((Math.floor(f) % n) + n) % n;
const D = Math.PI / 180;

/** blend two poses: numbers and nested arrays of numbers are mixed, anything else is taken from b */
function mix(a, b, u) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * u;
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((x, i) => mix(x, b[i], u));
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) { const o = {}; for (const k of Object.keys(b)) o[k] = k in a ? mix(a[k], b[k], u) : b[k]; return o; }
  return b;
}

/** solids in the figure's own frame, turned to world for one facing; `pull` moves it along its forward axis */
function kit(facing, scale = 1, pull = 0) {
  const fr = frameFor(facing), solids = [], w = (p) => fr.w(V.mul([p[0], p[1] + pull, p[2]], scale));
  return {
    fr, w, solids,
    /** ellipsoid with radii along its axes; axes default to (right, forward, up) */
    ell: (part, c, r, paint, axes) => solids.push({ kind: 'ellipsoid', part, c: w(c), ax: (axes ?? [[1, 0, 0], [0, 1, 0], UP]).map(fr.w), r: V.mul(r, scale), paint }),
    cap: (part, a, b, r, paint) => solids.push({ kind: 'capsule', part, a: w(a), b: w(b), r: r * scale, paint }),
  };
}

/** orthonormal axes [side, along, normal] for a part lying along `d` (local) */
function axesAlong(d) {
  const a = V.unit(d);
  let s = V.cross(a, UP); if (V.len(s) < 0.15) s = V.cross(a, [0, 1, 0]); s = V.unit(s);
  return [s, a, V.unit(V.cross(s, a))];
}

/** a plate: a ridge where it faces straight up, its top, its sides, dark underneath */
const plate = (top, side, low, ridge) => (h) => ({ c: h.n[2] > 0.88 && ridge ? ridge : h.n[2] > 0.45 ? top : h.n[2] > -0.15 ? side : low });

/** after the cast: every pixel keeps a little light of its own */
function floorGlow(buf) {
  for (let i = 0; i < buf.w * buf.h; i++) if (buf.color[i * 4 + 3] && buf.data[i * 4 + 1] < FLOOR_E) buf.data[i * 4 + 1] = FLOOR_E;
}

/** a contact shadow: ellipses on the ground, only on empty pixels */
function groundShadow(buf, S, spots) {
  for (const [p, rx, ry] of spots) {
    const cx = S.ox + p[0], cy = S.oy + p[1] * KY + 0.5;
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1 && buf.inside(x, y) && !buf.covered(x, y)) buf.put(x, y, { c: C.shadow, h: 0, n: [0, 0] });
    }
  }
}

/**
 * Place a small accent (an eye) at a world point, only where that point is the visible
 * surface of the named part: never on a back facing, never through another part.
 */
function accent(cast, buf, S, pt, partNames, spec) {
  const x = Math.floor(S.ox + pt[0]), y = Math.floor(S.oy + pt[1] * KY - pt[2]);
  if (!buf.inside(x, y)) return false;
  const i = y * buf.w + x, ids = partNames.map((n) => cast.names.indexOf(n));
  if (!ids.includes(cast.part[i]) || Math.abs(cast.near[i] - pt[1]) > 1.8) return false;
  const q = buf.get(x, y); if (!q) return false;
  buf.put(x, y, { ...q, c: spec.c, e: spec.e ?? q.e, n: q.n });
  return true;
}

/** cleanup with the creatures' line colours */
const finish = (cast) => cleanup(cast, { darker, darkest: () => C.line });

// =============================================================================================
// CENTIPEDE: a chain of plated segments, low to the ground, a pair of inked legs on each.
// =============================================================================================
const CN = 11;   // body segments behind the head

/** the spine, tail to neck: CN + 1 points [right, forward, up] */
function spineOf(fn) { return Array.from({ length: CN + 1 }, (_, i) => fn(i / CN)); }

function centipedePose(anim, k) {
  const base = { zc: 1.7, flat: 1, wide: 1, legOut: 4.6, legKnee: 1.0, sweep: 0, ripple: 0, hd: 'spine', tilt: 0, fang: 0.2, ant: 1.4, eyes: true, pull: 0 };
  if (anim === 'move') {
    const ph = k * Math.PI / 2;
    return { ...base, ripple: 1, spine: spineOf((t) => [3.3 * Math.sin(t * 2.4 * Math.PI - ph) * (0.6 + 0.4 * (1 - t)), (t - 0.55) * 25, 0]) };
  }
  if (anim === 'tele' && k === 0) {
    // the gather: the body bunches into an S, the front lifts a little, the fangs part
    return { ...base, pull: -1.5, sweep: 0.5, fang: 0.7, hd: 'facing', tilt: 0.1, spine: spineOf((t) => {
      if (t < 0.7) return [3.6 * Math.sin(t * 2.9 * Math.PI) * (1.05 - t), (t - 0.7) * 20, 0];
      const u = (t - 0.7) / 0.3; return [3.6 * Math.sin(0.7 * 2.9 * Math.PI) * 0.35 * (1 - u), u * 3.2, 4.5 * Math.sin(u * Math.PI / 2)];
    }) };
  }
  if (anim === 'tele') {
    // the coil: pulled back 4 px, the rear packed into a wide zigzag, the front reared high and
    // bowed off to one side, the head cocked up and the fangs spread to their limit
    return { ...base, pull: -4, sweep: 0.8, fang: 1.4, hd: 'facing', tilt: 0.75, ant: 2.4, wide: 1.1, spine: spineOf((t) => {
      if (t < 0.6) return [4.8 * Math.sin(t * 3.4 * Math.PI) * (1.15 - t), (t - 0.6) * 15, 0];
      const u = (t - 0.6) / 0.4;
      return [3.6 * Math.sin(u * Math.PI * 0.85), -2.6 * Math.sin(u * Math.PI) + 1.2 * u, 12 * Math.sin(u * Math.PI / 2) ** 1.1];
    }) };
  }
  if (anim === 'strike') {
    const L = 31 + k * 1.5;
    return { ...base, zc: 1.4, sweep: -1.6, fang: 1.0, ant: 0.5, spine: spineOf((t) => [0.35 * Math.sin(t * 5 * Math.PI) * k, (t - 0.42) * L, 0]) };
  }
  // collapse: rolled flat and wide in a slack C, legs splayed, head on the ground, eyes dark
  const down = { ...base, zc: 0.8, flat: 0.6, wide: 1.25, legOut: 6.4, legKnee: 0.3, sweep: 0, hd: 'spine', tilt: -0.7, fang: 0, ant: 0.2, eyes: false,
    spine: spineOf((t) => { const a = -0.95 + 1.9 * t, rad = 17.5 - t * 1.5; return [rad * Math.cos(a) - 14.6, rad * Math.sin(a), 0]; }) };
  return k === 1 ? down : { ...mix(centipedePose('move', 0), down, 0.5), eyes: false };
}

/** what the head carries ahead of the neck (units), and half its width */
const C_HEAD = 5.5, C_HEAD_HALF = 2.3;

/**
 * The same pose with a wall `c` px of ground ahead of its middle, the stone its lunge met: nothing of it stands past
 * that. `kf` and `ks` are the ground px, toward the wall, of one unit forward and one unit to its right (they differ
 * by facing: the view is foreshortened north to south).
 * Struck flat out, the front plates telescope. From the head back they close up, ride up over one another and
 * buckle from side to side, so the bands of the plates crowd together at the stone while the rear stays as long
 * as it was. Lying spent, the front of the slack body is turned aside and lies along the wall, the way its curl
 * was already going.
 */
function againstWall(P, c, anim, kf, ks) {
  const sp = P.spine, g = Math.hypot(kf, ks), toWall = (q) => kf * q[1] + ks * q[0];
  if (anim === 'strike') {
    const neckY = sp[CN][1], N = (c - C_HEAD * kf - C_HEAD_HALF * Math.abs(ks) - 0.5) / kf;   // where the neck may be, in its own units
    if (neckY <= N) return { ...P, wall: c };
    const Z = 6 + 0.25 * (neckY - N), y0 = N - Z, rho = Z / (neckY - y0), d0 = (neckY - sp[0][1]) / CN, amp = 0.45 * d0 * Math.sqrt(1 - rho * rho);
    const spine = sp.map((q, i) => {
      if (q[1] <= y0) return q;
      const u = (q[1] - y0) / (neckY - y0), env = Math.sin(u * Math.PI) ** 0.7;
      return [q[0] + amp * (i % 2 ? 1 : -1) * env, y0 + (q[1] - y0) * rho, q[2] + 1.5 * (1 - rho) * Math.sin(u * Math.PI)];
    });
    // the legs that were swept back are flung forward by the stop, the fangs are forced wide, the feelers thrown back
    return { ...P, wall: c, spine, hd: 'facing', tilt: -0.2, sweep: P.sweep + 2.4 * (1 - rho), fang: 1.5, fangFwd: 0.3, ant: 1.0, antFwd: -0.7 };
  }
  // what would lie past the line is laid along it (toward the figure's left, where the slack C already curls) and a little back
  const N = c - C_HEAD_HALF * g - 1.8;
  return { ...P, wall: c, antFwd: 0.5, spine: sp.map((q) => {
    const ex = (toWall(q) - N) / g; if (ex <= 0) return q;
    return [q[0] - (ks / g) * ex * 1.12 - (kf / g) * ex * 0.95, q[1] - (kf / g) * ex * 1.12 + (ks / g) * ex * 0.95, q[2]];
  }) };
}

function bakeCentipede(p) {
  const S = CREATURE_SIZE.centipede, anim = CREATURE_ANIMS.centipede[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.centipede[anim], p.frame), walled = p.wall > 0 && (anim === 'strike' || anim === 'recover');
  // the ground px, along the way it faces, of a unit forward and a unit to its right
  const fr0 = frameFor(p.facing), fw = fr0.w([0, 1, 0]), sw = fr0.w([1, 0, 0]), dl = Math.hypot(fw[0], fw[1]) || 1, dx = fw[0] / dl, dy = fw[1] / dl;
  const kf = fw[0] * dx + fw[1] * KY * dy, ks = sw[0] * dx + sw[1] * KY * dy;
  const P = walled ? againstWall(centipedePose(anim, k), p.wall, anim, kf, ks) : centipedePose(anim, k), K = kit(p.facing, 1, P.pull);
  /** against a wall, what is drawn as a line (a leg, a feeler, a fang) is pressed flat to it and never through it */
  const lim = (q) => { const over = walled ? kf * q[1] + ks * q[0] - (P.wall - 0.5) : 0; return over > 0 ? [q[0], q[1] - over / kf, q[2]] : q; };
  const sp = P.spine, zc = P.zc;
  const legs = [];
  // segments: tail (0) to neck (CN), each its own part so the rig draws the joins
  for (let i = 0; i <= CN; i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(CN, i + 1)], dir = V.sub(b, a);
    const t = i / CN, across = (1.5 + 0.8 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62)) * P.wide;
    const c = [sp[i][0], sp[i][1], sp[i][2] + zc];
    const band = i % 2 === 0;
    K.ell(`seg${i}`, c, [across, 1.45, 1.35 * P.flat], plate(band ? C.cTop : C.cTop2, C.cSide, C.cUnder, C.cRidge), axesAlong(dir));
    // legs: one pair per segment, rippling in a wave that runs from tail to head
    const ax = axesAlong(dir), side = ax[0], fwd = ax[1];
    for (const s of [-1, 1]) {
      const ripple = P.ripple * Math.sin(i * 1.25 - k * Math.PI / 2 + (s > 0 ? 0 : Math.PI));
      const zOff = c[2] - zc, lifted = zOff > 1.2;
      const root = V.add(c, V.add(V.mul(side, s * across * 0.8), [0, 0, -0.5 * P.flat]));
      const knee = V.add(c, V.add(V.mul(side, s * (across + 2.4)), V.add(V.mul(fwd, 1.0 * ripple + P.sweep * 0.5), [0, 0, P.legKnee])));
      const reach = P.legOut + (anim === 'recover' ? 1.2 * Math.sin(i * 2.3 + s) : 0);
      const foot = lifted
        ? V.add(c, V.add(V.mul(side, s * (across + 3.4)), V.add(V.mul(fwd, 0.4 - P.sweep), [0, 0, -1.6])))
        : [c[0] + side[0] * s * (across + reach) + fwd[0] * (1.6 * ripple + P.sweep), c[1] + side[1] * s * (across + reach) + fwd[1] * (1.6 * ripple + P.sweep), 0];
      if (i >= 1) legs.push([lim(root), lim(knee), lim(foot)]);
    }
  }
  // head: a dark warm shield with pale fangs, pointing along the neck or along the facing
  const neck = sp[CN], prev = sp[CN - 1];
  let hd = V.unit(V.sub(neck, prev));
  hd = P.hd === 'facing' ? V.unit([hd[0] * 0.3, 1, P.tilt]) : V.unit([hd[0], hd[1], hd[2] + P.tilt]);
  const hc = V.add([neck[0], neck[1], neck[2] + zc], V.mul(hd, 2.2));
  hc[2] = Math.max(anim === 'recover' ? 0.9 : 1.2, hc[2]);
  const hax = axesAlong(hd);
  K.ell('head', hc, [2.3, 1.9, 1.45], plate(C.cHeadHi, C.cHead, C.cHeadLo), hax);
  // fangs: two pale hooks; they open outward and lift as the wind-up builds
  for (const s of [-1, 1]) {
    const f0 = V.add(hc, V.add(V.mul(hax[0], s * 1.3), V.mul(hd, 1.5)));
    const f1 = lim(V.add(f0, V.add(V.mul(hax[0], s * (P.fang * 1.3 - 0.6)), V.add(V.mul(hd, P.fangFwd ?? 1.7), V.mul(hax[2], P.fang * 0.9 - 0.5)))));
    K.cap('fang', f0, f1, 0.6, () => ({ c: C.cFang }));
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.45 ? C.cLegHi : C.cLeg, n: [0, 0.2] }) });
  // antennae and the tail's two cerci
  const tailDir = V.unit(V.sub(sp[0], sp[1])), tailC = [sp[0][0], sp[0][1], sp[0][2] + zc];
  for (const s of [-1, 1]) {
    const a0 = V.add(hc, V.add(V.mul(hax[0], s * 0.9), V.add(V.mul(hd, 1.2), [0, 0, 0.6])));
    const af = P.antFwd ?? 1;
    const a1 = V.add(a0, V.add(V.mul(hax[0], s * 1.8), V.add(V.mul(hd, 2.6 * af), [0, 0, P.ant])));
    const a2 = V.add(a1, V.add(V.mul(hax[0], s * 2.0), V.add(V.mul(hd, 1.6 * af), [0, 0, anim === 'recover' ? -1.2 : P.ant * 0.3])));
    inkStroke(cast, [K.w(lim(a0)), K.w(lim(a1)), K.w(lim(a2))], { name: 'antenna', width: 1, paint: () => ({ c: C.cLeg, n: [0, 0] }) });
    const tax = axesAlong(tailDir);
    const c0 = V.add(tailC, V.add(V.mul(tax[0], s * 0.9), V.mul(tailDir, 0.9)));
    const c1 = V.add(c0, V.add(V.mul(tax[0], s * 1.7), V.add(V.mul(tailDir, 2.6), [0, 0, 0.3])));
    inkStroke(cast, [K.w(c0), K.w(c1)], { name: 'cercus', width: 1, paint: () => ({ c: C.cLeg, n: [0, 0] }) });
  }
  const buf = finish(cast);
  if (P.eyes) for (const s of [-1, 1]) accent(cast, buf, S, K.w(V.add(hc, V.add(V.mul(hax[0], s * 1.15), V.add(V.mul(hd, 1.4), V.mul(hax[2], 0.9))))), ['head'], { c: C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, sp.filter((q) => !walled || kf * q[1] + ks * q[0] + Math.hypot(3.0 * P.wide * dx, 1.7 * dy) <= P.wall).map((q) => [K.w([q[0], q[1], 0]), 3.0 * P.wide, 1.7]));
  return buf;
}

// =============================================================================================
// OWL: an owl with two ear tufts, a pale facial disc with a dark rim and two ember eyes, broad
// wings with dark tips. Drawn at ground level; the game lifts it to its hover height and draws
// fx.shadow under it.
// =============================================================================================
/** pose: wing elevation and sweep, how folded, body pitch, head turn, height, talons, span */
function owlPose(anim, k) {
  const base = { elev: 0, sweep: 0, fold: 0, pitch: 0, turn: 0, z: 0, talons: 'tuck', span: 1, eyes: true };
  if (anim === 'move') return [
    { ...base, elev: 44 * D, sweep: 8 * D, fold: 0.05 },
    { ...base, elev: 14 * D, sweep: -4 * D, pitch: 0.05, z: -0.5 },
    { ...base, elev: -32 * D, sweep: 6 * D, fold: 0.15, pitch: 0.08, z: 0.3 },
    { ...base, elev: 22 * D, sweep: 34 * D, fold: 0.45, pitch: 0.02, z: 0.2 },
  ][k];
  // tele 0: spread wide and high over the hero, leaning in, talons let down: a predator overhead
  if (anim === 'tele' && k === 0) return { ...base, elev: 26 * D, sweep: -14 * D, fold: 0, pitch: 0.3, z: 2.5, talons: 'hang', span: 1.2 };
  // tele 1: wings folding back into the stoop, talons thrust down at the viewer
  if (anim === 'tele') return { ...base, elev: 8 * D, sweep: 60 * D, fold: 0.5, pitch: 0.42, z: 1.0, talons: 'thrust', span: 0.95 };
  if (anim === 'strike') return { ...base, elev: 18 * D, sweep: 78 * D, fold: 0.7, pitch: 0.55, z: -0.4, talons: 'down' };
  // collapse: face down on the ground, wings flung out flat, eyes shut
  const down = { ...base, elev: -16 * D, sweep: 10 * D, fold: 0, pitch: 1.2, turn: 0.35, z: -3.6, talons: 'sit', span: 0.95, eyes: false };
  return k === 1 ? down : { ...mix(owlPose('move', 1), down, 0.5), talons: 'sit', eyes: false };
}

function bakeOwl(p) {
  const S = CREATURE_SIZE.owl, anim = CREATURE_ANIMS.owl[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.owl[anim], p.frame), K = kit(p.facing), P = owlPose(anim, k);
  const z0 = 7.0 + P.z;
  // seen from the side, the beating wings are swept a little back so they clear the body
  const sweepX = (anim === 'move' ? 0.85 : anim === 'tele' && k === 0 ? 0.7 : 0) * Math.abs(Math.sin(p.facing * Math.PI / 4));
  // the body pitches about its centre: forward is +y, so a positive pitch tips the head forward
  const pitch = (q) => { const dz = q[2] - z0, cs = Math.cos(P.pitch), sn = Math.sin(P.pitch); return [q[0], q[1] * cs + dz * sn, z0 + dz * cs - q[1] * sn]; };
  const rotZ = (q, a) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]];
  const bodyAx = [[1, 0, 0], V.sub(pitch([0, 1, z0]), [0, 0, z0]), V.sub(pitch([0, 0, z0 + 1]), [0, 0, z0])];
  K.ell('body', pitch([0, 0, z0]), [4.0, 3.6, 4.8], (h) => {
    const l = K.fr.l(h.n), front = V.dot(l, bodyAx[1]);
    return { c: front > 0.35 ? (h.n[2] < -0.2 ? C.oBreastLo : C.oBreast) : h.n[2] > 0.4 ? C.oBack : C.oBackLo };
  }, bodyAx);
  // head, turned on the neck; the disc faces where the head looks
  const hc = pitch([0, 0.5, z0 + 6.0]), turn = P.turn;
  const hfwd = V.unit(V.sub(pitch(V.add([0, 0.5, z0 + 6.0], rotZ([0, 1, 0], turn))), hc)), hside = rotZ([1, 0, 0], turn);
  K.ell('head', hc, [4.0, 3.4, 3.4], (h) => {
    const l = K.fr.l(h.n), f = V.dot(l, hfwd);
    if (f > 0.42) return { c: f > 0.62 ? C.oDisc : C.oDiscLo };
    if (f > 0.2) return { c: C.oRim };
    return { c: h.n[2] > 0.55 ? C.oBack : C.oBackLo };
  });
  // ear tufts: two dark points over the disc
  const hup = V.unit(V.sub(pitch([0, 0, z0 + 1]), [0, 0, z0]));
  for (const s of [-1, 1]) {
    const a = V.add(hc, V.add(V.mul(hside, s * 2.1), V.mul(hup, 2.5))), b = V.add(hc, V.add(V.mul(hside, s * 3.3), V.add(V.mul(hfwd, -0.6), V.mul(hup, 5.0))));
    K.cap('tuft', a, b, 0.8, () => ({ c: C.oTuft }));
  }
  // wings: an arm and a hand, each a flattened ellipsoid; ash coverts, dark indigo tips
  for (const s of [-1, 1]) {
    const sh = pitch([s * 3.2, -0.4, z0 + 2.0]), sweep = P.sweep + sweepX;
    const ce = Math.cos(P.elev), se = Math.sin(P.elev), cs = Math.cos(sweep), ss = Math.sin(sweep);
    const d1 = V.unit([s * ce * cs, -ce * ss, se]);
    const sw2 = sweep + P.fold * 1.1 + 0.12, el2 = P.elev - P.fold * 0.6;
    const d2 = V.unit([s * Math.cos(el2) * Math.cos(sw2), -Math.cos(el2) * Math.sin(sw2), Math.sin(el2)]);
    const span = (1 - P.fold * 0.35) * P.span;
    const armC = V.add(sh, V.mul(d1, 3.4 * span)), wrist = V.add(sh, V.mul(d1, 6.6 * span));
    const handC = V.add(wrist, V.mul(d2, 3.9 * span));
    for (const [part, c, d, along, chord] of [['wing', armC, d1, 3.8 * span, 3.4], ['wingtip', handC, d2, 4.3 * span, 2.7]]) {
      let ax = axesAlong(d);
      if (ax[2][2] < 0) ax = [V.mul(ax[0], -1), ax[1], V.mul(ax[2], -1)];
      const cc = [c[0], c[1], Math.max(c[2], 0.9)];
      K.ell(part, cc, [chord, along, 0.75], (h) => {
        const up = V.dot(K.fr.l(h.n), ax[2]);
        const lp = K.fr.l(V.sub(h.p, K.w(cc))), al = V.dot(lp, ax[1]);
        if (part === 'wingtip' && al > -along * 0.1) return { c: up > 0.5 ? C.oTipHi : C.oTip };
        if (up < -0.1) return { c: C.oUnder };
        return { c: up > 0.75 && part === 'wing' ? C.oWingHi : C.oWing };
      }, ax);
    }
  }
  // talons
  const feet = [];
  for (const s of [-1, 1]) {
    const hip = pitch([s * 1.4, 0.4, z0 - 2.8]);
    let foot = null;
    if (P.talons === 'hang') foot = [s * 1.9, 1.6, z0 - 7.2];
    else if (P.talons === 'thrust') foot = [s * 3.0, 6.4, Math.max(0.8, z0 - 5.0)];
    else if (P.talons === 'down') foot = [s * 1.4, 1.6, 0.6];
    else if (P.talons === 'sit') foot = [s * 1.6, 1.8, 0.4];
    else foot = pitch([s * 1.2, 1.4, z0 - 4.6]);
    if (P.talons === 'hang' || P.talons === 'thrust' || P.talons === 'down') K.cap('leg', hip, foot, P.talons === 'thrust' ? 1.1 : 0.95, () => ({ c: C.oLeg }));
    feet.push([foot, s, V.unit(V.sub(foot, hip))]);
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  // claws: dark hooks off each foot, three spread wide when thrust at the viewer
  for (const [foot, s, dir] of feet) {
    if (P.talons === 'tuck' || P.talons === 'sit') continue;
    const n = P.talons === 'thrust' ? [-1, 0, 1] : [-0.6, 0.6], len = P.talons === 'thrust' ? 2.4 : 1.7;
    for (const o of n) inkStroke(cast, [K.w(foot), K.w(V.add(foot, V.add(V.mul(dir, len), [o * 0.9 + s * 0.2, 0, -0.4])))], { name: 'claw', width: 1, paint: () => ({ c: C.oClaw, n: [0, 0] }) });
  }
  const buf = finish(cast);
  // eyes: two ember points where the face shows, shut in the collapse; a dark beak between
  const eyeAt = (r, f, z) => K.w(V.add(hc, V.add(V.mul(hside, r), V.add(V.mul(hfwd, f), V.mul(hup, z)))));
  for (const r of [-1.5, 1.5]) accent(cast, buf, S, eyeAt(r, 3.15, 0.5), ['head'], P.eyes ? { c: C.eye, e: EYE_E } : { c: C.eyeOut });
  accent(cast, buf, S, eyeAt(0, 3.4, -0.7), ['head'], { c: C.oBeak });
  floorGlow(buf);
  if (anim === 'recover') groundShadow(buf, S, [[K.w([0, 1, 0]), 8, 2.6]]);
  return buf;
}

// =============================================================================================
// SCORPION: a wide low body of plates, two heavy claws forward, a segmented tail with an ember
// sting. The tail curls to one side over the back, so from every facing it is a curved chain
// beside the body, never a pillar behind it.
// =============================================================================================
function scorpionPose(anim, k) {
  const base = { pull: 0, slump: 0, claw: [0, 0], spread: 0.22, open: 0.25, clawZ: 0, walk: -1, legOut: 9.2, legKnee: 1.9, eyes: true, glow: true };
  if (anim === 'move') return { ...base, spread: 0.42, claw: [0.2 * Math.cos(k * Math.PI / 2), 0.2 * Math.sin(k * Math.PI / 2)], walk: k, tail: [[9.5, -14, 9], [10.5, -4, 12]] };
  // the gather: tail drawn up and back, claws lifted and opening
  if (anim === 'tele' && k === 0) return { ...base, pull: -1.5, slump: -0.4, spread: 0.45, open: 0.8, clawZ: 2.4, tail: [[9, -17, 11], [8, -10, 14.5]] };
  // the coil: pulled back, crouched, both claws planted wide on the ground, the tail whipped
  // out sideways and low, wound up for the sweep
  if (anim === 'tele') return { ...base, pull: -3.5, slump: 0.5, spread: 1.05, open: 1.0, clawZ: -1.8, legOut: 10.2, tail: [[13, -13, 5], [17, -1, 3]] };
  // the sweep: the tail swings low all the way round the body
  if (anim === 'strike') return { ...base, slump: 0.3, spread: -0.1, open: 0.1, clawZ: -0.6, legOut: 10, tail: k ? [[-14, 8, 4], [-14, -7, 2.5]] : [[14, 6, 4], [2, 17, 2.5]] };
  // collapse: belly on the ground, legs and claws splayed flat, the tail limp with its sting down, eyes dark
  const down = { ...base, slump: 1.8, spread: 0.7, open: 0.5, clawZ: -1.6, legOut: 11.5, legKnee: 0.2, eyes: false, glow: false, tail: [[-5, -17, 3], [-9, -21, 0.6]] };
  return k === 1 ? down : { ...mix(scorpionPose('move', 0), down, 0.5), walk: -1, eyes: false, glow: false };
}

function bakeScorpion(p) {
  const S = CREATURE_SIZE.scorpion, anim = CREATURE_ANIMS.scorpion[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.scorpion[anim], p.frame), P = scorpionPose(anim, k), K = kit(p.facing, 1.18, P.pull);
  const zb = 3.1 - P.slump, sq = anim === 'recover' ? 1 - P.slump * 0.15 : 1;
  // carapace and abdomen plates, each its own part so the joins draw; one stone ridge along them
  K.ell('cara', [0, 3.0, zb + 0.2], [4.7, 3.8, 2.4 * sq], plate(C.sTop, C.sSide, C.sUnder, C.sRidge));
  const terg = [[0.1, 5.6], [-2.5, 5.5], [-4.9, 5.0], [-7.1, 4.1], [-8.9, 3.0]];
  terg.forEach(([f, a], i) => K.ell(`terg${i}`, [0, f, zb - i * 0.12], [a * (2 - sq), 1.75, (2.2 - i * 0.1) * sq], plate(i % 2 ? C.sTop2 : C.sTop, C.sSide, C.sUnder, C.sRidge)));
  // claws: upper arm, forearm, a heavy chela and two fingers
  for (const [si, s] of [[0, -1], [1, 1]]) {
    const yaw = s * (P.spread + 0.08) + P.claw[si];
    const sh = [s * 3.4, 5.2, zb + 0.3];
    const turn = (q) => { const dx = q[0] - sh[0], dy = q[1] - sh[1], c = Math.cos(yaw), sn = Math.sin(yaw); return [sh[0] + dx * c + dy * sn, sh[1] - dx * sn + dy * c, q[2]]; };
    const cz = Math.max(1.2, zb + P.clawZ);
    const elbowP = turn([s * 7.2, 7.4, cz + 1.4]), wrist = turn([s * 6.6, 10.6, cz + 0.6]);
    const chelaC = turn([s * 6.5, 12.6, cz + 0.6]), tipDir = V.unit(V.sub(chelaC, wrist));
    K.cap(`arm${si}`, sh, elbowP, 1.2, plate(C.sTop, C.sSide, C.sUnder));
    K.cap(`arm${si}`, elbowP, wrist, 1.35, plate(C.sTop, C.sSide, C.sUnder));
    const cax = axesAlong(tipDir);
    K.ell(`chela${si}`, chelaC, [2.7, 3.3, 2.1], plate(C.sClaw, C.sSide, C.sUnder, C.sClawHi), cax);
    const base = V.add(chelaC, V.mul(tipDir, 2.5));
    for (const o of [-1, 1]) {
      const fTip = V.add(base, V.add(V.mul(tipDir, 3.0), V.mul(cax[0], o * (0.4 + P.open * 1.4))));
      K.cap(`finger${si}`, V.add(base, V.mul(cax[0], o * 0.7)), fTip, 0.75, () => ({ c: o * s > 0 ? C.sFingerHi : C.sFinger }));
    }
  }
  // tail: a chain of separate segments along a curve from the last plate, thinning to the sting.
  // At rest it curls to the side away from the viewer, so it shows beside or behind the body
  // and never lies across it (a mirror the player cannot see, since the side swaps by facing)
  const away = K.fr.R[1] > 0.3 && (anim === 'move' || k === 0) && anim !== 'strike' ? -1 : 1;
  const B = [0, -9.6, zb + 0.6], [Cc, T] = P.tail.map((q) => [q[0] * away, q[1], q[2]]);
  const bez = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * B[i] + 2 * (1 - t) * t * Cc[i] + t * t * T[i]);
  const NS = 6, segs = [];
  for (let i = 0; i <= NS; i++) segs.push(bez(0.05 + 0.85 * (i / NS)));
  for (let i = 0; i < NS; i++) {
    const a = segs[i], b = segs[i + 1], d = V.sub(b, a), l = V.len(d), r = 1.75 - i * 0.1;
    const c = V.add(a, V.mul(d, 0.5));
    c[2] = Math.max(c[2], r * 0.8);
    K.ell(`tail${i}`, c, [r, l * 0.56, r * 0.9], plate(i % 2 ? C.sTop2 : C.sTop, C.sSide, C.sUnder, C.sRidge), axesAlong(d));
  }
  const tEnd = bez(0.95), tDir = V.unit(V.sub(bez(1), bez(0.88)));
  const vesicle = V.add(tEnd, V.mul(tDir, 0.6));
  vesicle[2] = Math.max(vesicle[2], 1.3);
  K.ell('telson', vesicle, [1.6, 1.9, 1.5], P.glow ? plate(C.sStingHi, C.sSting, C.sSting) : plate(C.sTop, C.sSide, C.sUnder), axesAlong(tDir));
  // legs: four pairs, inked, knees high; a tetrapod walk; flat out in the collapse
  const legs = [];
  const hipsF = [1.6, -0.6, -2.8, -5.0], lean = [1.6, 0.4, -0.8, -1.8];
  for (let j = 0; j < 4; j++) for (const s of [-1, 1]) {
    const group = (j + (s > 0 ? 1 : 0)) % 2;
    const ph = P.walk * Math.PI / 2 + group * Math.PI + Math.PI / 4, step = P.walk < 0 ? 0 : Math.cos(ph);
    const lift = P.walk >= 0 && Math.sin(ph) > 0.3 ? 1.2 : 0;
    const hip = [s * 4.0, hipsF[j], zb - 0.4];
    const knee = [s * (P.legOut * 0.78), hipsF[j] + lean[j] * 0.8 + step * 0.6, Math.max(0.4, zb + P.legKnee - 1.2) + (P.legKnee > 1 ? 1.2 : 0)];
    const foot = [s * P.legOut, hipsF[j] + lean[j] * 1.6 + step * 1.9, lift];
    legs.push([hip, knee, foot]);
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.5 ? C.sLegHi : C.sLeg, n: [0, 0.2] }) });
  // the sting
  const st0 = V.add(vesicle, V.mul(tDir, 1.6)), st1 = V.add(st0, V.add(V.mul(tDir, 1.4), [0, 0, -1.2]));
  inkStroke(cast, [K.w(st0), K.w([st1[0], st1[1], Math.max(0, st1[2])])], { name: 'sting', width: 1, paint: () => (P.glow ? { c: C.sStingTip, e: 0.5, n: [0, 0] } : { c: C.sFinger, n: [0, 0] }) });
  const buf = finish(cast);
  // glow on the sting's bulb
  if (P.glow) for (let i = 0; i < buf.w * buf.h; i++) { const c = (buf.color[i * 4] << 16) | (buf.color[i * 4 + 1] << 8) | buf.color[i * 4 + 2]; if (buf.color[i * 4 + 3] && (c === C.sSting || c === C.sStingHi)) buf.data[i * 4 + 1] = Math.max(buf.data[i * 4 + 1], 110); }
  if (P.eyes) for (const s of [-1, 1]) accent(cast, buf, S, K.w([s * 1.0, 5.6, zb + 1.9]), ['cara'], { c: C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, [[K.w([0, -1.5, 0]), 11 * (2 - sq), 4.8]]);
  return buf;
}

// =============================================================================================
const creatureVariants = (name) => {
  const v = [];
  for (const anim of Object.keys(CREATURE_ANIMS[name])) v.push({ facing: [0, 2, 3, 5][v.length % 4], anim, frame: 0 });
  v.push({ facing: 1, anim: 'move', frame: 1 }, { facing: 6, anim: 'move', frame: 3 }, { facing: 4, anim: 'tele', frame: 1 }, { facing: 7, anim: 'recover', frame: 1 });
  // against a wall (the centipede only): bunched as it struck, and lying spent along it
  for (const wall of CREATURE_WALLS[name] ?? []) v.push({ facing: [2, 4, 1, 6][v.length % 4], anim: 'strike', frame: 1, wall }, { facing: [3, 0, 6, 2][v.length % 4], anim: 'recover', frame: 1, wall });
  return v;
};
for (const [name, bake, notes] of [
  ['centipede', bakeCentipede, 'The chaser. A dark warm chain of plates with a pale bone fringe of legs; tele gathers then coils back and rears, fangs spread; strike stretches flat; recover collapses flat and wide in a slack C, head down, eyes dark. With `wall` (px of clear ground ahead of its middle) the strike is bunched against it, front plates closed up and buckled, and the recover lies with its front turned along it; nothing is drawn past the wall.'],
  ['owl', bakeOwl, 'The diver. Ash greys, a pale disc with a dark rim and ember eyes, ear tufts, dark wing-tips; tele 0 spread wide overhead, tele 1 folding into the stoop with talons thrust at the viewer; strike folded; recover face down, wings flung out.'],
  ['scorpion', bakeScorpion, 'The bruiser. Dark cold shell with one stone ridge, two heavy claws, a segmented tail curled to one side with an ember sting; tele 1 tail whipped out sideways and low, claws planted wide; strike sweeps the tail round; recover flat, sting on the ground, eyes dark.'],
]) {
  const S = CREATURE_SIZE[name];
  registerArt({
    id: `mictlan.${name}`,
    kind: 'actor',
    size: { w: S.w, h: S.h },
    anchor: { x: S.ox, y: S.oy },
    params: { facing: 0, anim: 'move', frame: 0, wall: 0 },
    variants: creatureVariants(name),
    notes,
    bake: (p) => bake({ ...p, facing: ((Math.round(p.facing) % FACINGS) + FACINGS) % FACINGS }),
  });
}

// ---- effects ----------------------------------------------------------------------------------
const SHADOW = { w: 32, h: 12 };
registerArt({
  id: 'fx.shadow',
  kind: 'decal',
  size: { w: SHADOW.w, h: SHADOW.h },
  anchor: { x: SHADOW.w / 2, y: SHADOW.h / 2 },
  params: { rx: 7, ry: 3 },
  variants: [{ rx: 7, ry: 3 }, { rx: 5, ry: 2 }, { rx: 10, ry: 4 }, { rx: 15, ry: 5 }],
  notes: 'A soft dark ground ellipse for a flying creature: a dark core and a lighter rim. Fixed buffer, the anchor is its centre for every rx, ry (rx up to 15, ry up to 5).',
  bake(p) {
    const b = new PixelBuf(SHADOW.w, SHADOW.h), cx = SHADOW.w / 2, cy = SHADOW.h / 2;
    const rx = Math.max(1, Math.min(cx - 1, p.rx)), ry = Math.max(1, Math.min(cy - 1, p.ry));
    for (let y = 0; y < SHADOW.h; y++) for (let x = 0; x < SHADOW.w; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry, d = dx * dx + dy * dy;
      if (d > 1) continue;
      b.put(x, y, { c: d < 0.5 ? R('silt', 0) : R('umber', 1), h: 0, n: [0, 0] });
    }
    return b;
  },
});

const SPAWN_FRAMES = 4;
registerArt({
  id: 'fx.spawn',
  kind: 'fx',
  size: { w: 28, h: 32 },
  anchor: { x: 14, y: 26 },
  params: { frame: 0 },
  frames: SPAWN_FRAMES,
  variants: [{ frame: 0 }, { frame: 1 }, { frame: 2 }, { frame: 3 }],
  notes: 'Where an enemy is about to appear: pale bone and stone dust swirling up off the ground, a ring on the ground and motes rising in a turning spiral. Neutral, not threatening.',
  bake(p, rng) {
    const b = new PixelBuf(28, 32), ox = 14, oy = 26, k = clampFrame(SPAWN_FRAMES, p.frame);
    const tones = [R('bone', 3), R('stone', 5), R('bone', 4), R('stone', 6)];
    const dab = (x, y, c, z, wide) => {
      // two pixels side by side (or a 2x2 at the base): never a lone speck
      x = Math.round(x); y = Math.round(y);
      for (const [dx, dy] of wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) if (b.inside(x + dx, y + dy)) b.put(x + dx, y + dy, { c, h: z, e: 0.35, n: [0, 0] });
    };
    // the ground ring: a broken ellipse of dust, widening a little each frame
    const rr = 7 + k * 1.2;
    for (let a = 0; a < Math.PI * 2; a += 0.2) {
      if (Math.sin(a * 3 + k * 1.3) < -0.35) continue;
      dab(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr * 0.45, a > Math.PI ? R('bone', 2) : R('bone', 3), 0, false);
    }
    // two arms of dust winding up off the ground; each frame they turn, climb and thin out
    const gaps = Array.from({ length: 40 }, () => rng.float());
    const top = [7, 12, 16, 19][k];
    for (let arm = 0; arm < 2; arm++) for (let j = 0; j < 20; j++) {
      const u = j / 19, gi = arm * 20 + j;
      if (gaps[gi] < 0.18 + (k === 3 ? u * 0.5 : 0)) continue;           // breaks in the stream
      const ang = arm * Math.PI + u * 3.6 + k * 0.85, rad = (7.5 - u * 4.2) * (1 + k * 0.06), z = u * top;
      const c = z > 11 ? tones[3] : u > 0.45 ? tones[(j + arm) % 2 ? 2 : 1] : tones[(j + arm) % 2 ? 0 : 1];
      dab(ox + Math.cos(ang) * rad, oy + Math.sin(ang) * rad * 0.45 - z, c, z, u < 0.15);
    }
    return b;
  },
});
