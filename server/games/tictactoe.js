const { duelGame } = require('./duel');
const AI = require('./ai');

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

module.exports = duelGame({
  ai: AI.tttBest,
  title: 'Tic-Tac-Toe',
  newBoard: () => Array(9).fill(null),
  applyMove(board, { cell }, seat) {
    const i = Number(cell);
    if (!Number.isInteger(i) || i < 0 || i > 8 || board[i] !== null) return null;
    board[i] = seat;
    const line = LINES.find((l) => l.every((c) => board[c] === seat));
    if (line) return { win: true, line, last: i };
    return { draw: board.every((c) => c !== null), last: i };
  },
});
