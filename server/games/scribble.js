const { SCRIBBLE_WORDS } = require('./words');
const { shuffle, normalize, levenshtein, standings, optNum, optBool, optList, makeTeams, teamTotals } = require('./util');
const TEAM_NAMES = ['🔴 Red', '🔵 Blue'];

const CHOOSE_MS = 15_000;
const REVEAL_MS = 5_000;
const MAX_SEGMENTS = 30_000;

const isConnected = (room, id) => !!room.player(id)?.connected;

function mask(word, revealed) {
  return [...word].map((ch, i) => (ch === ' ' || ch === '-' ? ch : revealed.has(i) ? ch : '_')).join('');
}

function startTurn(room, g) {
  room.clearTimers();
  // Advance to the next connected drawer, rolling over rounds.
  while (true) {
    if (g.turnIdx >= g.order.length) { g.round++; g.turnIdx = 0; }
    if (g.round > g.rounds || g.order.length === 0) return finish(room, g);
    if (isConnected(room, g.order[g.turnIdx])) break;
    g.turnIdx++;
  }
  g.turnId++;
  g.drawer = g.order[g.turnIdx];
  g.phase = 'choosing';
  g.word = null;
  g.strokes = [];
  g.guessed = [];
  g.revealed = new Set();
  // Custom words get priority: at least one custom word per choice set when the host added some.
  const fresh = g.words.filter((w) => !g.used.has(w));
  const pool = fresh.length >= 3 ? fresh : g.words;
  const customFresh = shuffle(g.custom.filter((w) => !g.used.has(w)));
  g.choices = [...new Set([...customFresh.slice(0, 1), ...shuffle(pool)])].slice(0, 3);
  g.endsAt = Date.now() + CHOOSE_MS;
  room.setTimer(() => chooseWord(room, g, g.choices[0]), CHOOSE_MS);
  room.system(`✏️ ${room.name(g.drawer)} is choosing a word…`);
  room.broadcast();
}

function chooseWord(room, g, word) {
  room.clearTimers();
  g.used.add(word);
  g.word = word;
  g.phase = 'drawing';
  g.startedAt = Date.now();
  g.endsAt = g.startedAt + g.drawMs;
  room.setTimer(() => endTurn(room, g, 'time'), g.drawMs);

  // Reveal up to ~40% of the letters as hints over the course of the turn.
  const letterIdx = [...word].map((c, i) => (/[a-z0-9]/i.test(c) ? i : -1)).filter((i) => i >= 0);
  const hints = word.length <= 3 ? 0 : Math.max(1, Math.floor(letterIdx.length * 0.4));
  const order = shuffle(letterIdx);
  for (let h = 1; h <= hints; h++) {
    room.setTimer(() => {
      g.revealed.add(order[h - 1]);
      room.broadcast();
    }, (g.drawMs * h) / (hints + 1));
  }
  room.system(`🖌️ ${room.name(g.drawer)} is drawing now!`);
  room.broadcast();
}

function endTurn(room, g, reason) {
  if (g.phase !== 'drawing' && g.phase !== 'choosing') return;
  room.clearTimers();
  const word = g.word;
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  g.lastWord = word;
  if (word) {
    const why = reason === 'all' ? 'Everyone guessed it!' : reason === 'left' ? 'The drawer left.' : 'Time’s up!';
    room.system(`${why} The word was “${word}”.`, reason === 'all' ? 'good' : 'warn');
  }
  room.setTimer(() => { g.turnIdx++; startTurn(room, g); }, REVEAL_MS);
  room.broadcast();
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  if (g.teams) {
    const t = teamTotals(room, g.teams);
    room.system(t[0] === t[1] ? '🤝 The teams are tied!' : `🏆 ${TEAM_NAMES[t[0] > t[1] ? 0 : 1]} team wins Pictionary!`, 'good');
  } else room.system(`🏆 ${g.results[0]?.name ?? 'Nobody'} wins Scribble!`, 'good');
  room.broadcast();
}

// In team mode only the drawer's teammates need to guess; the other team can still steal points.
const guessersOf = (room, g) => room.connectedIds().filter((id) => id !== g.drawer && (!g.teams || g.teams[id] === g.teams[g.drawer]));
function checkAllGuessed(room, g) {
  const guessers = guessersOf(room, g);
  if (guessers.length > 0 && guessers.every((id) => g.guessed.includes(id))) endTurn(room, g, 'all');
}

