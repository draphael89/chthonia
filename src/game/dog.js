// The tawny river dog (coci) on the far bank (FC 3 App. fols. 26r–26v).
// In the Near Bank, it tells two things apart: someone passing along the bank (a quiet glance,
// seated ear turned, no sound) and someone walking onto the approach between the torches
// (it rises, steps to the water's edge, and the arrival is heard once).
// In the Ford of Xochitonal after Xochitonal falls, startCrossing + updateCrossingDog play the
// climactic Crossing Sequence: the dog plunges into the dark river and swims across to carry
// the Wayfarer over. DOM-free and driven strictly by 60 Hz ticks.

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
  /** climactic Ford of Xochitonal crossing timings (in 60 Hz ticks) */
  plunge: 22, swim: 96,
};

export function createDog() {
  return {
    state: 'wait',
    t: 0,
    ox: 0,
    oy: 0,
    greeted: false,
    away: 0,
    glance: 0,
    // Crossing sequence fields (Ford of Xochitonal post-boss victory)
    crossing: false,
    crossed: false,
    inWater: false,
    splash: false,
    swimPhase: 0,
    startOx: 0,
    startOy: 0,
  };
}

/** is the traveller near enough to be noticed / on the approach? `tip`: the landing's tip (room.sockets.crossing) */
export const noticed = (hero, tip) => !!tip && Math.hypot(hero.x - tip.x, hero.y - (tip.y + DOG.notice.dy)) < DOG.notice.r;
export const approaching = (hero, tip) => !!tip && Math.hypot((hero.x - tip.x) / DOG.approach.rx, (hero.y - (tip.y + DOG.approach.dy)) / DOG.approach.ry) < 1;

/**
 * One tick of the dog in the Near Bank (or pre-victory Ford). Asked every tick with where the
 * traveller is, so a run or a dodge onto the approach is answered on the tick it gets there.
 * @param {ReturnType<typeof createDog>} dog @param {{ x: number, y: number }} hero @param {{ x: number, y: number } | undefined | null} tip
 * @returns {string[]} the sounds to play this tick: 'dogStir' when it gets up, 'arrive' the first time only
 */
