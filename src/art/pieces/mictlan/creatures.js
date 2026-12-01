// The creatures the sources tie to the death lord (docs/LORE.md, LL&M 1996): the centipede,
// the owl and the scorpion. Not the human dead, not monsters of spectacle: animals of the dark,
// drawn as cold pale plates over indigo and obsidian, each with one small warm point (its
// eyes, or the owl's beak) and a near-black line like the hero's.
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
export const CREATURE_SIZE = {
  centipede: { w: 64, h: 48, ox: 32, oy: 30 },
  owl: { w: 52, h: 46, ox: 26, oy: 36 },
  scorpion: { w: 76, h: 60, ox: 38, oy: 40 },
};

const C = {
  line: R('umber', 0), shadow: R('silt', 0),
  plateHi: R('ash', 4), plate: R('ash', 3), plateMid: R('ash', 2), plateLo: R('ash', 1),
  steel: R('stone', 5), steelHi: R('stone', 6), steelLo: R('stone', 4),
  under: R('indigo', 2), underLo: R('indigo', 1), deep: R('indigo', 0),
  shell: R('obsidian', 2), shellHi: R('obsidian', 3),
  leg: R('ash', 1), legHi: R('ash', 2),
  eye: R('ember', 6), beak: R('ember', 5),
  disc: R('ash', 4), discLo: R('ash', 3), discRim: R('indigo', 1), owlEye: R('indigo', 0),
  feather: R('stone', 4), featherLo: R('stone', 3), tuft: R('indigo', 2), breast: R('ash', 2), breastLo: R('ash', 1),
  wing: R('ash', 2), wingHi: R('ash', 3), wingBar: R('stone', 3), wingUnder: R('stone', 3),
};
const EYE_E = 0.7, FLOOR_E = 26;

const rampIndex = new Map();
for (const r of Object.values(RAMPS)) r.forEach((c, i) => rampIndex.set(c, [r, i]));
const darker = (c) => { const k = rampIndex.get(c); return k ? k[0][Math.max(0, k[1] - 1)] : c; };
const UP = [0, 0, 1];
const clampFrame = (n, f) => ((Math.floor(f) % n) + n) % n;
const smooth = (t) => t * t * (3 - 2 * t);

