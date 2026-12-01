// Plays the game the way a person does: unpaused, in real time, with real key events and the
// browser's own mouse events. Every other tool steps the simulation; this one checks the path a
// player actually takes. Reports boot time, whether a click means the pixel under it (at rest
// and with the camera panned), whether left and right click swing toward it, whether keys move
// the hero and start the dodge, the swings, the heavy and the dash strike, ticks per second,
// dropped time and any console error; then lets the skilled bot fight for fifteen seconds of
// real time and checks the fight held full speed. A descent begins at the room's arrival (D-51):
// the first second must pass there with nothing risen. Last, the whole journey, stepped: the
// skilled bot plays the run to its end, which must be the crossing with the dog after twelve
// waves, and then one press of J must begin a new descent at the arrival with nothing on the bank;
// and E, from the keys, does nothing on the landing while the bank fights and crosses once it is quiet.
// Exits 1 if a click or a key did nothing, the fight slowed, the journey did not end by the
// crossing, or the page logged an error.
//
//   node tools/play-check.mjs [--seed 7] [--dpr 2]     --dpr: the screen's device pixels per CSS pixel (2 on a Retina display)

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7')), OUT = join(ROOT, 'out');
// --gl metal uses this machine's GPU (what a player gets); the default is software GL, which is slow
const GL = arg('--gl', 'swiftshader');
const DPR = Number(arg('--dpr', '1'));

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
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: DPR, mobile: false });
    const t0 = Date.now();
    await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&start=road` });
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
    // arriving: a second of real time at the room's edge, and nothing has risen
    const arrival = await evaluate('__game.world.room.sockets.arrival');
    if (b.fight.phase !== 'arrive' || b.fight.enemies.length || Math.hypot(b.x - arrival.x, b.y - arrival.y) > 0.5 || b.facing !== 2) problems.push(`a second after boot: phase ${b.fight.phase}, ${b.fight.enemies.length} enemies, the hero at (${b.x},${b.y}) facing ${b.facing}, not standing at the arrival (${arrival.x},${arrival.y}) facing east with nothing risen`);
    // The mouse, with the browser's own mouse events (not ones made in the page): left cuts toward
    // the click, right swings the heavy toward it, the browser's menu stays shut, and the reticle
    // takes the arrow's place over the picture and gives it back over the letterbox.
    await evaluate(`(window.__menus = [], window.addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented)), true)`);
    // where on the page a world pixel is drawn right now
    const pageOf = (wx, wy) => evaluate(`(() => { const i = __game.info(), k = i.render.scale, c = document.getElementById('game'), r = c.getBoundingClientRect(), dx = Math.floor((c.width - i.viewSize.w * k) / 2), dy = Math.floor((c.height - i.viewSize.h * k) / 2); return { x: r.left + ((dx + (${wx} - i.cam.x) * k + 1) * r.width) / c.width, y: r.top + ((dy + (${wy} - i.cam.y) * k + 1) * r.height) / c.height }; })()`);
    const mouse = (type, at, button = 'none') => send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
    const click = async (at, button) => { await mouse('mouseMoved', at); await mouse('mousePressed', at, button); await sleep(60); const seen = await info(); await mouse('mouseReleased', at, button); return seen; };
    const cursorCss = () => evaluate(`getComputedStyle(document.getElementById('game')).cursor`);
    // A click must mean the pixel under the hand on any screen. For a grid of world pixels across the
    // picture, the page point each one is drawn at must read back as that same pixel: with the
    // camera at rest, and again with the hero far enough east that the camera has panned.
    const roundTrip = () => evaluate(`(() => { const g = __game, c = document.getElementById('game'), i = g.info(), k = i.render.scale, r = c.getBoundingClientRect(), dx = Math.floor((c.width - i.viewSize.w * k) / 2), dy = Math.floor((c.height - i.viewSize.h * k) / 2); let worst = 0, n = 0, caught = 0, missed = 0; for (let wy = i.cam.y + 2; wy < i.cam.y + i.viewSize.h; wy += 13) for (let wx = i.cam.x + 2; wx < i.cam.x + i.viewSize.w; wx += 17) { const w = g.renderer.worldPoint(r.left + ((dx + (wx - i.cam.x + 0.5) * k) * r.width) / c.width, r.top + ((dy + (wy - i.cam.y + 0.5) * k) * r.height) / c.height); n++; worst = Math.max(worst, w ? Math.max(Math.abs(w.x - wx), Math.abs(w.y - wy)) : 999); const o = g.renderer.worldPoint(r.left + ((dx + (wx - i.cam.x + 1.5) * k) * r.width) / c.width, r.top + ((dy + (wy - i.cam.y + 0.5) * k) * r.height) / c.height); if (o && o.x === wx + 1 && o.y === wy) caught++; else if (wx - i.cam.x < i.viewSize.w - 1) missed++; } return { worst, n, caught, missed, camX: i.cam.x, scale: k, dpr: devicePixelRatio, letterbox: dy > 0 || dx > 0, corner: g.renderer.worldPoint(r.left + 1, r.top + 1) }; })()`);
    const rest = await roundTrip();
    if (rest.worst !== 0) problems.push(`camera at rest: a click reads back up to ${rest.worst} px from the pixel it was made on (${rest.n} tried, scale ${rest.scale}, device scale ${rest.dpr})`);
    if (rest.letterbox && rest.corner) problems.push('a point in the letterbox read back as a place in the world');
    // (the hero stands at the room's west edge: 24 px west of them is still on the picture, 50 would not be)
    const east = await pageOf(b.x + 50, b.y - 12), west = await pageOf(b.x - 24, b.y - 12);
    const lmb = await click(east, 'left');
    if (lmb.hero.state !== 'light1' || lmb.facing !== 2) problems.push(`left click to the east: state ${lmb.hero.state}, facing ${lmb.facing}`);
    await sleep(60);
    const overPicture = await cursorCss();
    if (overPicture !== 'none') problems.push(`over the picture the system's arrow is '${overPicture}', so the reticle is not standing in for it`);
    await sleep(500);
    const rmb = await click(west, 'right');
    if (rmb.hero.state !== 'heavy' || rmb.facing !== 6) problems.push(`right click to the west: state ${rmb.hero.state}, facing ${rmb.facing}`);
    const menus = await evaluate('window.__menus');
    if (menus.some((prevented) => !prevented)) problems.push('the browser opened its menu on a right click over the picture');
    await mouse('mouseMoved', { x: 20, y: 20 }); await sleep(120);
    const overLetterbox = await cursorCss();
    if (overLetterbox === 'none') problems.push('the arrow stayed hidden over the letterbox, where there is no reticle');
    await sleep(800);
    // move right with a real key
    const m0 = await info();
    await key('keydown', 'KeyD', 'd'); await sleep(500); const mid = await info(); await key('keyup', 'KeyD', 'd');
    if (!(mid.x > m0.x + 10)) problems.push(`holding D moved the hero ${(mid.x - m0.x).toFixed(1)} px`);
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
    // the camera panned: the hero taken far enough east that it has moved (which wakes the bank; the fight below begins afresh)
    await evaluate(`(__game.teleport(400, ${b.y}), true)`); await sleep(120);
    const panned = await roundTrip();
    if (!(panned.camX > 0)) problems.push('the camera did not pan, so the panned case proves nothing');
    else if (panned.worst !== 0) problems.push(`camera panned ${panned.camX} px: a click reads back up to ${panned.worst} px from the pixel it was made on`);
    // control: a point one picture pixel to the right must read back one pixel to the right, or this check could not see an error
    if (!rest.caught || rest.missed || panned.missed) problems.push(`the read-back check is blind: ${rest.missed + panned.missed} points one pixel off did not read back one pixel off`);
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
    // The journey, stepped: the skilled bot plays this descent to its end. It must end by the
    // crossing, after twelve waves. (The bot loses a few seeds in a hundred, so a fall begins
    // another descent, three at most; a run that ended any other way is a failure.)
    let end = null, falls = 0, endText = '';
    for (let tries = 0; tries < 3 && end?.fight.result !== 'won'; tries++) {
      if (tries) { falls++; await evaluate('(__game.restart(), __game.autoplay("skilled"), true)'); }
      for (let k = 0; k < 120 && !(end = await evaluate('__game.step(600)')).fight.result; k++);
      endText = await evaluate(`document.getElementById('hud').textContent`);
    }
    const journey = { attempt: end.fight.attempt, falls, result: end.fight.result, phase: end.fight.phase, wave: end.fight.wave, cleared: end.fight.cleared, wokeAt: end.fight.wokeAt, crossedAt: end.fight.crossedAt, endedAt: end.fight.tick, dog: end.dog.state, status: endText };
    if (end.fight.result !== 'won') problems.push(`the stepped journey ended '${end.fight.result}' in all three descents`);
    else if (end.fight.cleared !== end.fight.waves || end.fight.crossedAt < 0 || end.fight.phase !== 'won') problems.push(`the journey was won without the crossing after every wave: ${JSON.stringify(journey)}`);
    if (end.fight.result === 'won' && !/crossed/.test(endText)) problems.push(`at the end the page said '${endText}'`);
    // then one press of J, with nobody else at the controls, begins a new descent at the arrival
    await evaluate('(__game.autoplay(null), __game.step(90), true)');
    await key('keydown', 'KeyJ', 'j'); const again = await evaluate('__game.step(1)'); await key('keyup', 'KeyJ', 'j');
    journey.restart = { attempt: again.fight.attempt, phase: again.fight.phase, x: again.x, y: again.y, facing: again.facing, enemies: again.fight.enemies.length };
    if (again.fight.attempt !== end.fight.attempt + 1 || again.fight.result || again.fight.phase !== 'arrive' || again.fight.enemies.length || Math.hypot(again.x - arrival.x, again.y - arrival.y) > 0.5) problems.push(`one press after the end did not begin a new descent at the arrival with nothing risen: ${JSON.stringify(journey.restart)}`);
    // E crosses, from the keys. On the landing's approach while the bank fights, a real E does nothing and the
    // dog stays seated (the control); with the bank quiet the dog comes to the water, heard, the page says so,
    // and a real E crosses and wins the run.
    const tip = await evaluate('__game.world.room.sockets.crossing'), pressE = async () => { await key('keydown', 'KeyE', 'e'); const r = await evaluate('__game.step(1)'); await key('keyup', 'KeyE', 'e'); return r; };
    await evaluate(`(__game.teleport(${tip.x}, ${tip.y + 8}, 4), __game.step(2), __game.heard(), true)`);
    await pressE(); const early = await evaluate('__game.step(60)');
    const ek = { earlyPhase: early.fight.phase, earlyDog: early.dog.state, earlyCrossedAt: early.fight.crossedAt };
    if (early.fight.phase === 'crossing' || early.fight.result || early.fight.crossedAt >= 0 || early.dog.state !== 'wait') problems.push(`E on the approach while the bank fought did something: ${JSON.stringify(ek)}`);
    await evaluate(`(__game.sim.phase = 'quiet', __game.sim.enemies.length = 0, __game.sim.tokens.held.clear(), true)`);
    let atEdge = null; for (let k = 0; k < 200 && (atEdge = await evaluate('__game.step(1)')).dog.state !== 'edge'; k++);
    ek.dogAtEdge = atEdge.dog.state; ek.prompt = await evaluate(`document.getElementById('hud').textContent`); ek.heard = (await evaluate('__game.heard()')).map((h) => h[1]).filter((n) => n === 'dogStir' || n === 'arrive');
    if (atEdge.dog.state !== 'edge') problems.push(`with the bank quiet the dog never reached the water: ${JSON.stringify(ek)}`);
    if (!/E: cross with the dog/.test(ek.prompt)) problems.push(`at the landing with the dog at the edge the page said '${ek.prompt}'`);
    if (ek.heard.join() !== 'dogStir,arrive') problems.push(`the dog's coming was heard as [${ek.heard}]`);
    await pressE(); const crossed = await evaluate('__game.step(60)');
    ek.result = crossed.fight.result; ek.crossedAt = crossed.fight.crossedAt;
    if (crossed.fight.result !== 'won' || crossed.fight.crossedAt < 0) problems.push(`a real E at the landing with the dog at the edge did not cross: ${JSON.stringify(ek)}`);
    journey.eKey = ek;
    console.log(JSON.stringify({ bootMs, ticksPerSecond: tps, movedPx: +(mid.x - m0.x).toFixed(1), mouse: { deviceScale: rest.dpr, upscale: rest.scale, pixelsReadBack: rest.n + panned.n, worstReadBackPx: Math.max(rest.worst, panned.worst), cameraPannedPx: panned.camX, left: `${lmb.hero.state}/${lmb.facing}`, right: `${rmb.hero.state}/${rmb.facing}`, menusSeen: menus.length, arrowOverPicture: overPicture, arrowOverLetterbox: overLetterbox }, statesFromJ: [...seen], dodgePx: +Math.hypot(d2.x - c.x, d2.y - c.y).toFixed(1), heavy: h1.hero.state, dash: dashSeen.has('dashStrike'), fight: { ticksPerSecond: fightTps, wave: f1.fight.wave, hits: f1.fight.stats.hits, kills: f1.fight.stats.kills, mostEnemies: most, droppedMs: Math.round(dropped - dropped0), drawCalls: f1.render.drawCalls }, journey, scale: d2.render.scale, pageErrors: errors.length }));
    if (errors.length) { console.log(`page reported:\n  ${errors.join('\n  ')}`); problems.push('the page logged errors'); }
    if (problems.length) { console.log(`FAIL  ${problems.join('; ')}`); process.exitCode = 1; } else console.log('PASS  a click reads back as the pixel it was made on, at rest and panned (and a point one pixel off reads back one pixel off); the real mouse cuts and swings the heavy toward the click and the browser keeps its menu shut; real keys move, cut, dodge, dash-strike and swing the heavy in real time; fifteen seconds of a real fight ran at full speed; a descent begins at the arrival with nothing risen, the stepped journey ended by the crossing after twelve waves, and one press began the next descent at the arrival; on the landing a real E does nothing while the bank fights, and once it is quiet the dog comes, heard, the page asks for E, and E crosses; console clean');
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
