const { HANGMAN } = require('./more-content');
const { shuffle, pick, normalize, standings, optNum } = require('./util');
const { makeTurns } = require('./turns');

// Hangman: take turns picking letters. Correct letters score; wrong ones cost the group a life (6 per word).
// On your turn you can try to solve the whole thing for a big bonus.
const TURN_MS = 20_000;
const LIVES = 6;
const TITLE = 'Hangman';

const turns = makeTurns({ turnMs: TURN_MS, onTimeout: (room, g) => { room.system(`⏰ ${room.name(turns.current(g))} took too long`); next(room, g); room.broadcast(); } });

function newWord(room, g) {
  const cat = pick(Object.keys(HANGMAN));
  const fresh = HANGMAN[cat].filter((w) => !g.used.has(w));
  g.word = pick(fresh.length ? fresh : HANGMAN[cat]);
  g.used.add(g.word);
  g.category = cat;
  g.guessed = [];
  g.wrong = [];
  g.lives = LIVES;
  g.phase = 'play';
  g.last = null;
  turns.startTimer(room, g);
}

const solved = (g) => [...g.word].every((c) => !/[A-Z]/.test(c) || g.guessed.includes(c));

function next(room, g) { turns.advance(room, g); }

function endWord(room, g, won, by) {
  room.clearTimers();
  g.phase = 'reveal';
  room.system(won ? `🎉 ${by ? `${room.name(by)} solved it! ` : ''}The word was “${g.word}”.` : `💀 Out of lives! It was “${g.word}”.`, won ? 'good' : 'warn');
  g.endsAt = Date.now() + 4500;
  room.setTimer(() => {
    if (g.wordNo >= g.words) { turns.finish(room, g, TITLE); room.broadcast(); return; }
    g.wordNo++;
    newWord(room, g);
    room.broadcast();
  }, 4500);
}

module.exports = {
  title: TITLE,
  minPlayers: 1,
  create: (room) => ({ seats: shuffle(room.connectedIds()), turn: 0, words: optNum(room, 'rounds', [3, 5, 8], 5), wordNo: 1, used: new Set(), phase: 'play' }),
  start(room, g) { newWord(room, g); },
  join(room, g, pid) { if (!g.seats.includes(pid)) g.seats.push(pid); },
  leave(room, g, pid) {
    if (g.phase === 'over') return;
    const i = g.seats.indexOf(pid);
    if (i === -1) return;
    const wasTurn = i === g.turn;
    g.seats.splice(i, 1);
    if (!g.seats.length) { turns.finish(room, g, TITLE); return; }
    if (i < g.turn) g.turn--;
    g.turn %= g.seats.length;
    if (wasTurn && g.phase === 'play') turns.startTimer(room, g);
  },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || turns.current(g) !== pid) return;
    if (data.type === 'letter') {
      const L = String(data.letter || '').toUpperCase();
      if (!/^[A-Z]$/.test(L) || g.guessed.includes(L) || g.wrong.includes(L)) return;
      const hits = [...g.word].filter((c) => c === L).length;
      g.last = { id: pid, letter: L, hits };
      if (hits) {
        g.guessed.push(L);
        room.addScore(pid, hits * 10);
        if (solved(g)) { room.addScore(pid, 20); endWord(room, g, true, pid); }
        else turns.startTimer(room, g); // correct letter: go again
      } else {
        g.wrong.push(L);
        g.lives--;
        if (g.lives <= 0) endWord(room, g, false);
        else next(room, g);
      }
      room.broadcast();
    } else if (data.type === 'solve') {
      const guess = normalize(data.text || '');
      if (!guess) return;
      if (guess === normalize(g.word)) {
        const left = [...new Set([...g.word].filter((c) => /[A-Z]/.test(c) && !g.guessed.includes(c)))].length;
        room.addScore(pid, 30 + left * 10);
        g.guessed = [...new Set([...g.word].filter((c) => /[A-Z]/.test(c)))];
        endWord(room, g, true, pid);
      } else {
        room.system(`❌ ${room.name(pid)} guessed “${String(data.text).slice(0, 30)}”, wrong!`, 'warn');
        g.lives = Math.max(0, g.lives - 1);
        if (g.lives <= 0) endWord(room, g, false);
        else next(room, g);
      }
      room.broadcast();
    }
  },
  view: (room, g) => ({
    phase: g.phase, seats: g.seats, turn: g.turn, category: g.category, wordNo: g.wordNo, words: g.words,
    masked: g.phase === 'play' ? [...g.word].map((c) => (/[A-Z]/.test(c) && !g.guessed.includes(c) ? '_' : c)).join('') : g.word,
    guessed: g.guessed, wrong: g.wrong, lives: g.lives, maxLives: LIVES, last: g.last, endsAt: g.endsAt, results: g.results || null,
  }),
};
