// The camp rests on a shelf above a cloud sea. A road joins the forge, the old hearth,
// the cloth pavilion and the descent. The same shelf edges and prop footprints govern
// the picture and the walking map. All space and art are measured in world pixels.
import { PixelBuf } from '../engine/pixelbuf.js';
import { RAMPS } from '../engine/palette.js';
import { createRng, hashInts, vnoise } from '../engine/rng.js';
import { brush, paintLandmark } from '../art/pieces/bardo/landmarks.js';

const W = 1104,
  H = 328;
const { indigo: I, turq: T, umber: U, obsidian: O, water: C, bone: B, silt: S, stone: K } = RAMPS;
const ROAD = [
  [12, 164], [102, 165], [151, 153], [230, 158], [300, 171], [367, 168],
  [417, 161], [501, 154], [579, 162], [652, 167], [714, 158], [789, 158],
  [852, 169], [910, 170], [949, 159], [983, 162], [1088, 163],
];

const OVERLOOK = { x: 834, y: 278, rx: 82, ry: 27 };
const cliffBreak = (y) => 547 + Math.round(4 * Math.sin(y * 0.075) + (y - 162) * 0.2);
const lookoutStairX = (y) => 834 - Math.round(4 * Math.sin((y - 215) * 0.06));
function onLookout(x, y) {
  const { x: cx, y: cy, rx, ry } = OVERLOOK;
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
}

function roadY(x) {
  let i = 1;
  while (i < ROAD.length - 1 && ROAD[i][0] < x) {
    i++;
  }
  const [ax, ay] = ROAD[i - 1],
    [bx, by] = ROAD[i];
  return ay + (by - ay) * Math.max(0, Math.min(1, (x - ax) / (bx - ax)));
}

/** A fixed set of landmarks lets returning players remember where each new neighbour lives. */
export function buildBardo(seed = 1) {
  const sockets = {
    entrance: { x: 370, y: 166 },
    fire: { x: 335, y: 143 },
    crossing: { x: 949, y: 166 },
    lookout: { x: 834, y: 280 },
    residents: {
      keeper: { x: 395, y: 151 },
      smith: { x: 143, y: 148 },
      weaver: { x: 712, y: 150 },
      pilot: { x: 864, y: 180 },
    },
  };
  const north = new Int16Array(W),
    south = new Int16Array(W);
  const solid = new Uint8Array(W * H),
    cover = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    const f = Math.pow(Math.min(1, Math.abs(x - 550) / 550), 14);
    north[x] = Math.round(108 + 6 * Math.sin(x * 0.027) + 5 * Math.sin(x * 0.011) + vnoise(19, x, 0, 11) * 4 + f * 23);
    south[x] = Math.round(211 + 5 * Math.sin(x * 0.018) + 5 * Math.sin(x * 0.037) + vnoise(22, x, 0, 11) * 4 - f * 24);
    for (let y = 0; y < H; y++) {
      const main = x >= 10 && x <= W - 11 && y >= north[x] + 3 && y <= south[x] - 3;
      const gap = Math.abs(x - cliffBreak(y)) < 12 && Math.abs(y - roadY(x)) > 16;
      const stairs = y >= 198 && y <= 263 && Math.abs(x - lookoutStairX(y)) <= 11;
      if (!((main && !gap) || stairs || onLookout(x, y))) {
        solid[x + y * W] = 1;
      }
    }
  }

  const props = [];
  function place(kind, x, y, footprint, variant = 0) {
    props.push({ kind, x, y, variant });
    if (!footprint) {
      return;
    }
    const [rx, ry] = footprint;
    for (let yy = -ry; yy <= ry; yy++) {
      for (let xx = -rx; xx <= rx; xx++) {
        if ((xx / rx) ** 2 + (yy / ry) ** 2 <= 1 && x + xx >= 0 && x + xx < W && y + yy >= 0 && y + yy < H) {
          solid[(y + yy) * W + x + xx] = 1;
        }
      }
    }
  }
  place('pavilion', 74, 137, [30, 7]);
  place('forge', 119, 142, [20, 7]);
  place('tree', 286, 139, [12, 6]);
  place('tent', 427, 135, [28, 8]);
  place('hearth', sockets.fire.x, sockets.fire.y, [12, 4]);
  place('strings', 372, 125);
  place('bedroll', 378, 138);
  place('bedroll', 416, 146);
  place('pavilion', 676, 139, [37, 7]);
  place('loom', 747, 137, [22, 4]);
  place('scope', 871, 200, [7, 4]);
  place('harp', 816, 271, [11, 3]);
  place('sign', 485, 181, [2, 2]);
  place('arch', 949, 150);
  for (const x of [920, 978]) {
    for (let y = 141; y <= 152; y++) {
      for (let xx = x - 7; xx <= x + 7; xx++) {
        solid[y * W + xx] = 1;
      }
    }
  }
  for (const [x, y] of [
    [181, 134], [484, 145], [590, 146], [806, 143], [907, 153], [991, 153],
  ]) {
    place('post', x, y, [2, 2]);
  }
  for (const [x, y] of [
    [189, 184], [585, 184], [814, 188], [1008, 172],
  ]) {
    place('cairn', x, y, [4, 2]);
  }
  for (const [x, y, v] of [
    [14, 149, 1], [47, 198, 1], [159, 202, 2], [208, 129, 1], [241, 210, 2], [299, 211, 1],
    [453, 216, 2], [490, 121, 1], [527, 214, 1], [570, 119, 2], [622, 212, 2], [785, 207, 1],
    [839, 119, 1], [893, 211, 2], [1023, 132, 2], [1064, 198, 1],
  ]) {
    place('fern', x, y, null, v);
  }
  return {
    id: 'bardo.camp',
    seed: seed >>> 0,
    w: W,
    h: H,
    camMaxY: H - 216,
    cameraY: (y, viewH) => Math.max(0, Math.min(H - viewH, y - 14 - viewH / 2, 24 + Math.max(0, y - 183))),
    waterline: 103,
    north,
    south,
    sockets,
    props,
    solid,
    cover,
  };
}

