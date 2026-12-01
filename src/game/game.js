// Ties the pieces together: Bardo sanctuary, multi-room Apanohuayan descent, combat,
// boons/artifacts/synergies, mythic events, Xochitonal boss crossing, VFX, procedural audio,
// pixel-art HUD/UI, and deterministic window.__game hooks for tools and bots.
//
// The simulation (src/game/sim.js) knows nothing about drawing or sound. Everything
// decorative (vfx.js, audio.js) runs on its own visual clock and its own seeded RNG stream,
// so visuals and audio animate smoothly through hitstop and NEVER perturb determinism.

import * as RendererMod from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { createAudio } from '../engine/audio.js';
import { PixelBuf } from '../engine/pixelbuf.js';
import { createRng, hashInts } from '../engine/rng.js';
import { RAMPS, DANGER } from '../engine/palette.js';
import { buildRoom } from '../world/room.js';
import { bakeRoom } from '../world/bake.js';
import { bakeArt, getArt, artIds } from '../art/registry.js';
import { ANIMS, runContacts } from '../art/pieces/hero/wayfarer.js';
import { CREATURE_ANIMS, CREATURE_SIZE, CREATURE_WALLS } from '../art/pieces/mictlan/creatures.js';
import { enemyDrawing as drawingOf } from './foe-drawing.js';
import { facingVec, smearHidden, SMEAR_OVER } from './player.js';
import { VERBS, HITS } from './tuning.js';
import { ENEMIES, WAVES } from './fight-tuning.js';
import { createSim } from './sim.js';
import { spawnEnemy } from './enemies.js';
import { paintTelegraphs } from './telegraph.js';
import { paintHud, reticleBuf, RETICLE } from './hud.js';
import * as DogMod from './dog.js';
import { skilled, MASHERS } from './bots.js';
import { createVfx, resolveSlashTint, tintSlashBuf, slashLightColor } from './vfx.js';
import { createUI } from './ui.js';

const { createRenderer, VIEWS, FX } = RendererMod;

/** Fallback room mood profiles matching docs/OVERHAUL_SPEC.md §3.2 (overridden by renderer.ROOM_MOODS when present). */
const DEFAULT_MOODS = {
  bardo_sanctuary: { ambient: [0.38, 0.42, 0.56], fill: { dir: [-0.25, -0.45, 0.85], color: [0.12, 0.16, 0.24] }, mist: { amount: 0.22, top: 8, color: [0.5, 0.56, 0.68] } },
  near_bank:       { ambient: [0.3, 0.35, 0.5],   fill: { dir: [-0.35, -0.55, 0.76], color: [0.1, 0.16, 0.24] },  mist: { amount: 0.3, top: 9, color: [0.42, 0.52, 0.6] } },
  reed_shoals:     { ambient: [0.27, 0.35, 0.54], fill: { dir: [-0.3, -0.5, 0.8], color: [0.1, 0.17, 0.28] },    mist: { amount: 0.42, top: 10, color: [0.4, 0.52, 0.64] } },
  basalt_cairn:    { ambient: [0.24, 0.27, 0.42], fill: { dir: [0, -0.65, 0.76], color: [0.14, 0.16, 0.22] },    mist: { amount: 0.2, top: 7, color: [0.36, 0.4, 0.5] } },
  kin_fire:        { ambient: [0.34, 0.34, 0.44], fill: { dir: [-0.25, -0.45, 0.85], color: [0.16, 0.14, 0.18] }, mist: { amount: 0.24, top: 8, color: [0.48, 0.46, 0.52] } },
  obsidian_spit:   { ambient: [0.23, 0.29, 0.46], fill: { dir: [-0.4, -0.5, 0.76], color: [0.14, 0.19, 0.27] },  mist: { amount: 0.34, top: 9, color: [0.42, 0.5, 0.6] } },
  boss_ford:       { ambient: [0.25, 0.38, 0.47], fill: { dir: [-0.2, -0.6, 0.78], color: [0.12, 0.2, 0.24] },   mist: { amount: 0.46, top: 11, color: [0.38, 0.54, 0.58] } },
};

const HERO_LIGHT = { z: 9, radius: 28, color: 0x9fd4f2, intensity: 0.9 };
const HERO_ID = 255;
const GHOST_EVERY = 3;
const THROUGH_R = 12;

/** Enemy telegraph pitch scaling: larger creatures lower, nimble flyers higher. */
const TELE_RATE = { centipede: 1, owl: 1.3, scorpion: 0.7, spider: 1.2, bat: 1.45, xochitonal: 0.55 };

/** Weapon-specific swing cue table: [cueName, rate, gain]. */
function swingCueFor(weapon, state) {
  if (weapon === 'staff') {
    if (state === 'light1') return ['staffSwing1', 1, 1];
    if (state === 'light2') return ['staffSwing2', 1, 1];
    if (state === 'dashStrike') return ['staffSwing2', 1.15, 0.95];
    if (state === 'riposte') return ['staffSlam', 1.15, 1.1];
    return ['staffSlam', 1, 1.15];
  }
  if (weapon === 'daggers') {
    if (state === 'light1' || state === 'light3') return ['daggerZip1', 1, 1];
    if (state === 'light2' || state === 'dashStrike') return ['daggerZip2', 1.05, 1];
    if (state === 'riposte') return ['daggerRend', 1.2, 1.15];
    return ['daggerRend', 1, 1.1];
  }
  // default: sword
  if (state === 'light1') return ['swing1', 1, 1];
  if (state === 'light2') return ['swing2', 1, 1];
  if (state === 'light3') return ['swing3', 1, 1];
  if (state === 'dashStrike') return ['swing1', 1.3, 0.9];
  if (state === 'riposte') return ['riposte', 1, 1];
  if (state === 'heavy') return ['swing3', 0.7, 1.3];
  return ['swing3', 0.75, 1.25];
}

const ARCHETYPE_LABELS = {
  bardo: 'THE BARDO THRESHOLD',
  near_bank: 'NEAR BANK',
  reed_shoals: 'REED SHOALS',
  basalt_cairn: 'BASALT CAIRN',
  kin_fire: 'KIN-FIRE CROSSING',
  obsidian_spit: 'OBSIDIAN SPIT',
  boss_ford: 'FORD OF XOCHITONAL',
};

const REWARD_LABELS = {
  boon: 'BOON',
  artifact: 'OFFERING',
  event: 'MYTHIC EVENT',
  elite: 'ELITE TRIAL',
  rest: 'KIN-FIRE SHRINE',
  boss: 'BOSS: XOCHITONAL',
};

