const { SONGS } = require('./song-content');
const { shuffle, normalize, levenshtein, standings, optNum, optChoice } = require('./util');

// Song Guess: name the Bollywood song from clues (no lyrics!). Clues get easier over time:
// emojis → the film → year & singers → letters of the title. Type guesses in chat; earlier = more points.
const STAGES = [0, 14_000, 28_000, 38_000]; // when each clue appears
const GUESS_MS = 50_000;
const STAGE_PTS = [300, 200, 120, 60];
const REVEAL_MS = 6_000;

const clean = (s) => normalize(String(s).replace(/^(the\s+)+/i, ''));
const close = (a, b) => {
  const d = levenshtein(a, b);
  return d === 0 || (b.length >= 8 && d <= 2) || (b.length >= 5 && d <= 1);
};

function ask(room, g) {
  room.clearTimers();
  const [title, film, year, singers, emoji, ...alts] = g.deck[g.round - 1];
  Object.assign(g, { song: { title, film, year, singers, emoji }, accept: [title, ...alts].map(clean), solved: [], stage: 0, revealed: new Set(), phase: 'guess' });
  g.startedAt = Date.now();
  g.endsAt = g.startedAt + GUESS_MS;
  room.setTimer(() => reveal(room, g), GUESS_MS);
  STAGES.slice(1).forEach((at, k) => room.setTimer(() => { g.stage = k + 1; room.broadcast(); }, at));
  // Last stage: reveal some letters, one at a time.
  const idx = shuffle([...title].map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0));
  const n = Math.floor(idx.length * 0.45);
  for (let h = 0; h < n; h++) room.setTimer(() => { g.revealed.add(idx[h]); room.broadcast(); }, STAGES[3] + ((GUESS_MS - STAGES[3] - 1500) * h) / Math.max(1, n));
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'guess') return;
  room.clearTimers();
  g.phase = 'reveal';
  g.stage = 3;
  g.endsAt = Date.now() + REVEAL_MS;
  room.system(`🎵 “${g.song.title}” from ${g.song.film} (${g.song.year})`, g.solved.length ? 'good' : 'warn');
  room.setTimer(() => {
    if (g.round >= g.deck.length) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} is the Bollywood music champ!`, 'good');
      room.broadcast();
    } else { g.round++; ask(room, g); }
  }, REVEAL_MS);
  room.broadcast();
}

module.exports = {
  title: 'Song Guess',
  minPlayers: 1,
  create(room) {
    const era = optChoice(room, 'era', ['all', 'classic', 'modern'], 'all');
    const pool = SONGS.filter((s) => era === 'all' || (era === 'classic' ? s[2] < 2005 : s[2] >= 2005));
    return { round: 1, deck: shuffle(pool).slice(0, optNum(room, 'rounds', [5, 10, 15], 10)), solved: [], stage: 0 };
  },
  start: (room, g) => ask(room, g),
  leave(room, g) { if (g.phase === 'guess' && room.connectedIds().every((id) => g.solved.includes(id))) reveal(room, g); },
  chat(room, g, pid, text) {
    if (g.phase !== 'guess') return false;
    const p = room.player(pid);
    if (g.solved.includes(pid)) { room.chat({ from: pid, name: p.name, color: p.color, text, secret: true }, g.solved); return true; }
    const guess = clean(text);
    if (guess && g.accept.some((a) => close(guess, a))) {
      const pts = STAGE_PTS[g.stage] + Math.max(0, 40 - g.solved.length * 20);
      room.addScore(pid, pts);
      g.solved.push(pid);
      room.system(`🎶 ${p.name} got it! (+${pts})`, 'good');
      if (room.connectedIds().every((id) => g.solved.includes(id))) reveal(room, g); else room.broadcast();
      return true;
    }
    room.chat({ from: pid, name: p.name, color: p.color, text });
    if (g.stage >= 1 && clean(g.song.film) === guess && !g.accept.includes(guess)) room.system('That’s the film! Now name the song 🎵', 'warn', [pid]);
    return true;
  },
  action() {},
  view(room, g, pid) {
    const knows = g.phase !== 'guess' || g.solved.includes(pid);
    const s = g.song || {};
    const st = knows ? 3 : g.stage;
    return {
      phase: g.phase, round: g.round, rounds: g.deck.length, endsAt: g.endsAt, stage: g.stage, knows, solved: g.solved,
      emoji: s.emoji, film: st >= 1 ? s.film : null, year: st >= 2 ? s.year : null, singers: st >= 2 ? s.singers : null,
      words: s.title ? s.title.split(/\s+/).length : 0,
      title: knows ? s.title : st >= 3 ? [...s.title].map((c, i) => (/[a-z0-9]/i.test(c) && !g.revealed.has(i) ? '_' : c)).join('') : null,
      points: STAGE_PTS[g.stage], results: g.results || null,
    };
  },
};
