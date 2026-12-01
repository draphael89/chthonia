// The creatures the sources tie to the death lord (docs/LORE.md, LL&M 1996) and the Passage Boss
// Xochitonal (FC 3 App. fol. 25v):
//   - Centipede (petlazolcoatl): dark warm silt/umber plates, bone ridge & clean paired legs
//   - Owl (tecolotl): ash-grey plumage, scalloped indigo primary wing-tips, heart disc, tail fan
//   - Scorpion (colotl): glossy obsidian armor, stone ridges, heavy curved pincers, ember sting
//   - Cave Spider (tocatl): 8-legged obsidian/indigo arachnid, pale bone markings, four ember eyes
//   - Underworld Bat (tzinacan): dark leathery scalloped wings, bone wing-spars, tall pointed ears
//   - Xochitonal: large multi-part verdigris-jade armored lizard of the passage with bone dorsal
//     spines, expressive hinged jaws, clawed sprawl-gait limbs, and sweeping articulated tail
//
// Strict rules: DOM-free, 100% on-palette (RAMPS only, zero DANGER pixels!), zero orphan clutter,
// clean normal-mapped specular depth, and optional `elite: true` bone/amber crest accents.
//
// What each state says from the body alone, before the ground telegraph:
//   move      circling, waiting its turn
//   tele 0    gather; tele 1 coiled extreme, weapon/fangs/wings cocked
//   strike    the attack itself (centipede: 0 stretched, 1 recoil compression, 2 wall-bunched coil)
//   recover 1 collapse: lower and wider than move, head/sting/wings down, eyes dark
//   recover 0 half way there (also the struck/death-dissolve drawing)
//   roar      (Xochitonal Phase 2): reared skyward, jaws flung wide, dorsal spines ablaze

import { registerArt } from '../../registry.js';
import { castFigure, cleanup, inkStroke, frameFor, V, FACINGS } from '../../rig.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { RAMPS } from '../../../engine/palette.js';
import { R, KY } from '../../paintkit.js';

/** frame counts per animation: a contract with the game code */
export const CREATURE_ANIMS = {
  centipede: { move: 4, tele: 2, strike: 3, recover: 2 },
  owl: { move: 4, tele: 2, strike: 1, recover: 2 },
  scorpion: { move: 4, tele: 2, strike: 2, recover: 2 },
  spider: { move: 4, tele: 2, strike: 2, recover: 2 },
  bat: { move: 4, tele: 2, strike: 2, recover: 2 },
  xochitonal: { move: 4, tele: 2, strike: 3, recover: 2, roar: 2 },
};

/**
 * Drawn against a wall: how many px of ground ahead of its middle, the way it faces, the wall stands;
 * tightest last (`wall` param; 0 or absent is the plain drawing). Only the centipede has these (D-49).
 */
export const CREATURE_WALLS = { centipede: [20, 14, 10, 7, 4] };

/** buffer size and anchor (the ground point under the body's centre) */
export const CREATURE_SIZE = {
  centipede: { w: 64, h: 48, ox: 32, oy: 30 },
  owl: { w: 52, h: 46, ox: 26, oy: 36 },
  scorpion: { w: 76, h: 60, ox: 38, oy: 40 },
  spider: { w: 54, h: 44, ox: 27, oy: 28 },
  bat: { w: 52, h: 46, ox: 26, oy: 36 },
  xochitonal: { w: 112, h: 84, ox: 56, oy: 56 },
};

/** merge-safe jade ramp accessor: uses RAMPS.jade once merged, verdigris water/reed fallback standalone */
const J = (i, fbRamp, fbIdx) => (RAMPS.jade ? R('jade', i) : R(fbRamp, fbIdx));

const C = {
  line: R('umber', 0), shadow: R('silt', 0),
  eye: R('ember', 6), eyeHot: R('amber', 4), eyeOut: R('indigo', 0),
  // elite crest & gilded bone accents (100% on-palette, zero DANGER)
  elHorn: R('bone', 5), elTip: R('amber', 3), elRidge: R('amber', 2), elGlow: R('ember', 5),
  // centipede: glossy warm umber/silt plates with clean bone/silt legs
  cTop: R('silt', 4), cTop2: R('umber', 3), cRidge: R('umber', 5), cSide: R('silt', 3), cUnder: R('silt', 1),
  cHead: R('umber', 2), cHeadHi: R('umber', 4), cHeadLo: R('silt', 1),
  cLeg: R('silt', 5), cLegHi: R('bone', 3), cFang: R('bone', 5), cFangTip: R('bone', 6),
  // scorpion: high-contrast obsidian carapace, crisp stone dorsal plates, glowing ember sting
  sTop: R('obsidian', 3), sTop2: R('indigo', 3), sRidge: R('stone', 6), sSide: R('obsidian', 2), sUnder: R('indigo', 1),
  sClaw: R('obsidian', 4), sClawHi: R('obsidian', 5), sFinger: R('indigo', 2), sFingerHi: R('stone', 5),
  sLeg: R('stone', 4), sLegHi: R('stone', 5),
  sSting: R('ember', 3), sStingHi: R('ember', 5), sStingTip: R('ember', 6),
  // owl: ash-grey plumage, heart facial disc, indigo primary wingtips & tail fan
  oBreast: R('ash', 3), oBreastBar: R('ash', 2), oBreastLo: R('ash', 1), oBack: R('ash', 2), oBackLo: R('ash', 0),
  oDisc: R('bone', 4), oDiscLo: R('ash', 3), oRim: R('indigo', 1), oTuft: R('indigo', 2), oBeak: R('stone', 3),
  oWing: R('ash', 2), oWingHi: R('ash', 3), oTip: R('indigo', 1), oTipHi: R('indigo', 2), oUnder: R('ash', 0),
  oLeg: R('ash', 3), oClaw: R('indigo', 0),
  // spider (tocatl): dark obsidian/indigo chitin, crisp pale bone markings & fangs, stone-chitin legs
  pCara: R('obsidian', 3), pCaraHi: R('obsidian', 4), pCaraLo: R('obsidian', 1),
  pAbd: R('indigo', 2), pAbdLo: R('indigo', 0), pMark: R('bone', 4), pMarkHi: R('bone', 5),
  pLegHi: R('stone', 5), pLeg: R('obsidian', 3), pFang: R('bone', 5), pSpin: R('bone', 2),
  // bat (tzinacan): nocturnal indigo/obsidian leathery scalloped wings, furred ash-indigo torso, bone wing-spars
  bBody: R('indigo', 2), bChest: R('ash', 1), bBodyLo: R('indigo', 0),
  bEar: R('indigo', 3), bEarIn: R('ash', 2), bWing: R('indigo', 1), bWingHi: R('indigo', 3), bWingLo: R('obsidian', 0),
  bSpar: R('stone', 4), bSparHi: R('bone', 3), bFang: R('bone', 5),
  // Xochitonal (blue-green passage lizard): verdigris-jade scales, moss-jade bands, bone spines, amber eyes
  xScale: J(3, 'water', 5), xScale2: J(1, 'reed', 2), xRidge: J(5, 'water', 6), xSide: J(2, 'water', 4), xUnder: J(0, 'water', 2),
  xBelly: R('silt', 4), xBellyLo: R('silt', 2),
  xHead: J(3, 'water', 5), xHeadHi: J(5, 'water', 6), xJaw: J(1, 'water', 3),
  xSpine: R('bone', 4), xSpineHi: R('bone', 5), xClaw: R('bone', 5), xTooth: R('bone', 6),
  xThroat: R('ember', 4), xThroatHi: R('amber', 3),
};
const EYE_E = 0.72, FLOOR_E = 26;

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
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
    const o = {};
    for (const k of Object.keys(b)) o[k] = k in a ? mix(a[k], b[k], u) : b[k];
    return o;
  }
  return b;
}

