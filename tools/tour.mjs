// A 30-second capture that proves the hero's verbs in every facing: for each of the eight
// directions the hero idles, runs, dodges and swings the three-swing string. It is stepped,
// not recorded: every frame is the simulation at an exact tick, so the same seed gives the
// same film. Frames go to out/tour/, then ffmpeg (if present) makes an mp4 at 4x.
//
//   node tools/tour.mjs [--seed 7] [--out out/tour] [--every 2] [--query k=v] [--start 236,150]

import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7')), EVERY = Number(arg('--every', '2'));
const OUT = arg('--out', join(ROOT, 'out', 'tour')), QUERY = arg('--query', ''), START = arg('--start', '236,150');

// facing -> the direction keys that produce it. Opposites alternate so the hero stays put.
const DIRS = { 0: ['down'], 1: ['down', 'right'], 2: ['right'], 3: ['up', 'right'], 4: ['up'], 5: ['up', 'left'], 6: ['left'], 7: ['down', 'left'] };
const ORDER = [2, 6, 0, 4, 1, 5, 3, 7];
/** the script, as [ticks, held actions, tapped action] */
function script() {
  const s = [];
  for (const f of ORDER) {
    const d = DIRS[f];
    s.push([2, d, null], [26, [], null]);                 // turn to face, stand
    s.push([44, d, null]);                                 // run
    s.push([1, d, 'dodge'], [26, [], null]);               // dodge, brake
    s.push([1, d, 'attack'], [16, [], null], [1, [], 'attack'], [16, [], null], [1, [], 'attack'], [40, [], null]);   // the string
    s.push([1, [DIRS[(f + 4) % 8]].flat(), 'dodge'], [50, [], null]);   // dodge back toward where it began
  }
  return s;
}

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
    await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&paused=1${QUERY ? `&${QUERY}` : ''}` });
    await waitFor('window.__game && window.__game.ready', 'the game to boot', 60000);
    await evaluate(`(__game.teleport(${START}, 2), true)`);
    let tick = 0, n = 0;
    const snap = async () => saveDataUrl(await evaluate('__game.capture("final")'), join(OUT, `frame-${String(++n).padStart(4, '0')}.png`));
    for (const [ticks, held, tap] of script()) {
      await evaluate(`(__game.input.releaseAll(), ${JSON.stringify(held)}.forEach((a) => __game.input.hold(a)), ${tap ? `__game.input.tap(${JSON.stringify(tap)}, 1)` : '0'}, true)`);
      for (let k = 0; k < ticks; k++) { await evaluate('(__game.step(1), true)'); if (++tick % EVERY === 0) await snap(); }
    }
    await evaluate('(__game.input.releaseAll(), true)');
    while (tick < 1800) { await evaluate('(__game.step(1), true)'); if (++tick % EVERY === 0) await snap(); }
    console.log(JSON.stringify({ ticks: tick, frames: n, seconds: tick / 60 }));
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
  // the film: 4x, nearest neighbour, so a pixel stays a pixel
  const fps = 60 / EVERY, mp4 = join(OUT, '..', 'chthonia-tour.mp4');
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', join(OUT, 'frame-%04d.png'), '-vf', 'scale=iw*4:ih*4:flags=neighbor', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '12', mp4]);
  console.log(r.status === 0 ? `-> ${mp4}` : `frames are in ${OUT}; ffmpeg was not run (${r.error?.message ?? r.stderr})`);
}

main().catch((e) => { console.error(String(e.stack || e)); process.exitCode = 1; });
