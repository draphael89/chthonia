// The dog on the far bank. It has been waiting for a traveller, and it tells two things apart:
// someone passing along the bank, and someone coming to the water. A passer-by gets a glance (a
// seated ear turned their way, no sound). Whoever walks onto the approach between the torches gets
// the welcome: the dog rises, steps to the water's edge, and the arrival is heard, once.
// After that it keeps you quiet company at the edge for as long as you stay about, and sits down
// again when you have been gone a while; coming back, it gets up for you without the fanfare.
// It welcomes nobody while the bank is fighting: in a descent it comes to the water only once the
// bank is quiet (D-51), and until then a traveller on the approach gets the glance and no more.
// DOM-free and driven by the tick: the fight simulation owns the dog, and the page draws it.

export const DOG = {
  /** a traveller this near is noticed: a circle centred `dy` below the landing's tip */
  notice: { dy: 12, r: 34 },
  /** a traveller on the approach is welcomed: an ellipse centred `dy` below the tip, between the torches */
  approach: { dy: 8, rx: 22, ry: 20 },
  /** ticks the ear stays turned after the traveller was last near (a dodge through still earns a glance you can see) */
  glance: 24,
  /** ticks to get up; ticks to reach the edge; how far that is (px) */
  rise: 22, come: 40, step: [12, 4],
  /** at the edge it stays while the traveller is within this of the tip, and for this many ticks after */
  stay: 110, leave: 300,
};

export function createDog() {
  return { state: 'wait', t: 0, ox: 0, oy: 0, greeted: false, away: 0, glance: 0 };
}

/** is the traveller near enough to be noticed / on the approach? `tip`: the landing's tip (room.sockets.crossing) */
export const noticed = (hero, tip) => Math.hypot(hero.x - tip.x, hero.y - (tip.y + DOG.notice.dy)) < DOG.notice.r;
export const approaching = (hero, tip) => Math.hypot((hero.x - tip.x) / DOG.approach.rx, (hero.y - (tip.y + DOG.approach.dy)) / DOG.approach.ry) < 1;

/**
 * One tick of the dog. Asked every tick with where the traveller is, so a run or a dodge onto the
 * approach is answered on the tick it gets there: nothing has to be held or pressed.
 * @param {ReturnType<typeof createDog>} dog @param {{ x: number, y: number }} hero @param {{ x: number, y: number }} tip
 * @param {boolean} [welcome] false while the bank is fighting: the approach is only noticed, never welcomed
 * @returns {string[]} the sounds to play this tick: 'dogStir' when it gets up, 'arrive' the first time only
 */
export function updateDog(dog, hero, tip, welcome = true) {
  const near = noticed(hero, tip), sounds = [];
  dog.t++;
  if (dog.state === 'wait') {
    dog.glance = near ? DOG.glance : Math.max(0, dog.glance - 1);
    if (welcome && approaching(hero, tip)) {
      dog.state = 'rise'; dog.t = 0; dog.glance = 0; sounds.push('dogStir');
      if (!dog.greeted) { dog.greeted = true; sounds.push('arrive'); }
    }
  } else if (dog.state === 'rise') { if (dog.t >= DOG.rise) { dog.state = 'come'; dog.t = 0; } }
  else if (dog.state === 'come') {
    const k = Math.min(1, dog.t / DOG.come); dog.ox = Math.round(DOG.step[0] * k); dog.oy = Math.round(DOG.step[1] * k);
    if (k >= 1) { dog.state = 'edge'; dog.t = 0; }
  } else if (dog.state === 'edge') {
    dog.away = near || Math.hypot(hero.x - tip.x, hero.y - tip.y) < DOG.stay ? 0 : dog.away + 1;
    if (dog.away > DOG.leave) { dog.state = 'back'; dog.t = 0; }
  } else if (dog.state === 'back') {
    const k = 1 - Math.min(1, dog.t / DOG.come); dog.ox = Math.round(DOG.step[0] * k); dog.oy = Math.round(DOG.step[1] * k);
    if (k <= 0) { dog.state = 'wait'; dog.t = 0; dog.away = 0; }
  }
  return sounds;
}

/**
 * Which drawing of the dog (0 to 2 sitting: watching, an ear turned, a blink; 3 and 4 standing, the
 * tail one way then the other). `t`: the room's tick, for the idle fidgets and the tail.
 */
export function dogDrawing(dog, t) {
  if (dog.state === 'wait') {
    if (dog.glance > 0) return 1;                                  // it has noticed you
    const k = t % 430; return k >= 200 && k < 207 ? 2 : k >= 318 && k < 344 ? 1 : 0;   // on its own: a blink, an ear
  }
  if (dog.state === 'rise') return dog.t < 9 ? 1 : 3;
  return 3 + (Math.floor(t / (dog.state === 'edge' ? 12 : 6)) % 2);
}
