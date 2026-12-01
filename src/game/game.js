// Ties the pieces together: builds the room, runs the hero, and draws. Exposes window.__game
// so tools and bots can step, capture and drive input deterministically. The simulation is
// the same fixed 60 Hz loop whether a person or a script is playing.

import { createRenderer, VIEWS, FX } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { createAudio } from '../engine/audio.js';
import { PixelBuf } from '../engine/pixelbuf.js';
import { createRng, hashInts } from '../engine/rng.js';
import { RAMPS } from '../engine/palette.js';
import { buildRoom } from '../world/room.js';
import { bakeRoom } from '../world/bake.js';
import { bakeArt, getArt } from '../art/registry.js';
import { ANIMS } from '../art/pieces/hero/wayfarer.js';
import { createPlayer, facingVec } from './player.js';
import { BUFFER, VERBS } from './tuning.js';

/**
 * The room's light, besides its fires. Mictlan is "the place with no smoke hole", so there is
 * no sky: a low, cold ambient so the dark still has shape, and a faint cool fill from the
 * north so forms turn. Look settings: each stays provisional until a blind A/B is recorded
 * in docs/DECISIONS.md.
 */
const AMBIENT = [0.3, 0.35, 0.5];
const FILL = { dir: [-0.35, -0.55, 0.76], color: [0.1, 0.16, 0.24] };
const MIST = { amount: 0.3, top: 9, color: [0.42, 0.52, 0.6] };
/** shadow id of the hero: its own footprint never shadows it */
const HERO_ID = 255;
const GHOST_EVERY = 3, GHOST_LIFE = 11;

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, scale?: number, res?: { w: number, h: number },
 *   lightGain?: number, lightRadius?: number, ambient?: number[], dither?: number, fx?: Record<string, boolean>, mute?: boolean,
 *   onStatus?: (s: { seed: number, state: string }) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale, w: o.res?.w, h: o.res?.h, fx: o.fx });
  const VIEW_W = renderer.VIEW_W, VIEW_H = renderer.VIEW_H;
  const input = createInput();
  // sound is output only: nothing in the simulation ever reads it
  const audio = createAudio({ seed: o.seed, muted: !!o.mute });
  const player = createPlayer();
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1;
  const ambient = o.ambient ?? AMBIENT;

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  let state = 'loading', ticks = 0;
  /** @type {ReturnType<typeof bakeRoom> | null} */ let world = null;
  let propSprites = [];
  /** renderer sprites, made once per drawing and kept */
  const spriteCache = new Map();
  const sprite = (key, make) => { let s = spriteCache.get(key); if (!s) { s = renderer.createSprite(make()); spriteCache.set(key, s); } return s; };
  /** dodge afterimages: where the hero was, and which drawing */
  let ghosts = [];
  let toBake = 1;
  /** the dog on the far bank: waits, and rises and comes to the water when you reach the landing */
  let dog = { state: 'wait', t: 0, ox: 0, oy: 0, greeted: false, away: 0 };
  let lastStepFrame = -1;
  // embers: light only, so they have their own random stream and never touch the simulation's
  let embers = [], emberRng = createRng(1);
  const fxBuf = new PixelBuf(VIEW_W, VIEW_H);
  let fxSprite = null;

  function enterRoom(seed) {
    world = bakeRoom(buildRoom(seed));
    renderer.disposeSprites(); spriteCache.clear(); fxSprite = null;
    renderer.setLayer(world.layer);
    renderer.setOccluders(world.occ);
    propSprites = world.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf), frameSprites: s.frames?.map((f) => renderer.createSprite(f)) }));
    for (const s of propSprites) if (s.art === 'mictlan.dog') s.dogSprites = [0, 1, 2, 3, 4].map((pose) => renderer.createSprite(bakeArt('mictlan.dog', { pose }, 1)));
    const st = world.room.sockets.entrance;
    player.place(st.x, st.y);
    player.facing = 2;
    ghosts = []; embers = []; emberRng = createRng(hashInts(seed, 0xe3be));
    dog = { state: 'wait', t: 0, ox: 0, oy: 0, greeted: false, away: 0 };
    snapCamera();
    state = 'play';
    status();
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

  // ---- simulation ------------------------------------------------------------------
  const solidAt = (x, y) => !world || x < 0 || y < 0 || x >= world.room.w || y >= world.room.h || world.room.solid[y * world.room.w + x] === 1;

  function update(dt) {
    ticks++;
    input.update();
    if (input.pressed('view')) view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    if (state !== 'play' || !world) return;
    player.update(dt, {
      axis: input.axis(),
      attack: input.buffered('attack', BUFFER.attack), dodge: input.buffered('dodge', BUFFER.dodge),
      consume: (a) => input.consume(a),
    }, solidAt);

    // what the hero just did, for the ear
    const v = player.verb;
    if (v && player.t === 1 && player.state === 'dodge') audio.play('dodge', { pan: panOf(player.x) });
    if (v && player.t === v.startup + 1 && player.state.startsWith('light')) audio.play(`swing${player.state.slice(5)}`, { pan: panOf(player.x) });
    if (player.state === 'run') {
      const f = player.anim().frame;
      if ((f === 0 || f === 4) && f !== lastStepFrame) audio.play('step', { gain: 0.8, pan: panOf(player.x), wet: Math.max(0, 1 - (player.y - world.room.shore[Math.max(0, Math.min(world.room.w - 1, Math.round(player.x)))]) / 26) });
      lastStepFrame = f;
    } else lastStepFrame = -1;

    // the dog: it has been waiting for exactly this
    const C = world.room.sockets.crossing, near = Math.hypot(player.x - C.x, player.y - (C.y + 12)) < 34;
    dog.t++;
    if (dog.state === 'wait' && near) { dog.state = 'rise'; dog.t = 0; audio.play('dogStir', { pan: 0.3 }); if (!dog.greeted) { dog.greeted = true; audio.play('arrive'); } }
    else if (dog.state === 'rise' && dog.t >= 22) { dog.state = 'come'; dog.t = 0; }
    else if (dog.state === 'come') { const k = Math.min(1, dog.t / 40); dog.ox = Math.round(12 * k); dog.oy = Math.round(4 * k); if (k >= 1) { dog.state = 'edge'; dog.t = 0; } }
    else if (dog.state === 'edge') { dog.away = near || Math.hypot(player.x - C.x, player.y - C.y) < 110 ? 0 : dog.away + 1; if (dog.away > 300) { dog.state = 'back'; dog.t = 0; } }
    else if (dog.state === 'back') { const k = 1 - Math.min(1, dog.t / 40); dog.ox = Math.round(12 * k); dog.oy = Math.round(4 * k); if (k <= 0) { dog.state = 'wait'; dog.t = 0; dog.away = 0; } }

    // afterimages while the dodge travels
    if (player.state === 'dodge' && player.t <= VERBS.dodge.startup + VERBS.dodge.active && player.t % GHOST_EVERY === 0) {
      const a = player.anim();
      ghosts.push({ x: player.x, y: player.y, ...a, age: 0 });
    }
    ghosts = ghosts.filter((g) => ++g.age < GHOST_LIFE);

    // embers rise off every fire and drift with the air off the river
    for (const l of world.lights) {
      if (!l.embers || emberRng.float() > l.embers) continue;
      embers.push({ x: l.x + emberRng.range(-5, 5), y: l.y + emberRng.range(-2, 2), z: l.z * 0.5 + emberRng.range(0, 6), vx: emberRng.range(-3, 9), vz: emberRng.range(16, 34), life: 0, max: emberRng.int(40, 110), wob: emberRng.range(0, 6.28) });
    }
    for (const e of embers) { e.life++; e.x += (e.vx + Math.sin(e.life * 0.13 + e.wob) * 6) * dt; e.z += e.vz * dt; e.vz *= 0.992; }
    embers = embers.filter((e) => e.life < e.max);
  }

  // ---- drawing -------------------------------------------------------------------
  function render(alpha) {
    if (!world) return;
    if (toBake > 0 && !loop.paused) toBake = player.prebake(ANIMS, 4);   // fill the drawing cache between frames
    const t = cameraTarget(alpha); cam.x = t.x; cam.y = t.y;
    const pose = player.pose();
    const hx = player.px + (player.x - player.px) * alpha, hy = player.py + (player.y - player.py) * alpha;
    const hero = { sprite: sprite(`hero:${pose.key}`, () => pose.buf), buf: pose.buf, x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y, sortY: hy, id: HERO_ID };
    const casters = [{ x: Math.round(hx), y: Math.round(hy) - 1, rx: 4.5, ry: 2.4, h: 19, id: HERO_ID }];
    const extra = [hero];

    for (const g of ghosts) {
      const tone = g.age < 4 ? 4 : g.age < 8 ? 3 : 2, key = `ghost:${g.anim}:${g.frame}:${g.facing}:${tone}`;
      extra.push({ sprite: sprite(key, () => ghostOf(bakeArt(player.art, g, 1), tone)), x: Math.round(g.x) - pose.anchor.x, y: Math.round(g.y) - pose.anchor.y, sortY: g.y - 0.5 });
    }
    const lights = [];
    if (player.smear) {
      const s = player.smear, frame = s.t < s.active ? 0 : 1, key = `slash:${s.verb}:${frame}:${s.facing}`, a = getArt('hero.slash').anchor;
      const d = facingVec(s.facing);
      extra.push({ sprite: sprite(key, () => bakeArt('hero.slash', { anim: s.verb, frame, facing: s.facing }, 1)), x: Math.round(hx) - a.x, y: Math.round(hy) - a.y, sortY: hy + (d.y >= 0 ? 0.5 : -0.5) });
      lights.push({ x: hx + d.x * 12, y: hy + d.y * 12, z: 12, radius: 58, color: 0xbff5e6, intensity: 1.3 * (1 - s.t / s.ticks), flicker: 0 });
    }

    const margin = 48;
    const onScreen = (s) => s.x < cam.x + VIEW_W + margin && s.x + s.buf.w > cam.x - margin && s.y < cam.y + VIEW_H + margin && s.y + s.buf.h > cam.y - margin;
    const gust = windAt(ticks);
    const reflections = [];
    const sprites = propSprites.filter(onScreen).map((s) => {
      let d = s;
      if (s.art === 'mictlan.dog') {
        d = { ...s, sprite: s.dogSprites[dogDrawing(dog, ticks)], x: s.x + dog.ox, y: s.y + dog.oy };
        casters.push({ x: s.px + dog.ox, y: s.py + dog.oy - 1, rx: 7, ry: 2, h: 10, id: 250 }); d.id = 250;
      } else if (s.frameSprites) d = { ...s, sprite: s.frameSprites[Math.floor(ticks / s.frameTicks + s.phase) % s.frameSprites.length] };
      else if (s.swayAmount) d = { ...s, sway: s.swayAmount * (0.25 + gust * 0.9) };
      // whatever stands on the far bank shows again, upside down, in the water under it
      if (s.mirror !== undefined) reflections.push({ sprite: d.sprite, x: d.x, y: Math.round(2 * s.mirror - d.y - s.buf.h + 1) });
      return d;
    }).concat(extra).sort((a, b) => a.sortY - b.sortY);

    // embers: drawn into one screen-sized layer on top
    if (embers.length || fxSprite) {
      fxBuf.color.fill(0); fxBuf.data.fill(0); fxBuf.aux.fill(0);
      for (const e of embers) {
        const k = e.life / e.max, x = Math.round(e.x - cam.x), y = Math.round(e.y - e.z - cam.y);
        if (x < 0 || y < 0 || x >= VIEW_W || y >= VIEW_H) continue;
        fxBuf.put(x, y, { c: RAMPS.ember[k < 0.3 ? 6 : k < 0.65 ? 5 : 3], h: Math.min(255, e.z), e: 1, n: [0, 0] });
      }
      if (!fxSprite) fxSprite = renderer.createSprite(fxBuf); else fxSprite.update(fxBuf);
      sprites.push({ sprite: fxSprite, x: cam.x, y: cam.y });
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

    renderer.render({
      cam, time, sprites, reflections, casters, lights, ambient, fill: FILL,
      mist: { ...MIST, waterline: world.room.waterline },
      view, fade: 0, dither: o.dither,
    });
  }

  const loop = createLoop({ update, render });
  // pause lives outside the tick: a paused loop runs no ticks, so it must hear this directly
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      audio.unlock();                                              // browsers allow sound only after a gesture
      if (e.code === 'KeyP' && !e.repeat) loop.pause(!loop.paused);
      if (e.code === 'KeyM' && !e.repeat) audio.setMuted(!audio.muted);
    });
    window.addEventListener('pointerdown', () => audio.unlock());
  }
  const panOf = (x) => Math.max(-1, Math.min(1, (x - cam.x - VIEW_W / 2) / (VIEW_W / 2))) * 0.6;

  function status() { o.onStatus?.({ seed: runSeed, state }); }

  const game = {
    get ready() { return state === 'play' && !!world; },
    get state() { return state; },
    get view() { return view; },
    views: VIEWS, fxNames: FX,
    loop, renderer, player, audio,
    get world() { return world; },

    async boot() {
      state = 'loading';
      enterRoom(runSeed);
      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
    },

    info() {
      const a = player.anim();
      return {
        state, runSeed, tick: ticks, view, room: world?.room.id,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing,
        hero: { state: player.state, t: player.t, anim: a.anim, frame: a.frame, invulnerable: player.invulnerable },
        dog: { state: dog.state, t: dog.t }, sound: { ready: audio.ready, muted: audio.muted },
        sprites: world?.sprites.length ?? 0, lights: world?.lights.length ?? 0, embers: embers.length, bakeMs: Math.round(world?.ms ?? 0), toBake,
        cam: { ...cam }, viewSize: { w: VIEW_W, h: VIEW_H },
        render: { ...renderer.stats }, fx: { ...renderer.fx },
      };
    },
    /** pause and advance exactly n ticks */
    step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
    pause(on = true) { loop.pause(on); return loop.paused; },
    setView(v) { if (VIEWS.includes(v)) view = v; return view; },
    /** PNG data URL of the current frame at internal resolution */
    capture(v) {
      const prev = view;
      if (v) view = v;
      render(1);   // the current tick, not an interpolation toward it
      view = prev;
      const f = renderer.readFrame();
      const c = document.createElement('canvas');
      c.width = f.w; c.height = f.h;
      c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.rgba.buffer), f.w, f.h), 0, 0);
      return c.toDataURL('image/png');
    },
    teleport(x, y, facing) { player.place(x, y); if (facing !== undefined) player.facing = facing; snapCamera(); return game.info(); },
    input: {
      hold: (a, t) => input.script.hold(a, t), release: (a) => input.script.release(a),
      tap: (a, t) => input.script.tap(a, t), releaseAll: () => input.script.releaseAll(),
    },
  };
  return game;
}