// Overlapping broken arcs, hand-stepped mountain faces and drifting islands give the
// northern view depth. At camp the ringed moon sits behind the tent, opposite the tree.
function horizon(buf, rng) {
  const p = brush(buf);
  for (const [y, to, c] of [
    [0, 29, I[0]],
    [29, 51, I[1]],
    [51, 65, I[2]],
    [65, 82, I[3]],
    [82, 104, I[4]],
    [104, 118, I[3]],
    [118, H, C[2]],
  ]) {
    p.rect(0, y, W, to - y, c);
  }
  for (let x = 0; x < W; x += 2) {
    const y = 64 + Math.round(4 * Math.sin(x * 0.023) + 2 * Math.sin(x * 0.043));
    p.rect(x, 60, 2, Math.max(1, y - 60), I[2]);
    p.rect(x, y, 2, 15, I[3]);
  }
  for (const [x, y, len, rise, c] of [
    [-130, 45, 340, 23, I[3]],
    [89, 46, 296, -16, I[2]],
    [343, 36, 217, -22, T[2]],
    [475, 34, 318, 16, I[3]],
    [665, 49, 350, -28, T[2]],
    [909, 34, 290, 11, I[2]],
  ]) {
    let last;
    for (let off = 0; off < len; off += 3) {
      const t = off / len,
        ym = y + rise * t + Math.sin(Math.PI * t) * 10;
      const height = Math.max(1, Math.ceil(Math.sin(Math.PI * t) * 9 + Math.sin(t * Math.PI * 4)));
      p.rect(x + off, Math.floor(ym - height), 3, height, c);
      if (last && t > 0.16 && t < 0.81 && Math.floor(t * 21) % 6 < 4) {
        p.line(last[0], last[1], x + off, ym, T[3]);
      }
      last = [x + off, ym];
    }
  }
  for (let i = 0; i < 230; i++) {
    const x = rng.int(0, W - 1),
      y = rng.int(1, 68);
    p.dot(x, y, rng.pick([I[3], I[3], I[4], K[4], O[4]]), 0.12);
    if (i % 23 === 0) {
      p.line(x - 2, y, x + 2, y, O[4]);
      p.line(x, y - 2, x, y + 2, O[4]);
      p.dot(x, y, B[4], 0.2);
    }
  }
  function orbital(cx, cy, rx, ry, tilt, from, to, c) {
    let prev;
    for (let a = from; a <= to; a += 0.025) {
      const u = rx * Math.cos(a),
        v = ry * Math.sin(a);
      const pt = [cx + u, cy + v + tilt * u];
      if (prev) {
        p.line(...prev, ...pt, c, 0.11);
      }
      prev = pt;
    }
  }
  orbital(466, 49, 45, 12, -0.25, 0, Math.PI * 2, I[4]);
  p.oval(466, 49, 24, 24, I[3]);
  p.oval(466, 49, 22, 22, O[4]);
  p.oval(464, 48, 19, 21, O[5]);
  // The moon's lit crescent has a stepped inner edge and bands of shadow within it.
  p.oval(460, 45, 18, 19, I[3]);
  p.oval(458, 42, 13, 14, I[2]);
  p.poly(
    [
      [445, 43], [447, 36], [455, 29], [464, 27], [471, 28], [465, 29],
      [455, 31], [450, 36],
    ],
    O[6],
    0.16
  );
  p.poly([[457, 59], [463, 61], [470, 60], [476, 55], [479, 51], [477, 59], [470, 66], [463, 67], [455, 64]], O[4]);
  p.line(477, 41, 480, 45, B[4]);
  p.line(475, 37, 477, 39, O[5]);
  orbital(466, 49, 42, 9, -0.25, -0.08, Math.PI * 0.92, B[4]);
  orbital(466, 49, 43, 9, -0.25, 0.16, Math.PI * 0.5, O[6]);
  p.oval(509, 34, 2, 2, B[4]);
  p.dot(509, 33, B[6]);
  // Distant ranges. One pale plane and one shadow plane define each peak.
  for (let layer = 0; layer < 2; layer++) {
    const far = layer === 0,
      base = far ? 94 : 105,
      tight = far ? 32 : 19;
    let x = -40;
    while (x < W + 40) {
      const width = rng.int(tight, tight * 3),
        height = rng.int(far ? 8 : 13, far ? 35 : 29),
        peak = Math.round(width * rng.range(0.32, 0.7));
      const y = base - height;
      p.poly([
        [x, base], [x + peak * 0.45, base - height * 0.43], [x + peak * 0.6, base - height * 0.41],
        [x + peak, y], [x + width * 0.77, base - height * 0.35], [x + width, base + 1],
      ], far ? I[3] : C[3]);
      p.poly([
        [x + peak, y], [x + peak + 4, base - height * 0.53], [x + peak + 1, base - height * 0.42],
        [x + width * 0.8, base - height * 0.18], [x + width, base], [x + width * 0.7, base],
        [x + peak - 4, base - height * 0.32], [x + peak + 1, base - height * 0.58],
      ], far ? I[2] : C[2]);
      x += width * 0.76;
    }
    p.rect(0, base, W, 8, far ? I[3] : C[3]);
  }
  // Flecks of other land, held above the mist by long shards.
  for (const [x, y, w] of [
    [48, 63, 27], [174, 77, 15], [530, 67, 38], [775, 63, 30], [850, 81, 15], [988, 56, 32],
    [1047, 74, 17],
  ]) {
    p.poly([
      [x - w, y], [x - w * 0.76, y - 3], [x - w * 0.38, y - 3], [x - 3, y - 5], [x + w * 0.48, y - 4],
      [x + w, y - 1], [x + w * 0.6, y + 2], [x + w * 0.39, y + 7], [x + w * 0.17, y + 9], [x + w * 0.07, y + 15],
      [x - w * 0.1, y + 6], [x - w * 0.38, y + 8], [x - w * 0.57, y + 3],
    ], I[2]);
    p.poly([
      [x - w, y], [x - w * 0.58, y - 3], [x - 3, y - 5], [x + w * 0.53, y - 4], [x + w, y - 1],
      [x + w * 0.19, y], [x - 5, y - 1], [x - w * 0.35, y + 1],
    ], C[4]);
    p.rect(x - 4, y - 12, 2, 7, I[2]);
    p.rect(x - 3, y - 13, 4, 1, C[4]);
    p.line(x - w * 0.12, y + 3, x - w * 0.1, y + 7, I[3]);
  }
  for (let i = 0; i < 110; i++) {
    const x = rng.int(-20, W - 1),
      y = rng.int(87, 115),
      w = rng.int(3, 24);
    p.rect(x, y, w, 1, rng.pick([C[3], I[3], C[4]]));
  }
}