/** solids in the figure's own frame, turned to world for one facing */
function kit(facing, scale = 1) {
  const fr = frameFor(facing), solids = [], w = (p) => fr.w(V.mul(p, scale));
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

/** a plate: light where it faces up, mid on its sides, dark underneath */
const plate = (top, side, low, hi) => (h) => ({ c: h.n[2] > 0.82 && hi ? hi : h.n[2] > 0.45 ? top : h.n[2] > -0.15 ? side : low });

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
  if (!ids.includes(cast.part[i]) || Math.abs(cast.near[i] - pt[1]) > 1.6) return false;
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

/** the spine: CN + 1 points from tail to neck, each [right, forward, up-of-centre], plus how fat */
function centipedeSpine(anim, k) {
  const pts = [];
  for (let i = 0; i <= CN; i++) {
    const t = i / CN;
    if (anim === 'move') {
      const ph = k * Math.PI / 2;
      pts.push([2.5 * Math.sin(t * 2.6 * Math.PI - ph) * (0.55 + 0.45 * (1 - t)), (t - 0.55) * 25, 0]);
    } else if (anim === 'tele') {
      // rear two thirds coiled short like a spring; the front third rears up and draws back
      const lift = 10 + k * 1.2;
      // the rear is pushed into a wide sideways zigzag, so the outline changes from every side
      if (t < 0.62) pts.push([3.4 * Math.sin(t * 3.4 * Math.PI) * (1.1 - t), (t - 0.62) * 17 - 0.5 * k, 0]);
      else {
        const u = (t - 0.62) / 0.38;
        // the reared neck bows off to one side, so it shows even end-on to the viewer
        pts.push([3.0 * Math.sin(u * Math.PI * 0.85), -2.4 * Math.sin(u * Math.PI) - 0.5 * k + 0.8 * u, lift * Math.sin(u * Math.PI / 2) ** 1.15]);
      }
    } else if (anim === 'strike') {
      const L = 31 + k * 1.5;
      pts.push([0.35 * Math.sin(t * 5 * Math.PI) * k, (t - 0.42) * L, 0]);
    } else {
      // recover: slack, curled into a C, the head on the ground
      const a0 = -1.9, a1 = 1.9 + k * 0.15, a = a0 + (a1 - a0) * t, rad = 6.4 - t * 0.8;
      pts.push([rad * Math.cos(a) - 2.2, rad * Math.sin(a) * 1.05 - 0.4 * k, 0]);
    }
  }
  return pts;
}

function bakeCentipede(p) {
  const S = CREATURE_SIZE.centipede, anim = CREATURE_ANIMS.centipede[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.centipede[anim], p.frame), K = kit(p.facing);
  const sp = centipedeSpine(anim, k);
  const zc = anim === 'strike' ? 1.4 : anim === 'recover' ? 1.25 : 1.7;
  const legs = [];
  // segments: tail (0) to neck (CN), each its own part so the rig draws the joins
  for (let i = 0; i <= CN; i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(CN, i + 1)], dir = V.sub(b, a);
    const t = i / CN, across = 1.5 + 0.8 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62);
    const c = [sp[i][0], sp[i][1], sp[i][2] + zc];
    const band = i % 2 === 0;
    K.ell(`seg${i}`, c, [across, 1.45, 1.35], plate(band ? C.plate : C.plateMid, band ? C.plateMid : C.plateLo, C.under, band ? C.plateHi : null), axesAlong(dir));
    // legs: one pair per segment, rippling in a wave that runs from tail to head
    const ax = axesAlong(dir), side = ax[0], fwd = ax[1];
    for (const s of [-1, 1]) {
      const ripple = anim === 'move' ? Math.sin(i * 1.25 - k * Math.PI / 2 + (s > 0 ? 0 : Math.PI)) : 0;
      const sweep = anim === 'strike' ? -1.6 : anim === 'tele' ? 0.4 : anim === 'recover' ? 0.6 * Math.sin(i * 2.1) : 0;
      const zOff = c[2] - zc, lifted = zOff > 1.2;
      const root = V.add(c, V.add(V.mul(side, s * across * 0.8), [0, 0, -0.5]));
      const knee = V.add(c, V.add(V.mul(side, s * (across + 2.4)), V.add(V.mul(fwd, 1.0 * ripple + sweep * 0.5), [0, 0, 1.0])));
      const foot = lifted
        ? V.add(c, V.add(V.mul(side, s * (across + 3.4)), V.add(V.mul(fwd, 0.4), [0, 0, -1.6])))
        : [c[0] + side[0] * s * (across + 4.4) + fwd[0] * (1.6 * ripple + sweep), c[1] + side[1] * s * (across + 4.4) + fwd[1] * (1.6 * ripple + sweep), anim === 'recover' && i % 3 === 0 ? 1.4 : 0];
      if (i >= 1) legs.push([root, knee, foot]);
    }
  }
  // head: a dark shield with fangs and two antennae, pointing along the last segment
  const neck = sp[CN], prev = sp[CN - 1];
  let hd = V.unit(V.sub(neck, prev));
  if (anim === 'tele') hd = V.unit([hd[0] * 0.3, 1, 0.15]);       // rearing: the head looks along the facing
  if (anim === 'recover') hd = V.unit([hd[0], hd[1], -0.45]);      // spent: nose to the ground
  const hc = V.add([neck[0], neck[1], neck[2] + zc], V.mul(hd, 2.2));
  if (anim === 'recover') hc[2] = Math.max(1.0, hc[2]);
  const hax = axesAlong(hd);
  K.ell('head', hc, [2.2, 1.9, 1.45], plate(C.shellHi, C.shell, C.underLo, C.steelLo), hax);
  // fangs: two pale hooks either side of the mouth
  for (const s of [-1, 1]) {
    const f0 = V.add(hc, V.add(V.mul(hax[0], s * 1.3), V.mul(hd, 1.5)));
    const f1 = V.add(f0, V.add(V.mul(hax[0], -s * 0.6), V.add(V.mul(hd, 1.6), [0, 0, -0.5])));
    K.cap('fang', f0, f1, 0.55, () => ({ c: C.steelHi }));
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.45 ? C.legHi : C.leg, n: [0, 0.2] }) });
  // antennae and the tail's two cerci
  const tail = sp[0], tailDir = V.unit(V.sub(sp[0], sp[1]));
  const tailC = [tail[0], tail[1], tail[2] + zc];
  for (const s of [-1, 1]) {
    const lift = anim === 'recover' ? 0.2 : anim === 'strike' ? 0.5 : 1.4;
    const a0 = V.add(hc, V.add(V.mul(hax[0], s * 0.9), V.add(V.mul(hd, 1.2), [0, 0, 0.6])));
    const a1 = V.add(a0, V.add(V.mul(hax[0], s * 1.8), V.add(V.mul(hd, 2.6), [0, 0, lift])));
    const a2 = V.add(a1, V.add(V.mul(hax[0], s * 2.0), V.add(V.mul(hd, 1.6), [0, 0, anim === 'recover' ? -1.2 : lift * 0.3])));
    inkStroke(cast, [K.w(a0), K.w(a1), K.w(a2)], { name: 'antenna', width: 1, paint: () => ({ c: C.legHi, n: [0, 0] }) });
    const tax = axesAlong(tailDir);
    const c0 = V.add(tailC, V.add(V.mul(tax[0], s * 0.9), V.mul(tailDir, 0.9)));
    const c1 = V.add(c0, V.add(V.mul(tax[0], s * 1.7), V.add(V.mul(tailDir, 2.6), [0, 0, 0.3])));
    inkStroke(cast, [K.w(c0), K.w(c1)], { name: 'cercus', width: 1, paint: () => ({ c: C.leg, n: [0, 0] }) });
  }
  const buf = finish(cast);
  // eyes: two ember points on the front of the head shield
  for (const s of [-1, 1]) accent(cast, buf, S, K.w(V.add(hc, V.add(V.mul(hax[0], s * 1.15), V.add(V.mul(hd, 1.4), V.mul(hax[2], 0.9))))), ['head'], { c: C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, sp.map((q) => [K.w([q[0], q[1], 0]), 3.0, 1.7]));
  return buf;
}