/** solids in the figure's own frame, turned to world for one facing; `pull` moves it along its forward axis */
function kit(facing, scale = 1, pull = 0) {
  const fr = frameFor(facing), solids = [], w = (p) => fr.w(V.mul([p[0], p[1] + pull, p[2]], scale));
  return {
    fr, w, solids,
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

/** a plated chitin/scale material with optional normal-mapped specular sheen */
const plate = (top, side, low, ridge, spec = 0.25, gloss = 0.6) => (h) => ({
  c: h.n[2] > 0.86 && ridge ? ridge : h.n[2] > 0.44 ? top : h.n[2] > -0.15 ? side : low,
  s: h.n[2] > 0.44 ? spec : spec * 0.35,
  g: gloss,
});

/** after the cast: every pixel keeps a little light of its own so dark foes never vanish */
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
 * Place a small accent (an eye, beak, jewel) at a world point, only where that point is the visible
 * surface of the named part: never on a back facing, never through another part.
 */
function accent(cast, buf, S, pt, partNames, spec) {
  const x = Math.floor(S.ox + pt[0]), y = Math.floor(S.oy + pt[1] * KY - pt[2]);
  if (!buf.inside(x, y)) return false;
  const i = y * buf.w + x, ids = partNames.map((n) => cast.names.indexOf(n));
  if (!ids.includes(cast.part[i]) || Math.abs(cast.near[i] - pt[1]) > 2.2) return false;
  const q = buf.get(x, y); if (!q) return false;
  buf.put(x, y, { ...q, c: spec.c, e: spec.e ?? q.e, n: q.n });
  return true;
}

/** add twin bone-and-amber elite crown horns on a creature's head/carapace */
function addEliteCrown(K, anchor, sideAx, fwdAx, upAx, spread, len, r = 0.72) {
  for (const s of [-1, 1]) {
    const b0 = V.add(anchor, V.add(V.mul(sideAx, s * spread), V.mul(upAx, 0.8)));
    const b1 = V.add(b0, V.add(V.mul(sideAx, s * (spread * 0.75)), V.add(V.mul(fwdAx, -len * 0.35), V.mul(upAx, len))));
    K.cap('crown', b0, b1, r, (h) => ({ c: h.n[2] > 0.55 ? C.elTip : C.elHorn, e: 0.35, s: 0.5, g: 0.8 }));
  }
}

/** cleanup with the creatures' line colours */
const finish = (cast) => cleanup(cast, { darker, darkest: () => C.line });

// =============================================================================================
// 1. CENTIPEDE (petlazolcoatl): glossy warm umber chain, clean paired legs, crisp wall-bunch.
// =============================================================================================
const CN = 11;

function spineOf(fn) { return Array.from({ length: CN + 1 }, (_, i) => fn(i / CN)); }

function centipedePose(anim, k) {
  const base = { zc: 1.75, flat: 1, wide: 1, legOut: 3.9, legKnee: 1.1, sweep: 0, ripple: 0, hd: 'spine', tilt: 0, fang: 0.3, ant: 1.4, eyes: true, pull: 0 };
  if (anim === 'move') {
    const ph = k * Math.PI / 2;
    return { ...base, ripple: 1, spine: spineOf((t) => [3.1 * Math.sin(t * 2.4 * Math.PI - ph) * (0.6 + 0.4 * (1 - t)), (t - 0.55) * 25, 0]) };
  }
  if (anim === 'tele' && k === 0) {
    return { ...base, pull: -1.5, sweep: 0.5, fang: 0.85, hd: 'facing', tilt: 0.15, spine: spineOf((t) => {
      if (t < 0.7) return [3.6 * Math.sin(t * 2.9 * Math.PI) * (1.05 - t), (t - 0.7) * 20, 0];
      const u = (t - 0.7) / 0.3; return [3.6 * Math.sin(0.7 * 2.9 * Math.PI) * 0.35 * (1 - u), u * 3.2, 4.8 * Math.sin(u * Math.PI / 2)];
    }) };
  }
  if (anim === 'tele') {
    return { ...base, pull: -4, sweep: 0.85, fang: 1.45, hd: 'facing', tilt: 0.75, ant: 2.3, wide: 1.1, spine: spineOf((t) => {
      if (t < 0.6) return [4.8 * Math.sin(t * 3.4 * Math.PI) * (1.15 - t), (t - 0.6) * 15, 0];
      const u = (t - 0.6) / 0.4;
      return [3.6 * Math.sin(u * Math.PI * 0.85), -2.6 * Math.sin(u * Math.PI) + 1.2 * u, 12.2 * Math.sin(u * Math.PI / 2) ** 1.1];
    }) };
  }
  if (anim === 'strike') {
    // 0: full stretched forward bite (fangs thrust aggressively ahead for close-quarters clarity!)
    // 1: intermediate impact/compression recoil (D-49 transition frame: front segments lifting & bunching!)
    // 2: full follow-through / compressed wall-coil hold
    if (k === 0) {
      return { ...base, zc: 1.45, sweep: -1.6, fang: 1.25, fangFwd: 2.1, ant: 0.4, spine: spineOf((t) => [0.25 * Math.sin(t * 4 * Math.PI), (t - 0.41) * 31.5, 0]) };
    }
    if (k === 1) {
      return { ...base, zc: 1.5, sweep: -0.6, fang: 1.4, fangFwd: 1.8, ant: 0.7, hd: 'facing', tilt: -0.1, spine: spineOf((t) => {
        const lift = t > 0.55 ? 2.2 * Math.sin(((t - 0.55) / 0.45) * Math.PI) : 0;
        return [1.1 * Math.sin(t * 4.5 * Math.PI), (t - 0.45) * 28.5, lift];
      }) };
    }
    return { ...base, zc: 1.4, sweep: -1.4, fang: 1.15, ant: 0.5, spine: spineOf((t) => [0.45 * Math.sin(t * 5 * Math.PI), (t - 0.43) * 32.0, 0]) };
  }
  // collapse: rolled flat and wide in a slack C, legs splayed, head on the ground, eyes dark
  const down = { ...base, zc: 0.8, flat: 0.6, wide: 1.25, legOut: 5.8, legKnee: 0.3, sweep: 0, hd: 'spine', tilt: -0.7, fang: 0, ant: 0.2, eyes: false,
    spine: spineOf((t) => { const a = -0.95 + 1.9 * t, rad = 17.2 - t * 1.5; return [rad * Math.cos(a) - 14.4, rad * Math.sin(a), 0]; }) };
  return k === 1 ? down : { ...mix(centipedePose('move', 0), down, 0.5), eyes: false };
}

const C_HEAD = 5.5, C_HEAD_HALF = 2.3;

/**
 * Wall-clipped centipede pose (D-49): front plates rise cleanly into a taut dorsal accordion arch
 * behind the braced head & wide-flared pale fangs rather than collapsing into a muddy flat clump.
 * `k === 1` applies a gentler intermediate recoil arch; `k === 2` holds the tightest compressed coil.
 */
function againstWall(P, c, anim, k, kf, ks) {
  const sp = P.spine, g = Math.hypot(kf, ks), toWall = (q) => kf * q[1] + ks * q[0];
  if (anim === 'strike') {
    const neckY = sp[CN][1], N = (c - C_HEAD * kf - C_HEAD_HALF * Math.abs(ks) - 0.5) / kf;
    if (neckY <= N) return { ...P, wall: c };
    const midRecoil = k === 1;
    const Z = (midRecoil ? 7.5 : 6) + 0.25 * (neckY - N), y0 = N - Z, rho = Z / (neckY - y0);
    const d0 = (neckY - sp[0][1]) / CN;
    const latAmp = (midRecoil ? 0.28 : 0.36) * d0 * Math.sqrt(Math.max(0, 1 - rho * rho));
    const archZ = (midRecoil ? 2.4 : 3.4) * (1 - rho);
    const spine = sp.map((q, i) => {
      if (q[1] <= y0) return q;
      const u = (q[1] - y0) / (neckY - y0), env = Math.sin(u * Math.PI) ** 0.75;
      return [q[0] + latAmp * (i % 2 ? 1 : -1) * env, y0 + (q[1] - y0) * rho, q[2] + archZ * Math.sin(u * Math.PI)];
    });
    // keep fangs clearly extended right up to the stone face (clamped by `lim`), feelers swept back
    return { ...P, wall: c, spine, hd: 'facing', tilt: midRecoil ? -0.05 : -0.18, sweep: P.sweep + 2.0 * (1 - rho), fang: 1.5, fangFwd: 1.1, ant: 1.0, antFwd: -0.7 };
  }
  const N = c - C_HEAD_HALF * g - 1.8;
  return { ...P, wall: c, antFwd: 0.5, spine: sp.map((q) => {
    const ex = (toWall(q) - N) / g; if (ex <= 0) return q;
    return [q[0] - (ks / g) * ex * 1.12 - (kf / g) * ex * 0.95, q[1] - (kf / g) * ex * 1.12 + (ks / g) * ex * 0.95, q[2]];
  }) };
}

function bakeCentipede(p) {
  const S = CREATURE_SIZE.centipede, anim = CREATURE_ANIMS.centipede[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.centipede[anim], p.frame), elite = !!p.elite;
  const walled = p.wall > 0 && (anim === 'strike' || anim === 'recover');
  const fr0 = frameFor(p.facing), fw = fr0.w([0, 1, 0]), sw = fr0.w([1, 0, 0]), dl = Math.hypot(fw[0], fw[1]) || 1, dx = fw[0] / dl, dy = fw[1] / dl;
  const kf = fw[0] * dx + fw[1] * KY * dy, ks = sw[0] * dx + sw[1] * KY * dy;
  const P = walled ? againstWall(centipedePose(anim, k), p.wall, anim, k, kf, ks) : centipedePose(anim, k), K = kit(p.facing, 1, P.pull);
  const lim = (q) => { const over = walled ? kf * q[1] + ks * q[0] - (P.wall - 0.5) : 0; return over > 0 ? [q[0], q[1] - over / kf, q[2]] : q; };
  const sp = P.spine, zc = P.zc;
  const legs = [];
  for (let i = 0; i <= CN; i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(CN, i + 1)], dir = V.sub(b, a);
    const t = i / CN, across = (1.6 + 0.85 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62)) * P.wide;
    const c = [sp[i][0], sp[i][1], sp[i][2] + zc];
    const band = i % 2 === 0;
    const ridgeCol = elite && band ? C.elRidge : C.cRidge;
    K.ell(`seg${i}`, c, [across, 1.5, 1.4 * P.flat], plate(band ? C.cTop : C.cTop2, C.cSide, C.cUnder, ridgeCol, 0.36, 0.68), axesAlong(dir));
    // crisp paired legs (skip crowding segment 0 and neck CN so the head & carapace dominate cleanly!)
    if (i >= 1 && i <= CN - 1) {
      const ax = axesAlong(dir), side = ax[0], fwd = ax[1];
      for (const s of [-1, 1]) {
        const ripple = P.ripple * Math.sin(i * 1.25 - k * Math.PI / 2 + (s > 0 ? 0 : Math.PI));
        const zOff = c[2] - zc, lifted = zOff > 1.3;
        const root = V.add(c, V.add(V.mul(side, s * across * 0.78), [0, 0, -0.45 * P.flat]));
        const knee = V.add(c, V.add(V.mul(side, s * (across + 2.0)), V.add(V.mul(fwd, 0.9 * ripple + P.sweep * 0.45), [0, 0, P.legKnee])));
        const reach = P.legOut + (anim === 'recover' ? 1.0 * Math.sin(i * 2.3 + s) : 0);
        const foot = lifted
          ? V.add(c, V.add(V.mul(side, s * (across + 2.9)), V.add(V.mul(fwd, 0.35 - P.sweep * 0.8), [0, 0, -1.5])))
          : [c[0] + side[0] * s * (across + reach) + fwd[0] * (1.4 * ripple + P.sweep * 0.85), c[1] + side[1] * s * (across + reach) + fwd[1] * (1.4 * ripple + P.sweep * 0.85), 0];
        legs.push([lim(root), lim(knee), lim(foot)]);
      }
    }
  }
  const neck = sp[CN], prev = sp[CN - 1];
  let hd = V.unit(V.sub(neck, prev));
  hd = P.hd === 'facing' ? V.unit([hd[0] * 0.3, 1, P.tilt]) : V.unit([hd[0], hd[1], hd[2] + P.tilt]);
  const hc = V.add([neck[0], neck[1], neck[2] + zc], V.mul(hd, 2.25));
  hc[2] = Math.max(anim === 'recover' ? 0.9 : 1.25, hc[2]);
  const hax = axesAlong(hd);
  K.ell('head', hc, [2.5, 2.0, 1.55], plate(C.cHeadHi, C.cHead, C.cHeadLo, elite ? C.elTip : C.cRidge, 0.42, 0.72), hax);
  if (elite) addEliteCrown(K, hc, hax[0], hd, hax[2], 1.4, 2.6, 0.65);
  // bold curved bone fangs (clear even end-on!)
  for (const s of [-1, 1]) {
    const f0 = V.add(hc, V.add(V.mul(hax[0], s * 1.4), V.mul(hd, 1.5)));
    const f1 = lim(V.add(f0, V.add(V.mul(hax[0], s * (P.fang * 1.2 - 0.45)), V.add(V.mul(hd, P.fangFwd ?? 1.8), V.mul(hax[2], P.fang * 0.8 - 0.4)))));
    K.cap('fang', f0, f1, 0.65, (h) => ({ c: h.n[2] > 0.3 ? C.cFangTip : C.cFang, s: 0.4, g: 0.7 }));
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.5 ? C.cLegHi : C.cLeg, n: [0, 0.2] }) });
  const tailDir = V.unit(V.sub(sp[0], sp[1])), tailC = [sp[0][0], sp[0][1], sp[0][2] + zc];
  for (const s of [-1, 1]) {
    const a0 = V.add(hc, V.add(V.mul(hax[0], s * 0.95), V.add(V.mul(hd, 1.2), [0, 0, 0.6])));
    const af = P.antFwd ?? 1;
    const a1 = V.add(a0, V.add(V.mul(hax[0], s * 1.7), V.add(V.mul(hd, 2.5 * af), [0, 0, P.ant])));
    const a2 = V.add(a1, V.add(V.mul(hax[0], s * 1.8), V.add(V.mul(hd, 1.5 * af), [0, 0, anim === 'recover' ? -1.2 : P.ant * 0.3])));
    inkStroke(cast, [K.w(lim(a0)), K.w(lim(a1)), K.w(lim(a2))], { name: 'antenna', width: 1, paint: () => ({ c: C.cLegHi, n: [0, 0] }) });
    const tax = axesAlong(tailDir);
    const c0 = V.add(tailC, V.add(V.mul(tax[0], s * 0.9), V.mul(tailDir, 0.9)));
    const c1 = V.add(c0, V.add(V.mul(tax[0], s * 1.6), V.add(V.mul(tailDir, 2.5), [0, 0, 0.3])));
    inkStroke(cast, [K.w(c0), K.w(c1)], { name: 'cercus', width: 1, paint: () => ({ c: C.cLeg, n: [0, 0] }) });
  }
  const buf = finish(cast);
  if (P.eyes) for (const s of [-1, 1]) accent(cast, buf, S, K.w(V.add(hc, V.add(V.mul(hax[0], s * 1.2), V.add(V.mul(hd, 1.5), V.mul(hax[2], 0.9))))), ['head'], { c: elite ? C.eyeHot : C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, sp.filter((q) => !walled || kf * q[1] + ks * q[0] + Math.hypot(2.8 * P.wide * dx, 1.6 * dy) <= P.wall).map((q) => [K.w([q[0], q[1], 0]), 2.8 * P.wide, 1.6]));
  return buf;
}

