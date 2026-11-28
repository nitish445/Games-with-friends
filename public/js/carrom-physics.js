/* Carrom physics, shared by the server (Node / peer-to-peer host) and the browser (for smooth replays).
 * Only + − × ÷ and Math.sqrt are used, so every browser computes exactly the same result.
 * Board is 1 × 1. Pieces: { id, kind: 'w' | 'b' | 'q' | 's', x, y, vx, vy, r, m, in: false }. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CarromPhysics = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const COIN_R = 0.022, STRIKER_R = 0.03, POCKET = 0.034, POCKET_R = 0.038;
  const DT = 1 / 240, FRICTION = 0.6, WALL_E = 0.72, BALL_E = 0.92, STOP = 0.004, MAX_T = 14;
  const POCKETS = [[POCKET, POCKET], [1 - POCKET, POCKET], [POCKET, 1 - POCKET], [1 - POCKET, 1 - POCKET]];
  // Baselines per side (0 bottom, 1 top, 2 left, 3 right): where the striker sits.
  const BASE = 0.845, LINE_MIN = 0.22, LINE_MAX = 0.78;

  function layout() {
    const pcs = [{ id: 'q', kind: 'q', x: 0.5, y: 0.5 }];
    const d = COIN_R * 2.02;
    // Hexagonal packing: inner ring of 6, outer ring of 12, colours alternating.
    const hex = [[1, 0], [0.5, 0.8660254037844386], [-0.5, 0.8660254037844386], [-1, 0], [-0.5, -0.8660254037844386], [0.5, -0.8660254037844386]];
    hex.forEach(([cx, cy], i) => pcs.push({ id: `a${i}`, kind: i % 2 ? 'b' : 'w', x: 0.5 + cx * d, y: 0.5 + cy * d }));
    hex.forEach(([cx, cy], i) => {
      pcs.push({ id: `c${i}`, kind: i % 2 ? 'w' : 'b', x: 0.5 + cx * 2 * d, y: 0.5 + cy * 2 * d });
      const [nx, ny] = hex[(i + 1) % 6];
      pcs.push({ id: `m${i}`, kind: i % 2 ? 'b' : 'w', x: 0.5 + (cx + nx) * d, y: 0.5 + (cy + ny) * d });
    });
    return pcs.map((p) => ({ ...p, vx: 0, vy: 0, r: COIN_R, m: 1, in: false }));
  }

  // Striker position on a side's baseline, t in [0, 1] along the line.
  function strikerAt(side, t) {
    const u = LINE_MIN + (LINE_MAX - LINE_MIN) * Math.min(1, Math.max(0, t));
    if (side === 0) return [u, BASE];
    if (side === 1) return [1 - u, 1 - BASE];
    if (side === 2) return [1 - BASE, u];
    return [BASE, 1 - u];
  }

  // Run one shot. Returns { pieces (final), pocketed: [ids in order], frames? } — frames recorded when asked.
  function simulate(pieces, opts = {}) {
    const ps = pieces.map((p) => ({ ...p }));
    const frames = [];
    const pocketed = [];
    const every = opts.frameEvery || 4; // 60 fps when DT = 1/240
    let t = 0, step = 0;
    while (t < MAX_T) {
      let moving = false;
      for (const p of ps) {
        if (p.in) continue;
        const sp2 = p.vx * p.vx + p.vy * p.vy;
        if (sp2 === 0) continue;
        const sp = Math.sqrt(sp2);
        const ns = sp - FRICTION * DT;
        if (ns <= STOP) { p.vx = 0; p.vy = 0; continue; }
        p.vx = (p.vx * ns) / sp; p.vy = (p.vy * ns) / sp;
        p.x += p.vx * DT; p.y += p.vy * DT;
        moving = true;
      }
      // Pockets
      for (const p of ps) {
        if (p.in) continue;
        for (const [px, py] of POCKETS) {
          const dx = p.x - px, dy = p.y - py;
          if (dx * dx + dy * dy < POCKET_R * POCKET_R) { p.in = true; p.vx = 0; p.vy = 0; p.x = px; p.y = py; pocketed.push(p.id); break; }
        }
      }
      // Cushions
      for (const p of ps) {
        if (p.in) continue;
        if (p.x < p.r) { p.x = p.r; p.vx = -p.vx * WALL_E; }
        if (p.x > 1 - p.r) { p.x = 1 - p.r; p.vx = -p.vx * WALL_E; }
        if (p.y < p.r) { p.y = p.r; p.vy = -p.vy * WALL_E; }
        if (p.y > 1 - p.r) { p.y = 1 - p.r; p.vy = -p.vy * WALL_E; }
      }
      // Piece-to-piece collisions (fixed order, so the result is deterministic)
      for (let i = 0; i < ps.length; i++) {
        const a = ps[i];
        if (a.in) continue;
        for (let j = i + 1; j < ps.length; j++) {
          const b = ps[j];
          if (b.in) continue;
          const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
          const d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr || d2 === 0) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          // Separate
          const overlap = rr - d, tot = a.m + b.m;
          a.x -= nx * overlap * (b.m / tot); a.y -= ny * overlap * (b.m / tot);
          b.x += nx * overlap * (a.m / tot); b.y += ny * overlap * (a.m / tot);
          // Bounce
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          if (rel <= 0) continue;
          const jimp = ((1 + BALL_E) * rel) / (1 / a.m + 1 / b.m);
          a.vx -= (jimp / a.m) * nx; a.vy -= (jimp / a.m) * ny;
          b.vx += (jimp / b.m) * nx; b.vy += (jimp / b.m) * ny;
          moving = true;
        }
      }
      if (opts.frames && step % every === 0) frames.push(ps.map((p) => (p.in ? null : [p.x, p.y])));
      t += DT; step++;
      if (!moving) break;
    }
    if (opts.frames) frames.push(ps.map((p) => (p.in ? null : [p.x, p.y])));
    ps.forEach((p) => { p.vx = 0; p.vy = 0; });
    return { pieces: ps, pocketed, frames };
  }

  // Nearest free spot to (x, y), used to place the striker and returned coins.
  function freeSpot(pieces, x, y, r) {
    const clear = (cx, cy) => pieces.every((p) => p.in || (p.x - cx) * (p.x - cx) + (p.y - cy) * (p.y - cy) >= (p.r + r + 0.002) * (p.r + r + 0.002));
    if (clear(x, y)) return [x, y];
    for (let k = 1; k < 60; k++) {
      const s = k * 0.006;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
        const cx = x + dx * s, cy = y + dy * s;
        if (cx > r && cx < 1 - r && cy > r && cy < 1 - r && clear(cx, cy)) return [cx, cy];
      }
    }
    return [x, y];
  }

  return { layout, simulate, strikerAt, freeSpot, COIN_R, STRIKER_R, POCKETS, POCKET_R, BASE, LINE_MIN, LINE_MAX, MAX_SPEED: 3.2 };
}));
