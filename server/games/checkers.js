const { makeDuel } = require('./duelkit');
const AI = require('./ai');

// Checkers (English draughts) on an 8×8 board. Seat 0 (🔴) starts at the bottom and moves up.
// Captures are compulsory; a capturing piece keeps jumping while it can; reaching the far row crowns a king.
// Board cells: null | 'r' | 'R' (king) | 'b' | 'B'.
const at = (r, c) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);
const mine = (p, seat) => p && (seat === 0 ? p.toLowerCase() === 'r' : p.toLowerCase() === 'b');
const enemy = (p, seat) => p && !mine(p, seat);

function init() {
  const board = Array(64).fill(null);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) {
    if (r < 3) board[at(r, c)] = 'b';
    if (r > 4) board[at(r, c)] = 'r';
  }
  return { board, chain: null, sinceCapture: 0 };
}

function pieceMoves(b, i, seat) {
  const p = b[i];
  const r = Math.floor(i / 8), c = i % 8;
  const king = p === p.toUpperCase();
  const dirs = king ? [-1, 1] : [seat === 0 ? -1 : 1];
  const steps = [], jumps = [];
  for (const dr of dirs) for (const dc of [-1, 1]) {
    const one = at(r + dr, c + dc);
    if (one < 0) continue;
    if (!b[one]) steps.push({ from: i, to: one });
    else if (enemy(b[one], seat)) {
      const two = at(r + 2 * dr, c + 2 * dc);
      if (two >= 0 && !b[two]) jumps.push({ from: i, to: two, cap: one });
    }
  }
  return { steps, jumps };
}

function moves(s, seat) {
  if (s.chain !== null) return pieceMoves(s.board, s.chain, seat).jumps;
  let steps = [], jumps = [];
  s.board.forEach((p, i) => { if (mine(p, seat)) { const m = pieceMoves(s.board, i, seat); steps = steps.concat(m.steps); jumps = jumps.concat(m.jumps); } });
  return jumps.length ? jumps : steps;
}

function play(s, seat, m) {
  const mv = moves(s, seat).find((x) => x.from === m.from && x.to === m.to);
  const b = s.board;
  b[mv.to] = b[mv.from];
  b[mv.from] = null;
  const row = Math.floor(mv.to / 8);
  let crowned = false;
  if ((seat === 0 && row === 0 && b[mv.to] === 'r') || (seat === 1 && row === 7 && b[mv.to] === 'b')) { b[mv.to] = b[mv.to].toUpperCase(); crowned = true; }
  if (mv.cap !== undefined) {
    b[mv.cap] = null;
    s.sinceCapture = 0;
    // Keep jumping with the same piece if possible (a newly crowned king's turn ends).
    if (!crowned && pieceMoves(b, mv.to, seat).jumps.length) { s.chain = mv.to; return { again: true }; }
  } else s.sinceCapture++;
  s.chain = null;
  return {};
}

function outcome(s, turn) {
  const count = (seat) => s.board.filter((p) => mine(p, seat)).length;
  if (!count(0)) return { winnerSeat: 1, how: 'by capturing every piece' };
  if (!count(1)) return { winnerSeat: 0, how: 'by capturing every piece' };
  if (s.sinceCapture >= 80) return { draw: true, how: '40 moves without a capture' };
  void turn;
  return null;
}

module.exports = makeDuel({
  title: 'Checkers',
  init, moves, play, outcome,
  evaluate: AI.checkersEval,
  same: (a, b) => a.from === Number(b?.from) && a.to === Number(b?.to),
  view: (s) => ({ board: s.board, chain: s.chain }),
});
module.exports.internals = { init, moves, play };