// =============================================================================================
// 2. OWL (tecolotl): sculpted raptor silhouette, fanned indigo primaries, heart disc, tail fan.
// =============================================================================================
function owlPose(anim, k) {
  const base = { elev: 0, sweep: 0, fold: 0, pitch: 0, turn: 0, z: 0, talons: 'tuck', span: 1, eyes: true };
  if (anim === 'move') return [
    { ...base, elev: 44 * D, sweep: 8 * D, fold: 0.05 },
    { ...base, elev: 14 * D, sweep: -4 * D, pitch: 0.05, z: -0.5 },
    { ...base, elev: -30 * D, sweep: 6 * D, fold: 0.15, pitch: 0.08, z: 0.3 },
    { ...base, elev: 22 * D, sweep: 34 * D, fold: 0.45, pitch: 0.02, z: 0.2 },
  ][k];
  if (anim === 'tele' && k === 0) return { ...base, elev: 26 * D, sweep: -14 * D, fold: 0, pitch: 0.3, z: 2.5, talons: 'hang', span: 1.2 };
  if (anim === 'tele') return { ...base, elev: 8 * D, sweep: 60 * D, fold: 0.5, pitch: 0.42, z: 1.0, talons: 'thrust', span: 0.95 };
  if (anim === 'strike') return { ...base, elev: 18 * D, sweep: 78 * D, fold: 0.7, pitch: 0.55, z: -0.4, talons: 'down' };
  const down = { ...base, elev: -16 * D, sweep: 10 * D, fold: 0, pitch: 1.2, turn: 0.35, z: -3.6, talons: 'sit', span: 0.95, eyes: false };
  return k === 1 ? down : { ...mix(owlPose('move', 1), down, 0.5), talons: 'sit', eyes: false };
}