// =============================================================================================
// OWL: an owl with two ear tufts, a big pale facial disc with two dark eyes, broad wings. Drawn at ground
// level; the game lifts it to its hover height and draws fx.shadow under it.
// =============================================================================================
/** pose per drawing: wing elevation and sweep (radians), body pitch, head turn, how high it sits */
function owlPose(anim, k) {
  const d = Math.PI / 180;
  if (anim === 'move') return [
    { elev: 44 * d, sweep: 8 * d, fold: 0.05, pitch: 0, turn: 0, z: 0, talons: 'tuck' },
    { elev: 14 * d, sweep: -4 * d, fold: 0, pitch: 0.05, turn: 0, z: -0.5, talons: 'tuck' },
    { elev: -32 * d, sweep: 6 * d, fold: 0.15, pitch: 0.08, turn: 0, z: 0.3, talons: 'tuck' },
    { elev: 22 * d, sweep: 34 * d, fold: 0.45, pitch: 0.02, turn: 0, z: 0.2, talons: 'tuck' },
  ][k];
  if (anim === 'tele') return [
    { elev: 80 * d, sweep: 46 * d, fold: 0.05, pitch: -0.4, turn: 0, z: 1.6, talons: 'forward' },
    { elev: 84 * d, sweep: 56 * d, fold: 0.1, pitch: -0.46, turn: 0, z: 2.2, talons: 'forward' },
  ][k];
  if (anim === 'strike') return { elev: 18 * d, sweep: 78 * d, fold: 0.7, pitch: 0.55, turn: 0, z: -0.4, talons: 'down' };
  return [
    { elev: -24 * d, sweep: 22 * d, fold: 0.25, pitch: 0.12, turn: 0.55, z: -2.2, talons: 'sit' },
    { elev: -20 * d, sweep: 26 * d, fold: 0.3, pitch: 0.12, turn: -0.6, z: -2.2, talons: 'sit' },
  ][k];
}

