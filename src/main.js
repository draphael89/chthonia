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
// ?arrival=x,y moves where a descent begins (for comparing first frames); the room's own socket otherwise
const arrival = (() => { const m = /^(\d+),(\d+)$/.exec(q.get('arrival') ?? ''); return m ? { x: Number(m[1]), y: Number(m[2]) } : undefined; })();
// where the page begins: the camp, unless asked for the road (?start=road), or unless given an option
// only the road has (calm, demo, arrival)
const start = q.get('start') === 'road' || q.get('start') === 'camp' ? q.get('start') : flag('calm') || flag('demo') || arrival ? 'road' : 'camp';
const seed = num('seed') ?? (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
const hud = document.getElementById('hud');
// the line of controls at the foot of the page: the fight's on the road, and in the camp only what can be done there
const help = document.getElementById('help'), roadHelp = help?.textContent ?? '';
const campHelp = 'WASD / arrows move · Space dodge · N reduce motion · M mute · P pause · a gamepad works too';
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
    calm: flag('calm'), demo: flag('demo'), telegraphs: q.get('telegraphs') !== '0', motion, hud: q.get('hud') !== '0', sword: q.get('sword') !== '0', face: q.get('face'), stride: q.get('stride'), through: q.get('through') !== '0', heroLight: num('herolight'), actorFloor: num('actorfloor'), arrival,
    start, wrongTable: flag('wrongtable'),
    onStatus: (s) => {
      if (hud) hud.textContent = [s.text || `seed ${s.seed}`, s.motion === 'reduced' ? 'reduced motion' : ''].filter(Boolean).join('  ·  ');
      if (help) { const want = s.place === 'camp' ? campHelp : roadHelp; if (help.textContent !== want) help.textContent = want; }
      try { localStorage.setItem('chthonia.motion', s.motion); } catch { /* private window: nothing to remember */ }
    },
  });
  /** @type {any} */ (window).__game = game;
  addEventListener('visibilitychange', () => { if (document.hidden) game.loop.stop(); else game.loop.start(); });
  game.boot().catch(fail);
} catch (err) { fail(err); }
