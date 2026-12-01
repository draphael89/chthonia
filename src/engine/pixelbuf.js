// CPU pixel buffer that every piece of art is painted into. DOM-free, so the same
// painter runs in the page, in the bake worker and in Node (tools/sheets.mjs).
//
// Channels, one RGBA8 pair per pixel:
//   color: r, g, b = albedo (pick from the palette ramps), a = coverage (0 empty, 255 solid)
//   data:  r = height (0..255, roughly pixels above the floor)
//          g = emissive (0..255; glows by itself, ignores lighting)
//          b = normal x, a = normal y (128 = flat; x right, y down the screen, z out of the floor)
//   aux:   r = specular amount (0..255), g = material (0 plain, 1 water), b = unused here (the
//          renderer writes the sprite's shadow id), a = gloss (0 broad sheen .. 255 tight glint)

/**
 * @typedef {{ c: number, h?: number, e?: number, n?: [number, number], s?: number, g?: number, m?: number }} Spec
 *   c: 0xRRGGBB albedo; h: height; e: emissive 0..1; n: explicit normal [x, y] in -1..1;
 *   s: specular 0..1; g: gloss 0..1; m: material id (see MATERIAL)
 * @typedef {Spec | null | ((x: number, y: number, u: number, v: number) => Spec | null)} Paint
 *   A constant spec, or a function of the pixel (x, y) and its position (u, v) in 0..1
 *   across the shape's bounding box. Returning null leaves the pixel untouched.
 */

/**
 * Height to add across a round part (a column, a pot, a barrel) so derived normals wrap
 * from facing left to facing right instead of all facing the viewer. `u` runs 0..1 across
 * the part (the paint callback's u); `amp` is the bulge in pixels, about half the part's
 * width. Without it, "height = distance above the base" alone makes a cylinder read as a slab.
 */
export const bulge = (u, amp) => amp * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));

export const MATERIAL = { plain: 0, water: 1 };

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
const encN = (v) => clamp255(Math.round(128 + v * 127));

export class PixelBuf {
  /** @param {number} w @param {number} h */
  constructor(w, h) {
    this.w = w | 0;
    this.h = h | 0;
    this.color = new Uint8Array(this.w * this.h * 4);
    this.data = new Uint8Array(this.w * this.h * 4);
    this.aux = new Uint8Array(this.w * this.h * 4);
    for (let i = 0; i < this.w * this.h; i++) { this.data[i * 4 + 2] = 128; this.data[i * 4 + 3] = 128; }
    /** 1 where a painter set the normal explicitly; deriveNormals leaves those alone */
    this.nlock = new Uint8Array(this.w * this.h);
    /**
     * Exact painted heights. The data channel stores height as a whole byte; normals are
     * derived from these instead, so half-pixel steps and bulge() curves keep their shape.
     */
    this.hf = new Float32Array(this.w * this.h);
  }

  /**
   * A fourth plane, made on demand and used by ground layers: for each pixel, the offset
   * (dx, dy) to the centre of the patch of ground it belongs to, stored +128. The light pass
   * lights a whole patch from that one point, so light falls on the ground in plates.
   */
  ensureExtra() {
    if (!this.extra) { this.extra = new Uint8Array(this.w * this.h * 4); for (let i = 0; i < this.w * this.h; i++) { this.extra[i * 4] = 128; this.extra[i * 4 + 1] = 128; } }
    return this.extra;
  }
  setCell(x, y, dx, dy) {
    const e = this.ensureExtra(), o = (y * this.w + x) * 4;
    e[o] = Math.max(0, Math.min(255, Math.round(128 + dx))); e[o + 1] = Math.max(0, Math.min(255, Math.round(128 + dy)));
  }

  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  covered(x, y) { return this.inside(x, y) && this.color[(y * this.w + x) * 4 + 3] > 0; }
  heightAt(x, y) { return this.inside(x, y) ? this.hf[y * this.w + x] : 0; }

