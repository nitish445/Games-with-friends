const { FAKE_QUESTIONS } = require('./fake-content');
const { shuffle, normalize, standings, optNum } = require('./util');

// Fake Answers: everyone writes a believable fake answer, then tries to spot the real one.
// +3 for finding the truth, +2 for every friend who picks your fake.
const WRITE_MS = 50_000;
const PICK_MS = 30_000;
const REVEAL_MS = 9_000;

function ask(room, g) {
  room.clearTimers();
  const [q, real, ...alts] = g.deck[g.round - 1];
  g.q = q;
  g.real = real;
  g.accept = new Set([real, ...alts].map(normalize));
  g.fakes = {};
  g.picks = {};
  g.options = null;
  g.phase = 'write';
  g.endsAt = Date.now() + WRITE_MS;
  room.setTimer(() => toPick(room, g), WRITE_MS);
  room.broadcast();
}

function toPick(room, g) {
  if (g.phase !== 'write') return;
  room.clearTimers();
  // Merge identical fakes; the real answer goes in the mix.
  const byText = new Map();
  for (const [pid, text] of Object.entries(g.fakes)) {
    const k = normalize(text);
    if (!byText.has(k)) byText.set(k, { text, authors: [] });
    byText.get(k).authors.push(pid);
  }
  g.options = shuffle([{ text: g.real, authors: [], real: true }, ...byText.values()]).map((o, i) => ({ ...o, i }));
  g.phase = 'pick';
  g.endsAt = Date.now() + PICK_MS;
  room.setTimer(() => reveal(room, g), PICK_MS);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'pick') return;
  room.clearTimers();
  g.gains = {};
  const add = (id, n) => { g.gains[id] = (g.gains[id] || 0) + n; room.addScore(id, n); };
  for (const [pid, i] of Object.entries(g.picks)) {
    const o = g.options[i];
    if (o.real) add(pid, 3);
    else o.authors.forEach((a) => { if (a !== pid) add(a, 2); });
  }
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.system(`🤥 The real answer was “${g.real}”.`, 'good');
  room.setTimer(() => {
    if (g.round >= g.deck.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} is the best liar (and detective)!`, 'good');
      room.broadcast();
    } else { g.round++; ask(room, g); }
  }, REVEAL_MS);
  room.broadcast();
}

const players = (room) => room.connectedIds();

module.exports = {
  title: 'Fake Answers',
  minPlayers: 3,
  create: (room) => ({ round: 1, deck: shuffle(FAKE_QUESTIONS).slice(0, optNum(room, 'rounds', [3, 5, 8], 5)), fakes: {}, picks: {} }),
  start: (room, g) => ask(room, g),
  leave(room, g) {
    if (g.phase === 'write' && players(room).every((id) => g.fakes[id])) toPick(room, g);
    else if (g.phase === 'pick' && players(room).every((id) => id in g.picks)) reveal(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'fake' && g.phase === 'write') {
      const text = String(data.text || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40);
      if (!text) return;
      if (g.accept.has(normalize(text))) {
        room.system('😮 That’s actually the real answer! Write a fake one instead.', 'warn', [pid]);
        return;
      }
      g.fakes[pid] = text;
      if (players(room).every((id) => g.fakes[id])) toPick(room, g);
      else room.broadcast();
    } else if (data.type === 'pick' && g.phase === 'pick') {
      const o = g.options[Number(data.i)];
      if (!o || o.authors.includes(pid)) return; // can't pick your own fake
      g.picks[pid] = o.i;
      if (players(room).every((id) => id in g.picks)) reveal(room, g);
      else room.broadcast();
    }
  },
  view(room, g, pid) {
    const shown = g.phase === 'reveal' || g.phase === 'over';
    return {
      phase: g.phase,
      round: g.round,
      rounds: g.deck.length,
      q: g.q,
      endsAt: g.endsAt,
      myFake: g.fakes?.[pid] || null,
      wrote: Object.keys(g.fakes || {}),
      picked: Object.keys(g.picks || {}),
      myPick: g.picks?.[pid] ?? null,
      options: g.options ? g.options.map((o) => ({
        i: o.i, text: o.text, mine: o.authors.includes(pid),
        real: shown ? !!o.real : undefined,
        authors: shown ? o.authors : undefined,
        pickers: shown ? Object.keys(g.picks).filter((id) => g.picks[id] === o.i) : undefined,
      })) : null,
      real: shown ? g.real : null,
      gains: shown ? g.gains : null,
      results: g.results || null,
    };
  },
};
