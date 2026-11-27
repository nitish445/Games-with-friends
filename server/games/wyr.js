const { WYR, WYR_HI } = require('./more-content');
const { shuffle, standings, optNum, optChoice } = require('./util');

// Would You Rather: everyone picks A or B, then see how the group split. +1 if you’re with the majority.
const PICK_MS = 15_000;
const REVEAL_MS = 6_000;

function ask(room, g) {
  room.clearTimers();
  [g.a, g.b] = g.deck[g.round - 1];
  g.picks = {};
  g.phase = 'pick';
  g.endsAt = Date.now() + PICK_MS;
  room.setTimer(() => reveal(room, g), PICK_MS);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'pick') return;
  room.clearTimers();
  const A = Object.keys(g.picks).filter((id) => g.picks[id] === 'a'), B = Object.keys(g.picks).filter((id) => g.picks[id] === 'b');
  const win = A.length === B.length ? null : A.length > B.length ? A : B;
  (win || []).forEach((id) => room.addScore(id, 1));
  if (A.length + B.length && (!A.length || !B.length)) room.system('🤝 Everyone agreed!', 'good');
  else if (A.length === 1 || B.length === 1) room.system(`🦄 ${room.name((A.length === 1 ? A : B)[0])} is the odd one out!`);
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => {
    if (g.round >= g.deck.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} thinks most like the group!`, 'good');
      room.broadcast();
    } else { g.round++; ask(room, g); }
  }, REVEAL_MS);
  room.broadcast();
}

module.exports = {
  title: 'Would You Rather',
  minPlayers: 2,
  create(room) {
    const lang = optChoice(room, 'lang', ['en', 'hi', 'mix'], 'en');
    const pool = lang === 'en' ? WYR : lang === 'hi' ? WYR_HI : [...WYR, ...WYR_HI];
    return { round: 1, deck: shuffle(pool).slice(0, optNum(room, 'rounds', [5, 10, 15], 10)).map((q) => (Math.random() < 0.5 ? q : [q[1], q[0]])), picks: {} };
  },
  start: (room, g) => ask(room, g),
  leave(room, g) { if (g.phase === 'pick' && room.connectedIds().every((id) => g.picks[id])) reveal(room, g); },
  action(room, g, pid, data) {
    if (data.type !== 'pick' || g.phase !== 'pick' || !['a', 'b'].includes(data.choice)) return;
    g.picks[pid] = data.choice;
    if (room.connectedIds().every((id) => g.picks[id])) reveal(room, g);
    else room.broadcast();
  },
  view: (room, g, pid) => ({
    phase: g.phase, round: g.round, rounds: g.deck.length, a: g.a, b: g.b, endsAt: g.endsAt,
    mine: g.picks?.[pid] || null, picked: Object.keys(g.picks || {}),
    picks: g.phase === 'pick' ? null : g.picks, results: g.results || null,
  }),
};
