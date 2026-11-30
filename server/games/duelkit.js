const { shuffle } = require('./util');
const AI = require('./ai');

// Shared engine for 2-player board games with spectators and "winner stays on".
// A game supplies: init() → state, moves(state, seat) → legal moves, play(state, seat, move) → { again? },
// outcome(state) → null | { winnerSeat } | { draw: true }, how(state, result) → text, and view(state, seat).
function makeDuel(spec) {
  const TURN_MS = spec.turnMs || 90_000;

  function newRound(room, g) {
    room.clearTimers();
    g.seats = g.queue.filter((id) => room.player(id)?.connected).slice(0, 2);
    g.state = spec.init();
    g.turn = 0;
    g.result = null;
    g.roundNo++;
    if (g.seats.length === 2) startTurn(room, g);
  }

  function startTurn(room, g) {
    room.clearTimers();
    // A player with no legal moves passes (if the game allows it), otherwise the game is decided.
    const out = spec.outcome(g.state, g.turn);
    if (out) return finish(room, g, out);
    if (!spec.moves(g.state, g.turn).length) {
      if (spec.canPass) { room.system(`${room.name(g.seats[g.turn])} has no moves and passes.`); g.turn = 1 - g.turn; return startTurn(room, g); }
      return finish(room, g, { winnerSeat: 1 - g.turn, how: 'no moves left' });
    }
    g.endsAt = Date.now() + TURN_MS;
    room.setTimer(() => { finish(room, g, { winnerSeat: 1 - g.turn, how: 'on time' }); room.broadcast(); }, TURN_MS);
  }

  function finish(room, g, out) {
    room.clearTimers();
    const winner = out.winnerSeat === undefined ? null : g.seats[out.winnerSeat];
    g.result = { winner, draw: !winner, how: out.how || (spec.how ? spec.how(g.state, out) : '') };
    if (winner) {
      room.addScore(winner, 1);
      room.system(`🏅 ${room.name(winner)} wins${g.result.how ? ` ${g.result.how}` : ''}!`, 'good');
      const loser = g.seats.find((id) => id !== winner);
      g.queue = [...g.queue.filter((id) => id !== loser), loser];
    } else {
      room.system(`🤝 It’s a draw${g.result.how ? ` (${g.result.how})` : ''}.`);
      const second = g.seats[1];
      g.queue = [...g.queue.filter((id) => id !== second), second];
    }
  }

  const mod = {
    title: spec.title,
    minPlayers: 2,
    bots: !!spec.evaluate,
    maxBots: 1,
    botAct(room, g) {
      if (!spec.evaluate || g.result || g.seats.length < 2 || !room.isBot(g.seats[g.turn])) return;
      const move = AI.duelBest(spec, g.state, g.turn, AI.levelOf(room), spec.evaluate);
      if (move) mod.action(room, g, g.seats[g.turn], { type: 'move', move });
    },
    create: (room) => ({ queue: shuffle(room.connectedIds()), roundNo: 0, seats: [] }),
    start(room, g) { newRound(room, g); },
    join(room, g, pid) { if (!g.queue.includes(pid)) g.queue.push(pid); if (g.seats.length < 2 && !g.result) newRound(room, g); },
    leave(room, g, pid) {
      g.queue = g.queue.filter((id) => id !== pid);
      const s = g.seats.indexOf(pid);
      if (s >= 0 && !g.result && g.seats.length === 2) finish(room, g, { winnerSeat: 1 - s, how: 'by forfeit' });
    },
    action(room, g, pid, data) {
      if (data.type === 'next') { if (g.result || g.seats.length < 2) { newRound(room, g); room.broadcast(); } return; }
      const seat = g.seats.indexOf(pid);
      if (seat < 0 || g.result || g.seats.length < 2) return;
      if (data.type === 'resign') { finish(room, g, { winnerSeat: 1 - seat, how: 'by resignation' }); return room.broadcast(); }
      if (data.type !== 'move' || seat !== g.turn) return;
      const ok = spec.moves(g.state, seat).some((m) => spec.same(m, data.move));
      if (!ok) return;
      const r = spec.play(g.state, seat, data.move) || {};
      g.last = data.move;
      if (!r.again) g.turn = 1 - g.turn;
      startTurn(room, g);
      room.broadcast();
    },
    view(room, g, pid) {
      const seat = g.seats.indexOf(pid);
      const myTurn = seat >= 0 && seat === g.turn && !g.result && g.seats.length === 2;
      return {
        seats: g.seats, turn: g.turn, mySeat: seat, result: g.result, endsAt: g.endsAt, last: g.last || null, roundNo: g.roundNo,
        moves: myTurn ? spec.moves(g.state, seat) : [],
        queue: g.queue.filter((id) => room.player(id)?.connected && !g.seats.includes(id)),
        ...spec.view(g.state, seat),
      };
    },
  };
  return mod;
}

module.exports = { makeDuel };
