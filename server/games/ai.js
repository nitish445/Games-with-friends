// Computer opponents. Levels: easy (makes mistakes), medium, hard (searches deeper).
const LEVELS = ['easy', 'medium', 'hard'];
const levelOf = (room) => (LEVELS.includes(room.opts?.level) ? room.opts.level : 'medium');
const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clone = (s) => JSON.parse(JSON.stringify(s));

// ---------- Generic alpha-beta for games built on duelkit (moves / play / outcome) ----------
// play() may return { again: true } (same side moves again, e.g. checkers multi-jumps).
function duelBest(spec, state, seat, level, evaluate) {
  const depth = { easy: 1, medium: 3, hard: 5 }[level];
  const deadline = Date.now() + 1500; // never think for too long
  function score(s, side, d, alpha, beta) {
    const out = spec.outcome(s, side);
    if (out) return out.draw ? 0 : (out.winnerSeat === side ? 100000 + d : -100000 - d);
    if (d === 0 || Date.now() > deadline) return evaluate(s, side);
    let ms = spec.moves(s, side);
    if (!ms.length) {
      if (spec.canPass) return -score(s, 1 - side, d - 1, -beta, -alpha);
      return -100000 - d;
    }
    let best = -Infinity;
    for (const m of ms) {
      const n = clone(s);
      const r = spec.play(n, side, m) || {};
      const v = r.again ? score(n, side, d, alpha, beta) : -score(n, 1 - side, d - 1, -beta, -alpha);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  const ms = spec.moves(state, seat);
  if (!ms.length) return null;
  if (level === 'easy' && Math.random() < 0.35) return rnd(ms);
  let best = null, bestV = -Infinity;
  for (const m of ms.sort(() => Math.random() - 0.5)) {
    const n = clone(state);
    const r = spec.play(n, seat, m) || {};
    const v = r.again ? score(n, seat, depth - 1, -Infinity, Infinity) : -score(n, 1 - seat, depth - 1, -Infinity, Infinity);
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

// Reversi: corners are gold, squares next to corners are dangerous, mobility helps.
const RV_W = [
  120, -20, 20, 5, 5, 20, -20, 120, -20, -40, -5, -5, -5, -5, -40, -20, 20, -5, 15, 3, 3, 15, -5, 20, 5, -5, 3, 3, 3, 3, -5, 5,
  5, -5, 3, 3, 3, 3, -5, 5, 20, -5, 15, 3, 3, 15, -5, 20, -20, -40, -5, -5, -5, -5, -40, -20, 120, -20, 20, 5, 5, 20, -20, 120,
];
const reversiEval = (moves) => (s, side) => {
  let v = 0;
  s.board.forEach((x, i) => { if (x === side) v += RV_W[i]; else if (x === 1 - side) v -= RV_W[i]; });
  return v + 6 * (moves(s, side).length - moves(s, 1 - side).length);
};
// Checkers: material, kings are worth more, and pushing forward helps.
const checkersEval = (s, side) => {
  let v = 0;
  s.board.forEach((p, i) => {
    if (!p) return;
    const red = p.toLowerCase() === 'r', king = p === p.toUpperCase(), row = Math.floor(i / 8);
    const val = (king ? 170 : 100) + (king ? 0 : red ? (7 - row) * 3 : row * 3) + ([2, 3, 4, 5].includes(i % 8) ? 2 : 0);
    v += (red ? 0 : 1) === side ? val : -val;
  });
  return v;
};

// ---------- Tic-Tac-Toe: perfect play (with deliberate slips on easier levels) ----------
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
function tttBest(board, seat, level) {
  const free = board.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  if (!free.length) return null;
  if ((level === 'easy' && Math.random() < 0.5) || (level === 'medium' && Math.random() < 0.15)) return { cell: rnd(free) };
  const win = (b, s) => TTT_LINES.some((l) => l.every((c) => b[c] === s));
  function mm(b, side) {
    if (win(b, seat)) return 10;
    if (win(b, 1 - seat)) return -10;
    const f = b.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (!f.length) return 0;
    const vals = f.map((i) => { b[i] = side; const v = mm(b, 1 - side); b[i] = null; return v; });
    return side === seat ? Math.max(...vals) - 0.1 : Math.min(...vals) + 0.1;
  }
  let best = [], bestV = -Infinity;
  for (const i of free) {
    const b = board.slice(); b[i] = seat;
    const v = mm(b, 1 - seat);
    if (v > bestV + 1e-9) { bestV = v; best = [i]; } else if (Math.abs(v - bestV) < 1e-9) best.push(i);
  }
  return { cell: rnd(best) };
}

// ---------- Connect Four: alpha-beta with a window heuristic ----------
const C4C = 7, C4R = 6;
function c4Best(board, seat, level) {
  const depth = { easy: 2, medium: 4, hard: 7 }[level];
  const openCols = (b) => [3, 2, 4, 1, 5, 0, 6].filter((c) => b[c] === null);
  const drop = (b, c, s) => { for (let r = C4R - 1; r >= 0; r--) if (b[r * C4C + c] === null) { b[r * C4C + c] = s; return r * C4C + c; } return -1; };
  const windows = [];
  for (let r = 0; r < C4R; r++) for (let c = 0; c < C4C; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
    if (cells.every(([y, x]) => y >= 0 && y < C4R && x >= 0 && x < C4C)) windows.push(cells.map(([y, x]) => y * C4C + x));
  }
  const winner = (b) => { for (const w of windows) { const v = b[w[0]]; if (v !== null && w.every((i) => b[i] === v)) return v; } return null; };
  const evaluate = (b, s) => {
    let v = 0;
    for (const w of windows) {
      const mine = w.filter((i) => b[i] === s).length, theirs = w.filter((i) => b[i] === 1 - s).length;
      if (mine && !theirs) v += [0, 1, 5, 50][mine];
      else if (theirs && !mine) v -= [0, 1, 6, 60][theirs];
    }
    for (let r = 0; r < C4R; r++) if (b[r * C4C + 3] === s) v += 3;
    return v;
  };
  function neg(b, s, d, alpha, beta) {
    const w = winner(b);
    if (w !== null) return w === s ? 100000 + d : -100000 - d;
    const cols = openCols(b);
    if (!cols.length) return 0;
    if (d === 0) return evaluate(b, s);
    let best = -Infinity;
    for (const c of cols) {
      const i = drop(b, c, s);
      const v = -neg(b, 1 - s, d - 1, -beta, -alpha);
      b[i] = null;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  const cols = openCols(board);
  if (!cols.length) return null;
  if (level === 'easy' && Math.random() < 0.3) return { col: rnd(cols) };
  let best = cols[0], bestV = -Infinity;
  for (const c of cols) {
    const b = board.slice();
    drop(b, c, seat);
    const v = -neg(b, 1 - seat, depth - 1, -Infinity, Infinity) + Math.random() * 0.5;
    if (v > bestV) { bestV = v; best = c; }
  }
  return { col: best };
}

// ---------- Chess: alpha-beta over the game's own legal-move generator ----------
const VAL = { P: 100, N: 320, B: 330, R: 500, Q: 900, K: 0 };
const CENTER = (i) => { const r = Math.floor(i / 8), c = i % 8; return 3.5 - Math.max(Math.abs(r - 3.5), Math.abs(c - 3.5)); };
function chessEval(board, col) {
  let v = 0;
  board.forEach((p, i) => {
    if (!p) return;
    const k = p[1], r = Math.floor(i / 8);
    let x = VAL[k];
    if (k === 'N' || k === 'B') x += CENTER(i) * 8;
    if (k === 'P') x += (p[0] === 'w' ? 6 - r : r - 1) * 6 + CENTER(i) * 3;
    if (k === 'Q') x += CENTER(i) * 2;
    v += p[0] === col ? x : -x;
  });
  return v;
}
function chessBest(C, state, level) {
  const depth = { easy: 1, medium: 2, hard: 3 }[level];
  const col = state.toMove;
  const deadline = Date.now() + 2500;
  const order = (s, ms) => ms.map((m) => ({ m, k: (s.board[m.to] ? VAL[s.board[m.to][1]] * 10 - VAL[s.board[m.from][1]] : 0) + (m.promo ? 800 : 0) })).sort((a, b) => b.k - a.k).map((x) => x.m);
  function neg(s, d, alpha, beta) {
    const ms = C.legal(s);
    if (!ms.length) {
      const king = s.board.indexOf(`${s.toMove}K`);
      const inCheck = C.attacked(king, s.toMove === 'w' ? 'b' : 'w', s.board);
      return inCheck ? -100000 - d : 0;
    }
    if (d <= 0 || Date.now() > deadline) return chessEval(s.board, s.toMove);
    let best = -Infinity;
    for (const m of order(s, ms)) {
      const v = -neg(C.apply(s, m), d - 1, -beta, -alpha);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }
  const ms = C.legal(state);
  if (!ms.length) return null;
  if (level === 'easy' && Math.random() < 0.3) return rnd(ms);
  let best = null, bestV = -Infinity;
  for (const m of order(state, ms)) {
    const v = -neg(C.apply(state, m), depth - 1, -Infinity, Infinity) + Math.random() * 6;
    if (v > bestV) { bestV = v; best = m; }
  }
  void col;
  return best;
}

module.exports = { levelOf, duelBest, reversiEval, checkersEval, tttBest, c4Best, chessBest, LEVELS };
