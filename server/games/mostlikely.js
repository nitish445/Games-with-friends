const { MOST_LIKELY } = require('./content');
const { MOST_LIKELY_HI } = require('./hinglish');
const { shuffle, standings, optNum, optChoice } = require('./util');

// "Who's most likely to…?" Vote for a friend. You score a point when you vote with the majority.
const VOTE_MS = 20_000;
const RESULT_MS = 7_000;

function startRound(room, g) {
  room.clearTimers();
  g.prompt = g.prompts[g.round - 1];
  g.votes = {};
  g.phase = 'vote';
  g.endsAt = Date.now() + VOTE_MS;
  room.setTimer(() => tally(room, g), VOTE_MS);
  room.broadcast();
}

function tally(room, g) {
  if (g.phase !== 'vote') return;
  room.clearTimers();
  const counts = {};
  Object.values(g.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  g.winners = Object.keys(counts).filter((id) => counts[id] === max);
  g.counts = counts;
  Object.entries(g.votes).forEach(([voter, t]) => { if (g.winners.includes(t)) room.addScore(voter, 1); });
  if (g.winners.length) room.system(`👉 ${g.prompt} ${g.winners.map((id) => room.name(id)).join(' & ')}!`);
  g.phase = 'result';
  g.endsAt = Date.now() + RESULT_MS;
  room.setTimer(() => {
    if (g.round >= g.prompts.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} knows the group best!`, 'good');
      room.broadcast();
    } else {
      g.round++;
      startRound(room, g);
    }
  }, RESULT_MS);
  room.broadcast();
}

module.exports = {
  title: 'Most Likely To',
  minPlayers: 3,
  // English prompts finish the sentence "Who's most likely to…"; Hinglish ones are full questions.
  create: (room) => {
    const lang = optChoice(room, 'lang', ['en', 'hi', 'mix'], 'en');
    const en = MOST_LIKELY.map((p) => `Who’s most likely to ${p}?`);
    const pool = lang === 'en' ? en : lang === 'hi' ? MOST_LIKELY_HI : [...en, ...MOST_LIKELY_HI];
    return { round: 1, prompts: shuffle(pool).slice(0, optNum(room, 'rounds', [5, 8, 12], 8)), votes: {} };
  },
  start: (room, g) => startRound(room, g),
  leave(room, g, pid) {
    delete g.votes[pid];
    Object.keys(g.votes).forEach((v) => { if (g.votes[v] === pid) delete g.votes[v]; });
    if (g.phase === 'vote' && room.connectedIds().every((id) => g.votes[id])) tally(room, g);
  },
  action(room, g, pid, data) {
    if (data.type !== 'vote' || g.phase !== 'vote') return;
    if (data.target === pid || !room.player(data.target)?.connected) return;
    g.votes[pid] = data.target;
    if (room.connectedIds().every((id) => g.votes[id])) tally(room, g);
    else room.broadcast();
  },
  view: (room, g, pid) => ({
    phase: g.phase,
    round: g.round,
    rounds: g.prompts.length,
    prompt: g.prompt,
    endsAt: g.endsAt,
    myVote: g.votes[pid] || null,
    voted: Object.keys(g.votes),
    votes: g.phase === 'vote' ? null : g.votes,
    counts: g.phase === 'vote' ? null : g.counts,
    winners: g.phase === 'vote' ? null : g.winners,
    results: g.results || null,
  }),
};
