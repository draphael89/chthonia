// Camp scenery is drawn at native resolution. Coordinates in each drawing are relative
// to its feet, so a lantern, the hero and a roof all sort on the same ground plane.
import { PixelBuf } from '../../../engine/pixelbuf.js';
import { RAMPS } from '../../../engine/palette.js';
import { createRng } from '../../../engine/rng.js';

const {
  indigo: I,
  turq: T,
  ember: F,
  amber: A,
  umber: U,
  silt: S,
  obsidian: O,
  stone: K,
  bone: B,
  water: W,
  ash: V,
} = RAMPS;

export function brush(buf, dx = 0, dy = 0) {
  const spec = (c, e = 0.04) => ({ c, e });
  return {
    dot: (x, y, c, e) => buf.put(Math.round(dx + x), Math.round(dy + y), spec(c, e)),
    rect: (x, y, w, h, c, e) => buf.rect(Math.round(dx + x), Math.round(dy + y), w, h, spec(c, e)),
    line: (x, y, x1, y1, c, e) =>
      buf.line(Math.round(dx + x), Math.round(dy + y), Math.round(dx + x1), Math.round(dy + y1), spec(c, e)),
    oval: (x, y, rx, ry, c, e) => buf.ellipse(dx + x, dy + y, rx, ry, spec(c, e)),
    poly: (pts, c, e) =>
      buf.poly(
        pts.map(([x, y]) => [x + dx, y + dy]),
        spec(c, e)
      ),
  };
}

function tuft(p, x, y, s, colors) {
  p.poly([
    [x - s, y], [x - s - 2, y - 4], [x - 3, y - 2], [x - 4, y - 5 - s], [x, y - 3], [x + 3, y - 7],
    [x + 2, y - 2], [x + s + 3, y - 5], [x + s, y],
  ], colors[0]);
  p.line(x - 4, y - 3 - s, x - 1, y - 2, colors[1]);
  p.line(x + 1, y - 2, x + 3, y - 6, colors[1]);
}

function lantern(p, x, y, cool = false) {
  const metal = cool ? O[4] : U[5],
    body = cool ? T[4] : A[2],
    glow = cool ? T[6] : F[6];
  p.rect(x - 3, y - 6, 7, 5, O[1]);
  p.rect(x - 2, y - 6, 5, 5, body);
  p.rect(x - 1, y - 6, 2, 4, glow, 0.25);
  p.line(x - 4, y - 7, x + 4, y - 7, metal);
  p.rect(x - 2, y - 8, 5, 1, B[3]);
  p.rect(x - 2, y - 1, 5, 2, metal);
  p.dot(x, y + 2, body);
}

function bannerLine(p, x1, y1, x2, y2, sag = 7) {
  const steps = Math.ceil(Math.abs(x2 - x1));
  const point = (t) => [Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t + 4 * sag * t * (1 - t))];
  let last = point(0);
  for (let i = 1; i <= steps; i++) {
    const pt = point(i / steps);
    p.line(...last, ...pt, S[5]);
    last = pt;
  }
  const count = Math.floor(steps / 10);
  for (let n = 1; n < count; n++) {
    const [x, y] = point(n / count);
    const cloth = [I[4], T[3], U[5], V[2]][n % 4];
    p.poly([[x - 2, y], [x + 3, y], [x + 2, y + 5 + (n % 3)], [x - 1, y + 4 + (n % 3)]], cloth);
    p.rect(x - 2, y, 4, 1, [I[5], T[5], U[6], V[3]][n % 4]);
  }
}

