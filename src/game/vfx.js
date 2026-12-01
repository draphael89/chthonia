// Hyper-juicy visual effects engine for Chthonia.
// Runs strictly on the visual update clock (animates smoothly THROUGH hitstop freezes)
// and owns its own seeded RNG stream so visuals NEVER perturb fight simulation determinism.
//
// Palette invariant: 100% PALETTE / RAMPS colours only. NEVER uses the reserved DANGER hue.
// Orphan invariant: floating embers, sparks, and status particles draw 2px+ clusters so
// rendered frames stay cleanly under 1.0% orphan pixels.

import { createRng, hashInts } from '../engine/rng.js';
import { RAMPS } from '../engine/palette.js';
import { PixelBuf } from '../engine/pixelbuf.js';
import { getArt, artIds } from '../art/registry.js';
import { FEEDBACK } from './tuning.js';
import { paintPixelText } from './hud.js';

const DEATH_WHITE = 3, DEATH_TICKS = 18;
const RECOIL = [5, 8, 12], RECOIL_TICKS = 12, FLASH_FULL = 2, FLASH_HALF = 2;
const GHOST_LIFE = 8, SUPER_GHOST_LIFE = 14;

/** Element / deity colour palettes (all strictly from RAMPS, zero DANGER). */
const ELEMENT_STYLE = {
  default: { light: 0xe6fbf2, tones: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]], text: RAMPS.bone[6], ring: [RAMPS.bone[6], RAMPS.turq[5], RAMPS.turq[3]] },
  fire:    { light: 0xff9b3e, tones: [RAMPS.ember[8], RAMPS.ember[6], RAMPS.ember[4]], text: RAMPS.ember[6], ring: [RAMPS.ember[7], RAMPS.ember[5], RAMPS.ember[3]] },
  bleed:   { light: 0x9cbcbd, tones: [RAMPS.obsidian[6], RAMPS.obsidian[4], RAMPS.obsidian[2]], text: RAMPS.obsidian[5], ring: [RAMPS.obsidian[6], RAMPS.obsidian[4], RAMPS.obsidian[2]] },
  wind:    { light: 0xbff5e6, tones: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]], text: RAMPS.turq[6], ring: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]] },
  shadow:  { light: 0x7480b9, tones: [RAMPS.bone[6], RAMPS.indigo[5], RAMPS.indigo[3]], text: RAMPS.indigo[5], ring: [RAMPS.bone[5], RAMPS.indigo[5], RAMPS.indigo[3]] },
  ghost:   { light: 0x62cdb8, tones: [RAMPS.turq[7], RAMPS.turq[5], RAMPS.turq[3]], text: RAMPS.turq[6], ring: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]] },
  stagger: { light: 0xffd268, tones: [RAMPS.amber[4], RAMPS.amber[3], RAMPS.bone[5]], text: RAMPS.amber[4], ring: [RAMPS.amber[4], RAMPS.amber[3], RAMPS.bone[4]] },
  jade:    { light: 0x62cdb8, tones: [RAMPS.bone[6], (RAMPS.jade ?? RAMPS.turq)[5] ?? RAMPS.turq[5], (RAMPS.jade ?? RAMPS.turq)[3] ?? RAMPS.turq[3]], text: (RAMPS.jade ?? RAMPS.turq)[5] ?? RAMPS.turq[5], ring: [RAMPS.bone[6], (RAMPS.jade ?? RAMPS.turq)[4] ?? RAMPS.turq[4], RAMPS.turq[2]] },
};

const MOTE_PRESETS = {
  chip:   { spread: 0.7, speed: [50, 130], up: [30, 90], g: 260, life: [14, 24], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.stone[4]] },
  glint:  { spread: 0.5, speed: [70, 170], up: [20, 70], g: 200, life: [7, 13], tones: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]], e: 1 },
  ash:    { spread: 0, speed: [6, 30], up: [14, 46], g: 22, life: [24, 48], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]] },
  dust:   { spread: 2.4, speed: [8, 28], up: [6, 22], g: 60, life: [12, 22], tones: [RAMPS.silt[5], RAMPS.silt[4], RAMPS.silt[3]] },
  stone:  { spread: 0.95, speed: [36, 108], up: [36, 86], g: 270, life: [14, 24], tones: [RAMPS.stone[6], RAMPS.stone[4], RAMPS.stone[3]] },
  pant:   { spread: 0, speed: [1, 6], up: [10, 20], g: 0, life: [14, 24], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]] },
  shard:  { spread: 0.9, speed: [40, 110], up: [30, 80], g: 240, life: [12, 22], tones: [RAMPS.bone[6], RAMPS.bone[4], RAMPS.ash[3]] },
  fire:   { spread: 0.9, speed: [24, 92], up: [26, 78], g: 120, life: [14, 28], tones: [RAMPS.ember[8], RAMPS.ember[6], RAMPS.ember[4]], e: 1 },
  bleed:  { spread: 0.85, speed: [32, 96], up: [18, 56], g: 290, life: [12, 22], tones: [RAMPS.obsidian[6], RAMPS.obsidian[4], RAMPS.obsidian[2]], e: 0.35 },
  wind:   { spread: 0.5, speed: [60, 140], up: [10, 36], g: 60, life: [10, 18], tones: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]], e: 0.8 },
  shadow: { spread: 0.8, speed: [22, 80], up: [16, 48], g: 90, life: [14, 24], tones: [RAMPS.bone[6], RAMPS.indigo[5], RAMPS.indigo[3]], e: 0.7 },
  ghost:  { spread: 3.14, speed: [18, 66], up: [18, 54], g: 70, life: [12, 22], tones: [RAMPS.turq[7], RAMPS.turq[5], RAMPS.turq[3]], e: 1 },
  stagger:{ spread: 3.14, speed: [46, 128], up: [36, 92], g: 220, life: [14, 26], tones: [RAMPS.amber[4], RAMPS.amber[3], RAMPS.bone[5]], e: 1 },
  heal:   { spread: 3.14, speed: [6, 22], up: [22, 46], g: 10, life: [20, 34], tones: [RAMPS.turq[7], RAMPS.turq[5], RAMPS.amber[4]], e: 1 },
};

