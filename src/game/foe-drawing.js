// Which drawing an enemy or boss shows. One place, so the page and the tools pick the same one. DOM-free.
//
// A lunge that met stone (enemies.js: `stop`) is drawn against it: of the drawings made for a wall
// (creatures.js: CREATURE_WALLS) it takes the loosest whose every pixel stands on ground this side
// of the stone. That is measured from the drawing itself, per facing and direction, not assumed.
// Addresses D-49's open note by stepping through an intermediate compression frame (`strike[1]`)
// as the centipede meets stone before holding the full wall-compressed coil (`strike[2]`).

import { CREATURE_ANIMS, CREATURE_SIZE, CREATURE_WALLS } from '../art/pieces/mictlan/creatures.js';
import { ENEMIES } from './fight-tuning.js';

/** directions are measured in steps of this (radians), so the same lunge always picks the same drawing */
const STEP = Math.PI / 32;
/** no plain drawing reaches this far ahead of its middle: with more room than this nothing is measured */
const FAR = 30;
const reaches = new Map();

/**
 * How far ahead of its anchor a drawing reaches along `dir`, on the ground (px): the furthest ground point
 * under any of its pixels. A pixel `h` above the floor stands over the ground `h` rows below it.
 * @param {import('../engine/pixelbuf.js').PixelBuf} buf @param {{ ox: number, oy: number }} size @param {number[]} dir
 */
export function reachOf(buf, size, dir) {
  let m = -Infinity;
  for (let v = 0; v < buf.h; v++) for (let u = 0; u < buf.w; u++) {
    if (!buf.covered(u, v)) continue;
    const a = (u + 0.5 - size.ox) * dir[0] + (v + 0.5 + buf.heightAt(u, v) - size.oy) * dir[1];
    if (a > m) m = a;
  }
  return m;
}

/** the clear ground from an enemy's middle to the stone its lunge met, along the lunge (px); Infinity if it met none */
export const roomAhead = (e) => (e.stop ? (e.stop.x - e.x) * e.stop.dir[0] + (e.stop.y - e.y) * e.stop.dir[1] : Infinity);

/** the loosest drawing of this pose that fits the ground the enemy has ahead (0: the plain one) */
function wallFor(e, anim, frame, bufOf) {
  const walls = CREATURE_WALLS[e.kind], room = roomAhead(e);
  if (!walls || !bufOf || room > FAR) return 0;
  const bucket = Math.round(Math.atan2(e.stop.dir[1], e.stop.dir[0]) / STEP), dir = [Math.cos(bucket * STEP), Math.sin(bucket * STEP)];
  for (const wall of [0, ...walls]) {
    const k = `${e.kind}:${anim}:${frame}:${e.facing}:${wall}:${bucket}`;
    let r = reaches.get(k);
    if (r === undefined) { r = reachOf(bufOf(e.kind, anim, frame, e.facing, wall), CREATURE_SIZE[e.kind], dir); reaches.set(k, r); }
    if (r <= room + 1) return wall;
  }
  return walls[walls.length - 1];
}

/**
 * Which drawing an enemy or boss shows: [anim, frame, wall]. The wind-up changes pose the moment
 * its shape locks, so the promise is seen on the body too.
 * @param {any} e @param {(kind: string, anim: string, frame: number, facing: number, wall?: number) => any} [bufOf]
 *   the caller's baked drawings; without it the wall is always 0
 */
export function enemyDrawing(e, bufOf) {
  const A = CREATURE_ANIMS[e.kind] ?? CREATURE_ANIMS.centipede;
  const d = ENEMIES[e.kind];
  const a = e.attackSpec ?? d?.attack ?? { active: 8, recovery: 52 };
  let anim = 'move', frame = 0;
  if (e.state === 'roar' && A.roar) {
    anim = 'roar';
    frame = e.t < 18 ? 0 : Math.min(A.roar - 1, 1);
  } else if (e.state === 'tele') {
    anim = 'tele';
    frame = Math.min(A.tele - 1, e.tele?.locked ? 1 : 0);
  } else if (e.state === 'active') {
    anim = 'strike';
    if (e.kind === 'centipede' && A.strike >= 3) {
      // Smooth D-49 transition: stretched lunge (0) -> intermediate recoil/compression (1) -> full wall bunch (2)
      if (e.stop) {
        if (e.hitWallAt > 0 && e.t > e.hitWallAt + 1) frame = 2;
        else if (e.hitWallAt > 0 || roomAhead(e) <= 12) frame = 1;
        else frame = 0;
      } else {
        frame = e.t <= Math.ceil(a.active * 0.65) ? 0 : 1;
      }
    } else {
      frame = Math.min(A.strike - 1, Math.floor((e.t * A.strike) / Math.max(1, a.active)));
    }
  } else if (e.state === 'recover') {
    anim = 'recover';
    const rec = a.recovery ?? 50;
    frame = e.t < 8 || rec - e.t < 10 ? 0 : Math.min(A.recover - 1, 1);
    // against the stone it stays as it struck, front plates bunched, for the first beats of its recovery
    if (e.t < 8 && wallFor(e, 'strike', A.strike - 1, bufOf) > 0) { anim = 'strike'; frame = A.strike - 1; }
  } else if (e.state === 'stagger') {
    anim = 'recover';
    frame = e.t < 6 ? 0 : Math.min(A.recover - 1, 1);
  } else if (e.state === 'dead') {
    anim = 'recover';
    frame = 0;
  } else {
    const cadence = d?.flies ? 4 : e.boss ? (e.phase >= 2 ? 6 : 7) : 6;
    frame = Math.floor(e.age / cadence) % A.move;
  }
  return [anim, frame, anim === 'strike' || anim === 'recover' ? wallFor(e, anim, frame, bufOf) : 0];
}
