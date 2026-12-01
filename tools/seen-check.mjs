// Is every hit drawn before it lands? The fight's own rules (src/game/sim.js) say a hit may only
// land inside a shape that locked at least 22 ticks earlier, and they check that against the
// shape's geometry. This checks it against the picture: a bot that never dodges plays in the
// real page, every frame as rendered is searched for the danger colour, and for each hit the
// ground where the hero stood when struck must have shown danger colour for the ticks before.
// Control: the same run with telegraphs not drawn must fail every hit. Both runs must have fought:
// a descent begins away from the fire, and the masher fights only once it has walked there.
// Then the hits that run never meets: a hero standing behind the tall outcrop, where the stone's
// drawing hides the ground. A scorpion that has come round the rock and an owl stooping from above
// both hurt there, and the warning at the hero's feet must still be seen, through the stone, as
// the hero is. Control: with that switched off (`?through=0`) neither hit counts as seen.
//
//   node tools/seen-check.mjs [--seed 7] [--ticks 6000]

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { DANGER } from '../src/engine/palette.js';
import { TOKENS } from '../src/game/fight-tuning.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEED = Number(arg('--seed', '7')), TICKS = Number(arg('--ticks', '6000'));
/** px around the struck hero's feet that are searched; danger pixels needed there in a frame; frames of the warning that must show them */
const R = 9, MIN_PX = 8, WARN = TOKENS.minWarning, MIN_FRAMES = WARN - 2;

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

async function run(query, o = {}) {
  const TICKS = o.ticks ?? Number(arg('--ticks', '6000'));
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
    await send('Page.navigate', { url: `${server.url}index.html?seed=${SEED}&paused=1&start=road&mute=1&herolight=0${query}` });
    await waitFor('window.__game && window.__game.ready', 'the game to boot', 60000);
    await evaluate(o.stage ?? '(__game.autoplay("attack"), true)');
    // in the page: play, keep the danger pixels of the last frames, and at every hit look back
    const body = `(() => {
      const g = __game, D = new Set(${JSON.stringify(DANGER)}), W = g.info().viewSize.w, H = g.info().viewSize.h;
      window.__seen ??= { ring: [], hurts: 0, seen: 0, unseen: [], ticks: 0, waves: 0, woke: 0 };
      const S = window.__seen;
      for (let k = 0; k < 300 && S.ticks < ${TICKS}; k++, S.ticks++) {
        g.step(1);
        S.waves = Math.max(S.waves, g.sim.wave); if (g.sim.events.some((e) => e.type === 'wake')) S.woke++;
        const f = g.renderer.readFrame(), cam = g.info().cam, pts = [];
        if (g.sim.enemies.some((e) => e.tele)) for (let i = 0; i < W * H; i++) { const c = (f.rgba[i * 4] << 16) | (f.rgba[i * 4 + 1] << 8) | f.rgba[i * 4 + 2]; if (D.has(c)) pts.push((i % W) + cam.x, ((i / W) | 0) + cam.y); }
        S.ring.push(pts); if (S.ring.length > ${WARN + 1}) S.ring.shift();
        for (const ev of g.sim.events) if (ev.type === 'hurt') {
          S.hurts++;
          // the frames before this one: how many showed danger colour on the ground where the hero now stands struck?
          let frames = 0;
          for (const p of S.ring.slice(0, -1)) { let n = 0; for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i] - ev.x) <= ${R} && Math.abs(p[i + 1] - ev.y) <= ${R}) n++; if (n >= ${MIN_PX}) frames++; }
          if (frames >= ${MIN_FRAMES}) S.seen++; else S.unseen.push({ tick: g.sim.tick, by: ev.by, frames });
        }
        if (g.sim.result) { g.restart(); g.autoplay('attack'); S.ring = []; }
      }
      return { ticks: S.ticks, hurts: S.hurts, seen: S.seen, unseen: S.unseen.slice(0, 6), waves: S.waves, woke: S.woke };
    })()`;
    let out = null;
    do { out = await evaluate(body); } while (out.ticks < TICKS);
    if (errors.length) out.errors = errors;
    send('Browser.close').catch(() => {});
    await sleep(150);
    ws.onmessage = null;
    ws.close();
    return out;
  } finally {
    browser.kill('SIGKILL');
    await server.close();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }); } catch { /* the browser may still be letting go of its profile */ }
  }
}

const real = await run(''), control = await run('&telegraphs=0');
// behind the outcrop: the review's staging (the hero at 295,155), an enemy ready to act, and nobody at the controls
const staged = (foe) => `(__game.stage({ x: 295, y: 155, facing: 0 }, [${JSON.stringify(foe)}]), ((s) => { s.phase = 'fight'; s.hp = s.maxHp; s.mercy = 0; s.tokens.lastStart = -999; s.tokens.lastImpact = -999; for (const e of s.enemies) e.cooldown = 0; })(__game.sim), true)`;
const hidden = {}, hiddenOff = {};
for (const [name, foe, ticks] of [['scorpion', ['scorpion', 295, 185], 330], ['owl', ['owl', 295, 110], 90]]) {
  hidden[name] = await run('', { stage: staged(foe), ticks }); hiddenOff[name] = await run('&through=0', { stage: staged(foe), ticks });
}
console.log(JSON.stringify({ seed: SEED, ticks: TICKS, real, control: { hurts: control.hurts, seen: control.seen, waves: control.waves, woke: control.woke } }));
const problems = [];
// both runs fought: the bank woke and a wave rose (the masher walks from the arrival to the fire first)
for (const [name, r] of [['the run', real], ['the control', control]]) if (!r.woke || r.waves < 1) problems.push(`${name} never fought (the bank woke ${r.woke} times, highest wave ${r.waves}), so it proves nothing`);
if (real.hurts < 8) problems.push(`only ${real.hurts} hits landed, so the run proves little`);
if (real.seen !== real.hurts) problems.push(`${real.hurts - real.seen} of ${real.hurts} hits were not drawn for ${MIN_FRAMES} of the ${WARN} ticks before they landed, first: ${JSON.stringify(real.unseen[0])}`);
if (real.errors) problems.push(`the page logged errors: ${real.errors[0]}`);
const controlCaught = control.hurts > 0 && control.seen === 0;
if (!controlCaught) problems.push(`with telegraphs not drawn, ${control.seen} of ${control.hurts} hits still counted as seen: this check is broken`);
for (const name of Object.keys(hidden)) {
  const h = hidden[name], off = hiddenOff[name];
  if (h.hurts !== 1) problems.push(`behind the outcrop the ${name} hurt the hero ${h.hurts} times (once is the case)`);
  else if (h.seen !== 1) problems.push(`behind the outcrop the ${name}'s hit was not drawn at the hero's feet: ${JSON.stringify(h.unseen[0])}`);
  if (off.hurts !== 1 || off.seen !== 0) problems.push(`with the show-through off the ${name}'s hit behind the outcrop still counted as seen (${off.seen} of ${off.hurts}): this check is broken`);
}
if (problems.length) { console.log(`FAIL  ${problems.join('; ')}`); process.exit(1); }
console.log(`PASS  ${real.hurts} hits landed on a hero who never dodges; every one had danger colour drawn where the hero was struck for at least ${MIN_FRAMES} of the ${WARN} ticks before it; behind the outcrop, where the stone hides the ground, the hit of a scorpion that has come round and of an owl from above are both drawn at the hero's feet through the stone (and neither counts with that switched off); with telegraphs not drawn, none of ${control.hurts} counts and the check fails as it should`);
