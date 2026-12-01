// Finding the way around things. The room is cut into 8 px cells; a flood from a goal gives
// every open cell its walking distance to that goal, and walking downhill on those numbers is
// a path. Enemies use a flood from the hero to come around the shelf and the stones instead of
// pushing against them; the bots use a flood from their target for the same reason.

/** @param {{ w: number, h: number, solid: Uint8Array }} room */
export function buildNav(room, cell = 8) {
  const gw = Math.ceil(room.w / cell), gh = Math.ceil(room.h / cell), open = new Uint8Array(gw * gh);
  const solidAt = (x, y) => x < 0 || y < 0 || x >= room.w || y >= room.h || room.solid[y * room.w + x] === 1;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const cx = gx * cell + (cell >> 1), cy = gy * cell + (cell >> 1);
    // a cell is open if a body's footprint fits around its centre
    open[gy * gw + gx] = [[0, 0], [5, 0], [-5, 0], [0, 3], [0, -3]].every(([dx, dy]) => !solidAt(cx + dx, cy + dy)) ? 1 : 0;
  }
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const cellOf = (x, y) => {
    const gx = Math.max(0, Math.min(gw - 1, Math.floor(x / cell))), gy = Math.max(0, Math.min(gh - 1, Math.floor(y / cell)));
    if (open[gy * gw + gx]) return gy * gw + gx;
    // standing in a closed cell (hard against a stone): use the nearest open one
    for (let r = 1; r <= 3; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const X = gx + i, Y = gy + j;
      if (X >= 0 && Y >= 0 && X < gw && Y < gh && open[Y * gw + X]) return Y * gw + X;
    }
    return -1;
  };
  return {
    cell, gw, gh, open, cellOf,
    /** walking distance (in tenths of a cell) from every open cell to (x, y); -1 where it cannot be reached */
    flood(x, y) {
      const dist = new Int32Array(gw * gh).fill(-1), start = cellOf(x, y);
      if (start < 0) return dist;
      // a small Dijkstra over two step costs (10 straight, 14 diagonal), as two queues by cost
      const buckets = [[start]]; dist[start] = 0;
      for (let c = 0; c < buckets.length; c++) {
        const q = buckets[c]; if (!q) continue;
        for (let k = 0; k < q.length; k++) {
          const i = q[k]; if (dist[i] !== c) continue;
          const gx = i % gw, gy = (i / gw) | 0;
          for (const [dx, dy] of N8) {
            const X = gx + dx, Y = gy + dy;
            if (X < 0 || Y < 0 || X >= gw || Y >= gh || !open[Y * gw + X]) continue;
            if (dx && dy && (!open[gy * gw + X] || !open[Y * gw + gx])) continue;     // no cutting corners
            const j = Y * gw + X, nd = c + (dx && dy ? 14 : 10);
            if (dist[j] < 0 || nd < dist[j]) { dist[j] = nd; (buckets[nd] ??= []).push(j); }
          }
        }
      }
      return dist;
    },
    /** can a body of radius r standing at (x, y) walk to the flood's goal? (its own cell and, for a wide body, the cells beside it) */
    reaches(dist, x, y, r = 0) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      const ok = (X, Y) => X >= 0 && Y >= 0 && X < gw && Y < gh && open[Y * gw + X] === 1 && dist[Y * gw + X] >= 0;
      return ok(gx, gy) && (r <= 8 || (ok(gx + 1, gy) && ok(gx - 1, gy) && ok(gx, gy + 1) && ok(gx, gy - 1)));
    },
    /** from (x, y), the unit direction that walks downhill on a flood; null at the goal or if cut off */
    downhill(dist, x, y) {
      const i = cellOf(x, y);
      if (i < 0 || dist[i] <= 0) return null;
      const gx = i % gw, gy = (i / gw) | 0;
      let best = dist[i], bx = 0, by = 0;
      for (const [dx, dy] of N8) {
        const X = gx + dx, Y = gy + dy;
        if (X < 0 || Y < 0 || X >= gw || Y >= gh || dist[Y * gw + X] < 0) continue;
        if (dx && dy && (!open[gy * gw + X] || !open[Y * gw + gx])) continue;
        if (dist[Y * gw + X] < best) { best = dist[Y * gw + X]; bx = X; by = Y; }
      }
      if (best === dist[i]) return null;
      const tx = bx * cell + (cell >> 1) - x, ty = by * cell + (cell >> 1) - y, l = Math.hypot(tx, ty) || 1;
      return [tx / l, ty / l];
    },
  };
}