function bakeOwl(p) {
  const S = CREATURE_SIZE.owl, anim = CREATURE_ANIMS.owl[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.owl[anim], p.frame), K = kit(p.facing), P = owlPose(anim, k);
  const z0 = 7.0 + P.z;
  // seen from the side, the wings are swept a little back so they clear the body
  const sweepX = anim === 'strike' || anim === 'tele' ? 0 : 0.85 * Math.abs(Math.sin(p.facing * Math.PI / 4));
  // the body pitches about its centre: forward is +y, so a positive pitch tips the head forward
  const pitch = (q) => { const dz = q[2] - z0, cs = Math.cos(P.pitch), sn = Math.sin(P.pitch); return [q[0], q[1] * cs + dz * sn, z0 + dz * cs - q[1] * sn]; };
  const rotZ = (q, a) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]];
  const bodyAx = [[1, 0, 0], pitch([0, 1, z0]).map((v, i) => v - [0, 0, z0][i]), pitch([0, 0, z0 + 1]).map((v, i) => v - [0, 0, z0][i])];
  // body: a pale streaked breast in front, dark plumage behind
  K.ell('body', pitch([0, 0, z0]), [4.0, 3.6, 4.8], (h) => {
    const l = K.fr.l(h.n);
    return { c: l[1] > 0.35 ? (h.n[2] < -0.2 ? C.breastLo : C.breast) : h.n[2] > 0.4 ? C.feather : C.featherLo };
  }, bodyAx);
  // head, turned on the neck; the disc faces where the head looks
  const hc = pitch([0, 0.5, z0 + 6.0]), turn = P.turn;
  const hfwd = rotZ([0, 1, 0], turn), hside = rotZ([1, 0, 0], turn);
  K.ell('head', hc, [4.0, 3.4, 3.4], (h) => {
    const l = K.fr.l(h.n), f = l[0] * hfwd[0] + l[1] * hfwd[1];
    if (f > 0.42 && l[2] < 0.75) return { c: f > 0.62 ? C.disc : C.discLo };
    if (f > 0.22 && l[2] < 0.8) return { c: C.discRim };
    return { c: h.n[2] > 0.55 ? C.feather : C.featherLo };
  });
  // ear tufts: two dark points over the disc
  for (const s of [-1, 1]) {
    const a = V.add(hc, V.add(V.mul(hside, s * 2.1), [0, 0, 2.5])), b = V.add(hc, V.add(V.mul(hside, s * 3.3), V.add(V.mul(hfwd, -0.6), [0, 0, 5.0])));
    K.cap('tuft', a, b, 0.8, () => ({ c: C.tuft }));
  }
  // wings: an arm and a hand, each a flattened ellipsoid; pale coverts on top, dark beneath
  for (const s of [-1, 1]) {
    const sh = pitch([s * 3.2, -0.4, z0 + 2.0]), sweep = P.sweep + sweepX;
    const ce = Math.cos(P.elev), se = Math.sin(P.elev), cs = Math.cos(sweep), ss = Math.sin(sweep);
    const d1 = V.unit([s * ce * cs, -ce * ss, se]);
    // the hand bends further back and down as the wing folds
    const sw2 = sweep + P.fold * 1.1 + 0.12, el2 = P.elev - P.fold * 0.6;
    const d2 = V.unit([s * Math.cos(el2) * Math.cos(sw2), -Math.cos(el2) * Math.sin(sw2), Math.sin(el2)]);
    const span = 1 - P.fold * 0.35;
    const armC = V.add(sh, V.mul(d1, 3.4 * span)), wrist = V.add(sh, V.mul(d1, 6.6 * span));
    const handC = V.add(wrist, V.mul(d2, 3.9 * span));
    for (const [part, c, d, along, chord] of [['wing', armC, d1, 3.8 * span, 3.4], ['wingtip', handC, d2, 4.3 * span, 2.7]]) {
      let ax = axesAlong(d); ax = [ax[0], ax[1], ax[2]];
      // chord across the wing, thickness through it; keep the coverts' side facing up
      if (ax[2][2] < 0) ax = [V.mul(ax[0], -1), ax[1], V.mul(ax[2], -1)];
      const cc = [c[0], c[1], Math.max(c[2], 0.9)];
      K.ell(part, cc, [chord, along, 0.75], (h) => {
        const up = V.dot(K.fr.l(h.n), ax[2]);
        if (up < -0.1) return { c: C.wingUnder };
        // a dark bar across the flight feathers near the tip
        const lp = K.fr.l(V.sub(h.p, K.w(cc))), along_ = V.dot(lp, ax[1]);
        if (part === 'wingtip' && along_ > along * 0.35) return { c: C.wingBar };
        return { c: up > 0.75 && part === 'wing' ? C.wingHi : C.wing };
      }, [ax[0], ax[1], ax[2]]);
    }
  }
  // talons
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pitch([s * 1.3, 0.4, z0 - 2.8]);
    const foot = P.talons === 'forward' ? [s * 1.8, 5.2, z0 - 2.4] : P.talons === 'down' ? [s * 1.4, 1.6, 0.6] : P.talons === 'sit' ? [s * 1.5, 1.6, 0.4] : pitch([s * 1.2, 1.4, z0 - 4.6]);
    if (P.talons === 'forward' || P.talons === 'down') K.cap('leg', hip, foot, 0.95, () => ({ c: C.plate }));
    legs.push([foot, s]);
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  // claws: short dark hooks off each foot
  for (const [foot, s] of legs) {
    if (P.talons === 'tuck') continue;
    const fd = P.talons === 'forward' ? [0, 1, 0.2] : [0, 0.6, -0.8];
    for (const o of [-0.6, 0.6]) inkStroke(cast, [K.w(foot), K.w(V.add(foot, [s * 0.2 + o, fd[1] * 1.6, fd[2] * 1.6 + (P.talons === 'sit' ? 0.6 : 0)]))], { name: 'claw', width: 1, paint: () => ({ c: C.shell, n: [0, 0] }) });
  }
  const buf = finish(cast);
  // eyes and beak: only where the face shows
  const eyeAt = (r, f, z) => K.w(V.add(hc, V.add(V.mul(hside, r), V.add(V.mul(hfwd, f), [0, 0, z]))));
  accent(cast, buf, S, eyeAt(-1.5, 3.15, 0.5), ['head'], { c: C.owlEye });
  accent(cast, buf, S, eyeAt(1.5, 3.15, 0.5), ['head'], { c: C.owlEye });
  accent(cast, buf, S, eyeAt(0, 3.4, -0.7), ['head'], { c: C.beak, e: EYE_E });
  floorGlow(buf);
  if (anim === 'recover') groundShadow(buf, S, [[K.w([0, 0, 0]), 6.5, 2.4]]);
  return buf;
}

