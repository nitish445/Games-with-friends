const { shuffle, standings } = require('./util');

// Two Truths & a Lie: everyone writes three statements about themselves, one of them false.
// Then for each player, the others guess which is the lie. +2 for spotting it, +1 to the writer per person fooled.
const WRITE_MS = 120_000;
const GUESS_MS = 25_000;
const REVEAL_MS = 7_000;
const clean = (t) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);

function startGuessing(room, g) {
  room.clearTimers();
  g.queue = shuffle(Object.keys(g.sets).filter((id) => room.player(id)));
  if (g.queue.length < 2) {
    g.phase = 'over';
    g.results = standings(room);
    room.system('Not enough people wrote their statements. Try again!', 'warn');
    return room.broadcast();
  }
  g.idx = -1;
  nextAuthor(room, g);
}

function nextAuthor(room, g) {
  room.clearTimers();
  g.idx++;
  if (g.idx >= g.queue.length) {
    g.phase = 'over';
    g.results = standings(room);
    room.system(`🏆 ${g.results[0]?.name} is the best lie detector (or liar)!`, 'good');
    return room.broadcast();
  }
  g.author = g.queue[g.idx];
  const set = g.sets[g.author];
  g.perm = shuffle([0, 1, 2]);
  g.shown = g.perm.map((i) => set.s[i]);
  g.lieAt = g.perm.indexOf(set.lie);
  g.picks = {};
  g.phase = 'guess';
  g.endsAt = Date.now() + GUESS_MS;
  room.setTimer(() => reveal(room, g), GUESS_MS);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'guess') return;
  room.clearTimers();
  let fooled = 0;
  for (const [id, i] of Object.entries(g.picks)) {
    if (i === g.lieAt) room.addScore(id, 2); else fooled++;
  }
  room.addScore(g.author, fooled);
  room.system(`🤥 ${room.name(g.author)}’s lie was: “${g.shown[g.lieAt]}”${fooled ? ` (fooled ${fooled})` : ''}`, 'good');
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => nextAuthor(room, g), REVEAL_MS);
  room.broadcast();
}

const guessers = (room, g) => room.connectedIds().filter((id) => id !== g.author);

module.exports = {
  title: 'Two Truths & a Lie',
  minPlayers: 3,
  create: () => ({ phase: 'write', sets: {}, picks: {} }),
  start(room, g) {
    g.endsAt = Date.now() + WRITE_MS;
    room.setTimer(() => startGuessing(room, g), WRITE_MS);
  },
  leave(room, g, pid) {
    if (g.phase === 'write' && room.connectedIds().every((id) => g.sets[id])) startGuessing(room, g);
    else if (g.phase === 'guess' && pid === g.author) reveal(room, g);
    else if (g.phase === 'guess' && guessers(room, g).every((id) => id in g.picks)) reveal(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'write' && g.phase === 'write') {
      const s = (Array.isArray(data.s) ? data.s : []).map(clean);
      const lie = Number(data.lie);
      if (s.length !== 3 || s.some((x) => x.length < 3) || ![0, 1, 2].includes(lie)) return;
      g.sets[pid] = { s, lie };
      if (room.connectedIds().every((id) => g.sets[id])) startGuessing(room, g);
      else room.broadcast();
    } else if (data.type === 'pick' && g.phase === 'guess' && pid !== g.author) {
      const i = Number(data.i);
      if (![0, 1, 2].includes(i)) return;
      g.picks[pid] = i;
      if (guessers(room, g).every((id) => id in g.picks)) reveal(room, g);
      else room.broadcast();
    }
  },
  view: (room, g, pid) => ({
    phase: g.phase, endsAt: g.endsAt,
    wrote: Object.keys(g.sets), myWritten: !!g.sets[pid],
    author: g.author || null, shown: g.phase === 'write' ? null : g.shown, idx: g.idx, total: g.queue?.length || 0,
    myPick: g.picks?.[pid] ?? null, picked: Object.keys(g.picks || {}),
    lieAt: g.phase === 'reveal' || (g.author === pid && g.phase === 'guess') ? g.lieAt : null,
    picks: g.phase === 'reveal' ? g.picks : null,
    results: g.results || null,
  }),
};
