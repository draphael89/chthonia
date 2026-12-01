// Pieces for the Bardo Threshold (non-combat waiting sanctuary, OURS per docs/LORE.md).
// Strictly non-Mexica and non-sectarian: cool carved slate, pale wax candles, soft mist,
// quiet fellow-dead Smith at a cold anvil, weapon plinths, and the threshold gate.
// DOM-free, deterministic, 100% on PALETTE (zero DANGER pixels).

import { registerArt } from '../../registry.js';
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { sculpt, lathe, blade, grid, selout, despeckle, darkestOf, R } from '../../paintkit.js';

const VOID = R('void', 0);
const dark = darkestOf(VOID, 1);

// ---- bardo.candle: quiet sanctuary wax taper on low stone saucer ---------------------------
const CANDLE_FRAMES = 4;
registerArt({
  id: 'bardo.candle',
  kind: 'prop',
  size: { w: 16, h: 24 },
  anchor: { x: 8, y: 20 },
  params: { size: 0, frame: 0 },
  frames: CANDLE_FRAMES, frameTicks: 8,
  variants: [{ size: 0, frame: 0 }, { size: 0, frame: 2 }, { size: 1, frame: 0 }, { size: 1, frame: 2 }],
  notes: 'Quiet Bardo sanctuary candle on a low slate saucer. Soft pale-amber glow, calm breathing flame.',
  cast: (p) => ({ dy: -1, rx: 3.5, ry: 2, h: p.size ? 12 : 8 }),
  light: (p) => ({ dx: 0, dy: -1, z: p.size ? 14 : 10, radius: p.size ? 72 : 56, color: 0xeed9b0, intensity: p.size ? 1.45 : 1.1, flicker: 0.06, glow: 0.14 }),
  bake(p) {
    const b = new PixelBuf(16, 24);
    const big = (p.size ?? 0) > 0;
    const candleH = big ? 10.5 : 6.5;
    // Low smooth slate saucer & slender pale wax column
    sculpt(b, { ox: 8, oy: 20, x0: -5, x1: 5, y0: -5, y1: 5, z1: candleH + 2 }, lathe((z) => {
      if (z < 1.8) return 4.2;
      if (z < 2.6) return 3.2;
      if (z < candleH) return big ? 1.7 : 1.45;
      return 0;
    }, candleH, (x, y, z) => {
      if (z < 2.6) return R('stone', x < 0 ? 4 : 2);
      if (z > candleH - 1.5) return R('bone', 6);
      return R('bone', x < -0.3 ? 5 : 3);
    }));
    // Calm pear-shaped candle flame (gentle 1px breathing sway across 4 frames, zero orphan pixels)
    const tipY = Math.round(20 - candleH);
    const sway = [0, 1, 0, 0][(p.frame ?? 0) % 4];
    const tall = ((p.frame ?? 0) & 1) === 1;
    b.rect(7, tipY - 3, 2, 3, { c: R('ember', 7), h: candleH + 2, e: 1, n: [0, 0] });
    b.put(7 + sway, tipY - 4, { c: R('ember', 8), h: candleH + 4, e: 1, n: [0, 0] });
    b.put(8, tipY - 4, { c: R('ember', 6), h: candleH + 4, e: 1, n: [0, 0] });
    if (tall) {
      b.put(7 + sway, tipY - 5, { c: R('bone', 6), h: candleH + 5, e: 1, n: [0, 0] });
      b.put(7 + sway, tipY - 4, { c: R('ember', 8), h: candleH + 4, e: 1, n: [0, 0] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- bardo.pedestal: low cool stone weapon plinth (sword / staff / daggers) ----------------
registerArt({
  id: 'bardo.pedestal',
  kind: 'prop',
  size: { w: 34, h: 38 },
  anchor: { x: 17, y: 33 },
  params: { weapon: 'sword', equipped: false },
  variants: [
    { weapon: 'sword', equipped: false },
    { weapon: 'staff', equipped: false },
    { weapon: 'daggers', equipped: false },
    { weapon: 'sword', equipped: true },
  ],
  notes: 'Low chamfered Bardo stone plinth displaying Wayfarer Sword, Ocotl Ash-Staff, or Itztli Twin Blades (empty cradle when equipped).',
  cast: { dy: -2, rx: 9.5, ry: 4.8, h: 14 },
  light: (p) => (p.equipped ? null : {
    dx: 0, dy: -2, z: 16, radius: 52,
    color: p.weapon === 'staff' ? 0xf2b578 : p.weapon === 'daggers' ? 0x9ec8d8 : 0x9de6d4,
    intensity: 0.95, flicker: 0.04, glow: 0.1,
  }),
  bake(p) {
    const b = new PixelBuf(34, 38);
    // Chamfered stone plinth base
    sculpt(b, { ox: 17, oy: 33, x0: -11, x1: 11, y0: -8, y1: 8, z1: 14 }, lathe((z) => {
      if (z < 2.8) return 9.6;
      if (z < 10.2) return 7.4;
      if (z < 12.8) return 8.8;
      return 0;
    }, 12.8, (x, y, z) => {
      if (z > 10.2) return R('stone', x < -2 ? 5 : x > 2 ? 3 : 4);
      if (z > 8.6 && z <= 10.2) return R('ash', 2);                    // inlaid cool silver-ash trim
      if (z < 2.8) return R('stone', x < 0 ? 3 : 2);
      return R('stone', x < -1.5 ? 4 : x > 1.8 ? 2 : 3);
    }));
    // Quiet stone cradle notches atop the plinth
    b.rect(11, 20, 2, 2, { c: R('stone', 5), h: 13, n: [-0.2, 0.3] });
    b.rect(21, 20, 2, 2, { c: R('stone', 4), h: 13, n: [0.2, 0.3] });

    if (!p.equipped) {
      if (p.weapon === 'staff') {
        // Long charred ocotl pine ash-staff lying diagonally across cradle, cotton cord wrap & warm ember tip
        blade(b, 6, 21, 28, 12, 2.4, 2.2, (x, y, t, s) => {
          if (t > 0.84) return { c: R('ember', t > 0.92 ? 7 : 5), h: 16, e: 0.85, n: [0, 0.3] };
          if (t > 0.4 && t < 0.56) return { c: R('bone', 5), h: 16, e: 0.2, n: [0, 0.4] };
          return { c: R('silt', s < 0 ? 4 : 2), h: 15, n: [0, s * 0.5] };
        });
      } else if (p.weapon === 'daggers') {
        // Crossed paired black obsidian Itztli Twin Blades with gleaming pale honed edges
        blade(b, 10, 20, 22, 10, 2.6, 1.3, (x, y, t, s) => ({
          c: t < 0.25 ? R('turq', 4) : s < -0.15 ? R('obsidian', 6) : R('obsidian', 2),
          h: 16, e: s < -0.15 ? 0.55 : 0.12, s: 0.9, g: 0.95, n: [-0.2, 0.3],
        }));
        blade(b, 24, 20, 12, 10, 2.6, 1.3, (x, y, t, s) => ({
          c: t < 0.25 ? R('turq', 4) : s > 0.15 ? R('obsidian', 6) : R('obsidian', 2),
          h: 17, e: s > 0.15 ? 0.55 : 0.12, s: 0.9, g: 0.95, n: [0.2, 0.3],
        }));
      } else {
        // Wayfarer's Blade: steel-and-obsidian short sword with turquoise guard hovering/poised diagonally
        blade(b, 11, 21, 24, 9, 2.6, 1.4, (x, y, t, s) => ({
          c: t < 0.16 ? R('indigo', 1) : s < 0 ? R('obsidian', 6) : R('obsidian', 3),
          h: 16, e: s < 0 ? 0.52 : 0.15, s: 0.95, g: 0.92, n: [-0.2, 0.3],
        }));
        // Turquoise hilt cross-guard
        blade(b, 11, 16, 16, 21, 1.8, 1.8, () => ({ c: R('turq', 5), h: 17, e: 0.35, n: [0, 0.4] }));
      }
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- bardo.smith: seated non-Mexica fellow dead smith beside a cool stone/iron anvil -------
const SMITH_FRAMES = 4;
const SMITH_KEY = (h0) => ({
  o: (x, y) => ({ c: R('stone', 0), h: h0(y), n: [0, 0.5] }),          // crisp dark outline
  h: (x, y) => ({ c: R('ash', 3), h: h0(y), n: [-0.25, 0.4], e: 0.18 }), // pale hood highlight
  H: (x, y) => ({ c: R('ash', 2), h: h0(y), n: [0.1, 0.45], e: 0.14 }),  // hood mid
  f: (x, y) => ({ c: R('indigo', 0), h: h0(y), n: [0, 0.4] }),         // shadowed face recess
  c: (x, y) => ({ c: R('stone', 4), h: h0(y), n: [-0.2, 0.45], e: 0.1 }), // draped shoulder mantle
  C: (x, y) => ({ c: R('stone', 3), h: h0(y), n: [0.1, 0.45], e: 0.08 }), // mantle fold
  d: (x, y) => ({ c: R('indigo', 2), h: h0(y), n: [0, 0.45] }),        // dark lower robe
  D: (x, y) => ({ c: R('indigo', 1), h: h0(y), n: [0, 0.5] }),         // deep robe shadow
  t: (x, y) => ({ c: R('turq', 4), h: h0(y), e: 0.25, n: [0, 0.4] }),  // quiet turquoise cord/charm
  a: (x, y) => ({ c: R('obsidian', 4), h: h0(y), s: 0.65, g: 0.8, n: [0, 0.3] }), // cool anvil top
  A: (x, y) => ({ c: R('obsidian', 2), h: h0(y), s: 0.4, g: 0.6, n: [0, 0.5] }),  // anvil body
  m: (x, y) => ({ c: R('bone', 4), h: h0(y), n: [0, 0.4] }),           // smith's resting hammer
  e: (x, y) => ({ c: R('turq', 6), h: h0(y), e: 0.85, n: [0, 0] }),    // subtle chalchihuitl temper spark
  g: (x, y) => ({ c: R('jade', 4), h: h0(y), e: 0.6, n: [0, 0] }),     // jade heart glow on anvil
  s: () => ({ c: R('stone', 0), h: 0, n: [0, 0] }),                    // ground shadow
});
const SMITH_BASE = (frame) => {
  const breathe = frame === 1 || frame === 2;
  const tap = frame === 2;
  return [
    breathe ? '..........oooo..............' : '............................',
    breathe ? '.........ohhhHo.............' : '..........oooo..............',
    breathe ? '........ohHffHoo............' : '.........ohhhHo.............',
    breathe ? '........oHHffHCo............' : '........ohHffHoo............',
    breathe ? '.......occCCCCcCo...........' : '........oHHffHCo............',
    '......occcCCCCcCCo..........',
    '.....occcCttttCCCco.........',
    '.....oCCCdddddCCCCo..oo.....',
    tap ? '....oCCCddddmmmoo..oeeoo....' : '....oCCCdddddmmmo...ggoo....',
    '....oCCddddddDDCo.oaaaaaao..',
    '....oCddddddddDDo.ooAAAAoo..',
    '....oDddddddddDDo...oAAo....',
    '....oDDDDDDDDDDDo..oAAAAo...',
    '.....ooooooooooo...oooooo...',
    '...ssssssssssssssssssssss...',
  ];
};
registerArt({
  id: 'bardo.smith',
  kind: 'actor',
  size: { w: 32, h: 24 },
  anchor: { x: 14, y: 21 },
  params: { frame: 0 },
  frames: SMITH_FRAMES, frameTicks: 14,
  variants: [{ frame: 0 }, { frame: 2 }],
  notes: 'Seated non-Mexica fellow dead Bardo Smith beside a cool anvil with resting hammer & subtle chalchihuitl spark (OURS).',
  cast: { dy: -2, rx: 11, ry: 4.5, h: 14 },
  light: () => ({ dx: 6, dy: -2, z: 10, radius: 50, color: 0x94d8c8, intensity: 0.85, flicker: 0.05, glow: 0.08 }),
  bake(p) {
    const b = new PixelBuf(32, 24);
    const rows = SMITH_BASE((p.frame ?? 0) % SMITH_FRAMES);
    grid(b, 2, 22 - rows.length, rows, SMITH_KEY((y) => Math.max(0, 21 - y)));
    return b;
  },
});

// ---- bardo.chronicle: upright weathered slate Chronicle Stone ------------------------------
registerArt({
  id: 'bardo.chronicle',
  kind: 'prop',
  size: { w: 26, h: 38 },
  anchor: { x: 13, y: 34 },
  params: {},
  variants: [{}],
  notes: 'Upright weathered slate Chronicle Stone recording past crossings and discovered synergies (OURS).',
  cast: { dy: -2, rx: 7, ry: 3.5, h: 24 },
  light: () => ({ dx: 0, dy: -2, z: 18, radius: 48, color: 0xa6c8d8, intensity: 0.75, flicker: 0.02, glow: 0.08 }),
  bake() {
    const b = new PixelBuf(26, 38);
    // Low base plinth + upright chamfered slate tablet
    b.ellipse(13, 33, 8.5, 3.2, { c: R('stone', 2), h: 2, n: [0, 0.3] });
    for (let y = 9; y <= 32; y++) {
      const topTaper = y < 13 ? 13 - y : 0;
      const x0 = 6 + topTaper, x1 = 19 - topTaper;
      for (let x = x0; x <= x1; x++) {
        const edgeL = x === x0, edgeR = x === x1, top = y === 9;
        const c = top || edgeL ? R('stone', 5) : edgeR ? R('stone', 2) : R('stone', 3);
        b.put(x, y, { c, h: 33 - y, n: [edgeL ? -0.45 : edgeR ? 0.45 : 0, 0.35], s: 0.2, g: 0.45 });
      }
    }
    // Carved pale-ash chronicle lines & calm turquoise inlaid record bar
    for (const ry of [14, 18, 22, 26]) {
      const len = ry === 18 ? 7 : ry === 26 ? 6 : 8;
      b.rect(9, ry, len, 1, { c: R('ash', 3), h: 33 - ry, e: 0.22, n: [0, 0.3] });
    }
    b.rect(12, 11, 2, 2, { c: R('turq', 5), h: 22, e: 0.7, n: [0, 0.3] });
    despeckle(b);
    selout(b, dark);
    return b;
  },
});

// ---- bardo.gate: threshold archway opening onto Apanohuayan --------------------------------
const GATE_FRAMES = 4;
registerArt({
  id: 'bardo.gate',
  kind: 'prop',
  size: { w: 48, h: 58 },
  anchor: { x: 24, y: 52 },
  params: { open: true, frame: 0 },
  frames: GATE_FRAMES, frameTicks: 10,
  variants: [{ open: true, frame: 0 }, { open: true, frame: 2 }, { open: false, frame: 0 }],
  notes: 'Bardo Threshold Descent Gate: twin cool dark-slate archway monoliths framing a shimmering turquoise/silver mist veil into Apanohuayan (OURS).',
  cast: [
    { dy: -2, rx: 5.5, ry: 3.5, dx: -13, h: 36 },
    { dy: -2, rx: 5.5, ry: 3.5, dx: 13, h: 36 },
  ],
  light: (p) => (p.open !== false ? { dx: 0, dy: -2, z: 22, radius: 108, color: 0x8be2d4, intensity: 1.85, flicker: 0.08, glow: 0.2 } : null),
  bake(p) {
    const b = new PixelBuf(48, 58), open = p.open !== false, f = (p.frame ?? 0) % GATE_FRAMES;
    // Stepped stone threshold sill
    b.rect(7, 48, 34, 5, (x, y, u, v) => ({ c: R('stone', v < 0.45 ? 4 : 2), h: 2.5, n: [0, v > 0.6 ? 0.5 : 0] }));
    // Luminous vertical threshold mist veil inside the opening (drawn behind pillars)
    if (open) {
      for (let y = 14; y <= 48; y++) for (let x = 14; x <= 33; x++) {
        const cx = Math.abs(x - 23.5) / 10, cy = (y - 14) / 34;
        const wave = Math.sin(cy * 6.28 - f * 1.57 + cx * 2.1);
        const core = (1 - cx * cx) * (0.45 + 0.55 * (1 - cy * 0.45));
        const val = core + wave * 0.14;
        const c = val > 0.72 ? R('turq', 7) : val > 0.52 ? R('turq', 5) : val > 0.34 ? R('turq', 3) : R('indigo', 2);
        const em = val > 0.72 ? 0.95 : val > 0.52 ? 0.65 : val > 0.34 ? 0.38 : 0.18;
        b.put(x, y, { c, h: Math.max(2, 49 - y), e: em, n: [0, 0.2] });
      }
    } else {
      b.rect(14, 14, 20, 34, { c: R('indigo', 0), h: 4, n: [0, 0.2] });
    }
    // Twin monolithic carved slate side jambs
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? 7 : 33;
      for (let y = 10; y <= 50; y++) for (let dx = 0; dx < 8; dx++) {
        const x = x0 + dx;
        const inner = (side < 0 && dx >= 6) || (side > 0 && dx <= 1);
        const outer = (side < 0 && dx === 0) || (side > 0 && dx === 7);
        const groove = (y === 22 || y === 36) && dx >= 2 && dx <= 5;
        let idx = outer ? (side < 0 ? 5 : 2) : inner ? 4 : 3;
        if (groove) idx = 1;
        b.put(x, y, { c: R('stone', idx), h: 51 - y, n: [outer ? side * 0.55 : inner ? -side * 0.35 : 0, 0.35], s: 0.22, g: 0.5 });
      }
    }
    // Heavy overhanging lintel stone crowning the archway
    for (let y = 5; y <= 14; y++) {
      const trim = y < 7 ? 2 : 0;
      for (let x = 4 + trim; x <= 43 - trim; x++) {
        const top = y <= 7, bot = y >= 13;
        const c = top ? R('stone', 5) : bot ? R('stone', 1) : x < 16 ? R('stone', 4) : x > 32 ? R('stone', 2) : R('stone', 3);
        b.put(x, y, { c, h: 46 - (y - 5), n: [0, top ? -0.35 : bot ? 0.65 : 0.3], s: 0.2, g: 0.45 });
      }
    }
    // Calm central turquoise threshold diamond inlaid in the lintel
    if (open) {
      b.rect(22, 8, 4, 3, { c: R('turq', 6), h: 44, e: 0.85, n: [0, 0.3] });
      b.rect(23, 7, 2, 5, { c: R('turq', 7), h: 45, e: 0.95, n: [0, 0.3] });
    }
    despeckle(b);
    selout(b, dark);
    return b;
  },
});
