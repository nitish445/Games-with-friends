const { NEVER } = require('./fun-content');
const { NEVER_HI } = require('./hinglish');
const { shuffle, standings, optNum, optChoice } = require('./util');

// Never Have I Ever: everyone answers secretly, then the big reveal. Each "I have" is a point.
const ANSWER_MS = 15_000;
const REVEAL_MS = 6_000;

function ask(room, g) {
  room.clearTimers();
  g.prompt = g.prompts[g.round - 1];
  g.answers = {};
  g.phase = 'answer';
  g.endsAt = Date.now() + ANSWER_MS;
  room.setTimer(() => reveal(room, g), ANSWER_MS);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'answer') return;
  room.clearTimers();
  const have = Object.keys(g.answers).filter((id) => g.answers[id]);
  have.forEach((id) => room.addScore(id, 1));
  if (have.length === 1) room.system(`🔥 Only ${room.name(have[0])} has! Spill the story…`, 'good');
  else if (have.length && have.length === Object.keys(g.answers).length) room.system('😂 Everyone has!');
  else if (!have.length) room.system('😇 Nobody has… or nobody’s admitting it.');
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => {
    if (g.round >= g.prompts.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} has lived the wildest life!`, 'good');
      room.broadcast();
    } else { g.round++; ask(room, g); }
  }, REVEAL_MS);
  room.broadcast();
}

module.exports = {
  title: 'Never Have I Ever',
  minPlayers: 2,
  create: (room) => {
    const lang = optChoice(room, 'lang', ['en', 'hi', 'mix'], 'en');
    const pool = lang === 'en' ? NEVER : lang === 'hi' ? NEVER_HI : [...NEVER, ...NEVER_HI];
    return { round: 1, prompts: shuffle(pool).slice(0, optNum(room, 'rounds', [8, 12, 20], 12)), answers: {} };
  },
  start: (room, g) => ask(room, g),
  leave(room, g) { if (g.phase === 'answer' && room.connectedIds().every((id) => id in g.answers)) reveal(room, g); },
  action(room, g, pid, data) {
    if (data.type !== 'answer' || g.phase !== 'answer' || pid in g.answers) return;
    g.answers[pid] = !!data.have;
    if (room.connectedIds().every((id) => id in g.answers)) reveal(room, g);
    else room.broadcast();
  },
  view: (room, g, pid) => ({
    phase: g.phase,
    round: g.round,
    rounds: g.prompts.length,
    prompt: g.prompt,
    endsAt: g.endsAt,
    mine: pid in (g.answers || {}) ? g.answers[pid] : null,
    answered: Object.keys(g.answers || {}),
    answers: g.phase === 'answer' ? null : g.answers,
    results: g.results || null,
  }),
};
