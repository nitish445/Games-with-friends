const { standings, optNum } = require('./util');

// Everyone picks at once; you score a point for every player you beat.
const PICK_MS = 10_000;
const RESULT_MS = 5_000;
const BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

function startRound(room, g) {
  room.clearTimers();
  g.phase = 'pick';
  g.picks = {};
  g.gains = {};
  g.endsAt = Date.now() + PICK_MS;
  room.setTimer(() => resolve(room, g), PICK_MS);
  room.broadcast();
}

function resolve(room, g) {
  if (g.phase !== 'pick') return;
  room.clearTimers();
  const ids = Object.keys(g.picks);
  for (const a of ids) {
    g.gains[a] = ids.filter((b) => BEATS[g.picks[a]] === g.picks[b]).length;
    room.addScore(a, g.gains[a]);
  }
  g.phase = 'result';
  g.endsAt = Date.now() + RESULT_MS;
  room.setTimer(() => {
    if (g.round >= g.rounds) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} wins RPS Showdown!`, 'good');
      room.broadcast();
    } else {
      g.round++;
      startRound(room, g);
    }
  }, RESULT_MS);
  room.broadcast();
}

module.exports = {
  title: 'RPS Showdown',
  minPlayers: 2,
  create: (room) => ({ round: 1, rounds: optNum(room, 'rounds', [3, 5, 10], 5), phase: 'pick', picks: {}, gains: {} }),
  start: (room, g) => startRound(room, g),
  leave(room, g, pid) {
    delete g.picks[pid];
    if (g.phase === 'pick' && room.connectedIds().every((id) => g.picks[id])) resolve(room, g);
  },
  action(room, g, pid, data) {
    if (data.type !== 'pick' || g.phase !== 'pick' || !BEATS[data.choice]) return;
    g.picks[pid] = data.choice;
    if (room.connectedIds().every((id) => g.picks[id])) resolve(room, g);
    else room.broadcast();
  },
  view(room, g, pid) {
    return {
      phase: g.phase,
      round: g.round,
      rounds: g.rounds,
      endsAt: g.endsAt,
      myPick: g.picks[pid] || null,
      picked: Object.keys(g.picks),
      picks: g.phase === 'pick' ? null : g.picks,
      gains: g.phase === 'pick' ? null : g.gains,
      results: g.results || null,
    };
  },
};
