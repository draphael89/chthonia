// Ties the pieces together: builds the room, runs the fight, and draws. Exposes window.__game
// so tools and bots can step, capture and drive input deterministically. The simulation is
// the same fixed 60 Hz loop whether a person or a script is playing.
//
// The fight itself (src/game/sim.js) knows nothing about drawing or sound. Each tick this file
// hands it the presses, reads back the events it emitted (a hit, a kill, a wind-up starting),
// and makes them seen, heard and felt. Everything here that only decorates (sparks, shake,
// embers) has its own random stream and its own clock, so it can never change the fight.

import { createRenderer, VIEWS, FX } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { createAudio } from '../engine/audio.js';
import { PixelBuf } from '../engine/pixelbuf.js';
import { createRng, hashInts } from '../engine/rng.js';
import { RAMPS, DANGER } from '../engine/palette.js';
import { buildRoom } from '../world/room.js';
import { buildBardo, validateBardo } from '../world/bardo.js';
import { paintSky, paintFar, SKY_PACE, FAR_PACE } from '../art/pieces/bardo/terrain.js';
import { bakeRoom } from '../world/bake.js';
import { bakeArt, getArt } from '../art/registry.js';
import { ANIMS, runContacts } from '../art/pieces/hero/wayfarer.js';
import { CREATURE_ANIMS, CREATURE_SIZE, CREATURE_WALLS } from '../art/pieces/mictlan/creatures.js';
import { enemyDrawing as drawingOf } from './foe-drawing.js';
import { facingVec, smearHidden, SMEAR_OVER } from './player.js';
import { VERBS, HITS, FEEDBACK } from './tuning.js';
import { ENEMIES, WAVES, DESCENT, CAMP } from './fight-tuning.js';
import { createSim } from './sim.js';
import { createCamp } from './camp.js';
import { spawnEnemy } from './enemies.js';
import { paintTelegraphs } from './telegraph.js';
import { paintHud, reticleBuf, RETICLE } from './hud.js';
import { dogDrawing, approaching } from './dog.js';
import { skilled, MASHERS } from './bots.js';

/**
 * The room's light, besides its fires. Mictlan is "the place with no smoke hole", so there is
 * no sky: a low, cold ambient so the dark still has shape, and a faint cool fill from the
 * north so forms turn. Look settings: each stays provisional until a blind A/B is recorded
 * in docs/DECISIONS.md.
 */
