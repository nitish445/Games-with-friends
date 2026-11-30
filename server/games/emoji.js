const { EMOJI } = require('./emoji-content');
const { shuffle, normalize, levenshtein, standings, optNum, optChoice } = require('./util');

// Emoji Guess: decode the emojis! Hints unlock as time passes:
//   start: category + word lengths → 8s: 💡 a written clue → 16s: first letter of every word → more letters.
// Easy mode: pick from 4 answers (one try). Typing mode: type it (in the game or in chat). Earlier = more points.
const GUESS_MS = 40_000;
const REVEAL_MS = 5_000;
const HINT_AT = [0, 8_000, 16_000];
const STAGE_PTS = [300, 220, 150, 100];
const clean = (s) => normalize(String(s).replace(/^(the\s+)+/i, ''));
const isLetter = (c) => /[a-z0-9]/i.test(c);
const close = (a, b) => { const d = levenshtein(a, b); return d === 0 || (b.length >= 8 && d <= 2) || (b.length >= 5 && d <= 1); };

function ask(room, g) {
  room.clearTimers();
  const [puzzle, answer, hint, ...alts] = g.deck[g.round - 1];
  const category = g.deck[g.round - 1].category;
  Object.assign(g, {
    puzzle, answer, hint, category, accept: [answer, ...alts].map(clean), solved: [], picks: {}, near: {}, revealed: new Set(), stage: 0, phase: 'guess',
  });
  if (g.mode === 'choices') {
    const same = g.pool.filter((e) => e.category === category && e[1] !== answer);
    const others = (same.length >= 3 ? shuffle(same) : shuffle(g.pool.filter((e) => e[1] !== answer))).slice(0, 3).map((e) => e[1]);
    g.options = shuffle([answer, ...others]);
  } else g.options = null;
  g.startedAt = Date.now();
  g.endsAt = g.startedAt + GUESS_MS;
  room.setTimer(() => reveal(room, g), GUESS_MS);
  room.setTimer(() => { g.stage = 1; room.broadcast(); }, HINT_AT[1]);
  room.setTimer(() => {
    g.stage = 2;
    [...answer].forEach((c, i) => { if (isLetter(c) && (i === 0 || !isLetter(answer[i - 1]))) g.revealed.add(i); });
    room.broadcast();
  }, HINT_AT[2]);
  // Then reveal more letters, up to about half of the word.
  const rest = shuffle([...answer].map((c, i) => (isLetter(c) ? i : -1)).filter((i) => i >= 0));
  const n = Math.floor(rest.length * 0.5);
  for (let h = 0; h < n; h++) room.setTimer(() => { g.stage = 3; g.revealed.add(rest[h]); room.broadcast(); }, HINT_AT[2] + 3000 + ((GUESS_MS - HINT_AT[2] - 6000) * h) / Math.max(1, n));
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

function solve(room, g, pid) {
  const pts = STAGE_PTS[g.stage] + ([50, 30, 10][g.solved.length] || 0);
  room.addScore(pid, pts);
  g.solved.push(pid);
  room.system(`✅ ${room.name(pid)} got it! (+${pts})`, 'good');
  if (room.connectedIds().every((id) => g.solved.includes(id) || g.picks[id])) reveal(room, g); else room.broadcast();
}

// A typed guess: true if it was right.
function tryText(room, g, pid, text) {
  const guess = clean(text);
  if (guess && g.accept.some((a) => close(guess, a))) { solve(room, g, pid); return true; }
  g.near[pid] = guess.length > 3 && g.accept.some((a) => levenshtein(guess, a) <= 3) ? 'close' : 'no';
  return false;
}

module.exports = {
  title: 'Emoji Guess',
  minPlayers: 1,
  create(room) {
    const pack = optChoice(room, 'pack', ['all', ...Object.keys(EMOJI)], 'all');
    const cats = pack === 'all' ? Object.keys(EMOJI) : [pack];
    const pool = Object.keys(EMOJI).flatMap((c) => EMOJI[c].map((e) => Object.assign([...e], { category: c })));
    const mine = pool.filter((e) => cats.includes(e.category));
    return { round: 1, mode: optChoice(room, 'mode', ['choices', 'type'], 'choices'), pool, deck: shuffle(mine).slice(0, optNum(room, 'rounds', [5, 10, 15], 10)), solved: [] };
  },
  start: (room, g) => ask(room, g),
  leave(room, g) { if (g.phase === 'guess' && room.connectedIds().every((id) => g.solved.includes(id) || g.picks[id])) reveal(room, g); },
  chat(room, g, pid, text) {
    if (g.phase !== 'guess' || g.mode !== 'type') return false;
    const p = room.player(pid);
    if (g.solved.includes(pid)) { room.chat({ from: pid, name: p.name, color: p.color, text, secret: true }, g.solved); return true; }
    if (tryText(room, g, pid, text)) return true;
    room.chat({ from: pid, name: p.name, color: p.color, text });
    if (g.near[pid] === 'close') room.system(`“${text}” is very close!`, 'warn', [pid]);
    room.broadcast();
    return true;
  },
  action(room, g, pid, data) {
    if (g.phase !== 'guess' || g.solved.includes(pid)) return;
    if (data.type === 'pick' && g.mode === 'choices' && !g.picks[pid] && g.options.includes(data.value)) {
      g.picks[pid] = data.value;
      if (data.value === g.answer) return solve(room, g, pid);
      if (room.connectedIds().every((id) => g.solved.includes(id) || g.picks[id])) return reveal(room, g);
      return room.broadcast();
    }
    if (data.type === 'guess' && g.mode === 'type') {
      if (!tryText(room, g, pid, String(data.text || '').slice(0, 80))) room.broadcast();
    }
  },
  view(room, g, pid) {
    const knows = g.phase !== 'guess' || g.solved.includes(pid);
    const mask = [...g.answer].map((c, i) => (isLetter(c) && !g.revealed.has(i) ? '_' : c)).join('');
    return {
      phase: g.phase, round: g.round, rounds: g.deck.length, puzzle: g.puzzle, category: g.category, endsAt: g.endsAt, mode: g.mode,
      stage: g.stage, hint: knows || g.stage >= 1 ? g.hint : null, nextHintAt: g.stage < 2 ? g.startedAt + HINT_AT[g.stage + 1] : null,
      answer: knows ? g.answer : mask, words: g.answer.split(' ').map((w) => w.replace(/[^a-z0-9]/gi, '').length),
      options: g.options, myPick: g.picks?.[pid] || null, near: g.near?.[pid] || null, points: STAGE_PTS[g.stage],
      knows, solved: g.solved, picks: g.phase === 'reveal' ? g.picks : null, results: g.results || null,
    };
  },
};
