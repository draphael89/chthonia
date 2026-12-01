// The palette, its ramps, and the snap that forces every lit pixel back onto it.
// Painters pick albedo from RAMPS; lighting then moves colours off the palette and the
// final pass snaps them back with ordered dithering. The GPU pass and the CPU preview
// (src/art/preview.js) both read the same lookup table built here, so they agree.
//
// Colour script, biome 1 (the river bank): night water and wet clay under one funeral fire.
// Cool, low-chroma darks; warm light only where a fire puts it; turquoise belongs to the
// hero and to precious things; DANGER is reserved for enemy telegraphs and is not in the
// scene palette at all, so no lit surface can ever snap to it.

/**
 * Each ramp runs dark -> light, hue-shifted (shadows cooler, lights warmer).
 * @type {Record<string, number[]>}
 */
export const RAMPS = {
  void:     [0x08070c],
  water:    [0x0b0f1a, 0x101a2a, 0x16283b, 0x1e3a4e, 0x2b5263, 0x44747f, 0x73a3a2],
  silt:     [0x17120f, 0x241b17, 0x342720, 0x48372b, 0x5f4a38, 0x7a6148, 0x977b5b, 0xb59a74],
  stone:    [0x14151c, 0x1f212b, 0x2d313d, 0x404654, 0x58606f, 0x77808d, 0x9aa2aa, 0xc0c5c6],
  obsidian: [0x12141c, 0x1c2029, 0x2c3540, 0x4a5d68, 0x6b8a92, 0x9cbcbd, 0xd2e6e2],
  reed:     [0x121a12, 0x1c2a19, 0x2a3d21, 0x3f552b, 0x5a6f38, 0x7c8a4a, 0xa3a565, 0xc9c48c],
  ember:    [0x2a0e0d, 0x55170f, 0x862812, 0xb84315, 0xe06a1f, 0xf59a34, 0xffc85a, 0xffe9a0, 0xfff8dc],
  amber:    [0x7a3a08, 0xb85c0a, 0xe8870f, 0xf6b420, 0xfbd84e],
  bone:     [0x3a332c, 0x595043, 0x7c715c, 0xa39679, 0xc7bb9b, 0xe4dcc0, 0xf5f1e0],
  turq:     [0x0a2a30, 0x0f4248, 0x156064, 0x1c8482, 0x30a99c, 0x62cdb8, 0xa6ecd6, 0xdcfbf0],
  indigo:   [0x101022, 0x191a36, 0x25284f, 0x363b70, 0x4f5896, 0x7480b9],
  ash:      [0x3f3a48, 0x5e586a, 0x857f90, 0xaea8b4, 0xd4cfd6],
  // the colours firelit clay actually passes through, measured from the light equation and
  // spaced evenly, so a fire's falloff steps down this ramp in even bands (see D-11)
  umber:    [0x1b1412, 0x33201a, 0x4f2e1e, 0x613a22, 0x744426, 0x9c5c30, 0xc8854a, 0xe6ad68],

  // ---- the Bardo's own ramps. Painters may pick from them, but they are in the Bardo's table
  // only (PLACES below): nothing on the river bank can ever snap to one of these.
  // Colour script, the Bardo: night, in one family. Violet-blue stone and a deep violet void, lit
  // warm where a fire or a lantern is, the warmth going from plum through rose to old gold; brass
  // for what is inlaid or trimmed; turquoise for the traveller and for every lamp a returned soul
  // has lit. (The method is Emberwick's, studied and not copied: one hue family for a place, and
  // the colours its lamps make on its stone put in the table as a ramp of their own.)
  // the terraces' stone, from its joints to the edge the light catches
  dusk:     [0x18172e, 0x232240, 0x302f56, 0x403f6e, 0x545488, 0x6c6ea4, 0x8a8ec0, 0xaeb2d6],
  // that stone under firelight and lamplight: plum, rose, then old gold
  mauve:    [0x33264a, 0x4a3158, 0x673f66, 0x8a5368, 0xae6f68, 0xcf9468, 0xe8bb78, 0xf6dc9a],
  // brass: inlay, trims, lantern frames
  gold:     [0x3d2a1e, 0x5e4226, 0x86612e, 0xb0873a, 0xd4b050, 0xf0d57e],
  // the palest of the void's haze, and the pale ring that stands in it (the rest of the void is dusk and indigo)
  haze:     [0xc2c9e2, 0xd3def4],
  // leaves of the Bardo's trees: night-teal, a little of the lamps in them
  leaf:     [0x101c2c, 0x172d40, 0x204456, 0x2e5f6a, 0x45807a, 0x6ba58e, 0x9cc8a6],
  // blossom, cloth and thread: violet, kept well clear of the danger crimson
  petal:    [0x2c2152, 0x3d2f66, 0x5c4a8e, 0x8370b4, 0xad9cd2, 0xd6cdea],
};

