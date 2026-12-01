// The camp, wired into the game (D-54), checked on the real page: headless, stepped. Prints one
// line per check and exits 0 only if every one holds.
//
//   boot      the default page begins in the camp, which can be walked, with no fight; nothing of
//             the hud or the reticle is drawn there (a frame with hud=0 is the same frame).
//             Control: on the road the same two frames differ
//   descent   holding down and nothing else reaches the road at its arrival, the fight at tick 0,
//             wave 0, attempt 0, arriving. Control: a page left 3,000 ticks with no input is still
//             in the camp, and holding down then still arrives at the fight's tick 0
//   wake      on the road, the 'heavy' masher (of the built-in rule-made players the one that falls
//             soonest on seed 7) plays until it falls; past the end, one tap of attack wakes the
//             traveller in the camp, at the entrance, woke 'fell'; the next descent is attempt 1
//   leaks     five round trips (descend, fall, wake): the sprites held, drawn and baked after the
//             fifth are as many as after the first
//   table     a road frame after a round trip is 100% on Mictlan's colour table. Control: with
//             ?wrongtable=1 (the Bardo's table left set on the road) the same audit falls below 100%
//   road      with start=road the page begins on the road, and after a fall and a press it is
//             still on the road, attempt 1
//   sound     with sound on and unlocked: 600 ticks in the camp, the descent, 300 on the road; the
//             page writes no error and no warning
//
//   node tools/camp-check.mjs [--seed 7]

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { decodePng } from './png.mjs';
import { audit } from './audit.mjs';
import { CAMP } from '../src/game/fight-tuning.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7'));
/** the built-in rule-made player that falls soonest on seed 7 */
const FALLER = 'heavy';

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
let failed = 0;
const result = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(8)} ${detail}`); };
const frameOf = (url) => decodePng(Buffer.from(url.split(',')[1], 'base64'));

// Page-side helpers, evaluated in the page: step until a condition holds (or a limit), one tick at a time
const UNTIL = `(cond, limit) => { const g = __game; let n = 0; while (!cond(g) && n < limit) { g.step(1); n++; } return n; }`;
/** descend from the camp holding down only; returns the info on the tick the road is reached */
const DESCEND = `(() => { const g = __game; g.input.releaseAll(); g.input.hold('down'); const n = (${UNTIL})((g) => g.place === 'road', 900); const i = g.info(); g.input.releaseAll(); return { n, i }; })()`;
/** let a rule-made player fall on the road, step past the end, tap attack; returns the info after the tap */
const FALL_AND_WAKE = `(() => { const g = __game; g.input.releaseAll(); g.autoplay(${JSON.stringify(FALLER)});
  let k = 0; while (!g.info().fight.result && k < 200) { g.step(300); k++; }
  const fell = g.info().fight.result; g.step(90); g.input.tap('attack', 1); g.step(1); g.autoplay(null);
  return { fell, i: g.info() }; })()`;

async function main() {
  const server = await startServer({ quiet: true });
  const profile = mkdtempSync(join(tmpdir(), 'chthonia-camp-'));
  const browser = spawn(findBrowser(), [
    '--headless', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank',
  ], { stdio: 'ignore' });
  let errors = [];
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) {
      try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { await sleep(100); }
    }
    if (!port) throw new Error('headless browser did not start');
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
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
    const waitFor = async (expr, what, ms = 60000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { if (await evaluate(expr).catch(() => false)) return; await sleep(100); }
      throw new Error(`timed out waiting for ${what}${errors.length ? `\npage errors:\n  ${errors.join('\n  ')}` : ''}`);
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    /** a fresh page: the game at this seed, paused, with these options */
    const open = async (query) => {
      await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&paused=1${query ? `&${query}` : ''}` });
      await waitFor('window.__game && window.__game.ready', 'the game to boot');
    };
    const allErrors = [];
    const keep = () => { allErrors.push(...errors); errors = []; };

    // ---- boot ----
    {
      await open('mute=1');
      const i = await evaluate('__game.info()');
      // the reticle, were there one, would be drawn where a script puts the cursor
      const withHud = await evaluate('(__game.input.cursor(120, 90), __game.step(60), __game.capture("final"))');
      await open('mute=1&hud=0');
      const without = await evaluate('(__game.input.cursor(120, 90), __game.step(60), __game.capture("final"))');
      await open('mute=1&start=road');
      const roadHud = await evaluate('(__game.input.cursor(120, 90), __game.step(60), __game.capture("final"))');
      await open('mute=1&start=road&hud=0');
      const roadNone = await evaluate('(__game.input.cursor(120, 90), __game.step(60), __game.capture("final"))');
      const same = withHud === without, controlDiffers = roadHud !== roadNone;
      const ok = i.place === 'camp' && i.camp?.problems.length === 0 && i.fight === null && same && controlDiffers;
      result('boot', ok, ok ? `the default page begins in the camp (woke '${i.camp.woke}', zone '${i.camp.zone}'), which can be walked, with no fight; its frame with and without hud=0 is the same frame (no flames, no reticle); control: on the road the two differ, as they should`
        : `place '${i.place}', problems ${JSON.stringify(i.camp?.problems)}, fight ${JSON.stringify(i.fight)}; camp frames with and without the hud ${same ? 'the same' : 'differ'}; road frames ${controlDiffers ? 'differ' : 'the same, so this check proves nothing'}`);
      keep();
    }

    // ---- descent ----
    {
      await open('mute=1');
      const { n, i } = await evaluate(DESCEND);
      const arrival = await evaluate('__game.world.room.sockets.arrival');
      const f = i.fight;
      const atArrival = Math.hypot(i.x - arrival.x, i.y - arrival.y) <= 0.5;
      const ok = i.place === 'road' && f && f.tick === 0 && f.wave === 0 && f.attempt === 0 && f.phase === 'arrive' && atArrival;
      // control: a page left alone
      await open('mute=1');
      const still = await evaluate('__game.step(3000)');
      const later = await evaluate(DESCEND);
      const cf = later.i.fight;
      const control = still.place === 'camp' && still.camp.phase === 'walk' && later.i.place === 'road' && cf?.tick === 0 && cf?.wave === 0 && cf?.attempt === 0;
      result('descent', ok && control, ok && control ? `holding down only, the road is reached on tick ${n} at the arrival, the fight at tick 0, wave 0, attempt 0, '${f.phase}'; control: after 3,000 ticks with no input still in the camp (zone '${still.camp.zone}'), and holding down then arrives in ${later.n} ticks at the fight's tick ${cf.tick}`
        : `arrived: ${JSON.stringify({ place: i.place, n, x: i.x, y: i.y, arrival, fight: f && { tick: f.tick, wave: f.wave, attempt: f.attempt, phase: f.phase } })}; control: ${JSON.stringify({ stillPlace: still.place, stillPhase: still.camp?.phase, laterPlace: later.i.place, fight: cf && { tick: cf.tick, wave: cf.wave, attempt: cf.attempt } })}`);
      keep();
    }

    // ---- wake, and leaks (one page: five round trips) ----
    {
      await open('mute=1');
      const entrance = await evaluate('__game.world.room.sockets.entrance');
      const counts = [], trips = [];
      for (let trip = 1; trip <= 5; trip++) {
        const d = await evaluate(DESCEND);
        const w = await evaluate(FALL_AND_WAKE);
        // the same frame each time: the traveller just woken, drawn once
        const c = await evaluate('(__game.capture("final"), { sprites: __game.info().sprites, drawn: __game.info().render.sprites, drawCalls: __game.info().render.drawCalls, live: __game.renderer.liveSprites })');
        trips.push({ attempt: d.i.fight?.attempt, fell: w.fell, place: w.i.place, woke: w.i.camp?.woke, x: w.i.x, y: w.i.y });
        counts.push(c);
      }
      const next = await evaluate(DESCEND);
      const t1 = trips[0];
      const woke = t1.fell === 'dead' && t1.place === 'camp' && t1.woke === 'fell' && Math.hypot(t1.x - entrance.x, t1.y - entrance.y) <= 0.5 && trips[1].attempt === 1;
      result('wake', woke, woke ? `'${FALLER}' fell on the road; past the end one tap of attack woke the traveller in the camp at the entrance (${t1.x}, ${t1.y}), woke 'fell'; the next descent was attempt ${trips[1].attempt}`
        : JSON.stringify({ first: t1, secondAttempt: trips[1].attempt, entrance }));
      const a = counts[0], z = counts[4], attempts = trips.map((t) => t.attempt).concat(next.i.fight?.attempt);
      const same = a.sprites === z.sprites && a.drawn === z.drawn && a.drawCalls === z.drawCalls && a.live === z.live;
      const allTrips = trips.every((t) => t.fell === 'dead' && t.place === 'camp') && attempts.join() === '0,1,2,3,4,5';
      result('leaks', same && allTrips, same && allTrips ? `five round trips (attempts ${attempts.join(', ')}): after the first ${a.live} sprites held, ${a.drawn} drawn in ${a.drawCalls} draw calls, ${a.sprites} baked; after the fifth ${z.live}, ${z.drawn} in ${z.drawCalls}, ${z.sprites}`
        : `after the first ${JSON.stringify(a)}, after the fifth ${JSON.stringify(z)}; trips ${JSON.stringify(trips)}, attempts ${attempts.join(', ')}`);
      keep();
    }

    // ---- table ----
    {
      /** a road frame after one round trip, once the picture is up out of black, still at the arrival */
      const roadFrame = async (query) => {
        await open(query);
        await evaluate(DESCEND); await evaluate(FALL_AND_WAKE); const d = await evaluate(DESCEND);
        const url = await evaluate(`(__game.step(${CAMP.rise + 2}), __game.capture("final"))`);
        const i = await evaluate('__game.info()');
        return { pct: audit(frameOf(url)).onPalettePct, place: i.place, phase: i.fight?.phase, attempt: d.i.fight?.attempt };
      };
      const real = await roadFrame('mute=1'), wrong = await roadFrame('mute=1&wrongtable=1');
      const ok = real.place === 'road' && real.attempt === 1 && real.pct === 100, control = wrong.place === 'road' && wrong.pct < 100;
      result('table', ok && control, ok && control ? `a road frame after a round trip (attempt ${real.attempt}, '${real.phase}') is ${real.pct}% on Mictlan's table; control: with the Bardo's table left set it is ${wrong.pct}%, as it should be`
        : `real ${JSON.stringify(real)}; control (wrongtable) ${JSON.stringify(wrong)}${control ? '' : ', so this check proves nothing'}`);
      keep();
    }

    // ---- crossed ----
    {
      await open('mute=1');
      const entrance = await evaluate('__game.world.room.sockets.entrance');
      await evaluate(DESCEND);
      const w = await evaluate(`(() => { const g = __game; g.input.releaseAll(); g.autoplay('skilled');
        let k = 0; while (!g.info().fight.result && k < 120) { g.step(300); k++; }
        const end = g.info().fight; g.step(90); g.input.tap('attack', 1); g.step(1); g.autoplay(null);
        return { result: end.result, tick: end.tick, wave: end.wave, i: g.info() }; })()`);
      const ok = w.result === 'won' && w.i.place === 'camp' && w.i.camp?.woke === 'crossed' && Math.hypot(w.i.x - entrance.x, w.i.y - entrance.y) <= 0.5;
      result('crossed', ok, ok ? `the skilled player crossed with the dog (the fight's tick ${w.tick}, wave ${w.wave}); past the end one tap of attack woke the traveller in the camp at the entrance, woke 'crossed'`
        : JSON.stringify({ result: w.result, tick: w.tick, place: w.i.place, woke: w.i.camp?.woke, x: w.i.x, y: w.i.y }));
      keep();
    }

    // ---- road ----
    {
      await open('mute=1&start=road');
      const i0 = await evaluate('__game.info()');
      const w = await evaluate(FALL_AND_WAKE);
      const ok = i0.place === 'road' && i0.fight?.attempt === 0 && w.fell === 'dead' && w.i.place === 'road' && w.i.fight?.attempt === 1;
      result('road', ok, ok ? `with start=road the page begins on the road (attempt 0); after '${FALLER}' fell and one tap it is still on the road, attempt ${w.i.fight.attempt}`
        : JSON.stringify({ bootPlace: i0.place, fell: w.fell, place: w.i.place, attempt: w.i.fight?.attempt }));
      keep();
    }

    // ---- sound ----
    {
      await open('');
      await evaluate('(__game.audio.unlock(), true)');
      await sleep(300);
      await evaluate('(__game.step(600), true)');
      const d = await evaluate(DESCEND);
      const end = await evaluate('__game.step(300)');
      await sleep(300);
      const ready = end.sound?.ready, muted = end.sound?.muted;
      const ok = !errors.length && d.i.place === 'road' && end.place === 'road';
      result('sound', ok, ok ? `with sound unlocked (ready ${ready}, muted ${muted}): 600 ticks in the camp, the descent (${d.n} ticks) and 300 on the road; nothing written to the console`
        : `page errors: ${errors.join(' | ') || 'none'}; place after descent '${d.i.place}', at the end '${end.place}'`);
      keep();
    }

    if (allErrors.length) result('errors', false, `the page reported: ${allErrors.slice(0, 6).join(' | ')}`);
    send('Browser.close').catch(() => {});
    await sleep(150);
    ws.onmessage = null;
    ws.close();
  } finally {
    browser.kill('SIGKILL');
    await server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* the browser may still be letting go of its profile */ }
  }
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exitCode = 1; } else console.log('\nall camp checks passed');
}

main().catch((e) => { console.error(String(e.stack || e)); process.exitCode = 1; });
