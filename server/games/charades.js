const { CHARADES } = require('./fun-content');
const { shuffle, pick, normalize, levenshtein, standings } = require('./util');

// Dumb Charades: the actor sees a title and acts it out (on your video call or in person).
// Everyone guesses in chat. The actor can flash classic charades signs as hints.
const PICK_MS = 15_000;
const ACT_MS = 100_000;
const REVEAL_MS = 6_000;
const HINTS = {
  movie: '🎬 Movie',
  action: '🙌 Action',
  sounds: '👂 Sounds like…',
  small: '🤏 Small word',
  whole: '🌍 Whole thing',
  close: '🔥 Very close!',
  nope: '🙅 No, not that',
};
const isConnected = (room, id) => !!room.player(id)?.connected;
const clean = (s) => normalize(String(s).replace(/^the\s+/i, ''));

function mask(title, revealed) {
  return [...title].map((ch, i) => (/[a-z0-9]/i.test(ch) && !revealed.has(i) ? '_' : ch)).join('');
}

function startTurn(room, g) {
  room.clearTimers();
  while (true) {
    if (g.turnIdx >= g.order.length) { g.round++; g.turnIdx = 0; }
    if (g.round > g.rounds || !g.order.length) return finish(room, g);
    if (isConnected(room, g.order[g.turnIdx])) break;
    g.turnIdx++;
  }
  g.turnId++;
  g.actor = g.order[g.turnIdx];
  g.phase = 'pick';
  g.title = null;
  g.guessed = [];
  g.hints = [];
  g.revealed = new Set();
  // One option from each category, so the actor can pick their comfort zone.
  g.choices = Object.entries(CHARADES).map(([category, list]) => {
    const fresh = list.filter((t) => !g.used.has(t));
    return { category, title: pick(fresh.length ? fresh : list) };
  });
  g.endsAt = Date.now() + PICK_MS;
  room.setTimer(() => choose(room, g, 0), PICK_MS);
  room.system(`🎭 ${room.name(g.actor)} is picking what to act…`);
  room.broadcast();
}

function choose(room, g, index) {
  const c = g.choices[index];
  if (!c) return;
  room.clearTimers();
  g.used.add(c.title);
  g.title = c.title;
  g.category = c.category;
  g.phase = 'act';
  g.startedAt = Date.now();
  g.endsAt = g.startedAt + ACT_MS;
  room.setTimer(() => endTurn(room, g, 'time'), ACT_MS);
  // Letters start appearing in the second half, as a lifeline.
  const idx = shuffle([...c.title].map((ch, i) => (/[a-z0-9]/i.test(ch) ? i : -1)).filter((i) => i >= 0));
  const n = Math.floor(idx.length * 0.35);
  for (let h = 0; h < n; h++) {
    room.setTimer(() => { g.revealed.add(idx[h]); room.broadcast(); }, ACT_MS * (0.5 + (0.45 * h) / Math.max(1, n)));
  }
  room.system(`🎬 Lights, camera, action! ${room.name(g.actor)} is acting (${c.category}). No talking! 🤐`);
  room.broadcast();
}

function endTurn(room, g, reason) {
  if (g.phase !== 'act' && g.phase !== 'pick') return;
  room.clearTimers();
  g.lastTitle = g.title;
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  if (g.title) {
    const why = reason === 'all' ? 'Everyone got it! 🎉' : reason === 'left' ? 'The actor left.' : 'Time’s up!';
    room.system(`${why} It was “${g.title}”.`, reason === 'all' ? 'good' : 'warn');
  }
  room.setTimer(() => { g.turnIdx++; startTurn(room, g); }, REVEAL_MS);
  room.broadcast();
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(`🏆 ${g.results[0]?.name} is the Charades champion!`, 'good');
  room.broadcast();
}

function checkAll(room, g) {
  const guessers = room.connectedIds().filter((id) => id !== g.actor);
  if (guessers.length && guessers.every((id) => g.guessed.includes(id))) endTurn(room, g, 'all');
}