// Boughs of the old camp tree grow sideways. Each fork supports a long, scalloped
// mass of bronze leaves. Short strokes follow each mass instead of filling the silhouette
// with round dots. Ribbons tied to the bare bough remain visible below the canopy.
function tree(p, frame, rng) {
  p.oval(-1, 1, 39, 5, W[1]);
  const trunks = [
    [
      [-36, 1], [-17, -4], [-7, -13], [-2, -28], [-11, -44], [-31, -50],
      [-50, -67], [-26, -55], [-13, -54], [-23, -66], [-41, -73], [-60, -75],
      [-41, -78], [-26, -74], [-38, -86], [-22, -78], [-11, -63], [0, -57],
      [9, -64], [9, -79], [2, -91], [14, -81], [17, -68], [29, -79],
      [36, -97], [38, -85], [48, -92], [42, -76], [27, -65], [17, -52],
      [12, -33], [7, -17], [12, -8], [32, -1], [12, -2], [5, -4],
      [15, 3], [-2, 0], [-19, 3], [-11, -3],
    ],
    [
      [-5, -32], [11, -48], [25, -49], [37, -55], [53, -70], [48, -57],
      [58, -59], [44, -51], [35, -46], [21, -45], [8, -36],
    ],
  ];
  for (const shape of trunks) {
    p.poly(shape, O[1]);
  }
  p.poly([
    [-30, 0], [-15, -5], [-5, -17], [0, -33], [-6, -46], [-17, -52],
    [-7, -50], [4, -42], [9, -50], [19, -59], [11, -41], [7, -26],
    [1, -16], [2, -7], [-4, -3],
  ], U[3]);
  p.poly([[-16, -4], [-8, -11], [0, -26], [4, -35], [5, -29], [2, -19], [-4, -8]], U[5]);
  // Bark ribbons twist from the buttressed base into the left fork.
  p.poly([[-28, 1], [-13, -3], [-4, -9], [-1, -20], [-2, -13], [-7, -4], [-15, -1]], U[4]);
  p.poly([[2, -12], [5, -23], [9, -30], [6, -18], [5, -11], [13, -5], [27, -1], [16, -2], [6, -6]], S[3]);
  p.line(-2, -24, 0, -31, S[5]);
  p.line(-7, -7, -4, -10, S[6]);
  p.line(-24, -57, -39, -65, U[4]);
  p.line(20, -49, 31, -50, U[5]);
  p.line(9, -59, 15, -69, U[5]);
  p.line(-2, -42, -11, -50, S[6]);
  p.line(20, -54, 20, -39, U[5]);
  p.line(20, -39, 18, -31, A[2]);
  p.line(33, -54, 33, -46, S[5]);
  lantern(p, 33, -39);
  p.line(-28, -56, -28, -40, U[4]);
  lantern(p, -28, -32);

  const lobes = [
    [-55, -72, 23, 10], [-47, -84, 28, 13], [-23, -92, 28, 13], [-5, -93, 25, 15], [16, -102, 29, 12],
    [36, -101, 23, 13], [48, -92, 26, 13], [60, -84, 19, 9], [40, -78, 25, 10], [18, -84, 18, 10],
    [-20, -75, 21, 8], [-66, -81, 15, 8], [4, -105, 16, 8],
  ];
  for (const [x, y, w, h] of lobes) {
    const contour = [
      [-1, 0.15], [-0.86, -0.25], [-0.66, -0.42], [-0.52, -0.72], [-0.32, -0.67], [-0.15, -0.96],
      [0.12, -0.87], [0.31, -1], [0.53, -0.7], [0.72, -0.65], [0.67, -0.48], [0.87, -0.32],
      [0.84, -0.18], [1, 0.14], [0.84, 0.18], [0.91, 0.39], [0.71, 0.44], [0.58, 0.65],
      [0.35, 0.61], [0.15, 0.9], [0.03, 0.83], [-0.23, 1], [-0.28, 0.75], [-0.55, 0.81],
      [-0.68, 0.55], [-0.91, 0.57], [-0.83, 0.34],
    ];
    p.poly(
      contour.map(([a, b]) => [x + a * w, y + b * h]),
      U[3]
    );
    p.poly(
      [
        [-0.91, 0.1], [-0.67, -0.32], [-0.32, -0.59], [-0.12, -0.81], [0.15, -0.72], [0.35, -0.89],
        [0.59, -0.55], [0.72, -0.44], [0.64, -0.28], [0.89, -0.02], [0.59, 0.04], [0.45, 0.29],
        [0.24, 0.21], [0.15, 0.45], [-0.05, 0.31], [-0.23, 0.61], [-0.39, 0.39], [-0.52, 0.51],
        [-0.56, 0.33], [-0.82, 0.41],
      ].map(([a, b]) => [x + a * w, y + b * h]),
      U[5]
    );
    const lit = y < -86 || x < -52;
    for (let k = 0; k < w * 0.53; k++) {
      const lx = x + rng.range(-0.68, 0.65) * w,
        ly = y + rng.range(-0.55, 0.29) * h;
      const c = k % 3 === 0 && lit ? A[3] : lit ? U[6] : U[4];
      p.poly([[lx - 3, ly + 1], [lx - 1, ly - 1], [lx + 3, ly - 2], [lx + 1, ly], [lx - 1, ly + 1]], c);
    }
    if (lit) {
      for (let k = 0; k < 3; k++) {
        const lx = x + rng.int(-w * 0.5, w * 0.4),
          ly = y - rng.int(h * 0.2, h * 0.6);
        p.line(lx, ly, lx + 3, ly - 1, F[6]);
      }
    }
  }
  for (const [x, y, w] of [
    [-43, -76, 4], [-64, -72, 3], [-11, -70, 5], [36, -73, 4], [52, -72, 3],
  ]) {
    p.line(x, y, x + 1, y + 4, U[4]);
    p.line(x + 1, y + 4, x - 1, y + 7, U[5]);
    p.poly([[x - w, y + 3], [x - 1, y + 4], [x, y + 5], [x - w + 1, y + 6]], U[5]);
    p.line(x + 2, y + 2, x + 4, y + 1, U[6]);
  }
  const leaves = [
    [-54, -54], [-39, -36], [53, -62], [42, -33], [-64, -61], [36, -27],
    [-18, -22],
  ];
  for (const [i, [x, y]] of leaves.entries()) {
    const age = (frame + i) % 6,
      xx = x + (age < 3 ? age : 5 - age) * 2,
      yy = y + age * 2;
    p.line(xx, yy, xx + 2, yy - 1, i % 3 ? U[6] : A[3]);
  }
}

