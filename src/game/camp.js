// The camp's rules: the traveller in the Bardo, walking, and the descent. Nothing is fought here.
// DOM-free and steppable like src/game/sim.js, so the Node checks drive the same code the page
// does. The page (src/game/game.js) draws it and hears it; this file only moves the traveller and
// says where they are and whether they have gone down.

import { STEP } from '../engine/loop.js';
import { createPlayer } from './player.js';
import { CAMP } from './fight-tuning.js';
import { terraceDist, bridgeDist } from '../world/bardo.js';

/** the walking input the traveller keeps once the descent has begun: due south, as if held */
const SOUTH = { x: 0, y: 1 };

/**
 * @param {{ room: ReturnType<import('../world/bardo.js').buildBardo>, woke: 'first' | 'fell' | 'crossed' }} o
 *   woke: how the traveller came to be beside the fire (the page's one line of text says it)
 */
export function createCamp(o) {
  const room = o.room;
  const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  const hearth = room.terraces.find((t) => t.id === 'hearth'), south = room.terraces.find((t) => t.id === 'descent');
  const hearthStair = room.bridges.find((b) => b.id === 'south'), down = room.bridges.find((b) => b.id === 'down');
  /** the keeper of the fire, if they are there: standing by them is noticed (the page's line says so) */
  const keeper = room.props.find((p) => p.role === 'resident:keeper');
  const player = createPlayer();
  const E = room.sockets.entrance;
  player.place(E.x, E.y); player.facing = 0;
  // in the waiting place the sword is put away
  player.bare = true;

  /** where the traveller's feet are, for the line of text (a terrace before a bridge, as groundAt asks) */
  const zoneAt = (x, y) => terraceDist(hearth, x, y) < 0 ? 'hearth'
    : terraceDist(south, x, y) < 0 ? 'south'
      : bridgeDist(hearthStair, x, y) < 0 ? 'stair'
        : bridgeDist(down, x, y) < 0 ? 'south' : 'elsewhere';
  /** the feet are on the stair down, far enough onto it that this is the way down being taken */
  const onDown = (x, y) => bridgeDist(down, x, y) < 0 && y >= room.sockets.descent.y + 8;

  const camp = {
    tick: 0,
    /** 'walk': the traveller's own; 'descending': going down, the picture going dark; 'gone': down */
    phase: /** @type {'walk' | 'descending' | 'gone'} */ ('walk'),
    /** ticks into the descent's fade, 0..CAMP.fade */
    fade: 0,
    player, woke: o.woke,
    /** where the traveller's feet are just now: 'hearth', 'stair' (the hearth's stair), 'south' (the south terrace or the stair down), 'elsewhere' */
    get zone() { return zoneAt(player.x, player.y); },
    /** who the traveller is standing by, within a couple of steps on the ground: 'keeper' or null */
    get near() { return keeper && Math.hypot(player.x - keeper.x, (player.y - keeper.y) * 2) < CAMP.near ? 'keeper' : null; },
    /** one tick. `input`: { axis, dodge } (a swing does nothing here) */
    step(input) {
      if (camp.phase === 'gone') return;
      camp.tick++;
      const going = camp.phase === 'descending';
      player.update(STEP, { axis: going ? SOUTH : input.axis, attack: false, heavy: false, dodge: going ? false : !!input.dodge, aim: null, aimGap: null, consume: () => {} }, solidAt);
      if (going) { camp.fade = Math.min(CAMP.fade, camp.fade + 1); if (camp.fade >= CAMP.fade) camp.phase = 'gone'; }
      else if (onDown(player.x, player.y)) camp.phase = 'descending';
    },
  };
  return camp;
}