module.exports = {
  title: 'Dumb Charades',
  minPlayers: 2,
  create: (room) => {
    const order = shuffle(room.connectedIds());
    return {
      order, rounds: order.length <= 4 ? 2 : 1, round: 1, turnIdx: 0, turnId: 0, used: new Set(),
      phase: 'pick', guessed: [], hints: [], revealed: new Set(), choices: [],
    };
  },
  start: (room, g) => startTurn(room, g),
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) {
    const i = g.order.indexOf(pid);
    if (i !== -1) { g.order.splice(i, 1); if (i < g.turnIdx) g.turnIdx--; }
    if (pid === g.actor && g.phase === 'act') { g.turnIdx--; endTurn(room, g, 'left'); }
    else if (pid === g.actor && g.phase === 'pick') startTurn(room, g);
    else if (g.phase === 'act') checkAll(room, g);
  },

  chat(room, g, pid, text) {
    if (g.phase !== 'act') return false;
    const p = room.player(pid);
    if (pid === g.actor) {
      room.system('🤐 Actors can’t type! Use the hint signs instead.', 'warn', [pid]);
      return true;
    }
    if (g.guessed.includes(pid)) {
      room.chat({ from: pid, name: p.name, color: p.color, text, secret: true }, [g.actor, ...g.guessed]);
      return true;
    }
    const guess = clean(text), answer = clean(g.title);
    if (guess === answer) {
      const left = Math.max(0, g.endsAt - Date.now());
      const pts = 100 + Math.round(200 * (left / ACT_MS)) + Math.max(0, 60 - g.guessed.length * 20);
      room.addScore(pid, pts);
      room.addScore(g.actor, 60);
      g.guessed.push(pid);
      room.system(`✅ ${p.name} got it! (+${pts})`, 'good');
      room.broadcast();
      checkAll(room, g);
      return true;
    }
    room.chat({ from: pid, name: p.name, color: p.color, text });
    if (answer.length > 4 && levenshtein(guess, answer) <= 2) room.system(`“${text}” is very close!`, 'warn', [pid]);
    return true;
  },

  action(room, g, pid, data) {
    if (data.type === 'choose' && pid === g.actor && g.phase === 'pick') return choose(room, g, Number(data.index));
    if (data.type === 'hint' && pid === g.actor && g.phase === 'act') {
      let label = HINTS[data.kind];
      const words = g.title.split(/\s+/).length;
      if (data.kind === 'word') {
        const n = Number(data.n);
        if (!Number.isInteger(n) || n < 1 || n > words) return;
        label = `☝️ Word ${n} of ${words}`;
      } else if (data.kind === 'syllables') {
        const n = Number(data.n);
        if (!Number.isInteger(n) || n < 1 || n > 9) return;
        label = `👆 ${n} syllable${n > 1 ? 's' : ''}`;
      }
      if (!label) return;
      g.hints.push({ label, at: Date.now() });
      if (g.hints.length > 12) g.hints.shift();
      room.broadcast();
    }
    if (data.type === 'skip' && pid === g.actor && g.phase === 'act') endTurn(room, g, 'time');
  },

  view(room, g, pid) {
    const knows = pid === g.actor || g.guessed.includes(pid) || g.phase === 'reveal';
    const title = g.phase === 'reveal' ? g.lastTitle : g.title;
    return {
      phase: g.phase,
      round: Math.min(g.round, g.rounds),
      rounds: g.rounds,
      turnId: g.turnId,
      actor: g.actor,
      choices: pid === g.actor && g.phase === 'pick' ? g.choices : null,
      category: g.phase === 'pick' ? null : g.category,
      title: title ? (knows ? title : mask(title, g.revealed)) : null,
      words: title ? title.split(/\s+/).length : 0,
      knows,
      guessed: g.guessed,
      hints: g.hints,
      endsAt: g.endsAt,
      results: g.results || null,
    };
  },
};