  /** Write one pixel from a spec. */
  put(x, y, /** @type {Spec} */ s) {
    x |= 0; y |= 0;
    if (!s || !this.inside(x, y)) return;
    const i = y * this.w + x, o = i * 4;
    this.color[o] = (s.c >> 16) & 255;
    this.color[o + 1] = (s.c >> 8) & 255;
    this.color[o + 2] = s.c & 255;
    this.color[o + 3] = 255;
    this.hf[i] = Math.max(0, Math.min(255, s.h ?? 0));
    this.data[o] = clamp255(Math.round(this.hf[i]));
    this.data[o + 1] = clamp255(Math.round((s.e ?? 0) * 255));
    if (s.n) { this.data[o + 2] = encN(s.n[0]); this.data[o + 3] = encN(s.n[1]); this.nlock[i] = 1; }
    else { this.data[o + 2] = 128; this.data[o + 3] = 128; this.nlock[i] = 0; }
    this.aux[o] = clamp255(Math.round((s.s ?? 0) * 255));
    this.aux[o + 1] = (s.m ?? 0) & 255;
    this.aux[o + 2] = 0;
    this.aux[o + 3] = clamp255(Math.round((s.g ?? 0.5) * 255));
  }

  /** the spec a pixel was painted with, or null where empty (for cleanup passes that recolour) */
  get(x, y) {
    if (!this.covered(x, y)) return null;
    const i = y * this.w + x, o = i * 4;
    return {
      c: (this.color[o] << 16) | (this.color[o + 1] << 8) | this.color[o + 2], h: this.hf[i], e: this.data[o + 1] / 255,
      n: this.nlock[i] ? [(this.data[o + 2] - 128) / 127, (this.data[o + 3] - 128) / 127] : undefined,
      s: this.aux[o] / 255, m: this.aux[o + 1], g: this.aux[o + 3] / 255,
    };
  }

  /** recolour a covered pixel, keeping its height, normal and material */
  tint(x, y, c) {
    if (!this.covered(x, y)) return;
    const o = (y * this.w + x) * 4;
    this.color[o] = (c >> 16) & 255; this.color[o + 1] = (c >> 8) & 255; this.color[o + 2] = c & 255;
  }

  clear(x, y) {
    if (!this.inside(x, y)) return;
    const i = y * this.w + x, o = i * 4;
    this.color[o + 3] = 0; this.data[o] = 0; this.data[o + 1] = 0; this.data[o + 2] = 128; this.data[o + 3] = 128; this.nlock[i] = 0; this.hf[i] = 0;
    this.aux[o] = this.aux[o + 1] = this.aux[o + 2] = this.aux[o + 3] = 0;
  }

  /** @param {Paint} paint */
  _apply(x, y, paint, u, v) {
    const s = typeof paint === 'function' ? paint(x, y, u, v) : paint;
    if (s) this.put(x, y, s);
  }

