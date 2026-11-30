const { shuffle } = require('./util');
const AI = require('./ai');

// Chess with full rules: castling, en passant, promotion, check, checkmate, stalemate, insufficient material,
// and the 50-move rule. Two players; everyone else watches. "Winner stays on" like the other duel games:
// the loser goes to the back of the queue, and the next challenger gets White.
// Board: 64 squares, index = row * 8 + col, row 0 = Black's back rank (top). Pieces: 'wK', 'bP', …
const TURN_MS = 180_000; // 3 minutes per move, so nobody can stall forever
const START = [
  'bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR', ...Array(8).fill('bP'), ...Array(32).fill(null),
  ...Array(8).fill('wP'), 'wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR',
];
const rc = (i) => [Math.floor(i / 8), i % 8];
const at = (r, c) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);
const other = (col) => (col === 'w' ? 'b' : 'w');
const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const ROOK_D = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const BISHOP_D = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

function attacked(sq, by, b) {
  const [r, c] = rc(sq);
  const dir = by === 'w' ? 1 : -1; // pawns of `by` attack from this direction
  for (const dc of [-1, 1]) { const i = at(r + dir, c + dc); if (i >= 0 && b[i] === `${by}P`) return true; }
  for (const [dr, dc] of KNIGHT) { const i = at(r + dr, c + dc); if (i >= 0 && b[i] === `${by}N`) return true; }
  for (const [dr, dc] of KING) { const i = at(r + dr, c + dc); if (i >= 0 && b[i] === `${by}K`) return true; }
  for (const [dirs, kinds] of [[ROOK_D, ['R', 'Q']], [BISHOP_D, ['B', 'Q']]]) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (at(rr, cc) >= 0) {
        const p = b[at(rr, cc)];
        if (p) { if (p[0] === by && kinds.includes(p[1])) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}

function pseudo(s, col) {
  const b = s.board, moves = [];
  const add = (from, to, extra = {}) => moves.push({ from, to, ...extra });
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p[0] !== col) continue;
    const [r, c] = rc(i);
    const kind = p[1];
    if (kind === 'P') {
      const d = col === 'w' ? -1 : 1, startRow = col === 'w' ? 6 : 1, lastRow = col === 'w' ? 0 : 7;
      const one = at(r + d, c);
      const promo = r + d === lastRow;
      if (one >= 0 && !b[one]) {
        add(i, one, promo ? { promo: true } : {});
        const two = at(r + 2 * d, c);
        if (r === startRow && !b[two]) add(i, two, { double: true });
      }
      for (const dc of [-1, 1]) {
        const t = at(r + d, c + dc);
        if (t < 0) continue;
        if (b[t] && b[t][0] !== col) add(i, t, promo ? { promo: true } : {});
        if (t === s.ep) add(i, t, { enPassant: true });
      }
    } else if (kind === 'N' || kind === 'K') {
      for (const [dr, dc] of kind === 'N' ? KNIGHT : KING) {
        const t = at(r + dr, c + dc);
        if (t >= 0 && (!b[t] || b[t][0] !== col)) add(i, t);
      }
      if (kind === 'K') {
        // Castling: king and rook unmoved, squares between empty, king not in or passing through check.
        const row = col === 'w' ? 7 : 0;
        if (i === at(row, 4) && !attacked(i, other(col), b)) {
          if (s.castle[`${col}K`] && !b[at(row, 5)] && !b[at(row, 6)] && b[at(row, 7)] === `${col}R`
            && !attacked(at(row, 5), other(col), b) && !attacked(at(row, 6), other(col), b)) add(i, at(row, 6), { castle: 'K' });
          if (s.castle[`${col}Q`] && !b[at(row, 3)] && !b[at(row, 2)] && !b[at(row, 1)] && b[at(row, 0)] === `${col}R`
            && !attacked(at(row, 3), other(col), b) && !attacked(at(row, 2), other(col), b)) add(i, at(row, 2), { castle: 'Q' });
        }
      }
    } else {
      const dirs = kind === 'R' ? ROOK_D : kind === 'B' ? BISHOP_D : [...ROOK_D, ...BISHOP_D];
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (at(rr, cc) >= 0) {
          const t = at(rr, cc);
          if (b[t]) { if (b[t][0] !== col) add(i, t); break; }
          add(i, t);
          rr += dr; cc += dc;
        }
      }
    }
  }
  return moves;
}

function apply(s, m, promoTo = 'Q') {
  const b = s.board.slice();
  const p = b[m.from];
  const col = p[0];
  let captured = b[m.to];
  b[m.to] = p;
  b[m.from] = null;
  if (m.enPassant) { const [r, c] = rc(m.to); const cap = at(r + (col === 'w' ? 1 : -1), c); captured = b[cap]; b[cap] = null; }
  if (m.promo) b[m.to] = `${col}${'QRBN'.includes(promoTo) ? promoTo : 'Q'}`;
  if (m.castle) {
    const row = col === 'w' ? 7 : 0;
    if (m.castle === 'K') { b[at(row, 5)] = b[at(row, 7)]; b[at(row, 7)] = null; }
    else { b[at(row, 3)] = b[at(row, 0)]; b[at(row, 0)] = null; }
  }
  const castle = { ...s.castle };
  if (p[1] === 'K') { castle[`${col}K`] = false; castle[`${col}Q`] = false; }
  for (const [sq, key] of [[63, 'wK'], [56, 'wQ'], [7, 'bK'], [0, 'bQ']]) if (m.from === sq || m.to === sq) castle[key] = false;
  return {
    board: b, castle, toMove: other(col),
    ep: m.double ? (m.from + m.to) / 2 : null,
    halfmove: p[1] === 'P' || captured ? 0 : s.halfmove + 1,
    captured,
  };
}

