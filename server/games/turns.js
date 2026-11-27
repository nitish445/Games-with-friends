// Shared turn handling for turn-based board games with 2+ seated players and a per-turn timer.
const { standings } = require('./util');

function makeTurns({ turnMs, onTimeout }) {
  const api = {
    current: (g) => g.seats[g.turn],
    startTimer(room, g) {
      room.clearTimers();
      if (g.phase !== 'play') return;
      g.endsAt = Date.now() + turnMs;
      room.setTimer(() => { onTimeout(room, g); }, turnMs);
    },
    advance(room, g) {
      g.turn = (g.turn + 1) % g.seats.length;
      api.startTimer(room, g);
    },
    finish(room, g, title) {
      room.clearTimers();
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} wins ${title}!`, 'good');
    },
    // Remove a leaving player's seat; returns true if the game can continue.
    removeSeat(room, g, pid) {
      const i = g.seats.indexOf(pid);
      if (i === -1) return true;
      const wasTurn = i === g.turn;
      g.seats.splice(i, 1);
      if (i < g.turn) g.turn--;
      if (g.seats.length < 2) return false;
      g.turn %= g.seats.length;
      if (wasTurn) api.startTimer(room, g);
      return true;
    },
  };
  return api;
}

module.exports = { makeTurns };