const AMBIENT = [0.3, 0.35, 0.5];
const FILL = { dir: [-0.35, -0.55, 0.76], color: [0.1, 0.16, 0.24] };
const MIST = { amount: 0.3, top: 9, color: [0.42, 0.52, 0.6] };
const HERO_LIGHT = { z: 9, radius: 28, color: 0x9fd4f2, intensity: 0.9 };
/** shadow id of the hero: its own footprint never shadows it */
const HERO_ID = 255;
const GHOST_EVERY = 3, GHOST_LIFE = 7;
/** a struck body is drawn shoved this many px along the blow, by tier, easing back over RECOIL_TICKS; white for FLASH_FULL ticks, half for FLASH_HALF more */
/** px round a hidden hero's feet within which a telegraph is drawn over what hides the hero */
const THROUGH_R = 12;
const RECOIL = [5, 8, 12], RECOIL_TICKS = 12, FLASH_FULL = 2, FLASH_HALF = 2;
/** a death, in this file's ticks: the body white for WHITE of them, then breaking up in three steps to DEATH_TICKS */
const DEATH_WHITE = 3, DEATH_TICKS = 18;
/** which swing sound each verb makes, and how it is pitched and weighted */
const SWING = { light1: ['swing1', 1, 1], light2: ['swing2', 1, 1], light3: ['swing3', 1, 1], dashStrike: ['swing1', 1.3, 0.9], heavy: ['swing3', 0.7, 1.3], heavyChain: ['swing3', 0.75, 1.25] };
/** how each enemy's wind-up is pitched: the big one low, the small one high */
const TELE_RATE = { centipede: 1, owl: 1.3, scorpion: 0.7 };
/** the page's one line in the camp, by how the traveller came to be beside the fire */
const WOKE = {
  first: 'You wake beside a fire.  A stair goes down to the south',
  fell: 'You fell on the bank.  You wake beside the fire',
  crossed: 'You crossed with the dog.  You wake beside the fire',
};

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, scale?: number, res?: { w: number, h: number },
 *   lightGain?: number, lightRadius?: number, ambient?: number[], dither?: number, fx?: Record<string, boolean>, mute?: boolean,
 *   calm?: boolean, motion?: 'full' | 'reduced', hud?: boolean, heroLight?: number, demo?: boolean, telegraphs?: boolean, arrival?: { x: number, y: number },
 *   start?: 'camp' | 'road', wrongTable?: boolean,
 *   onStatus?: (s: { seed: number, state: string, text: string, motion: string, place: 'camp' | 'road' }) => void }} o
 *   start: 'camp' begins in the Bardo, beside the fire; walking down its stair is the descent to the
 *   road, and a fall or a crossing there, then one press, wakes the traveller in the camp again.
 *   'road' (the default here) is the river bank alone, a fight begun again on each press, and never
 *   shows the camp. wrongTable: on the road after the camp, the Bardo's colour table is left set
 *   (only for the control of tools/camp-check.mjs, which must then fail).
 *   calm: the room with nothing in it (for looking at the art), the hero beside the fire. Otherwise
 *   each fight is a descent from the room's arrival (D-51); `arrival` moves that socket (captures). demo: a rule-made player fights
 *   until a key is pressed, then a fresh fight is the player's. heroLight: scales the light the
 *   hero carries (0 switches it off). telegraphs false: enemy attacks are not drawn (only for
 *   the control of tools/seen-check.mjs, which must then fail). motion 'reduced': no shake, no
 *   kick, softer flashes, and the world holds half as long on a blow.
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale, w: o.res?.w, h: o.res?.h, fx: o.fx });
  const VIEW_W = renderer.VIEW_W, VIEW_H = renderer.VIEW_H;
  // A click means the world pixel the player saw under the mouse: the renderer undoes the letterbox,
  // the upscale and the shake of the frame that was on screen. While paused, or while the
  // demonstration is playing itself, no click reaches the fight.
  const input = createInput(window, {
    canvas: o.canvas, worldPoint: (x, y) => renderer.worldPoint(x, y), viewPoint: (x, y) => renderer.viewPoint(x, y),
    enabled: () => state === 'play' && !loop.paused && !demo,
  });
  // sound is output only: nothing in the simulation ever reads it
  const audio = createAudio({ seed: o.seed, muted: !!o.mute });
  // every one-shot the game asks for, with the tick it asked on: the tools read this (game.heard())
  const heard = [], playShot = audio.play.bind(audio);
  audio.play = (name, opt) => { heard.push([ticks, name]); if (heard.length > 2000) heard.shift(); playShot(name, opt); };
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1;
  const ambient = o.ambient ?? AMBIENT, heroLight = o.heroLight ?? 0;
  let motion = o.motion === 'reduced' ? 'reduced' : 'full';

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  /** `ticks` counts every update, whether or not the fight moved: the clock everything decorative is drawn on */
  let state = 'loading', ticks = 0;
  /** @type {ReturnType<typeof bakeRoom> | null} */ let world = null;
  /** @type {ReturnType<typeof createSim> | null} */ let sim = null;
  /** @type {ReturnType<typeof createSim>['player'] | null} */ let player = null;
  /** how many fights have been started on this page; did the fight move on the last update; updates since it ended */
  let attempt = 0, advanced = true, over = 0, statusKey = '';
  /** a rule-made player holding the controls instead of the keys (the demo, and captures of real fights) */
  let auto = o.demo ? skilled : null, autoMem = { seed: o.seed >>> 0 }, demo = !!o.demo;
  let propSprites = [];
  /** renderer sprites, made once per drawing and kept */
  const spriteCache = new Map();
  const sprite = (key, make) => { let s = spriteCache.get(key); if (!s) { s = renderer.createSprite(make()); spriteCache.set(key, s); } return s; };
  /** baked creature drawings, kept for the life of the page, and the list still to bake ahead of need */
  const creatureBufs = new Map();
  const creatureBuf = (kind, anim, frame, facing, wall = 0) => { const k = `${kind}:${anim}:${frame}:${facing}:${wall}`; let b = creatureBufs.get(k); if (!b) { b = bakeArt(`mictlan.${kind}`, { anim, frame, facing, wall }, 1); creatureBufs.set(k, b); } return b; };
  let creatureQueue = null;
  /** dodge afterimages: where the hero was, and which drawing */
  let ghosts = [];
  let toBake = 1;
  let lastStepFrame = -1; const stepFrames = [];
  // ---- how a blow is felt: all of it decoration, on its own random stream ----
  /** shake level 0..1; the view's push along the last blow, in px; ticks the lost flame shows white */
  let trauma = 0, kick = { x: 0, y: 0 }, hurtFlash = 0;
  /** short animated drawings (spark, ash, the mark where something rises) */
  let bursts = [];
  /** single-pixel debris: chips off a struck body, ash, dust kicked up by a dodge */
  let motes = [];
  /** the light a blow throws for a few ticks */
  let flashes = [];
  /** bodies breaking into ash: on this file's clock, so they finish breaking while the world holds */
  let deaths = [];
  /** what a fight leaves on the ground for a while: ash heaps, the gouge of a heavy blow */
  let decals = [];
  /** when and which way each enemy was last struck: it is shoved along the blow for a few ticks */
  const flinch = new Map();
  let hudJolt = 0;
  let embers = [], fxRng = createRng(1);
  const fxBuf = new PixelBuf(VIEW_W, VIEW_H), teleBuf = new PixelBuf(VIEW_W, VIEW_H), hudBuf = new PixelBuf(VIEW_W, VIEW_H);
  let fxSprite = null, teleSprite = null, hudSprite = null, hudKey = '';
  /** the reticle's sprite, and whether the system's arrow is hidden over the picture just now */
  let reticleSprite = null, arrowHidden = false;
  /** the hero is hidden behind something and drawn through it as a plain shape (set each frame) */
  let heroHidden = false;
  /** the swing's arc drawings, and the one arc redrawn with what a cover stone hides left out */
  const slashBufs = new Map(); let cutSprite = null, cutKey = '';
  let lastShift = { x: 0, y: 0 };

  // ---- the two places --------------------------------------------------------------
  /** how the page began ('camp': the camp first, and back to it after the road), and where the traveller is now */
  const startMode = o.start === 'camp' ? 'camp' : 'road';
  let place = startMode;
  /** the camp: its world, baked once per page and kept; its rules (camp.js), made new each time it is entered */
  /** @type {ReturnType<typeof bakeRoom> | null} */ let campWorld = null;
  /** @type {ReturnType<typeof createCamp> | null} */ let camp = null;
  let campProblems = [], campProps = [], campSky = null, campFar = null, campShade = null;
  /** the camp's sprites: its sky, its far layer, the motes, the traveller's shade, and each pose of the traveller */
  let skySprite = null, farSprite = null, campMoteSprite = null, shadeSprite = null, campMoteBuf = null;
  const heroSprites = new Map();
  /** the tick of the last change of place (the picture comes up from black after it); -1: none yet */
  let riseAt = -1;
  /** descents made from the camp on this page: the first is attempt 0 */
  let descents = 0;

  /** a change of place throws away every sprite the renderer holds, and every handle to one */
  function dropSprites() {
    renderer.disposeSprites(); spriteCache.clear(); fxSprite = teleSprite = hudSprite = cutSprite = reticleSprite = null; hudKey = cutKey = '';
    skySprite = farSprite = campMoteSprite = shadeSprite = null; heroSprites.clear(); campProps = []; propSprites = [];
  }
  /** what every change of place does, after the new place is up (never at the page's boot) */
  function changedPlace() {
    input.discardPending();
    // the system's arrow is shown in the camp (no reticle there); the road hides it again while the reticle is up
    arrowHidden = false; if (o.canvas.style) o.canvas.style.cursor = '';
    lastStepFrame = -1;
    riseAt = ticks;
  }
  /** 0..1: how far the picture still is from coming up out of black after the last change of place */
  const riseFade = () => (riseAt < 0 ? 0 : Math.max(0, 1 - (ticks - riseAt) / CAMP.rise));

  /** the road (the river bank). `from`: the place left for it, or null at the page's boot */
  /** the road's world: baked once per page and kept (a change of place never bakes again) */
  function bakeRoad() {
    if (world) return;
    world = bakeRoom(buildRoom(runSeed));
    // where a descent begins is the room's own socket; moved here only when asked (?arrival=x,y)
    if (o.arrival) world.room.sockets.arrival = { x: o.arrival.x, y: o.arrival.y };
  }
  function enterRoom(seed, from = null) {
    bakeRoad();
    place = 'road';
    dropSprites();
    if (from && !o.wrongTable) renderer.setPlace('mictlan');
    renderer.setLayer(world.layer);
    renderer.setOccluders(world.occ);
    propSprites = world.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf), frameSprites: s.frames?.map((f) => renderer.createSprite(f)) }));
    for (const s of propSprites) if (s.art === 'mictlan.dog') s.dogSprites = [0, 1, 2, 3, 4].map((pose) => renderer.createSprite(bakeArt('mictlan.dog', { pose }, 1)));
    embers = []; fxRng = createRng(hashInts(seed, 0xe3be));
    // the fight is made now, at the foot of the stair: nothing of it exists or ticks in the camp
    if (from && descents++) attempt++;
    startFight();
    state = 'play';
    if (from) changedPlace();
    status(true);
  }

  /** the camp (the Bardo): the traveller wakes beside its fire. `woke`: how they came to be there */
  function enterCamp(woke, boot = false) {
    if (!campWorld) {
      campWorld = bakeRoom(buildBardo(runSeed));
      campProblems = validateBardo(campWorld.room);
      campSky = paintSky(campWorld.room.noiseSeed); campFar = paintFar(campWorld.room.noiseSeed);
      // the traveller's shade on the stone: one flat shape, as everything else there has
      campShade = new PixelBuf(12, 5); campShade.ellipse(6, 2.5, 5.5, 2.2, () => ({ c: RAMPS.dusk[0], h: 0, n: [0, 0] }));
    }
    place = 'camp';
    dropSprites();
    renderer.setPlace('bardo');
    renderer.setLayer(campWorld.layer);
    renderer.setOccluders(campWorld.occ);
    campProps = campWorld.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf), frameSprites: s.frames?.map((f) => renderer.createSprite(f)) }));
    skySprite = renderer.createSprite(campSky); farSprite = renderer.createSprite(campFar); shadeSprite = renderer.createSprite(campShade);
    camp = createCamp({ room: campWorld.room, woke });
    sim = null; player = camp.player;
    campFollow(true);
    state = 'play';
    if (!boot) changedPlace();
    status(true);
  }

  /** a new descent in the same room: full health, from the arrival (or, calm, beside the fire). The dog is the fight's, and starts again with it */
  function startFight() {
    sim = createSim({ seed: hashInts(runSeed, 0xf19, attempt), room: world.room, waves: !o.calm, holds: motion === 'reduced' ? 0.5 : 1 });
    player = sim.player; player.bare = o.sword === false; player.face = o.face === 'front' ? 'front' : null; player.side = o.stride === 'side';
    advanced = true; over = 0; trauma = 0; kick = { x: 0, y: 0 }; hurtFlash = 0;
    ghosts = []; bursts = []; motes = []; flashes = []; deaths = []; decals = []; flinch.clear(); hudJolt = 0;
    snapCamera();
  }

  // ---- camera --------------------------------------------------------------------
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

  // ---- what the fight's events look, sound and feel like -------------------------------
  const panOf = (x) => Math.max(-1, Math.min(1, (x - cam.x - VIEW_W / 2) / (VIEW_W / 2))) * 0.6;
  const shakeBy = (amount) => { trauma = Math.min(1, trauma + amount); };
  const kickBy = (dir, px) => { if (motion === 'reduced') return; kick.x += dir[0] * px; kick.y += dir[1] * px * 0.6; };
  /** throw n motes from (x, y, z) along `dir` (or all round, with no dir) */
  function throwMotes(n, x, y, z, dir, o2) {
    for (let i = 0; i < n; i++) {
      const a = dir ? Math.atan2(dir[1], dir[0]) + fxRng.range(-o2.spread, o2.spread) : fxRng.range(0, Math.PI * 2), sp = fxRng.range(o2.speed[0], o2.speed[1]);
      motes.push({ x: x + fxRng.range(-2, 2), y: y + fxRng.range(-1, 1), z: z + fxRng.range(0, 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6, vz: fxRng.range(o2.up[0], o2.up[1]), g: o2.g, life: 0, max: fxRng.int(o2.life[0], o2.life[1]), tones: o2.tones, e: o2.e ?? 0 });
    }
  }
  const CHIP = { spread: 0.7, speed: [50, 130], up: [30, 90], g: 260, life: [14, 26], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.stone[4]] };
  const GLINT = { spread: 0.5, speed: [70, 170], up: [20, 70], g: 200, life: [6, 12], tones: [RAMPS.bone[6], RAMPS.turq[6], RAMPS.turq[4]], e: 1 };
  const ASH = { spread: 0, speed: [6, 30], up: [14, 46], g: 22, life: [26, 54], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]] };
  const DUST = { spread: 2.4, speed: [8, 28], up: [6, 22], g: 60, life: [12, 22], tones: [RAMPS.silt[5], RAMPS.silt[4], RAMPS.silt[3]] };
  const STONE = { spread: 0.9, speed: [30, 90], up: [30, 70], g: 260, life: [12, 22], tones: [RAMPS.stone[5], RAMPS.stone[4], RAMPS.stone[3]] };
  const PANT = { spread: 0, speed: [1, 6], up: [10, 20], g: 0, life: [16, 26], tones: [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]] };
  const SHARD = { spread: 0.9, speed: [40, 110], up: [30, 80], g: 240, life: [12, 22], tones: [RAMPS.bone[6], RAMPS.bone[4], RAMPS.ash[3]] };

  function onEvent(ev) {
    const pan = ev.x !== undefined ? panOf(ev.x) : 0;
    switch (ev.type) {
      case 'spawn': bursts.push({ art: 'fx.spawn', x: ev.x, y: ev.y, frames: 4, per: 10, age: 0, params: {} }); audio.play('spawn', { pan }); break;
      case 'tele': audio.play('tele', { pan, rate: TELE_RATE[ev.kind] ?? 1 }); break;
      case 'strike':
        audio.play('strike', { pan, rate: TELE_RATE[ev.kind] ?? 1 });
        // the ground answers: the sweep throws a ring of dust, the lunge kicks it up behind
        if (ev.kind === 'scorpion') { shakeBy(FEEDBACK.strike.trauma); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; throwMotes(1, ev.x + Math.cos(a) * 30, ev.y + Math.sin(a) * 18, 1, [Math.cos(a), Math.sin(a)], DUST); } }
        else if (ev.kind === 'centipede') throwMotes(6, ev.x, ev.y, 1, null, DUST);
        break;
      // a lunge that met stone: grit off the face, thrown back the way it came
      case 'stopped': throwMotes(5, ev.x - ev.dir[0] * 2, ev.y - ev.dir[1] * 2, 3, [-ev.dir[0], -ev.dir[1]], DUST); break;
      // the diver hits the ground, whether or not anyone was under it
      case 'land': shakeBy(FEEDBACK.strike.trauma); audio.play('hit2', { pan, rate: 0.7, gain: 0.6 }); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; throwMotes(1, ev.x + Math.cos(a) * 6, ev.y + Math.sin(a) * 4, 1, [Math.cos(a), Math.sin(a)], DUST); } break;
      case 'dodge': audio.play('dodge', { pan }); throwMotes(5, ev.x, ev.y, 0, null, DUST); break;
      case 'hit': {
        const f = FEEDBACK.tier[ev.tier];
        shakeBy(f.trauma); kickBy(ev.dir, f.kick);
        audio.play(`hit${ev.tier + 1}`, { pan });
        bursts.push({ art: 'fx.spark', x: ev.x, y: ev.y - 7 - ev.z, frames: 4, per: 2, age: 0, params: { tier: ev.tier, dir: ev.facing }, top: true });
        throwMotes([4, 7, 12][ev.tier], ev.x, ev.y, 6 + ev.z, ev.dir, CHIP);
        throwMotes([3, 5, 9][ev.tier], ev.x, ev.y, 8 + ev.z, ev.dir, GLINT);
        flashes.push({ x: ev.x, y: ev.y, z: 10 + ev.z, radius: 46 + 18 * ev.tier, intensity: 1.2 + 0.6 * ev.tier, age: 0, life: 5 + ev.tier * 2 });
        flinch.set(ev.id, { t: ticks, dir: ev.dir, tier: ev.tier });
        // the heavy leaves its mark in the earth
        if (ev.tier === 2) decals.push({ art: 'fx.scuff', x: ev.x, y: ev.y + 2, params: { dir: ev.facing }, age: 0, life: 420 });
        // a wind-up broken by the blow: the loudest thing a sword can do here
        if (ev.broke) { audio.play('hit3', { pan, rate: 0.8, gain: 0.8 }); shakeBy(0.15); throwMotes(8, ev.x, ev.y, 8 + ev.z, null, CHIP); }
        // ...and a blow it did not even notice: a thin ring off the shell, so the player knows to get out
        if (ev.shrugged) audio.play('hit1', { pan, rate: 1.8, gain: 0.7 });
        break;
      }
      case 'kill': {
        shakeBy(FEEDBACK.kill.trauma); audio.play('kill', { pan });
        const e = sim.enemies.find((q) => q.id === ev.id);
        deaths.push({ kind: ev.kind, x: ev.x, y: ev.y, z: ev.z, facing: e?.facing ?? 0, wall: e ? enemyDrawing(e)[2] : 0, dir: ev.dir, age: 0 });
        bursts.push({ art: 'fx.ash', x: ev.x, y: ev.y - ev.z, frames: 5, per: 5, age: -6, params: {} });
        decals.push({ art: 'fx.pile', x: ev.x + ev.dir[0] * 9, y: ev.y + ev.dir[1] * 5, params: { size: ev.kind === 'scorpion' ? 2 : ev.kind === 'owl' ? 0 : 1 }, age: -12, life: 900 });
        throwMotes(16, ev.x, ev.y, 4 + ev.z, null, ASH); throwMotes(ev.kind === 'scorpion' ? 16 : 8, ev.x, ev.y, 6 + ev.z, ev.dir, CHIP);
        flinch.delete(ev.id);
        break;
      }
      // the blade stopped by standing stone: a dry ring, grey chips thrown back the way it came, a small jar
      case 'blocked':
        shakeBy(FEEDBACK.stone.trauma); audio.play('hit1', { pan, rate: 1.9, gain: 0.75 }); audio.play('step', { pan, rate: 0.6, gain: 0.9 });
        throwMotes(7, ev.x, ev.y, 9, [-ev.dir[0], -ev.dir[1]], STONE); throwMotes(3, ev.x, ev.y, 10, [-ev.dir[0], -ev.dir[1]], GLINT);
        flashes.push({ x: ev.x, y: ev.y, z: 10, radius: 26, intensity: 0.8, age: 0, life: 4 });
        break;
      case 'last': shakeBy(FEEDBACK.last.trauma); break;
      case 'hurt':
        shakeBy(FEEDBACK.hurt.trauma); kickBy(ev.dir, FEEDBACK.hurt.kick); audio.play('hurt', { pan });
        hurtFlash = 16; hudJolt = 10;
        // being struck is the one thing the player must never miss: a star on the body, shards thrown the way the blow went
        bursts.push({ art: 'fx.spark', x: ev.x, y: ev.y - 11, frames: 4, per: 2, age: 0, params: { tier: 1, dir: Math.round(Math.atan2(ev.dir[0], ev.dir[1]) / (Math.PI / 4) + 8) % 8 }, top: true });
        throwMotes(12, ev.x, ev.y, 10, ev.dir, SHARD);
        break;
      case 'cleared': audio.play('wave'); break;
      // the dog lives in the fight (dog.js, sim.js); here it is only heard
      case 'dog': audio.play(ev.sound, ev.sound === 'dogStir' ? { pan: 0.3 } : {}); break;
      case 'dead': audio.play('dead'); break;
    }
  }

  function update(dt) {
    ticks++;
    input.update();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (state === 'play' && place === 'camp') { updateCamp(); return; }
    if (state !== 'play' || !world || !sim) return;

    // after the end, one press begins again: on the road alone, a new descent; from the camp, the traveller wakes there
    if (sim.result && ++over > 80 && (demo ? over > 240 : input.pressed('attack') || input.pressed('interact'))) {
      if (startMode === 'camp' && !demo) { enterCamp(sim.result === 'dead' ? 'fell' : 'crossed'); return; }
      attempt++; audio.play('rise'); startFight(); status(true);
    }

    const was = sim.tick;
    sim.step(auto && !sim.result ? auto(sim, autoMem) : {
      axis: input.axis(), attack: input.pressed('attack'), heavy: input.pressed('heavy'), dodge: input.pressed('dodge'), interact: input.pressed('interact'),
      // a mouse press brings the world pixel it was made on; a key or a pad button brings none, and is aimed as before
      attackPoint: input.point('attack'), heavyPoint: input.point('heavy'),
    });
    advanced = sim.tick !== was;
    for (const ev of sim.events) onEvent(ev);
    // the moment an attack stops following: an ember glint on the body that made the promise
    if (advanced) for (const e of sim.enemies) if (e.tele?.locked && e.tele.lockTick === sim.tick) bursts.push({ art: 'fx.glint', x: e.x, y: e.y - CREATURE_SIZE[e.kind].oy * 0.45 - e.z, frames: 3, per: 3, age: 0, params: {}, top: true });

    if (advanced) {
      // the swing is heard as the blade goes live, whether or not it finds anything
      const v = player.verb, sw = SWING[player.state];
      if (v && sw && player.t === v.startup + 1) audio.play(sw[0], { pan: panOf(player.x), rate: sw[1], gain: sw[2] });
      if (player.state === 'run') {
        // a footfall is heard on the drawing where a foot comes down, which is not the same drawing in every facing
        const f = player.anim().frame, down = (stepFrames[player.facing] ??= runContacts(player.facing, player.side ? 'side' : undefined));
        if (down.includes(f) && f !== lastStepFrame) audio.play('step', { gain: 0.8, pan: panOf(player.x), wet: Math.max(0, 1 - (player.y - world.room.shore[Math.max(0, Math.min(world.room.w - 1, Math.round(player.x)))]) / 26) });
        lastStepFrame = f;
      } else lastStepFrame = -1;
      // afterimages while the dodge travels
      if (player.state === 'dodge' && player.t <= VERBS.dodge.startup + VERBS.dodge.active && player.t % GHOST_EVERY === 0) ghosts.push({ x: player.x, y: player.y, ...player.anim(), age: 0 });
    }
    ghosts = ghosts.filter((g) => ++g.age < GHOST_LIFE);

    // what a blow leaves behind keeps moving while the world holds still: that is the point of it
    trauma = Math.max(0, trauma - FEEDBACK.decayPerSecond * dt);
    kick.x *= 0.7; kick.y *= 0.7; if (Math.abs(kick.x) + Math.abs(kick.y) < 0.4) kick.x = kick.y = 0;
    if (hurtFlash > 0) hurtFlash--;
    if (hudJolt > 0) hudJolt--;
    bursts = bursts.filter((b) => ++b.age < b.frames * b.per);
    flashes = flashes.filter((f) => ++f.age < f.life);
    deaths = deaths.filter((d) => ++d.age < DEATH_TICKS);
    decals = decals.filter((d) => ++d.age < d.life);
    // an enemy standing open breathes dust: the window to hit it is something you can see
    if (ticks % 9 === 0) for (const e of sim.enemies) if (e.state === 'recover' || e.state === 'stagger') throwMotes(1, e.x + fxRng.range(-5, 5), e.y - 2, 6, null, PANT);
    for (const m of motes) {
      m.life++; m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.vz -= m.g * dt;
      if (m.z < 0) { m.z = 0; m.vz *= -0.3; m.vx *= 0.5; m.vy *= 0.5; }
    }
    motes = motes.filter((m) => m.life < m.max);

    // embers rise off every fire and drift with the air off the river
    for (const l of world.lights) {
      if (!l.embers || fxRng.float() > l.embers) continue;
      embers.push({ x: l.x + fxRng.range(-5, 5), y: l.y + fxRng.range(-2, 2), z: l.z * 0.5 + fxRng.range(0, 6), vx: fxRng.range(-3, 9), vz: fxRng.range(16, 34), life: 0, max: fxRng.int(40, 110), wob: fxRng.range(0, 6.28) });
    }
    for (const e of embers) { e.life++; e.x += (e.vx + Math.sin(e.life * 0.13 + e.wob) * 6) * dt; e.z += e.vz * dt; e.vz *= 0.992; }
    embers = embers.filter((e) => e.life < e.max);
    status();
  }

  /** a tick in the camp: the traveller walks (a swing does nothing there), and is heard; down the stair, the road */
  function updateCamp() {
    camp.step({ axis: input.axis(), dodge: input.pressed('dodge') });
    if (camp.phase === 'gone') { enterRoom(runSeed, 'camp'); return; }
    campFollow();
    if (player.state === 'run') {
      // a footfall on the drawing where a foot comes down, on dry stone
      const f = player.anim().frame, down = (stepFrames[player.facing] ??= runContacts(player.facing, player.side ? 'side' : undefined));
      if (down.includes(f) && f !== lastStepFrame) audio.play('step', { gain: 0.8, pan: panOf(player.x), wet: 0 });
      lastStepFrame = f;
    } else lastStepFrame = -1;
    status();
  }

  /** bake creature drawings ahead of need, a few milliseconds at a time; returns how many are left */
  function prebakeCreatures(budgetMs) {
    if (!creatureQueue) { creatureQueue = []; for (const [kind, A] of Object.entries(CREATURE_ANIMS)) for (const [anim, n] of Object.entries(A)) for (let f = 0; f < n; f++) for (let facing = 0; facing < 8; facing++) creatureQueue.push([kind, anim, f, facing]);
      // then the ones drawn against stone: the strike as it is held there, and both drawings of the recovery
      for (const [kind, walls] of Object.entries(CREATURE_WALLS)) for (const wall of walls) for (let facing = 0; facing < 8; facing++) { creatureQueue.push([kind, 'strike', CREATURE_ANIMS[kind].strike - 1, facing, wall]); for (let f = 0; f < CREATURE_ANIMS[kind].recover; f++) creatureQueue.push([kind, 'recover', f, facing, wall]); } }
    const t0 = performance.now();
    while (creatureQueue.length && performance.now() - t0 < budgetMs) creatureBuf(...creatureQueue.shift());
    return creatureQueue.length;
  }

  /** which drawing an enemy shows, and how tightly against stone (foe-drawing.js) */
  const enemyDrawing = (e) => drawingOf(e, creatureBuf);

  // ---- drawing -------------------------------------------------------------------
  function render(alpha) {
    if (place === 'camp') {
      if (!campWorld || !camp) return;
      // the road's creatures are drawn ahead of need while the traveller is still beside the fire
      if (!loop.paused && (creatureQueue === null || creatureQueue.length)) prebakeCreatures(4);
      renderCamp();
      return;
    }
    if (!world || !sim) return;
    // fill the drawing caches between frames, the hero's first
    if (!loop.paused) { if (toBake > 0) toBake = player.prebake(ANIMS, 4); else if (toBake === 0 && (creatureQueue === null || creatureQueue.length)) prebakeCreatures(4); }
    // a world that is holding still is drawn where it stands, not blended toward where it was going
    const al = advanced ? alpha : 1;
    const t = cameraTarget(al); cam.x = t.x; cam.y = t.y;
    const pose = player.pose();
    const hx = player.px + (player.x - player.px) * al, hy = player.py + (player.y - player.py) * al;
    const soft = motion === 'reduced';
    // struck: white for a few ticks; then a slow blink for as long as nothing else can land
    // (white means struck, for anyone; the blink dims instead, so the two are never confused)
    const blink = sim.mercy > 0 && sim.stun === 0 && !sim.result && ((ticks >> 2) & 1) === 1;
    const hero = { sprite: sprite(`hero:${pose.key}`, () => pose.buf), buf: pose.buf, x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y, sortY: hy, id: HERO_ID, flash: hurtFlash > 10 ? (soft ? 0.5 : 1) : blink ? -0.45 : 0 };
    const casters = [{ x: Math.round(hx), y: Math.round(hy) - 1, rx: 4.5, ry: 2.4, h: player.state === 'fall' && player.t > 22 ? 5 : 19, id: HERO_ID }];
    const extra = [hero];

    for (const g of ghosts) {
      const tone = g.age < 4 ? 4 : g.age < 8 ? 3 : 2, key = `ghost:${g.anim}:${g.frame}:${g.facing}:${tone}`;
      extra.push({ sprite: sprite(key, () => ghostOf(bakeArt(player.art, g, 1), tone)), x: Math.round(g.x) - pose.anchor.x, y: Math.round(g.y) - pose.anchor.y, sortY: g.y - 0.5 });
    }
    const lights = [];
    if (player.smear) {
      const s = player.smear, frame = s.t < s.active ? 0 : 1, key = `slash:${s.anim}:${frame}:${s.facing}`, a = getArt('hero.slash').anchor, tier = HITS[s.verb]?.tier ?? 0;
      const d = facingVec(s.facing);
      // the swing is drawn over low things just in front of the hero, but never across stone tall enough to be cover:
      // the pixels of the arc such a stone hides are left out (smearHidden says why)
      const sx = Math.round(hx) - a.x, sy = Math.round(hy) - a.y;
      let arc = slashBufs.get(key); if (!arc) { arc = bakeArt('hero.slash', { anim: s.anim, frame, facing: s.facing }, 1); slashBufs.set(key, arc); }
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
      lights.push({ x: hx + d.x * 12, y: hy + d.y * 12, z: 12, radius: 58 + tier * 14, color: 0xbff5e6, intensity: (1.3 + tier * 0.4) * (1 - s.t / s.ticks), flicker: 0 });
    }
    // A small cool light the traveller carries, so they can be found in the dark. Off unless asked
    // for (?herolight=1): two blind judges could not agree it helps and both saw a ringed disc
    // stamped on the ground (D-34, D-42). A brightness floor on the hero's own pixels is the next try.
    if (HERO_LIGHT.intensity * heroLight > 0) lights.push({ x: hx, y: hy, z: HERO_LIGHT.z, radius: HERO_LIGHT.radius, color: HERO_LIGHT.color, intensity: HERO_LIGHT.intensity * heroLight, flicker: 0, owner: HERO_ID });
    for (const f of flashes) lights.push({ x: f.x, y: f.y, z: f.z, radius: f.radius, color: 0xe6fbf2, intensity: f.intensity * (1 - f.age / f.life) * (soft ? 0.5 : 1), flicker: 0 });

    // ---- the others ----
    const telegraphs = [];
    for (const e of sim.enemies) {
      const d = ENEMIES[e.kind], size = CREATURE_SIZE[e.kind];
      if (e.tele && e.state !== 'dead') telegraphs.push(e.tele);
      if (e.state === 'spawn' && e.t < d.spawn - 10) continue;       // still only a mark on the ground
      if (e.state === 'dead') continue;                              // its death is drawn below, on this file's clock
      const ex = e.px + (e.x - e.px) * al, ey = e.py + (e.y - e.py) * al, ez = e.pz + (e.z - e.pz) * al;
      const [anim, frame, wall] = enemyDrawing(e), buf = creatureBuf(e.kind, anim, frame, e.facing, wall);
      // a struck body is thrown back along the blow and eases home, whatever its weight, and shudders
      // for as long as the world holds; it is white for two ticks and half white for two more, on this
      // file's clock, so the body under the flash is seen again while the world is still holding
      const fl = flinch.get(e.id), since = fl ? ticks - fl.t : 99, k = Math.min(1, since / RECOIL_TICKS), push = fl && !soft ? RECOIL[fl.tier] * (1 - k) * (1 - k) : 0;
      const jolt = since < 6 && sim.hitstop > 0 && !soft ? ((ticks & 1) ? 1 : -1) : e.state === 'stagger' && e.t < 10 ? ((ticks >> 1) & 1) : 0;
      const open = e.state === 'recover' || e.state === 'stagger', waking = e.state === 'recover' && d.attack.recovery - e.t <= 8 && ((ticks >> 1) & 1) === 1;
      const id = 200 + (e.id % 45), bx = Math.round(ex + (fl ? fl.dir[0] * push : 0)) - size.ox + jolt, by = Math.round(ey - ez + (fl ? fl.dir[1] * push * 0.6 : 0)) - size.oy + (open ? 1 : 0);
      // open to be hit: a pale line round the body, the same for every creature, flickering as the window closes
      if (open && !waking) extra.push({ sprite: sprite(`open:${e.kind}:${anim}:${frame}:${e.facing}:${wall}`, () => outlineOf(buf)), buf, x: bx, y: by, sortY: ey - 0.05 });
      extra.push({
        sprite: sprite(`foe:${e.kind}:${anim}:${frame}:${e.facing}:${wall}`, () => buf), buf, x: bx, y: by, sortY: ey, id,
        // (white means struck and nothing else; something still rising is dim)
        flash: since < FLASH_FULL ? (soft ? 0.5 : 1) : since < FLASH_FULL + FLASH_HALF ? (soft ? 0.25 : 0.5) : e.state === 'spawn' ? -0.4 : 0,
      });
      if (d.flies) {
        // what flies is placed by its shadow: smaller and fainter the higher it is
        const rx = Math.max(3, Math.round(8 - ez * 0.18)), ry = Math.max(1, Math.round(rx * 0.4)), sa = getArt('fx.shadow').anchor;
        extra.push({ sprite: sprite(`shadow:${rx}:${ry}`, () => bakeArt('fx.shadow', { rx, ry }, 1)), x: Math.round(ex) - sa.x, y: Math.round(ey) - sa.y, sortY: ey - 0.6, flat: true });
      } else casters.push({ x: Math.round(ex), y: Math.round(ey) - 1, rx: d.r * 0.9, ry: d.r * 0.45, h: e.kind === 'scorpion' ? 12 : 6, id });
    }
    // the dying: white for a moment where they were struck, then the shape breaks into ash and sinks
    for (const dth of deaths) {
      const size = CREATURE_SIZE[dth.kind], buf = creatureBuf(dth.kind, 'recover', 0, dth.facing, dth.wall), step = Math.min(2, Math.floor(((dth.age - DEATH_WHITE) * 3) / (DEATH_TICKS - DEATH_WHITE)));
      const slide = 10 * (1 - 0.8 ** dth.age);                       // thrown along the cut, dragging to a stop
      const px = Math.round(dth.x + dth.dir[0] * slide) - size.ox, py = Math.round(dth.y - dth.z + dth.dir[1] * slide * 0.6) - size.oy;
      if (dth.age < DEATH_WHITE) extra.push({ sprite: sprite(`foe:${dth.kind}:recover:0:${dth.facing}:${dth.wall}`, () => buf), buf, x: px, y: py, sortY: dth.y, flash: soft ? 0.6 : 1 });
      else extra.push({ sprite: sprite(`ashes:${dth.kind}:${dth.facing}:${dth.wall}:${step}`, () => ashOf(buf, step)), buf, x: px, y: py + step, sortY: dth.y });
    }
    for (const b of bursts) {
      if (b.age < 0) continue;
      const frame = Math.min(b.frames - 1, Math.floor(b.age / b.per)), art = getArt(b.art), key = `${b.art}:${frame}:${b.params.tier ?? 0}:${b.params.dir ?? 0}`;
      // the star of contact is drawn over the body for its one frame; after that the rays fly from behind it
      extra.push({ sprite: sprite(key, () => bakeArt(b.art, { ...b.params, frame }, 1)), x: Math.round(b.x) - art.anchor.x, y: Math.round(b.y) - art.anchor.y, sortY: b.y + (b.top ? (frame === 0 ? 12 : -0.4) : 0.4), flat: true });
    }
    // what lies on the ground lies under everything that stands
    for (const dc of decals) {
      if (dc.age < 0) continue;
      const k = dc.age / dc.life, fade = k < 0.6 ? 0 : k < 0.85 ? 1 : 2, art = getArt(dc.art), key = `${dc.art}:${dc.params.size ?? 0}:${dc.params.dir ?? 0}:${fade}`;
      extra.push({ sprite: sprite(key, () => bakeArt(dc.art, { ...dc.params, fade }, 1)), x: Math.round(dc.x) - art.anchor.x, y: Math.round(dc.y) - art.anchor.y, sortY: -1e6 + dc.y, flat: true });
    }

    const margin = 48;
    const onScreen = (s) => s.x < cam.x + VIEW_W + margin && s.x + s.buf.w > cam.x - margin && s.y < cam.y + VIEW_H + margin && s.y + s.buf.h > cam.y - margin;
    const gust = windAt(ticks);
    const reflections = [];
    const sprites = propSprites.filter(onScreen).map((s) => {
      let d = s;
      if (s.art === 'mictlan.dog') {
        const dog = sim.dog;
        d = { ...s, sprite: s.dogSprites[dogDrawing(dog, ticks)], x: s.x + dog.ox, y: s.y + dog.oy };
        casters.push({ x: s.px + dog.ox, y: s.py + dog.oy - 1, rx: 7, ry: 2, h: 10, id: 250 }); d.id = 250;
      } else if (s.frameSprites) d = { ...s, sprite: s.frameSprites[Math.floor(ticks / s.frameTicks + s.phase) % s.frameSprites.length] };
      else if (s.swayAmount) d = { ...s, sway: s.swayAmount * (0.25 + gust * 0.9) };
      // whatever stands on the far bank shows again, upside down, in the water under it
      if (s.mirror !== undefined) reflections.push({ sprite: d.sprite, x: d.x, y: Math.round(2 * s.mirror - d.y - s.buf.h + 1) });
      return d;
    }).concat(extra).sort((a, b) => a.sortY - b.sortY);

    // hidden behind a stone or the reeds, the hero shows through as a plain shape: never lost
    {
      const hid = hiddenShare(pose, hero, propSprites, cam); heroHidden = hid > 0.35;
      // (a dark shape with a pale line round it: never the bright turquoise of a dodge's afterimage, which means something else)
      if (hid > 0.35) {
        sprites.push({ sprite: sprite(`through:${pose.key}`, () => ghostOf(pose.buf, 2, RAMPS.indigo)), x: hero.x, y: hero.y });
        sprites.push({ sprite: sprite(`throughline:${pose.key}`, () => outlineOf(pose.buf)), x: hero.x, y: hero.y });
      }
    }

    // embers and debris: drawn into one screen-sized layer on top
    if (embers.length || motes.length || fxSprite) {
      fxBuf.color.fill(0); fxBuf.data.fill(0); fxBuf.aux.fill(0);
      for (const e of embers) {
        const k = e.life / e.max, x = Math.round(e.x - cam.x), y = Math.round(e.y - e.z - cam.y);
        if (x < 0 || y < 0 || x >= VIEW_W || y >= VIEW_H) continue;
        fxBuf.put(x, y, { c: RAMPS.ember[k < 0.3 ? 6 : k < 0.65 ? 5 : 3], h: Math.min(255, e.z), e: 1, n: [0, 0] });
      }
      for (const m of motes) {
        const k = m.life / m.max, x = Math.round(m.x - cam.x), y = Math.round(m.y - m.z - cam.y);
        if (x < 0 || y < 0 || x >= VIEW_W - 1 || y >= VIEW_H) continue;
        const c = m.tones[k < 0.35 ? 0 : k < 0.7 ? 1 : 2], spec = { c, h: Math.min(255, m.z + 2), e: m.e, n: [0, 0] };
        fxBuf.put(x, y, spec); if (k < 0.4) fxBuf.put(x + 1, y, spec);   // two pixels while it is fresh, one as it dies
      }
      if (!fxSprite) fxSprite = renderer.createSprite(fxBuf); else fxSprite.update(fxBuf);
      sprites.push({ sprite: fxSprite, x: cam.x, y: cam.y, flat: true });
    }

    // what is about to hurt, on the ground, in the one colour that means it; then the hud over everything
    const overlays = [];
    if (telegraphs.length && o.telegraphs !== false) {
      teleBuf.color.fill(0);
      paintTelegraphs(teleBuf, cam, telegraphs, sim.tick);
      if (!teleSprite) teleSprite = renderer.createSprite(teleBuf); else teleSprite.update(teleBuf);
      // a telegraph lies on the ground, behind whatever stands there. But where the hero is hidden and
      // shows through as a plain shape, the danger at the hero's feet shows through too: a warning the
      // player cannot see is no warning (D-48). Where the stone shelters, there is nothing to show.
      overlays.push({ sprite: teleSprite, x: cam.x, y: cam.y, groundOnly: true, through: heroHidden && o.through !== false ? [Math.round(hx) - cam.x, Math.round(hy) - cam.y, THROUGH_R] : null });
    }
    if (!o.calm && o.hud !== false) {
      const key = `${sim.hp}:${sim.wave}:${hurtFlash > 0}`;
      if (key !== hudKey) {
        hudKey = key; hudBuf.color.fill(0);
        paintHud(hudBuf, { hp: sim.hp, maxHp: sim.maxHp, wave: sim.wave, waves: WAVES.length, hurtFlash });
        if (!hudSprite) hudSprite = renderer.createSprite(hudBuf); else hudSprite.update(hudBuf);
      }
      // the flames jump when one is lost
      overlays.push({ sprite: hudSprite, x: cam.x + (hudJolt > 0 && !soft ? ((ticks & 1) ? 1 : -1) : 0), y: cam.y + (hudJolt > 6 && !soft ? 1 : 0) });
    }

    // every animated quantity runs on the tick count, never the wall clock
    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    for (const l of world.lights) {
      if (Math.abs(l.x - cx) > VIEW_W / 2 + l.radius || Math.abs(l.y - cy) > VIEW_H / 2 + l.radius) continue;
      lights.push({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + l.flicker * flick(time, l.phase * 40)) });
    }
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    // the ear: how near the fire and the water are, and how hard the air is moving
    const F = world.room.sockets.fire;
    audio.ambience({ fire: Math.max(0, 1 - Math.hypot(hx - F.x, hy - F.y) / 190) ** 1.2, river: Math.max(0.15, 1 - Math.max(0, hy - world.room.waterline) / 120), wind: gust });

    // the shake: trauma squared, in whole pixels, a new throw every tick, plus the push along the last blow
    const amp = soft ? 0 : trauma * trauma * FEEDBACK.shakePx, jit = (k) => ((hashInts(ticks, k) >>> 8) & 0xffff) / 32768 - 1;
    const shift = { x: Math.round(amp * jit(1) + kick.x), y: Math.round(amp * jit(2) + kick.y) };
    lastShift = shift;

    // The reticle, under the mouse while a person is playing. It is only drawn: the fight hears where
    // a click landed and never where the mouse is. Drawn where the shaken frame will show it, so it
    // stays on the pixel the hand is pointing at. The system's arrow is hidden while it is up.
    const at = !auto && o.hud !== false && !sim.result ? input.cursor(!loop.paused) : null;
    if (at) {
      reticleSprite ??= renderer.createSprite(reticleBuf());
      overlays.push({ sprite: reticleSprite, x: cam.x + at.x + shift.x - RETICLE.anchor, y: cam.y + at.y + shift.y - RETICLE.anchor });
    }
    if (arrowHidden !== !!at && o.canvas.style) { arrowHidden = !!at; o.canvas.style.cursor = at ? 'none' : ''; }

    renderer.render({
      cam, time, sprites, reflections, casters, lights, ambient, fill: FILL, overlays, shift,
      mist: { ...MIST, waterline: world.room.waterline },
      // struck: the whole picture dips for a breath. Crossing with the dog: it goes out, and stays out
      // ...and after a change of place it comes up out of black
      view, fade: Math.max(sim.phase === 'crossing' ? sim.fade / DESCENT.fade : sim.phase === 'won' ? 1 : hurtFlash > 0 && !soft ? 0.2 * (hurtFlash / 16) : 0, riseFade()), dither: o.dither,
          // the least light the hero and the creatures are drawn with (0: off). A look setting: provisional until judged blind.
      actorFloor: o.actorFloor ?? 0,
    });
  }

  // ---- the camp, drawn ------------------------------------------------------------------
  // As the Bardo's preview (the retired src/hub.js) drew it, and judged in it (D-52): the hero at its feet,
  // the camera keeping the traveller well below the middle of the frame, even light from nowhere.
  /**
   * The camera keeps the traveller well below the middle of the frame: more of the north, where the
   * light is, in view. Anywhere in the middle row (the hearth's terrace, the two beside it, the
   * bridges between) it looks no further north than the frame that was judged: above that hang the
   * undersides of the northern terraces, which nobody has painted. It moves on the tick, a few px
   * at a time up or down, so going north does not jump the picture. `snap`: go there at once (a
   * wake, a teleport).
   */
  function campFollow(snap = false) {
    const room = campWorld.room, top = player.y > CAMP.rowNorth ? CAMP.hearthTop : 0;
    const wantY = Math.max(0, Math.min(room.h - VIEW_H, Math.max(top, Math.round(player.y - 40 - VIEW_H / 2))));
    cam.x = Math.max(0, Math.min(room.w - VIEW_W, Math.round(player.x - VIEW_W / 2)));
    cam.y = snap ? wantY : cam.y + Math.max(-CAMP.pan, Math.min(CAMP.pan, wantY - cam.y));
  }
  /** draws the camp; returns how many lights were in view */
  function renderCamp() {
    const room = campWorld.room;
    const pose = player.pose(), key = pose.key;
    let hs = heroSprites.get(key); if (!hs) { hs = renderer.createSprite(pose.buf); heroSprites.set(key, hs); }
    const sprites = campProps.filter((s) => s.x < cam.x + VIEW_W + 48 && s.x + s.buf.w > cam.x - 48 && s.y < cam.y + VIEW_H + 48 && s.y + s.buf.h > cam.y - 48)
      .map((s) => (s.frameSprites ? { ...s, sprite: s.frameSprites[Math.floor(ticks / s.frameTicks + s.phase) % s.frameSprites.length] } : s.swayAmount ? { ...s, sway: s.swayAmount * 0.35 } : s));
    sprites.push({ sprite: shadeSprite, x: Math.round(player.x) - 4, y: Math.round(player.y) - 2, sortY: -1e6, flat: true });
    sprites.push({ sprite: hs, x: Math.round(player.x) - pose.anchor.x, y: Math.round(player.y) - pose.anchor.y, sortY: player.y, id: HERO_ID });
    sprites.sort((a, b) => a.sortY - b.sortY);
    // Motes of light, rising slowly out of the void and past the terrace: forty of them, each on a
    // path fixed by its number and the tick, so the same tick always draws the same frame.
    campMoteBuf ??= new PixelBuf(VIEW_W, VIEW_H);
    const mb = campMoteBuf, seed = runSeed;
    mb.color.fill(0); mb.data.fill(0); mb.aux.fill(0);
    for (let k = 0; k < 40; k++) {
      const life = 520 + (hashInts(seed, k, 1) % 360), t = (ticks + (hashInts(seed, k, 2) % life)) % life, u = t / life;
      const wx = (hashInts(seed, k, 3) % (room.w + 200)) - 100 + Math.sin((ticks + k * 97) * 0.011) * 9, wy = room.h + 40 - u * (room.h + 120) + (hashInts(seed, k, 4) % 300);
      const x = Math.round(wx - cam.x * 0.8 - (1 - 0.8) * 384), y = Math.round(((wy % (room.h + 120)) - 60) - cam.y * 0.8);
      if (x < 0 || y < 0 || x >= VIEW_W - 1 || y >= VIEW_H || u < 0.04 || u > 0.96) continue;
      const warm = hashInts(seed, k, 5) % 3 === 0;
      mb.put(x, y, { c: warm ? RAMPS.ember[6] : RAMPS.turq[6], h: 60, e: 1, n: [0, 0], m: 3 });
      if (hashInts(seed, k, 6) % 4 === 0) mb.put(x + 1, y, { c: warm ? RAMPS.ember[5] : RAMPS.turq[5], h: 60, e: 1, n: [0, 0], m: 3 });
    }
    if (!campMoteSprite) campMoteSprite = renderer.createSprite(mb); else campMoteSprite.update(mb);
    sprites.push({ sprite: campMoteSprite, x: cam.x, y: cam.y, flat: true, sortY: 2e6 });
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2, time = ticks * STEP;
    const lights = campWorld.lights.filter((l) => Math.abs(l.x - cx) <= VIEW_W / 2 + l.radius && Math.abs(l.y - cy) <= VIEW_H / 2 + l.radius)
      .map((l) => ({ ...l, intensity: l.intensity * (1 + l.flicker * Math.sin(time * 7.1 + l.phase * 40)) }));
    // the ear: how near the camp's fire is, and the same air as on the road; there is no water here
    const F = room.sockets.hearth;
    audio.ambience({ fire: Math.max(0, 1 - Math.hypot(player.x - F.x, player.y - F.y) / 190) ** 1.2, river: 0, wind: windAt(ticks) });
    lastShift = { x: 0, y: 0 };
    renderer.render({
      cam, time, sprites, lights, casters: [],
      // the far distance moves at half the camera's pace, the nearer pieces at three quarters of it
      backdrop: [{ sprite: skySprite, x: Math.round(cam.x * (1 - SKY_PACE)), y: Math.round(cam.y * (1 - SKY_PACE)) }, { sprite: farSprite, x: Math.round(cam.x * (1 - FAR_PACE)), y: Math.round(cam.y * (1 - FAR_PACE)) }],
      // the Bardo's light: even, from nowhere. No contact shade, no fall-off toward the frame's sides, no dark corners.
      ambient: [1, 1, 1], fill: { dir: [0, 0, 1], color: [0, 0, 0] }, fx: { ao: false, mist: false, glow: false }, edgeFade: 0, vignette: 0, groundLight: 0,
      // going down the stair the picture goes dark; after a change of place it comes up out of black
      view, fade: Math.max(camp.phase === 'walk' ? 0 : camp.fade / CAMP.fade, riseFade()),
    });
    return lights.length;
  }

  const loop = createLoop({ update, render });
  // pause lives outside the tick: a paused loop runs no ticks, so it must hear this directly
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      audio.unlock();                                              // browsers allow sound only after a gesture
      if (e.repeat) return;
      // the demo ends, and a fresh fight begins, at the first key that is not a browser shortcut
      if (demo && !e.metaKey && !e.ctrlKey && !e.altKey) endDemo();
      if (e.code === 'KeyP') game.pause(!loop.paused);
      if (e.code === 'KeyM') audio.setMuted(!audio.muted);
      if (e.code === 'KeyN') game.setMotion(motion === 'reduced' ? 'full' : 'reduced');
    });
    window.addEventListener('pointerdown', () => audio.unlock());
    // ...or at the first click on the picture. It ends as the button comes up, so that click is not yet a swing
    window.addEventListener('pointerup', (e) => { if (demo && e.target === o.canvas) endDemo(); });
    window.addEventListener('gamepadconnected', () => audio.unlock());
  }

  function endDemo() { demo = false; auto = null; attempt++; startFight(); status(true); input.discardPending(); }

  /** one line for the page to show; sent only when it changes */
  function status(force = false) {
    const wake = startMode === 'camp';
    const text = place === 'camp' ? (!camp ? '' : camp.phase !== 'walk' ? 'You go down.' : camp.near === 'keeper' ? 'The keeper of the fire nods' : camp.zone === 'stair' ? 'The stair goes down into the dark' : camp.zone === 'south' ? 'The light gives out here.  The stair goes on down' : WOKE[camp.woke])
      : !sim || o.calm ? '' : demo ? 'a demonstration  ·  click or press any key to play' : sim.result === 'dead' ? (over > 80 ? (wake ? 'You fell on the bank.  Click or J: wake' : 'You fell on the bank.  Click or J: rise') : 'You fell on the bank.')
      : sim.result === 'won' ? (over > 80 ? (wake ? 'You crossed with the dog.  Click or J: wake' : 'You crossed with the dog.  Click or J: descend again') : 'You crossed with the dog.')
        : sim.phase === 'crossing' ? 'You cross with the dog.'
          : sim.phase === 'quiet' ? (sim.dog.state === 'edge' && approaching(player, world.room.sockets.crossing) ? 'E: cross with the dog' : 'The bank is quiet.  The dog waits across the water')
            : sim.phase === 'arrive' ? 'A fire burns to the east'
              : sim.wave === 0 ? 'Something stirs under the ash' : `wave ${sim.wave} of ${WAVES.length}`;
    const key = `${state}|${text}|${motion}|${place}`;
    if (!force && key === statusKey) return;
    statusKey = key;
    o.onStatus?.({ seed: runSeed, state, text, motion, place });
  }

  const game = {
    get ready() { return state === 'play' && !!(place === 'camp' ? campWorld : world); },
    /** where the traveller is: 'camp' or 'road' */
    get place() { return place; },
    /** the camp's rules while the traveller is there (camp.js), else null */
    get camp() { return place === 'camp' ? camp : null; },
    get state() { return state; },
    get view() { return view; },
    views: VIEWS, fxNames: FX,
    loop, renderer, audio,
    get player() { return player; },
    get sim() { return sim; },
    get world() { return place === 'camp' ? campWorld : world; },
    get motion() { return motion; },
    /** 'reduced': no shake or kick, softer flashes, half-length holds. Remembered by the page. */
    setMotion(m) { motion = m === 'reduced' ? 'reduced' : 'full'; if (sim) sim.holds = motion === 'reduced' ? 0.5 : 1; status(); return motion; },

    async boot() {
      state = 'loading';
      if (startMode === 'camp') enterCamp('first', true); else enterRoom(runSeed);
      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
      // from the camp the road is baked now, behind its first frame, and not at the foot of the stair
      if (startMode === 'camp' && typeof setTimeout === 'function') setTimeout(bakeRoad, 0);
    },

    info() {
      const a = player.anim();
      if (place === 'camp') {
        return {
          state, runSeed, tick: ticks, view, place, room: campWorld.room.id,
          x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing,
          hero: { state: player.state, t: player.t, anim: a.anim, frame: a.frame },
          camp: { tick: camp.tick, phase: camp.phase, fade: camp.fade, woke: camp.woke, zone: camp.zone, near: camp.near, problems: [...campProblems] },
          fight: null, attempt, sound: { ready: audio.ready, muted: audio.muted },
          sprites: campWorld.sprites.length, lights: campWorld.lights.length,
          cam: { ...cam }, viewSize: { w: VIEW_W, h: VIEW_H },
          render: { ...renderer.stats }, fx: { ...renderer.fx },
        };
      }
      return {
        state, runSeed, tick: ticks, view, place, room: world?.room.id,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing,
        hero: { state: player.state, t: player.t, anim: a.anim, frame: a.frame, invulnerable: sim.heroInvulnerable(), cooldown: player.cooldown },
        fight: {
          attempt, tick: sim.tick, calls: sim.calls, phase: sim.phase, result: sim.result, wave: sim.wave, waves: WAVES.length, hp: sim.hp,
          cleared: sim.cleared, wokeAt: sim.wokeAt, crossedAt: sim.crossedAt, fade: sim.fade,
          enemies: sim.enemies.filter((e) => e.state !== 'dead').map((e) => ({ kind: e.kind, state: e.state, x: Math.round(e.x), y: Math.round(e.y), hp: e.hp })),
          threats: sim.tokens.held.size, hitstop: sim.hitstop, slow: sim.slow, stats: sim.stats, violations: sim.violations.length, firstViolation: sim.violations[0] ?? null,
        },
        feel: { trauma: Math.round(trauma * 1000) / 1000, kick: { ...kick }, motes: motes.length, bursts: bursts.length, motion },
        dog: { state: sim.dog.state, t: sim.dog.t, glance: sim.dog.glance, greeted: sim.dog.greeted, drawing: dogDrawing(sim.dog, ticks) }, sound: { ready: audio.ready, muted: audio.muted },
        sprites: world?.sprites.length ?? 0, lights: world?.lights.length ?? 0, embers: embers.length, bakeMs: Math.round(world?.ms ?? 0), toBake, creaturesToBake: creatureQueue ? creatureQueue.length : -1,
        cam: { ...cam }, viewSize: { w: VIEW_W, h: VIEW_H },
        render: { ...renderer.stats }, fx: { ...renderer.fx },
      };
    },
    /** for each living enemy: the share (0..1) of its drawing that props standing in front of it cover (tools) */
    foesHidden() {
      if (place === 'camp') return [];
      return sim.enemies.filter((e) => e.state !== 'dead').map((e) => {
        const size = CREATURE_SIZE[e.kind], [anim, frame, wall] = enemyDrawing(e), buf = creatureBuf(e.kind, anim, frame, e.facing, wall), x = Math.round(e.x) - size.ox, y = Math.round(e.y - e.z) - size.oy;
        const front = propSprites.filter((p) => p.sortY > e.y && p.x < x + buf.w && p.x + p.buf.w > x && p.y < y + buf.h && p.y + p.buf.h > y);
        let n = 0, hid = 0;
        for (let v = 0; v < buf.h; v++) for (let u = 0; u < buf.w; u++) { if (!buf.covered(u, v)) continue; n++; if (front.some((p) => p.buf.covered(x + u - Math.round(p.x), y + v - Math.round(p.y)))) hid++; }
        return { kind: e.kind, state: e.state, x: Math.round(e.x), y: Math.round(e.y), hidden: n ? Math.round((hid / n) * 100) / 100 : 0 };
      });
    },
    /** the one-shots played since the last call, as [tick, name] (tools) */
    heard() { return heard.splice(0); },
    /** pause and advance exactly n ticks */
    step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
    /** paused, a click is not heard at all; whatever key was pressed in the meantime is forgotten on the way out */
    pause(on = true) { if (!on && loop.paused) input.discardPending(); loop.pause(on); return loop.paused; },
    setView(v) { if (VIEWS.includes(v)) view = v; return view; },
    /**
     * PNG data URL of the current frame at internal resolution. `presented`: as the player sees
     * it, shake and kick included (films of the fight); without it, the frame as rendered (art
     * captures and audits, which must not move).
     */
    capture(v, presented = false) {
      const prev = view;
      if (v) view = v;
      render(1);   // the current tick, not an interpolation toward it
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
    /**
     * How many pixels of the frame as drawn, within r px of the hero's feet, are in a danger tone.
     * tools/seen-check.mjs uses it to prove a hit was drawn before it landed.
     */
    dangerNear(r = 9) {
      if (place === 'camp') return 0;
      render(1);
      const f = renderer.readFrame(), cx = Math.round(player.x - cam.x), cy = Math.round(player.y - cam.y); let n = 0;
      for (let y = Math.max(0, cy - r); y <= Math.min(f.h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(f.w - 1, cx + r); x++) {
        const i = (y * f.w + x) * 4, c = (f.rgba[i] << 16) | (f.rgba[i + 1] << 8) | f.rgba[i + 2];
        if (DANGER.includes(c)) n++;
      }
      return n;
    },
    /** put the hero (in the camp, the traveller) at a place, facing a way */
    teleport(x, y, facing) { player.place(x, y); if (facing !== undefined) player.facing = facing; if (place === 'road') snapCamera(); else campFollow(true); return game.info(); },
    /** hand the controls to a rule-made player ('skilled', 'attack', 'heavy', 'dash', 'random'), or back to the keys (null). The road only. */
    autoplay(name) { if (place === 'camp') return game.info(); auto = name === 'skilled' ? skilled : MASHERS[name] ?? null; autoMem = { seed: runSeed }; return !!auto; },
    /**
     * Set a scene by hand (tools and checks of what is seen): the hero at a place and facing, and
     * enemies put down in a given state, replacing whatever was there. `foes`: [kind, x, y, state].
     */
    stage(hero, foes = []) {
      if (place === 'camp') return game.info();
      player.place(hero.x, hero.y); if (hero.facing !== undefined) player.facing = hero.facing;
      sim.enemies.length = 0; sim.tokens.held.clear();
      for (const [kind, x, y, st] of foes) { const e = spawnEnemy(sim.nextId++, kind, x, y, createRng(hashInts(runSeed, sim.nextId))); e.state = st ?? 'idle'; e.t = 0; e.age = 999; e.px = x; e.py = y; sim.enemies.push(e); }
      deaths = []; decals = []; bursts = []; motes = []; flinch.clear(); snapCamera();
      return game.info();
    },
    /** begin the fight again from the top (tools) */
    restart() { if (place === 'camp') return game.info(); attempt++; startFight(); status(true); return game.info(); },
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

/** a drawing as a flat turquoise shape that glows: the dodge's afterimage */
function ghostOf(buf, tone, ramp = RAMPS.turq) {
  const g = new PixelBuf(buf.w, buf.h), c = ramp[tone];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y)) continue;
    // keep the body, drop the outline: a ghost has no line
    let inner = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (buf.covered(x + dx, y + dy)) inner++;
    if (inner === 4) g.put(x, y, { c, h: buf.heightAt(x, y), e: 0.5, n: [0, 0] });
  }
  return g;
}