const SYNERGY_LABELS = {
  syn_pyre_wind: 'PYRE-WIND!',
  syn_flayed_cinder: 'FLAYED CINDER!',
  syn_hearth_mirrors: 'HEARTH OF MIRRORS!',
  syn_obsidian_tempest: 'OBSIDIAN TEMPEST!',
  syn_mirror_cut: 'MIRROR-CUT!',
  syn_black_squall: 'BLACK SQUALL!',
};

/** Resolve active weapon slash tint from player riposte / active boons. */
export function resolveSlashTint(player, runState) {
  if (player?.riposteActive || player?.riposteTicks > 0) return 'ghost';
  const boons = runState?.boons ?? [];
  if (!boons.length) return 'default';
  // Prioritize most recent deity boon so newly chosen blessings immediately tint swings
  for (let i = boons.length - 1; i >= 0; i--) {
    const b = boons[i];
    const id = typeof b === 'string' ? b : (b?.id ?? '');
    const deity = typeof b === 'string' ? '' : (b?.deity ?? '');
    if (deity === 'xiuhtecuhtli' || id.startsWith('xiuh_')) return 'fire';
    if (deity === 'itzpapalotl' || id.startsWith('itz_')) return 'bleed';
    if (deity === 'ehecatl' || id.startsWith('ehec_')) return 'wind';
    if (deity === 'tezcatlipoca' || id.startsWith('tezc_')) return 'shadow';
  }
  return 'default';
}

/** Palette-pure slash smear recolouring fallback (100% RAMPS, zero DANGER). */
export function tintSlashBuf(src, tint) {
  if (!tint || tint === 'default') return src;
  const out = new PixelBuf(src.w, src.h);
  out.blit(src, 0, 0);
  const rampMap = {
    fire:   [RAMPS.ember[3], RAMPS.ember[5], RAMPS.ember[6], RAMPS.ember[7], RAMPS.ember[8]],
    bleed:  [RAMPS.obsidian[1], RAMPS.obsidian[2], RAMPS.obsidian[4], RAMPS.obsidian[5], RAMPS.obsidian[6]],
    wind:   [RAMPS.turq[3], RAMPS.turq[5], RAMPS.turq[6], RAMPS.turq[7], RAMPS.bone[6]],
    shadow: [RAMPS.indigo[1], RAMPS.indigo[3], RAMPS.indigo[4], RAMPS.indigo[5], RAMPS.bone[6]],
    ghost:  [RAMPS.turq[3], RAMPS.turq[5], RAMPS.turq[6], RAMPS.turq[7], RAMPS.bone[6]],
  }[tint];
  if (!rampMap) return src;
  for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) {
    if (!out.covered(x, y)) continue;
    const o = (y * out.w + x) * 4;
    const lum = (out.color[o] * 0.299 + out.color[o + 1] * 0.587 + out.color[o + 2] * 0.114) / 255;
    const idx = Math.min(rampMap.length - 1, Math.floor(lum * rampMap.length));
    out.tint(x, y, rampMap[idx]);
  }
  return out;
}

export function slashLightColor(tint) {
  return (ELEMENT_STYLE[tint] ?? ELEMENT_STYLE.default).light;
}

/**
 * @param {{ seed: number, viewW: number, viewH: number, motion?: 'full' | 'reduced' }} opts
 */