function bakeOwl(p) {
  const S = CREATURE_SIZE.owl, anim = CREATURE_ANIMS.owl[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.owl[anim], p.frame), elite = !!p.elite, K = kit(p.facing), P = owlPose(anim, k);
  const z0 = 7.0 + P.z;
  const sweepX = (anim === 'move' ? 0.85 : anim === 'tele' && k === 0 ? 0.7 : 0) * Math.abs(Math.sin(p.facing * Math.PI / 4));
  const pitch = (q) => { const dz = q[2] - z0, cs = Math.cos(P.pitch), sn = Math.sin(P.pitch); return [q[0], q[1] * cs + dz * sn, z0 + dz * cs - q[1] * sn]; };
  const rotZ = (q, a) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]];
  const bodyAx = [[1, 0, 0], V.sub(pitch([0, 1, z0]), [0, 0, z0]), V.sub(pitch([0, 0, z0 + 1]), [0, 0, z0])];
  // tapered avian torso with clean horizontal plumage barring on chest
  K.ell('body', pitch([0, 0, z0]), [3.9, 3.5, 4.9], (h) => {
    const l = K.fr.l(h.n), front = V.dot(l, bodyAx[1]);
    if (front > 0.32) {
      const bar = Math.floor(h.z * 0.55) % 2 === 0;
      return { c: h.n[2] < -0.22 ? C.oBreastLo : bar ? C.oBreast : C.oBreastBar };
    }
    return { c: h.n[2] > 0.42 ? C.oBack : C.oBackLo };
  }, bodyAx);
  // fanned tail feathers behind the body (eliminates blocky cylinder look from north/side!)
  const tailC = pitch([0, -4.1, z0 - 2.6]);
  K.ell('tail', [tailC[0], tailC[1], Math.max(1.0, tailC[2])], [3.2, 2.8, 0.75], (h) => ({
    c: h.n[2] > 0.25 ? C.oTipHi : C.oTip,
  }), bodyAx);
  // broad feathered head & bright heart-shaped facial disc with sharp indigo ruff
  const hc = pitch([0, 0.6, z0 + 5.8]), turn = P.turn;
  const hfwd = V.unit(V.sub(pitch(V.add([0, 0.6, z0 + 5.8], rotZ([0, 1, 0], turn))), hc)), hside = rotZ([1, 0, 0], turn);
  const hup = V.unit(V.sub(pitch([0, 0, z0 + 1]), [0, 0, z0]));
  K.ell('head', hc, [4.2, 3.5, 3.4], (h) => {
    const l = K.fr.l(h.n), f = V.dot(l, hfwd), up = V.dot(l, hup);
    if (f > 0.42) return { c: f > 0.65 && up > -0.2 ? C.oDisc : C.oDiscLo };
    if (f > 0.18) return { c: C.oRim };
    return { c: h.n[2] > 0.52 ? C.oBack : C.oBackLo };
  });
  // sculpted ear tufts (crowned with amber-bone plumes on Elite!)
  for (const s of [-1, 1]) {
    const a = V.add(hc, V.add(V.mul(hside, s * 2.0), V.mul(hup, 2.4)));
    const b = V.add(hc, V.add(V.mul(hside, s * (elite ? 3.8 : 3.4)), V.add(V.mul(hfwd, -0.5), V.mul(hup, elite ? 5.6 : 5.0))));
    K.cap('tuft', a, b, 0.85, () => ({ c: elite ? C.elTip : C.oTuft, e: elite ? 0.35 : 0 }));
  }
  // layered raptor wings + notched primary wingtip feathers
  for (const s of [-1, 1]) {
    const sh = pitch([s * 3.2, -0.4, z0 + 2.0]), sweep = P.sweep + sweepX;
    const ce = Math.cos(P.elev), se = Math.sin(P.elev), cs = Math.cos(sweep), ss = Math.sin(sweep);
    const d1 = V.unit([s * ce * cs, -ce * ss, se]);
    const sw2 = sweep + P.fold * 1.1 + 0.12, el2 = P.elev - P.fold * 0.6;
    const d2 = V.unit([s * Math.cos(el2) * Math.cos(sw2), -Math.cos(el2) * Math.sin(sw2), Math.sin(el2)]);
    const span = (1 - P.fold * 0.35) * P.span;
    const armC = V.add(sh, V.mul(d1, 3.5 * span)), wrist = V.add(sh, V.mul(d1, 6.6 * span));
    const handC = V.add(wrist, V.mul(d2, 3.8 * span));
    for (const [part, c, d, along, chord] of [['wing', armC, d1, 3.9 * span, 3.5], ['wingtip', handC, d2, 4.3 * span, 2.8]]) {
      let ax = axesAlong(d);
      if (ax[2][2] < 0) ax = [V.mul(ax[0], -1), ax[1], V.mul(ax[2], -1)];
      const cc = [c[0], c[1], Math.max(c[2], 0.9)];
      K.ell(part, cc, [chord, along, 0.75], (h) => {
        const up = V.dot(K.fr.l(h.n), ax[2]);
        const lp = K.fr.l(V.sub(h.p, K.w(cc))), al = V.dot(lp, ax[1]);
        if (part === 'wingtip' && al > -along * 0.1) return { c: up > 0.5 ? C.oTipHi : C.oTip };
        if (up < -0.1) return { c: C.oUnder };
        if (elite && part === 'wing' && Math.abs(al) < 1.1 && up > 0.5) return { c: C.elHorn };
        return { c: up > 0.72 && part === 'wing' ? C.oWingHi : C.oWing };
      }, ax);
    }
    // fanned primary pinion tips extending off the wingtip
    if (P.fold < 0.55) {
      const tipBase = V.add(wrist, V.mul(d2, 5.4 * span));
      for (const fi of [-0.6, 0, 0.6]) {
        const pf = V.add(tipBase, V.add(V.mul(d2, 2.1 * span), [0, -1.3 * fi, fi * 0.6]));
        K.cap('pinion', [tipBase[0], tipBase[1], Math.max(0.9, tipBase[2])], [pf[0], pf[1], Math.max(0.9, pf[2])], 0.62, () => ({ c: C.oTip }));
      }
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
  for (const [foot, s, dir] of feet) {
    if (P.talons === 'tuck' || P.talons === 'sit') continue;
    const n = P.talons === 'thrust' ? [-1, 0, 1] : [-0.6, 0.6], len = P.talons === 'thrust' ? 2.4 : 1.7;
    for (const o of n) inkStroke(cast, [K.w(foot), K.w(V.add(foot, V.add(V.mul(dir, len), [o * 0.9 + s * 0.2, 0, -0.4])))], { name: 'claw', width: 1, paint: () => ({ c: C.oClaw, n: [0, 0] }) });
  }
  const buf = finish(cast);
  const eyeAt = (r, f, z) => K.w(V.add(hc, V.add(V.mul(hside, r), V.add(V.mul(hfwd, f), V.mul(hup, z)))));
  for (const r of [-1.55, 1.55]) accent(cast, buf, S, eyeAt(r, 3.2, 0.55), ['head'], P.eyes ? { c: elite ? C.eyeHot : C.eye, e: EYE_E } : { c: C.eyeOut });
  accent(cast, buf, S, eyeAt(0, 3.45, -0.65), ['head'], { c: C.oBeak });
  floorGlow(buf);
  if (anim === 'recover') groundShadow(buf, S, [[K.w([0, 1, 0]), 8, 2.6]]);
  return buf;
}

// =============================================================================================
// 3. SCORPION (colotl): high-contrast glossy obsidian armor, sculpted pincers, ember stinger.
// =============================================================================================
function scorpionPose(anim, k) {
  const base = { pull: 0, slump: 0, claw: [0, 0], spread: 0.24, open: 0.3, clawZ: 0, walk: -1, legOut: 9.0, legKnee: 1.9, eyes: true, glow: true };
  if (anim === 'move') return { ...base, spread: 0.42, claw: [0.2 * Math.cos(k * Math.PI / 2), 0.2 * Math.sin(k * Math.PI / 2)], walk: k, tail: [[9.5, -14, 9], [10.5, -4, 12.2]] };
  if (anim === 'tele' && k === 0) return { ...base, pull: -1.5, slump: -0.4, spread: 0.48, open: 0.85, clawZ: 2.5, tail: [[9, -17, 11], [8, -10, 14.5]] };
  if (anim === 'tele') return { ...base, pull: -3.5, slump: 0.5, spread: 1.05, open: 1.0, clawZ: -1.8, legOut: 10.0, tail: [[13, -13, 5], [17, -1, 3]] };
  if (anim === 'strike') return { ...base, slump: 0.3, spread: -0.1, open: 0.1, clawZ: -0.6, legOut: 9.8, tail: k ? [[-14, 8, 4], [-14, -7, 2.5]] : [[14, 6, 4], [2, 17, 2.5]] };
  const down = { ...base, slump: 1.8, spread: 0.7, open: 0.5, clawZ: -1.6, legOut: 11.2, legKnee: 0.2, eyes: false, glow: false, tail: [[-5, -17, 3], [-9, -21, 0.6]] };
  return k === 1 ? down : { ...mix(scorpionPose('move', 0), down, 0.5), walk: -1, eyes: false, glow: false };
}

function bakeScorpion(p) {
  const S = CREATURE_SIZE.scorpion, anim = CREATURE_ANIMS.scorpion[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.scorpion[anim], p.frame), elite = !!p.elite, P = scorpionPose(anim, k), K = kit(p.facing, 1.18, P.pull);
  const zb = 3.1 - P.slump, sq = anim === 'recover' ? 1 - P.slump * 0.15 : 1;
  const ridge = elite ? C.elTip : C.sRidge;
  K.ell('cara', [0, 3.0, zb + 0.2], [4.8, 3.9, 2.5 * sq], plate(C.sTop, C.sSide, C.sUnder, ridge, 0.5, 0.78));
  if (elite) addEliteCrown(K, [0, 2.5, zb + 1.8 * sq], [1, 0, 0], [0, 1, 0], UP, 2.4, 3.2, 0.72);
  const terg = [[0.1, 5.7], [-2.5, 5.6], [-4.9, 5.1], [-7.1, 4.2], [-8.9, 3.1]];
  terg.forEach(([f, a], i) => K.ell(`terg${i}`, [0, f, zb - i * 0.12], [a * (2 - sq), 1.8, (2.25 - i * 0.1) * sq], plate(i % 2 ? C.sTop2 : C.sTop, C.sSide, C.sUnder, ridge, 0.48, 0.76)));
  for (const [si, s] of [[0, -1], [1, 1]]) {
    const yaw = s * (P.spread + 0.08) + P.claw[si];
    const sh = [s * 3.5, 5.2, zb + 0.3];
    const turn = (q) => { const dx = q[0] - sh[0], dy = q[1] - sh[1], c = Math.cos(yaw), sn = Math.sin(yaw); return [sh[0] + dx * c + dy * sn, sh[1] - dx * sn + dy * c, q[2]]; };
    const cz = Math.max(1.2, zb + P.clawZ);
    const elbowP = turn([s * 7.2, 7.4, cz + 1.4]), wrist = turn([s * 6.6, 10.6, cz + 0.6]);
    const chelaC = turn([s * 6.5, 12.6, cz + 0.6]), tipDir = V.unit(V.sub(chelaC, wrist));
    K.cap(`arm${si}`, sh, elbowP, 1.2, plate(C.sTop, C.sSide, C.sUnder, null, 0.4, 0.7));
    K.cap(`arm${si}`, elbowP, wrist, 1.38, plate(C.sTop, C.sSide, C.sUnder, null, 0.4, 0.7));
    const cax = axesAlong(tipDir);
    K.ell(`chela${si}`, chelaC, [2.75, 3.4, 2.15], plate(C.sClaw, C.sSide, C.sUnder, C.sClawHi, 0.55, 0.82), cax);
    const base = V.add(chelaC, V.mul(tipDir, 2.5));
    for (const o of [-1, 1]) {
      const fTip = V.add(base, V.add(V.mul(tipDir, 3.2), V.mul(cax[0], o * (0.4 + P.open * 1.45))));
      K.cap(`finger${si}`, V.add(base, V.mul(cax[0], o * 0.75)), fTip, 0.78, () => ({ c: o * s > 0 ? C.sFingerHi : C.sFinger, s: 0.45, g: 0.8 }));
    }
  }
  const away = K.fr.R[1] > 0.3 && (anim === 'move' || k === 0) && anim !== 'strike' ? -1 : 1;
  const B = [0, -9.6, zb + 0.6], [Cc, T] = P.tail.map((q) => [q[0] * away, q[1], q[2]]);
  const bez = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * B[i] + 2 * (1 - t) * t * Cc[i] + t * t * T[i]);
  const NS = 6, segs = [];
  for (let i = 0; i <= NS; i++) segs.push(bez(0.05 + 0.85 * (i / NS)));
  for (let i = 0; i < NS; i++) {
    const a = segs[i], b = segs[i + 1], d = V.sub(b, a), l = V.len(d), r = 1.78 - i * 0.1;
    const c = V.add(a, V.mul(d, 0.5));
    c[2] = Math.max(c[2], r * 0.8);
    K.ell(`tail${i}`, c, [r, l * 0.56, r * 0.9], plate(i % 2 ? C.sTop2 : C.sTop, C.sSide, C.sUnder, ridge, 0.48, 0.78), axesAlong(d));
  }
  const tEnd = bez(0.95), tDir = V.unit(V.sub(bez(1), bez(0.88)));
  const vesicle = V.add(tEnd, V.mul(tDir, 0.6));
  vesicle[2] = Math.max(vesicle[2], 1.3);
  K.ell('telson', vesicle, [1.65, 1.95, 1.55], P.glow ? plate(C.sStingHi, C.sSting, C.sSting, C.sStingTip, 0.5, 0.8) : plate(C.sTop, C.sSide, C.sUnder), axesAlong(tDir));
  const legs = [];
  const hipsF = [1.6, -0.6, -2.8, -5.0], lean = [1.6, 0.4, -0.8, -1.8];
  for (let j = 0; j < 4; j++) for (const s of [-1, 1]) {
    const group = (j + (s > 0 ? 1 : 0)) % 2;
    const ph = P.walk * Math.PI / 2 + group * Math.PI + Math.PI / 4, step = P.walk < 0 ? 0 : Math.cos(ph);
    const lift = P.walk >= 0 && Math.sin(ph) > 0.3 ? 1.2 : 0;
    const hip = [s * 4.0, hipsF[j], zb - 0.4];
    const knee = [s * (P.legOut * 0.78), hipsF[j] + lean[j] * 0.8 + step * 0.6, Math.max(0.4, zb + P.legKnee - 1.2) + (P.legKnee > 1 ? 1.2 : 0)];
    const foot = [s * P.legOut, hipsF[j] + lean[j] * 1.6 + step * 1.8, lift];
    legs.push([hip, knee, foot]);
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [a, b, c] of legs) inkStroke(cast, [K.w(a), K.w(b), K.w(c)], { name: 'leg', width: 1, paint: (u) => ({ c: u < 0.5 ? C.sLegHi : C.sLeg, n: [0, 0.2] }) });
  const st0 = V.add(vesicle, V.mul(tDir, 1.6)), st1 = V.add(st0, V.add(V.mul(tDir, 1.5), [0, 0, -1.3]));
  inkStroke(cast, [K.w(st0), K.w([st1[0], st1[1], Math.max(0, st1[2])])], { name: 'sting', width: 1, paint: () => (P.glow ? { c: C.sStingTip, e: 0.65, n: [0, 0] } : { c: C.sFinger, n: [0, 0] }) });
  const buf = finish(cast);
  if (P.glow) for (let i = 0; i < buf.w * buf.h; i++) {
    const c = (buf.color[i * 4] << 16) | (buf.color[i * 4 + 1] << 8) | buf.color[i * 4 + 2];
    if (buf.color[i * 4 + 3] && (c === C.sSting || c === C.sStingHi || c === C.sStingTip)) buf.data[i * 4 + 1] = Math.max(buf.data[i * 4 + 1], 125);
  }
  if (P.eyes) for (const s of [-1, 1]) accent(cast, buf, S, K.w([s * 1.1, 5.6, zb + 1.9]), ['cara'], { c: elite ? C.eyeHot : C.eye, e: EYE_E });
  floorGlow(buf);
  groundShadow(buf, S, [[K.w([0, -1.5, 0]), 11 * (2 - sq), 4.8]]);
  return buf;
}

