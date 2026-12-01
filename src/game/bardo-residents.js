// Everyone in this camp is a fellow traveller. A resident's place opens when the player
// comes home from a descent. Visiting the camp or reloading the page never advances it.
import { bakeArt } from '../art/registry.js';
import { RESIDENT_ANCHOR } from '../art/pieces/bardo/residents.js';

const SAVE_KEY = 'chthonia.bardo.v1';
const ROSTER = [
  { id: 'keeper', name: 'Nell', role: 'Lampkeeper', arrives: 0 },
  { id: 'smith', name: 'Orris', role: 'Smith', arrives: 1 },
  { id: 'weaver', name: 'Fen', role: 'Weaver', arrives: 2 },
  { id: 'pilot', name: 'Vale', role: 'Star pilot', arrives: 3 },
];

function validReturns(n) {
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

export function loadBardoProgress() {
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(SAVE_KEY));
    return { returns: validReturns(saved?.returns) };
  } catch {
    return { returns: 0 };
  }
}

/** Call once when a run ends. Keep playing in memory when storage is unavailable. */
export function recordBardoReturn(progress) {
  const previous = Math.max(validReturns(progress.returns), loadBardoProgress().returns);
  const next = { returns: Math.min(Number.MAX_SAFE_INTEGER, previous + 1) };
  try { globalThis.localStorage.setItem(SAVE_KEY, JSON.stringify(next)); } catch { /* session only */ }
  return next;
}

/** @param {{ returns:number }} progress @param {Record<string,{x:number,y:number}>} anchors */
export function bardoResidents(progress, anchors) {
  return ROSTER.filter(r => progress.returns >= r.arrives).map(r => ({ ...r, ...anchors[r.id] }));
}

export function nearestResident(residents, x, y) {
  let nearest = null, distance = 30;
  for (const resident of residents) {
    const d = Math.hypot(x - resident.x, y - resident.y);
    if (d <= distance) { nearest = resident; distance = d; }
  }
  return nearest;
}

// Nell remembers who has arrived and directs the traveller to a corner worth revisiting.
const NEWS = [
  'There’s tea in the pot. When you’re ready, take the east path to the gate.',
  'Hear that tapping west of here? Orris found us. He’s unpacked his hammer.',
  'See that blue thread? Follow it east. Fen has taken the old pavilion.',
  'Vale’s down by the gate. First pilot I ever met who gets seasick.',
];
const VOICES = {
  keeper: [
    'One cup for me, one for whoever comes up the path. I used to count wrong.',
    'Sit by me as long as you like. The wick’s good for hours.',
  ],
  smith: [
    'I came for the sound of a kettle. Been a long time since I heard one boil.',
    'Try a quick cut, then roll away. A big swing needs room to finish.',
    'This nick in the hammer? My daughter tried to mend an iron boot with it.',
  ],
  weaver: [
    'Hold the blue end a moment. There. Now this tear won’t run any farther.',
    'Nell left room for one blanket. I think we’ll need four.',
    'Every time you come home I put a knot in the hem. Feel them?',
  ],
  pilot: [
    'I used to steer by that little double star. Good to see a familiar face.',
    'Orris made the new brass ring. The old lens still has salt around its rim.',
    'When the clouds lift, come stand here with me. You can see both banks.',
  ],
};

/** Repeated conversation at the same camp cycles, leaving room to linger with someone. */
export function residentLine(resident, progress, visitIndex = 0) {
  const lines = VOICES[resident.id];
  if (resident.id === 'keeper') {
    const i = visitIndex % (lines.length + 1);
    return i === 0 ? NEWS[Math.min(progress.returns, NEWS.length - 1)] : lines[i - 1];
  }
  return lines[visitIndex % lines.length];
}

/** The figure's feet are the depth-sort origin. GPU textures use the game's sprite cache. */
export function residentSprite(resident, ticks, sprite) {
  const beat = (ticks + resident.arrives * 57) % 222;
  const frame = beat < 100 ? 0 : beat < 151 ? 1 : beat < 174 ? 2 : 1;
  const art = 'bardo.' + resident.id;
  return {
    sprite: sprite(art + ':' + frame, () => bakeArt(art, { frame })),
    x: resident.x - RESIDENT_ANCHOR.x, y: resident.y - RESIDENT_ANCHOR.y, sortY: resident.y,
  };
}