function legal(s, col = s.toMove) {
  return pseudo(s, col).filter((m) => {
    const n = apply(s, m);
    const king = n.board.indexOf(`${col}K`);
    return !attacked(king, other(col), n.board);
  });
}

function insufficient(b) {
  const pcs = b.filter(Boolean).filter((p) => p[1] !== 'K');
  return !pcs.length || (pcs.length === 1 && 'BN'.includes(pcs[0][1]));
}

function newRound(room, g) {
  room.clearTimers();
  const q = g.queue.filter((id) => room.player(id)?.connected);
  g.seats = q.slice(0, 2); // seat 0 = White
  g.state = { board: START.slice(), castle: { wK: true, wQ: true, bK: true, bQ: true }, toMove: 'w', ep: null, halfmove: 0 };
  g.result = null;
  g.last = null;
  g.captured = { w: [], b: [] };
  g.roundNo++;
  if (g.seats.length === 2) timer(room, g);
}

function timer(room, g) {
  room.clearTimers();
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => {
    const loser = g.seats[g.state.toMove === 'w' ? 0 : 1];
    finish(room, g, { winner: g.seats.find((id) => id !== loser), how: 'on time' });
    room.broadcast();
  }, TURN_MS);
}

function finish(room, g, result) {
  room.clearTimers();
  g.result = result;
  if (result.winner) {
    room.addScore(result.winner, 1);
    room.system(`♟️ ${room.name(result.winner)} wins ${result.how}!`, 'good');
    const loser = g.seats.find((id) => id !== result.winner);
    g.queue = [...g.queue.filter((id) => id !== loser), loser];
  } else {
    room.system(`🤝 Draw by ${result.how}.`);
    const black = g.seats[1];
    g.queue = [...g.queue.filter((id) => id !== black), black];
  }
}

module.exports = {
  title: 'Chess',
  minPlayers: 2,
  legal, apply, attacked, START,
  bots: true,
  maxBots: 1,
  botAct(room, g) {
    if (g.result || g.seats.length < 2) return;
    const id = g.seats[g.state.toMove === 'w' ? 0 : 1];
    if (!room.isBot(id)) return;
    const m = AI.chessBest(module.exports, g.state, AI.levelOf(room));
    if (m) module.exports.action(room, g, id, { type: 'move', from: m.from, to: m.to, promo: 'Q' });
  },
  create: (room) => ({ queue: shuffle(room.connectedIds()), roundNo: 0 }),
  start(room, g) { newRound(room, g); },
  join(room, g, pid) { if (!g.queue.includes(pid)) g.queue.push(pid); if (g.seats.length < 2 && !g.result) newRound(room, g); },
  leave(room, g, pid) {
    g.queue = g.queue.filter((id) => id !== pid);
    if (g.seats.includes(pid) && !g.result && g.seats.length === 2) finish(room, g, { winner: g.seats.find((id) => id !== pid), how: 'by forfeit' });
  },
  action(room, g, pid, data) {
    const seat = g.seats.indexOf(pid);
    if (data.type === 'next') {
      if (!g.result && g.seats.length === 2) return;
      newRound(room, g);
      return room.broadcast();
    }
    if (seat < 0 || g.result || g.seats.length < 2) return;
    const col = seat === 0 ? 'w' : 'b';
    if (data.type === 'resign') { finish(room, g, { winner: g.seats[1 - seat], how: 'by resignation' }); return room.broadcast(); }
    if (data.type !== 'move' || g.state.toMove !== col) return;
    const m = legal(g.state).find((x) => x.from === Number(data.from) && x.to === Number(data.to));
    if (!m) return;
    const next = apply(g.state, m, String(data.promo || 'Q').toUpperCase());
    if (next.captured) g.captured[col].push(next.captured);
    g.state = next;
    g.last = { from: m.from, to: m.to };
    const replies = legal(next);
    const check = attacked(next.board.indexOf(`${next.toMove}K`), col, next.board);
    g.check = check;
    if (!replies.length) finish(room, g, check ? { winner: pid, how: 'by checkmate ♚' } : { draw: true, how: 'stalemate' });
    else if (insufficient(next.board)) finish(room, g, { draw: true, how: 'insufficient material' });
    else if (next.halfmove >= 100) finish(room, g, { draw: true, how: 'the 50-move rule' });
    else { if (check) room.system(`♚ Check on ${room.name(g.seats[next.toMove === 'w' ? 0 : 1])}!`); timer(room, g); }
    room.broadcast();
  },
  view(room, g, pid) {
    const seat = g.seats.indexOf(pid);
    const s = g.state;
    const mine = seat >= 0 && !g.result && g.seats.length === 2 && s.toMove === (seat === 0 ? 'w' : 'b');
    return {
      seats: g.seats, board: s.board, toMove: s.toMove, mySeat: seat, last: g.last, check: !g.result && g.check,
      legal: mine ? legal(s).map((m) => [m.from, m.to, m.promo ? 1 : 0]) : [],
      captured: g.captured, result: g.result, endsAt: g.endsAt, roundNo: g.roundNo,
      queue: g.queue.filter((id) => room.player(id)?.connected && !g.seats.includes(id)),
    };
  },
};
