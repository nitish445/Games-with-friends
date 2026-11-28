const { EASY, MEDIUM, HARD } = require('./ladder-content');
const { shuffle, standings } = require('./util');

// Kaun Banega Champion: everyone climbs the same 12-question money ladder at the same time.
// Lock an answer before the clock runs out. Wrong = you drop to your last safe level (₹10,000 or ₹2,00,000) and you're out.
// Walk away any time to keep what you have (running out of time also counts as walking away).
// Each player has two lifelines: 50:50 and Audience Poll. Points = the level you finish on.
const PRIZES = ['₹0', '₹1,000', '₹2,000', '₹5,000', '₹10,000', '₹20,000', '₹50,000', '₹1,00,000', '₹2,00,000', '₹5,00,000', '₹10,00,000', '₹50,00,000', '₹1 Crore'];
const SAFE = [4, 8];
const REVEAL_MS = 5_500;
const tierOf = (n) => (n < 4 ? 0 : n < 8 ? 1 : 2);
const ASK_MS = [30_000, 45_000, 60_000];

const active = (room, g) => g.order.filter((id) => g.players[id].status === 'in' && room.player(id)?.connected);
const safeLevel = (lvl) => [...SAFE].reverse().find((s) => lvl >= s) || 0;

function ask(room, g) {
  room.clearTimers();
  const [q, correct, ...wrong] = g.deck[g.n];
  g.question = q;
  g.options = shuffle([correct, ...wrong]);
  g.correct = g.options.indexOf(correct);
  g.phase = 'ask';
  g.locks = {};
  for (const id of g.order) { const p = g.players[id]; p.hidden = []; p.poll = null; }
  const ms = ASK_MS[tierOf(g.n)];
  g.endsAt = Date.now() + ms;
  room.setTimer(() => reveal(room, g), ms);
  room.broadcast();
}

function reveal(room, g) {
  if (g.phase !== 'ask') return;
  room.clearTimers();
  g.phase = 'reveal';
  g.outcome = {};
  for (const id of g.order) {
    const p = g.players[id];
    if (p.status !== 'in') continue;
    const lock = g.locks[id];
    if (lock === undefined) { p.status = 'walked'; g.outcome[id] = 'time'; } // time up = walk away with current winnings
    else if (lock === g.correct) { p.level = g.n + 1; g.outcome[id] = 'right'; }
    else { p.status = 'out'; p.level = safeLevel(p.level); g.outcome[id] = 'wrong'; }
  }
  const right = Object.values(g.outcome).filter((o) => o === 'right').length;
  room.system(`Q${g.n + 1}: “${g.options[g.correct]}” · ${right} climbed to ${PRIZES[g.n + 1]}`, right ? 'good' : 'warn');
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => {
    g.n++;
    if (g.n >= PRIZES.length - 1 || !active(room, g).length) finish(room, g);
    else ask(room, g);
  }, REVEAL_MS);
  room.broadcast();
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  for (const id of g.order) {
    const p = g.players[id];
    if (p.status === 'in') p.status = p.level === PRIZES.length - 1 ? 'champion' : 'walked';
    if (p.level) room.addScore(id, p.level);
  }
  g.results = standings(room).map((r) => ({ ...r, note: g.players[r.id] ? PRIZES[g.players[r.id].level] : '' }));
  const top = g.order.slice().sort((a, b) => g.players[b].level - g.players[a].level)[0];
  room.system(top && g.players[top].level ? `🏆 ${room.name(top)} takes home ${PRIZES[g.players[top].level]}!` : 'Nobody won anything this time 😅', 'good');
  room.broadcast();
}

function checkAll(room, g) {
  if (g.phase === 'ask' && active(room, g).every((id) => g.locks[id] !== undefined)) reveal(room, g);
  else room.broadcast();
}

module.exports = {
  title: 'Kaun Banega Champion',
  minPlayers: 1,
  PRIZES,
  create(room) {
    const deck = [...shuffle(EASY).slice(0, 4), ...shuffle(MEDIUM).slice(0, 4), ...shuffle(HARD).slice(0, 4)];
    const g = { deck, n: 0, order: room.connectedIds(), players: {}, locks: {} };
    g.order.forEach((id) => { g.players[id] = { status: 'in', level: 0, fifty: true, poll: null, pollUsed: false, hidden: [] }; });
    return g;
  },
  start: (room, g) => ask(room, g),
  // Late joiners watch this game.
  join(room, g, pid) { if (!g.players[pid]) { g.order.push(pid); g.players[pid] = { status: 'watch', level: 0, hidden: [] }; } },
  leave(room, g) { checkAll(room, g); },
  action(room, g, pid, data) {
    const p = g.players[pid];
    if (!p || p.status !== 'in' || g.phase !== 'ask' || g.locks[pid] !== undefined) return;
    if (data.type === 'answer') {
      const c = Number(data.choice);
      if (!Number.isInteger(c) || c < 0 || c > 3 || p.hidden.includes(c)) return;
      g.locks[pid] = c;
      return checkAll(room, g);
    }
    if (data.type === 'walk') {
      p.status = 'walked';
      room.system(`🚶 ${room.name(pid)} walks away with ${PRIZES[p.level]}`);
      return checkAll(room, g);
    }
    if (data.type === 'fifty' && p.fifty) {
      p.fifty = false;
      p.hidden = shuffle([0, 1, 2, 3].filter((i) => i !== g.correct)).slice(0, 2);
      return room.broadcast();
    }
    if (data.type === 'poll' && !p.pollUsed) {
      p.pollUsed = true;
      // The audience is usually right on easy questions and less sure on hard ones.
      const sure = [0.65, 0.5, 0.38][tierOf(g.n)] + Math.random() * 0.15;
      const w = [0, 1, 2, 3].map((i) => (i === g.correct ? 0 : p.hidden.includes(i) ? 0 : Math.random() + 0.2));
      const rest = w.reduce((a, b) => a + b, 0) || 1;
      const votes = w.map((x, i) => (i === g.correct ? sure : (x / rest) * (1 - sure)));
      // Sometimes the crowd gets fooled on hard questions.
      if (tierOf(g.n) === 2 && Math.random() < 0.25) {
        const fool = [0, 1, 2, 3].find((i) => i !== g.correct && !p.hidden.includes(i));
        [votes[fool], votes[g.correct]] = [votes[g.correct], votes[fool]];
      }
      const pct = votes.map((v) => Math.round(v * 100));
      pct[g.correct] += 100 - pct.reduce((a, b) => a + b, 0);
      p.poll = pct;
      return room.broadcast();
    }
  },
  view(room, g, pid) {
    const p = g.players[pid] || { status: 'watch', level: 0, hidden: [] };
    const shown = g.phase !== 'ask';
    return {
      phase: g.phase, n: g.n, prizes: PRIZES, safe: SAFE, question: g.question, options: g.options, endsAt: g.endsAt,
      correct: shown ? g.correct : null,
      me: { status: p.status, level: p.level, fifty: !!p.fifty, poll: p.poll, pollUsed: !!p.pollUsed, hidden: p.hidden, lock: g.locks[pid] ?? null },
      players: g.order.filter((id) => room.player(id)).map((id) => ({
        id, status: g.players[id].status, level: g.players[id].level, locked: g.locks[id] !== undefined,
        choice: shown ? g.locks[id] ?? null : null, outcome: g.phase === 'reveal' ? g.outcome?.[id] || null : null,
      })),
      results: g.results || null,
    };
  },
};
