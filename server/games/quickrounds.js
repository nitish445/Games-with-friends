const { standings, optNum } = require('./util');

// Engine for "everyone answers the same quick question" games.
// spec.gen(g, i) → { pub, answer }. First correct answer scores the most; a wrong answer locks you out
// for that round (with an optional penalty). The round ends when everyone has answered or time runs out.
function quickRounds(spec) {
  const POINTS = spec.points || [5, 4, 3, 2, 2, 1];

  function ask(room, g) {
    room.clearTimers();
    const q = spec.gen(g, g.round - 1);
    g.pub = q.pub;
    g.answer = q.answer;
    g.tries = {};
    g.order = [];
    g.gains = {};
    g.phase = 'ask';
    g.askedAt = Date.now();
    g.endsAt = g.askedAt + spec.askMs;
    room.setTimer(() => reveal(room, g), spec.askMs);
    room.broadcast();
  }

  function reveal(room, g) {
    if (g.phase !== 'ask') return;
    room.clearTimers();
    g.phase = 'reveal';
    g.endsAt = Date.now() + spec.revealMs;
    room.setTimer(() => {
      if (g.round >= g.rounds) {
        g.phase = 'over';
        g.results = standings(room);
        room.system(`🏆 ${g.results[0]?.name} wins ${spec.title}!`, 'good');
        room.broadcast();
      } else { g.round++; ask(room, g); }
    }, spec.revealMs);
    room.broadcast();
  }

  return {
    spec, // lets other games (Brain Gym) reuse the question generators
    title: spec.title,
    minPlayers: spec.minPlayers || 1,
    create: (room) => ({ round: 1, rounds: optNum(room, 'rounds', spec.roundChoices || [10, 15, 20], spec.defRounds || 10), ...(spec.init ? spec.init(room) : {}) }),
    start: (room, g) => ask(room, g),
    leave(room, g) { if (g.phase === 'ask' && room.connectedIds().every((id) => id in g.tries)) reveal(room, g); },
    action(room, g, pid, data) {
      if (data.type !== 'answer' || g.phase !== 'ask' || pid in g.tries) return;
      const ok = spec.check(g.answer, data.value, g);
      g.tries[pid] = { ok, ms: Date.now() - g.askedAt, value: data.value };
      if (ok) {
        g.order.push(pid);
        const pts = POINTS[g.order.length - 1] ?? 1;
        g.gains[pid] = pts;
        room.addScore(pid, pts);
      } else if (spec.wrongPenalty) {
        g.gains[pid] = -spec.wrongPenalty;
        room.addScore(pid, -spec.wrongPenalty);
      }
      if (room.connectedIds().every((id) => id in g.tries) || (spec.endOnFirst && ok)) reveal(room, g);
      else room.broadcast();
    },
    view: (room, g, pid) => ({
      phase: g.phase, round: g.round, rounds: g.rounds, pub: g.pub, endsAt: g.endsAt,
      mine: g.tries?.[pid] || null, answered: Object.keys(g.tries || {}),
      answer: g.phase === 'ask' ? null : g.answer, gains: g.phase === 'ask' ? null : g.gains,
      tries: g.phase === 'ask' ? null : g.tries, order: g.phase === 'ask' ? null : g.order,
      results: g.results || null,
    }),
  };
}

module.exports = { quickRounds };