module.exports = {
  title: 'Scribble',
  minPlayers: 2,

  create(room) {
    const custom = optList(room, 'words').map((w) => w.toLowerCase());
    const ids = room.connectedIds();
    const teams = optBool(room, 'teams') && ids.length >= 4 ? makeTeams(ids) : null;
    // Teams take turns drawing: Red, Blue, Red, Blue…
    let order = shuffle(ids);
    if (teams) {
      const red = order.filter((id) => teams[id] === 0), blue = order.filter((id) => teams[id] === 1);
      order = [];
      for (let i = 0; i < Math.max(red.length, blue.length); i++) order.push(...[red[i], blue[i]].filter(Boolean));
    }
    return {
      teams,
      rounds: optNum(room, 'rounds', [2, 3, 4, 5], 3),
      drawMs: optNum(room, 'drawTime', [60, 80, 120], 80) * 1000,
      custom,
      words: optBool(room, 'onlyCustom') && custom.length >= 3 ? custom : [...SCRIBBLE_WORDS, ...custom],
      phase: 'starting', round: 1, turnIdx: 0, turnId: 0,
      order, used: new Set(),
      drawer: null, word: null, choices: [], strokes: [], guessed: [], revealed: new Set(),
    };
  },

  start(room, g) { startTurn(room, g); },

  join(room, g, pid) {
    if (!g.order.includes(pid)) g.order.push(pid);
    if (g.teams && !(pid in g.teams)) {
      const n = [0, 0];
      Object.values(g.teams).forEach((t) => n[t]++);
      g.teams[pid] = n[0] <= n[1] ? 0 : 1;
    }
  },

  leave(room, g, pid) {
    const i = g.order.indexOf(pid);
    if (i !== -1) {
      g.order.splice(i, 1);
      if (i < g.turnIdx) g.turnIdx--;
    }
    if (pid === g.drawer && g.phase === 'drawing') {
      g.turnIdx--; // the drawer's slot is gone; endTurn advances to whoever is next
      endTurn(room, g, 'left');
    } else if (pid === g.drawer && g.phase === 'choosing') {
      startTurn(room, g); // turnIdx already points at the next player
    } else if (g.phase === 'drawing') {
      checkAllGuessed(room, g);
    }
  },

  // Chat doubles as guessing. Returns true when the message was handled here.
  chat(room, g, pid, text) {
    if (g.phase !== 'drawing') return false;
    const p = room.player(pid);
    const insiders = [g.drawer, ...g.guessed];
    if (pid === g.drawer || g.guessed.includes(pid)) {
      // People who know the word can only talk among themselves.
      room.chat({ from: pid, name: p.name, color: p.color, text, secret: true }, insiders);
      return true;
    }
    const guess = normalize(text);
    const answer = normalize(g.word);
    if (guess === answer) {
      const total = g.endsAt - g.startedAt;
      const left = Math.max(0, g.endsAt - Date.now());
      const steal = g.teams && g.teams[pid] !== g.teams[g.drawer];
      let pts = 50 + Math.round(250 * (left / total)) + Math.max(0, 100 - g.guessed.length * 25);
      if (steal) pts = Math.round(pts / 2);
      room.addScore(pid, pts);
      if (!steal) room.addScore(g.drawer, 40);
      g.guessed.push(pid);
      room.system(steal ? `🥷 ${p.name} stole the word for ${TEAM_NAMES[g.teams[pid]]}! (+${pts})` : `✅ ${p.name} guessed the word! (+${pts})`, 'good');
      room.broadcast();
      checkAllGuessed(room, g);
      return true;
    }
    room.chat({ from: pid, name: p.name, color: p.color, text });
    if (answer.length > 3 && levenshtein(guess, answer) === 1) room.system(`“${text}” is very close!`, 'warn', [pid]);
    return true;
  },

  action(room, g, pid, data, socket) {
    switch (data.type) {
      case 'choose': {
        if (pid !== g.drawer || g.phase !== 'choosing') return;
        const word = g.choices[Number(data.index)];
        if (word) chooseWord(room, g, word);
        return;
      }
      case 'seg': {
        if (pid !== g.drawer || g.phase !== 'drawing' || g.strokes.length >= MAX_SEGMENTS) return;
        const nums = [data.x0, data.y0, data.x1, data.y1].map(Number);
        if (nums.some((n) => !Number.isFinite(n) || n < -0.1 || n > 1.1)) return;
        const seg = {
          type: 'seg', x0: nums[0], y0: nums[1], x1: nums[2], y1: nums[3],
          c: /^#[0-9a-f]{6}$/i.test(data.c) ? data.c : '#000000',
          s: Math.min(60, Math.max(1, Number(data.s) || 4)),
          id: Number(data.id) || 0,
        };
        g.strokes.push(seg);
        socket.to(room.code).emit('draw', seg);
        return;
      }
      case 'fill': {
        if (pid !== g.drawer || g.phase !== 'drawing') return;
        const op = {
          type: 'fill', x: Number(data.x), y: Number(data.y),
          c: /^#[0-9a-f]{6}$/i.test(data.c) ? data.c : '#000000', id: Number(data.id) || 0,
        };
        if (![op.x, op.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) return;
        g.strokes.push(op);
        socket.to(room.code).emit('draw', op);
        return;
      }
      case 'undo': {
        if (pid !== g.drawer || g.phase !== 'drawing' || !g.strokes.length) return;
        const last = g.strokes[g.strokes.length - 1].id;
        g.strokes = g.strokes.filter((s) => s.id !== last);
        room.emitAll('draw', { type: 'sync', strokes: g.strokes });
        return;
      }
      case 'clear': {
        if (pid !== g.drawer || g.phase !== 'drawing') return;
        g.strokes = [];
        room.emitAll('draw', { type: 'sync', strokes: [] });
        return;
      }
      case 'sync':
        socket.emit('draw', { type: 'sync', strokes: g.strokes });
    }
  },

  view(room, g, pid) {
    const knows = pid === g.drawer || g.guessed.includes(pid) || g.phase === 'reveal';
    return {
      phase: g.phase,
      round: Math.min(g.round, g.rounds),
      rounds: g.rounds,
      turnId: g.turnId,
      drawer: g.drawer,
      choices: pid === g.drawer && g.phase === 'choosing' ? g.choices : null,
      word: g.phase === 'reveal' ? g.lastWord : g.word ? (knows ? g.word : mask(g.word, g.revealed)) : null,
      knows,
      guessed: g.guessed,
      endsAt: g.endsAt,
      teams: g.teams,
      teamScores: g.teams ? teamTotals(room, g.teams) : null,
      results: g.results || null,
    };
  },
};
