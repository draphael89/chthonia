// Plays the game the way a person does: unpaused, in real time, with real key events. Every
// other tool steps the simulation; this one checks the path a player actually takes. Reports
// boot time, whether keys move the hero and start the dodge, the swings, the heavy and the dash
// strike, ticks per second, dropped time and any console error; then lets the skilled bot
// fight for fifteen seconds of real time and checks the fight held full speed.
// Exits 1 if a key did nothing, the fight slowed, or the page logged an error.
//
//   node tools/play-check.mjs [--seed 7]

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { checkJourney } from './check-journey.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7')), OUT = join(ROOT, 'out');
// --gl metal uses this machine's GPU (what a player gets); the default is software GL, which is slow
const GL = arg('--gl', 'swiftshader');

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
    '--headless', `--use-angle=${GL}`, ...(GL === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist']), '--hide-scrollbars', '--mute-audio',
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
    await send('Page.navigate', { url: server.url + 'index.html?seed=7&mute=1' });
    await waitFor('window.__game?.ready', 'camp');
    const journey = await evaluate(`(${checkJourney.toString()})()`);
    await send('Page.reload', { ignoreCache: true });
    await waitFor('window.__game?.ready && __game.info().tick < 100 && __game.info().journey.residents.length === 4', 'saved camp after reload');
    console.log('PASS  journey ' + JSON.stringify(journey));
    if (process.argv.includes('--journey-only')) {
      if (errors.length) throw new Error(errors.join('\n'));
      ws.close();
      return;
    }
    const t0 = Date.now();
    await send('Page.navigate', { url: `${server.url}index.html?scene=mictlan&seed=${SEED}` });
    await waitFor('window.__game && window.__game.ready', 'the game to boot', 60000);
    const bootMs = Date.now() - t0;
    const key = (type, code, k) => evaluate(`(window.dispatchEvent(new KeyboardEvent(${JSON.stringify(type)}, { code: ${JSON.stringify(code)}, key: ${JSON.stringify(k)}, bubbles: true })), true)`);
    const info = () => evaluate('__game.info()');
    const problems = [];
    const a = await info();
    await sleep(1000);
    const b = await info();
    const tps = b.tick - a.tick;
    if (tps < 20) problems.push(`only ${tps} ticks in a second of real time`);
    // move right with a real key
    await key('keydown', 'KeyD', 'd'); await sleep(500); const mid = await info(); await key('keyup', 'KeyD', 'd');
    if (!(mid.x > b.x + 10)) problems.push(`holding D moved the hero ${(mid.x - b.x).toFixed(1)} px`);
    if (mid.hero.state !== 'run') problems.push(`holding D: state ${mid.hero.state}`);
    // swing, then chain
    await sleep(300);
    const seen = new Set();
    for (let i = 0; i < 3; i++) { await key('keydown', 'KeyJ', 'j'); await sleep(40); await key('keyup', 'KeyJ', 'j'); for (let k = 0; k < 6; k++) { seen.add((await info()).hero.state); await sleep(45); } }
    if (!seen.has('light1')) problems.push(`pressing J: states seen ${[...seen].join(' ')}`);
    await sleep(700);
    // dodge
    const c = await info();
    await key('keydown', 'Space', ' '); await sleep(60); const d1 = await info(); await key('keyup', 'Space', ' '); await sleep(500);
    const d2 = await info();
    if (d1.hero.state !== 'dodge') problems.push(`pressing Space: state ${d1.hero.state}`);
    if (!(Math.hypot(d2.x - c.x, d2.y - c.y) > 40)) problems.push(`the dodge travelled ${Math.hypot(d2.x - c.x, d2.y - c.y).toFixed(1)} px`);
    // the heavy, on its own key
    await sleep(400);
    await key('keydown', 'KeyK', 'k'); await sleep(60); const h1 = await info(); await key('keyup', 'KeyK', 'k'); await sleep(900);
    if (h1.hero.state !== 'heavy') problems.push(`pressing K: state ${h1.hero.state}`);
    // dodge, then attack as it lands: the dash strike
    await key('keydown', 'Space', ' '); await sleep(40); await key('keyup', 'Space', ' '); await sleep(120);
    await key('keydown', 'KeyJ', 'j'); await sleep(40); await key('keyup', 'KeyJ', 'j');
    const dashSeen = new Set(); for (let k = 0; k < 10; k++) { dashSeen.add((await info()).hero.state); await sleep(30); }
    if (!dashSeen.has('dashStrike')) problems.push(`Space then J: states seen ${[...dashSeen].join(' ')}`);
    // a real fight at full speed: the skilled bot plays for fifteen seconds of real time
    const dropped0 = await evaluate('__game.loop.droppedMs');
    await evaluate('(__game.restart(), __game.autoplay("skilled"), true)');
    const f0 = await info(), w0 = Date.now(); let most = 0;
    for (let k = 0; k < 30; k++) { await sleep(500); most = Math.max(most, (await info()).fight.enemies.length); }
    const f1 = await info(), secs = (Date.now() - w0) / 1000, fightTps = Math.round((f1.tick - f0.tick) / secs);
    const dropped = await evaluate('__game.loop.droppedMs');
    if (fightTps < 57) problems.push(`the fight ran at ${fightTps} ticks a second`);
    if (dropped - dropped0 > 250) problems.push(`${Math.round(dropped - dropped0)} ms of the fight were dropped`);
    if (f1.fight.violations) problems.push(`fairness: ${f1.fight.firstViolation}`);
    if (f1.fight.stats.hits < 5) problems.push(`the bot landed ${f1.fight.stats.hits} hits in fifteen seconds`);
    console.log(JSON.stringify({ bootMs, ticksPerSecond: tps, movedPx: +(mid.x - b.x).toFixed(1), statesFromJ: [...seen], dodgePx: +Math.hypot(d2.x - c.x, d2.y - c.y).toFixed(1), heavy: h1.hero.state, dash: dashSeen.has('dashStrike'), fight: { ticksPerSecond: fightTps, wave: f1.fight.wave, hits: f1.fight.stats.hits, kills: f1.fight.stats.kills, mostEnemies: most, droppedMs: Math.round(dropped - dropped0), drawCalls: f1.render.drawCalls }, scale: d2.render.scale, pageErrors: errors.length }));
    if (errors.length) { console.log(`page reported:\n  ${errors.join('\n  ')}`); problems.push('the page logged errors'); }
    if (problems.length) { console.log(`FAIL  ${problems.join('; ')}`); process.exitCode = 1; } else console.log('PASS  real keys move, cut, dodge, dash-strike and swing the heavy in real time; fifteen seconds of a real fight ran at full speed; console clean');
    send('Browser.close').catch(() => {});
    await sleep(150);
    ws.onmessage = null;
    ws.close();
  } finally {
    browser.kill('SIGKILL');
    await server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* the browser may still be letting go of its profile */ }
  }
}

main().catch((e) => { console.error(String(e.stack || e)); process.exitCode = 1; });