export function createVfx(opts) {
  const VIEW_W = opts.viewW, VIEW_H = opts.viewH;
  let rng = createRng(hashInts(opts.seed >>> 0, 0xe3be));
  let motion = opts.motion === 'reduced' ? 'reduced' : 'full';

  /** Cached lookup of optional art pieces registered by @art-director */
  let knownArt = null;
  function hasArt(id) {
    if (!knownArt) knownArt = new Set(artIds());
    if (knownArt.has(id)) return true;
    // Re-check once in case dynamic art loaded
    try { if (getArt(id)) { knownArt.add(id); return true; } } catch { /* not registered */ }
    return false;
  }

  let trauma = 0;
  let kick = { x: 0, y: 0 };
  let hurtFlash = 0;
  let hudJolt = 0;
  let ghostPulse = 0;

  /** Room transition fade state: 0..1 */
  let trans = null; // { phase: 'out'|'in', t: number, half: number, onMid: () => void }

  let ghosts = [];
  let bursts = [];
  let motes = [];
  let flashes = [];
  let deaths = [];
  let decals = [];
  let rings = [];
  let popups = [];
  let embers = [];
  const flinch = new Map();

  const fxBuf = new PixelBuf(VIEW_W, VIEW_H);
  const popBuf = new PixelBuf(VIEW_W, VIEW_H);

  function reset(seed) {
    if (seed !== undefined) rng = createRng(hashInts(seed >>> 0, 0xe3be));
    trauma = 0; kick = { x: 0, y: 0 }; hurtFlash = 0; hudJolt = 0; ghostPulse = 0;
    ghosts = []; bursts = []; motes = []; flashes = []; deaths = []; decals = [];
    rings = []; popups = []; embers = []; flinch.clear();
  }

  function clearCombat() {
    trauma = 0; kick = { x: 0, y: 0 }; hurtFlash = 0; hudJolt = 0; ghostPulse = 0;
    ghosts = []; bursts = []; motes = []; flashes = []; deaths = []; decals = [];
    rings = []; popups = []; flinch.clear();
  }

  function shakeBy(amount) {
    if (motion === 'reduced') return;
    trauma = Math.min(1, trauma + amount);
  }

  function kickBy(dir, px) {
    if (motion === 'reduced' || !dir) return;
    kick.x += dir[0] * px; kick.y += dir[1] * px * 0.6;
  }

  function throwMotes(n, x, y, z, dir, preset) {
    const o = typeof preset === 'string' ? (MOTE_PRESETS[preset] ?? MOTE_PRESETS.chip) : preset;
    const count = motion === 'reduced' ? Math.max(1, Math.ceil(n * 0.6)) : n;
    for (let i = 0; i < count; i++) {
      const a = dir ? Math.atan2(dir[1], dir[0]) + rng.range(-o.spread, o.spread) : rng.range(0, Math.PI * 2);
      const sp = rng.range(o.speed[0], o.speed[1]);
      motes.push({
        x: x + rng.range(-2, 2), y: y + rng.range(-1, 1), z: z + rng.range(0, 4),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: rng.range(o.up[0], o.up[1]),
        g: o.g, life: 0, max: rng.int(o.life[0], o.life[1]), tones: o.tones, e: o.e ?? 0,
      });
    }
  }

  function addFlash(x, y, z, radius, intensity, life, color = 0xe6fbf2) {
    flashes.push({ x, y, z, radius, intensity, age: 0, life, color });
  }

  function addRing(x, y, r0, r1, life, element = 'default') {
    const st = ELEMENT_STYLE[element] ?? ELEMENT_STYLE.default;
    rings.push({ x, y, r0, r1, age: 0, life, colors: st.ring });
    if (hasArt('fx.shockwave')) {
      bursts.push({ art: 'fx.shockwave', x, y, frames: 4, per: Math.max(2, Math.round(life / 4)), age: 0, params: { element: element === 'ghost' || element === 'jade' ? 'wind' : element, size: r1 > 28 ? 1 : 0 }, flat: true });
    }
  }

  function addPopup(text, x, y, color, opts2 = {}) {
    // Slight horizontal jitter so rapid multi-hit numbers stay readable
    const ox = opts2.spread ? rng.range(-opts2.spread, opts2.spread) : 0;
    popups.push({
      text: String(text),
      x: x + ox, y: y - (opts2.lift ?? 14),
      vy: opts2.vy ?? -0.55,
      color, outline: RAMPS.void[0],
      age: 0, life: opts2.life ?? 34,
      pop: opts2.pop ?? false,
    });
    if (popups.length > 28) popups.shift();
  }

  function addElementBurst(element, x, y) {
    if (hasArt('fx.element_burst')) {
      bursts.push({ art: 'fx.element_burst', x, y, frames: 4, per: 3, age: 0, params: { element }, top: true });
    }
  }

  function addGhost(x, y, anim, superGhost = false) {
    ghosts.push({ x, y, ...anim, age: 0, max: superGhost ? SUPER_GHOST_LIFE : GHOST_LIFE, superGhost });
  }

  function triggerTransition(onMid, halfTicks = 14) {
    const half = motion === 'reduced' ? Math.max(4, Math.round(halfTicks * 0.5)) : halfTicks;
    trans = { phase: 'out', t: 0, half, onMid };
  }

  function sparkAt(x, y, element = 'ghost', count = 10) {
    const st = ELEMENT_STYLE[element] ?? ELEMENT_STYLE.ghost;
    throwMotes(count, x, y, 8, null, MOTE_PRESETS[element] ?? MOTE_PRESETS.ghost);
    addRing(x, y, 3, 20, 14, element);
    addFlash(x, y, 10, 52, 1.3, 12, st.light);
  }

  /**
   * Process one simulation event for visuals & juice.
   * @param {any} ev
   * @param {{ ticks: number, sim: any, enemyDrawing?: (e: any) => any[] }} ctx
   */
  function onEvent(ev, ctx) {
    const ticks = ctx.ticks;
    const sim = ctx.sim;
    switch (ev.type) {
      case 'spawn':
        bursts.push({ art: 'fx.spawn', x: ev.x, y: ev.y, frames: 4, per: 10, age: 0, params: {} });
        break;
      case 'strike':
        if (ev.kind === 'scorpion' || ev.kind === 'xochitonal') {
          shakeBy(FEEDBACK.strike.trauma);
          const rad = ev.kind === 'xochitonal' ? 42 : 30;
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            throwMotes(1, ev.x + Math.cos(a) * rad, ev.y + Math.sin(a) * rad * 0.6, 1, [Math.cos(a), Math.sin(a)], 'dust');
          }
        } else if (ev.kind === 'centipede' || ev.kind === 'spider') {
          throwMotes(6, ev.x, ev.y, 1, null, 'dust');
        }
        break;
      case 'stopped':
        throwMotes(5, ev.x - ev.dir[0] * 2, ev.y - ev.dir[1] * 2, 3, [-ev.dir[0], -ev.dir[1]], 'dust');
        break;
      case 'land':
        shakeBy(FEEDBACK.strike.trauma);
        addRing(ev.x, ev.y, 4, 18, 10, 'default');
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          throwMotes(1, ev.x + Math.cos(a) * 6, ev.y + Math.sin(a) * 4, 1, [Math.cos(a), Math.sin(a)], 'dust');
        }
        break;
      case 'dodge':
        throwMotes(5, ev.x, ev.y, 0, null, 'dust');
        break;
      case 'ghostStep': {
        ghostPulse = 18;
        shakeBy(0.28);
        addRing(ev.x, ev.y, 4, 34, 16, 'ghost');
        throwMotes(12, ev.x, ev.y, 8, null, 'ghost');
        addElementBurst('ghost', ev.x, ev.y - 8);
        addFlash(ev.x, ev.y, 10, 74, 1.6, 12, ELEMENT_STYLE.ghost.light);
        addPopup('GHOST-STEP', ev.x, ev.y, RAMPS.turq[6], { lift: 22, life: 42, pop: true });
        if (sim?.player) addGhost(ev.x, ev.y, sim.player.anim(), true);
        break;
      }
      case 'hit': {
        const tier = Math.max(0, Math.min(2, ev.tier ?? 0));
        const f = FEEDBACK.tier[tier] ?? FEEDBACK.tier[0];
        const el = ev.element ?? (ev.riposte ? 'ghost' : 'default');
        const st = ELEMENT_STYLE[el] ?? ELEMENT_STYLE.default;
        shakeBy(f.trauma + (ev.crit || ev.riposte ? 0.16 : 0));
        kickBy(ev.dir, f.kick + (ev.crit || ev.riposte ? 1 : 0));
        bursts.push({ art: 'fx.spark', x: ev.x, y: ev.y - 7 - (ev.z ?? 0), frames: 4, per: 2, age: 0, params: { tier, dir: ev.facing ?? 0 }, top: true });
        if (el !== 'default') {
          addElementBurst(el, ev.x, ev.y - 8 - (ev.z ?? 0));
          throwMotes([3, 5, 8][tier], ev.x, ev.y, 8 + (ev.z ?? 0), ev.dir, MOTE_PRESETS[el] ?? 'glint');
        }
        throwMotes([4, 7, 11][tier], ev.x, ev.y, 6 + (ev.z ?? 0), ev.dir, 'chip');
        throwMotes([3, 5, 8][tier], ev.x, ev.y, 8 + (ev.z ?? 0), ev.dir, 'glint');
        addFlash(ev.x, ev.y, 10 + (ev.z ?? 0), 46 + 18 * tier + (ev.crit ? 14 : 0), 1.2 + 0.6 * tier, 6 + tier * 2, st.light);
        flinch.set(ev.id, { t: ticks, dir: ev.dir ?? [1, 0], tier: Math.min(2, tier + (ev.crit ? 1 : 0)) });
        if (tier === 2 || ev.riposte) {
          decals.push({ art: 'fx.scuff', x: ev.x, y: ev.y + 2, params: { dir: ev.facing ?? 0 }, age: 0, life: 420 });
          addRing(ev.x, ev.y, 4, ev.weapon === 'staff' ? 34 : 22, 11, el);
        }
        if (ev.broke) {
          shakeBy(0.18);
          throwMotes(8, ev.x, ev.y, 8 + (ev.z ?? 0), null, 'stagger');
          addRing(ev.x, ev.y, 3, 20, 12, 'stagger');
        }
        // Crisp floating pixel damage number (only when damage is known)
        if (ev.damage !== undefined && ev.damage > 0) {
          const dmgText = (ev.crit || ev.riposte) ? `${Math.round(ev.damage)}!` : String(Math.round(ev.damage));
          const col = ev.riposte ? RAMPS.turq[7] : ev.crit ? RAMPS.amber[4] : st.text;
          addPopup(dmgText, ev.x, ev.y - (ev.z ?? 0), col, { spread: 6, lift: 14, life: ev.crit || ev.riposte ? 38 : 28, pop: !!(ev.crit || ev.riposte) });
          if (ev.riposte) addPopup('RIPOSTE', ev.x, ev.y - (ev.z ?? 0), RAMPS.turq[6], { lift: 22, life: 38, pop: true });
          else if (ev.crit) addPopup('CRIT', ev.x, ev.y - (ev.z ?? 0), RAMPS.amber[4], { lift: 22, life: 34, pop: true });
        }
        break;
      }
      case 'wallSlam':
        shakeBy(0.58);
        kickBy(ev.dir, 2.5);
        throwMotes(14, ev.x, ev.y, 8, ev.dir ? [-ev.dir[0], -ev.dir[1]] : null, 'stone');
        throwMotes(6, ev.x, ev.y, 10, null, 'stagger');
        addRing(ev.x, ev.y, 4, 24, 13, 'stagger');
        addFlash(ev.x, ev.y, 10, 58, 1.5, 8, ELEMENT_STYLE.stagger.light);
        addPopup('WALL SLAM', ev.x, ev.y, RAMPS.amber[4], { lift: 20, life: 40, pop: true });
        break;
      case 'staggerBreak':
        shakeBy(0.5);
        addElementBurst('stagger', ev.x, ev.y - 10);
        addRing(ev.x, ev.y, 4, 28, 14, 'stagger');
        throwMotes(12, ev.x, ev.y, 10, null, 'stagger');
        addFlash(ev.x, ev.y, 12, 66, 1.6, 10, ELEMENT_STYLE.stagger.light);
        addPopup('STAGGER!', ev.x, ev.y, RAMPS.amber[4], { lift: 22, life: 42, pop: true });
        break;
      case 'bleedRupture':
        shakeBy(0.42);
        addElementBurst('bleed', ev.x, ev.y - 8);
        addRing(ev.x, ev.y, 3, 24, 12, 'bleed');
        throwMotes(14, ev.x, ev.y, 8, null, 'bleed');
        addFlash(ev.x, ev.y, 10, 56, 1.4, 9, ELEMENT_STYLE.bleed.light);
        addPopup(ev.damage ? `RUPTURE ${Math.round(ev.damage)}` : 'RUPTURE', ev.x, ev.y, RAMPS.obsidian[6], { lift: 20, life: 40, pop: true });
        break;
      case 'shadowEcho':
        addElementBurst('shadow', ev.x, ev.y - 8);
        addRing(ev.x, ev.y, 3, 20, 12, 'shadow');
        throwMotes(8, ev.x, ev.y, 8, null, 'shadow');
        addFlash(ev.x, ev.y, 10, 54, 1.35, 9, ELEMENT_STYLE.shadow.light);
        if (ev.damage) addPopup(String(Math.round(ev.damage)), ev.x, ev.y, RAMPS.indigo[5], { spread: 5, lift: 16, life: 30 });
        break;
      case 'statusTick': {
        const el = ev.status === 'burn' ? 'fire' : ev.status === 'bleed' ? 'bleed' : ev.status === 'gale' ? 'wind' : 'shadow';
        throwMotes(3, ev.x, ev.y, 8, null, el);
        if (ev.damage) addPopup(String(Math.round(ev.damage)), ev.x, ev.y, (ELEMENT_STYLE[el] ?? ELEMENT_STYLE.default).text, { spread: 6, lift: 12, life: 22 });
        break;
      }
      case 'synergyProc': {
        shakeBy(0.45);
        const label = SYNERGY_LABELS[ev.id] ?? (ev.name ? `${ev.name.toUpperCase()}!` : 'SYNERGY!');
        addRing(ev.x, ev.y, 5, 38, 16, 'fire');
        addRing(ev.x, ev.y, 2, 26, 14, 'ghost');
        throwMotes(10, ev.x, ev.y, 10, null, 'fire');
        throwMotes(8, ev.x, ev.y, 10, null, 'ghost');
        addFlash(ev.x, ev.y, 12, 82, 1.8, 12, 0xffd268);
        addPopup(label, ev.x, ev.y, RAMPS.amber[4], { lift: 26, life: 48, pop: true });
        break;
      }
      case 'web':
        throwMotes(6, ev.x, ev.y, 4, null, 'shard');
        break;
      case 'shockwave': {
        const el = ev.element ?? 'default';
        const st = ELEMENT_STYLE[el] ?? ELEMENT_STYLE.default;
        addRing(ev.x, ev.y, 4, ev.r ?? 32, 14, el);
        addFlash(ev.x, ev.y, 8, Math.max(48, (ev.r ?? 32) * 1.6), 1.25, 8, st.light);
        if (el !== 'default') throwMotes(6, ev.x, ev.y, 6, null, MOTE_PRESETS[el] ?? 'glint');
        break;
      }
      case 'bossPhase':
        shakeBy(0.85);
        addRing(ev.x, ev.y, 8, 64, 22, 'jade');
        addRing(ev.x, ev.y, 4, 46, 18, 'fire');
        throwMotes(18, ev.x, ev.y, 12, null, 'fire');
        throwMotes(14, ev.x, ev.y, 10, null, 'ghost');
        addFlash(ev.x, ev.y, 16, 110, 2.0, 18, 0xffa642);
        addPopup('XOCHITONAL RAGES', ev.x, ev.y, RAMPS.amber[4], { lift: 32, life: 56, pop: true });
        break;
      case 'bossWallCrash':
        shakeBy(0.95);
        addRing(ev.x, ev.y, 6, 52, 18, 'stagger');
        throwMotes(22, ev.x, ev.y, 12, null, 'stone');
        throwMotes(12, ev.x, ev.y, 14, null, 'stagger');
        addFlash(ev.x, ev.y, 14, 96, 1.9, 14, ELEMENT_STYLE.stagger.light);
        addPopup('STUNNED!', ev.x, ev.y, RAMPS.amber[4], { lift: 30, life: 52, pop: true });
        break;
      case 'bossDead':
        shakeBy(1.0);
        addRing(ev.x, ev.y, 6, 72, 26, 'jade');
        addRing(ev.x, ev.y, 4, 48, 20, 'stagger');
        throwMotes(28, ev.x, ev.y, 10, null, 'ash');
        throwMotes(20, ev.x, ev.y, 14, null, 'ghost');
        addFlash(ev.x, ev.y, 16, 120, 2.2, 22, 0x62cdb8);
        addPopup('THE FORD IS OPEN', ev.x, ev.y, RAMPS.turq[6], { lift: 34, life: 64, pop: true });
        break;
      case 'kill': {
        shakeBy(FEEDBACK.kill.trauma + (ev.elite ? 0.2 : 0));
        const e = sim?.enemies?.find((q) => q.id === ev.id) ?? (sim?.boss?.id === ev.id ? sim.boss : null);
        deaths.push({ kind: ev.kind, x: ev.x, y: ev.y, z: ev.z ?? 0, facing: e?.facing ?? 0, wall: e && ctx.enemyDrawing ? ctx.enemyDrawing(e)[2] : 0, elite: !!e?.elite, dir: ev.dir ?? [1, 0], age: 0 });
        bursts.push({ art: 'fx.ash', x: ev.x, y: ev.y - (ev.z ?? 0), frames: 5, per: 5, age: -6, params: {} });
        decals.push({ art: 'fx.pile', x: ev.x + (ev.dir?.[0] ?? 0) * 9, y: ev.y + (ev.dir?.[1] ?? 0) * 5, params: { size: ev.kind === 'scorpion' ? 2 : ev.kind === 'owl' || ev.kind === 'bat' ? 0 : 1 }, age: -12, life: 900 });
        throwMotes(14, ev.x, ev.y, 4 + (ev.z ?? 0), null, 'ash');
        throwMotes(ev.kind === 'scorpion' || ev.elite ? 14 : 7, ev.x, ev.y, 6 + (ev.z ?? 0), ev.dir, 'chip');
        if (ev.chalchihuitl > 0) {
          throwMotes(5, ev.x, ev.y, 10, null, 'ghost');
          addPopup(`+${ev.chalchihuitl}`, ev.x, ev.y, RAMPS.turq[6], { lift: 22, life: 36 });
        }
        flinch.delete(ev.id);
        break;
      }
      case 'blocked':
        shakeBy(FEEDBACK.stone.trauma);
        throwMotes(7, ev.x, ev.y, 9, [-ev.dir[0], -ev.dir[1]], 'stone');
        throwMotes(3, ev.x, ev.y, 10, [-ev.dir[0], -ev.dir[1]], 'glint');
        addFlash(ev.x, ev.y, 10, 26, 0.8, 4);
        break;
      case 'last':
        shakeBy(FEEDBACK.last.trauma);
        break;
      case 'hurt':
        shakeBy(FEEDBACK.hurt.trauma);
        kickBy(ev.dir, FEEDBACK.hurt.kick);
        hurtFlash = 16; hudJolt = 10;
        bursts.push({ art: 'fx.spark', x: ev.x, y: ev.y - 11, frames: 4, per: 2, age: 0, params: { tier: 1, dir: Math.round(Math.atan2(ev.dir[0], ev.dir[1]) / (Math.PI / 4) + 8) % 8 }, top: true });
        throwMotes(12, ev.x, ev.y, 10, ev.dir, 'shard');
        if (ev.damage) addPopup(`-${Math.round(ev.damage)}`, ev.x, ev.y, RAMPS.bone[6], { lift: 20, life: 34 });
        break;
      case 'heal':
        throwMotes(10, ev.x ?? sim?.player?.x ?? 0, ev.y ?? sim?.player?.y ?? 0, 6, null, 'heal');
        addFlash(ev.x ?? sim?.player?.x ?? 0, ev.y ?? sim?.player?.y ?? 0, 10, 48, 1.1, 14, 0x62cdb8);
        if (ev.amount) addPopup(`+${Math.round(ev.amount)} HP`, ev.x ?? sim?.player?.x ?? 0, ev.y ?? sim?.player?.y ?? 0, RAMPS.turq[6], { lift: 20, life: 38 });
        break;
      case 'roomClear':
      case 'cleared':
        if (sim?.player) {
          addRing(sim.player.x, sim.player.y, 6, 48, 22, 'ghost');
          throwMotes(10, sim.player.x, sim.player.y, 6, null, 'heal');
        }
        break;
    }
  }

  /** Advance visual effects on the visual update clock (every tick, even during hitstop!). */
  function update(dt, ctx) {
    const { ticks, world, sim } = ctx;
    trauma = Math.max(0, trauma - FEEDBACK.decayPerSecond * dt);
    kick.x *= 0.7; kick.y *= 0.7;
    if (Math.abs(kick.x) + Math.abs(kick.y) < 0.4) kick.x = kick.y = 0;
    if (hurtFlash > 0) hurtFlash--;
    if (hudJolt > 0) hudJolt--;
    if (ghostPulse > 0) ghostPulse--;

    // Room transition fade
    if (trans) {
      trans.t++;
      if (trans.phase === 'out' && trans.t >= trans.half) {
        const cb = trans.onMid; trans.onMid = null;
        trans.phase = 'in'; trans.t = 0;
        if (cb) cb();
      } else if (trans.phase === 'in' && trans.t >= trans.half) {
        trans = null;
      }
    }

    ghosts = ghosts.filter((g) => ++g.age < g.max);
    bursts = bursts.filter((b) => ++b.age < b.frames * b.per);
    flashes = flashes.filter((f) => ++f.age < f.life);
    deaths = deaths.filter((d) => ++d.age < DEATH_TICKS);
    decals = decals.filter((d) => ++d.age < d.life);
    rings = rings.filter((r) => ++r.age < r.life);
    for (const p of popups) {
      p.age++;
      p.y += p.vy * (p.age < 8 ? 1.35 : 0.45);
    }
    popups = popups.filter((p) => p.age < p.life);

    // Enemy breathing dust (open punish window) & active status particles (Burn, Bleed, Gale)
    const actors = [];
    if (sim?.enemies) for (const e of sim.enemies) if (e.state !== 'dead' && e.state !== 'spawn') actors.push(e);
    if (sim?.boss && sim.boss.state !== 'dead' && sim.boss.hp > 0) actors.push(sim.boss);

    for (const e of actors) {
      if (ticks % 9 === 0 && (e.state === 'recover' || e.state === 'stagger')) {
        throwMotes(1, e.x + rng.range(-5, 5), e.y - 2, 6 + (e.z ?? 0), null, 'pant');
      }
      const st = e.status;
      if (!st) continue;
      if (st.burn && ticks % 6 === 0) {
        throwMotes(1, e.x + rng.range(-6, 6), e.y - 2, 8 + (e.z ?? 0), null, { spread: 0, speed: [2, 10], up: [18, 34], g: 12, life: [14, 24], tones: [RAMPS.ember[7], RAMPS.ember[5], RAMPS.ember[3]], e: 1 });
      }
      if (st.bleed && ticks % 8 === 0) {
        throwMotes(1, e.x + rng.range(-5, 5), e.y - 1, 9 + (e.z ?? 0), null, { spread: 0, speed: [4, 14], up: [-4, 10], g: 220, life: [10, 18], tones: [RAMPS.obsidian[5], RAMPS.obsidian[3], RAMPS.obsidian[2]], e: 0.25 });
      }
    }

    for (const m of motes) {
      m.life++; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.vz -= m.g * dt;
      if (m.z < 0) { m.z = 0; m.vz *= -0.3; m.vx *= 0.5; m.vy *= 0.5; }
    }
    motes = motes.filter((m) => m.life < m.max);

    // Embers rise off world fires
    if (world?.lights) {
      for (const l of world.lights) {
        if (!l.embers || rng.float() > l.embers) continue;
        embers.push({
          x: l.x + rng.range(-5, 5), y: l.y + rng.range(-2, 2), z: (l.z ?? 12) * 0.5 + rng.range(0, 6),
          vx: rng.range(-3, 9), vz: rng.range(16, 34), life: 0, max: rng.int(40, 105), wob: rng.range(0, 6.28),
        });
      }
    }
    for (const e of embers) { e.life++; e.x += (e.vx + Math.sin(e.life * 0.13 + e.wob) * 6) * dt; e.z += e.vz * dt; e.vz *= 0.992; }
    embers = embers.filter((e) => e.life < e.max);
  }

  /** Paint clustered 2px embers, motes, shockwave rings, spider webs, shadow echoes, and Gale swirls into fxBuf. */
  function paintWorldFx(cam, ticks, sim) {
    fxBuf.color.fill(0); fxBuf.data.fill(0); fxBuf.aux.fill(0);
    let any = false;

    // 1. Spider Web Snare ground decals (if not using registered art sprite, draw clean woven web)
    if (sim?.webs?.length) {
      for (const w of sim.webs) {
        const cx = Math.round(w.x - cam.x), cy = Math.round(w.y - cam.y);
        const rx = Math.round(w.r ?? 18), ry = Math.round(rx * 0.55);
        if (cx + rx < 0 || cy + ry < 0 || cx - rx >= VIEW_W || cy - ry >= VIEW_H) continue;
        any = true;
        const fade = w.ticks < (w.maxTicks ?? 240) * 0.25 ? 1 : 0;
        const c1 = fade ? RAMPS.ash[2] : RAMPS.ash[4], c2 = fade ? RAMPS.ash[1] : RAMPS.bone[4];
        // 6 radial strands + 2 concentric rings (crisp 2px thickness at intersections)
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          fxBuf.line(cx, cy, Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), { c: c1, h: 1, n: [0, 0] });
        }
        for (const scale of [0.45, 0.85]) {
          const steps = 16;
          for (let i = 0; i < steps; i++) {
            const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
            fxBuf.line(Math.round(cx + Math.cos(a0) * rx * scale), Math.round(cy + Math.sin(a0) * ry * scale), Math.round(cx + Math.cos(a1) * rx * scale), Math.round(cy + Math.sin(a1) * ry * scale), { c: scale > 0.6 ? c1 : c2, h: 1, n: [0, 0] });
          }
        }
      }
    }

    // 2. Ground shockwave rings (crisp expanding ellipses in PALETTE tones)
    for (const r of rings) {
      any = true;
      const k = r.age / r.life;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k));
      const cx = Math.round(r.x - cam.x), cy = Math.round(r.y - cam.y);
      const col = r.colors[k < 0.35 ? 0 : k < 0.7 ? 1 : 2];
      const steps = Math.max(16, Math.round(rad * 2.4));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = Math.round(cx + Math.cos(a) * rad), py = Math.round(cy + Math.sin(a) * rad * 0.55);
        fxBuf.put(px, py, { c: col, h: 4, e: 0.9, n: [0, 0] });
        if (k < 0.5) fxBuf.put(px + 1, py, { c: col, h: 4, e: 0.7, n: [0, 0] });
      }
    }

    // 3. Pending Tezcatlipoca Shadow Echo markers
    if (sim?.echoes?.length) {
      for (const ec of sim.echoes) {
        any = true;
        const cx = Math.round(ec.x - cam.x), cy = Math.round(ec.y - cam.y);
        const rad = 6 + Math.sin(ticks * 0.4) * 2;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + ticks * 0.15;
          const px = Math.round(cx + Math.cos(a) * rad), py = Math.round(cy + Math.sin(a) * rad * 0.55);
          fxBuf.put(px, py, { c: RAMPS.indigo[5], h: 6, e: 0.85, n: [0, 0] });
          fxBuf.put(px + 1, py, { c: RAMPS.indigo[4], h: 6, e: 0.65, n: [0, 0] });
        }
      }
    }

    // 4. Gale swirl lines orbiting Gale-afflicted enemies
    const actors = [];
    if (sim?.enemies) for (const e of sim.enemies) if (e.state !== 'dead' && e.state !== 'spawn') actors.push(e);
    if (sim?.boss && sim.boss.state !== 'dead' && sim.boss.hp > 0) actors.push(sim.boss);
    for (const e of actors) {
      if (!e.status?.gale) continue;
      any = true;
      const cx = Math.round(e.x - cam.x), cy = Math.round(e.y - (e.z ?? 0) - 8 - cam.y);
      for (let s = 0; s < 2; s++) {
        const a = ticks * 0.22 + s * Math.PI;
        const px = Math.round(cx + Math.cos(a) * 10), py = Math.round(cy + Math.sin(a) * 4);
        fxBuf.put(px, py, { c: RAMPS.turq[6], h: 12, e: 0.85, n: [0, 0] });
        fxBuf.put(px + 1, py, { c: RAMPS.bone[6], h: 12, e: 0.85, n: [0, 0] });
        fxBuf.put(px + 2, py, { c: RAMPS.turq[5], h: 12, e: 0.7, n: [0, 0] });
      }
    }

    // 5. Clustered 2px embers (never lone 1px orphans!)
    for (const e of embers) {
      const k = e.life / e.max, x = Math.round(e.x - cam.x), y = Math.round(e.y - e.z - cam.y);
      if (x < 0 || y < 0 || x >= VIEW_W - 1 || y >= VIEW_H - 1) continue;
      any = true;
      const core = RAMPS.ember[k < 0.3 ? 6 : k < 0.65 ? 5 : 3];
      const tail = RAMPS.ember[k < 0.3 ? 4 : k < 0.65 ? 3 : 2];
      fxBuf.put(x, y, { c: core, h: Math.min(255, e.z), e: 1, n: [0, 0] });
      fxBuf.put(x + 1, y, { c: tail, h: Math.min(255, e.z), e: 0.85, n: [0, 0] });
    }

    // 6. Clustered 2px combat motes (chips, glints, ash, basalt splinters, elemental sparks)
    for (const m of motes) {
      const k = m.life / m.max, x = Math.round(m.x - cam.x), y = Math.round(m.y - m.z - cam.y);
      if (x < 0 || y < 0 || x >= VIEW_W - 1 || y >= VIEW_H - 1) continue;
      any = true;
      const c = m.tones[k < 0.35 ? 0 : k < 0.7 ? 1 : 2];
      const spec = { c, h: Math.min(255, m.z + 2), e: m.e, n: [0, 0] };
      fxBuf.put(x, y, spec);
      fxBuf.put(x + 1, y, spec); // always 2px cluster to stay cleanly under <1% orphan gate
      if (k < 0.32 && m.e >= 0.8) fxBuf.put(x, y + 1, spec);
    }

    return any ? fxBuf : null;
  }

  /**
   * Paint exact-palette overlay VFX: floating damage/callout text + Tezcatlipoca Mark eyes + Stagger stars.
   * Zero DANGER colours!
   */
  function paintOverlayFx(cam, ticks, sim) {
    popBuf.color.fill(0);
    let any = false;

    // 1. Hovering status badges above marked / staggered enemies (100% PALETTE)
    const actors = [];
    if (sim?.enemies) for (const e of sim.enemies) if (e.state !== 'dead' && e.state !== 'spawn') actors.push(e);
    if (sim?.boss && sim.boss.state !== 'dead' && sim.boss.hp > 0) actors.push(sim.boss);

    for (const e of actors) {
      const topOffset = e.boss ? 44 : 24;
      const sx = Math.round(e.x - cam.x), sy = Math.round(e.y - (e.z ?? 0) - topOffset - cam.y);
      if (sx < 6 || sy < 6 || sx >= VIEW_W - 6 || sy >= VIEW_H - 6) continue;

      // Tezcatlipoca Smoking-Mirror Eye Mark
      if (e.status?.mark) {
        any = true;
        const bob = Math.round(Math.sin(ticks * 0.14) * 1.2);
        const my = sy + bob;
        const eye = ['.121.', '12321', '.121.'];
        const tone = { 1: RAMPS.indigo[3], 2: RAMPS.indigo[5], 3: RAMPS.bone[6] };
        for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
          const ch = eye[r][c]; if (ch !== '.') popBuf.put(sx - 2 + c, my + r, { c: tone[ch] });
        }
      }
      // Poise-Broken orbiting bone/amber star pips
      if (e.state === 'stagger') {
        any = true;
        for (let k = 0; k < 2; k++) {
          const a = ticks * 0.18 + k * Math.PI;
          const px = Math.round(sx + Math.cos(a) * 6), py = Math.round(sy - 2 + Math.sin(a) * 2);
          popBuf.put(px, py, { c: RAMPS.amber[4] });
          popBuf.put(px + 1, py, { c: RAMPS.bone[6] });
        }
      }
      // Compact enemy HP bar when damaged (non-boss; boss has the grand bottom bar)
      if (!e.boss && e.maxHp && e.hp > 0 && e.hp < e.maxHp) {
        any = true;
        const bw = e.elite ? 18 : 12;
        const bx = Math.round(sx - bw / 2), by = sy + 6;
        const fill = Math.max(1, Math.round((e.hp / e.maxHp) * bw));
        const fillCol = e.elite ? RAMPS.amber[3] : RAMPS.ember[5];
        for (let x = -1; x <= bw; x++) {
          popBuf.put(bx + x, by - 1, { c: RAMPS.void[0] });
          popBuf.put(bx + x, by + 2, { c: RAMPS.void[0] });
        }
        popBuf.put(bx - 1, by, { c: RAMPS.void[0] }); popBuf.put(bx - 1, by + 1, { c: RAMPS.void[0] });
        popBuf.put(bx + bw, by, { c: RAMPS.void[0] }); popBuf.put(bx + bw, by + 1, { c: RAMPS.void[0] });
        for (let x = 0; x < bw; x++) {
          popBuf.put(bx + x, by, { c: x < fill ? fillCol : RAMPS.stone[1] });
          popBuf.put(bx + x, by + 1, { c: x < fill ? (e.elite ? RAMPS.amber[1] : RAMPS.ember[3]) : RAMPS.stone[0] });
        }
      }
    }

    // 2. Floating pixel damage & callout popups
    for (const p of popups) {
      const sx = Math.round(p.x - cam.x), sy = Math.round(p.y - cam.y);
      if (sx < -24 || sy < -10 || sx >= VIEW_W + 24 || sy >= VIEW_H + 10) continue;
      // Blink gently on final 6 ticks as it fades out
      if (p.age > p.life - 6 && (p.age & 1) === 1) continue;
      any = true;
      const col = p.pop && p.age < 4 ? RAMPS.bone[6] : p.color;
      paintPixelText(popBuf, p.text, sx, sy, col, { align: 'center', outline: p.outline });
    }

    return any ? popBuf : null;
  }

  /** Dynamic transient combat lights injected into renderer.render({ lights }). */
  function getLights(sim) {
    const soft = motion === 'reduced';
    const out = [];
    for (const f of flashes) {
      out.push({
        x: f.x, y: f.y, z: f.z, radius: f.radius, color: f.color ?? 0xe6fbf2,
        intensity: f.intensity * (1 - f.age / f.life) * (soft ? 0.5 : 1), flicker: 0,
      });
    }
    // Burning enemies & boss throw real warm firelight onto the surrounding ground & basalt!
    const burnActors = [...(sim?.enemies ?? []), ...(sim?.boss ? [sim.boss] : [])];
    if (burnActors.length) {
      let burnLights = 0;
      for (const e of burnActors) {
        if (burnLights >= 3) break;
        if (e.state !== 'dead' && e.status?.burn) {
          burnLights++;
          out.push({ x: e.x, y: e.y, z: 10 + (e.z ?? 0), radius: e.boss ? 52 : 34, color: 0xff8c2e, intensity: soft ? 0.55 : 0.9, flicker: 0.15 });
        }
      }
    }
    return out;
  }

  /** Compute whole-pixel screen shake + directional impact kick. */
  function getShift(ticks) {
    if (motion === 'reduced') return { x: 0, y: 0 };
    const amp = trauma * trauma * FEEDBACK.shakePx;
    const jit = (k) => ((hashInts(ticks, k) >>> 8) & 0xffff) / 32768 - 1;
    return { x: Math.round(amp * jit(1) + kick.x), y: Math.round(amp * jit(2) + kick.y) };
  }

  /** Total screen fade (combines hurt dip + room transition descent fade). */
  function getFade() {
    const soft = motion === 'reduced';
    const hurtDip = hurtFlash > 0 && !soft ? 0.2 * (hurtFlash / 16) : 0;
    let tFade = 0;
    if (trans) {
      const k = Math.min(1, trans.t / Math.max(1, trans.half));
      tFade = trans.phase === 'out' ? k : 1 - k;
    }
    return Math.max(hurtDip, tFade);
  }

  return {
    get trauma() { return trauma; },
    get kick() { return kick; },
    get hurtFlash() { return hurtFlash; },
    get hudJolt() { return hudJolt; },
    get ghostPulse() { return ghostPulse; },
    get transitioning() { return !!trans; },
    get ghosts() { return ghosts; },
    get bursts() { return bursts; },
    get motes() { return motes; },
    get deaths() { return deaths; },
    get decals() { return decals; },
    get embers() { return embers; },
    get flinch() { return flinch; },
    get motion() { return motion; },
    setMotion(m) { motion = m === 'reduced' ? 'reduced' : 'full'; },
    DEATH_WHITE, DEATH_TICKS, RECOIL, RECOIL_TICKS, FLASH_FULL, FLASH_HALF,
    reset, clearCombat, shakeBy, kickBy, throwMotes, addFlash, addRing, addPopup, addGhost,
    triggerTransition, sparkAt, onEvent, update, paintWorldFx, paintOverlayFx, getLights, getShift, getFade,
  };
}