export function updateDog(dog, hero, tip) {
  if (!tip) return [];
  const near = noticed(hero, tip), sounds = [];
  dog.t++;
  if (dog.state === 'wait') {
    dog.glance = near ? DOG.glance : Math.max(0, dog.glance - 1);
    if (approaching(hero, tip)) {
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
 * Begin the climactic post-Xochitonal Crossing Sequence in the Ford of Xochitonal:
 * the tawny river dog recognizes the Wayfarer and plunges into the dark water to carry them over.
 * @param {ReturnType<typeof createDog>} dog
 */
export function startCrossing(dog) {
  if (dog.crossing) return;
  dog.crossing = true;
  dog.crossed = false;
  dog.inWater = false;
  dog.splash = false;
  dog.swimPhase = 0;
  dog.startOx = dog.ox;
  dog.startOy = dog.oy;
  dog.state = 'plunge';
  dog.t = 0;
  dog.glance = 0;
}

/**
 * Advance one 60 Hz tick of the post-Xochitonal Crossing Sequence.
 * @param {ReturnType<typeof createDog>} dog
 * @param {{ x: number, y: number }} hero
 * @param {{ dogX?: number, dogY?: number, landingX?: number, landingY?: number, x?: number, y?: number, dx?: number, dy?: number } | null} [fordTarget]
 * @returns {string[]} audio cues triggered this tick ('dogStir', 'arrive', 'step')
 */
export function updateCrossingDog(dog, hero, fordTarget = null) {
  if (!dog.crossing) return [];
  const sounds = [];
  dog.t++;
  dog.splash = false;

  // Target delta from the dog's far-bank socket to the near landing tip beside the Wayfarer
  let targetDx = 14;
  let targetDy = 38;
  if (fordTarget) {
    if (typeof fordTarget.dx === 'number' && typeof fordTarget.dy === 'number') {
      targetDx = fordTarget.dx;
      targetDy = fordTarget.dy;
    } else if (typeof fordTarget.dogX === 'number' && typeof fordTarget.dogY === 'number') {
      const lx = fordTarget.landingX ?? hero?.x ?? fordTarget.dogX + 14;
      const ly = fordTarget.landingY ?? (fordTarget.dogY + 38);
      targetDx = lx - fordTarget.dogX;
      targetDy = ly - fordTarget.dogY;
    } else if (typeof fordTarget.x === 'number' && typeof fordTarget.y === 'number' && fordTarget.dogBase) {
      targetDx = fordTarget.x - fordTarget.dogBase.x;
      targetDy = fordTarget.y - fordTarget.dogBase.y;
    }
  }

  const waterEntryDx = dog.startOx + targetDx * 0.25;
  const waterEntryDy = dog.startOy + Math.min(12, targetDy * 0.3);

  if (dog.state === 'plunge') {
    if (dog.t === 1) {
      sounds.push('dogStir');
      if (!dog.greeted) { dog.greeted = true; sounds.push('arrive'); }
    }
    const k = Math.min(1, dog.t / DOG.plunge);
    const arc = Math.sin(k * Math.PI) * 5;
    dog.ox = Math.round(dog.startOx + (waterEntryDx - dog.startOx) * k);
    dog.oy = Math.round(dog.startOy + (waterEntryDy - dog.startOy) * k - arc);
    if (k >= 1) {
      dog.state = 'swim';
      dog.t = 0;
      dog.inWater = true;
      dog.splash = true;
      sounds.push('step');
    }
  } else if (dog.state === 'swim') {
    dog.swimPhase++;
    const k = Math.min(1, dog.t / DOG.swim);
    // smooth ease-in-out across the dark river current with subtle swim bob
    const ease = k * k * (3 - 2 * k);
    const bob = Math.round(Math.sin(dog.swimPhase * 0.22) * 1.4);
    dog.ox = Math.round(waterEntryDx + (targetDx - waterEntryDx) * ease);
    dog.oy = Math.round(waterEntryDy + (targetDy - waterEntryDy) * ease + bob);
    if (dog.t % 28 === 0) { dog.splash = true; sounds.push('step'); }
    if (k >= 1) {
      dog.state = 'meet';
      dog.t = 0;
      dog.inWater = false;
      dog.crossed = true;
      dog.ox = Math.round(targetDx);
      dog.oy = Math.round(targetDy);
      sounds.push('arrive');
    }
  } else if (dog.state === 'meet') {
    dog.inWater = false;
    dog.crossed = true;
  }

  return sounds;
}

/**
 * Which drawing of the dog:
 *  0–2 sitting (watching, an ear turned, a blink)
 *  3–4 standing (tail one way then the other)
 *  5–6 optional swimming poses (used during 'swim' when maxPose >= 6)
 * `t`: the room's tick, for idle fidgets and tail wag.
 */
export function dogDrawing(dog, t, maxPose = 4) {
  if (dog.state === 'wait') {
    if (dog.glance > 0) return 1;                                  // it has noticed you
    const k = t % 430; return k >= 200 && k < 207 ? 2 : k >= 318 && k < 344 ? 1 : 0;   // on its own: a blink, an ear
  }
  if (dog.state === 'rise') return dog.t < 9 ? 1 : 3;
  if (dog.state === 'plunge') return 3 + (Math.floor(t / 4) % 2);
  if (dog.state === 'swim') return maxPose >= 6 ? 5 + (Math.floor(t / 8) % 2) : 3 + (Math.floor(t / 6) % 2);
  if (dog.state === 'meet') return 3 + (Math.floor(t / 6) % 2);
  return 3 + (Math.floor(t / (dog.state === 'edge' ? 12 : 6)) % 2);
}