/** the pixels of each hero drawing, listed once, for asking how much of it something covers */
const heroPixels = new Map();
/** the share (0..1) of the hero's drawing covered by props standing in front of it */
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

/** a pale line round a drawing, one pixel outside it: an enemy that can be hit freely right now */
function outlineOf(buf) {
  const g = new PixelBuf(buf.w, buf.h), c = RAMPS.bone[5];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (buf.covered(x, y)) continue;
    if (buf.covered(x + 1, y) || buf.covered(x - 1, y) || buf.covered(x, y + 1) || buf.covered(x, y - 1)) g.put(x, y, { c, h: 6, e: 0.45, n: [0, 0] });
  }
  return g;
}

/** a body breaking up: its shape in ash tones, eaten away in clusters, more of it gone at each step */
function ashOf(buf, step) {
  const g = new PixelBuf(buf.w, buf.h), c = [RAMPS.ash[4], RAMPS.ash[3], RAMPS.ash[2]][step];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y) || (hashInts(x >> 1, y >> 1, 77) & 255) < step * 85) continue;   // it goes two pixels at a time, never one
    g.put(x, y, { c, h: buf.heightAt(x, y) * (1 - step * 0.3), e: 0.12, n: [0, 0] });
  }
  return g;
}

/** the air off the river, 0..1: mostly still, with a gust that builds and dies every few seconds (on the tick) */
function windAt(t) { const s = t / 60; return Math.max(0, Math.sin(s * 0.9) * 0.6 + Math.sin(s * 0.37 + 1.3) * 0.55 - 0.25) ** 1.4; }
const dist2 = (l, x, y) => (l.x - x) ** 2 + (l.y - y) ** 2;
/** smooth flicker in -1..1 */
function flick(t, phase) {
  return Math.sin(t * 7.1 + phase * 3.7) * 0.5 + Math.sin(t * 13.3 + phase * 1.9) * 0.3 + Math.sin(t * 2.3 + phase) * 0.2;
}
