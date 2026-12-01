// A preview of the Bardo, for looking at its art before it is part of the game: the real
// renderer, the real bake, the hero standing where a traveller will wake, and a camera you can
// walk. It is not the game (no fight, no save, no residents yet) and it goes when the hub is
// wired into src/game/game.js. It answers to window.__game the way the game does, so
// tools/capture.mjs --html hub.html steps it and reads its frames.

import { createRenderer, VIEWS } from './engine/renderer.js';
import { createInput } from './engine/input.js';
import { createLoop, STEP } from './engine/loop.js';
import { PixelBuf } from './engine/pixelbuf.js';
import { RAMPS } from './engine/palette.js';
import { hashInts } from './engine/rng.js';
import { buildBardo, validateBardo } from './world/bardo.js';
import { bakeRoom } from './world/bake.js';
import { bakeArt, getArt } from './art/index.js';
import { paintSky, paintFar, SKY_PACE, FAR_PACE } from './art/pieces/bardo/terrain.js';
import { createPlayer } from './game/player.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => { const v = Number(q.get(k)); return q.get(k) !== null && Number.isFinite(v) ? v : d; };
const seed = num('seed', 7), home = (q.get('home') ?? '').split(',').filter(Boolean);
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('game'));
const renderer = createRenderer(canvas, {}), VIEW_W = renderer.VIEW_W, VIEW_H = renderer.VIEW_H;
renderer.setPlace('bardo');
const input = createInput(window);
const room = buildBardo(seed, { home }), world = bakeRoom(room);
renderer.setLayer(world.layer); renderer.setOccluders(world.occ);
const props = world.sprites.map((s) => ({ ...s, sprite: renderer.createSprite(s.buf), frameSprites: s.frames?.map((f) => renderer.createSprite(f)) }));
const sky = renderer.createSprite(paintSky(room.noiseSeed)), far = renderer.createSprite(paintFar(room.noiseSeed));
const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
const player = createPlayer();
player.place(num('x', room.sockets.entrance.x), num('y', room.sockets.entrance.y)); player.facing = num('facing', 0);
// in the waiting place the sword is put away (the hero's own drawing without it; ?sword=1 shows it)
player.bare = q.get('sword') !== '1';
const heroSprites = new Map();
// the traveller's shade on the stone: one flat shape, as everything else here has
const shade = (() => { const b = new PixelBuf(12, 5); b.ellipse(6, 2.5, 5.5, 2.2, () => ({ c: RAMPS.dusk[0], h: 0, n: [0, 0] })); return renderer.createSprite(b); })();
const moteBuf = new PixelBuf(VIEW_W, VIEW_H); let moteSprite = null;
let ticks = 0, view = VIEWS.includes(q.get('view') ?? '') ? q.get('view') : 'final';
const cam = { x: 0, y: 0 };
// The camera keeps the traveller well below the middle of the frame. More of the north, where the
// light is, is in view, and less of the south, where it gives out: you walk down into what you cannot see far into.
const follow = () => {
  cam.x = Math.max(0, Math.min(room.w - VIEW_W, Math.round(player.x - VIEW_W / 2)));
  cam.y = Math.max(0, Math.min(room.h - VIEW_H, Math.round(player.y - 40 - VIEW_H / 2)));
};

