const { shuffle, normalize, standings, optNum, optBool } = require('./util');

// Name Place Animal Thing: a random letter; everyone fills each category. First to finish can call STOP
// (everyone gets 5 more seconds). Then review: others can veto answers that don't count.
// Valid & unique = 10, valid & shared with someone = 5, empty/invalid = 0.
const LETTERS = 'ABCDEFGHIJKLMNOPRSTW'.split('');
const BASE_CATS = ['Name', 'Place', 'Animal', 'Thing'];
const EXTRA_CATS = ['Movie', 'Food'];
const STOP_MS = 5_000;
const REVIEW_MS = 30_000;
const SCORE_MS = 7_000;

const clean = (t) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 40);
const players = (room, g) => g.order.filter((id) => room.player(id)?.connected);

function startRound(room, g) {
  room.clearTimers();
  const fresh = LETTERS.filter((l) => !g.usedLetters.includes(l));
  g.letter = shuffle(fresh.length ? fresh : LETTERS)[0];
  g.usedLetters.push(g.letter);
  g.answers = {};
  g.vetoes = {};
  g.stopper = null;
  g.reviewed = new Set();
  g.phase = 'write';
  g.endsAt = Date.now() + g.writeMs;
  room.setTimer(() => toReview(room, g), g.writeMs);
  room.system(`📝 Round ${g.round}: the letter is “${g.letter}”!`);
  room.broadcast();
}

function toReview(room, g) {
  if (g.phase !== 'write' && g.phase !== 'stopping') return;
  room.clearTimers();
  g.phase = 'review';
  g.endsAt = Date.now() + REVIEW_MS;
  room.setTimer(() => score(room, g), REVIEW_MS);
  room.broadcast();
}

// key = `${pid}|${cat}` → set of players vetoing it
const vetoKey = (pid, cat) => `${pid}|${cat}`;

function valid(room, g, pid, cat) {
  const a = g.answers[pid]?.[cat];
  if (!a || normalize(a)[0] !== g.letter.toLowerCase()) return false;
  const others = players(room, g).filter((id) => id !== pid).length;
  const v = g.vetoes[vetoKey(pid, cat)]?.size || 0;
  return !(others && v > others / 2); // more than half of the others must veto
}

function score(room, g) {
  if (g.phase !== 'review') return;
  room.clearTimers();
  g.points = {};
  for (const cat of g.cats) {
    const ok = g.order.filter((id) => valid(room, g, id, cat));
    const counts = {};
    ok.forEach((id) => { const k = normalize(g.answers[id][cat]); counts[k] = (counts[k] || 0) + 1; });
    for (const id of g.order) {
      const pts = ok.includes(id) ? (counts[normalize(g.answers[id][cat])] > 1 ? 5 : 10) : 0;
      g.points[id] = g.points[id] || {};
      g.points[id][cat] = pts;
      if (pts) room.addScore(id, pts);
    }
  }
  g.phase = 'scored';
  g.endsAt = Date.now() + SCORE_MS;
  room.setTimer(() => {
    if (g.round >= g.rounds) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} wins Name Place Animal Thing!`, 'good');
      room.broadcast();
    } else { g.round++; startRound(room, g); }
  }, SCORE_MS);
  room.broadcast();
}

module.exports = {
  title: 'Name Place Animal Thing',
  minPlayers: 2,
  create: (room) => ({
    order: room.connectedIds(), round: 1, rounds: optNum(room, 'rounds', [3, 5, 8], 5),
    writeMs: optNum(room, 'time', [45, 60, 90], 60) * 1000,
    cats: optBool(room, 'extra') ? [...BASE_CATS, ...EXTRA_CATS] : BASE_CATS,
    usedLetters: [], answers: {}, vetoes: {},
  }),
  start: (room, g) => startRound(room, g),
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g) { if (g.phase === 'write' && players(room, g).every((id) => g.answers[id]?.done)) toReview(room, g); },
  action(room, g, pid, data) {
    if (data.type === 'answers' && (g.phase === 'write' || g.phase === 'stopping') && g.order.includes(pid)) {
      const a = {};
      for (const cat of g.cats) a[cat] = clean(data.answers?.[cat]);
      a.done = !!data.done;
      g.answers[pid] = a;
      // STOP: the first to fill every category ends the round for everyone (after 5 seconds).
      if (data.stop && g.phase === 'write' && g.cats.every((c) => a[c])) {
        g.phase = 'stopping';
        g.stopper = pid;
        room.clearTimers();
        g.endsAt = Date.now() + STOP_MS;
        room.system(`✋ ${room.name(pid)} shouted STOP! 5 seconds left…`, 'warn');
        room.setTimer(() => toReview(room, g), STOP_MS);
        room.broadcast();
      } else if (players(room, g).every((id) => g.answers[id]?.done)) toReview(room, g);
      else if (data.done) room.broadcast();
    } else if (data.type === 'veto' && g.phase === 'review' && data.pid !== pid && g.cats.includes(data.cat)) {
      const k = vetoKey(data.pid, data.cat);
      g.vetoes[k] = g.vetoes[k] || new Set();
      if (g.vetoes[k].has(pid)) g.vetoes[k].delete(pid); else g.vetoes[k].add(pid);
      room.broadcast();
    } else if (data.type === 'reviewed' && g.phase === 'review') {
      g.reviewed = g.reviewed || new Set();
      g.reviewed.add(pid);
      if (players(room, g).every((id) => g.reviewed.has(id))) { g.reviewed = new Set(); score(room, g); }
      else room.broadcast();
    }
  },
  view(room, g, pid) {
    const show = g.phase === 'review' || g.phase === 'scored';
    return {
      phase: g.phase, round: g.round, rounds: g.rounds, letter: g.letter, cats: g.cats, endsAt: g.endsAt, stopper: g.stopper,
      mine: g.answers[pid] || null,
      done: g.order.filter((id) => g.answers[id]?.done),
      // Answers are only shown once writing is over.
      answers: show ? Object.fromEntries(g.order.filter((id) => room.player(id)).map((id) => [id, g.cats.map((c) => ({
        text: g.answers[id]?.[c] || '', vetoes: [...(g.vetoes[vetoKey(id, c)] || [])], valid: valid(room, g, id, c),
        pts: g.points?.[id]?.[c] ?? null,
      }))])) : null,
      reviewed: [...(g.reviewed || [])],
      results: g.results || null,
    };
  },
};