/** a drawing as a flat turquoise shape that glows: the dodge's afterimage */
function ghostOf(buf, tone) {
  const g = new PixelBuf(buf.w, buf.h), c = RAMPS.turq[tone];
  for (let y = 0; y < buf.h; y++) for (let x = 0; x < buf.w; x++) {
    if (!buf.covered(x, y)) continue;
    // keep the body, drop the outline: a ghost has no line
    let inner = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (buf.covered(x + dx, y + dy)) inner++;
    if (inner === 4) g.put(x, y, { c, h: buf.heightAt(x, y), e: 0.5, n: [0, 0] });
  }
  return g;
}

/** which drawing of the dog: sitting and watching (an ear turns, a blink), or up on its feet with its tail going */
function dogDrawing(dog, t) {
  if (dog.state === 'wait') { const k = t % 430; return k >= 200 && k < 207 ? 2 : k >= 318 && k < 344 ? 1 : 0; }
  if (dog.state === 'rise') return dog.t < 9 ? 1 : 3;
  return 3 + (Math.floor(t / (dog.state === 'edge' ? 12 : 6)) % 2);
}
/** the air off the river, 0..1: mostly still, with a gust that builds and dies every few seconds (on the tick) */
function windAt(t) { const s = t / 60; return Math.max(0, Math.sin(s * 0.9) * 0.6 + Math.sin(s * 0.37 + 1.3) * 0.55 - 0.25) ** 1.4; }
const dist2 = (l, x, y) => (l.x - x) ** 2 + (l.y - y) ** 2;
/** smooth flicker in -1..1 */
function flick(t, phase) {
  return Math.sin(t * 7.1 + phase * 3.7) * 0.5 + Math.sin(t * 13.3 + phase * 1.9) * 0.3 + Math.sin(t * 2.3 + phase) * 0.2;
}
