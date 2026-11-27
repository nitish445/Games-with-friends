const { TRIVIA } = require('./content');
const { TRIVIA_INDIA } = require('./hinglish');
const { shuffle, standings, optNum, optBool, optChoice, makeTeams, teamTotals } = require('./util');
const TEAM_NAMES = ['🔴 Red', '🔵 Blue'];

// Everyone answers at once. Correct answers score 500 plus up to 500 more for speed.
const REVEAL_MS = 5_000;

function ask(room, g) {
  room.clearTimers();
  const [q, correct, ...wrong] = g.deck[g.index];
  g.question = q;
  g.options = shuffle([correct, ...wrong]);
  g.correct = g.options.indexOf(correct);
  g.answers = {};
  g.gains = {};
  g.phase = 'question';
  g.askedAt = Date.now();
  g.endsAt = g.askedAt + g.answerMs;
  room.setTimer(() => reveal(room, g), g.answerMs);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'question') return;
  room.clearTimers();
  for (const [id, a] of Object.entries(g.answers)) {
    if (a.choice === g.correct) {
      g.gains[id] = 500 + Math.round(500 * Math.max(0, 1 - a.ms / g.answerMs));
      room.addScore(id, g.gains[id]);
    }
  }
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => {
    g.index++;
    if (g.index >= g.deck.length) {
      g.phase = 'over';
      g.results = standings(room);
      if (g.teams) {
        const t = teamTotals(room, g.teams);
        room.system(t[0] === t[1] ? '🤝 The teams are tied!' : `🏆 ${TEAM_NAMES[t[0] > t[1] ? 0 : 1]} team wins Trivia!`, 'good');
      } else room.system(`🏆 ${g.results[0]?.name} wins Trivia!`, 'good');
      room.broadcast();
    } else ask(room, g);
  }, REVEAL_MS);
  room.broadcast();
}

module.exports = {
  title: 'Trivia Quiz',
  minPlayers: 1,
  create: (room) => {
    const pack = optChoice(room, 'pack', ['general', 'india'], 'general') === 'india' ? TRIVIA_INDIA : TRIVIA;
    const ids = room.connectedIds();
    return {
      deck: shuffle(pack).slice(0, optNum(room, 'rounds', [5, 10, 15], 10)),
      answerMs: optNum(room, 'time', [10, 15, 20], 15) * 1000,
      teams: optBool(room, 'teams') && ids.length >= 2 ? makeTeams(ids) : null,
      index: 0, answers: {}, gains: {},
    };
  },
  join(room, g, pid) {
    if (g.teams && !(pid in g.teams)) {
      const n = [0, 0];
      Object.values(g.teams).forEach((t) => n[t]++);
      g.teams[pid] = n[0] <= n[1] ? 0 : 1;
    }
  },
  start: (room, g) => ask(room, g),
  leave(room, g) {
    if (g.phase === 'question' && room.connectedIds().every((id) => g.answers[id])) reveal(room, g);
  },
  action(room, g, pid, data) {
    if (data.type !== 'answer' || g.phase !== 'question' || g.answers[pid]) return;
    const choice = Number(data.choice);
    if (!Number.isInteger(choice) || choice < 0 || choice >= g.options.length) return;
    g.answers[pid] = { choice, ms: Date.now() - g.askedAt };
    if (room.connectedIds().every((id) => g.answers[id])) reveal(room, g);
    else room.broadcast();
  },
  view(room, g, pid) {
    const revealed = g.phase !== 'question';
    return {
      phase: g.phase,
      number: g.index + 1,
      total: g.deck.length,
      question: g.question,
      options: g.options,
      endsAt: g.endsAt,
      myAnswer: g.answers[pid]?.choice ?? null,
      answered: Object.keys(g.answers),
      correct: revealed ? g.correct : null,
      answers: revealed ? Object.fromEntries(Object.entries(g.answers).map(([id, a]) => [id, a.choice])) : null,
      gains: revealed ? g.gains : null,
      teams: g.teams,
      teamScores: g.teams ? teamTotals(room, g.teams) : null,
      results: g.results || null,
    };
  },
};