/** the ramps the river bank's table is made of, in their fixed order */
const MICTLAN_RAMPS = ['void', 'water', 'silt', 'stone', 'obsidian', 'reed', 'ember', 'amber', 'bone', 'turq', 'indigo', 'ash', 'umber'];

/**
 * The reserved danger hue (cochineal crimson). Enemy telegraphs and nothing else. It is
 * drawn after the palette snap, never through it: tools/check.mjs proves no scene colour
 * can land on it.
 */
export const DANGER = [0x4d0a2b, 0x8f0f45, 0xd4145a, 0xff3d7f, 0xff8fb0, 0xffd6e2];

/**
 * Flat list of every colour of the river bank's table (index order is stable: ramp order, then
 * within ramp). One table per place (docs/DESIGN.md): this one is Mictlan's and the default.
 */
export const PALETTE = MICTLAN_RAMPS.flatMap((n) => RAMPS[n]);

/**
 * The table of each place: which ramps a lit pixel there may snap to. Every table carries the
 * ramps the hero, the effects and the hud are painted from, so those look the same everywhere;
 * what differs is the place's own materials. `mictlan` is exactly PALETTE.
 * @type {Record<string, string[]>}
 */
export const PLACES = {
  mictlan: MICTLAN_RAMPS,
  // (no `stone`, `water` or `reed`: the Bardo's stone is dusk, and nothing here is painted from the other two)
  bardo: ['void', 'silt', 'obsidian', 'ember', 'amber', 'bone', 'turq', 'indigo', 'ash', 'umber', 'dusk', 'mauve', 'gold', 'haze', 'leaf', 'petal'],
};
const tables = new Map();
/**
 * A place's table: its colours, which ramp each belongs to, and its lookup table (built once).
 * @param {string} [place]
 * @returns {{ place: string, palette: number[], rampOf: number[], lut: Uint8Array }}
 */
export function tableOf(place = 'mictlan') {
  let t = tables.get(place);
  if (!t) {
    const names = PLACES[place];
    if (!names) throw new Error(`unknown place '${place}'`);
    const palette = place === 'mictlan' ? PALETTE : names.flatMap((n) => RAMPS[n]);
    t = { place, palette, rampOf: names.flatMap((n, k) => RAMPS[n].map(() => k)), get lut() { return buildLut(palette); } };
    tables.set(place, t);
  }
  return t;
}

/** Colour from a ramp at t in 0..1 (dark -> light). */
export function ramp(name, t) {
  const r = RAMPS[name];
  if (!r) throw new Error(`unknown ramp '${name}'`);
  const i = Math.round(Math.max(0, Math.min(1, t)) * (r.length - 1));
  return r[i];
}

/** Colour by ramp index, clamped. */
export function rampAt(name, i) {
  const r = RAMPS[name];
  if (!r) throw new Error(`unknown ramp '${name}'`);
  return r[Math.max(0, Math.min(r.length - 1, i | 0))];
}

// ---- OKLab -------------------------------------------------------------------------

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** sRGB 0..255 -> OKLab [L, a, b] */
export function oklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

// ---- Lookup table -------------------------------------------------------------------

/** cells per axis; input is quantised to 6 bits per channel */
export const LUT_SIZE = 64;
/** OKLab distance beyond which two palette colours are never dithered together */
const MAX_DITHER_DIST = 0.22;