  /** @param {Paint} paint */
  rect(x0, y0, w, h, paint) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      this._apply(x, y, paint, w > 1 ? (x - x0) / (w - 1) : 0.5, h > 1 ? (y - y0) / (h - 1) : 0.5);
    }
  }

  /** Filled ellipse centred on (cx, cy), pixel centres inside count. @param {Paint} paint */
  ellipse(cx, cy, rx, ry, paint) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx), y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) this._apply(x, y, paint, (dx + 1) / 2, (dy + 1) / 2);
    }
  }

  /** 1-px line (Bresenham). u runs 0..1 along the line. @param {Paint} paint */
  line(x0, y0, x1, y1, paint) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    const n = Math.max(dx, -dy) || 1;
    let err = dx + dy, x = x0, y = y0, k = 0;
    for (;;) {
      this._apply(x, y, paint, k / n, 0.5);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      k++;
    }
  }

  /** Even-odd polygon fill. @param {Array<[number, number]>} pts @param {Paint} paint */
  poly(pts, paint) {
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const [x, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > yc) !== (yj > yc)) xs.push(xi + ((yc - yi) / (yj - yi)) * (xj - xi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // u runs across this row's span (so bulge() stays centred on tapered parts); v down the shape
        const a = Math.ceil(xs[k] - 0.5), b = Math.floor(xs[k + 1] - 0.5);
        for (let x = a; x <= b; x++) {
          this._apply(x, y, paint, b > a ? (x - a) / (b - a) : 0.5, maxY > minY ? (y - minY) / (maxY - minY) : 0.5);
        }
      }
    }
  }

  /**
   * Normals from the height field (a bevel at silhouette edges). Pixels with an explicit
   * normal are left alone.
   * @param {{ strength?: number, edgeDrop?: number, region?: [number, number, number, number] }} [o]
   */
  deriveNormals(o = {}) {
    const k = o.strength ?? 0.35, drop = o.edgeDrop ?? 3;
    const [rx, ry, rw, rh] = o.region ?? [0, 0, this.w, this.h];
    const H = (x, y, own) => (this.covered(x, y) ? this.hf[y * this.w + x] : own - drop);
    const out = [];
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) {
      if (!this.covered(x, y)) continue;
      const i = y * this.w + x;
      if (this.nlock[i]) continue;
      const h = this.hf[i];
      const dx = (H(x + 1, y, h) - H(x - 1, y, h)) * 0.5, dy = (H(x, y + 1, h) - H(x, y - 1, h)) * 0.5;
      let nx = -dx * k, ny = -dy * k;
      const len = Math.hypot(nx, ny, 1);
      out.push(i, nx / len, ny / len);
    }
    for (let j = 0; j < out.length; j += 3) {
      const o4 = out[j] * 4;
      this.data[o4 + 2] = encN(out[j + 1]);
      this.data[o4 + 3] = encN(out[j + 2]);
    }
  }

  /**
   * 1-px outline just outside the silhouette.
   * @param {number} c @param {{ sides?: string, h?: number }} [o] sides: any of 'tblr' (default all)
   */
  outline(c, o = {}) {
    const sides = o.sides ?? 'tblr', add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.covered(x, y)) continue;
      let hit = -1;
      if (sides.includes('b') && this.covered(x, y - 1)) hit = this.heightAt(x, y - 1);
      if (sides.includes('t') && this.covered(x, y + 1)) hit = Math.max(hit, this.heightAt(x, y + 1));
      if (sides.includes('r') && this.covered(x - 1, y)) hit = Math.max(hit, this.heightAt(x - 1, y));
      if (sides.includes('l') && this.covered(x + 1, y)) hit = Math.max(hit, this.heightAt(x + 1, y));
      if (hit >= 0) add.push(x, y, o.h ?? hit);
    }
    for (let j = 0; j < add.length; j += 3) this.put(add[j], add[j + 1], { c, h: add[j + 2] });
  }

  /** Copy covered pixels of `src` onto this buffer at (dx, dy). */
  blit(src, dx, dy) {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const si = y * src.w + x;
      if (!src.color[si * 4 + 3]) continue;
      const tx = x + dx, ty = y + dy;
      if (!this.inside(tx, ty)) continue;
      const ti = ty * this.w + tx;
      for (let k = 0; k < 4; k++) { this.color[ti * 4 + k] = src.color[si * 4 + k]; this.data[ti * 4 + k] = src.data[si * 4 + k]; this.aux[ti * 4 + k] = src.aux[si * 4 + k]; }
      this.nlock[ti] = src.nlock[si];
      this.hf[ti] = src.hf ? src.hf[si] : src.data[si * 4];
    }
  }

  /** Plain-object form for postMessage (buffers can be transferred). */
  toTransfer() { return { w: this.w, h: this.h, color: this.color, data: this.data, aux: this.aux }; }

  /** @param {{ w: number, h: number, color: Uint8Array, data: Uint8Array, aux: Uint8Array }} t */
  static fromTransfer(t) {
    const b = Object.create(PixelBuf.prototype);
    b.w = t.w; b.h = t.h; b.color = t.color; b.data = t.data; b.aux = t.aux ?? new Uint8Array(t.w * t.h * 4); b.nlock = new Uint8Array(t.w * t.h);
    b.hf = new Float32Array(t.w * t.h); for (let i = 0; i < t.w * t.h; i++) b.hf[i] = t.data[i * 4];
    return b;
  }
}