// =============================================================================================
// SCORPION: a wide low body of plates, two heavy claws forward, the tail arched over its back.
// =============================================================================================
function scorpionPose(anim, k) {
  if (anim === 'move') {
    // each claw sways on its own beat, so every drawing of the cycle differs
    return { slump: 0, claw: [0.2 * Math.cos(k * Math.PI / 2), 0.2 * Math.sin(k * Math.PI / 2)], spread: 0, open: 0.25, tail: [[4.5, -15, 14], [3.0, -3, 14.5]], walk: k };
  }
  if (anim === 'tele') return { slump: -0.3, claw: [0, 0], spread: 0.75 + k * 0.1, open: 0.8, clawZ: 2.2, tail: k ? [[3.5, -16, 21], [2.2, -12.5, 22]] : [[3.5, -15, 19], [2.2, -11, 21]], walk: -1 };
  if (anim === 'strike') return { slump: 0.3, claw: [0, 0], spread: 0.5, open: 0.1, clawZ: -1.0, tail: k ? [[0, 2, 24], [0, 19, 1.5]] : [[0, 0, 23], [0, 17.5, 3.5]], walk: -1 };
  return { slump: 1.4, claw: [0.1 * k, -0.08], spread: 0.35, open: 0.4, clawZ: -1.6, tail: [[0, -4, 9], [0.8 + k * 0.4, 13, 1.0]], walk: -1, flat: true };
}

