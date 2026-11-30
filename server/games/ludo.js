const { shuffle } = require('./util');
const { makeTurns } = require('./turns');

// Ludo for 2–4. Roll a 6 to bring a token out. Capturing sends the other token home to its yard.
// A 6, a capture, or reaching home earns another roll; three 6s in a row ends your turn.
// Token progress: -1 = yard, 0..50 = main track (relative to your start), 51..55 = home column, 56 = home.
const TITLE = 'Ludo';
const TURN_MS = 20_000;
const COLORS = ['red', 'green', 'yellow', 'blue'];
const START = { red: 0, green: 13, yellow: 26, blue: 39 };

// The 52 squares of the main track on a 15×15 grid, as [row, col], clockwise from Red's start.
const TRACK = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 7], [0, 8],
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14], [7, 14], [8, 14],
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9], [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8], [14, 7], [14, 6],
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0], [7, 0], [6, 0],
];
const HOME_COL = {
  red: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  green: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  blue: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
};
// Safe squares: each colour's start square and the star 8 squares further on.
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const trackIndex = (color, step) => (START[color] + step) % 52;

function legalMoves(g, pid, roll) {
  const color = g.colors[pid];
  return g.tokens[pid].map((step, i) => {
    if (step === 56) return null;
    if (step === -1) return roll === 6 ? i : null;
    return step + roll <= 56 ? i : null;
  }).filter((i) => i !== null);
}

const turns = makeTurns({
  turnMs: TURN_MS,
  onTimeout(room, g) {
    const pid = turns.current(g);
    if (g.roll === null) doRoll(room, g, pid);
    if (g.phase === 'play' && turns.current(g) === pid && g.roll !== null) {
      const moves = legalMoves(g, pid, g.roll);
      if (moves.length) move(room, g, pid, moves[0]);
    }
    room.broadcast();
  },
});

function nextTurn(room, g) {
  g.roll = null;
  g.sixes = 0;
  turns.advance(room, g);
}

function doRoll(room, g, pid) {
  const roll = 1 + Math.floor(Math.random() * 6);
  g.roll = roll;
  g.rollId++;
  g.lastRoll = { id: pid, value: roll, rollId: g.rollId };
  if (roll === 6) g.sixes++;
  if (g.sixes === 3) {
    room.system(`🎲 ${room.name(pid)} rolled three 6s in a row, turn over!`, 'warn');
    g.lastMove = null;
    return nextTurn(room, g);
  }
  const moves = legalMoves(g, pid, roll);
  if (!moves.length) {
    g.lastMove = { id: pid, text: `${room.name(pid)} rolled ${roll}, no moves` };
    // Let everyone see the roll for a moment, then pass the turn.
    g.waiting = true;
    room.clearTimers();
    room.setTimer(() => { g.waiting = false; nextTurn(room, g); room.broadcast(); }, 1100);
  } else if (moves.length === 1 || new Set(moves.map((i) => g.tokens[pid][i])).size === 1) {
    // Only one real choice: move it automatically.
    move(room, g, pid, moves[0]);
  } else {
    turns.startTimer(room, g);
  }
}

function move(room, g, pid, i) {
  const color = g.colors[pid];
  const roll = g.roll;
  const from = g.tokens[pid][i];
  const to = from === -1 ? 0 : from + roll;
  g.tokens[pid][i] = to;
  g.moveId++;
  let bonus = roll === 6;
  let text = `${room.name(pid)} ${from === -1 ? 'brought a token out' : `moved ${roll}`}`;
  // Capture: any opponent token on the same main-track square, unless it's a safe square.
  if (to <= 50) {
    const sq = trackIndex(color, to);
    if (!SAFE.has(sq)) {
      for (const other of g.seats) {
        if (other === pid) continue;
        g.tokens[other].forEach((s, j) => {
          if (s >= 0 && s <= 50 && trackIndex(g.colors[other], s) === sq) {
            g.tokens[other][j] = -1;
            bonus = true;
            text = `💥 ${room.name(pid)} captured ${room.name(other)}’s token!`;
            room.system(text, 'good');
          }
        });
      }
    }
  }
  if (to === 56) {
    bonus = true;
    text = `🏠 ${room.name(pid)} got a token home!`;
    if (g.tokens[pid].every((s) => s === 56)) return win(room, g, pid);
  }
  g.lastMove = { id: pid, token: i, from, to, text, moveId: g.moveId };
  g.roll = null;
  if (bonus) turns.startTimer(room, g); // roll again
  else nextTurn(room, g);
}

