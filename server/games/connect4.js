const { duelGame } = require('./duel');
const AI = require('./ai');

const COLS = 7;
const ROWS = 6;
const at = (b, r, c) => (r >= 0 && r < ROWS && c >= 0 && c < COLS ? b[r * COLS + c] : undefined);

module.exports = duelGame({
  ai: AI.c4Best,
  title: 'Connect Four',
  newBoard: () => Array(COLS * ROWS).fill(null),
  applyMove(board, { col }, seat) {
    const c = Number(col);
    if (!Number.isInteger(c) || c < 0 || c >= COLS) return null;
    let r = ROWS - 1;
    while (r >= 0 && board[r * COLS + c] !== null) r--;
    if (r < 0) return null; // column full
    const idx = r * COLS + c;
    board[idx] = seat;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const line = [idx];
      for (const dir of [1, -1]) {
        let rr = r + dr * dir, cc = c + dc * dir;
        while (at(board, rr, cc) === seat) { line.push(rr * COLS + cc); rr += dr * dir; cc += dc * dir; }
      }
      if (line.length >= 4) return { win: true, line, last: idx };
    }
    return { draw: board.every((x) => x !== null), last: idx };
  },
});