function trailStone(p, x, y, w, h, shade, rng) {
  const b = rng.int(2, 5);
  const shape = [
    [x - w, y], [x - w + b, y - h], [x + 2, y - h - 1], [x + w, y - h + 1], [x + w + 1, y], [x + w - b, y + 2],
    [x - w + 3, y + 2],
  ];
  p.poly(shape, shade);
  p.line(x - w + b + 1, y - h, x + 1, y - h - 1, shade === K[3] ? K[4] : O[3]);
}

function grass(p, x, y, size, colors, rng) {
  const [deep, mid, tip] = colors;
  const sweep = rng.chance(0.5) ? 1 : -1;
  p.poly([
    [x - size, y], [x - size - 3, y - 3], [x - 2, y - 2], [x - size - 1, y - size], [x, y - 3],
    [x + 2, y - size - 2], [x + 2, y - 3], [x + size + 1, y - 5], [x + size - 1, y],
  ], deep);
  p.line(x - 3, y - 3, x - 1, y - 2, mid);
  p.line(x + 1, y - 2, x + 2, y - size, mid);
  if (size > 4) {
    p.line(x + 3 * sweep, y - 4, x + 5 * sweep, y - 6, tip);
  }
}

function ground(buf, room, rng) {
  const { north, south } = room;
  const p = brush(buf);
  for (let x = 0; x < W; x++) {
    const edge = south[x],
      face = 9 + Math.floor(vnoise(37, x, 1, 16) * 18);
    for (let y = north[x] - 1; y < H; y++) {
      let c;
      if (y === north[x] - 1) {
        c = O[4];
      } else if (y < north[x] + 2) {
        c = T[3];
      } else if (y <= edge) {
        const texture = vnoise(211, x * 0.72, y, 22) * 0.7 + vnoise(733, x, y, 7) * 0.3;
        const d = Math.abs(y - roadY(x)) + (texture - 0.5) * 6;
        if (d < 10) {
          c = O[3];
        } else if (d < 13) {
          c = texture > 0.65 ? K[3] : O[2];
        } else if (d < 16) {
          c = C[2];
        } else if (y > edge - 5) {
          c = texture > 0.65 ? T[2] : C[2];
        } else {
          c = texture > 0.7 ? C[3] : texture > 0.39 ? C[2] : O[2];
        }
      } else if (y < edge + 3) {
        c = O[4];
      } else if (y < edge + face) {
        const value = vnoise(762, x + (y - edge) * 0.32, 0, 10);
        c = value > 0.66 ? I[3] : value > 0.45 ? O[2] : value > 0.29 ? I[2] : I[1];
      } else {
        const cloud = Math.sin(x * 0.014 + y * 0.068) + Math.sin(x * 0.027 - y * 0.092) * 0.4 + (y - 258) * 0.014;
        c = y < edge + face + 2 ? I[1] : cloud > 0.97 ? I[2] : cloud > -0.08 ? I[1] : I[0];
      }
      // The underside of each shelf falls away into the same distant cloud sea.
      buf.put(x, y, { c, e: 0.055 });
    }
  }
  // Far lip: angled shelves break the line of the bank.
  for (let x = 4; x < W - 6; x += rng.int(5, 11)) {
    const y = north[x],
      r = rng.int(3, 11);
    p.line(x - r, y + 1, x, y, rng.pick([T[3], O[4], T[2]]));
    if (rng.chance(0.5)) {
      p.line(x - 2, y - 1, x + 3, y - 3, C[4]);
    }
  }
  // Low ridges of vegetation are clustered in patches. The traversable path and the space
  // immediately around an interaction remain quiet enough to see feet and costume.
  for (let patch = 0; patch < 87; patch++) {
    const cx = rng.int(0, W - 1),
      nested = rng.int(4, 11),
      nearEdge = rng.chance(0.57);
    const cy = nearEdge
      ? rng.pick([north[cx] + rng.int(1, 15), south[cx] - rng.int(1, 16)])
      : rng.int(north[cx] + 9, south[cx] - 9);
    for (let i = 0; i < nested; i++) {
      const x = cx + rng.int(-16, 16),
        y = cy + rng.int(-5, 5);
      if (x < 0 || x >= W || y < north[x] || y > south[x] || Math.abs(y - roadY(x)) < 15) {
        continue;
      }
      const s = rng.int(2, 6);
      grass(p, x, y, s, rng.chance(0.75) ? [T[1], T[2], C[3]] : [C[2], C[3], C[4]], rng);
      if (i % 5 === 0) {
        const pr = rng.pick([I[4], O[4], T[4]]);
        p.rect(x + 2, y - s - 1, 2, 1, pr);
      }
    }
  }
  // Scattered blossoms, clustered in drifts instead of uniformly speckling the floor.
  for (const [cx, cy, r, col] of [
    [40, 175, 17, I], [212, 148, 20, T], [256, 181, 18, I], [310, 143, 13, U], [439, 179, 24, I],
    [562, 138, 16, T], [634, 192, 22, I], [798, 188, 19, T], [895, 189, 15, I], [1050, 147, 22, T],
  ]) {
    for (let j = 0; j < 26; j++) {
      const x = cx + rng.int(-r, r),
        y = cy + rng.int(-5, 5);
      p.line(x, y, x + 1, y - 3, T[2]);
      p.rect(x, y - 4, 2, 2, col[col === U ? 6 : 4]);
      if (j % 4 === 0) {
        p.rect(x + 2, y - 5, 2, 2, col[col === U ? 5 : 3]);
      }
    }
  }
  // Partly buried fieldstones form an irregular road, wider at the hearth and gate.
  // Uneven mortar joints and the slate's broken light-facing edges register footsteps.
  for (let side of [-1, 1]) {
    for (let x = 5; x < W - 14; x += rng.int(11, 23)) {
      const end = x + rng.int(6, 14),
        y = Math.round(roadY(x)) + side * rng.int(9, 11);
      p.line(x, y, end, Math.round(roadY(end)) + y - Math.round(roadY(x)), rng.pick([C[3], O[4], K[3]]));
    }
  }
  for (let row = -1; row <= 1; row++) {
    for (let x = 7 + rng.int(-5, 4); x < W - 7; x += rng.int(13, 23)) {
      if (rng.chance(0.2)) {
        continue;
      }
      const y = Math.round(roadY(x) + row * 5 + rng.int(-1, 1)),
        w = rng.int(4, 8);
      p.poly([
        [x - w, y], [x - w + 4, y - 2], [x + w - 3, y - 2], [x + w, y], [x + w - 3, y + 2], [x - w + 2, y + 2],
      ], rng.chance(0.5) ? K[3] : O[3]);
      p.line(x - w + 1, y + 1, x - w + 3, y + 2, O[2]);
      p.line(x - w + 3, y + 2, x + w - 3, y + 2, O[2]);
      if (rng.chance(0.28)) {
        p.line(x - w + 4, y - 2, x + 2, y - 2, K[4]);
      }
    }
  }
  // Fallen bronze leaves pool downwind of the old tree and mingle with the hearth.
  for (let j = 0; j < 45; j++) {
    const x = 282 + rng.int(-38, 47),
      y = 142 + rng.int(-4, 13),
      c = rng.pick([U[3], U[4], U[5], S[5]]);
    p.line(x, y, x + rng.int(1, 3), y - 1, c);
  }
  // The circular campsite is worn clear around a warm hearth.
  p.oval(335, 142, 35, 10, O[2]);
  p.oval(336, 143, 27, 8, S[3]);
  p.oval(333, 143, 18, 6, U[3]);
  for (let i = 0; i < 18; i++) {
    const a = (i * Math.PI) / 9,
      x = 335 + Math.cos(a) * 34,
      y = 142 + Math.sin(a) * 9;
    if (i % 5 !== 0) {
      trailStone(p, x, y, 4, 1, i % 3 ? K[3] : S[4], rng);
    }
  }
  // Light bands across the entrance landing continue through the arch as smaller steps.
  for (let i = 0; i < 5; i++) {
    const y = 150 + i * 3,
      w = 28 + i * 3;
    p.poly([
      [949 - w, y], [949 - w + 4, y - 2], [949 + w - 5, y - 2], [949 + w, y], [949 + w - 3, y + 2],
      [949 - w + 2, y + 2],
    ], i % 2 ? O[2] : K[2]);
    p.line(949 - w + 1, y, 949 + w - 1, y, i % 2 ? O[4] : K[3]);
    p.line(949 - w + 3, y, 949 - w + 10, y, O[5]);
  }
  for (let x = 7; x < W - 4; x += rng.int(4, 11)) {
    const y = south[x];
    p.line(x - 2, y + 1, x + 2, y, rng.chance(0.5) ? O[4] : T[3]);
    if (rng.chance(0.4)) {
      const l = rng.int(3, 11);
      p.line(x, y + 2, x - 1, y + l, T[2]);
      p.line(x - 1, y + l, x - 3, y + l + 3, T[2]);
      if (rng.chance(0.4)) {
        p.dot(x - 3, y + l + 3, T[4]);
      }
    }
  }
}