function update() {
  ticks++;
  input.update();
  player.update(STEP, { axis: input.axis(), attack: false, heavy: false, dodge: input.pressed('dodge'), aim: null, aimGap: null, consume: () => {} }, solidAt);
}
function render() {
  follow();
  const pose = player.pose(), key = pose.key;
  let hs = heroSprites.get(key); if (!hs) { hs = renderer.createSprite(pose.buf); heroSprites.set(key, hs); }
  const sprites = props.filter((s) => s.x < cam.x + VIEW_W + 48 && s.x + s.buf.w > cam.x - 48 && s.y < cam.y + VIEW_H + 48 && s.y + s.buf.h > cam.y - 48)
    .map((s) => (s.frameSprites ? { ...s, sprite: s.frameSprites[Math.floor(ticks / s.frameTicks + s.phase) % s.frameSprites.length] } : s.swayAmount ? { ...s, sway: s.swayAmount * 0.35 } : s));
  if (q.get('hero') !== '0') {
    sprites.push({ sprite: shade, x: Math.round(player.x) - 4, y: Math.round(player.y) - 2, sortY: -1e6, flat: true });
    sprites.push({ sprite: hs, x: Math.round(player.x) - pose.anchor.x, y: Math.round(player.y) - pose.anchor.y, sortY: player.y, id: 255 });
  }
  sprites.sort((a, b) => a.sortY - b.sortY);
  // Motes of light, rising slowly out of the void and past the terrace: forty of them, each on a
  // path fixed by its number and the tick, so the same tick always draws the same frame.
  moteBuf.color.fill(0); moteBuf.data.fill(0); moteBuf.aux.fill(0);
  for (let k = 0; k < 40; k++) {
    const life = 520 + (hashInts(seed, k, 1) % 360), t = (ticks + (hashInts(seed, k, 2) % life)) % life, u = t / life;
    const wx = (hashInts(seed, k, 3) % (room.w + 200)) - 100 + Math.sin((ticks + k * 97) * 0.011) * 9, wy = room.h + 40 - u * (room.h + 120) + (hashInts(seed, k, 4) % 300);
    const x = Math.round(wx - cam.x * 0.8 - (1 - 0.8) * 384), y = Math.round(((wy % (room.h + 120)) - 60) - cam.y * 0.8);
    if (x < 0 || y < 0 || x >= VIEW_W - 1 || y >= VIEW_H || u < 0.04 || u > 0.96) continue;
    const warm = hashInts(seed, k, 5) % 3 === 0;
    moteBuf.put(x, y, { c: warm ? RAMPS.ember[6] : RAMPS.turq[6], h: 60, e: 1, n: [0, 0], m: 3 });
    if (hashInts(seed, k, 6) % 4 === 0) moteBuf.put(x + 1, y, { c: warm ? RAMPS.ember[5] : RAMPS.turq[5], h: 60, e: 1, n: [0, 0], m: 3 });
  }
  if (!moteSprite) moteSprite = renderer.createSprite(moteBuf); else moteSprite.update(moteBuf);
  if (q.get('motes') !== '0') sprites.push({ sprite: moteSprite, x: cam.x, y: cam.y, flat: true, sortY: 2e6 });
  const cx = cam.x + VIEW_W / 2, cy = cam.y + VIEW_H / 2, time = ticks * STEP;
  const lights = world.lights.filter((l) => Math.abs(l.x - cx) <= VIEW_W / 2 + l.radius && Math.abs(l.y - cy) <= VIEW_H / 2 + l.radius)
    .map((l) => ({ ...l, intensity: l.intensity * (1 + l.flicker * Math.sin(time * 7.1 + l.phase * 40)) }));
  renderer.render({
    cam, time, sprites, lights, casters: [],
    // the far distance moves at half the camera's pace, the nearer pieces at three quarters of it
    backdrop: [{ sprite: sky, x: Math.round(cam.x * (1 - SKY_PACE)), y: Math.round(cam.y * (1 - SKY_PACE)) }, { sprite: far, x: Math.round(cam.x * (1 - FAR_PACE)), y: Math.round(cam.y * (1 - FAR_PACE)) }],
    // the Bardo's light: even, from nowhere. No contact shade, no fall-off toward the frame's sides, no dark corners.
    ambient: [1, 1, 1], fill: { dir: [0, 0, 1], color: [0, 0, 0] }, fx: { ao: false, mist: false, glow: false }, edgeFade: 0, vignette: 0, groundLight: 0,
    view,
  });
  return lights.length;
}
const loop = createLoop({ update, render });
window.addEventListener('keydown', (e) => { if (e.code === 'KeyV') view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length]; });

/** the handle tools use (a small part of the game's own) */
const game = {
  ready: true, loop, renderer,
  info: () => ({ place: room.id, seed, tick: ticks, x: player.x, y: player.y, cam: { ...cam }, viewSize: { w: VIEW_W, h: VIEW_H }, lightsInView: render(), sprites: props.length, problems: validateBardo(room), render: { ...renderer.stats } }),
  step(n = 1) { if (!loop.paused) loop.pause(true); loop.step(n); return game.info(); },
  pause(on = true) { loop.pause(on); return loop.paused; },
  teleport(x, y, facing) { player.place(x, y); if (facing !== undefined) player.facing = facing; return game.info(); },
  capture(v) {
    const prev = view; if (v) view = v; render(); view = prev;
    const f = renderer.readFrame(), c = document.createElement('canvas'); c.width = f.w; c.height = f.h;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(f.rgba.buffer), f.w, f.h), 0, 0);
    return c.toDataURL('image/png');
  },
  input: { hold: (a, t) => input.script.hold(a, t), release: (a) => input.script.release(a), tap: (a, t) => input.script.tap(a, t), releaseAll: () => input.script.releaseAll() },
};
/** @type {any} */ (window).__game = game;
if (q.get('paused') === '1') loop.pause(true);
loop.start();
render();
