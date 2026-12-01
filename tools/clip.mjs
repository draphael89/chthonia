// A film of the game, stepped not recorded: every frame is the simulation at an exact tick, so
// the same seed and the same options give the same film. By default a rule-made player holds
// the controls (the skilled bot), so the film is a real fight.
//
//   node tools/clip.mjs [--seed 7] [--from 0] [--ticks 600] [--every 1] [--autoplay skilled|attack|heavy|dash|random|none]
//                       [--eval JS] [--query k=v&k=v] [--out out/clips] [--name clip] [--slow 1] [--scale 3] [--strip N]
//                       [--sound]
//
// --sound    the film carries the game's own sound. The frames are stepped, so the sound is too: the
//            game's audio graph is built on an offline context that is rendered one tick at a time,
//            held at each tick boundary while the game takes that tick, so a sound started on tick k
//            begins (k - 1) / 60 s into the track, the instant frame k appears. Also writes
//            <name>.wav and <name>-heard.json (every one-shot the game played, with its tick).
//            Not with --slow or --every.
// --from     ticks to run before filming (unfilmed)
// --slow N   play back N times slower (for looking at single frames of a blow)
// --strip N  also write <name>-strip.png: every Nth frame side by side (for judges who read stills)
// --crop WxH with --strip: each strip frame is that many native pixels around the hero, enlarged --zoom times (default 2)
// Frames are captured as the player sees them: shake and kick included.

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { decodePng, encodePng } from './png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7')), FROM = Number(arg('--from', '0')), TICKS = Number(arg('--ticks', '600')), EVERY = Number(arg('--every', '1'));
const AUTO = arg('--autoplay', 'skilled'), EVAL = arg('--eval', ''), QUERY = arg('--query', ''), NAME = arg('--name', 'clip');
const OUT = arg('--out', join(ROOT, 'out', 'clips')), SLOW = Number(arg('--slow', '1')), SCALE = Number(arg('--scale', '3')), STRIP = Number(arg('--strip', '0'));
const CROP = /^(\d+)x(\d+)$/.exec(arg('--crop', '')), ZOOM = Number(arg('--zoom', '2')), COLS = Number(arg('--cols', '6'));
const SOUND = process.argv.includes('--sound');
if (SOUND && (SLOW !== 1 || EVERY !== 1)) throw new Error('--sound films at game speed: not with --slow or --every');
/** in the page: the game's AudioContext becomes an offline one that this tool renders tick by tick */
const SOUND_SETUP = (secs) => `(() => {
  const SR = 44100, off = new OfflineAudioContext(2, Math.ceil(SR * ${secs}), SR), S = window.__sound = { ctx: off, ready: true, tick: 0, late: 0, done: null };
  const live = new Proxy(off, { get(t, k) { if (k === 'state') return 'running'; if (k === 'resume' || k === 'suspend') return () => Promise.resolve(); const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; } });
  window.AudioContext = function () { return live; }; window.webkitAudioContext = window.AudioContext;
  window.dispatchEvent(new Event('pointerdown'));                      // the gesture that lets the game start its sound
  // one tick of the game at the offline context's current time, then render on to the next tick boundary and hold there
  window.__soundTick = async () => {
    for (let n = 0; !S.ready; n++) { await new Promise((r) => setTimeout(r, 0)); if (n > 4000) throw new Error('the offline audio render did not reach the tick boundary'); }
    __game.step(1); S.tick++; S.ready = false;
    off.suspend(S.tick / 60).then(() => { S.ready = true; });
    if (S.done) off.resume(); else S.done = off.startRendering();
    return true;
  };
  // after the last tick: render what is left and hand back 16-bit PCM
  window.__soundEnd = async () => {
    for (let n = 0; !S.ready; n++) await new Promise((r) => setTimeout(r, 0));
    off.resume(); const buf = await S.done, L = buf.getChannelData(0), R = buf.getChannelData(1), pcm = new Int16Array(L.length * 2); let peak = 0;
    for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    const u8 = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return { rate: SR, peak, pcm: btoa(bin), ready: __game.info().sound.ready };
  };
  return true;
})()`;
/** a 16-bit stereo WAV file from interleaved PCM */
function wav(pcm, rate) {
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
const track = [];

function findBrowser() {
  if (process.env.CHROME_HEADLESS) return process.env.CHROME_HEADLESS;
  // Playwright's cache: ~/Library/Caches on macOS, ~/.cache on Linux
  for (const base of [join(homedir(), 'Library', 'Caches', 'ms-playwright'), join(homedir(), '.cache', 'ms-playwright')]) {
    const dirs = existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse() : [];
    for (const d of dirs) for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) {
      const p = join(base, d, sub, 'chrome-headless-shell');
      if (existsSync(p)) return p;
    }
  }
  throw new Error('No headless Chromium found. Install one with `npx playwright install chromium-headless-shell`, or set CHROME_HEADLESS.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  mkdirSync(OUT, { recursive: true });
  const frames = join(OUT, `${NAME}-frames`); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true });
  const server = await startServer({ quiet: true });
  const profile = mkdtempSync(join(tmpdir(), 'chthonia-capture-'));
  const browser = spawn(findBrowser(), [
    '--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  const errors = [];
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) {
      try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); }
    }
    if (!port) throw new Error('headless browser did not start');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let nextId = 1;
    const pending = new Map();
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.j(new Error(msg.error.message)) : p.r(msg.result); }
      else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
      else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    };
    const send = (method, params = {}) => new Promise((r, j) => { const id = nextId++; pending.set(id, { r, j }); ws.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expr) => {
      const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text);
      return res.result.value;
    };
    const waitFor = async (expr, what, ms = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await evaluate(expr).catch(() => false)) return; await sleep(100); }
      throw new Error(`timed out waiting for ${what}${errors.length ? `\npage errors:\n  ${errors.join('\n  ')}` : ''}`);
    };
    const shot = async (file) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      writeFileSync(file, Buffer.from(data, 'base64'));
    };
    const saveDataUrl = (url, file) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));

    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&paused=1${/(^|&)start=/.test(QUERY) ? '' : '&start=road'}${SOUND ? '' : '&mute=1'}${QUERY ? `&${QUERY}` : ''}` });
    await waitFor('window.__game && window.__game.ready', 'the game to boot', 60000);
    if (SOUND) await evaluate(SOUND_SETUP(((FROM + TICKS) / 60 + 0.25).toFixed(3)));
    if (AUTO !== 'none') await evaluate(`(__game.autoplay(${JSON.stringify(AUTO)}), true)`);
    if (EVAL) await evaluate(`(${EVAL}, true)`);
    // run up to the first filmed tick in chunks, so one slow call cannot time the socket out
    if (SOUND) for (let left = FROM; left > 0; left--) await evaluate('__soundTick()');
    else for (let left = FROM; left > 0; left -= 600) await evaluate(`(__game.step(${Math.min(600, left)}), true)`);
    let n = 0; const events = [];
    for (let k = 0; k < TICKS; k++) {
      if (SOUND) await evaluate('__soundTick()');
      const info = await evaluate('(' + (SOUND ? 'true' : '__game.step(1)') + ', { hit: __game.sim.events.filter((e) => e.type === "hit" || e.type === "hurt" || e.type === "kill").map((e) => e.type + (e.verb ? ":" + e.verb : "")), hitstop: __game.sim.hitstop, hx: Math.round(__game.player.x - __game.info().cam.x), hy: Math.round(__game.player.y - __game.info().cam.y) })');
      if (k % EVERY === 0) track.push([info.hx, info.hy]);
      if (info.hit.length) events.push(`frame ${Math.floor(k / EVERY) + 1}: ${info.hit.join(', ')}`);
      if (k % EVERY === 0) saveDataUrl(await evaluate('__game.capture("final", true)'), join(frames, `f-${String(++n).padStart(5, '0')}.png`));
    }
    if (SOUND) {
      const snd = await evaluate('__soundEnd()'), heard = await evaluate('__game.heard()'), pcm = Buffer.from(snd.pcm, 'base64').subarray(Math.round((FROM / 60) * snd.rate) * 4);
      writeFileSync(join(OUT, `${NAME}.wav`), wav(pcm, snd.rate)); writeFileSync(join(OUT, `${NAME}-heard.json`), JSON.stringify(heard));
      console.log(`sound: ${(pcm.length / 4 / snd.rate).toFixed(2)} s, peak ${snd.peak.toFixed(3)}, the game's audio ${snd.ready ? 'running' : 'NOT running'}, ${heard.length} one-shots played`);
    }
    const end = await evaluate('JSON.stringify(__game.info().fight)');
    console.log(JSON.stringify({ seed: SEED, from: FROM, ticks: TICKS, frames: n }), '\n' + events.join('\n') + '\nat the end: ' + end);
    if (errors.length) console.log(`page reported:\n  ${errors.join('\n  ')}`);
    send('Browser.close').catch(() => {});
    await sleep(150);
    ws.onmessage = null;
    ws.close();
  } finally {
    browser.kill('SIGKILL');
    await server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* the browser may still be letting go of its profile */ }
  }
  // the film: whole-number scale, nearest neighbour, so a pixel stays a pixel
  const fps = 60 / EVERY / SLOW, mp4 = join(OUT, `${NAME}.mp4`);
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(frames, 'f-%05d.png'), ...(SOUND ? ['-i', join(OUT, `${NAME}.wav`)] : []), '-vf', `scale=iw*${SCALE}:ih*${SCALE}:flags=neighbor`, '-r', '60', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '12', ...(SOUND ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []), mp4]);
  console.log(r.status === 0 ? `-> ${mp4}` : `frames are in ${frames}; ffmpeg was not run (${r.error?.message ?? r.stderr})`);
  if (STRIP > 0) {
    const files = readdirSync(frames).filter((f) => f.endsWith('.png')).sort(), pick = files.map((f, i) => i).filter((i) => i % STRIP === 0), imgs = pick.map((i) => decodePng(readFileSync(join(frames, files[i]))));
    // whole frames at 1x, or a window around the hero enlarged, so a small figure can be read
    const w = CROP ? Number(CROP[1]) : imgs[0].w, h = CROP ? Number(CROP[2]) : imgs[0].h, z = CROP ? ZOOM : 1;
    const cols = Math.min(imgs.length, COLS), rows = Math.ceil(imgs.length / cols), G = 2, W = cols * (w * z + G) - G, H = rows * (h * z + G) - G, out = new Uint8Array(W * H * 4).fill(255);
    for (let i = 0; i < W * H; i++) { out[i * 4] = 16; out[i * 4 + 1] = 16; out[i * 4 + 2] = 20; }
    // the window follows the hero smoothly, so the camera of the strip does not jump with every dodge
    let cx = track[pick[0]]?.[0] ?? imgs[0].w / 2, cy = (track[pick[0]]?.[1] ?? imgs[0].h / 2) - 8;
    imgs.forEach((im, n) => {
      const t = track[pick[n]]; if (t) { cx += (t[0] - cx) * 0.5; cy += (t[1] - 8 - cy) * 0.5; }
      const x0 = CROP ? Math.max(0, Math.min(im.w - w, Math.round(cx - w / 2))) : 0, y0 = CROP ? Math.max(0, Math.min(im.h - h, Math.round(cy - h / 2))) : 0;
      const ox = (n % cols) * (w * z + G), oy = Math.floor(n / cols) * (h * z + G);
      for (let y = 0; y < h * z; y++) for (let x = 0; x < w * z; x++) { const s4 = ((y0 + Math.floor(y / z)) * im.w + x0 + Math.floor(x / z)) * 4, t4 = ((oy + y) * W + ox + x) * 4; out[t4] = im.rgba[s4]; out[t4 + 1] = im.rgba[s4 + 1]; out[t4 + 2] = im.rgba[s4 + 2]; }
    });
    writeFileSync(join(OUT, `${NAME}-strip.png`), encodePng(W, H, out));
    console.log(`-> ${join(OUT, `${NAME}-strip.png`)} (${imgs.length} frames, every ${STRIP * EVERY} ticks, left to right then down${CROP ? `, ${w}x${h} around the hero at ${z}x` : ''})`);
  }
}

main().catch((e) => { console.error(String(e.stack || e)); process.exitCode = 1; });