// Two crossings have different jobs. The wooden bridge leads east, and the cut steps
// lead down and out of the camp to a wind instrument on a separate island.
function crossings(buf, room, rng) {
  const p = brush(buf);
  for (let i = 0; i < 195; i++) {
    const x = rng.int(0, W - 1),
      y = rng.int(240, H - 1);
    if (y < room.south[x] + 28) {
      continue;
    }
    const c = rng.pick([I[2], I[3], C[3], I[4]]);
    p.rect(x, y, i % 4 ? 1 : 2, 1, c);
    if (i % 24 === 0) {
      p.rect(x - 2, y, 5, 1, I[3]);
      p.rect(x, y - 2, 1, 5, I[3]);
      p.dot(x, y, O[5]);
    }
  }
  // Seen from below the camp, the cloud sea has another range of islands far beneath
  // the player. Pale upper rims and dropping needles separate them from the near stone.
  for (const [x, y, w] of [
    [73, 271, 37], [235, 305, 50], [424, 268, 26], [618, 296, 58], [709, 277, 23], [1006, 297, 48],
  ]) {
    p.poly([
      [x - w, y], [x - w * 0.61, y - 2], [x - 4, y - 3], [x + 4, y - 6], [x + w * 0.5, y - 4], [x + w, y - 1],
      [x + w * 0.57, y + 1], [x + w * 0.29, y + 6], [x + w * 0.23, y + 12], [x + w * 0.12, y + 6], [x, y + 9],
      [x - w * 0.1, y + 5], [x - w * 0.35, y + 7], [x - w * 0.5, y + 3],
    ], I[1]);
    p.poly([
      [x - w, y], [x - w * 0.61, y - 2], [x - 4, y - 3], [x + 4, y - 6], [x + w * 0.5, y - 4], [x + w, y - 1],
      [x + w * 0.47, y], [x + w * 0.15, y - 2], [x - 4, y - 1], [x - w * 0.32, y + 1],
    ], I[3]);
    p.line(x + 6, y - 5, x + 14, y - 5, C[4]);
    // A trickle vanishes in layers of vapour beneath the furthest ledges.
    for (let j = 0; j < 13; j++) {
      if (j === 5 || j === 10) {
        continue;
      }
      p.rect(x - w * 0.22 + j * 0.14, y + j + 1, j < 5 ? 2 : 1, 1, j < 6 ? C[4] : I[3]);
    }
  }
  for (const [x, y, l] of [
    [29, 290, 35], [210, 276, 47], [252, 310, 12], [492, 280, 27], [632, 302, 34], [671, 272, 53],
    [883, 317, 43], [970, 286, 59], [1035, 310, 28],
  ]) {
    p.poly([
      [x, y], [x + l * 0.23, y - 1], [x + l * 0.34, y - 3], [x + l * 0.69, y - 3], [x + l * 0.79, y - 2],
      [x + l, y - 1], [x + l * 0.68, y - 1], [x + l * 0.55, y], [x + l * 0.37, y - 1], [x + l * 0.2, y + 1],
    ], I[3]);
    p.line(x + l * 0.44, y - 3, x + l * 0.58, y - 3, I[4]);
  }
  for (let y = 100; y < 233; y++) {
    const cx = cliffBreak(y),
      a = cx - 12,
      b = cx + 12;
    for (let x = a - 2; x <= b + 2; x++) {
      if (y < room.north[x] - 1 || y > room.south[x] + 12) {
        continue;
      }
      let color = I[1];
      if (x < a) {
        color = O[4];
      } else if (x < a + 4) {
        color = K[2];
      } else if (x < a + 7) {
        color = I[2];
      } else if (x > b) {
        color = T[2];
      }
      buf.put(x, y, { c: color, e: 0.06 });
    }
  }
  const deckX = cliffBreak(160);
  const y0 = 144,
    y1 = 177,
    x0 = deckX - 28,
    x1 = deckX + 30;
  p.rect(x0, y0, x1 - x0, y1 - y0, O[1]);
  p.rect(x0, y1 - 1, x1 - x0, 4, U[2]);
  for (let x = x0; x < x1; x += 5) {
    const y = y0 + rng.int(0, 1),
      w = 4 + rng.int(0, 1);
    p.rect(x, y, w, y1 - y, rng.pick([S[3], U[3], S[4]]));
    p.line(x, y + 1, x, y1 - 2, S[5]);
    p.line(x + 2, y + 9, x + 2, y + 13, S[3]);
    p.dot(x + 2, y + 2, U[2]);
    p.dot(x + 2, y1 - 2, U[2]);
  }
  for (const y of [y0, y1]) {
    for (const x of [x0, x1 - 3]) {
      const h = y === y0 ? 14 : 8;
      p.rect(x - 2, y - h, 4, h + 2, U[2]);
      p.line(x - 1, y - h, x - 1, y, S[5]);
      p.rect(x - 3, y - h - 1, 6, 2, O[4]);
    }
    for (let x = x0 + 1; x < x1 - 3; x++) {
      const t = (x - x0) / (x1 - x0),
        h = y === y0 ? 11 : 5;
      const yy = Math.round(y - h + 3.5 * Math.sin(t * Math.PI));
      p.dot(x, yy, S[5]);
      p.dot(x, yy + 1, U[2]);
    }
  }
  // A curved trail branches south through the turf before the first cut stair.
  for (let j = 0; j < 8; j++) {
    const x = 834 + Math.round(6 * Math.sin(j * 0.6)),
      y = 172 + j * 5;
    trailStone(p, x - 3, y, 7, 2, O[3], rng);
    trailStone(p, x + 7, y + 2, 4, 1, K[3], rng);
  }
  const shape = [
    [751, 280], [755, 271], [769, 261], [793, 253], [815, 254], [833, 250],
    [854, 252], [879, 255], [902, 262], [915, 272], [919, 281], [907, 289],
    [886, 295], [874, 300], [849, 305], [823, 308], [793, 304], [779, 298],
    [764, 293],
  ];
  p.poly(
    shape.map(([x, y]) => [x, y + 13]),
    I[0]
  );
  p.poly(
    shape.map(([x, y]) => [x, y + 8]),
    I[2]
  );
  p.poly(
    shape.map(([x, y]) => [x, y + 4]),
    K[2]
  );
  p.poly(shape, T[2]);
  p.poly(
    shape.map(([x, y]) => [834 + (x - 834) * 0.96, 278 + (y - 278) * 0.9]),
    C[2]
  );
  for (let j = 0; j < 75; j++) {
    const x = rng.int(755, 916),
      y = rng.int(254, 303);
    if (!onLookout(x, y) || Math.abs(x - 834) < 26) {
      continue;
    }
    grass(p, x, y, rng.int(3, 6), [T[1], T[2], T[3]], rng);
  }
  // A compass rose set into the stone base of the wind harp, open toward the abyss.
  p.oval(834, 282, 32, 11, O[3]);
  p.oval(834, 282, 30, 10, C[2]);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8,
      x = 834 + Math.cos(a) * 30,
      y = 282 + Math.sin(a) * 10;
    p.line(x, y, 834 + Math.cos(a) * (i % 4 ? 28 : 23), 282 + Math.sin(a) * (i % 4 ? 9 : 7), i % 4 ? K[4] : U[6]);
  }
  p.poly([[811, 282], [829, 280], [834, 274], [837, 280], [855, 282], [838, 284], [834, 290], [830, 284]], O[4]);
  p.poly([[812, 282], [834, 282], [834, 274], [831, 280]], K[4]);
  p.poly([[834, 282], [854, 282], [838, 284], [834, 289]], U[5]);
  for (let j = 0; j < 15; j++) {
    const y = 210 + j * 3,
      x = lookoutStairX(y),
      w = 14;
    p.poly([
      [x - w - 2, y], [x - w, y - 2], [x + w, y - 2], [x + w + 2, y], [x + w + 1, y + 2], [x - w - 1, y + 2],
    ], K[2]);
    p.line(x - w, y - 1, x + w, y - 1, j % 3 ? O[4] : K[4]);
    p.line(x - w - 2, y, x - w - 2, y + 2, I[3]);
    if (j % 3 === 0) {
      p.dot(x + w - 1, y - 1, T[5]);
      p.dot(x - w + 1, y - 1, T[5]);
    }
  }
}