function shelter(p, large, cool) {
  const left = cool ? I[3] : T[2],
    shade = cool ? I[2] : T[1],
    top = cool ? I[4] : T[3],
    lip = cool ? I[5] : T[5];
  const w = large ? 45 : 34,
    h = large ? 43 : 35,
    crown = large ? 10 : -4;
  p.oval(0, 1, w + 5, 5, W[1]);
  for (const sign of [-1, 1]) {
    p.line(crown, -h, sign * (w + 13), -1, S[4]);
    p.line(sign * (w + 13), -3, sign * (w + 13), 1, U[5]);
  }
  p.poly([
    [-w - 1, -1], [-w * 0.63, -h * 0.53], [crown, -h - 3], [w * 0.61, -h * 0.52], [w + 1, -2], [w * 0.7, 2],
    [-w * 0.64, 2],
  ], O[0]);
  p.poly([[-w, 0], [-w * 0.6, -h * 0.48], [crown, -h], [w * 0.1, -h * 0.45], [-w * 0.38, -2]], left);
  p.poly([[crown, -h], [w * 0.6, -h * 0.51], [w, -2], [w * 0.36, 0], [w * 0.16, -h * 0.27]], top);
  p.poly([
    [-w * 0.38, -2], [w * 0.1, -h * 0.45], [crown, -h], [w * 0.24, -h * 0.25], [w * 0.36, 0], [w * 0.05, -2],
  ], O[0]);
  p.poly([
    [crown, -h], [-w * 0.6, -h * 0.5], [-w, 0], [-w * 0.75, -2], [-w * 0.43, -h * 0.29], [-w * 0.2, -h * 0.31],
  ], top);
  p.poly([
    [crown, -h], [w * 0.32, -h * 0.43], [w * 0.55, -h * 0.19], [w * 0.42, -h * 0.16], [w * 0.33, -h * 0.18],
    [w * 0.26, -h * 0.27],
  ], shade);
  p.line(crown, -h, -w * 0.37, -3, lip);
  p.line(crown, -h, w * 0.34, -2, U[6]);
  p.line(crown, -h + 1, w * 0.6, -h * 0.5, lip);
  // A textile border follows the near hem. Embroidered lozenges and alternating
  // broad stripes are legible at a glance, even when the awning is in shadow.
  p.poly([[-w + 3, -3], [-w * 0.36, -8], [-w * 0.42, -4], [-w + 1, -1]], shade);
  for (let i = 0; i < 4; i++) {
    const x = -w + 6 + i * 4,
      y = -3 - i * 0.55;
    p.line(x, y, x + 2, y - 2, i % 2 ? lip : U[6]);
  }
  p.poly([[crown + 1, -h + 5], [w * 0.53, -h * 0.43], [w * 0.54, -h * 0.35], [w * 0.47, -h * 0.4]], lip);
  p.poly([[-w * 0.58, -h * 0.26], [-w * 0.44, -h * 0.31], [-w * 0.37, -h * 0.48], [-w * 0.52, -h * 0.42]], shade);
  p.line(-w * 0.55, -h * 0.29, -w * 0.41, -h * 0.4, lip);
  p.line(-w * 0.52, -h * 0.29, -w * 0.44, -h * 0.33, U[6]);
  p.line(-w * 0.95, -2, -w * 0.38, -4, lip);
  p.line(w * 0.42, -2, w - 1, -4, lip);
  for (const k of [-0.78, -0.62, -0.45]) {
    const x = w * k,
      y = -((k + 1) * 0.45 * h) - 5;
    p.line(x, y, x + 2, y - 3, U[6]);
    p.line(x + 2, y - 3, x + 3, y - 1, U[6]);
  }
  p.rect(crown - 1, -h - 6, 2, 8, U[5]);
  p.rect(crown, -h - 6, 3, 2, B[4]);
  p.line(w * 0.7, -h * 0.38, w * 0.7, -10, B[3]);
  lantern(p, Math.round(w * 0.7), -4);
  // The bedding and footlocker make the dark entrance an occupied interior.
  p.poly([[-5, -2], [1, -6], [10, -5], [12, -2], [2, 0]], U[3]);
  p.line(0, -5, 6, -5, U[6]);
}

