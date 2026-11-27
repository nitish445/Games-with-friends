const { IMPOSTER_PACKS } = require('./words');
const { pick, shuffle, normalize, standings, optNum } = require('./util');

// Everyone gets the secret word except the imposter, who only knows the category.
// Players take turns giving one-word clues, then vote on who they think the imposter is.
const CLUE_MS = 30_000;
const VOTE_MS = 45_000;
const GUESS_MS = 25_000;

const alive = (room, g) => g.order.filter((id) => room.player(id)?.connected);

function nextClue(room, g) {
  room.clearTimers();
  while (g.clueIdx < g.order.length * g.clueRounds && !room.player(g.order[g.clueIdx % g.order.length])?.connected) g.clueIdx++;
  if (g.clueIdx >= g.order.length * g.clueRounds) return startVote(room, g);
  g.phase = 'clue';
  g.current = g.order[g.clueIdx % g.order.length];
  g.endsAt = Date.now() + CLUE_MS;
  room.setTimer(() => {
    g.clues.push({ id: g.current, text: '…(skipped)' });
    g.clueIdx++;
    nextClue(room, g);
  }, CLUE_MS);
  room.broadcast();
}

function startVote(room, g) {
  room.clearTimers();
  g.phase = 'vote';
  g.current = null;
  g.votes = {};
  g.endsAt = Date.now() + VOTE_MS;
  room.system('🗳️ Time to vote! Who is the imposter? (You can discuss in chat.)');
  room.setTimer(() => tally(room, g), VOTE_MS);
  room.broadcast();
}

function tally(room, g) {
  if (g.phase !== 'vote') return;
  room.clearTimers();
  const counts = {};
  Object.values(g.votes).forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((id) => counts[id] === max);
  g.counts = counts;
  g.accused = top.length === 1 ? top[0] : null;
  if (g.accused === g.imposter && room.player(g.imposter)?.connected) {
    g.phase = 'guess';
    g.endsAt = Date.now() + GUESS_MS;
    room.system(`🎯 ${room.name(g.imposter)} was caught! They get one chance to guess the word…`);
    room.setTimer(() => reveal(room, g, false), GUESS_MS);
    room.broadcast();
  } else {
    reveal(room, g, false);
  }
}

function reveal(room, g, imposterGuessedRight) {
  room.clearTimers();
  const caught = g.accused === g.imposter;
  g.imposterWins = !caught || imposterGuessedRight;
  if (g.imposterWins) {
    room.addScore(g.imposter, 3);
  } else {
    g.order.filter((id) => id !== g.imposter).forEach((id) => room.addScore(id, 1));
    Object.entries(g.votes).forEach(([voter, target]) => { if (target === g.imposter) room.addScore(voter, 1); });
  }
  g.phase = 'over';
  g.results = standings(room);
  room.system(
    g.imposterWins
      ? `😈 The imposter ${room.name(g.imposter)} wins!${imposterGuessedRight ? ' They guessed the word.' : ''} The word was “${g.word}”.`
      : `🎉 The crew wins! ${room.name(g.imposter)} was the imposter. The word was “${g.word}”.`,
    g.imposterWins ? 'warn' : 'good',
  );
  room.broadcast();
}

module.exports = {
  title: 'Imposter',
  minPlayers: 3,

  create(room) {
    const category = pick(Object.keys(IMPOSTER_PACKS));
    const order = shuffle(room.connectedIds());
    return {
      category, word: pick(IMPOSTER_PACKS[category]), order, imposter: pick(order),
      phase: 'clue', clueIdx: 0, clues: [], votes: {}, current: null, clueRounds: optNum(room, 'rounds', [1, 2, 3], 2),
    };
  },

  start: (room, g) => nextClue(room, g),

  leave(room, g, pid) {
    if (pid === g.imposter && g.phase !== 'over') {
      room.system('The imposter left the game — the crew wins by default.');
      g.accused = g.imposter;
      return reveal(room, g, false);
    }
    delete g.votes[pid];
    if (g.phase === 'clue' && g.current === pid) nextClue(room, g);
    else if (g.phase === 'vote' && alive(room, g).every((id) => g.votes[id])) tally(room, g);
    else if (alive(room, g).length < 3 && g.phase !== 'over') {
      room.system('Not enough players left.');
      reveal(room, g, false);
    }
  },

  action(room, g, pid, data) {
    if (data.type === 'clue' && g.phase === 'clue' && pid === g.current) {
      const text = String(data.text || '').trim().slice(0, 30);
      if (!text) return;
      if (pid !== g.imposter && normalize(text).includes(normalize(g.word))) {
        room.system('You can’t say the secret word itself!', 'warn', [pid]);
        return;
      }
      g.clues.push({ id: pid, text });
      g.clueIdx++;
      nextClue(room, g);
    } else if (data.type === 'vote' && g.phase === 'vote' && g.order.includes(pid)) {
      if (data.target === pid || !g.order.includes(data.target)) return;
      g.votes[pid] = data.target;
      if (alive(room, g).every((id) => g.votes[id])) tally(room, g);
      else room.broadcast();
    } else if (data.type === 'guess' && g.phase === 'guess' && pid === g.imposter) {
      const right = normalize(data.text) === normalize(g.word);
      room.system(`${room.name(pid)} guessed “${String(data.text).slice(0, 30)}”…`);
      reveal(room, g, right);
    }
  },

  view(room, g, pid) {
    const over = g.phase === 'over';
    const inGame = g.order.includes(pid);
    return {
      phase: g.phase,
      category: g.category,
      isImposter: pid === g.imposter,
      word: over || (inGame && pid !== g.imposter) ? g.word : null,
      spectator: !inGame,
      order: g.order,
      current: g.current,
      clues: g.clues,
      clueRounds: g.clueRounds,
      endsAt: g.endsAt,
      voted: Object.keys(g.votes),
      myVote: g.votes[pid] || null,
      votes: over || g.phase === 'guess' ? g.votes : null,
      counts: over || g.phase === 'guess' ? g.counts : null,
      accused: g.accused ?? null,
      imposter: over || g.phase === 'guess' ? g.imposter : null,
      imposterWins: over ? g.imposterWins : null,
      results: g.results || null,
    };
  },
};