function light(x, y, radius, color, intensity, options = {}) {
  return {
    x,
    y,
    z: options.z ?? 13,
    radius,
    color,
    intensity,
    flicker: options.flicker ?? 0,
    glow: options.glow ?? 0.035,
    embers: options.embers ?? 0,
    phase: (x % 43) / 43,
  };
}

export function bakeBardo(room) {
  const start = performance.now(),
    layer = new PixelBuf(W, H);
  const rng = createRng(hashInts(0x5fcb, room.seed));
  horizon(layer, rng);
  ground(layer, room, rng);
  crossings(layer, room, rng);
  const sprites = [],
    cels = new Map();
  for (const { kind, x, y, variant } of room.props) {
    const key = kind + variant;
    if (!cels.has(key)) {
      cels.set(key, paintLandmark(kind, hashInts(15, variant)));
    }
    const { buf, ax, ay, frames, frameTicks } = cels.get(key);
    sprites.push({
      art: 'bardo.' + kind,
      role: kind,
      buf,
      frames,
      frameTicks,
      phase: x % 13,
      x: x - ax,
      y: y - ay,
      px: x,
      py: y,
      sortY: y,
      id: 0,
      swayAmount: 0,
      baseY: ay,
    });
  }
  const lights = [
    light(335, 140, 65, 0xffad68, 0.84, { z: 16, glow: 0.16, flicker: 0.14, embers: 0.22 }),
    light(112, 139, 40, 0xff9d59, 0.51, { z: 9, flicker: 0.12 }),
    light(949, 139, 53, 0x86e2d7, 0.51, { z: 20, glow: 0.06, flicker: 0.03 }),
    light(428, 134, 30, 0xfed391, 0.32),
    light(816, 270, 48, 0x88e2cb, 0.38, { z: 17 }),
    ...room.props.filter((p) => p.kind === 'post').map((p) => light(p.x + 7, p.y - 14, 25, 0x8ee6d9, 0.33, { z: 9 })),
  ];
  const occ = { w: W, h: H, rgba: new Uint8Array(W * H * 4) };
  return { room, layer, sprites, lights, occ, ms: performance.now() - start };
}
