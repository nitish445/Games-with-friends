const { EMOJI } = require('./more-content');
const { shuffle, normalize, levenshtein, standings, optNum, optChoice } = require('./util');

// Emoji Guess: decode the emoji puzzle. Type answers in chat; faster = more points. Letters appear as hints.
const GUESS_MS = 45_000;
const REVEAL_MS = 5_000;
const clean = (s) => normalize(String(s).replace(/^(the\s+)+/i, ''));

function ask(room, g) {
  room.clearTimers();
  const [puzzle, answer, ...alts] = g.deck[g.round - 1];
  Object.assign(g, { puzzle, answer, accept: new Set([answer, ...alts].map(clean)), solved: [], revealed: new Set(), phase: 'guess' });
  g.category = g.deck[g.round - 1].category;
  g.startedAt = Date.now();
  g.endsAt = g.startedAt + GUESS_MS;
  room.setTimer(() => reveal(room, g), GUESS_MS);
  const idx = shuffle([...answer].map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0));
  const n = Math.floor(idx.length * 0.4);
  for (let h = 0; h < n; h++) room.setTimer(() => { g.revealed.add(idx[h]); room.broadcast(); }, GUESS_MS * (0.35 + (0.6 * h) / Math.max(1, n)));
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'guess') return;
  room.clearTimers();
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.system(`${g.puzzle} = “${g.answer}”`, g.solved.length ? 'good' : 'warn');
  room.setTimer(() => {
    if (g.round >= g.deck.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} is the emoji master!`, 'good');
      room.broadcast();
    } else { g.round++; ask(room, g); }
  }, REVEAL_MS);
  room.broadcast();
}

module.exports = {
  title: 'Emoji Guess',
  minPlayers: 1,
  create(room) {
    const pack = optChoice(room, 'pack', ['all', 'Bollywood', 'Hollywood', 'Phrases'], 'all');
    const cats = pack === 'all' ? Object.keys(EMOJI) : [pack];
    const pool = cats.flatMap((c) => EMOJI[c].map((e) => Object.assign([...e], { category: c })));
    return { round: 1, deck: shuffle(pool).slice(0, optNum(room, 'rounds', [5, 10, 15], 10)), solved: [] };
  },
  start: (room, g) => ask(room, g),
  leave(room, g) { if (g.phase === 'guess' && room.connectedIds().every((id) => g.solved.includes(id))) reveal(room, g); },
  chat(room, g, pid, text) {
    if (g.phase !== 'guess') return false;
    const p = room.player(pid);
    if (g.solved.includes(pid)) { room.chat({ from: pid, name: p.name, color: p.color, text, secret: true }, g.solved); return true; }
    const guess = clean(text);
    if (g.accept.has(guess)) {
      const pts = 100 + Math.round(200 * Math.max(0, (g.endsAt - Date.now()) / GUESS_MS)) + Math.max(0, 60 - g.solved.length * 20);
      room.addScore(pid, pts);
      g.solved.push(pid);
      room.system(`✅ ${p.name} got it! (+${pts})`, 'good');
      if (room.connectedIds().every((id) => g.solved.includes(id))) reveal(room, g); else room.broadcast();
      return true;
    }
    room.chat({ from: pid, name: p.name, color: p.color, text });
    if (guess.length > 3 && [...g.accept].some((a) => levenshtein(guess, a) <= 2)) room.system(`“${text}” is very close!`, 'warn', [pid]);
    return true;
  },
  action() {},
  view(room, g, pid) {
    const knows = g.phase !== 'guess' || g.solved.includes(pid);
    return {
      phase: g.phase, round: g.round, rounds: g.deck.length, puzzle: g.puzzle, category: g.category, endsAt: g.endsAt,
      answer: knows ? g.answer : [...g.answer].map((c, i) => (/[a-z0-9]/i.test(c) && !g.revealed.has(i) ? '_' : c)).join(''),
      knows, solved: g.solved, results: g.results || null,
    };
  },
};