// =============================================================================================
// 4. CAVE SPIDER (tocatl, LL&M 1996): 8-legged arachnid, bulbous marked abdomen, reared threat!
// =============================================================================================
function spiderPose(anim, k) {
  const base = { zb: 3.4, pull: 0, abdZ: 1.5, abdPitch: 0.15, rear: 0, legSpan: 10.6, kneeH: 4.8, fang: 0.35, walk: -1, eyes: true };
  if (anim === 'move') return { ...base, zb: 3.4 + (k % 2 ? 0.35 : -0.2), walk: k };
  // tele 0: crouched low, abdomen lifted high, legs coiled inward ready to spring/cast web
  if (anim === 'tele' && k === 0) return { ...base, zb: 2.6, pull: -1.8, abdZ: 3.2, abdPitch: 0.45, legSpan: 9.2, kneeH: 6.0, fang: 0.8 };
  // tele 1: iconic arachnid threat-display! Front 2 pairs of legs reared high, fangs spread wide!
  if (anim === 'tele') return { ...base, zb: 4.6, pull: -3.2, abdZ: 2.0, abdPitch: -0.25, rear: 1, legSpan: 11.4, kneeH: 6.4, fang: 1.5 };
  // strike: explosive forward lunge / web-snap extension
  if (anim === 'strike') return { ...base, zb: 2.5, pull: k ? 3.5 : 4.8, abdZ: 1.8, abdPitch: 0.35, legSpan: 12.2, kneeH: 3.4, fang: 1.35 };
  // recover: flat belly collapse, all 8 legs splayed wide on the ground, abdomen slumped, eyes dark
  const down = { ...base, zb: 1.3, pull: 0, abdZ: 0.2, abdPitch: -0.2, legSpan: 12.8, kneeH: 1.2, fang: 0.1, eyes: false };
  return k === 1 ? down : { ...mix(spiderPose('move', 0), down, 0.5), walk: -1, eyes: false };
}

