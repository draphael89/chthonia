// Actions, not keys. Sampled once per simulation tick; a tap shorter than a tick is
// latched so it is never lost. `script` drives the same actions from code (bots, captures).

export const BINDINGS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  attack: ['KeyJ', 'KeyX'],
  heavy: ['KeyK', 'KeyC'],
  dodge: ['Space', 'KeyL', 'ShiftLeft'],
  interact: ['KeyE', 'Enter'],
  view: ['KeyV'],
};
// Pause is not an action: actions are sampled inside the tick, and a paused game runs no
// ticks, so it could never be unpaused. src/game/game.js listens for KeyP directly.

/** a gamepad, standard mapping: buttons by index. The left stick or the d-pad moves. */
export const PAD = { attack: [2], heavy: [3], dodge: [0, 1, 5, 7], interact: [9] };
const PAD_DIRS = { up: 12, down: 13, left: 14, right: 15 }, DEAD = 0.34;

/**
 * @param {Window | null} [target]
 * @param {{canvas: HTMLCanvasElement, worldPoint: (x: number, y: number) => {x: number, y: number} | null, enabled?: () => boolean}} [pointer]
 */
export function createInput(target = typeof window !== 'undefined' ? window : null, pointer) {
  const actions = Object.keys(BINDINGS);
  const codeToAction = new Map();
  for (const a of actions) for (const c of BINDINGS[a]) codeToAction.set(c, a);
  const keys = new Set(), latched = new Set(), scripted = new Map();
  const cur = new Set(), prev = new Set();
  const presses = new Set(), clickPoints = new Map(), sampledPoints = new Map();
  const age = Object.fromEntries(actions.map((a) => [a, Infinity]));

  if (target) {
    target.addEventListener('keydown', (e) => {
      const a = codeToAction.get(e.code);
      // Cmd/Ctrl/Alt+key is a browser or OS shortcut, not a move
      if (!a || e.target?.closest?.('button, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((a === 'attack' || a === 'heavy') && pointer?.enabled?.() === false) return;
      e.preventDefault();
      if (!e.repeat) { keys.add(e.code); latched.add(a); clickPoints.delete(a); }
    });
    // macOS sends no keyup for keys released while Cmd is held, so drop them all when Cmd lifts
    target.addEventListener('keyup', (e) => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.code); });
    target.addEventListener('blur', () => { keys.clear(); latched.clear(); clickPoints.clear(); });
  }

  if (pointer) {
    const { canvas, worldPoint } = pointer;
    // mousedown fires for each button even when the other is still held.
    canvas.addEventListener('mousedown', (event) => {
      if ((event.button !== 0 && event.button !== 2) || event.metaKey || event.altKey || pointer.enabled?.() === false) return;
      const point = worldPoint(event.clientX, event.clientY);
      if (!point) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      const action = event.button === 2 || event.ctrlKey ? 'heavy' : 'attack';
      latched.add(action);
      clickPoints.set(action, point);
    });
    canvas.addEventListener('contextmenu', (event) => {
      if (pointer.enabled?.() !== false && !event.metaKey && !event.altKey && worldPoint(event.clientX, event.clientY)) event.preventDefault();
    });
  }

  /** what the pad is holding this tick: actions, and the stick as a vector (null when centred or absent) */
  const pad = { down: new Set(), stick: null };
  function readPad() {
    pad.down.clear(); pad.stick = null;
    const gp = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected && g.mapping === 'standard') : null;
    if (!gp) return;
    for (const [a, list] of Object.entries(PAD)) if (list.some((i) => gp.buttons[i]?.pressed)) pad.down.add(a);
    for (const [a, i] of Object.entries(PAD_DIRS)) if (gp.buttons[i]?.pressed) pad.down.add(a);
    const x = gp.axes[0] ?? 0, y = gp.axes[1] ?? 0, l = Math.hypot(x, y);
    if (l > DEAD) pad.stick = { x: x / l, y: y / l };
  }
  const held = (a) => BINDINGS[a].some((c) => keys.has(c)) || pad.down.has(a) || (scripted.get(a) ?? 0) !== 0;

  const input = {
    /** call once at the start of every tick */
    update() {
      readPad();
      prev.clear(); for (const a of cur) prev.add(a);
      cur.clear(); presses.clear(); sampledPoints.clear();
      for (const a of actions) {
        if (held(a) || latched.has(a)) cur.add(a);
        if (latched.has(a) || (cur.has(a) && !prev.has(a))) presses.add(a);
        if (clickPoints.has(a)) sampledPoints.set(a, clickPoints.get(a));
        const s = scripted.get(a);
        if (s > 0) scripted.set(a, s - 1 === 0 ? 0 : s - 1);
      }
      latched.clear(); clickPoints.clear();
      for (const a of actions) age[a] = presses.has(a) ? 0 : age[a] + 1;
    },
    // Resuming samples held buttons as already down. Actions tapped in pause menus expire there.
    discardPending() {
      latched.clear(); clickPoints.clear(); sampledPoints.clear(); presses.clear();
      readPad();
      cur.clear();
      for (const action of actions) if (held(action)) cur.add(action);
    },
    down: (a) => cur.has(a),
    pressed: (a) => presses.has(a),
    /** World pixel clicked for this press. Keys and gamepad presses use aim assist. */
    point: (a) => sampledPoints.get(a) ?? null,
    /** pressed within the last `ticks` ticks and not consumed */
    buffered: (a, ticks = 6) => age[a] <= ticks,
    consume: (a) => { age[a] = Infinity; },
    /** movement as a unit-or-zero vector */
    axis() {
      let x = (cur.has('right') ? 1 : 0) - (cur.has('left') ? 1 : 0), y = (cur.has('down') ? 1 : 0) - (cur.has('up') ? 1 : 0);
      const l = Math.hypot(x, y);
      if (l > 0) { x /= l; y /= l; return { x, y }; }
      // no key or d-pad direction: the stick, in any direction it points (the hero still faces one of eight)
      return pad.stick ? { ...pad.stick } : { x: 0, y: 0 };
    },
    script: {
      /** hold until released (-1), or for n ticks */
      hold: (a, ticks = -1) => { if (!(a in BINDINGS)) throw new Error(`unknown action '${a}'`); scripted.set(a, ticks < 0 ? -1 : Math.ceil(ticks)); },
      release: (a) => scripted.set(a, 0),
      tap: (a, ticks = 1) => input.script.hold(a, ticks),
      releaseAll: () => scripted.clear(),
    },
  };
  return input;
}