/** 4x4 Bayer thresholds in (0, 1) */
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * Which colour a pixel dithers toward, and how much of the frame dithers.
 *  mode 'nearest': the second-nearest palette colour of any ramp; 'ramp': the next step on
 *  the same ramp (see pixel-lighting-pipeline). deadZone: dither weights below this (on the
 *  0..0.5 scale) become 0, so colours near a palette entry snap cleanly.
 * These are look settings: the values here are the starter's, and each stays provisional
 * until a blind A/B on this game's own frames is recorded in docs/DECISIONS.md.
 */
export const DITHER_PARTNER = { mode: 'nearest', crossPerp: 0.04, deadZone: 0.36 };
/** same-ramp partners: max OKLab step between them, and max distance off that segment */
const SAME_RAMP_MAX = 0.3, SAME_RAMP_PERP = 0.08;

/** palette index -> ramp number, for PALETTE */
const RAMP_OF = MICTLAN_RAMPS.flatMap((n, k) => RAMPS[n].map(() => k));

const cache = new Map();
/** tables for the other places' palettes, by the palette array itself */
const otherLuts = new WeakMap();

/**
 * 64^3 RGBA8 table. Cell (r>>2, g>>2, b>>2) at index ((r*64 + g)*64 + b) holds
 * [nearest palette index, dither partner index, dither weight 0..255, 255].
 * As a WebGL 3D texture this is width = b, height = g, depth = r.
 * @param {number[]} [palette] a custom palette has no ramp information, so it uses 'nearest'
 * @param {'ramp' | 'nearest'} [mode]
 */
export function buildLut(palette = PALETTE, mode = DITHER_PARTNER.mode) {
  const ramps = palette === PALETTE ? RAMP_OF : null;
  if (!ramps) mode = 'nearest';
  const dz = DITHER_PARTNER.deadZone;
  const key = palette === PALETTE ? `${mode}:${DITHER_PARTNER.crossPerp}:${dz}` : null;
  if (key && cache.has(key)) return cache.get(key);
  const otherKey = `${mode}:${dz}`;
  if (!key && otherLuts.get(palette)?.key === otherKey) return otherLuts.get(palette).lut;
  const N = LUT_SIZE, P = palette.length;
  const lab = new Float64Array(P * 3);
  for (let i = 0; i < P; i++) {
    const c = palette[i], v = oklab((c >> 16) & 255, (c >> 8) & 255, c & 255);
    lab[i * 3] = v[0]; lab[i * 3 + 1] = v[1]; lab[i * 3 + 2] = v[2];
  }
  const out = new Uint8Array(N * N * N * 4);
  const step = 255 / (N - 1);
  for (let ri = 0; ri < N; ri++) for (let gi = 0; gi < N; gi++) for (let bi = 0; bi < N; bi++) {
    const [L, A, B] = oklab(ri * step, gi * step, bi * step);
    let i1 = 0, d1 = Infinity, i2 = 0, d2 = Infinity;
    for (let p = 0; p < P; p++) {
      const dl = L - lab[p * 3], da = A - lab[p * 3 + 1], db = B - lab[p * 3 + 2];
      const d = dl * dl + da * da + db * db;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = p; } else if (d < d2) { d2 = d; i2 = p; }
    }
    // project the colour onto the segment from i1 toward a candidate partner j
    const along = (j) => {
      const ex = lab[j * 3] - lab[i1 * 3], ey = lab[j * 3 + 1] - lab[i1 * 3 + 1], ez = lab[j * 3 + 2] - lab[i1 * 3 + 2];
      const e2 = ex * ex + ey * ey + ez * ez;
      if (!(e2 > 0)) return null;
      const t = ((L - lab[i1 * 3]) * ex + (A - lab[i1 * 3 + 1]) * ey + (B - lab[i1 * 3 + 2]) * ez) / e2;
      const tc = Math.max(0, Math.min(1, t));
      const px = L - (lab[i1 * 3] + tc * ex), py = A - (lab[i1 * 3 + 1] + tc * ey), pz = B - (lab[i1 * 3 + 2] + tc * ez);
      return { j, t, len: Math.sqrt(e2), perp: Math.hypot(px, py, pz) };
    };
    let best = null;
    if (mode === 'ramp') {
      for (const j of [i1 - 1, i1 + 1]) {
        if (j < 0 || j >= P || ramps[j] !== ramps[i1]) continue;
        const s = along(j);
        if (s && s.t > 0 && s.len <= SAME_RAMP_MAX && s.perp <= SAME_RAMP_PERP && (!best || s.perp < best.perp)) best = s;
      }
      if (!best && ramps[i2] !== ramps[i1]) {
        const s = along(i2);
        if (s && s.t > 0 && s.len <= MAX_DITHER_DIST && s.perp <= DITHER_PARTNER.crossPerp) best = s;
      }
    } else {
      const s = along(i2);
      if (s && s.len <= MAX_DITHER_DIST) best = s;
    }
    let w = 0, partner = i1;
    if (best) {
      w = Math.max(0, Math.min(0.5, best.t));
      w = w <= dz ? 0 : ((w - dz) / (0.5 - dz)) * 0.5;
      partner = best.j;
    }
    const o = ((ri * N + gi) * N + bi) * 4;
    out[o] = i1; out[o + 1] = partner; out[o + 2] = Math.round(w * 2 * 255); out[o + 3] = 255;
  }
  if (key) cache.set(key, out); else otherLuts.set(palette, { key: otherKey, lut: out });
  return out;
}