function bakeScorpion(p) {
  const S = CREATURE_SIZE.scorpion, anim = CREATURE_ANIMS.scorpion[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.scorpion[anim], p.frame), K = kit(p.facing, 1.18), P = scorpionPose(anim, k);
  const zb = 3.1 - P.slump;
  // carapace and abdomen plates, each its own part so the joins draw
  K.ell('cara', [0, 3.0, zb + 0.2], [4.7, 3.8, 2.4], plate(C.plate, C.plateMid, C.under, C.plateHi));
  const terg = [[0.1, 5.6], [-2.5, 5.5], [-4.9, 5.0], [-7.1, 4.1], [-8.9, 3.0]];
  terg.forEach(([f, a], i) => K.ell(`terg${i}`, [0, f, zb - i * 0.12], [a, 1.75, 2.2 - i * 0.1], plate(i % 2 ? C.plateMid : C.plate, i % 2 ? C.plateLo : C.plateMid, C.under, i % 2 ? null : C.plateHi)));
  // claws: upper arm, forearm, a heavy chela and two fingers
  for (const [si, s] of [[0, -1], [1, 1]]) {
    const yaw = s * (P.spread + 0.08) + P.claw[si];
    // arms turn about the shoulder in the ground plane; + yaw swings the right claw outward
    const sh = [s * 3.4, 5.2, zb + 0.3];
    const turn = (q) => { const dx = q[0] - sh[0], dy = q[1] - sh[1], c = Math.cos(yaw), sn = Math.sin(yaw); return [sh[0] + dx * c + dy * sn, sh[1] - dx * sn + dy * c, q[2]]; };
    const cz = zb + (P.clawZ ?? 0);
    const elbowP = turn([s * 7.2, 7.4, cz + 1.4]), wrist = turn([s * 6.6, 10.6, cz + 0.6]);
    const chelaC = turn([s * 6.5, 12.6, cz + 0.6]), tipDir = V.unit(V.sub(chelaC, wrist));
    K.cap(`arm${si}`, sh, elbowP, 1.2, plate(C.plate, C.plateMid, C.under));
    K.cap(`arm${si}`, elbowP, wrist, 1.35, plate(C.plateMid, C.plateLo, C.under));
    const cax = axesAlong(tipDir);
    K.ell(`chela${si}`, chelaC, [2.7, 3.3, 2.1], plate(C.plateHi, C.plate, C.plateLo), cax);
    const base = V.add(chelaC, V.mul(tipDir, 2.5));
    for (const o of [-1, 1]) {
      const fTip = V.add(base, V.add(V.mul(tipDir, 3.0), V.mul(cax[0], o * (0.4 + P.open * 1.4))));
      K.cap(`finger${si}`, V.add(base, V.mul(cax[0], o * 0.7)), fTip, 0.75, () => ({ c: o * s > 0 ? C.shellHi : C.shell }));
    }
  }
  // tail: a curve from the last plate, over the back; segments thin toward the sting
  const B = [0, -9.6, zb + 0.6], [Cc, T] = P.tail;
  const bez = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * B[i] + 2 * (1 - t) * t * Cc[i] + t * t * T[i]);
  const NS = 6, segs = [];
  for (let i = 0; i <= NS; i++) segs.push(bez(0.06 + 0.86 * (i / NS)));
  for (let i = 0; i < NS; i++) {
    const r = 1.85 - i * 0.12;
    K.cap(`tail${i}`, segs[i], segs[i + 1], r, plate(i % 2 ? C.plateMid : C.plate, i % 2 ? C.plateLo : C.plateMid, C.under));
  }
  const tEnd = bez(0.95), tDir = V.unit(V.sub(bez(1), bez(0.88)));
  const vesicle = V.add(tEnd, V.mul(tDir, 0.6));
  K.ell('telson', vesicle, [1.6, 1.9, 1.5], plate(C.steelHi, C.steel, C.steelLo), axesAlong(tDir));
  // legs: four pairs, inked, knees high; a tetrapod walk
  const legs = [];
  const hipsF = [1.6, -0.6, -2.8, -5.0], lean = [1.6, 0.4, -0.8, -1.8];
  for (let j = 0; j < 4; j++) for (const s of [-1, 1]) {
    const group = (j + (s > 0 ? 1 : 0)) % 2;
    const ph = P.walk * Math.PI / 2 + group * Math.PI + Math.PI / 4, step = P.walk < 0 ? 0 : Math.cos(ph);
    const lift = P.walk >= 0 && Math.sin(ph) > 0.3 ? 1.2 : 0;
    const out = P.flat ? 10.2 : 9.2;
    const hip = [s * 4.0, hipsF[j], zb - 0.4];
    const knee = [s * 7.2, hipsF[j] + lean[j] * 0.8 + step * 0.6, zb + 1.9 - (P.flat ? 1.6 : 0)];
    const foot = [s * out, hipsF[j] + lean[j] * 1.6 + step * 1.9, lift];
    legs.push([hip, knee, foot]);
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.5 ? C.legHi : C.leg, n: [0, 0.2] }) });
  // the sting
  const st0 = V.add(vesicle, V.mul(tDir, 1.6)), st1 = V.add(st0, V.add(V.mul(tDir, 1.4), [0, 0, -1.2]));
  inkStroke(cast, [K.w(st0), K.w(st1)], { name: 'sting', width: 1, paint: () => ({ c: C.shell, n: [0, 0] }) });
  const buf = finish(cast);
  for (const s of [-1, 1]) accent(cast, buf, S, K.w([s * 1.0, 5.6, zb + 1.9]), ['cara'], { c: C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, [[K.w([0, -1.5, 0]), 11, 4.8]]);
  return buf;
}

