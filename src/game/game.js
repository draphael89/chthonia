// Ties the pieces together: builds the room, moves the player, and draws. Exposes
// window.__game so tools and bots can step, capture and drive input deterministically.
// The simulation is the same fixed 60 Hz loop whether a person or a script is playing.

import { createRenderer, VIEWS, FX } from '../engine/renderer.js';
import { createInput } from '../engine/input.js';
import { createLoop, STEP } from '../engine/loop.js';
import { buildRoom } from '../world/room.js';
import { bakeRoom } from '../world/bake.js';
import { createPlayer } from './player.js';

/**
 * The room's light, besides its fires. Mictlan is "the place with no smoke hole", so there is
 * no sky: a low, cold ambient so the dark still has shape, and a faint cool fill from the
 * north so forms turn. Look settings: each stays provisional until a blind A/B is recorded.
 */
const AMBIENT = [0.2, 0.235, 0.36];
const FILL = { dir: [-0.35, -0.55, 0.76], color: [0.1, 0.16, 0.24] };
const MIST = { amount: 0.55, top: 9, color: [0.42, 0.52, 0.6] };

/**
 * @param {{ canvas: HTMLCanvasElement, seed: number, view?: string, paused?: boolean, scale?: number, res?: { w: number, h: number },
 *   lightGain?: number, lightRadius?: number, ambient?: number[], dither?: number, fx?: Record<string, boolean>,
 *   onStatus?: (s: { seed: number, state: string }) => void }} o
 */
export function createGame(o) {
  const renderer = createRenderer(o.canvas, { scale: o.scale, w: o.res?.w, h: o.res?.h, fx: o.fx });
  const VIEW_W = renderer.VIEW_W, VIEW_H = renderer.VIEW_H;
  const input = createInput();
  const player = createPlayer();
  const runSeed = o.seed >>> 0;
  const lightGain = o.lightGain ?? 1, radiusGain = o.lightRadius ?? 1;
  const ambient = o.ambient ?? AMBIENT;

  let view = VIEWS.includes(o.view ?? '') ? o.view : 'final';
  let state = 'loading', ticks = 0;
  /** @type {ReturnType<typeof bakeRoom> | null} */ let world = null;
  let propSprites = [], heroSprite = null, heroKey = '';

  function enterRoom(seed) {
    world = bakeRoom(buildRoom(seed));
    renderer.disposeSprites();
    renderer.setLayer(world.layer);
    renderer.setOccluders(world.occ);
    propSprites = world.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf) }));
    heroSprite = null; heroKey = '';
    const st = world.room.sockets.entrance;
    player.place(st.x, st.y);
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
      y: Math.max(0, Math.min(H - VIEW_H, Math.round(y - 14 - VIEW_H / 2))),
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
    player.update(dt, input.axis(), solidAt);
  }

  // ---- drawing -------------------------------------------------------------------
  function render(alpha) {
    if (!world) return;
    const t = cameraTarget(alpha); cam.x = t.x; cam.y = t.y;
    const pose = player.pose();
    if (!heroSprite) heroSprite = renderer.createSprite(pose.buf);
    else if (pose.key !== heroKey) heroSprite.update(pose.buf);
    heroKey = pose.key;
    const hx = player.px + (player.x - player.px) * alpha, hy = player.py + (player.y - player.py) * alpha;
    const hero = { sprite: heroSprite, x: Math.round(hx) - pose.anchor.x, y: Math.round(hy) - pose.anchor.y, sortY: hy, id: HERO_ID };
    const casters = [{ x: Math.round(hx), y: Math.round(hy) - 1, rx: 4.5, ry: 2.6, h: 20, id: HERO_ID }];

    const margin = 48;
    const onScreen = (s) => s.x < cam.x + VIEW_W + margin && s.x + s.buf.w > cam.x - margin && s.y < cam.y + VIEW_H + margin && s.y + s.buf.h > cam.y - margin;
    const sprites = propSprites.filter(onScreen).concat([hero]).sort((a, b) => a.sortY - b.sortY);

    // every animated quantity runs on the tick count, never the wall clock
    const time = ticks * STEP;
    const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2;
    const lights = world.lights
      .filter((l) => Math.abs(l.x - cx) < VIEW_W / 2 + l.radius && Math.abs(l.y - cy) < VIEW_H / 2 + l.radius)
      .map((l) => ({ ...l, radius: l.radius * radiusGain, intensity: l.intensity * lightGain * (1 + l.flicker * flick(time, l.phase * 40)) }));
    const own = player.light(alpha);
    if (own) lights.unshift({ ...own, intensity: own.intensity * lightGain });
    lights.sort((a, b) => dist2(a, cx, cy) - dist2(b, cx, cy));

    renderer.render({
      cam, time, sprites, casters, lights, ambient, fill: FILL,
      mist: { ...MIST, waterline: world.room.waterline },
      view, fade: 0, dither: o.dither,
    });
  }

  const loop = createLoop({ update, render });
  // pause lives outside the tick: a paused loop runs no ticks, so it must hear this directly
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (e.code === 'KeyP' && !e.repeat) loop.pause(!loop.paused); });

  function status() { o.onStatus?.({ seed: runSeed, state }); }

  const game = {
    get ready() { return state === 'play' && !!world; },
    get state() { return state; },
    get view() { return view; },
    views: VIEWS, fxNames: FX,
    loop, renderer, player,
    get world() { return world; },

    async boot() {
      state = 'loading';
      enterRoom(runSeed);
      if (o.paused) loop.pause(true);
      loop.start();
      render(1);
    },

    info() {
      return {
        state, runSeed, tick: ticks, view, room: world?.room.id,
        x: Math.round(player.x * 100) / 100, y: Math.round(player.y * 100) / 100, facing: player.facing, frame: player.frame,
        sprites: world?.sprites.length ?? 0, lights: world?.lights.length ?? 0, bakeMs: Math.round(world?.ms ?? 0),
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
    teleport(x, y) { player.place(x, y); snapCamera(); return game.info(); },
    input: {
      hold: (a, t) => input.script.hold(a, t), release: (a) => input.script.release(a),
      tap: (a, t) => input.script.tap(a, t), releaseAll: () => input.script.releaseAll(),
    },
  };
  return game;
}

/** shadow id of the hero: its own footprint never shadows it */
const HERO_ID = 255;
const dist2 = (l, x, y) => (l.x - x) ** 2 + (l.y - y) ** 2;
/** smooth flicker in -1..1 */
function flick(t, phase) {
  return Math.sin(t * 7.1 + phase * 3.7) * 0.5 + Math.sin(t * 13.3 + phase * 1.9) * 0.3 + Math.sin(t * 2.3 + phase) * 0.2;
}