/** share of table cells that dither, and of those, how many cross ramps (for checks and A/B) */
export function lutStats(lut = buildLut()) {
  let dither = 0, cross = 0;
  for (let o = 0; o < lut.length; o += 4) {
    if (!lut[o + 2]) continue;
    dither++;
    if (RAMP_OF[lut[o]] !== RAMP_OF[lut[o + 1]]) cross++;
  }
  const cells = lut.length / 4;
  return { ditherPct: Math.round((dither / cells) * 1000) / 10, crossRampPct: dither ? Math.round((cross / dither) * 1000) / 10 : 0 };
}

/**
 * Snap one colour to the palette with ordered dither (the CPU twin of the GPU pass).
 * Weight is stored doubled (0..0.5 -> 0..255) so the threshold compares against w/2.
 * @returns {number} 0xRRGGBB
 */
export function snap(r, g, b, x, y, strength = 1, lut = buildLut(), palette = PALETTE) {
  const N = LUT_SIZE, q = (v) => Math.round((Math.max(0, Math.min(255, v)) / 255) * (N - 1));
  const o = ((q(r) * N + q(g)) * N + q(b)) * 4;
  const w = (lut[o + 2] / 255) * 0.5 * strength;
  return palette[w > BAYER4[(y & 3) * 4 + (x & 3)] ? lut[o + 1] : lut[o]];
}

// ---- Shared lighting constants ------------------------------------------------------
// The preview (CPU) and the game (GPU) use the same response curve, so a piece that
// reads well in the gallery reads the same way under the game's lights.

export const LIGHTING = {
  /** light added by a fully emissive pixel */
  EMISSIVE: 2.2,
  /** above 1, light rolls off toward 1 + SHOULDER (brightens along the ramp, never blows out) */
  SHOULDER: 0.6,
  /** how coloured light rolls off above 1: 'hue' keeps warm light warm, 'channel' drifts to grey */
  TONE: 'hue',
  /** point-light falloff: 'even' is (1 - d²/r²)², 'focused' is (1 - d/r)² */
  FALLOFF: 'even',
  /** point lights: how far past 90 degrees a surface still catches light (0 = hard Lambert) */
  WRAP: 0.35,
  /** height of a light above the floor when its definition gives none */
  LIGHT_Z: 30,
  /**
   * Gallery preview: ambient plus a key light from the upper left of the image and in front
   * of the viewer (y is down the screen, toward the viewer; z is up out of the floor), so
   * floors and viewer-facing faces land at ~1.0 and show exactly their painted colour.
   */
  PREVIEW_AMBIENT: 0.52,
  PREVIEW_KEY: [-0.5, 0.35, 0.8],
  PREVIEW_KEY_GAIN: 0.6,
};

/**
 * Light amount -> colour multiplier. Linear up to 1 (a pixel under full light shows its
 * albedo exactly, so it snaps back to the colour it was painted with), then a soft
 * shoulder so bright light walks up the ramp instead of clipping to white.
 */
export function shoulder(L) {
  return L <= 1 ? L : 1 + LIGHTING.SHOULDER * (1 - Math.exp(-(L - 1) * 1.5));
}