function forge(p, frame) {
  p.oval(-1, 2, 34, 5, W[1]);
  // Freestanding furnace, battered hood, bronze flue and stone firebox.
  p.poly([
    [-19, 0], [-20, -21], [-14, -28], [-10, -32], [-9, -50], [0, -52],
    [4, -49], [4, -30], [13, -26], [18, -18], [18, -1], [11, 2],
  ], O[1]);
  p.poly([[-8, -49], [-3, -48], [-3, -31], [-9, -30]], U[4]);
  p.poly([[-3, -48], [2, -49], [2, -31], [-3, -31]], U[2]);
  p.rect(-11, -50, 16, 3, S[5]);
  p.rect(-10, -49, 13, 1, U[6]);
  p.poly([[-16, -26], [-9, -33], [2, -33], [14, -25], [17, -20], [-20, -19]], U[3]);
  p.poly([[-16, -26], [-9, -32], [-4, -32], [-10, -25], [-17, -23]], U[5]);
  p.rect(-20, -21, 37, 3, S[5]);
  p.rect(-18, -17, 34, 16, O[2]);
  p.rect(-16, -14, 18, 11, O[0]);
  const flame = frame % 3;
  p.poly([[-15, -4], [-14, -9], [-12, -7], [-10, -13 - flame], [-7, -8], [-4, -10], [-1, -5], [0, -3]], F[4]);
  p.rect(-12, -6, 9, 3, F[6], 0.28);
  p.poly([[6, -14], [14, -15], [14, -10], [7, -9]], K[3]);
  p.rect(6, -6, 7, 3, K[2]);
  p.rect(-20, -2, 39, 3, O[1]);
  p.rect(-19, -2, 35, 1, K[4]);
  p.poly([
    [23, -6], [22, -10], [17, -12], [34, -13], [38, -11], [32, -9],
    [29, -6], [30, -3], [33, -2], [32, 0], [21, 0], [23, -2],
  ], O[1]);
  p.line(18, -12, 34, -13, O[5]);
  p.rect(20, 0, 13, 2, U[3]);
}

