const { standings, optNum } = require('./util');

// Wait for green, then click as fast as you can. Clicking early gets you nothing for that round.
// Reaction time is measured on each player's own device, so network lag doesn't matter.
const GO_MS = 3_000;
const RESULT_MS = 4_000;
const POINTS = [5, 3, 2, 1];

function startRound(room, g) {
  room.clearTimers();
  g.phase = 'wait';
  g.clicks = {};
  g.goId++;
  room.setTimer(() => {
    g.phase = 'go';
    g.goAt = Date.now();
    g.endsAt = g.goAt + GO_MS;
    room.setTimer(() => resolve(room, g), GO_MS);
    room.broadcast();
  }, 1500 + Math.random() * 3500);
  room.broadcast();
}

function resolve(room, g) {
  if (g.phase !== 'go') return;
  room.clearTimers();
  const ranked = Object.entries(g.clicks).filter(([, c]) => !c.early).sort((a, b) => a[1].ms - b[1].ms);
  ranked.forEach(([id, c], i) => { c.pts = POINTS[i] ?? 0; room.addScore(id, c.pts); });
  g.phase = 'result';
  g.endsAt = Date.now() + RESULT_MS;
  room.setTimer(() => {
    if (g.round >= g.rounds) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} has the fastest reflexes!`, 'good');
      room.broadcast();
    } else {
      g.round++;
      startRound(room, g);
    }
  }, RESULT_MS);
  room.broadcast();
}

module.exports = {
  title: 'Reflex',
  minPlayers: 1,
  create: (room) => ({ round: 1, rounds: optNum(room, 'rounds', [3, 5, 10], 5), phase: 'wait', clicks: {}, goId: 0 }),
  start: (room, g) => startRound(room, g),
  leave(room, g) {
    if (g.phase === 'go' && room.connectedIds().every((id) => g.clicks[id])) resolve(room, g);
  },
  action(room, g, pid, data) {
    if (data.type !== 'click' || g.clicks[pid]) return;
    if (g.phase === 'wait') {
      g.clicks[pid] = { early: true };
      room.broadcast();
    } else if (g.phase === 'go' && Number(data.goId) === g.goId) {
      const ms = Math.round(Number(data.ms));
      const serverElapsed = Date.now() - g.goAt;
      // A reported time longer than the server has waited, or faster than humanly possible, is invalid.
      if (!Number.isFinite(ms) || ms > serverElapsed + 100) return;
      g.clicks[pid] = ms < 90 ? { early: true } : { ms };
      if (room.connectedIds().every((id) => g.clicks[id])) resolve(room, g);
      else room.broadcast();
    }
  },
  view: (room, g) => ({
    phase: g.phase,
    round: g.round,
    rounds: g.rounds,
    goId: g.goId,
    endsAt: g.endsAt,
    clicks: g.clicks,
    results: g.results || null,
  }),
};
