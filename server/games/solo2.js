const W = require('../../public/js/solo-words');
const { quickRounds } = require('./quickrounds');
const quick = require('./quickgames');
const { shuffle, pick, normalize, standings, optChoice } = require('./util');

// ======================= Shabd =======================
// Guess the hidden 5-letter word in 6 tries. 🟩 right letter & spot, 🟨 in the word, ⬛ not in it.
// With friends: same word, everyone races. Fewer tries and less time = more points.
// Others see your coloured squares (never your letters).
const SHABD_MS = 5 * 60_000;
function shabdOver(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room).map((r) => ({ ...r, note: g.players[r.id]?.solved ? `${g.players[r.id].guesses.length}/6` : 'X/6' }));
  room.system(`🔤 The word was ${g.answer.toUpperCase()}`, 'good');
  room.broadcast();
}
const shabd = {
  title: 'Shabd',
  minPlayers: 1,
  create(room) {
    const lang = optChoice(room, 'lang', ['en', 'hi'], 'en');
    const order = room.connectedIds();
    return {
      lang, answer: pick(lang === 'hi' ? W.SHABD_HI : W.SHABD_EN), order, phase: 'play', startedAt: Date.now(),
      players: Object.fromEntries(order.map((id) => [id, { guesses: [], solved: false, done: false }])),
    };
  },
  start(room, g) { g.endsAt = Date.now() + SHABD_MS; room.setTimer(() => shabdOver(room, g), SHABD_MS); room.broadcast(); },
  join(room, g, pid) { if (!g.players[pid]) { g.order.push(pid); g.players[pid] = { guesses: [], solved: false, done: false }; } },
  leave(room, g) { if (g.phase === 'play' && g.order.filter((id) => room.player(id)?.connected).every((id) => g.players[id].done)) shabdOver(room, g); },
  action(room, g, pid, data) {
    const p = g.players[pid];
    if (data.type !== 'guess' || g.phase !== 'play' || !p || p.done) return;
    const word = String(data.word || '').toLowerCase();
    if (!/^[a-z]{5}$/.test(word)) return;
    const marks = W.score(word, g.answer);
    p.guesses.push({ word, marks });
    if (word === g.answer) {
      p.solved = true; p.done = true;
      const secs = (Date.now() - g.startedAt) / 1000;
      const pts = (7 - p.guesses.length) * 100 + Math.max(0, Math.round(120 - secs));
      p.pts = pts;
      room.addScore(pid, pts);
      room.system(`🟩 ${room.name(pid)} got it in ${p.guesses.length}!`, 'good');
    } else if (p.guesses.length >= 6) { p.done = true; room.system(`⬛ ${room.name(pid)} is out of tries`); }
    if (g.order.filter((id) => room.player(id)?.connected).every((id) => g.players[id].done)) return shabdOver(room, g);
    room.broadcast();
  },
  view(room, g, pid) {
    const p = g.players[pid];
    return {
      phase: g.phase, lang: g.lang, endsAt: g.endsAt, mine: p || null, answer: g.phase === 'over' ? g.answer : null,
      others: g.order.filter((id) => id !== pid && room.player(id)).map((id) => ({ id, marks: g.players[id].guesses.map((x) => x.marks), solved: g.players[id].solved, done: g.players[id].done })),
      results: g.results || null,
    };
  },
};

// ======================= Jumble =======================
const jumble = quickRounds({
  title: 'Jumble', askMs: 25_000, revealMs: 3_500, wrongPenalty: 0, points: [5, 4, 3, 2, 2, 1],
  gen() {
    const cat = pick(Object.keys(W.JUMBLE));
    const word = pick(W.JUMBLE[cat]);
    return { pub: { cat, scrambled: W.scramble(word, Math.random).toUpperCase(), len: word.length }, answer: word };
  },
  check: (ans, v) => normalize(v) === normalize(ans),
});

// ======================= Flags & Capitals =======================
function flagQ(mode) {
  const kind = mode === 'mix' ? pick(['flag', 'capital']) : mode;
  const pool = kind === 'capital' ? W.FLAGS.filter((f) => f[2]) : W.FLAGS;
  const opts = shuffle(pool).slice(0, 4);
  const right = opts[0];
  return kind === 'flag'
    ? { pub: { kind, q: right[0], prompt: 'Which country’s flag is this?', options: shuffle(opts.map((o) => o[1])) }, answer: right[1] }
    : { pub: { kind, q: `${right[0]} ${right[1]}`, prompt: 'What is the capital?', options: shuffle(opts.map((o) => o[2])) }, answer: right[2] };
}
const flags = quickRounds({
  title: 'Flags & Capitals', askMs: 12_000, revealMs: 3_000, wrongPenalty: 0, points: [5, 4, 3, 2, 2, 1],
  init: (room) => ({ mode: optChoice(room, 'mode', ['flag', 'capital', 'mix'], 'mix') }),
  gen: (g) => flagQ(g.mode),
  check: (ans, v) => v === ans,
});

// ======================= Brain Gym =======================
// A mixed workout: every round is a different quick challenge.
const KINDS = ['math', 'colour', 'odd', 'highlow', 'jumble', 'flag'];
const brainGym = quickRounds({
  title: 'Brain Gym', askMs: 15_000, revealMs: 3_000, wrongPenalty: 1, roundChoices: [6, 12, 18], defRounds: 12, points: [5, 4, 3, 2, 2, 1],
  init: () => ({ kinds: shuffle(KINDS) }),
  gen(g, i) {
    const kind = g.kinds[i % g.kinds.length];
    let q;
    if (kind === 'math') q = quick.mathSprint.spec.gen(g, Math.min(i, 9));
    else if (kind === 'colour') q = quick.colourTrap.spec.gen(g, i);
    else if (kind === 'odd') q = quick.oddEmoji.spec.gen(g, Math.min(i, 6));
    else if (kind === 'highlow') { q = quick.highLow.spec.gen(g, i); q.pub = { ...q.pub, reveal: null, values: q.pub.reveal }; }
    else if (kind === 'jumble') q = jumble.spec.gen(g, i);
    else q = flagQ('flag');
    return { pub: { kind, ...q.pub }, answer: { kind, a: q.answer } };
  },
  check(ans, v) {
    const k = ans.kind;
    if (k === 'math') return quick.mathSprint.spec.check(ans.a, v);
    if (k === 'odd') return Number(v) === ans.a;
    if (k === 'jumble') return normalize(v) === normalize(ans.a);
    return v === ans.a;
  },
});
// Hide Higher-or-Lower values until the reveal.
brainGym.view = ((base) => (room, g, pid) => {
  const v = base(room, g, pid);
  if (v.pub?.kind === 'highlow') v.pub = { ...v.pub, values: null, reveal: g.phase === 'ask' ? null : g.pub.values };
  return v;
})(brainGym.view);

module.exports = { shabd, jumble, flags, brainGym };