function bakeSpider(p) {
  const S = CREATURE_SIZE.spider, anim = CREATURE_ANIMS.spider[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.spider[anim], p.frame), elite = !!p.elite, P = spiderPose(anim, k), K = kit(p.facing, 1.0, P.pull);
  const zb = P.zb;
  // compact armored cephalothorax
  const headC = [0, 3.2, zb + (P.rear ? 1.8 : 0)];
  K.ell('cara', headC, [3.5, 3.4, 2.2], plate(C.pCara, C.pCaraLo, C.pAbdLo, elite ? C.elTip : C.pCaraHi, 0.45, 0.74));
  if (elite) addEliteCrown(K, headC, [1, 0, 0], [0, 1, 0], UP, 1.8, 3.0, 0.62);
  // bulbous elevated abdomen with pale bone chevron/diamond marking on its dorsal crest!
  const abdC = [0, -4.6, zb + P.abdZ];
  K.ell('abdomen', abdC, [4.6, 5.2, 3.7], (h) => {
    const l = K.fr.l(V.sub(h.p, K.w(abdC)));
    // bold, clean pale bone diamond/chevron band on the top of the abdomen (zero orphan dots!)
    const onMark = h.n[2] > 0.58 && (Math.abs(l[0]) * 1.45 + Math.abs(l[1] + 0.5) < 3.1 || (Math.abs(l[0]) < 1.3 && l[1] > -3.4 && l[1] < 2.2));
    if (onMark) return { c: elite ? C.elTip : (h.n[2] > 0.85 ? C.pMarkHi : C.pMark), e: elite ? 0.25 : 0, s: 0.3, g: 0.6 };
    return { c: h.n[2] > 0.45 ? C.pAbd : h.n[2] > -0.1 ? C.pCaraLo : C.pAbdLo, s: 0.42, g: 0.72 };
  });
  // twin spinnerets at rear of abdomen
  for (const s of [-1, 1]) {
    const sp0 = [s * 1.1, -9.2, Math.max(1.0, abdC[2] - 0.6)];
    const sp1 = [s * 1.6, -11.0, Math.max(0.8, abdC[2] - 1.2)];
    K.cap('spinneret', sp0, sp1, 0.55, () => ({ c: C.pSpin }));
  }
  // fangs & pedipalps
  for (const s of [-1, 1]) {
    const f0 = [s * 1.4, headC[1] + 2.6, headC[2] - 0.3];
    const f1 = [s * (1.2 + P.fang * 1.2), headC[1] + 4.8 + P.fang * 0.7, Math.max(0.7, headC[2] - 1.1 + P.rear * 1.8)];
    K.cap('fang', f0, f1, 0.68, () => ({ c: C.pFang, s: 0.4, g: 0.7 }));
  }
  // 8 high-arched spider legs (4 distinct pairs radiating from cephalothorax!)
  const legs = [];
  const hipY = [4.6, 3.4, 2.0, 0.7];
  const spreadY = [7.4, 2.8, -2.6, -7.8];
  const reachScale = [1.05, 1.12, 1.05, 1.15];
  for (let j = 0; j < 4; j++) for (const s of [-1, 1]) {
    const group = (j + (s > 0 ? 1 : 0)) % 2;
    const ph = P.walk * Math.PI / 2 + group * Math.PI;
    const step = P.walk < 0 ? 0 : Math.cos(ph) * 1.8;
    const lift = P.walk >= 0 && Math.sin(ph) > 0.25 ? 1.5 : 0;
    const hip = [s * 2.8, hipY[j], headC[2] - 0.3];
    if (P.rear && j <= 1) {
      // dramatic reared forelegs during locked threat pose!
      const k1 = [s * (6.2 + j * 1.4), headC[1] + 4.4 - j * 1.5, headC[2] + 6.2 - j * 1.4];
      const ft = [s * (8.2 + j * 1.6), headC[1] + 7.5 - j * 2.2, headC[2] + 9.2 - j * 2.2];
      legs.push([hip, k1, ft]);
    } else {
      const span = P.legSpan * reachScale[j];
      const knee = [s * (span * 0.68), hipY[j] + spreadY[j] * 0.55 + step * 0.6, zb + P.kneeH];
      const foot = [s * span, hipY[j] + spreadY[j] + step, lift];
      legs.push([hip, knee, foot]);
    }
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  // render upper femur thicker (width 2) tapering to clean 1px tarsus so legs read clearly with zero orphans!
  for (const [hip, knee, foot] of legs) {
    inkStroke(cast, [K.w(hip), K.w(knee)], { name: 'femur', width: 2, taper: 0.75, paint: () => ({ c: C.pLegHi, n: [0, 0.3] }) });
    inkStroke(cast, [K.w(knee), K.w(foot)], { name: 'tarsus', width: 1, paint: (u) => ({ c: u < 0.55 ? C.pLegHi : C.pLeg, n: [0, 0.1] }) });
  }
  const buf = finish(cast);
  // 4 gleaming ember spider eyes (2 central + 2 outer lateral)
  if (P.eyes) {
    const ec = elite ? C.eyeHot : C.eye;
    for (const [rx, fy, rz] of [[-1.0, 3.2, 0.7], [1.0, 3.2, 0.7], [-2.1, 2.5, 0.4], [2.1, 2.5, 0.4]]) {
      accent(cast, buf, S, K.w([headC[0] + rx, headC[1] + fy, headC[2] + rz]), ['cara'], { c: ec, e: EYE_E });
    }
  }
  floorGlow(buf);
  groundShadow(buf, S, [[K.w([0, -1.2, 0]), 8.5, 4.2]]);
  return buf;
}

// =============================================================================================
// 5. UNDERWORLD BAT (tzinacan, LL&M 1996): dark leathery scalloped wings, tall ears, sonic shriek!
// =============================================================================================
function batPose(anim, k) {
  const base = { elev: 0, sweep: 0, cup: 0, pitch: 0.1, z: 0, span: 1, mouth: 0, eyes: true };
  if (anim === 'move') return [
    // broad arched bat canopy (distinct from Owl's high raptor V!)
    { ...base, elev: 14 * D, sweep: -8 * D, z: 0.6, span: 1.05 },
    { ...base, elev: -8 * D, sweep: 4 * D, z: -0.2, span: 1.0 },
    { ...base, elev: -30 * D, sweep: 16 * D, z: -0.9, span: 0.94 },
    { ...base, elev: 28 * D, sweep: 22 * D, z: 0.4, span: 0.84 },
  ][k];
  // tele 0: wings folded tight overhead like a brooding dark cloak, gathering breath
  if (anim === 'tele' && k === 0) return { ...base, elev: 44 * D, sweep: 52 * D, pitch: -0.22, z: 2.0, span: 0.82, mouth: 0.5 };
  // tele 1: crouched forward, wings cupped dramatically low & forward around shrieking jaws (>50% diff in every facing!)
  if (anim === 'tele') return { ...base, elev: -18 * D, sweep: -58 * D, cup: 1, pitch: 0.42, z: 3.4, span: 1.06, mouth: 1.0 };
  // strike: explosive sonic pulse — wings snapped wide & level, jaws gaping! (zero edge clip!)
  if (anim === 'strike') return { ...base, elev: k ? -12 * D : 22 * D, sweep: k ? 28 * D : -14 * D, pitch: 0.4, z: k ? -0.4 : 0.8, span: 1.06, mouth: 1.0 };
  // recover: slumped low near ground, wings drooping like tattered cloaks, eyes dark
  const down = { ...base, elev: -34 * D, sweep: 26 * D, pitch: 0.88, z: -4.2, span: 0.78, mouth: 0, eyes: false };
  return k === 1 ? down : { ...mix(batPose('move', 1), down, 0.5), eyes: false };
}

function bakeBat(p) {
  const S = CREATURE_SIZE.bat, anim = CREATURE_ANIMS.bat[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.bat[anim], p.frame), elite = !!p.elite, K = kit(p.facing), P = batPose(anim, k);
  const z0 = 7.4 + P.z;
  const sweepX = (anim === 'move' ? 0.5 : 0) * Math.abs(Math.sin(p.facing * Math.PI / 4));
  const pitch = (q) => { const dz = q[2] - z0, cs = Math.cos(P.pitch), sn = Math.sin(P.pitch); return [q[0], q[1] * cs + dz * sn, z0 + dz * cs - q[1] * sn]; };
  const bodyAx = [[1, 0, 0], V.sub(pitch([0, 1, z0]), [0, 0, z0]), V.sub(pitch([0, 0, z0 + 1]), [0, 0, z0])];
  // lean furred bat torso
  K.ell('body', pitch([0, 0, z0]), [3.1, 2.7, 4.0], (h) => {
    const front = V.dot(K.fr.l(h.n), bodyAx[1]);
    return { c: front > 0.35 ? C.bChest : h.n[2] > 0.3 ? C.bBody : C.bBodyLo };
  }, bodyAx);
  // sharp-muzzled bat head + oversized pointed Mesoamerican leaf-nosed ears!
  const hc = pitch([0, 1.0, z0 + 4.3]);
  K.ell('head', hc, [2.9, 2.8, 2.5], plate(C.bBody, C.bBodyLo, C.bWingLo, C.bEar, 0.2, 0.5));
  const hup = bodyAx[2], hfwd = bodyAx[1];
  for (const s of [-1, 1]) {
    const e0 = V.add(hc, V.add([s * 1.5, 0, 0], V.mul(hup, 1.5)));
    const e1 = V.add(hc, V.add([s * 3.1, 0, 0], V.add(V.mul(hfwd, 0.3), V.mul(hup, 5.2))));
    K.cap('ear', e0, e1, 0.92, (h) => ({ c: V.dot(K.fr.l(h.n), hfwd) > 0.3 ? C.bEarIn : C.bEar }));
  }
  if (elite) addEliteCrown(K, hc, [1, 0, 0], hfwd, hup, 1.2, 3.6, 0.62);
  // scalloped leathery bat wings: arched upward to wrist, then sweeping down to pointed bat wingtip!
  const spars = [];
  for (const s of [-1, 1]) {
    const sh = pitch([s * 2.6, -0.2, z0 + 1.8]), sweep = P.sweep + sweepX;
    const ce = Math.cos(P.elev + 0.22), se = Math.sin(P.elev + 0.22), cs = Math.cos(sweep), ss = Math.sin(sweep);
    const d1 = V.unit([s * ce * cs, -ce * ss, se]);
    const sw2 = sweep + (P.cup ? -0.3 : 0.18), el2 = P.elev - 0.32;
    const d2 = V.unit([s * Math.cos(el2) * Math.cos(sw2), -Math.cos(el2) * Math.sin(sw2), Math.sin(el2)]);
    const wrist = V.add(sh, V.mul(d1, 6.2 * P.span));
    const tip = V.add(wrist, V.mul(d2, 7.2 * P.span));
    const midFinger = V.add(wrist, V.add(V.mul(d2, 3.8 * P.span), [0, -2.1, -3.1]));
    const innerFinger = V.add(sh, V.add(V.mul(d1, 3.2 * P.span), [0, -1.8, -3.5]));
    const clampZ = (q) => [q[0], q[1], Math.max(1.0, q[2])];
    const armC = clampZ(V.mul(V.add(V.add(sh, wrist), innerFinger), 1 / 3));
    const handC = clampZ(V.mul(V.add(V.add(wrist, tip), midFinger), 1 / 3));
    for (const [part, c, d, along, chord] of [
      ['wingIn', armC, d1, 4.1 * P.span, 3.5],
      ['wingOut', handC, d2, 4.3 * P.span, 2.7],
    ]) {
      let ax = axesAlong(d);
      if (ax[2][2] < 0) ax = [V.mul(ax[0], -1), ax[1], V.mul(ax[2], -1)];
      K.ell(part, c, [chord, along, 0.55], (h) => ({
        c: V.dot(K.fr.l(h.n), ax[2]) > 0.35 ? C.bWingHi : V.dot(K.fr.l(h.n), ax[2]) < -0.15 ? C.bWingLo : C.bWing,
        s: 0.22, g: 0.5,
      }), ax);
    }
    const clawTip = clampZ(V.add(wrist, V.add(V.mul(hfwd, 1.5), [0, 0, 1.4])));
    K.cap('wclaw', clampZ(wrist), clawTip, 0.55, () => ({ c: elite ? C.elTip : C.bSparHi, e: elite ? 0.35 : 0 }));
    spars.push([clampZ(sh), clampZ(wrist), clampZ(tip)], [clampZ(wrist), clampZ(midFinger)]);
  }
  if (P.mouth > 0.3) {
    for (const s of [-1, 1]) {
      const f0 = V.add(hc, V.add([s * 0.9, 0, 0], V.add(V.mul(hfwd, 2.2), V.mul(hup, -0.5))));
      const f1 = V.add(f0, V.add(V.mul(hfwd, 0.9), V.mul(hup, -1.2)));
      K.cap('fang', f0, f1, 0.45, () => ({ c: C.bFang }));
    }
  }
  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const pts of spars) inkStroke(cast, pts.map(K.w), { name: 'spar', width: 1, paint: (u) => ({ c: u < 0.5 ? C.bSparHi : C.bSpar, n: [0, 0.25] }) });
  const buf = finish(cast);
  for (const s of [-1, 1]) {
    accent(cast, buf, S, K.w(V.add(hc, V.add([s * 1.1, 0, 0], V.add(V.mul(hfwd, 2.4), V.mul(hup, 0.35))))), ['head'], P.eyes ? { c: elite ? C.eyeHot : C.eye, e: EYE_E } : { c: C.eyeOut });
  }
  floorGlow(buf);
  if (anim === 'recover') groundShadow(buf, S, [[K.w([0, 0.5, 0]), 8.5, 2.6]]);
  return buf;
}