function win(room, g, pid) {
  room.clearTimers();
  g.phase = 'over';
  g.seats.forEach((id) => room.addScore(id, g.tokens[id].reduce((a, s) => a + Math.max(0, s), 0)));
  room.addScore(pid, 100);
  room.system(`🏆 ${room.name(pid)} got all four tokens home and wins Ludo!`, 'good');
  g.results = [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
}

module.exports = {
  title: TITLE,
  minPlayers: 2,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 4);
    // 2 players sit opposite each other (red & yellow), like a real board.
    const palette = seats.length === 2 ? ['red', 'yellow'] : COLORS;
    const colors = Object.fromEntries(seats.map((id, i) => [id, palette[i]]));
    // Turn order goes clockwise around the board.
    seats.sort((a, b) => COLORS.indexOf(colors[a]) - COLORS.indexOf(colors[b]));
    return {
      seats, colors, turn: 0, phase: 'play', roll: null, sixes: 0, rollId: 0, moveId: 0, waiting: false,
      tokens: Object.fromEntries(seats.map((id) => [id, [-1, -1, -1, -1]])), lastRoll: null, lastMove: null,
    };
  },
  start: (room, g) => turns.startTimer(room, g),
  bots: true,
  maxBots: 3,
  // Computer player: roll, then prefer a capture, getting home, bringing a token out, escaping danger, then the furthest token.
  botAct(room, g) {
    if (g.phase !== 'play' || g.waiting) return;
    const pid = turns.current(g);
    if (!room.isBot(pid)) return;
    if (g.roll === null) return module.exports.action(room, g, pid, { type: 'roll' });
    const ms = legalMoves(g, pid, g.roll);
    if (!ms.length) return;
    const color = g.colors[pid];
    const enemyAt = (sq) => g.seats.some((o) => o !== pid && g.tokens[o].some((st) => st >= 0 && st <= 50 && trackIndex(g.colors[o], st) === sq));
    const threatened = (sq) => !SAFE.has(sq) && g.seats.some((o) => o !== pid && g.tokens[o].some((st) => {
      if (st < 0 || st > 50) return false;
      const d = (sq - trackIndex(g.colors[o], st) + 52) % 52;
      return d >= 1 && d <= 6;
    }));
    const score = (i) => {
      const from = g.tokens[pid][i], to = from === -1 ? 0 : from + g.roll;
      const sq = to <= 50 ? trackIndex(color, to) : null;
      let v = to;
      if (sq !== null && !SAFE.has(sq) && enemyAt(sq)) v += 100;
      if (to === 56) v += 80;
      if (from === -1) v += 60;
      if (from >= 0 && from <= 50 && threatened(trackIndex(color, from))) v += 30;
      if (sq !== null && threatened(sq)) v -= 25;
      if (sq !== null && SAFE.has(sq)) v += 10;
      return v + Math.random() * 3;
    };
    const best = ms.reduce((a, b) => (score(b) > score(a) ? b : a));
    module.exports.action(room, g, pid, { type: 'move', token: best });
  },
  leave(room, g, pid) {
    if (g.phase !== 'play' || !g.seats.includes(pid)) return;
    const wasTurn = turns.current(g) === pid;
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); return; }
    if (wasTurn) { g.roll = null; g.sixes = 0; }
  },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || turns.current(g) !== pid || g.waiting) return;
    if (data.type === 'roll' && g.roll === null) doRoll(room, g, pid);
    else if (data.type === 'move' && g.roll !== null) {
      const i = Number(data.token);
      if (!legalMoves(g, pid, g.roll).includes(i)) return;
      move(room, g, pid, i);
    } else return;
    room.broadcast();
  },
  view: (room, g, pid) => ({
    phase: g.phase, seats: g.seats, turn: g.turn, colors: g.colors, tokens: g.tokens, roll: g.roll,
    movable: g.phase === 'play' && turns.current(g) === pid && g.roll !== null && !g.waiting ? legalMoves(g, pid, g.roll) : [],
    lastRoll: g.lastRoll, lastMove: g.lastMove, endsAt: g.endsAt, waiting: g.waiting,
    board: { track: TRACK, homeCol: HOME_COL, start: START, safe: [...SAFE] },
    results: g.results || null,
  }),
};
