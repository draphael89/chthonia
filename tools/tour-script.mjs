// The 30-second tour's input script, shared by the recorder (tools/tour.mjs) and by the check
// that proves it shows every verb in every facing (node tools/tour-script.mjs [seed]).
// One leg per facing: turn, stand, run, the three-cut string, the heavy, then a dodge turned
// into a dash strike. Each leg starts from a spot found by playing it through the fight's own
// simulation (an empty room), so the hero never runs into a stone or the water; the film cuts
// between legs and ends with the hero at the crossing, facing the dog.

import { fileURLToPath } from 'node:url';
import { createSim } from '../src/game/sim.js';
import { createInput } from '../src/engine/input.js';
import { buildRoom } from '../src/world/room.js';

const DIRS = { 0: ['down'], 1: ['down', 'right'], 2: ['right'], 3: ['up', 'right'], 4: ['up'], 5: ['up', 'left'], 6: ['left'], 7: ['down', 'left'] };
export const ORDER = [2, 6, 0, 4, 1, 5, 7, 3];
const WANT = ['idle', 'run', 'dodge', 'light1', 'light2', 'light3', 'heavy', 'dashStrike'];

/** one facing's leg, as [ticks, held actions, tapped action] */
function leg(f) {
  const d = DIRS[f], run = f === 2 || f === 6 ? 40 : 14;
  return [
    [2, d, null], [22, [], null],                                           // turn to face, stand
    [run, d, null],                                                         // run
    [1, d, 'attack'], [16, [], null], [1, [], 'attack'], [16, [], null], [1, [], 'attack'], [38, [], null],   // the string
    [1, [], 'heavy'], [46, [], null],                                       // the heavy, to the end of its recovery
    [1, d, 'dodge'], [7, [], null], [1, [], 'attack'], [34, [], null],      // dodge, and the dash strike out of it
  ];
}

/** play segments from a start, through the fight's own simulation; report what was seen and whether the hero was ever blocked */
function simulate(room, start, segs) {
  const S = createSim({ seed: 1, room, waves: false }), p = S.player, input = createInput(null);
  p.place(start.x, start.y); p.facing = start.facing;
  const seen = new Set(); let stuck = 0, ticks = 0;
  for (const [n, held, tap] of segs) {
    input.script.releaseAll(); held.forEach((a) => input.script.hold(a)); if (tap) input.script.tap(tap, 1);
    for (let k = 0; k < n; k++) {
      input.update();
      const bx = p.x, by = p.y, want = p.verb?.travel && p.t < p.verb.startup + p.verb.active;
      S.step({ axis: input.axis(), attack: input.pressed('attack'), heavy: input.pressed('heavy'), dodge: input.pressed('dodge') });
      seen.add(`${p.facing}:${p.state}`);
      const moved = Math.hypot(p.x - bx, p.y - by);
      if ((held.length && n > 4 && !p.verb && moved < 0.2) || (want && p.state === 'dodge' && moved < 0.05 && p.t > 3 && p.t < 10)) stuck++;
      ticks++;
    }
  }
  return { seen, stuck, ticks, end: { x: p.x, y: p.y, facing: p.facing } };
}

/**
 * The whole tour for a room seed: a list of steps, each either
 *   { teleport: { x, y, facing } }  a cut to a new spot, or
 *   { ticks, held, tap }            input for that many ticks
 */
export function planTour(seed) {
  const room = buildRoom(seed), F = room.sockets.fire, C = room.sockets.crossing, steps = [];
  for (const f of ORDER) {
    // the clear starting spot nearest the firelight, facing this way
    let best = null;
    for (let y = 84; y <= 184; y += 4) for (let x = 40; x <= room.w - 40; x += 6) {
      const r = simulate(room, { x, y, facing: f }, leg(f));
      if (r.stuck || !WANT.every((s) => r.seen.has(`${f}:${s}`))) continue;
      const mid = { x: (x + r.end.x) / 2, y: (y + r.end.y) / 2 }, score = Math.hypot(mid.x - (F.x + 34), (mid.y - (F.y + 22)) * 1.4);
      if (!best || score < best.score) best = { x, y, score };
    }
    if (!best) throw new Error(`no clear leg for facing ${f} on seed ${seed}`);
    steps.push({ teleport: { x: best.x, y: best.y, facing: f } });
    for (const [ticks, held, tap] of leg(f)) steps.push({ ticks, held, tap });
  }
  // the last shot: at the foot of the spit, walk up to the water and stand looking across
  steps.push({ teleport: { x: C.x - 3, y: C.y + 44, facing: 4 } }, { ticks: 30, held: [], tap: null }, { ticks: 18, held: ['up'], tap: null }, { ticks: 2, held: [], tap: null });
  return { room, steps };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const seed = Number(process.argv[2] ?? 7), { room, steps } = planTour(seed);
  // replay the whole plan and check it
  const seen = new Set(); let stuck = 0, ticks = 0, at = null, segs = [];
  const flush = () => { if (at && segs.length) { const r = simulate(room, at, segs); r.seen.forEach((s) => seen.add(s)); stuck += r.stuck; ticks += r.ticks; } segs = []; };
  for (const s of steps) { if (s.teleport) { flush(); at = s.teleport; } else segs.push([s.ticks, s.held, s.tap]); }
  flush();
  const missing = [];
  for (let f = 0; f < 8; f++) for (const s of WANT) if (!seen.has(`${f}:${s}`)) missing.push(`facing ${f}: ${s}`);
  console.log(JSON.stringify({ seed, ticks, seconds: +(ticks / 60).toFixed(1), starts: steps.filter((s) => s.teleport).map((s) => `${s.teleport.facing}@${s.teleport.x},${s.teleport.y}`), ticksBlocked: stuck }));
  if (missing.length || stuck || ticks > 1800) { console.log(`FAIL  ${missing.join('; ') || (stuck ? `the hero was blocked for ${stuck} ticks` : 'longer than 30 s')}`); process.exit(1); }
  console.log('PASS  idle, run, the three cuts, the heavy, the dodge and the dash strike seen in all 8 facings; the hero is never blocked');
}