// =============================================================================================
// 6. BIOME BOSS — XOCHITONAL (FC 3 App. fol. 25v: "the blue-green lizard Xochitonal")
//    Armored verdigris-jade & moss-slate scales, bone dorsal crest, expressive hinged jaws,
//    four clawed sprawl-gait limbs, and sweeping articulated 8-segment tail!
// =============================================================================================
function xochitonalPose(anim, k) {
  const base = {
    pull: 0, bodyZ: 5.2, pitch: 0.04, jaw: 0.14, headLift: 0, headYaw: 0,
    walk: -1, legSpread: 11.5, tail: [[-9, -26, 3.6], [10, -37, 4.2]], eyes: true, flare: false,
  };
  if (anim === 'move') {
    const sway = Math.sin(k * Math.PI / 2);
    return { ...base, walk: k, headYaw: sway * 0.18, tail: [[sway * 12, -25, 3.6], [-sway * 15, -36, 3.8]] };
  }
  if (anim === 'tele' && k === 0) {
    return { ...base, pull: -2.5, bodyZ: 4.5, pitch: 0.14, jaw: 0.55, headLift: 2.2, legSpread: 12.2, tail: [[15, -24, 5.2], [23, -15, 7.2]] };
  }
  if (anim === 'tele') {
    return { ...base, pull: -5.5, bodyZ: 6.2, pitch: -0.22, jaw: 1.0, headLift: 6.2, headYaw: -0.2, legSpread: 13.0, tail: [[22, -19, 7.5], [29, -4, 9.8]], flare: true };
  }
  if (anim === 'strike') {
    if (k === 0) return { ...base, pull: 5.0, bodyZ: 4.6, pitch: 0.12, jaw: 1.0, headLift: 0.5, legSpread: 12.0, tail: [[-11, -26, 4.5], [-20, -34, 5.0]], flare: true };
    if (k === 1) return { ...base, pull: 2.0, bodyZ: 4.8, pitch: 0.08, jaw: 0.75, headLift: 1.5, headYaw: 0.35, legSpread: 12.6, tail: [[26, -4, 5.0], [14, 19, 4.2]], flare: true };
    return { ...base, pull: 1.0, bodyZ: 4.4, pitch: 0.16, jaw: 0.6, headLift: 0.2, headYaw: -0.35, legSpread: 13.0, tail: [[-26, 4, 4.5], [-22, -16, 3.8]] };
  }
  if (anim === 'roar') {
    if (k === 0) return { ...base, pull: -2.0, bodyZ: 6.2, pitch: -0.26, jaw: 0.72, headLift: 5.8, legSpread: 11.6, tail: [[16, -24, 4.0], [24, -28, 3.0]], flare: true };
    return { ...base, pull: -1.0, bodyZ: 6.8, pitch: -0.34, jaw: 1.15, headLift: 8.4, legSpread: 12.0, tail: [[-18, -24, 4.5], [-26, -26, 4.0]], flare: true };
  }
  const down = { ...base, pull: 0, bodyZ: 2.3, pitch: 0.25, jaw: 0.2, headLift: -2.6, headYaw: 0.25, legSpread: 14.5, tail: [[-14, -24, 1.8], [-24, -29, 1.2]], eyes: false };
  return k === 1 ? down : { ...mix(xochitonalPose('move', 0), down, 0.55), walk: -1, eyes: false };
}

function bakeXochitonal(p) {
  const S = CREATURE_SIZE.xochitonal, anim = CREATURE_ANIMS.xochitonal[p.anim] ? p.anim : 'move';
  const k = clampFrame(CREATURE_ANIMS.xochitonal[anim], p.frame), P = xochitonalPose(anim, k);
  const phase2 = (p.phase ?? 1) >= 2 || P.flare;
  const K = kit(p.facing, 1.18, P.pull);
  const zb = P.bodyZ;
  const rotZ = (q, a) => [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]];
  const scalePaint = (band, flare = false) => (h) => {
    if (h.n[2] < -0.25) return { c: h.n[2] < -0.55 ? C.xBellyLo : C.xBelly };
    if (h.n[2] > 0.86) return { c: flare ? C.elTip : C.xRidge, e: flare ? 0.35 : 0, s: 0.55, g: 0.78 };
    if (h.n[2] > 0.42) return { c: band ? C.xScale : C.xScale2, s: 0.48, g: 0.74 };
    if (h.n[2] > -0.1) return { c: C.xSide, s: 0.25, g: 0.6 };
    return { c: C.xUnder };
  };

  // ---- armored reptilian torso (5 broad sculpted segments: pelvis -> waist -> chest -> shoulders) ----
  const torsoPts = [
    [-11.5, 5.4, 3.6, 3.7, 0],
    [-6.2, 6.8, 4.2, 4.5, 1],
    [-0.5, 7.8, 4.6, 5.0, 0],
    [5.6, 8.2, 4.7, 5.2, 1],
    [10.8, 6.6, 4.1, 4.7, 0],
  ];
  for (let i = 0; i < torsoPts.length; i++) {
    const [fy, rx, ry, rz, band] = torsoPts[i];
    const lift = Math.max(0, (fy + 8) * -P.pitch * 0.42);
    const cz = Math.max(2.0, zb + lift);
    K.ell(`torso${i}`, [0, fy, cz], [rx, ry, rz], scalePaint(band === 0, false));
    // sculpted dorsal bone spines along the back!
    const spBase = [0, fy, cz + rz - 0.5];
    const spTip = [0, fy - 1.6, cz + rz + (i === 3 ? 4.4 : 3.5)];
    K.cap(`spine${i}`, spBase, spTip, 1.05, (h) => ({
      c: phase2 && h.n[2] > 0.3 ? C.xThroatHi : h.n[2] > 0.45 ? C.xSpineHi : C.xSpine,
      e: phase2 ? 0.52 : 0.08, s: 0.4, g: 0.7,
    }));
  }

  // ---- muscular neck + expressive horned head & hinged lower jaw ----
  const shoulderZ = Math.max(2.0, zb + Math.max(0, (10.8 + 8) * -P.pitch * 0.42));
  const neckTop = [0, 14.0, Math.max(2.8, shoulderZ + 0.8 + P.headLift * 0.45)];
  K.cap('neckBridge', [0, 10.6, shoulderZ], neckTop, 4.1, scalePaint(true, false));
  const headFwd = V.unit(rotZ([0, 1, Math.max(-0.28, Math.min(0.55, P.headLift * 0.05 - P.pitch * 0.35))], P.headYaw));
  const hax = axesAlong(headFwd);
  const skullC = V.add(neckTop, V.add(V.mul(headFwd, 4.0), [0, 0, 0.9 + P.headLift * 0.32]));
  skullC[2] = Math.max(2.8, skullC[2]);
  // armored cranium & upper snout
  K.ell('skull', skullC, [4.9, 4.4, 3.3], plate(C.xHead, C.xSide, C.xUnder, C.xHeadHi, 0.52, 0.8), hax);
  const snoutC = V.add(skullC, V.add(V.mul(headFwd, 4.6), V.mul(hax[2], -0.4 + P.jaw * 0.9)));
  K.ell('snout', snoutC, [3.4, 4.4, 2.0], plate(C.xHead, C.xSide, C.xUnder, C.xHeadHi, 0.52, 0.8), hax);
  // hinged lower jaw (drops wide open during roar, coiled tele, and strike!)
  const jawC = V.add(skullC, V.add(V.mul(headFwd, 3.8), V.mul(hax[2], -1.8 - P.jaw * 2.4)));
  jawC[2] = Math.max(1.2, jawC[2]);
  K.ell('jaw', jawC, [3.0, 4.0, 1.4], (h) => ({
    c: P.jaw > 0.45 && h.n[2] > 0.5 ? (phase2 ? C.xThroatHi : C.xThroat) : h.n[2] < -0.2 ? C.xBelly : C.xJaw,
    e: P.jaw > 0.45 && h.n[2] > 0.5 ? (phase2 ? 0.6 : 0.25) : 0,
  }), hax);
  // swept Mesoamerican cranial horns (2 main horns + 2 cheek spurs)
  for (const s of [-1, 1]) {
    const h0 = V.add(skullC, V.add(V.mul(hax[0], s * 3.0), V.add(V.mul(headFwd, -1.0), V.mul(hax[2], 2.0))));
    const h1 = V.add(h0, V.add(V.mul(hax[0], s * 2.8), V.add(V.mul(headFwd, -4.4), V.mul(hax[2], 4.2))));
    K.cap('horn', h0, h1, 1.05, (h) => ({ c: phase2 && h.n[2] > 0.4 ? C.xThroatHi : C.xSpineHi, e: phase2 ? 0.4 : 0.05, s: 0.45, g: 0.75 }));
  }
  // gleaming ivory fangs when jaws open!
  if (P.jaw > 0.35) {
    for (const s of [-1, 1]) for (const f of [1.4, 3.2]) {
      const t0 = V.add(snoutC, V.add(V.mul(hax[0], s * 2.1), V.add(V.mul(headFwd, f - 1.2), V.mul(hax[2], -1.2))));
      const t1 = V.add(t0, V.mul(hax[2], -1.8));
      K.cap('tooth', t0, [t1[0], t1[1], Math.max(1.0, t1[2])], 0.52, () => ({ c: C.xTooth }));
    }
  }

  // ---- four muscular sprawl-gait clawed limbs ----
  const claws = [];
  const limbSpec = [
    { name: 'fl', fy: 7.8, sideX: 7.2, outX: P.legSpread + 1.0, fwdOff: anim === 'roar' ? 5.2 : 3.4, phase: 0 },
    { name: 'bl', fy: -8.6, sideX: 6.4, outX: P.legSpread + 0.4, fwdOff: -2.4, phase: Math.PI },
  ];
  for (const L of limbSpec) for (const s of [-1, 1]) {
    const ph = P.walk < 0 ? 0 : P.walk * Math.PI / 2 + L.phase + (s > 0 ? 0 : Math.PI);
    const step = P.walk < 0 ? 0 : Math.cos(ph) * 3.0;
    const lift = P.walk >= 0 && Math.sin(ph) > 0.3 ? 1.8 : 0;
    const sh = [s * L.sideX, L.fy, Math.max(2.2, zb + (L.fy > 0 ? -P.pitch * 2.4 : 0))];
    const elbowP = [s * (L.outX * 0.9), L.fy + L.fwdOff * 0.55 + step * 0.5, Math.max(2.4, sh[2] + (anim === 'roar' && L.fy > 0 ? -0.4 : 0.7))];
    const foot = [s * L.outX, L.fy + L.fwdOff + step, 1.3 + lift];
    K.cap(`${L.name}u${s > 0 ? 1 : 0}`, sh, elbowP, 2.2, plate(C.xScale, C.xSide, C.xUnder, C.xRidge, 0.38, 0.7));
    K.cap(`${L.name}d${s > 0 ? 1 : 0}`, elbowP, foot, 1.9, plate(C.xScale2, C.xSide, C.xUnder, null, 0.35, 0.65));
    K.ell(`${L.name}p${s > 0 ? 1 : 0}`, foot, [2.2, 2.4, 1.3], plate(C.xSide, C.xUnder, C.xUnder));
    for (const ci of [-1, 0, 1]) {
      const c0 = [foot[0] + s * 1.4, foot[1] + 1.4 + ci * 1.0, Math.max(0.5, foot[2] - 0.3)];
      const c1 = [c0[0] + s * 1.8, c0[1] + 2.1 + ci * 0.5, 0.3];
      claws.push([c0, c1]);
    }
  }

  // ---- sweeping 8-segment articulated armored tail with dorsal crest ----
  const away = K.fr.R[1] > 0.35 && anim === 'move' ? -1 : 1;
  const B0 = [0, -13.5, Math.max(2.2, zb - 0.4)];
  const [Tc, Te] = P.tail.map((q) => [q[0] * away, q[1], q[2]]);
  const bez = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * B0[i] + 2 * (1 - t) * t * Tc[i] + t * t * Te[i]);
  const NT = 8, tpts = [];
  for (let i = 0; i <= NT; i++) tpts.push(bez(i / NT));
  for (let i = 0; i < NT; i++) {
    const a = tpts[i], b = tpts[i + 1], d = V.sub(b, a), l = V.len(d);
    const u = i / NT, r = 4.2 * (1 - u * 0.74);
    const c = V.add(a, V.mul(d, 0.5));
    c[2] = Math.max(c[2], r * 0.75);
    K.ell(`tail${i}`, c, [r, Math.max(1.5, l * 0.62), r * 0.85], scalePaint(i % 2 === 0, phase2 && i >= 4), axesAlong(d));
    if (i < 5 && i % 2 === 0) {
      K.cap(`tspine${i}`, [c[0], c[1], c[2] + r * 0.6], [c[0], c[1] - 0.6, c[2] + r * 0.6 + 2.4 * (1 - u * 0.5)], 0.72, () => ({
        c: phase2 ? C.xThroatHi : C.xSpine, e: phase2 ? 0.45 : 0.05,
      }));
    }
  }

  const cast = castFigure(S.w, S.h, S.ox, S.oy, K.solids, K.fr);
  for (const [c0, c1] of claws) inkStroke(cast, [K.w(c0), K.w(c1)], { name: 'claw', width: 1, paint: () => ({ c: C.xClaw, n: [0, 0.2] }) });
  const buf = finish(cast);
  // blazing eyes on skull brow
  for (const s of [-1, 1]) {
    const ePt = K.w(V.add(skullC, V.add(V.mul(hax[0], s * 3.1), V.add(V.mul(headFwd, 2.2), V.mul(hax[2], 1.4)))));
    accent(cast, buf, S, ePt, ['skull', 'snout'], P.eyes ? { c: phase2 ? C.eyeHot : C.eye, e: 0.85 } : { c: C.eyeOut });
  }
  floorGlow(buf);
  groundShadow(buf, S, [
    [K.w([0, 2, 0]), 15, 7.5],
    [K.w([0, -10, 0]), 11, 5.5],
    [K.w([tpts[4][0], tpts[4][1], 0]), 6.5, 3.2],
  ]);
  return buf;
}

