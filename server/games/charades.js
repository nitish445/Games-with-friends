const { CHARADES } = require('./fun-content');
const { shuffle, pick, normalize, levenshtein, standings, optNum, optBool, optChoice, optList, makeTeams, teamTotals } = require('./util');

// Dumb Charades: the actor sees a title and acts it out (on your video call or in person).
// Everyone guesses in chat. The actor can flash classic charades signs as hints.
const PICK_MS = 15_000;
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
const clean = (s) => normalize(String(s).replace(/^(the\s+)+/i, ''));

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
  // One option from each category in play, so the actor can pick their comfort zone.
  const cats = Object.entries(g.packs);
  const picks = cats.length >= 3 ? cats : [...cats, ...cats, ...cats];
  const seen = new Set();
  g.choices = picks.slice(0, 3).map(([category, list]) => {
    const fresh = list.filter((t) => !g.used.has(t) && !seen.has(t));
    const title = pick(fresh.length ? fresh : list);
    seen.add(title);
    return { category, title };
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
  g.endsAt = g.startedAt + g.actMs;
  room.setTimer(() => endTurn(room, g, 'time'), g.actMs);
  // Letters start appearing in the second half, as a lifeline.
  const idx = shuffle([...c.title].map((ch, i) => (/[a-z0-9]/i.test(ch) ? i : -1)).filter((i) => i >= 0));
  const n = Math.floor(idx.length * 0.35);
  for (let h = 0; h < n; h++) {
    room.setTimer(() => { g.revealed.add(idx[h]); room.broadcast(); }, g.actMs * (0.5 + (0.45 * h) / Math.max(1, n)));
  }
  room.system(g.teams
    ? `🎬 ${room.name(g.actor)} is acting for ${TEAM_NAMES[g.teams[g.actor]]}! Only their team can guess. 🤐`
    : `🎬 Lights, camera, action! ${room.name(g.actor)} is acting (${c.category}). No talking! 🤐`);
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
  if (g.teams) {
    const t = teamTotals(room, g.teams);
    g.teamScores = t;
    room.system(t[0] === t[1] ? `🤝 It’s a tie, ${t[0]} each!` : `🏆 ${TEAM_NAMES[t[0] > t[1] ? 0 : 1]} team wins Charades, ${Math.max(...t)} to ${Math.min(...t)}!`, 'good');
  } else room.system(`🏆 ${g.results[0]?.name} is the Charades champion!`, 'good');
  room.broadcast();
}

const TEAM_NAMES = ['🔴 Red', '🔵 Blue'];
// In teams mode only the actor's teammates guess.
const canGuess = (g, id) => id !== g.actor && (!g.teams || g.teams[id] === g.teams[g.actor]);

function checkAll(room, g) {
  const guessers = room.connectedIds().filter((id) => canGuess(g, id));
  if (guessers.length && guessers.every((id) => g.guessed.includes(id))) endTurn(room, g, 'all');
}

module.exports = {
  title: 'Dumb Charades',
  minPlayers: 2,
  create: (room) => {
    const ids = shuffle(room.connectedIds());
    const teams = optBool(room, 'teams') && ids.length >= 4 ? makeTeams(ids) : null;
    // With teams, alternate actors Red, Blue, Red, Blue…
    let order = ids;
    if (teams) {
      const red = ids.filter((id) => teams[id] === 0), blue = ids.filter((id) => teams[id] === 1);
      order = [];
      for (let i = 0; i < Math.max(red.length, blue.length); i++) { if (red[i]) order.push(red[i]); if (blue[i]) order.push(blue[i]); }
    }
    const category = optChoice(room, 'category', ['all', 'Bollywood', 'Hollywood', 'Actions'], 'all');
    const custom = optList(room, 'words');
    let packs = category === 'all' ? { ...CHARADES } : { [category]: CHARADES[category] };
    if (custom.length) packs = optBool(room, 'onlyCustom') ? { Custom: custom } : { ...packs, Custom: custom };
    return {
      order, teams, packs,
      rounds: optNum(room, 'rounds', [1, 2, 3], order.length <= 4 ? 2 : 1),
      actMs: optNum(room, 'actTime', [60, 100, 150], 100) * 1000,
      round: 1, turnIdx: 0, turnId: 0, used: new Set(),
      phase: 'pick', guessed: [], hints: [], revealed: new Set(), choices: [],
    };
  },
  start: (room, g) => startTurn(room, g),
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
    if (!canGuess(g, pid)) {
      // The other team can chat, but a correct answer from them would spoil it, so keep it private.
      if (guess === answer) { room.system(`🤫 You know it! But it’s ${TEAM_NAMES[g.teams[g.actor]]} team’s turn to guess.`, 'warn', [pid]); return true; }
      return false;
    }
    if (guess === answer) {
      const left = Math.max(0, g.endsAt - Date.now());
      const pts = 100 + Math.round(200 * (left / g.actMs)) + Math.max(0, 60 - g.guessed.length * 20);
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
      canGuess: canGuess(g, pid),
      teams: g.teams,
      teamScores: g.teams ? teamTotals(room, g.teams) : null,
      hints: g.hints,
      endsAt: g.endsAt,
      results: g.results || null,
    };
  },
};
