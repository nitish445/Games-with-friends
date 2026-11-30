const { makeDuel } = require('./duelkit');
const AI = require('./ai');

// Reversi: place a disc so it sandwiches a line of the opponent's discs, which flip to your colour.
// No legal move = pass; when neither can move, most discs wins. Seat 0 = ⚫ (moves first), seat 1 = ⚪.
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

function init() {
  const board = Array(64).fill(null);
  board[27] = 1; board[28] = 0; board[35] = 0; board[36] = 1;
  return { board };
}

function flips(b, i, seat) {
  if (b[i] !== null) return [];
  const r0 = Math.floor(i / 8), c0 = i % 8, out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === 1 - seat) { line.push(r * 8 + c); r += dr; c += dc; }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && b[r * 8 + c] === seat) out.push(...line);
  }
  return out;
}

const moves = (s, seat) => [...Array(64).keys()].filter((i) => flips(s.board, i, seat).length).map((i) => ({ at: i }));

function play(s, seat, m) {
  const i = Number(m.at);
  flips(s.board, i, seat).forEach((j) => { s.board[j] = seat; });
  s.board[i] = seat;
  return {};
}

function outcome(s) {
  if (moves(s, 0).length || moves(s, 1).length) return null;
  const n0 = s.board.filter((x) => x === 0).length, n1 = s.board.filter((x) => x === 1).length;
  if (n0 === n1) return { draw: true, how: `${n0}–${n1}` };
  return { winnerSeat: n0 > n1 ? 0 : 1, how: `${Math.max(n0, n1)}–${Math.min(n0, n1)}` };
}

module.exports = makeDuel({
  title: 'Reversi',
  canPass: true,
  init, moves, play, outcome,
  evaluate: AI.reversiEval(moves),
  same: (a, b) => a.at === Number(b?.at),
  view: (s) => ({ board: s.board, counts: [s.board.filter((x) => x === 0).length, s.board.filter((x) => x === 1).length] }),
});