// =============================================================================================
const creatureVariants = (name) => {
  const v = [];
  for (const anim of Object.keys(CREATURE_ANIMS[name])) v.push({ facing: [0, 2, 3, 5][v.length % 4], anim, frame: 0 });
  v.push({ facing: 1, anim: 'move', frame: 1 }, { facing: 6, anim: 'move', frame: 3 }, { facing: 4, anim: 'tele', frame: 1 });
  return v;
};
for (const [name, bake, notes] of [
  ['centipede', bakeCentipede, 'The chaser. A chain of pale plates with rippling inked legs, low to the ground; tele rears the front third like a spring, strike stretches flat, recover curls slack with the head down.'],
  ['owl', bakeOwl, 'The diver. Pale facial disc with two dark eyes and an ember beak, horned tufts, broad wings beating; tele raises the wings high and back with talons forward, strike folds them, recover sits dazed on the ground.'],
  ['scorpion', bakeScorpion, 'The bruiser. Wide low plates, two heavy claws forward, the tail arched over the back; tele cocks the tail high and spreads the claws, strike drives the tail past the head, recover lies slumped with the sting on the ground.'],
]) {
  const S = CREATURE_SIZE[name];
  registerArt({
    id: `mictlan.${name}`,
    kind: 'actor',
    size: { w: S.w, h: S.h },
    anchor: { x: S.ox, y: S.oy },
    params: { facing: 0, anim: 'move', frame: 0 },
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