// =============================================================================================
// Art Registry Registration (100% deterministic, DOM-free, on-palette)
// =============================================================================================
const creatureVariants = (name) => {
  const v = [];
  for (const anim of Object.keys(CREATURE_ANIMS[name])) v.push({ facing: [0, 2, 3, 5][v.length % 4], anim, frame: 0 });
  v.push({ facing: 1, anim: 'move', frame: 1 }, { facing: 6, anim: 'move', frame: 3 }, { facing: 4, anim: 'tele', frame: 1 }, { facing: 7, anim: 'recover', frame: 1 });
  if (name === 'xochitonal') {
    v.push({ facing: 2, anim: 'roar', frame: 1, phase: 2 }, { facing: 6, anim: 'strike', frame: 1, phase: 2 });
  } else {
    v.push({ facing: 0, anim: 'move', frame: 0, elite: true }, { facing: 2, anim: 'tele', frame: 1, elite: true });
  }
  for (const wall of CREATURE_WALLS[name] ?? []) {
    v.push({ facing: [2, 4, 1, 6][v.length % 4], anim: 'strike', frame: CREATURE_ANIMS[name].strike - 1, wall });
    v.push({ facing: [3, 0, 6, 2][v.length % 4], anim: 'recover', frame: 1, wall });
  }
  return v;
};

for (const [name, bake, notes] of [
  ['centipede', bakeCentipede, 'The chaser (petlazolcoatl). Glossy warm umber/silt plates with clean paired legs and bold bone fangs; tele gathers then rears coiled; strike 0 lunges stretched, strike 1 intermediate impact compression, strike 2 wall-compressed dorsal arch; recover collapses flat, eyes dark. Supports wall clipping (D-49) and elite amber-bone crest.'],
  ['owl', bakeOwl, 'The diver (tecolotl). Ash-grey barred plumage, bright heart facial disc with indigo rim, fanned indigo primary pinions and tail fan; tele 0 spread wide overhead, tele 1 folding into stoop with talons thrust; recover collapsed flat, eyes dark. Supports elite plumed crest.'],
  ['scorpion', bakeScorpion, 'The bruiser (colotl). High-contrast glossy obsidian armor with crisp stone ridges, heavy curved pincers, 6-segment tail and glowing ember sting; tele 1 coiled sideways; strike sweeps round; recover flat, sting down, eyes dark. Supports elite horned crest.'],
  ['spider', bakeSpider, 'Cave Spider (tocatl, LL&M 1996). 8-legged obsidian/indigo arachnid with pale bone dorsal diamond marking and four ember eyes; tele 1 rears forelegs in threat display; strike lunges/snaps web; recover sprawled flat, eyes dark. Supports elite amber crest.'],
  ['bat', bakeBat, 'Underworld Bat (tzinacan, LL&M 1996). Nocturnal indigo/obsidian leathery scalloped wings with bone wing-spars and tall pointed ears; tele 1 cups wings around shrieking jaws; strike snaps wings wide for Sonic Ring; recover drooping low, eyes dark. Supports elite horned crest.'],
  ['xochitonal', bakeXochitonal, 'Biome Boss: Xochitonal (FC 3 App. fol. 25v), the blue-green lizard of the passage. Multi-part verdigris-jade & moss-slate armored lizard with bone dorsal spines, horned hinged jaws, four clawed sprawl-gait limbs, and sweeping 8-segment tail. Phase 2 / roar flares dorsal crest and throat in warm amber-ember.'],
]) {
  const S = CREATURE_SIZE[name];
  registerArt({
    id: `mictlan.${name}`,
    kind: 'actor',
    size: { w: S.w, h: S.h },
    anchor: { x: S.ox, y: S.oy },
    params: name === 'xochitonal'
      ? { facing: 0, anim: 'move', frame: 0, phase: 1 }
      : { facing: 0, anim: 'move', frame: 0, wall: 0, elite: false },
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
      x = Math.round(x); y = Math.round(y);
      for (const [dx, dy] of wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) if (b.inside(x + dx, y + dy)) b.put(x + dx, y + dy, { c, h: z, e: 0.35, n: [0, 0] });
    };
    const rr = 7 + k * 1.2;
    for (let a = 0; a < Math.PI * 2; a += 0.2) {
      if (Math.sin(a * 3 + k * 1.3) < -0.35) continue;
      dab(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr * 0.45, a > Math.PI ? R('bone', 2) : R('bone', 3), 0, false);
    }
    const gaps = Array.from({ length: 40 }, () => rng.float());
    const top = [7, 12, 16, 19][k];
    for (let arm = 0; arm < 2; arm++) for (let j = 0; j < 20; j++) {
      const u = j / 19, gi = arm * 20 + j;
      if (gaps[gi] < 0.18 + (k === 3 ? u * 0.5 : 0)) continue;
      const ang = arm * Math.PI + u * 3.6 + k * 0.85, rad = (7.5 - u * 4.2) * (1 + k * 0.06), z = u * top;
      const c = z > 11 ? tones[3] : u > 0.45 ? tones[(j + arm) % 2 ? 2 : 1] : tones[(j + arm) % 2 ? 0 : 1];
      dab(ox + Math.cos(ang) * rad, oy + Math.sin(ang) * rad * 0.45 - z, c, z, u < 0.15);
    }
    return b;
  },
});
