const { SPY_WORDS } = require('./more-content');
const { shuffle, pick, standings, makeTeams } = require('./util');

// Spy Words: 🔴 Red vs 🔵 Blue. Each team has a spymaster who sees which of the 25 words are their agents.
// Spymasters give a one-word clue and a number; teammates tap words. Find all your agents first,
// and never touch the assassin 💀.
const CLUE_MS = 120_000;
const GUESS_MS = 120_000;
const TEAM = ['🔴 Red', '🔵 Blue'];

const members = (room, g, t) => Object.keys(g.teams).filter((id) => g.teams[id] === t && room.player(id)?.connected);
const left = (g, t) => g.cards.filter((c) => c.owner === t && !c.revealed).length;

function giveTurn(room, g, team) {
  room.clearTimers();
  g.turn = team;
  g.phase = 'clue';
  g.clue = null;
  g.endsAt = Date.now() + CLUE_MS;
  room.setTimer(() => { room.system(`⏰ ${TEAM[team]} spymaster ran out of time`); giveTurn(room, g, 1 - team); room.broadcast(); }, CLUE_MS);
}

function win(room, g, team, why) {
  room.clearTimers();
  g.phase = 'over';
  g.winner = team;
  Object.keys(g.teams).forEach((id) => { if (g.teams[id] === team) room.addScore(id, 5); });
  room.system(`🏆 ${TEAM[team]} wins! ${why}`, 'good');
  g.results = standings(room);
}

function ensureSpymasters(room, g) {
  for (const t of [0, 1]) {
    if (!room.player(g.spy[t])?.connected || g.teams[g.spy[t]] !== t) {
      const m = members(room, g, t);
      if (m.length) { g.spy[t] = pick(m); room.system(`🕵️ ${room.name(g.spy[t])} is now ${TEAM[t]}’s spymaster`); }
    }
  }
}

module.exports = {
  title: 'Spy Words',
  minPlayers: 4,
  create(room) {
    const ids = room.connectedIds();
    const teams = makeTeams(ids);
    const first = Math.random() < 0.5 ? 0 : 1;
    const owners = shuffle([...Array(9).fill(first), ...Array(8).fill(1 - first), ...Array(7).fill('neutral'), 'assassin']);
    const words = shuffle(SPY_WORDS).slice(0, 25);
    const spy = [0, 1].map((t) => pick(ids.filter((id) => teams[id] === t)));
    return { teams, spy, first, cards: words.map((w, i) => ({ word: w, owner: owners[i], revealed: false, by: null })), log: [], phase: 'clue', turn: first };
  },
  start(room, g) {
    room.system(`🕵️ Spymasters: ${room.name(g.spy[0])} (🔴) and ${room.name(g.spy[1])} (🔵). ${TEAM[g.first]} goes first and has 9 agents to find.`);
    giveTurn(room, g, g.first);
  },
  join(room, g, pid) {
    if (pid in g.teams) return;
    const n = [members(room, g, 0).length, members(room, g, 1).length];
    g.teams[pid] = n[0] <= n[1] ? 0 : 1;
  },
  leave(room, g) {
    if (g.phase === 'over') return;
    for (const t of [0, 1]) if (!members(room, g, t).length) { win(room, g, 1 - t, `${TEAM[t]} has no players left.`); return room.broadcast(); }
    ensureSpymasters(room, g);
  },
  action(room, g, pid, data) {
    if (g.phase === 'over') return;
    const team = g.teams[pid];
    if (data.type === 'clue' && g.phase === 'clue' && g.spy[g.turn] === pid) {
      const word = String(data.word || '').trim().toUpperCase();
      const n = Number(data.n);
      if (!/^[A-Z][A-Z-]{0,23}$/.test(word) || !Number.isInteger(n) || n < 0 || n > 9) return;
      if (g.cards.some((c) => !c.revealed && (c.word === word || c.word.includes(word) || word.includes(c.word)))) {
        return room.system('That clue is (part of) a word on the board, so pick another!', 'warn', [pid]);
      }
      room.clearTimers();
      g.clue = { word, n, team: g.turn };
      g.guessesLeft = n === 0 ? 25 : n + 1;
      g.log.push({ team: g.turn, word, n, found: 0 });
      g.phase = 'guess';
      g.endsAt = Date.now() + GUESS_MS;
      room.setTimer(() => { giveTurn(room, g, 1 - g.turn); room.broadcast(); }, GUESS_MS);
      room.system(`🕵️ ${TEAM[g.turn]} clue: “${word}” for ${n === 0 ? '∞' : n}`);
      room.broadcast();
    } else if (data.type === 'tap' && g.phase === 'guess' && team === g.turn && g.spy[team] !== pid) {
      const c = g.cards[Number(data.i)];
      if (!c || c.revealed) return;
      c.revealed = true;
      c.by = pid;
      const entry = g.log[g.log.length - 1];
      if (c.owner === 'assassin') { win(room, g, 1 - team, `${room.name(pid)} found the assassin 💀`); return room.broadcast(); }
      if (left(g, 0) === 0) { win(room, g, 0, 'All red agents found!'); return room.broadcast(); }
      if (left(g, 1) === 0) { win(room, g, 1, 'All blue agents found!'); return room.broadcast(); }
      if (c.owner === team) {
        entry.found++;
        g.guessesLeft--;
        if (g.guessesLeft <= 0) giveTurn(room, g, 1 - team);
      } else {
        room.system(c.owner === 'neutral' ? `😐 “${c.word}” was a bystander. Turn over.` : `😬 “${c.word}” belonged to ${TEAM[c.owner]}! Turn over.`, 'warn');
        giveTurn(room, g, 1 - team);
      }
      room.broadcast();
    } else if (data.type === 'endTurn' && g.phase === 'guess' && team === g.turn) {
      giveTurn(room, g, 1 - team);
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const spymaster = g.spy.includes(pid) || g.phase === 'over';
    return {
      phase: g.phase, turn: g.turn, teams: g.teams, spy: g.spy, me: g.teams[pid] ?? null, amSpy: g.spy.includes(pid),
      cards: g.cards.map((c) => ({ word: c.word, revealed: c.revealed, by: c.by, owner: c.revealed || spymaster ? c.owner : null })),
      clue: g.clue, guessesLeft: g.guessesLeft, left: [left(g, 0), left(g, 1)], log: g.log.slice(-8),
      endsAt: g.endsAt, winner: g.winner ?? null, results: g.results || null,
    };
  },
};