function hearth(p, frame) {
  p.oval(0, 1, 18, 5, U[2]);
  p.oval(-1, 0, 15, 4, U[4]);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5,
      x = Math.round(Math.cos(a) * 13),
      y = Math.round(Math.sin(a) * 4);
    p.oval(x, y, 4, 2.3, K[2]);
    p.line(x - 2, y - 1, x + 1, y - 1, S[5]);
  }
  p.line(-8, -2, 8, 1, U[5]);
  p.line(-6, 2, 9, -2, U[6]);
  const sway = [1, 0, -2, -1, 1, 2][frame];
  p.poly(
    [
      [-9, -1], [-10, -6], [-7, -10], [-7, -16], [-4, -12], [-1, -17],
      [sway, -25], [3 + sway, -21], [3, -13], [6, -16], [7, -10], [10, -7],
      [7, -2], [2, 0],
    ],
    F[4],
    0.22
  );
  p.poly(
    [
      [-6, -3], [-6, -9], [-3, -6], [0, -12], [2 + sway, -19], [4, -15],
      [3, -9], [5, -10], [7, -7], [5, -3],
    ],
    F[6],
    0.3
  );
  p.poly(
    [
      [-3, -3], [-4, -5], [-1, -6], [1, -11], [3, -9], [2, -5],
      [4, -5], [3, -3],
    ],
    F[8],
    0.32
  );
  p.dot(-5 + sway, -22 - (frame % 4), F[5], 0.24);
}

function arch(p, frame) {
  // The center is a second, impossible staircase seen through a split stone gate.
  p.oval(0, 2, 46, 6, W[1]);
  for (let stair = 0; stair < 4; stair++) {
    const y = 2 - stair * 3,
      w = 45 - stair * 3;
    p.poly([[-w, y], [-w + 5, y - 3], [w - 5, y - 3], [w, y], [w - 3, y + 2], [-w + 2, y + 2]], K[2]);
    p.line(-w + 2, y, w - 2, y, K[4]);
  }
  const inner = [
    [-22, -8], [-22, -42], [-17, -55], [0, -70], [17, -55], [22, -42],
    [22, -8],
  ];
  p.poly(inner, I[0]);
  p.poly([[-16, -9], [-13, -32], [2, -55], [1, -37], [11, -23], [15, -9]], I[1]);
  for (let k = 0; k < 10; k++) {
    const y = -10 - k * 3.4,
      width = 19 * (1 - k / 12),
      center = 4 * Math.sin(k * 0.23);
    p.line(center - width, y, center + width, y, k < 3 ? T[3] : k < 7 ? T[2] : I[3]);
  }
  for (let side of [-1, 1]) {
    const s = (pts) => pts.map(([x, y]) => [x * side, y]);
    p.poly(
      s([
        [19, -8], [19, -44], [14, -56], [-1, -68], [0, -77], [7, -80],
        [25, -66], [35, -49], [35, -7], [29, -5],
      ]),
      O[0]
    );
    p.poly(
      s([
        [21, -9], [21, -44], [16, -57], [1, -69], [2, -74], [7, -75],
        [23, -62], [31, -47], [31, -8],
      ]),
      I[3]
    );
    p.poly(
      s([
        [27, -10], [27, -45], [21, -60], [7, -72], [8, -74], [24, -62],
        [32, -47], [32, -9],
      ]),
      K[3]
    );
    p.poly(
      s([
        [18, -9], [18, -44], [13, -56], [0, -67], [3, -69], [17, -57],
        [21, -45], [21, -10],
      ]),
      T[4]
    );
    p.line(26 * side, -43, 26 * side, -14, O[2]);
    for (const y of [-16, -24, -51]) {
      const x = (y === -51 ? 23 : 26) * side;
      p.line(x - 2, y, x, y - 2, O[5]);
      p.line(x, y - 2, x + 2, y, O[5]);
      p.dot(x, y + 2, T[4]);
    }
    p.rect(side > 0 ? 20 : -36, -12, 16, 5, K[2]);
    p.rect(side > 0 ? 20 : -36, -13, 16, 2, K[4]);
    p.rect(side > 0 ? 18 : -38, -8, 20, 4, O[2]);
    p.line(side * 18, -8, side * 36, -8, O[5]);
    p.line(side * 21, -54, side * 26, -56, O[1]);
  }
  p.poly([[0, -82], [6, -76], [0, -70], [-6, -76]], O[2]);
  p.poly(
    [
      [0, -81], [4, -76], [0, -72], [-3, -76],
    ],
    T[4],
    0.14
  );
  p.line(0, -79, 0, -75, T[6], 0.24);
  for (let i = 0; i < 5; i++) {
    const x = [-11, 8, -5, 13, 3][i],
      y = -15 - ((i * 13 + frame * 2) % 39);
    p.dot(x, y, i % 2 ? T[4] : I[4], 0.17);
  }
}