/** Fallback data for standalone preview of UI modals before all branches are merged. */
const FALLBACK_BOONS = [
  { id: 'xiuh_hearth_edge', deity: 'xiuhtecuhtli', name: 'Hearth-Edge', desc: 'Light attacks ignite foes with Burning embers.', level: 1, icon: 'deity.xiuhtecuhtli' },
  { id: 'itz_obsidian_wing', deity: 'itzpapalotl', name: 'Obsidian Wing', desc: 'Strikes stack dark Itztli Bleed; heavies trigger Rupture.', level: 1, icon: 'deity.itzpapalotl' },
  { id: 'ehec_conch_gust', deity: 'ehecatl', name: 'Conch-Gust', desc: 'Heavies unleash a wind push that amplifies Wall-Slam force.', level: 1, icon: 'deity.ehecatl' },
];
const FALLBACK_EVENT = {
  id: 'eighty_day_kin_fire',
  title: 'The Eighty-Day Kin-Fire',
  source: 'Florentine Codex, Book 3 App., fol. 26r',
  body: 'A fresh resinous pine hearth flares on the wet bank — offerings burned eighty days after death arriving along the passage.',
  choices: [
    { id: 'warm', label: 'Warm yourself by the kin-fire', outcomeHint: 'Restore 35 HP', apply: () => ({ log: 'Pine warmth steadies your greenstone heart.', heal: 35 }) },
    { id: 'gather', label: 'Gather a greenstone cinder from the ash', outcomeHint: '+25 Chalchihuitl', apply: () => ({ log: 'You tuck a cool greenstone cinder into your sash.', chalchihuitl: 25 }) },
  ],
};

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, mode?: string, room?: string, weapon?: string,
 *   view?: string, paused?: boolean, scale?: number, res?: { w: number, h: number },
 *   lightGain?: number, lightRadius?: number, ambient?: number[], dither?: number, fx?: Record<string, boolean>, mute?: boolean,
 *   calm?: boolean, motion?: 'full' | 'reduced', hud?: boolean, heroLight?: number, demo?: boolean, telegraphs?: boolean,
 *   sword?: boolean, face?: string | null, stride?: string | null, through?: boolean,
 *   onStatus?: (s: { seed: number, state: string, text: string, motion: string }) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale, w: o.res?.w, h: o.res?.h, fx: o.fx });
  const VIEW_W = renderer.VIEW_W, VIEW_H = renderer.VIEW_H;
  // A click means the world pixel the player saw under the mouse: the renderer undoes the letterbox,
  // the upscale and the shake of the frame that was on screen. While paused, during a modal, or while
  // the demonstration is playing itself, no click reaches the fight.
  const input = createInput(typeof window !== 'undefined' ? window : null, {
    canvas: o.canvas,
    worldPoint: (x, y) => renderer.worldPoint(x, y),
    viewPoint: (x, y) => renderer.viewPoint(x, y),
    enabled: () => state === 'play' && !loop.paused && !demo && !ui.isOpen,
  });
  // sound is output only: nothing in the simulation ever reads it
  const audio = createAudio({ seed: o.seed, muted: !!o.mute });
  // Track one-shots requested for tools/clip.mjs --sound & game.heard()
  const heard = [], playShot = audio.play.bind(audio);
  audio.play = (name, opt) => { heard.push([ticks, name]); if (heard.length > 2000) heard.shift(); playShot(name, opt); };

  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1;
  const heroLight = o.heroLight ?? 0;
  let motion = o.motion === 'reduced' ? 'reduced' : 'full';
  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';

  const vfx = createVfx({ seed: runSeed, viewW: VIEW_W, viewH: VIEW_H, motion });
  const ui = createUI({ audio, onOpenChange: () => input.discardPending() });
  if (o.calm || o.hud === false) ui.setChromeHidden(true);

  /** Optional overhaul modules loaded dynamically at boot (all 200 OK post-merge). */
  const ext = { biome: null, bardo: null, events: null, run: null, weapons: null, boons: null, boss: null };

  /** Meta-progression (Bardo currency, tempers, chronicle stats) & active RunState. */
  let meta = { chalchihuitl: 0, tempers: { sword: 0, staff: 0, daggers: 0 }, weapon: o.weapon ?? 'sword', runs: 0, clears: 0, discoveredSynergies: [] };
  let run = null;
  let mode = 'arena'; // 'bardo' | 'run' | 'arena'
  let activeWeapon = o.weapon ?? 'sword';
  let activeRoomArchetype = 'near_bank';

  /** Dynamic room-level state for rewards, shrines, exits, and events. */
  let roomRewardSpawned = false;
  let rewardClaimed = false;
  let eventResolved = false;
  let exitsOpen = false;
  let crossingStarted = false;
  let summaryOpened = false;
  let dynamicInteractables = [];
  let dynamicLights = [];
  let activePrompt = null; // { item, worldX, worldY }

  let state = 'loading', ticks = 0;
  /** @type {ReturnType<typeof bakeRoom> | null} */ let world = null;
  /** @type {ReturnType<typeof createSim> | null} */ let sim = null;
  /** @type {ReturnType<typeof createSim>['player'] | null} */ let player = null;
  let attempt = 0, advanced = true, over = 0, statusKey = '';
  let auto = o.demo ? skilled : null, autoMem = { seed: o.seed >>> 0 }, demo = !!o.demo;
  let propSprites = [];

  const spriteCache = new Map();
  const sprite = (key, make) => { let s = spriteCache.get(key); if (!s) { s = renderer.createSprite(make()); spriteCache.set(key, s); } return s; };
  const creatureBufs = new Map();
  const creatureBuf = (kind, anim, frame, facing, wall = 0, elite = false) => {
    const k = `${kind}:${anim}:${frame}:${facing}:${wall}:${elite ? 1 : 0}`;
    let b = creatureBufs.get(k);
    if (!b) {
      const params = { anim, frame, facing, wall, ...(elite ? { elite: true } : {}) };
      b = bakeArt(`mictlan.${kind}`, params, 1);
      creatureBufs.set(k, b);
    }
    return b;
  };
  let creatureQueue = null;
  let toBake = 1;
  let dog = DogMod.createDog();
  let lastStepFrame = -1; const stepFrames = [];
  const teleBuf = new PixelBuf(VIEW_W, VIEW_H), hudBuf = new PixelBuf(VIEW_W, VIEW_H);
  let fxSprite = null, popSprite = null, teleSprite = null, hudSprite = null, hudKey = '';
  /** the reticle's sprite, and whether the system's arrow is hidden over the picture just now */
  let reticleSprite = null, arrowHidden = false;
  /** the hero is hidden behind something and drawn through it as a plain shape (set each frame) */
  let heroHidden = false;
  const slashBufs = new Map(); let cutSprite = null, cutKey = '';
  let lastShift = { x: 0, y: 0 };

  const slashSupportsTint = () => {
    try { const def = getArt('hero.slash'); return !!(def?.params && 'tint' in def.params); } catch { return false; }
  };
  const hasArtId = (id) => {
    try { return artIds().includes(id) || !!getArt(id); } catch { return false; }
  };

  function getMoodConfig(moodId) {
    const rm = RendererMod.ROOM_MOODS?.[moodId];
    if (rm) return rm;
    return DEFAULT_MOODS[moodId] ?? DEFAULT_MOODS.near_bank;
  }

  // ---- Room & Mode lifecycle -------------------------------------------------------------
  function loadBakedRoom(room, opts = {}) {
    world = bakeRoom(room);
    activeRoomArchetype = room.archetype ?? 'near_bank';
    renderer.disposeSprites();
    spriteCache.clear();
    fxSprite = popSprite = teleSprite = hudSprite = cutSprite = reticleSprite = null;
    hudKey = cutKey = '';
    renderer.setLayer(world.layer);
    renderer.setOccluders(world.occ);
    propSprites = world.sprites.map((s) => ({
      ...s,
      sprite: renderer.createSprite(s.buf),
      frameSprites: s.frames?.map((f) => renderer.createSprite(f)),
    }));
    for (const s of propSprites) {
      if (s.art === 'mictlan.dog') {
        s.dogSprites = [0, 1, 2, 3, 4].map((pose) => renderer.createSprite(bakeArt('mictlan.dog', { pose }, 1)));
        // Optional swimming poses (5, 6) for boss_ford crossing sequence
        for (const swimPose of [5, 6]) {
          try { s.dogSprites[swimPose] = renderer.createSprite(bakeArt('mictlan.dog', { pose: swimPose }, 1)); } catch { /* fallback to stand */ }
        }
      }
    }
    vfx.reset(room.seed ?? runSeed);
    dog = DogMod.createDog();
    roomRewardSpawned = false;
    rewardClaimed = false;
    eventResolved = false;
    exitsOpen = false;
    crossingStarted = false;
    summaryOpened = false;
    dynamicInteractables = [];
    dynamicLights = [];
    activePrompt = null;
    ui.setPrompt(null, null);

    startSimInWorld(opts);
    state = 'play';
    status(true);

    // Whisper banner on entering named rooms (skip in calm/hud=0 art captures)
    if (!o.calm && o.hud !== false && !opts.silentBanner && room.title) {
      ui.showBanner(room.title, room.subtitle ?? '');
    }
    updateContextHelp();
  }

  function startSimInWorld(opts = {}) {
    const room = world.room;
    const wId = run?.weapon ?? activeWeapon ?? 'sword';
    const temperTier = (run?.tempers?.[wId] ?? meta.tempers?.[wId] ?? 0);
    const simOpts = {
      seed: opts.simSeed ?? hashInts(runSeed, 0xf19, attempt),
      room,
      waves: opts.waves !== undefined ? opts.waves : (!o.calm && !room.isSafe),
      holds: motion === 'reduced' ? 0.5 : 1,
      weapon: wId,
      temperTier,
      runState: run ?? undefined,
      encounter: opts.encounter ?? undefined,
      bossApi: ext.boss ?? undefined,
    };
    sim = createSim(simOpts);
    player = sim.player;
    if (player.setWeapon && wId !== player.weapon) player.setWeapon(wId, temperTier);
    player.bare = o.sword === false;
    player.face = o.face === 'front' ? 'front' : null;
    player.side = o.stride === 'side';

    // In run rooms (except near_bank start if entrance preferred), ensure valid HP sync
    if (run) {
      sim.maxHp = run.maxHp ?? sim.maxHp;
      sim.hp = Math.max(1, Math.min(sim.maxHp, run.hp ?? sim.maxHp));
    }

    advanced = true; over = 0;
    vfx.clearCombat();
    snapCamera();
  }

  function updateContextHelp() {
    if (mode === 'bardo') {
      ui.setHelp('<kbd>WASD</kbd> Walk · <kbd>E</kbd> Equip / Speak / Descend · <kbd>LMB</kbd>/<kbd>RMB</kbd> or <kbd>J</kbd>/<kbd>K</kbd>/<kbd>Space</kbd> Test Weapon · <kbd>N</kbd> Motion · <kbd>M</kbd> Mute');
    } else {
      ui.setHelp('<kbd>WASD</kbd> Move · <kbd>LMB</kbd>/<kbd>J</kbd> Cut · <kbd>RMB</kbd>/<kbd>K</kbd> Heavy · <kbd>Space</kbd> Dodge / Ghost-Step · <kbd>E</kbd> Interact · <kbd>N</kbd> Motion · <kbd>M</kbd> Mute · <kbd>P</kbd> Pause');
    }
  }

  function enterBardo() {
    ui.close(true);
    mode = 'bardo';
    run = null;
    activeWeapon = o.weapon ?? meta.weapon ?? 'sword';
    if (ext.bardo?.buildBardoRoom) {
      const room = ext.bardo.buildBardoRoom(runSeed, meta);
      loadBakedRoom(room, { waves: false });
      refreshBardoPedestals();
    } else {
      // Pre-merge fallback
      enterArena();
    }
  }

  function enterArena(seed = runSeed) {
    ui.close(true);
    mode = 'arena';
    run = null;
    const room = buildRoom(seed);
    loadBakedRoom(room, { waves: !o.calm, silentBanner: true });
  }

  function enterRoomArchetype(archetype, opts = {}) {
    ui.close(true);
    const seed = opts.seed ?? runSeed;
    if (archetype === 'bardo') { enterBardo(); return; }
    mode = opts.mode ?? 'arena';
    let room;
    if (ext.biome?.buildBiomeRoom) room = ext.biome.buildBiomeRoom(seed, archetype, opts);
    else room = buildRoom(seed, archetype, opts);
    const encounter = opts.encounter ?? (archetype === 'boss_ford'
      ? { waves: [], boss: 'xochitonal', tokensMax: 2 }
      : archetype === 'kin_fire'
        ? { waves: [] }
        : undefined);
    loadBakedRoom(room, { waves: opts.waves ?? (!o.calm && !room.isSafe), encounter });
  }

  function startRun(seed = runSeed) {
    ui.close(true);
    if (!ext.run?.createRunState || !ext.biome?.buildBiomeRoom) {
      enterArena(seed);
      return;
    }
    mode = 'run';
    run = ext.run.createRunState(seed, meta, { weapon: activeWeapon });
    enterCurrentRunNode();
  }

  function enterCurrentRunNode() {
    if (!run || !ext.run || !ext.biome) return;
    const node = ext.run.currentNode(run);
    if (!node) return;
    const nextList = ext.run.nextNodes(run) ?? [];
    const exits = ext.run.exitSpecsForRun ? ext.run.exitSpecsForRun(run) : undefined;
    const pickedEvent = node.kind === 'event' && ext.events?.pickEvent
      ? ext.events.pickEvent(hashInts(run.seed, run.visited?.length ?? 0, 0xe7e4), run.usedEvents ?? [])
      : null;
    const room = ext.biome.buildBiomeRoom(node.seed ?? hashInts(run.seed, node.depth), node.archetype, {
      node,
      kind: node.kind,
      deity: node.deity,
      ...(pickedEvent ? { eventId: pickedEvent.id, eventTitle: pickedEvent.title, eventPropArt: pickedEvent.propArt } : {}),
      exits,
      exitCount: nextList.length,
      nextNodes: nextList,
    });
    const encounter = node.kind === 'event' || node.kind === 'rest'
      ? { waves: [] }
      : ext.biome.encounterForNode(node, node.seed ?? run.seed);
    loadBakedRoom(room, {
      simSeed: hashInts(run.seed, node.depth, 0x51a7),
      waves: !o.calm && node.kind !== 'event' && node.kind !== 'rest',
      encounter,
    });

    // Safe nodes (Event / Kin-Fire Rest): prepare interactive altar & keep exits ready after interaction
    if (node.kind === 'event' || node.kind === 'rest') {
      const hasAltar = (room.interactables ?? []).some((it) => it.kind === 'event_altar' || it.kind === 'shrine');
      if (!hasAltar) {
        const spot = room.sockets?.shrine ?? { x: (room.sockets?.fire?.x ?? room.w / 2) + 24, y: (room.sockets?.fire?.y ?? room.h / 2) + 8 };
        dynamicInteractables.push({
          id: node.kind === 'rest' ? 'kin_fire_shrine' : 'mythic_event_altar',
          kind: node.kind === 'rest' ? 'shrine' : 'event_altar',
          x: spot.x, y: spot.y, r: 28,
          label: node.kind === 'rest' ? 'KINDLE THE KIN-FIRE' : (pickedEvent?.title ?? 'INSPECT THE OFFERING'),
          ...(pickedEvent ? { payload: { eventId: pickedEvent.id } } : {}),
        });
      }
      // Also allow skipping straight to exits on rest rooms if player prefers
      if (node.kind === 'rest') openRoomExits();
    }
  }

  function advanceRunTo(nodeId) {
    if (!run || !ext.run) return;
    run.hp = sim.hp; run.maxHp = sim.maxHp;
    ext.run.advanceToNode(run, nodeId);
    audio.play('portalEnter');
    vfx.triggerTransition(() => enterCurrentRunNode());
  }

  // ---- Interactive Prompts, Shrines, Exits, Smith & Modals -------------------------------
  function refreshBardoPedestals() {
    if (!world?.room?.isHub) return;
    for (const s of propSprites) {
      if (s.art !== 'bardo.pedestal') continue;
      const w = s.params?.weapon ?? world.room.props.find((p) => p.art === 'bardo.pedestal' && Math.abs(p.x - s.px) < 4)?.params?.weapon;
      if (!w) continue;
      const nextBuf = bakeArt('bardo.pedestal', { weapon: w, equipped: w === activeWeapon }, s.seed ?? 1);
      s.buf = nextBuf;
      s.sprite.update(nextBuf);
    }
  }

  function equipWeapon(weaponId) {
    if (!['sword', 'staff', 'daggers'].includes(weaponId)) return activeWeapon;
    activeWeapon = weaponId;
    meta.weapon = weaponId;
    if (run) run.weapon = weaponId;
    const tier = (run?.tempers?.[weaponId] ?? meta.tempers?.[weaponId] ?? 0);
    if (player?.setWeapon) player.setWeapon(weaponId, tier);
    ext.run?.saveMeta?.(meta);
    refreshBardoPedestals();
    audio.play('weaponEquip');
    if (player) {
      vfx.sparkAt(player.x, player.y - 6, 'ghost', 10);
      vfx.addPopup(weaponId.toUpperCase(), player.x, player.y, RAMPS.turq[6], { lift: 20, life: 34 });
    }
    return activeWeapon;
  }

  function applyBoonPick(offer) {
    if (!offer) return;
    if (!run) {
      // Allow testing boons in arena mode too!
      run = { seed: runSeed, weapon: activeWeapon, tempers: { ...meta.tempers }, hp: sim?.hp ?? 100, maxHp: sim?.maxHp ?? 100, chalchihuitl: 0, boons: [], artifacts: [], synergies: [], curses: [], visited: [], usedEvents: [], stats: { kills: 0, elites: 0, perfectDodges: 0, wallSlams: 0, roomsCleared: 0 } };
    }
    const existing = run.boons.find((b) => (typeof b === 'string' ? b === offer.id : b.id === offer.id));
    if (existing && typeof existing === 'object') existing.level = (existing.level ?? 1) + 1;
    else run.boons.push(typeof offer === 'string' ? { id: offer, level: 1 } : { ...offer, level: offer.level ?? 1 });

    // Resolve newly forged dual-deity synergies!
    if (ext.boons?.resolveSynergies) {
      const prevSyn = new Set(run.synergies ?? []);
      const nextSyn = ext.boons.resolveSynergies(run.boons);
      run.synergies = nextSyn;
      for (const sid of nextSyn) {
        if (!prevSyn.has(sid)) {
          if (!meta.discoveredSynergies.includes(sid)) {
            meta.discoveredSynergies.push(sid);
            ext.run?.saveMeta?.(meta);
          }
          audio.play('synergy');
          if (player) vfx.onEvent({ type: 'synergyProc', id: sid, x: player.x, y: player.y }, { ticks, sim });
        }
      }
    }
    if (sim) {
      sim.runState = run;
      sim.recomputeMods?.(run);
    }
    if (player) vfx.sparkAt(player.x, player.y - 8, resolveSlashTint(player, run), 14);
  }

  function applyArtifactPick(art) {
    if (!art) return;
    if (!run) {
      run = { seed: runSeed, weapon: activeWeapon, tempers: { ...meta.tempers }, hp: sim?.hp ?? 100, maxHp: sim?.maxHp ?? 100, chalchihuitl: 0, boons: [], artifacts: [], synergies: [], curses: [], visited: [], usedEvents: [], stats: { kills: 0, elites: 0, perfectDodges: 0, wallSlams: 0, roomsCleared: 0 } };
    }
    const artObj = typeof art === 'string' ? (ext.boons?.ARTIFACTS?.[art] ?? { id: art }) : { ...art };
    run.artifacts.push(artObj);
    const hpBonus = artObj.maxHpBonus ?? (artObj.id === 'chalchihuitl_heart' ? 15 : 0);
    if (hpBonus) {
      run.maxHp += hpBonus; run.hp = Math.min(run.maxHp, run.hp + hpBonus);
      if (sim) { sim.maxHp = run.maxHp; sim.hp = Math.min(sim.maxHp, sim.hp + hpBonus); }
    }
    if (sim) {
      sim.runState = run;
      sim.recomputeMods?.(run);
    }
    if (player) {
      vfx.sparkAt(player.x, player.y - 8, 'jade', 12);
      vfx.addPopup(artObj.name ?? artObj.id, player.x, player.y, RAMPS.turq[6], { lift: 22, life: 42 });
    }
  }

  function openBoonDraft(deity, onDone) {
    const rng = createRng(hashInts(run?.seed ?? runSeed, ticks, 0xb004));
    const offers = ext.boons?.rollBoonOffers
      ? ext.boons.rollBoonOffers(rng, run ?? { boons: [], artifacts: [], synergies: [] }, deity)
      : FALLBACK_BOONS;
    audio.play('shrineChord');
    ui.openBoonDraft({
      kind: 'boon', deity: deity ?? offers[0]?.deity, offers,
      onPick: (offer) => { applyBoonPick(offer); onDone?.(offer); },
    });
  }

  function openArtifactDraft(onDone) {
    const rng = createRng(hashInts(run?.seed ?? runSeed, ticks, 0xa271));
    const offers = ext.boons?.rollArtifactOffers
      ? ext.boons.rollArtifactOffers(rng, run ?? { boons: [], artifacts: [], synergies: [] }, 3)
      : [{ id: 'chalchihuitl_heart', name: 'Chalchihuitl Heart', desc: '+20 Max HP and warmer hearth healing.', icon: 'currency.chalchihuitl' }];
    audio.play('shrineChord');
    ui.openBoonDraft({
      kind: 'artifact', offers,
      onPick: (art) => { applyArtifactPick(art); onDone?.(art); },
    });
  }

  function openMythicEvent(eventId, onDone) {
    const ev = eventId && ext.events?.getEvent
      ? ext.events.getEvent(eventId)
      : ext.events?.pickEvent
        ? ext.events.pickEvent(hashInts(run?.seed ?? runSeed, run?.visited?.length ?? 0, 0xe7e4), run?.usedEvents ?? [])
        : FALLBACK_EVENT;
    if (!ev) { onDone?.(); return; }
    if (run?.usedEvents && !run.usedEvents.includes(ev.id)) run.usedEvents.push(ev.id);

    let followUp = null;
    ui.openEvent({
      event: ev, run: run ?? { hp: sim?.hp ?? 100, maxHp: sim?.maxHp ?? 100, chalchihuitl: 0, boons: [], artifacts: [] },
      onChoose: (choice) => {
        const rng = createRng(hashInts(run?.seed ?? runSeed, ticks, 0xce01));
        const r = run ?? { hp: sim?.hp ?? 100, maxHp: sim?.maxHp ?? 100, chalchihuitl: 0, boons: [], artifacts: [], synergies: [], curses: [], tempers: { ...meta.tempers }, weapon: activeWeapon };
        const hp0 = r.hp, max0 = r.maxHp, ch0 = r.chalchihuitl;
        const outcome = choice.apply ? choice.apply(r, rng) : { log: 'You continue down the water passage.' };
        if (outcome) {
          const mutatedByChoice = r.hp !== hp0 || r.maxHp !== max0 || r.chalchihuitl !== ch0;
          if (!mutatedByChoice && ext.run?.applyEventOutcome) {
            ext.run.applyEventOutcome(r, outcome);
          } else {
            if (r.maxHp === max0 && outcome.maxHpDelta) r.maxHp = Math.max(20, r.maxHp + outcome.maxHpDelta);
            if (r.hp === hp0 && (outcome.heal || outcome.hpCost)) r.hp = Math.max(1, Math.min(r.maxHp, r.hp + (outcome.heal ?? 0) - (outcome.hpCost ?? 0)));
            if (r.chalchihuitl === ch0 && outcome.chalchihuitl) r.chalchihuitl = Math.max(0, r.chalchihuitl + outcome.chalchihuitl);
            if (outcome.curse && r.curses && !r.curses.includes(outcome.curse)) r.curses.push(outcome.curse);
            if (outcome.temperDelta) {
              const w = r.weapon ?? activeWeapon;
              r.tempers[w] = Math.min(3, (r.tempers[w] ?? 0) + outcome.temperDelta);
            }
          }
          if (outcome.temperDelta) {
            const w = r.weapon ?? activeWeapon;
            player?.setWeapon?.(w, r.tempers[w] ?? 0);
          }
          if (sim) {
            sim.maxHp = r.maxHp;
            sim.hp = Math.max(1, Math.min(sim.maxHp, r.hp));
            sim.recomputeMods?.(r);
          }
          if (outcome.heal > 0) { audio.play('heal'); vfx.onEvent({ type: 'heal', amount: outcome.heal, x: player.x, y: player.y }, { ticks, sim }); }
          if (outcome.chalchihuitl > 0) audio.play('chalchihuitl');
          if (outcome.grantBoon) followUp = { kind: 'boon', value: outcome.grantBoon, deity: outcome.deity };
          else if (outcome.grantArtifact) followUp = { kind: 'artifact', value: outcome.grantArtifact };
        }
        return outcome;
      },
      onClose: () => {
        if (followUp?.kind === 'boon') {
          const isDeityDraft = followUp.value === true || !!(ext.boons?.DEITIES?.[followUp.value]);
          if (isDeityDraft) {
            const draftDeity = followUp.deity ?? (followUp.value === true ? undefined : followUp.value);
            openBoonDraft(draftDeity, onDone);
          } else {
            const def = ext.boons?.BOONS?.[followUp.value];
            applyBoonPick(def ?? { id: followUp.value, level: 1 });
            onDone?.();
          }
        } else if (followUp?.kind === 'artifact') {
          if (followUp.value === true) openArtifactDraft(onDone);
          else {
            const def = ext.boons?.ARTIFACTS?.[followUp.value];
            applyArtifactPick(def ?? { id: followUp.value });
            onDone?.();
          }
        } else onDone?.();
      },
    });
  }

  function openSmithModal() {
    ui.openSmith({
      getMeta: () => meta,
      weapons: ext.weapons?.WEAPONS ?? {
        sword:   { name: "Wayfarer's Blade", tempers: [{ name: 'Keen Edge', cost: 30, desc: '+15% damage & wider sweep' }, { name: 'Swift Lunge', cost: 65, desc: 'Faster heavy chain startup' }, { name: 'Heart-Cleave', cost: 110, desc: 'Heavy finishers deal +30 poise' }] },
        staff:   { name: 'Ocotl Ash-Staff',  tempers: [{ name: 'Resin Core', cost: 30, desc: 'Wider shockwave & knockback' }, { name: 'Long Vault', cost: 65, desc: 'Further dash-vault & recovery cancel' }, { name: 'Hearthquake', cost: 110, desc: 'Heavy slams ignite burning cinders' }] },
        daggers: { name: 'Itztli Twin Blades', tempers: [{ name: 'Knapped Twin', cost: 30, desc: 'Faster 4-hit flurry & bleed stacks' }, { name: 'Shadow Step', cost: 65, desc: 'Snappier double-dodge recharge' }, { name: 'Obsidian Rend', cost: 110, desc: 'Backstab & staggered crits deal +40%' }] },
      },
      upgrades: ext.run?.SMITH_UPGRADES,
      selectedWeapon: activeWeapon,
      onEquip: (wid) => equipWeapon(wid),
      onTemper: (wid) => {
        if (ext.run?.buyTemper) {
          const res = ext.run.buyTemper(meta, wid);
          if (!(res === true || res?.ok)) return false;
          ext.run.saveMeta?.(meta);
        } else {
          const tier = meta.tempers[wid] ?? 0;
          const cost = [30, 65, 110][tier];
          if (tier >= 3 || meta.chalchihuitl < cost) return false;
          meta.chalchihuitl -= cost;
          meta.tempers[wid] = tier + 1;
        }
        if (wid === activeWeapon && player?.setWeapon) player.setWeapon(wid, meta.tempers[wid]);
        if (player) vfx.sparkAt(player.x, player.y - 10, 'fire', 14);
        return true;
      },
    });
  }

  function openChronicleModal() {
    const synList = ext.boons?.SYNERGIES
      ? Object.values(ext.boons.SYNERGIES).map((s) => ({ id: s.id, name: s.name, pair: s.pair ?? s.deities, desc: s.desc }))
      : undefined;
    ui.openChronicle({ meta, synergies: synList });
  }

  function openRunChronicle(won) {
    if (summaryOpened) return;
    summaryOpened = true;
    if (run) {
      run.status = won ? 'won' : 'dead';
      if (ext.run?.applyRunToMeta) {
        ext.run.applyRunToMeta(meta, run);
        ext.run.saveMeta?.(meta);
      } else {
        meta.runs = (meta.runs ?? 0) + 1;
        if (won) meta.clears = (meta.clears ?? 0) + 1;
        meta.chalchihuitl = (meta.chalchihuitl ?? 0) + (run.chalchihuitl ?? 0);
      }
    }
    ui.openRunSummary({
      won, run: run ?? { seed: runSeed, weapon: activeWeapon, chalchihuitl: 0, stats: sim?.stats ?? {} }, meta, seed: runSeed,
      synergies: ext.boons?.SYNERGIES,
      onBardo: () => vfx.triggerTransition(() => enterBardo()),
      onNewRun: () => {
        const nextSeed = hashInts(runSeed, ticks, 0x9e37);
        vfx.triggerTransition(() => startRun(nextSeed));
      },
    });
  }

  function openRoomExits() {
    if (exitsOpen || !world) return;
    exitsOpen = true;
    const room = world.room;
    const nextList = run && ext.run ? (ext.run.nextNodes(run) ?? []) : [];
    const exits = room.exits ?? [];

    // Light up any mictlan.exit_beacon props in the scene (matched by exitId when available)
    let beaconIdx = 0;
    for (const s of propSprites) {
      if (s.art !== 'mictlan.exit_beacon') continue;
      const target = (s.exitId ? nextList.find((n) => n.id === s.exitId) : null) ?? nextList[beaconIdx++];
      const bKind = target?.kind === 'elite' ? 'elite' : (target?.reward ?? target?.kind ?? 'boon');
      const params = { kind: bKind, open: true, ...(target?.deity ? { deity: target.deity } : {}) };
      try {
        const nextBuf = bakeArt('mictlan.exit_beacon', params, s.seed ?? 1);
        s.buf = nextBuf; s.sprite.update(nextBuf);
      } catch { /* keep existing */ }
      dynamicLights.push({ x: s.px, y: s.py - 6, z: 12, radius: 54, color: 0x62cdb8, intensity: 1.25, flicker: 0.14, glow: 0.25 });
      vfx.sparkAt(s.px, s.py - 8, 'ghost', 8);
    }

    // Reuse room's authored exit interactables (from attachExits) to avoid duplicate overlapping prompts
    const existingExits = (room.interactables ?? []).filter((it) => it.kind === 'exit');
    if (existingExits.length) {
      existingExits.forEach((it, i) => {
        const target = (it.payload?.nodeId ? nextList.find((n) => n.id === it.payload.nodeId) : null) ?? nextList[i];
        if (!target) { it.disabled = true; return; }
        const stageName = ARCHETYPE_LABELS[target.archetype] ?? target.archetype.toUpperCase();
        const rew = target.deity
          ? `${REWARD_LABELS[target.kind === 'elite' ? 'elite' : target.reward] ?? ''} · ${target.deity.toUpperCase()}`
          : (REWARD_LABELS[target.kind === 'elite' ? 'elite' : (target.reward ?? target.kind)] ?? '');
        it.label = `ENTER ${stageName}`;
        it.sub = rew;
        it.r = Math.max(it.r ?? 22, 26);
        it.payload = { ...(it.payload ?? {}), nodeId: target.id };
      });
    } else {
      exits.forEach((ex, i) => {
        const target = nextList[i];
        if (!target) return;
        const stageName = ARCHETYPE_LABELS[target.archetype] ?? target.archetype.toUpperCase();
        const rew = target.deity ? `${REWARD_LABELS[target.reward] ?? ''} · ${target.deity.toUpperCase()}` : (REWARD_LABELS[target.reward ?? target.kind] ?? '');
        dynamicInteractables.push({
          id: `exit:${target.id}`,
          kind: 'exit',
          x: ex.x, y: ex.y, r: ex.r ?? 26,
          label: `ENTER ${stageName}`,
          sub: rew,
          payload: { nodeId: target.id },
        });
      });
    }
  }

  function onRoomCleared() {
    if (roomRewardSpawned || mode !== 'run' || !run || !ext.run) return;
    roomRewardSpawned = true;
    run.stats.roomsCleared = (run.stats.roomsCleared ?? 0) + 1;
    const node = ext.run.currentNode(run);
    audio.play('roomClear');

    // Boss Ford victory -> trigger Tawny Dog Crossing Sequence!
    if (node?.kind === 'boss' || world.room.archetype === 'boss_ford') {
      crossingStarted = true;
      DogMod.startCrossing?.(dog);
      ui.showBanner('THE FORD IS OPEN', 'The tawny river dog plunges in to carry you across', 210);
      const existingDog = (world.room.interactables ?? []).find((it) => it.kind === 'crossing_dog');
      if (existingDog) {
        existingDog.label = 'CROSS APANOHUAYAN WITH THE DOG';
        existingDog.sub = 'VICTORY';
        existingDog.r = Math.max(existingDog.r ?? 28, 36);
      } else {
        const tip = world.room.sockets?.crossing ?? { x: world.room.w * 0.72, y: Math.max(84, world.room.waterline + 10) };
        dynamicInteractables.push({
          id: 'crossing_dog', kind: 'crossing_dog', x: tip.x, y: tip.y + 8, r: 36,
          label: 'CROSS APANOHUAYAN WITH THE DOG', sub: 'VICTORY',
        });
      }
      return;
    }

    // Combat / Elite room -> materialize carved basalt Reward Shrine sprite + interactable
    if (node?.reward === 'boon' || node?.reward === 'artifact') {
      const spot = world.room.sockets?.shrine ?? { x: (world.room.sockets?.fire?.x ?? player.x) + 22, y: (world.room.sockets?.fire?.y ?? player.y) + 12 };
      const deityKey = node.reward === 'artifact' ? 'offering' : (node.deity ?? 'offering');
      const deityName = node.deity ? node.deity.toUpperCase() : 'DEITY';
      if (hasArtId('mictlan.shrine')) {
        const def = getArt('mictlan.shrine');
        const buf = bakeArt('mictlan.shrine', { deity: deityKey, active: true }, world.room.seed ?? 1);
        const ax = def.anchor?.x ?? buf.w / 2, ay = def.anchor?.y ?? buf.h - 1;
        propSprites.push({
          art: 'mictlan.shrine',
          role: 'reward_shrine',
          params: { deity: deityKey, active: true },
          seed: world.room.seed ?? 1,
          buf,
          sprite: renderer.createSprite(buf),
          x: spot.x - ax,
          y: spot.y - ay,
          sortY: spot.y,
          id: 0,
          swayAmount: 0,
          baseY: ay,
          px: spot.x,
          py: spot.y,
          tall: false,
        });
      }
      dynamicInteractables.push({
        id: 'room_reward_shrine',
        kind: 'shrine',
        x: spot.x, y: spot.y + 6, r: 30,
        label: node.reward === 'artifact' ? 'CLAIM FUNERARY OFFERING' : `COMMUNE WITH ${deityName}`,
        sub: node.reward === 'artifact' ? 'RELIC' : 'BLESSING',
        payload: { reward: node.reward, deity: node.deity },
      });
      dynamicLights.push({ x: spot.x, y: spot.y, z: 14, radius: 68, color: node.reward === 'artifact' ? 0xf5c85a : 0x62cdb8, intensity: 1.45, flicker: 0.12, glow: 0.28 });
      audio.play('shrineChord');
      vfx.sparkAt(spot.x, spot.y - 6, node.reward === 'artifact' ? 'stagger' : 'ghost', 14);
    } else {
      openRoomExits();
    }
  }

  function findNearestInteractable() {
    if (!world || !player || ui.isOpen) return null;
    const list = [...(world.room.interactables ?? []), ...dynamicInteractables];
    let best = null, bestD = Infinity;
    for (const it of list) {
      if (it.disabled) continue;
      if (it.kind === 'exit' && !exitsOpen) continue;
      if (it.kind === 'crossing_dog' && !crossingStarted) continue;
      if (it.payload?.requiresClear && !sim?.roomCleared && !crossingStarted) continue;
      if (it.kind === 'shrine' && !it.payload?.action && rewardClaimed) continue;
      if (it.kind === 'event_altar' && eventResolved) continue;
      const r = it.r ?? 28;
      const d = Math.hypot(player.x - it.x, player.y - it.y);
      if (d <= r && d < bestD) { bestD = d; best = it; }
    }
    return best;
  }

  function triggerInteractable(it) {
    if (!it) return;
    audio.play('uiSelect');
    switch (it.kind) {
      case 'weapon_pedestal':
        if (it.payload?.weapon) equipWeapon(it.payload.weapon);
        break;
      case 'smith':
        openSmithModal();
        break;
      case 'chronicle':
        openChronicleModal();
        break;
      case 'descent_gate':
        audio.play('portalEnter');
        vfx.triggerTransition(() => startRun(runSeed));
        break;
      case 'shrine': {
        const node = run && ext.run ? ext.run.currentNode(run) : null;
        if (it.payload?.action === 'rest_heal') {
          const healAmt = Math.max(1, Math.round((sim.maxHp ?? 100) * (it.payload.healFrac ?? 0.4)));
          sim.hp = Math.min(sim.maxHp, sim.hp + healAmt);
          if (run) run.hp = sim.hp;
          audio.play('heal');
          vfx.onEvent({ type: 'heal', amount: healAmt, x: player.x, y: player.y }, { ticks, sim });
          it.disabled = true;
          openRoomExits();
          return;
        }
        if (it.payload?.action === 'shrine_offer') {
          openBoonDraft(it.payload.deity ?? node?.deity, () => {
            it.disabled = true;
            for (const s of propSprites) {
              if (s.art === 'mictlan.shrine') {
                try {
                  const dimBuf = bakeArt('mictlan.shrine', { ...(s.params ?? {}), active: false }, s.seed ?? 1);
                  s.buf = dimBuf; s.sprite.update(dimBuf);
                } catch { /* ignore */ }
              }
            }
            openRoomExits();
          });
          return;
        }
        if (node?.kind === 'rest' || world.room.archetype === 'kin_fire') {
          // Fallback Kin-Fire Crossing sanctuary modal
          const healAmt = Math.round((sim.maxHp ?? 100) * 0.4);
          let grantBoon = false;
          ui.openEvent({
            event: {
              id: 'kin_fire_hearth',
              title: 'The Kin-Fire Crossing',
              source: 'Florentine Codex, Book 3 App., fol. 26r',
              body: 'A steady pine fire burned by the living arrives here ahead of the Ford of Xochitonal. Its heat holds back the dark.',
              choices: [
                { id: 'rest', label: 'Rest beside the kin-fire', outcomeHint: `Restore +${healAmt} HP`, apply: () => ({ log: `You steady your breath in the pine light. +${healAmt} HP.`, heal: healAmt }) },
                { id: 'boon', label: 'Offer a cinder to the passing lords', outcomeHint: 'Receive a Deity Blessing', apply: () => ({ log: 'The flame answers with a blessing.', grantBoon: true }) },
              ],
            },
            run,
            onChoose: (choice) => {
              const out = choice.apply(run);
              if (out.heal) {
                sim.hp = Math.min(sim.maxHp, sim.hp + out.heal);
                if (run) run.hp = sim.hp;
                audio.play('heal');
                vfx.onEvent({ type: 'heal', amount: out.heal, x: player.x, y: player.y }, { ticks, sim });
              }
              if (out.grantBoon) grantBoon = true;
              rewardClaimed = true;
              it.disabled = true;
              return out;
            },
            onClose: () => {
              if (grantBoon) openBoonDraft(undefined, () => openRoomExits());
              else if (!exitsOpen) openRoomExits();
            },
          });
          return;
        }
        const finishReward = () => {
          rewardClaimed = true;
          it.disabled = true;
          for (const s of propSprites) {
            if (s.role === 'reward_shrine') {
              try {
                const dimBuf = bakeArt('mictlan.shrine', { ...(s.params ?? {}), active: false }, s.seed ?? 1);
                s.buf = dimBuf; s.sprite.update(dimBuf);
              } catch { /* ignore */ }
            }
          }
          openRoomExits();
        };
        if (it.payload?.reward === 'artifact') openArtifactDraft(finishReward);
        else openBoonDraft(it.payload?.deity, finishReward);
        break;
      }
      case 'event_altar':
        openMythicEvent(it.payload?.eventId, () => {
          eventResolved = true;
          it.disabled = true;
          openRoomExits();
        });
        break;
      case 'exit':
        if (it.payload?.nodeId) advanceRunTo(it.payload.nodeId);
        break;
      case 'crossing_dog':
        openRunChronicle(true);
        break;
    }
  }

  // ---- Camera ----------------------------------------------------------------------------
  const cam = { x: 0, y: 0 };
  function cameraTarget(alpha) {
    const x = player.px + (player.x - player.px) * alpha, y = player.py + (player.y - player.py) * alpha;
    const W = world ? world.room.w : VIEW_W, H = world ? world.room.h : VIEW_H;
    return {
      x: Math.max(0, Math.min(W - VIEW_W, Math.round(x - VIEW_W / 2))),
      y: Math.max(0, Math.min(Math.min(H - VIEW_H, world?.room.camMaxY ?? 1e9), Math.round(y - 14 - VIEW_H / 2))),
    };
  }
  function snapCamera() { const t = cameraTarget(1); cam.x = t.x; cam.y = t.y; }

  // ---- Simulation event routing -> Audio + VFX -------------------------------------------
  const panOf = (x) => Math.max(-1, Math.min(1, (x - cam.x - VIEW_W / 2) / (VIEW_W / 2))) * 0.6;

  function onEvent(ev) {
    const pan = ev.x !== undefined ? panOf(ev.x) : 0;
    vfx.onEvent(ev, { ticks, sim, enemyDrawing });
    switch (ev.type) {
      case 'spawn': audio.play('spawn', { pan }); break;
      case 'tele': audio.play('tele', { pan, rate: TELE_RATE[ev.kind] ?? 1 }); break;
      case 'strike': audio.play('strike', { pan, rate: TELE_RATE[ev.kind] ?? 1 }); break;
      case 'land': audio.play('hit2', { pan, rate: 0.7, gain: 0.6 }); break;
      case 'dodge': audio.play('dodge', { pan }); break;
      case 'ghostStep': audio.play('ghostStep', { pan }); break;
      case 'hit':
        audio.play(`hit${Math.min(3, Math.max(1, (ev.tier ?? 0) + 1))}`, { pan });
        if (ev.riposte) audio.play('riposte', { pan });
        else if (ev.crit) audio.play('crit', { pan });
        if (ev.broke) audio.play('hit3', { pan, rate: 0.8, gain: 0.8 });
        if (ev.shrugged) audio.play('hit1', { pan, rate: 1.8, gain: 0.7 });
        break;
      case 'wallSlam': audio.play('wallSlam', { pan }); break;
      case 'staggerBreak': audio.play('poiseBreak', { pan }); break;
      case 'bleedRupture': audio.play('bleedRupture', { pan }); break;
      case 'shadowEcho': audio.play('shadowEcho', { pan }); break;
      case 'statusTick':
        if (ev.status === 'burn') audio.play('burnTick', { pan, gain: 0.55 });
        else if (ev.status === 'gale') audio.play('windGust', { pan, gain: 0.5 });
        break;
      case 'synergyProc': audio.play('synergy', { pan }); break;
      case 'web': audio.play('webCast', { pan }); break;
      case 'shockwave':
        if (ev.element === 'wind') audio.play('windGust', { pan, gain: 0.75 });
        else if (ev.element === 'fire') audio.play('burnTick', { pan, gain: 0.7 });
        else if (ev.element === 'stagger') audio.play('poiseBreak', { pan, gain: 0.65 });
        break;
      case 'bossPhase': audio.play('bossRoar', { pan }); break;
      case 'bossWallCrash': audio.play('bossCrash', { pan }); break;
      case 'bossDead':
        audio.play('bossRoar', { pan, rate: 0.7, gain: 0.85 });
        audio.play('roomClear');
        break;
      case 'kill':
        audio.play('kill', { pan });
        if (ev.chalchihuitl > 0) audio.play('chalchihuitl', { pan, gain: 0.75 });
        break;
      case 'blocked':
        audio.play('hit1', { pan, rate: 1.9, gain: 0.75 });
        audio.play('step', { pan, rate: 0.6, gain: 0.9 });
        break;
      case 'hurt': audio.play('hurt', { pan }); break;
      case 'heal': audio.play('heal', { pan }); break;
      case 'cleared': audio.play('wave'); break;
      case 'roomClear': audio.play('roomClear'); break;
      case 'dead': audio.play('dead'); break;
    }
  }

  // ---- Fixed 60 Hz Update ----------------------------------------------------------------
  function update(dt) {
    ticks++;
    input.update();
    ui.tick();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (state !== 'play' || !world || !sim) return;

    // While a modal is open, route gamepad/scripted actions to UI and keep world visuals breathing softly
    if (ui.isOpen) {
      for (const a of ['left', 'right', 'up', 'down', 'attack', 'interact', 'dodge']) {
        if (input.pressed(a)) ui.handleAction(a);
      }
      vfx.update(dt, { ticks, world, sim });
      return;
    }

    // While a room transition fade is underway, pause combat input
    if (vfx.transitioning) {
      vfx.update(dt, { ticks, world, sim });
      return;
    }

    // End-of-fight handling: Arena quick-restart vs Run Chronicle modal
    if (sim.result) {
      over++;
      if (mode === 'run') {
        if (sim.result === 'dead' && over === 75) openRunChronicle(false);
      } else if (over > 80 && (demo ? over > 240 : input.pressed('attack') || input.pressed('interact'))) {
        attempt++; audio.play('rise'); startSimInWorld({ waves: !o.calm }); status(true);
      }
    }

    const was = sim.tick;
    sim.step(auto && !sim.result ? auto(sim, autoMem) : {
      axis: input.axis(), attack: input.pressed('attack'), heavy: input.pressed('heavy'), dodge: input.pressed('dodge'),
      // a mouse press brings the world pixel it was made on; a key or a pad button brings none, and is aimed as before
      attackPoint: input.point('attack'), heavyPoint: input.point('heavy'),
    });
    advanced = sim.tick !== was;
    if (run && !sim.result && advanced) run.stats.ticks = (run.stats.ticks ?? 0) + 1;

    for (const ev of sim.events) {
      onEvent(ev);
      if (run) {
        if (ev.type === 'kill') {
          run.stats.kills = (run.stats.kills ?? 0) + 1;
          if (ev.elite) run.stats.elites = (run.stats.elites ?? 0) + 1;
          if (ev.chalchihuitl > 0) run.chalchihuitl = (run.chalchihuitl ?? 0) + ev.chalchihuitl;
        }
        if (ev.type === 'ghostStep') run.stats.perfectDodges = (run.stats.perfectDodges ?? 0) + 1;
        if (ev.type === 'wallSlam') run.stats.wallSlams = (run.stats.wallSlams ?? 0) + 1;
      }
    }
    if (run && !sim.result) { run.hp = sim.hp; run.maxHp = sim.maxHp; }

    // Check room cleared in Run mode
    if (mode === 'run' && !roomRewardSpawned && (sim.roomCleared || sim.events.some((e) => e.type === 'roomClear' || e.type === 'bossDead'))) {
      onRoomCleared();
    }

    // Lock glint on enemies & boss when their telegraph stops tracking
    const allFoes = sim.boss && !sim.enemies.includes(sim.boss) ? [...sim.enemies, sim.boss] : sim.enemies;
    if (advanced) {
      for (const e of allFoes) {
        const size = CREATURE_SIZE[e.kind] ?? { oy: 24 };
        if (e.tele?.locked && e.tele.lockTick === sim.tick) {
          vfx.bursts.push({ art: 'fx.glint', x: e.x, y: e.y - size.oy * 0.45 - (e.z ?? 0), frames: 3, per: 3, age: 0, params: {}, top: true });
        }
      }
      // Weapon swing sound fires the instant active frames begin
      const v = player.verb;
      if (v && player.state !== 'dodge' && player.t === v.startup + 1) {
        const sw = swingCueFor(player.weapon ?? activeWeapon, player.state);
        audio.play(sw[0], { pan: panOf(player.x), rate: sw[1], gain: sw[2] });
      }
      if (player.state === 'run') {
        const f = player.anim().frame;
        const down = (stepFrames[player.facing] ??= runContacts(player.facing, player.side ? 'side' : undefined));
        const shoreY = world.room.shore?.[Math.max(0, Math.min(world.room.w - 1, Math.round(player.x)))] ?? -999;
        const wet = world.room.waterline > 0 ? Math.max(0, 1 - (player.y - shoreY) / 26) : 0;
        if (down.includes(f) && f !== lastStepFrame) audio.play('step', { gain: 0.8, pan: panOf(player.x), wet });
        lastStepFrame = f;
      } else lastStepFrame = -1;

      // Afterimages along dodge path
      if (player.state === 'dodge' && player.t <= (player.verb?.startup ?? VERBS.dodge.startup) + (player.verb?.active ?? VERBS.dodge.active) && player.t % GHOST_EVERY === 0) {
        vfx.addGhost(player.x, player.y, player.anim(), vfx.ghostPulse > 0);
      }
    }

    // Dog behavior (Near Bank passer-by/welcome + Boss Ford post-victory crossing!)
    if (crossingStarted && DogMod.updateCrossingDog) {
      const ds = world.room.sockets?.dog, cs = world.room.sockets?.crossing;
      const fordTarget = ds && cs ? { dogX: ds.x, dogY: ds.y, landingX: cs.x, landingY: cs.y } : (cs ?? player);
      const sounds = DogMod.updateCrossingDog(dog, player, fordTarget) ?? [];
      for (const name of sounds) audio.play(name, name === 'dogStir' ? { pan: 0.25 } : name === 'step' ? { pan: 0.2, wet: 1, gain: 0.7 } : {});
      if (dog.splash && ds) vfx.addRing(ds.x + dog.ox, ds.y + dog.oy, 2, 16, 12, 'wind');
      if (dog.crossed && dog.t >= 45 && !summaryOpened) openRunChronicle(true);
    } else if (world.room.sockets?.crossing) {
      for (const name of DogMod.updateDog(dog, player, world.room.sockets.crossing)) {
        audio.play(name, name === 'dogStir' ? { pan: 0.3 } : {});
      }
    }

    // Diegetic interactable proximity & E/Enter trigger
    const near = findNearestInteractable();
    if (near) {
      activePrompt = { item: near, worldX: near.x, worldY: near.y - 24 };
      if (!auto && input.pressed('interact')) triggerInteractable(near);
    } else {
      activePrompt = null;
      ui.setPrompt(null, null);
    }

    // Visual-clock VFX update (keeps running smoothly during hitstop!)
    vfx.update(dt, { ticks, world, sim });
    status();
  }

  /** Prebake creature drawings cleanly across frames. */
  function prebakeCreatures(budgetMs) {
    if (!creatureQueue) {
      creatureQueue = [];
      for (const [kind, A] of Object.entries(CREATURE_ANIMS)) {
        for (const [anim, n] of Object.entries(A)) for (let f = 0; f < n; f++) for (let facing = 0; facing < 8; facing++) creatureQueue.push([kind, anim, f, facing]);
      }
      for (const [kind, walls] of Object.entries(CREATURE_WALLS)) {
        if (!CREATURE_ANIMS[kind]) continue;
        for (const wall of walls) for (let facing = 0; facing < 8; facing++) {
          creatureQueue.push([kind, 'strike', CREATURE_ANIMS[kind].strike - 1, facing, wall]);
          for (let f = 0; f < CREATURE_ANIMS[kind].recover; f++) creatureQueue.push([kind, 'recover', f, facing, wall]);
        }
      }
    }
    const t0 = performance.now();
    while (creatureQueue.length && performance.now() - t0 < budgetMs) creatureBuf(...creatureQueue.shift());
    return creatureQueue.length;
  }

  const enemyDrawing = (e) => drawingOf(e, creatureBuf);

  // ---- Rendering -------------------------------------------------------------------------
  function render(alpha) {
    if (!world || !sim) return;
    if (!loop.paused) {
      if (toBake > 0) toBake = player.prebake(ANIMS, 4);
      else if (toBake === 0 && (creatureQueue === null || creatureQueue.length)) prebakeCreatures(4);
    }

    const al = advanced ? alpha : 1;
    const t = cameraTarget(al); cam.x = t.x; cam.y = t.y;
    const pose = player.pose();
    const hx = player.px + (player.x - player.px) * al, hy = player.py + (player.y - player.py) * al;
    const soft = motion === 'reduced';
    const blink = sim.mercy > 0 && sim.stun === 0 && !sim.result && ((ticks >> 2) & 1) === 1;
    const hero = {
      sprite: sprite(`hero:${pose.key}`, () => pose.buf), buf: pose.buf,
      x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y,
      sortY: hy, id: HERO_ID,
      flash: vfx.hurtFlash > 10 ? (soft ? 0.5 : 1) : blink ? -0.45 : 0,
    };
    const casters = [{ x: Math.round(hx), y: Math.round(hy) - 1, rx: 4.5, ry: 2.4, h: player.state === 'fall' && player.t > 22 ? 5 : 19, id: HERO_ID }];
    const extra = [hero];

    // Dodge & Ghost-Step afterimages
    for (const g of vfx.ghosts) {
      const tone = g.superGhost ? (g.age < 5 ? 6 : g.age < 10 ? 5 : 3) : (g.age < 4 ? 4 : g.age < 8 ? 3 : 2);
      const wKey = player.weapon && player.weapon !== 'sword' ? `:${player.weapon}` : '';
      const key = `ghost:${g.anim}:${g.frame}:${g.facing}${wKey}:${tone}`;
      extra.push({
        sprite: sprite(key, () => ghostOf(bakeArt(player.art, player.variant ? player.variant(g) : g, 1), tone)),
        x: Math.round(g.x) - pose.anchor.x, y: Math.round(g.y) - pose.anchor.y, sortY: g.y - 0.5,
      });
    }

    // Dynamic lights: slash glow + hero light (optional) + VFX combat flashes + shrine/exit beacons
    const lights = [];
    if (player.smear) {
      const s = player.smear, frame = s.t < s.active ? 0 : 1;
      const wId = player.weapon ?? activeWeapon ?? 'sword';
      const tint = s.riposte ? 'ghost' : (s.tint && s.tint !== 'default' ? s.tint : resolveSlashTint(player, run));
      const key = `slash:${s.anim}:${frame}:${s.facing}:${wId}:${tint}`;
      const a = getArt('hero.slash').anchor;
      const tier = (player.hits?.[s.verb]?.tier ?? HITS[s.verb]?.tier ?? 0);
      const d = facingVec(s.facing);
      const sx = Math.round(hx) - a.x, sy = Math.round(hy) - a.y;
      let arc = slashBufs.get(key);
      if (!arc) {
        const params = { anim: s.anim, frame, facing: s.facing, ...(wId !== 'sword' ? { weapon: wId } : {}), ...(tint !== 'default' ? { tint } : {}) };
        let raw = bakeArt('hero.slash', params, 1);
        if (tint !== 'default' && !slashSupportsTint()) raw = tintSlashBuf(raw, tint);
        arc = raw;
        slashBufs.set(key, arc);
      }
      const hid = d.y >= 0 ? smearHidden(arc, sx, sy, hy, propSprites) : [];
      let drawn;
      if (hid.length) {
        const ck = `${key}:${sx}:${sy}`;
        if (ck !== cutKey) {
          const cut = new PixelBuf(arc.w, arc.h); cut.blit(arc, 0, 0);
          for (let i = 0; i < hid.length; i += 2) cut.clear(hid[i], hid[i + 1]);
          if (cutSprite) cutSprite.update(cut); else cutSprite = renderer.createSprite(cut);
          cutKey = ck;
        }
        drawn = cutSprite;
      } else drawn = sprite(key, () => arc);
      extra.push({ sprite: drawn, x: sx, y: sy, sortY: hy + (d.y >= 0 ? SMEAR_OVER : -0.5) });
      lights.push({ x: hx + d.x * 12, y: hy + d.y * 12, z: 12, radius: 58 + tier * 14, color: slashLightColor(tint), intensity: (1.3 + tier * 0.4) * (1 - s.t / s.ticks), flicker: 0 });
    }
    if (HERO_LIGHT.intensity * heroLight > 0) {
      lights.push({ x: hx, y: hy, z: HERO_LIGHT.z, radius: HERO_LIGHT.radius, color: HERO_LIGHT.color, intensity: HERO_LIGHT.intensity * heroLight, flicker: 0, owner: HERO_ID });
    }
    for (const fl of vfx.getLights(sim)) lights.push(fl);
    for (const dl of dynamicLights) lights.push(dl);

    // ---- Enemies & Boss ----
    const allFoes = sim.boss && !sim.enemies.includes(sim.boss) ? [...sim.enemies, sim.boss] : sim.enemies;
    const telegraphs = sim.allTelegraphs ? sim.allTelegraphs() : [];
    for (const e of allFoes) {
      const d = ENEMIES[e.kind] ?? { spawn: 40, r: e.r ?? 14, flies: false, attack: { recovery: 48 } };
      const size = CREATURE_SIZE[e.kind] ?? { w: 48, h: 48, ox: 24, oy: 24 };
      if (!sim.allTelegraphs && e.tele && e.state !== 'dead') telegraphs.push(e.tele);
      if (e.state === 'spawn' && e.t < (d.spawn ?? 40) - 10) continue;
      if (e.state === 'dead') continue;
      const ex = (e.px ?? e.x) + (e.x - (e.px ?? e.x)) * al;
      const ey = (e.py ?? e.y) + (e.y - (e.py ?? e.y)) * al;
      const ez = (e.pz ?? e.z ?? 0) + ((e.z ?? 0) - (e.pz ?? e.z ?? 0)) * al;
      const [anim, frame, wall] = enemyDrawing(e);
      const buf = creatureBuf(e.kind, anim, frame, e.facing, wall, !!e.elite);
      const fl = vfx.flinch.get(e.id), since = fl ? ticks - fl.t : 99;
      const k = Math.min(1, since / vfx.RECOIL_TICKS);
      const push = fl && !soft ? vfx.RECOIL[fl.tier] * (1 - k) * (1 - k) * (e.boss ? 0.35 : 1) : 0;
      const jolt = since < 6 && sim.hitstop > 0 && !soft ? ((ticks & 1) ? 1 : -1) : e.state === 'stagger' && e.t < 10 ? ((ticks >> 1) & 1) : 0;
      const open = e.state === 'recover' || e.state === 'stagger';
      const recDur = e.attackSpec?.recovery ?? d.attack?.recovery ?? 48;
      const waking = e.state === 'recover' && recDur - e.t <= 8 && ((ticks >> 1) & 1) === 1;
      const id = 200 + ((e.id ?? 1) % 45);
      const bx = Math.round(ex + (fl ? fl.dir[0] * push : 0)) - size.ox + jolt;
      const by = Math.round(ey - ez + (fl ? fl.dir[1] * push * 0.6 : 0)) - size.oy + (open ? 1 : 0);

      if (open && !waking) {
        extra.push({ sprite: sprite(`open:${e.kind}:${anim}:${frame}:${e.facing}:${wall}:${e.elite ? 1 : 0}`, () => outlineOf(buf)), buf, x: bx, y: by, sortY: ey - 0.05 });
      }
      extra.push({
        sprite: sprite(`foe:${e.kind}:${anim}:${frame}:${e.facing}:${wall}:${e.elite ? 1 : 0}`, () => buf),
        buf, x: bx, y: by, sortY: ey, id,
        flash: since < vfx.FLASH_FULL ? (soft ? 0.5 : 1) : since < vfx.FLASH_FULL + vfx.FLASH_HALF ? (soft ? 0.25 : 0.5) : e.state === 'spawn' ? -0.4 : 0,
      });
      if (d.flies) {
        const rx = Math.max(3, Math.round(8 - ez * 0.18)), ry = Math.max(1, Math.round(rx * 0.4)), sa = getArt('fx.shadow').anchor;
        extra.push({ sprite: sprite(`shadow:${rx}:${ry}`, () => bakeArt('fx.shadow', { rx, ry }, 1)), x: Math.round(ex) - sa.x, y: Math.round(ey) - sa.y, sortY: ey - 0.6, flat: true });
      } else {
        casters.push({ x: Math.round(ex), y: Math.round(ey) - 1, rx: (e.r ?? d.r) * 0.9, ry: (e.r ?? d.r) * 0.45, h: e.boss ? 22 : e.kind === 'scorpion' ? 12 : 6, id });
      }
    }

    // Dying ash dissolution
    for (const dth of vfx.deaths) {
      const size = CREATURE_SIZE[dth.kind] ?? { ox: 24, oy: 24 };
      const buf = creatureBuf(dth.kind, 'recover', 0, dth.facing, dth.wall, dth.elite);
      const step = Math.min(2, Math.floor(((dth.age - vfx.DEATH_WHITE) * 3) / (vfx.DEATH_TICKS - vfx.DEATH_WHITE)));
      const slide = 10 * (1 - 0.8 ** dth.age);
      const px = Math.round(dth.x + dth.dir[0] * slide) - size.ox;
      const py = Math.round(dth.y - dth.z + dth.dir[1] * slide * 0.6) - size.oy;
      if (dth.age < vfx.DEATH_WHITE) {
        extra.push({ sprite: sprite(`foe:${dth.kind}:recover:0:${dth.facing}:${dth.wall}:${dth.elite ? 1 : 0}`, () => buf), buf, x: px, y: py, sortY: dth.y, flash: soft ? 0.6 : 1 });
      } else {
        extra.push({ sprite: sprite(`ashes:${dth.kind}:${dth.facing}:${dth.wall}:${dth.elite ? 1 : 0}:${step}`, () => ashOf(buf, step)), buf, x: px, y: py + step, sortY: dth.y });
      }
    }

    // Short animated VFX bursts
    for (const b of vfx.bursts) {
      if (b.age < 0 || !hasArtId(b.art)) continue;
      const frame = Math.min(b.frames - 1, Math.floor(b.age / b.per));
      const art = getArt(b.art);
      const key = `${b.art}:${frame}:${b.params.tier ?? 0}:${b.params.dir ?? 0}:${b.params.element ?? ''}:${b.params.size ?? 0}`;
      extra.push({
        sprite: sprite(key, () => bakeArt(b.art, { ...b.params, frame }, 1)),
        x: Math.round(b.x) - art.anchor.x, y: Math.round(b.y) - art.anchor.y,
        sortY: b.flat ? -1e5 + b.y : b.y + (b.top ? (frame === 0 ? 12 : -0.4) : 0.4),
        flat: true,
      });
    }

    // Ground decals (ash piles, heavy gouges, optional registered fx.web)
    for (const dc of vfx.decals) {
      if (dc.age < 0 || !hasArtId(dc.art)) continue;
      const k = dc.age / dc.life, fade = k < 0.6 ? 0 : k < 0.85 ? 1 : 2;
      const art = getArt(dc.art);
      const key = `${dc.art}:${dc.params.size ?? 0}:${dc.params.dir ?? 0}:${fade}`;
      extra.push({
        sprite: sprite(key, () => bakeArt(dc.art, { ...dc.params, fade }, 1)),
        x: Math.round(dc.x) - art.anchor.x, y: Math.round(dc.y) - art.anchor.y,
        sortY: -1e6 + dc.y, flat: true,
      });
    }

    // World props + dog + reflections
    const margin = 48;
    const onScreen = (s) => s.x < cam.x + VIEW_W + margin && s.x + s.buf.w > cam.x - margin && s.y < cam.y + VIEW_H + margin && s.y + s.buf.h > cam.y - margin;
    const gust = windAt(ticks);
    const reflections = [];
    const sprites = propSprites.filter(onScreen).map((s) => {
      let d = s;
      if (s.art === 'mictlan.dog') {
        const maxPose = Math.max(4, (s.dogSprites?.length ?? 5) - 1);
        const poseIdx = DogMod.dogDrawing(dog, ticks, maxPose);
        const spr = s.dogSprites[poseIdx] ?? s.dogSprites[3] ?? s.sprite;
        const swimming = !!(dog.inWater || dog.crossed || dog.oy > 6);
        d = { ...s, sprite: spr, x: s.x + dog.ox, y: s.y + dog.oy, sortY: s.sortY + dog.oy, mirror: swimming ? undefined : s.mirror };
        casters.push({ x: s.px + dog.ox, y: s.py + dog.oy - 1, rx: 7, ry: 2, h: 10, id: 250 });
        d.id = 250;
      } else if (s.frameSprites) {
        d = { ...s, sprite: s.frameSprites[Math.floor(ticks / s.frameTicks + s.phase) % s.frameSprites.length] };
      } else if (s.swayAmount) {
        d = { ...s, sway: s.swayAmount * (0.25 + gust * 0.9) };
      }
      if (d.mirror !== undefined) reflections.push({ sprite: d.sprite, x: d.x, y: Math.round(2 * d.mirror - d.y - d.buf.h + 1) });
      return d;
    }).concat(extra).sort((a, b) => a.sortY - b.sortY);

    // Show-through silhouette when hero is hidden behind tall cover, plus feet-prop occlusion check
    // so waist-high foreground props (e.g. leaning shield) never hide telegraphs at the hero's feet
    let feetHidden = false;
    {
      const hid = hiddenShare(pose, hero, propSprites, cam); heroHidden = hid > 0.35;
      const fx = Math.round(hx), fy = Math.round(hy);
      feetHidden = propSprites.some((s) => s.sortY > hero.sortY && (s.buf.covered(fx - Math.round(s.x), fy - Math.round(s.y)) || s.buf.covered(fx - Math.round(s.x), fy - 2 - Math.round(s.y))));
      if (hid > 0.35) {
        sprites.push({ sprite: sprite(`through:${pose.key}`, () => ghostOf(pose.buf, 2, RAMPS.indigo)), x: hero.x, y: hero.y });
        sprites.push({ sprite: sprite(`throughline:${pose.key}`, () => outlineOf(pose.buf)), x: hero.x, y: hero.y });
      }
    }

    // Clustered 2px embers, combat motes, shockwave rings, spider webs, Gale swirls
    const fxLayer = vfx.paintWorldFx(cam, ticks, sim);
    if (fxLayer || fxSprite) {
      if (fxLayer) {
        if (!fxSprite) fxSprite = renderer.createSprite(fxLayer); else fxSprite.update(fxLayer);
        sprites.push({ sprite: fxSprite, x: cam.x, y: cam.y, flat: true });
      }
    }

    // ---- Overlays: Telegraphs (DANGER) -> Exact-Palette Combat Popups -> Diegetic HUD ----
    const overlays = [];
    if (telegraphs.length && o.telegraphs !== false) {
      teleBuf.color.fill(0);
      paintTelegraphs(teleBuf, cam, telegraphs, sim.tick);
      if (!teleSprite) teleSprite = renderer.createSprite(teleBuf); else teleSprite.update(teleBuf);
      overlays.push({
        sprite: teleSprite, x: cam.x, y: cam.y, groundOnly: true,
        through: (heroHidden || feetHidden) && o.through !== false ? [Math.round(hx) - cam.x, Math.round(hy) - cam.y, THROUGH_R] : null,
      });
    }

    const popLayer = !o.calm ? vfx.paintOverlayFx(cam, ticks, sim) : null;
    if (popLayer) {
      if (!popSprite) popSprite = renderer.createSprite(popLayer); else popSprite.update(popLayer);
      overlays.push({ sprite: popSprite, x: cam.x, y: cam.y });
    }

    if (!o.calm && o.hud !== false) {
      const bossObj = sim.boss && sim.boss.hp > 0 ? {
        name: sim.boss.name ?? 'XOCHITONAL',
        hp: sim.boss.hp, maxHp: sim.boss.maxHp ?? 360,
        poise: sim.boss.poise ?? 0, poiseMax: sim.boss.poiseMax ?? 100,
        phase: sim.boss.phase ?? 1, staggered: sim.boss.state === 'stagger',
      } : null;
      const runNode = run && ext.run ? ext.run.currentNode(run) : null;
      const riposteReady = (player.riposteTicks ?? 0) > 0;
      const lowPulse = sim.hp / Math.max(1, sim.maxHp) <= 0.3 || riposteReady || mode === 'run';
      const pulseKey = lowPulse ? (ticks >> 3) : 0;
      const hudState = {
        hp: sim.hp, maxHp: sim.maxHp, wave: sim.wave,
        waves: (mode === 'arena' && !sim.boss && world.room.archetype === 'near_bank') ? WAVES.length : 0,
        hurtFlash: vfx.hurtFlash,
        mode, weapon: player.weapon ?? activeWeapon, temperTier: run?.tempers?.[player.weapon ?? activeWeapon] ?? meta.tempers?.[player.weapon ?? activeWeapon] ?? 0,
        dodgeCharges: player.dodgeCharges ?? (player.cooldown === 0 ? 1 : 0),
        maxDodgeCharges: player.maxDodgeCharges ?? 1,
        riposteReady,
        combo: sim.combo ?? null,
        chalchihuitl: mode === 'arena' ? undefined : (mode === 'bardo' ? meta.chalchihuitl : run?.chalchihuitl ?? 0),
        boons: run?.boons ?? [], artifacts: run?.artifacts ?? [], synergies: run?.synergies ?? [],
        boss: bossObj,
        depth: runNode?.depth ?? 0, totalDepth: run?.graph ? 7 : 0,
        ticks,
      };
      const key = `${mode}:${Math.ceil(sim.hp)}:${sim.maxHp}:${sim.wave}:${vfx.hurtFlash > 0}:${hudState.weapon}:${hudState.temperTier}:${hudState.dodgeCharges}:${riposteReady}:${hudState.combo?.count ?? 0}:${(hudState.combo?.timer ?? 0) >> 2}:${hudState.chalchihuitl}:${hudState.boons.length}:${hudState.synergies.length}:${hudState.artifacts.length}:${hudState.depth}:${bossObj ? `${Math.ceil(bossObj.hp)}:${Math.round(bossObj.poise)}:${bossObj.phase}:${bossObj.staggered}` : ''}:${pulseKey}`;
      if (key !== hudKey) {
        hudKey = key; hudBuf.color.fill(0);
        paintHud(hudBuf, hudState);
        if (!hudSprite) hudSprite = renderer.createSprite(hudBuf); else hudSprite.update(hudBuf);
      }
      overlays.push({
        sprite: hudSprite,
        x: cam.x + (vfx.hudJolt > 0 && !soft ? ((ticks & 1) ? 1 : -1) : 0),
        y: cam.y + (vfx.hudJolt > 6 && !soft ? 1 : 0),
      });
    }

    // ---- Room Mood Lighting & Audio Ambience ----
    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    for (const l of world.lights) {
      if (Math.abs(l.x - cx) > VIEW_W / 2 + l.radius || Math.abs(l.y - cy) > VIEW_H / 2 + l.radius) continue;
      lights.push({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + (l.flicker ?? 0) * flick(time, (l.phase ?? 0) * 40)) });
    }
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    const F = world.room.sockets?.fire ?? { x: VIEW_W / 2, y: VIEW_H / 2 };
    const riverProx = world.room.waterline > 0 ? Math.max(0.15, 1 - Math.max(0, hy - world.room.waterline) / 120) : 0;
    audio.ambience({
      fire: Math.max(0, 1 - Math.hypot(hx - F.x, hy - F.y) / 190) ** 1.2,
      river: riverProx,
      wind: gust,
      mood: world.room.mood ?? 'near_bank',
    });

    const moodCfg = getMoodConfig(world.room.mood ?? 'near_bank');
    const shift = vfx.getShift(ticks);
    lastShift = shift;

    // The reticle, under the mouse while a person is playing. It is only drawn: the fight hears where
    // a click landed and never where the mouse is. Drawn where the shaken frame will show it, so it
    // stays on the pixel the hand is pointing at. The system's arrow is hidden while it is up.
    const at = !auto && !ui.isOpen && o.hud !== false && !sim.result ? input.cursor(!loop.paused) : null;
    if (at) {
      reticleSprite ??= renderer.createSprite(reticleBuf());
      overlays.push({ sprite: reticleSprite, x: cam.x + at.x + shift.x - RETICLE.anchor, y: cam.y + at.y + shift.y - RETICLE.anchor });
    }
    if (arrowHidden !== !!at && o.canvas.style) { arrowHidden = !!at; o.canvas.style.cursor = at ? 'none' : ''; }

    renderer.render({
      cam, time, sprites, reflections, casters, lights,
      mood: world.room.mood ?? 'near_bank',
      ambient: o.ambient ?? moodCfg.ambient,
      fill: moodCfg.fill,
      mist: { ...(moodCfg.mist ?? DEFAULT_MOODS.near_bank.mist), waterline: world.room.waterline ?? 0 },
      overlays, shift, view, fade: vfx.getFade(), dither: o.dither,
    });

    // Sync viewport-hugging DOM UI stage & diegetic world prompt position
    ui.syncViewport(o.canvas, VIEW_W, VIEW_H, renderer.stats.scale);
    if (activePrompt && !ui.isOpen && !o.calm && o.hud !== false) {
      ui.setPrompt(
        { key: 'E', label: activePrompt.item.label, sub: activePrompt.item.sub },
        { nx: (activePrompt.worldX - cam.x) / VIEW_W, ny: (activePrompt.worldY - cam.y) / VIEW_H },
      );
    }
  }

  const loop = createLoop({ update, render });
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      audio.unlock();
      if (e.repeat) return;
      // the demo ends, and a fresh fight begins, at the first key that is not a browser shortcut
      if (demo && !e.metaKey && !e.ctrlKey && !e.altKey) endDemo();
      if (ui.isOpen) return;
      if (e.code === 'KeyP') game.pause(!loop.paused);
      if (e.code === 'KeyM') audio.setMuted(!audio.muted);
      if (e.code === 'KeyN') game.setMotion(motion === 'reduced' ? 'full' : 'reduced');
    });
    window.addEventListener('pointerdown', () => audio.unlock());
    // ...or at the first click on the picture. It ends as the button comes up, so that click is not yet a swing
    window.addEventListener('pointerup', (e) => { if (demo && !ui.isOpen && e.target === o.canvas) endDemo(); });
    window.addEventListener('gamepadconnected', () => audio.unlock());
  }

  function endDemo() { demo = false; auto = null; attempt++; startSimInWorld({ waves: !o.calm }); status(true); input.discardPending(); }

  /** one line for the page to show; sent only when it changes */
  function status(force = false) {
    let text = '';
    if (sim && !o.calm) {
      if (demo) text = 'a demonstration  ·  click or press any key to play';
      else if (mode === 'bardo') text = 'the bardo threshold';
      else if (mode === 'run') {
        const node = run && ext.run ? ext.run.currentNode(run) : null;
        text = world?.room?.title ? world.room.title.toLowerCase() : (node ? `depth ${node.depth + 1}` : '');
      } else if (sim.boss || (world?.room?.archetype && world.room.archetype !== 'near_bank')) {
        text = world?.room?.title ? world.room.title.toLowerCase() : 'ford of xochitonal';
      } else {
        text = sim.result === 'dead' ? (over > 80 ? 'You fell on the bank.  Click or J: rise' : 'You fell on the bank.')
          : sim.result === 'won' ? (over > 80 ? 'The bank is quiet.  Click or J: call them again' : 'The bank is quiet.')
            : sim.wave === 0 ? 'Something stirs under the ash' : `wave ${sim.wave} of ${WAVES.length}`;
      }
    }
    const key = `${state}|${text}|${motion}`;
    if (!force && key === statusKey) return;
    statusKey = key;
    o.onStatus?.({ seed: runSeed, state, text, motion });
  }

  const game = {
    get ready() { return state === 'play' && !!world; },
    get state() { return state; },
    get view() { return view; },
    get mode() { return mode; },
    get run() { return run; },
    get meta() { return meta; },
    views: VIEWS, fxNames: FX,
    loop, renderer, audio, ui, vfx,
    get player() { return player; },
    get sim() { return sim; },
    get world() { return world; },
    get motion() { return motion; },
    setMotion(m) {
      motion = m === 'reduced' ? 'reduced' : 'full';
      vfx.setMotion(motion);
      if (sim) sim.holds = motion === 'reduced' ? 0.5 : 1;
      status();
      return motion;
    },

    async boot() {
      state = 'loading';
      // Load overhaul modules seamlessly when present (all present post-merge!)
      const [biome, bardo, events, runMod, weapons, boons, boss] = await Promise.all([
        import('../world/biome.js').catch(() => null),
        import('../world/bardo.js').catch(() => null),
        import('../world/events.js').catch(() => null),
        import('./run.js').catch(() => null),
        import('./weapons.js').catch(() => null),
        import('./boons.js').catch(() => null),
        import('./boss.js').catch(() => null),
      ]);
      Object.assign(ext, { biome, bardo, events, run: runMod, weapons, boons, boss });

      if (ext.run?.loadMeta) {
        meta = ext.run.loadMeta();
        if (o.weapon) meta.weapon = o.weapon;
      }
      activeWeapon = o.weapon ?? meta.weapon ?? 'sword';

      // Choose entry room per URL flags (§8.4)
      if (o.room) {
        enterRoomArchetype(o.room, { seed: runSeed, mode: o.mode ?? 'arena' });
      } else if (o.mode === 'arena' || o.calm || o.demo) {
        enterArena(runSeed);
      } else if (o.mode === 'run' || (!o.mode && ext.bardo?.buildBardoRoom)) {
        enterBardo();
      } else {
        enterArena(runSeed);
      }

      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
    },

    info() {
      const a = player.anim();
      const allFoes = sim.boss && !sim.enemies.includes(sim.boss) ? [...sim.enemies, sim.boss] : sim.enemies;
      return {
        state, mode, runSeed, tick: ticks, view, room: world?.room.id,
        archetype: activeRoomArchetype, mood: world?.room.mood ?? 'near_bank',
        weapon: player.weapon ?? activeWeapon, modal: ui.modalKind,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing,
        hero: {
          state: player.state, t: player.t, anim: a.anim, frame: a.frame,
          invulnerable: sim.heroInvulnerable(), cooldown: player.cooldown,
          weapon: player.weapon ?? activeWeapon, dodgeCharges: player.dodgeCharges ?? (player.cooldown === 0 ? 1 : 0),
          riposteTicks: player.riposteTicks ?? 0,
        },
        fight: {
          attempt, tick: sim.tick, calls: sim.calls, phase: sim.phase, result: sim.result, wave: sim.wave, waves: WAVES.length, hp: sim.hp, maxHp: sim.maxHp,
          enemies: allFoes.filter((e) => e.state !== 'dead').map((e) => ({ kind: e.kind, state: e.state, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp, elite: !!e.elite, boss: !!e.boss })),
          boss: sim.boss ? { kind: sim.boss.kind, hp: sim.boss.hp, maxHp: sim.boss.maxHp, poise: sim.boss.poise, phase: sim.boss.phase, state: sim.boss.state } : null,
          combo: sim.combo ?? null,
          threats: sim.tokens.held.size, hitstop: sim.hitstop, slow: sim.slow, stats: sim.stats,
          violations: sim.violations.length, firstViolation: sim.violations[0] ?? null,
        },
        feel: { trauma: Math.round(vfx.trauma * 1000) / 1000, kick: { ...vfx.kick }, motes: vfx.motes.length, bursts: vfx.bursts.length, motion },
        dog: { state: dog.state, t: dog.t, glance: dog.glance, greeted: dog.greeted, crossed: !!dog.crossed, drawing: DogMod.dogDrawing(dog, ticks) },
        sound: { ready: audio.ready, muted: audio.muted },
        sprites: world?.sprites.length ?? 0, lights: world?.lights.length ?? 0, embers: vfx.embers.length,
        bakeMs: Math.round(world?.ms ?? 0), toBake, creaturesToBake: creatureQueue ? creatureQueue.length : -1,
        cam: { ...cam }, viewSize: { w: VIEW_W, h: VIEW_H },
        render: { ...renderer.stats }, fx: { ...renderer.fx },
      };
    },

    foesHidden() {
      return sim.enemies.filter((e) => e.state !== 'dead').map((e) => {
        const size = CREATURE_SIZE[e.kind] ?? { ox: 24, oy: 24 };
        const [anim, frame, wall] = enemyDrawing(e);
        const buf = creatureBuf(e.kind, anim, frame, e.facing, wall, !!e.elite);
        const x = Math.round(e.x) - size.ox, y = Math.round(e.y - (e.z ?? 0)) - size.oy;
        const front = propSprites.filter((p) => p.sortY > e.y && p.x < x + buf.w && p.x + p.buf.w > x && p.y < y + buf.h && p.y + p.buf.h > y);
        let n = 0, hid = 0;
        for (let v = 0; v < buf.h; v++) for (let u = 0; u < buf.w; u++) {
          if (!buf.covered(u, v)) continue;
          n++;
          if (front.some((p) => p.buf.covered(x + u - Math.round(p.x), y + v - Math.round(p.y)))) hid++;
        }
        return { kind: e.kind, state: e.state, x: Math.round(e.x), y: Math.round(e.y), hidden: n ? Math.round((hid / n) * 100) / 100 : 0 };
      });
    },

    heard() { return heard.splice(0); },
    step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
    /** paused, a click is not heard at all; whatever key was pressed in the meantime is forgotten on the way out */
    pause(on = true) { if (!on && loop.paused) input.discardPending(); loop.pause(on); return loop.paused; },
    setView(v) { if (VIEWS.includes(v)) view = v; return view; },

    capture(v, presented = false) {
      const prev = view;
      if (v) view = v;
      render(1);
      view = prev;
      let f = renderer.readFrame();
      if (presented && (lastShift.x || lastShift.y)) {
        const out = new Uint8Array(f.rgba.length);
        for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
          const sx = x + lastShift.x, sy = y + lastShift.y, o4 = (y * f.w + x) * 4;
          if (sx < 0 || sy < 0 || sx >= f.w || sy >= f.h) { out[o4] = 5; out[o4 + 1] = 5; out[o4 + 2] = 9; out[o4 + 3] = 255; continue; }
          const i4 = (sy * f.w + sx) * 4; out[o4] = f.rgba[i4]; out[o4 + 1] = f.rgba[i4 + 1]; out[o4 + 2] = f.rgba[i4 + 2]; out[o4 + 3] = 255;
        }
        f = { ...f, rgba: out };
      }
      const c = document.createElement('canvas');
      c.width = f.w; c.height = f.h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.rgba.buffer), f.w, f.h), 0, 0);
      return c.toDataURL('image/png');
    },

    dangerNear(r = 9) {
      render(1);
      const f = renderer.readFrame(), cx = Math.round(player.x - cam.x), cy = Math.round(player.y - cam.y); let n = 0;
      for (let y = Math.max(0, cy - r); y <= Math.min(f.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(f.w - 1, cx + r); x++) {
        const i = (y * f.w + x) * 4, c = (f.rgba[i] << 16) | (f.rgba[i + 1] << 8) | f.rgba[i + 2];
        if (DANGER.includes(c)) n++;
      }
      return n;
    },

    teleport(x, y, facing) { player.place(x, y); if (facing !== undefined) player.facing = facing; snapCamera(); return game.info(); },

    /** Auto-bridge from Bardo to Near Bank arena when bots/tools start autoplay (§8.4). */
    autoplay(name) {
      if (name && world?.room?.isHub) enterArena(runSeed);
      auto = name === 'skilled' ? skilled : MASHERS[name] ?? null;
      autoMem = { seed: runSeed };
      return !!auto;
    },

    /** Auto-bridge from Bardo to Near Bank arena when seen-check/tools stage foes (§8.4). */
    stage(hero, foes = []) {
      if (world?.room?.isHub) enterArena(runSeed);
      player.place(hero.x, hero.y); if (hero.facing !== undefined) player.facing = hero.facing;
      sim.enemies.length = 0; sim.tokens.held.clear();
      for (const [kind, x, y, st] of foes) {
        const e = spawnEnemy(sim.nextId++, kind, x, y, createRng(hashInts(runSeed, sim.nextId)));
        e.state = st ?? 'idle'; e.t = 0; e.age = 999; e.px = x; e.py = y; sim.enemies.push(e);
      }
      vfx.clearCombat(); snapCamera();
      return game.info();
    },

    restart() {
      attempt++;
      if (mode === 'run') startRun(runSeed);
      else if (mode === 'bardo') enterBardo();
      else { startSimInWorld({ waves: !o.calm }); status(true); }
      return game.info();
    },

    // Additional verification & gameplay hooks (§8.4)
    enterArena,
    enterBardo,
    enterRoomArchetype,
    startRun,
    equipWeapon,
    grantBoon(boonId) {
      const def = ext.boons?.BOONS?.[boonId] ?? { id: boonId, level: 1 };
      applyBoonPick(def);
      return game.info();
    },
    grantArtifact(artId) {
      const def = ext.boons?.ARTIFACTS?.[artId] ?? { id: artId };
      applyArtifactPick(def);
      return game.info();
    },
    openBoonDraft(deity) { openBoonDraft(deity); return ui.modalKind; },
    openArtifactDraft() { openArtifactDraft(); return ui.modalKind; },
    openEvent(eventId) { openMythicEvent(eventId); return ui.modalKind; },
    openSmith() { openSmithModal(); return ui.modalKind; },
    openChronicle() { openChronicleModal(); return ui.modalKind; },
    closeModal() { ui.close(); return ui.isOpen; },

    input: {
      hold: (a, t) => input.script.hold(a, t), release: (a) => input.script.release(a),
      tap: (a, t) => input.script.tap(a, t), releaseAll: () => input.script.releaseAll(),
      /** a mouse press from code: 'attack' or 'heavy' at a world pixel */
      click: (a, x, y, t) => input.script.click(a, { x, y }, t),
      /** put the reticle at a frame pixel (x, y), or give it back to the mouse (no arguments) */
      cursor: (x, y) => input.script.cursor(x === undefined ? null : { x, y }),
    },
  };
  return game;
}

