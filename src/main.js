import { DEFAULT_VIEW } from './engine/renderer.js';
import { createGame } from './game/game.js';
import { DITHER_PARTNER, LIGHTING } from './engine/palette.js';

const q = new URLSearchParams(location.search);
const num = (k) => { const v = q.get(k); const n = v === null || v === '' ? NaN : Number(v); return Number.isFinite(n) ? n : undefined; };
const flag = (k) => { const v = q.get(k); return v !== null && v !== '0' && v !== 'false'; };

// look options, for one-variable blind A/Bs (the defaults are whatever won; see docs/DECISIONS.md)
if (q.get('ditherpartner') === 'nearest' || q.get('ditherpartner') === 'ramp') DITHER_PARTNER.mode = q.get('ditherpartner');
if (num('deadzone') !== undefined) DITHER_PARTNER.deadZone = Math.max(0, Math.min(0.49, num('deadzone')));
if (q.get('tone') === 'hue' || q.get('tone') === 'channel') LIGHTING.TONE = q.get('tone');
if (q.get('falloff') === 'even' || q.get('falloff') === 'focused') LIGHTING.FALLOFF = q.get('falloff');

const res = (() => { const m = /^(\d+)x(\d+)$/.exec(q.get('res') ?? ''); return m ? { w: Number(m[1]), h: Number(m[2]) } : undefined; })();
// ?fx=-shadows,-mist switches effects off (or ?fx=none, then +name to switch some back on)
const fx = (() => {
  const v = q.get('fx'); if (!v) return undefined;
  const out = {};
  for (const part of v.split(',')) {
    if (part === 'none') for (const k of ['shadows', 'ao', 'fill', 'spec', 'water', 'mist', 'glow', 'vignette', 'rim']) out[k] = false;
    else if (part.startsWith('-')) out[part.slice(1)] = false;
    else out[part.replace(/^\+/, '')] = true;
  }
  return out;
})();
const seed = num('seed') ?? (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
const byId = (id) => document.getElementById(id);
const shell = byId('shell'), guide = byId('guide'), prompt = byId('prompt');
const clean = q.get('hud') === '0';
shell.classList.toggle('clean', clean);
// Match the render target to a whole number of backing pixels on ordinary and Retina displays.
function fit() {
  const dpr = devicePixelRatio || 1, { w, h } = res ?? DEFAULT_VIEW;
  const availableW = innerWidth - (clean ? 0 : Math.min(40, innerWidth * 0.05));
  const availableH = innerHeight - (clean ? 0 : innerHeight <= 500 ? 60 : 106);
  const ratio = Math.max(0.1, Math.min(availableW / w, availableH / h) * dpr);
  const scale = (ratio >= 1 ? Math.floor(ratio) : ratio) / dpr;
  shell.style.setProperty('--frame-w', w * scale + 'px');
  shell.style.setProperty('--frame-h', h * scale + 'px');
}
fit();
addEventListener('resize', fit);
// reduced motion: asked for in the URL, else remembered from last time, else what the system prefers
const stored = (() => { try { return localStorage.getItem('chthonia.motion'); } catch { return null; } })();
const motion = q.get('motion') === 'reduced' || q.get('motion') === 'full' ? q.get('motion') : stored === 'reduced' || stored === 'full' ? stored : (matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full');

function fail(err) {
  console.error(err);
  const pre = document.createElement('pre');
  pre.className = 'fail';
  pre.textContent = `The game could not start.\n\n${err && err.stack ? err.stack : err}`;
  document.body.appendChild(pre);
}

try {
  const game = createGame({
    canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('game')),
    seed, view: q.get('view') ?? undefined, paused: flag('paused'), scale: num('scale'), res,
    lightGain: num('lightgain'), lightRadius: num('lightradius'), dither: num('dither'), fx, mute: flag('mute'),
    ambient: (() => { const a = (q.get('ambient') ?? '').split(',').map(Number); return a.length === 3 && a.every((v) => Number.isFinite(v) && v >= 0) ? a : undefined; })(),
    realm: q.get('scene') === 'mictlan', calm: flag('calm'), demo: flag('demo'), telegraphs: q.get('telegraphs') !== '0', motion, hud: q.get('hud') !== '0', sword: q.get('sword') !== '0', face: q.get('face'), stride: q.get('stride'), through: q.get('through') !== '0', heroLight: num('herolight'),
    onStatus: (s) => {
      byId('region').textContent = s.region;
      byId('place').textContent = s.place;
      byId('hud').textContent = [s.paused ? 'Paused' : s.text, s.muted ? 'Muted' : '', s.motion === 'reduced' ? 'Reduced motion' : ''].filter(Boolean).join(' · ');
      byId('context-keys').textContent = s.region === 'The Bardo' ? 'E  Interact' : 'LMB  Cut  ·  RMB  Heavy';
      byId('conversation').hidden = !s.line;
      byId('speaker').textContent = s.speaker;
      byId('line').textContent = s.line;
      prompt.hidden = !s.action;
      prompt.querySelector('span').textContent = s.action;
      try { localStorage.setItem('chthonia.motion', s.motion); } catch { /* private window: nothing to remember */ }
    },
  });
  /** @type {any} */ (window).__game = game;
  addEventListener('visibilitychange', () => { if (document.hidden) game.loop.stop(); else game.loop.start(); });
  prompt.addEventListener('click', () => {
    if (!game.loop.paused) game.input.tap('interact');
    byId('game').focus();
  });
  let wasPaused = false;
  byId('controls').addEventListener('click', () => {
    wasPaused = game.loop.paused;
    game.pause(true);
    guide.showModal();
  });
  guide.addEventListener('keydown', (e) => e.stopPropagation());
  guide.addEventListener('close', () => {
    game.pause(wasPaused);
    byId('game').focus();
  });
  game.boot().catch(fail);
} catch (err) { fail(err); }
