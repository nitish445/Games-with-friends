const P = require('../../public/js/carrom-physics');
const { shuffle, standings } = require('./util');

// Carrom (freestyle): 2–4 players, each shoots from their own side. Any coin counts for whoever pockets it:
// ⚪ white 20, ⚫ black 10, 🔴 queen 50 (but you must "cover" her: pocket another coin in the same shot or
// your next one, or she goes back to the centre). Pocketing a coin earns another shot.
// Pocketing the striker is a foul: −10, and anything pocketed in that shot goes back.
// The game ends when the board is clear; most points wins.
const TURN_MS = 40_000;
const PTS = { w: 20, b: 10, q: 50 };

function newBoard(g) {
  g.pieces = P.layout();
  g.shotNo = 0;
  g.shot = null;
}

function startTurn(room, g) {
  room.clearTimers();
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => {
    room.system(`⏰ ${room.name(g.seats[g.turn])} ran out of time.`);
    if (g.queenPending === g.seats[g.turn]) returnQueen(g);
    nextPlayer(room, g);
    room.broadcast();
  }, TURN_MS);
}

function nextPlayer(room, g) {
  const n = g.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (g.turn + k) % n;
    if (room.player(g.seats[i])?.connected) { g.turn = i; break; }
  }
  startTurn(room, g);
}

function returnPiece(g, id) {
  const p = g.pieces.find((x) => x.id === id);
  const [x, y] = P.freeSpot(g.pieces.filter((x2) => x2 !== p), 0.5, 0.5, p.r);
  Object.assign(p, { in: false, x, y, vx: 0, vy: 0 });
}
function returnQueen(g) {
  returnPiece(g, 'q');
  g.queenPending = null;
  g.notes.push('👑 The queen wasn’t covered, so she goes back.');
}

function shoot(room, g, pid, t, vx, vy) {
  const side = g.sides[g.turn];
  const [sx, sy] = P.strikerAt(side, t);
  const [x, y] = P.freeSpot(g.pieces, sx, sy, P.STRIKER_R);
  const before = g.pieces.map((p) => ({ ...p }));
  const striker = { id: 's', kind: 's', x, y, vx, vy, r: P.STRIKER_R, m: 2.4, in: false };
  const res = P.simulate([...before, striker]);
  g.shotNo++;
  g.shots = (g.shots || 0) + 1;
  // Clients replay the shot from exactly these numbers.
  g.shot = { no: g.shotNo, by: pid, before: [...before, { ...striker }], pocketed: res.pocketed };
  g.pieces = res.pieces.filter((p) => p.id !== 's');
  g.notes = [];

  const coins = res.pocketed.filter((id) => id !== 's');
  const foul = res.pocketed.includes('s');
  let gained = 0;
  if (foul) {
    coins.forEach((id) => returnPiece(g, id));
    gained = -10;
    g.notes.push(`💥 Striker pocketed! −10${coins.length ? ' and the coins go back' : ''}.`);
    if (g.queenPending === pid) returnQueen(g);
  } else {
    const kinds = coins.map((id) => g.pieces.find((p) => p.id === id).kind);
    const others = kinds.filter((k) => k !== 'q').length;
    for (const k of kinds) if (k !== 'q') gained += PTS[k];
    if (g.queenPending === pid) {
      if (others) { gained += PTS.q; g.notes.push('👑 Queen covered! +50'); g.queenPending = null; }
      else returnQueen(g);
    }
    if (kinds.includes('q')) {
      if (others) { gained += PTS.q; g.notes.push('👑 Queen pocketed and covered! +50'); }
      else { g.queenPending = pid; g.notes.push('👑 Queen pocketed! Cover her with your next coin.'); }
    }
  }
  if (gained) room.addScore(pid, gained);
  g.lastGain = { pid, pts: gained, coins: foul ? [] : coins.map((id) => g.pieces.find((p) => p.id === id).kind) };
  // The striker returns to the next player's baseline.
  if (g.pieces.every((p) => p.in)) {
    room.clearTimers();
    g.phase = 'over';
    g.results = standings(room);
    if (g.seats.length === 1) room.system(`🎯 Board cleared in ${g.shots} shots!`, 'good');
    else room.system(`🏆 ${g.results[0]?.name} wins Carrom!`, 'good');
    return;
  }
  if (!foul && coins.length) { g.notes.push('🎯 Another shot!'); startTurn(room, g); } else nextPlayer(room, g);
}

module.exports = {
  title: 'Carrom',
  minPlayers: 1, // alone = practice: clear the board in as few shots as you can
  check: (room) => (room.connectedIds().length > 4 ? 'Carrom is for 2–4 players.' : null),
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 4);
    const sides = seats.length === 2 ? [0, 1] : [0, 3, 1, 2].slice(0, seats.length);
    const g = { seats, sides, turn: 0, phase: 'play', notes: [], queenPending: null };
    newBoard(g);
    return g;
  },
  start(room, g) { startTurn(room, g); room.broadcast(); },
  leave(room, g, pid) { if (g.seats[g.turn] === pid && g.phase === 'play') { nextPlayer(room, g); room.broadcast(); } },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || g.seats[g.turn] !== pid || data.type !== 'shoot') return;
    const t = Number(data.t), vx = Number(data.vx), vy = Number(data.vy);
    if (![t, vx, vy].every(Number.isFinite) || t < 0 || t > 1) return;
    const sp = Math.sqrt(vx * vx + vy * vy);
    if (sp < 0.05) return;
    const k = sp > P.MAX_SPEED ? P.MAX_SPEED / sp : 1;
    room.clearTimers();
    shoot(room, g, pid, t, vx * k, vy * k);
    room.broadcast();
  },
  view(room, g, pid) {
    const seat = g.seats.indexOf(pid);
    return {
      phase: g.phase, seats: g.seats, sides: g.sides, turn: g.turn, mySeat: seat, mySide: seat >= 0 ? g.sides[seat] : 0,
      pieces: g.pieces.map((p) => ({ id: p.id, kind: p.kind, x: p.x, y: p.y, in: p.in })), shot: g.shot, notes: g.notes,
      queenPending: g.queenPending, lastGain: g.lastGain || null, shots: g.shots || 0, practice: g.seats.length === 1, endsAt: g.endsAt, results: g.results || null,
      left: { w: g.pieces.filter((p) => p.kind === 'w' && !p.in).length, b: g.pieces.filter((p) => p.kind === 'b' && !p.in).length, q: g.pieces.some((p) => p.kind === 'q' && !p.in) },
    };
  },
};