/** A drawing as a flat glowing silhouette: dodge & Ghost-Step afterimages. */
function ghostOf(buf, tone, ramp = RAMPS.turq) {
  const g = new PixelBuf(buf.w, buf.h), c = ramp[Math.min(ramp.length - 1, tone)];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y)) continue;
    let inner = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (buf.covered(x + dx, y + dy)) inner++;
    if (inner === 4) g.put(x, y, { c, h: buf.heightAt(x, y), e: 0.5, n: [0, 0] });
  }
  return g;
}

const heroPixels = new Map();
function hiddenShare(pose, hero, props, cam) {
  let px = heroPixels.get(pose.key);
  if (!px) { px = []; for (let y = 0; y < pose.buf.h; y++) for (let x = 0; x < pose.buf.w; x++) if (pose.buf.covered(x, y)) px.push(x, y); heroPixels.set(pose.key, px); }
  const front = props.filter((s) => s.sortY > hero.sortY && s.x < hero.x + pose.buf.w && s.x + s.buf.w > hero.x && s.y < hero.y + pose.buf.h && s.y + s.buf.h > hero.y);
  if (!front.length) return 0;
  let hid = 0;
  for (let i = 0; i < px.length; i += 2) { const wx = hero.x + px[i], wy = hero.y + px[i + 1]; if (front.some((s) => s.buf.covered(wx - s.x, wy - s.y))) hid++; }
  void cam;
  return hid / (px.length / 2);
}

