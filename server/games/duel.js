// Shared logic for 1v1 board games. With more than two players in the room it runs
// "winner stays on": the loser goes to the back of the queue and the next player steps in.
const AI = require('./ai');

function duelGame({ title, newBoard, applyMove, ai }) {
  const connectedQueue = (room, g) => g.queue.filter((id) => room.player(id)?.connected);

  function seat(room, g) {
    g.seats = connectedQueue(room, g).slice(0, 2);
    g.board = newBoard();
    g.result = null;
    g.last = null;
    g.turn = g.starter;
    g.roundNo++;
  }

  function finishRound(room, g, result) {
    g.result = result;
    if (result.winner) {
      room.addScore(result.winner, 1);
      room.system(`🏅 ${room.name(result.winner)} wins${result.forfeit ? ' by forfeit' : ''}!`, 'good');
      const loser = g.seats.find((id) => id !== result.winner);
      if (loser) g.queue = [...g.queue.filter((id) => id !== loser), loser];
    } else {
      room.system('🤝 It’s a draw!');
      const starterId = g.seats[g.starter];
      g.queue = [...g.queue.filter((id) => id !== starterId), starterId];
    }
  }

  const mod = {
    title,
    minPlayers: 2,
    bots: !!ai,
    maxBots: 1,
    // The computer moves when it's its turn (it never presses "Next game"; that's the human's call).
    botAct(room, g) {
      if (!ai || g.result || g.seats.length < 2 || !room.isBot(g.seats[g.turn])) return;
      const data = ai(g.board, g.turn, AI.levelOf(room));
      if (data) mod.action(room, g, g.seats[g.turn], { type: 'move', ...data });
    },

    create(room) {
      const g = { queue: room.connectedIds(), starter: 0, roundNo: 0 };
      seat(room, g);
      return g;
    },

    join(room, g, pid) {
      if (!g.queue.includes(pid)) g.queue.push(pid);
      if (g.seats.length < 2 && !g.result) seat(room, g);
    },

    leave(room, g, pid) {
      g.queue = g.queue.filter((id) => id !== pid);
      if (!g.seats.includes(pid)) return;
      const other = g.seats.find((id) => id !== pid);
      if (!g.result && other) finishRound(room, g, { winner: other, forfeit: true });
      g.seats = g.seats.filter((id) => id !== pid);
    },

    action(room, g, pid, data) {
      if (data.type === 'move') {
        if (g.result || g.seats.length < 2 || g.seats[g.turn] !== pid) return;
        const r = applyMove(g.board, data, g.turn);
        if (!r) return;
        g.last = r.last ?? null;
        if (r.win) finishRound(room, g, { winner: pid, line: r.line });
        else if (r.draw) finishRound(room, g, { draw: true });
        else g.turn = 1 - g.turn;
        room.broadcast();
      } else if (data.type === 'next') {
        if (!g.result && g.seats.length === 2) return;
        g.starter = 1 - g.starter;
        seat(room, g);
        room.broadcast();
      }
    },

    view(room, g, pid) {
      return {
        board: g.board,
        seats: g.seats,
        turn: g.turn,
        result: g.result,
        last: g.last,
        mySeat: g.seats.indexOf(pid),
        queue: connectedQueue(room, g).filter((id) => !g.seats.includes(id)),
        roundNo: g.roundNo,
      };
    },
  };
  return mod;
}

module.exports = { duelGame };