function cairn(p) {
  p.oval(0, 1, 8, 2, W[1]);
  p.poly([[-6, 1], [-5, -6], [-2, -13], [2, -16], [4, -11], [6, 0]], K[2]);
  p.poly([[-4, -2], [-4, -7], [0, -13], [0, -4]], K[4]);
  p.rect(-2, -9, 5, 1, T[3]);
  p.dot(1, -10, T[5]);
  tuft(p, 5, 1, 3, [T[1], T[2]]);
}

function post(p) {
  p.oval(0, 1, 7, 2, W[1]);
  p.rect(-1, -24, 3, 25, U[3]);
  p.line(-1, -23, -1, -2, S[6]);
  p.line(-1, -23, 7, -24, S[5]);
  p.line(7, -24, 7, -19, U[5]);
  p.line(0, -7, 1, -7, S[5]);
  lantern(p, 7, -12, true);
}

function fern(p, frame, rng) {
  for (let i = 0; i < 12; i++) {
    const x = rng.int(-16, 16),
      y = rng.int(-1, 4);
    tuft(p, x, y, rng.int(3, 6), i % 3 ? [W[1], W[3]] : [T[1], T[3]]);
    if (i % 4 === 0) {
      p.line(x + 2, y - 4, x + 6, y - 13, I[3]);
      for (let j = 0; j < 3; j++) {
        p.line(x + 3 + j, y - 8 - j * 2, x + 6 + j, y - 9 - j * 2, I[5]);
      }
    }
  }
}

function loom(p) {
  p.oval(0, 1, 33, 4, W[1]);
  for (const x of [-21, 21]) {
    p.poly([[x - 3, 1], [x - 1, -40], [x - 3, -44], [x, -47], [x + 3, -43], [x + 2, -39], [x + 4, 1]], U[3]);
    p.line(x, -38, x, -4, U[5]);
    p.rect(x - 3, -39, 7, 2, S[6]);
    p.poly([[x - 8, 1], [x - 3, -9], [x + 2, -7], [x + 7, 1]], U[2]);
    p.line(x - 7, 0, x - 3, -5, U[5]);
  }
  p.rect(-25, -42, 51, 4, U[3]);
  p.rect(-25, -42, 50, 1, U[6]);
  for (let x = -16; x <= 16; x += 3) {
    p.line(x, -38, x + 1, -7, x % 2 ? B[3] : S[4]);
    p.rect(x, -7, 3, 2, O[4]);
  }
  p.poly([[-16, -38], [13, -38], [13, -19], [8, -15], [2, -18], [-4, -15], [-11, -18], [-16, -16]], T[2]);
  p.rect(-15, -36, 28, 3, T[4]);
  p.rect(-14, -32, 26, 1, U[6]);
  for (const x of [-11, -4, 3, 10]) {
    p.poly([[x - 3, -25], [x, -30], [x + 3, -25], [x, -21]], T[4]);
    p.dot(x, -25, U[6]);
  }
  p.rect(-15, -20, 28, 1, T[3]);
  p.line(-18, -10, 16, -13, S[6]);
  p.line(20, -35, 30, -29, S[5]);
  p.line(30, -29, 30, -15, U[4]);
  lantern(p, 30, -8);
}

function scope(p) {
  // A brass sighting tube with an open glass lens stands on three splayed legs.
  p.oval(0, 1, 13, 3, W[1]);
  for (const x of [-10, 1, 11]) {
    p.line(0, -14, x, 0, U[3]);
    p.line(1, -13, x + 1, -1, U[5]);
  }
  p.poly([[-13, -15], [-12, -20], [9, -30], [14, -28], [15, -22], [-8, -12]], U[3]);
  p.poly([[-10, -18], [10, -28], [13, -27], [-9, -16]], U[6]);
  p.line(-6, -15, 11, -23, U[4]);
  p.line(9, -29, 14, -22, B[4]);
  p.line(12, -30, 16, -24, O[5]);
  p.line(13, -30, 16, -26, T[5]);
  p.rect(-2, -15, 5, 3, O[4]);
}

