const { shuffle, standings, optChoice } = require('./util');

// Mine Battle: one shared minefield, players take turns.
//  • Open a cell: +1 point per safe cell it uncovers (empty areas flood open, max 8). Turn passes.
//  • Flag a cell you think is a mine: right = +3 and you go again; wrong = −2 and the turn passes.
//  • Open a mine: 💥 −5, the mine is shown, and the turn passes.
// The first open of the game is always safe. When every safe cell is open, the game ends.
const SIZES = { small: { w: 8, h: 8, mines: 12 }, medium: { w: 10, h: 10, mines: 18 }, large: { w: 12, h: 12, mines: 28 } };
const TURN_MS = 20_000;

function neighbours(g, i) {
  const r = Math.floor(i / g.w), c = i % g.w, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const rr = r + dr, cc = c + dc;
    if (rr >= 0 && rr < g.h && cc >= 0 && cc < g.w) out.push(rr * g.w + cc);
  }
  return out;
}

function layMines(g, safe) {
  const keepClear = new Set([safe, ...neighbours(g, safe)]);
  const spots = shuffle([...Array(g.w * g.h).keys()].filter((i) => !keepClear.has(i))).slice(0, g.mines);
  g.mine = Array(g.w * g.h).fill(false);
  spots.forEach((i) => { g.mine[i] = true; });
  g.count = g.mine.map((_, i) => neighbours(g, i).filter((j) => g.mine[j]).length);
}

function flood(g, start, pid) {
  const stack = [start];
  let n = 0;
  while (stack.length) {
    const i = stack.pop();
    if (g.cells[i]) continue;
    g.cells[i] = { open: true, by: pid };
    n++;
    if (g.count[i] === 0) neighbours(g, i).forEach((j) => { if (!g.cells[j] && !g.mine[j]) stack.push(j); });
  }
  return n;
}

const players = (room, g) => g.order.filter((id) => room.player(id)?.connected);

function nextTurn(room, g, again = false) {
  room.clearTimers();
  if (g.safeLeft === 0) return finish(room, g);
  const ps = players(room, g);
  if (!ps.length) return;
  if (!again || !ps.includes(g.turn)) {
    const i = ps.indexOf(g.turn);
    g.turn = ps[(i + 1) % ps.length] ?? ps[0];
  }
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => { g.last = { pid: g.turn, kind: 'timeout' }; nextTurn(room, g); room.broadcast(); }, TURN_MS);
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(`🏆 ${g.results[0]?.name} wins Mine Battle!`, 'good');
}

module.exports = {
  title: 'Mine Battle',
  minPlayers: 1,
  create(room) {
    const size = SIZES[optChoice(room, 'size', Object.keys(SIZES), 'medium')];
    const order = shuffle(room.connectedIds());
    return { ...size, order, turn: order[order.length - 1], cells: {}, mine: null, phase: 'play', safeLeft: size.w * size.h - size.mines, last: null, gains: {} };
  },
  start(room, g) { nextTurn(room, g); room.broadcast(); },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) { if (g.turn === pid && g.phase === 'play') { nextTurn(room, g); room.broadcast(); } },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || pid !== g.turn) return;
    const i = Number(data.i);
    if (!Number.isInteger(i) || i < 0 || i >= g.w * g.h || g.cells[i]) return;
    const score = (n) => { room.addScore(pid, n); g.gains[pid] = (g.gains[pid] || 0) + n; };
    if (data.type === 'open') {
      const first = !g.mine;
      if (first) layMines(g, i);
      if (g.mine[i]) {
        g.cells[i] = { boom: true, by: pid };
        score(-5);
        g.last = { pid, kind: 'boom', i, pts: -5 };
        room.system(`💥 ${room.name(pid)} hit a mine! (−5)`, 'warn');
        nextTurn(room, g);
      } else {
        const n = flood(g, i, pid);
        g.safeLeft -= n;
        const pts = first ? 0 : Math.min(n, 8); // the opening move is free; big floods are capped at 8
        if (pts) score(pts);
        g.last = { pid, kind: 'open', i, pts, n };
        nextTurn(room, g);
      }
    } else if (data.type === 'flag') {
      if (!g.mine) return; // nothing to flag before the first open
      if (g.mine[i]) {
        g.cells[i] = { flag: true, by: pid };
        score(3);
        g.last = { pid, kind: 'flag', i, pts: 3 };
        nextTurn(room, g, true);
      } else {
        score(-2);
        g.last = { pid, kind: 'badflag', i, pts: -2 };
        room.system(`🚩 ${room.name(pid)} flagged a safe cell (−2)`, 'warn');
        nextTurn(room, g);
      }
    } else return;
    room.broadcast();
  },
  view(room, g) {
    const over = g.phase === 'over';
    const board = [...Array(g.w * g.h).keys()].map((i) => {
      const c = g.cells[i];
      if (c?.open) return { n: g.count[i], by: c.by };
      if (c?.boom) return { boom: true, by: c.by };
      if (c?.flag) return { flag: true, by: c.by };
      if (over && g.mine?.[i]) return { mine: true };
      return null;
    });
    return {
      phase: g.phase, w: g.w, h: g.h, mines: g.mines, board, turn: g.turn, endsAt: g.endsAt, last: g.last,
      minesLeft: g.mines - board.filter((c) => c?.boom || c?.flag).length, safeLeft: g.safeLeft, gains: g.gains,
      results: g.results || null,
    };
  },
};