function outlineOf(buf) {
  const g = new PixelBuf(buf.w, buf.h), c = RAMPS.bone[5];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (buf.covered(x, y)) continue;
    if (buf.covered(x + 1, y) || buf.covered(x - 1, y) || buf.covered(x, y + 1) || buf.covered(x, y - 1)) g.put(x, y, { c, h: 6, e: 0.45, n: [0, 0] });
  }
  return g;
}

function ashOf(buf, step) {
  const g = new PixelBuf(buf.w, buf.h), c = [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]][step];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y) || (hashInts(x >> 1, y >> 1, 77) & 255) < step * 85) continue;
    g.put(x, y, { c, h: buf.heightAt(x, y) * (1 - step * 0.3), e: 0.12, n: [0, 0] });
  }
  return g;
}

function windAt(t) { const s = t / 60; return Math.max(0, Math.sin(s * 0.9) * 0.6 + Math.sin(s * 0.37 + 1.3) * 0.55 - 0.25) ** 1.4; }
const dist2 = (l, x, y) => (l.x - x) ** 2 + (l.y - y) ** 2;
function flick(t, phase) {
  return Math.sin(t * 7.1 + phase * 3.7) * 0.5 + Math.sin(t * 13.3 + phase * 1.9) * 0.3 + Math.sin(t * 2.3 + phase) * 0.2;
}