function harp(p, frame) {
  p.oval(0, 1, 24, 5, I[1]);
  p.oval(0, 0, 18, 4, K[3]);
  p.poly([
    [-18, -1], [-17, -7], [-14, -15], [-17, -27], [-24, -37], [-18, -37],
    [-12, -32], [-7, -21], [-7, -12], [-9, -5], [0, -3], [9, -6],
    [9, -13], [5, -19], [6, -29], [13, -38], [23, -42], [19, -35],
    [15, -28], [14, -23], [17, -14], [17, -4], [12, -1],
  ], U[3]);
  p.line(-20, -35, -13, -28, U[6]);
  p.line(-13, -28, -10, -20, S[6]);
  p.line(-10, -19, -10, -12, U[5]);
  p.line(10, -26, 14, -34, U[6]);
  p.line(14, -34, 21, -40, B[4]);
  p.line(-16, -31, 14, -37, S[6]);
  for (let i = 0; i < 6; i++) {
    const x = -13 + i * 5,
      y = -32 - i;
    const sway = (frame + i) % 6 < 3 ? 0 : 1;
    p.line(x, y, x + sway, y + 8 + (i % 3) * 3, i % 2 ? O[5] : U[6]);
    p.poly([
      [x - 2 + sway, y + 9 + (i % 3) * 3], [x + sway, y + 7 + (i % 3) * 3], [x + 2 + sway, y + 9 + (i % 3) * 3],
      [x + sway, y + 13 + (i % 3) * 3],
    ], i % 3 ? T[4] : O[5]);
    p.dot(x + sway, y + 10 + (i % 3) * 3, T[6], 0.2);
  }
}

function sign(p) {
  p.oval(0, 0, 6, 2, W[1]);
  p.rect(-1, -16, 3, 17, U[3]);
  p.line(-1, -14, -1, -2, U[5]);
  p.poly([[-7, -18], [7, -18], [12, -15], [7, -12], [-7, -12]], S[3]);
  p.line(-6, -17, 6, -17, U[6]);
  p.line(-3, -15, 7, -15, B[3]);
  p.dot(6, -16, B[3]);
}

function strings(p) {
  bannerLine(p, -51, -25, 51, -30, 11);
}

function bedroll(p) {
  p.oval(0, 1, 10, 3, W[1]);
  p.poly([[-11, -1], [-5, -5], [10, -3], [6, 2]], I[3]);
  p.line(-8, -2, 5, 0, I[4]);
  p.line(-6, -5, 8, -3, I[5]);
  p.line(-5, -4, -8, -1, U[6]);
}

const PIECES = {
  tree: [165, 125, 82, 119, tree, 6, 19],
  tent: [103, 52, 51, 45, (p) => shelter(p, false, false)],
  pavilion: [124, 63, 62, 56, (p) => shelter(p, true, true)],
  loom: [78, 58, 35, 51, loom],
  scope: [42, 41, 20, 35, scope],
  harp: [58, 54, 29, 48, harp, 6, 18],
  sign: [25, 25, 10, 20, sign],
  forge: [86, 63, 40, 56, forge, 3, 12],
  hearth: [44, 39, 22, 31, hearth, 6, 7],
  arch: [104, 94, 52, 86, arch, 6, 10],
  cairn: [24, 24, 12, 19, cairn],
  post: [20, 33, 7, 28, post],
  fern: [56, 25, 28, 18, fern],
  strings: [105, 36, 52, 32, strings],
  bedroll: [28, 13, 14, 7, bedroll],
};

/** Sprites share one fixed brush seed between animation cels so painted textures stay still. */
export function paintLandmark(kind, seed) {
  const [w, h, ax, ay, draw, frames = 1, frameTicks = 1] = PIECES[kind];
  const cels = Array.from({ length: frames }, (_, i) => {
    const buf = new PixelBuf(w, h);
    draw(brush(buf, ax, ay), i, createRng(seed));
    return buf;
  });
  return { buf: cels[0], frames: frames > 1 ? cels : null, ax, ay, frameTicks };
}
