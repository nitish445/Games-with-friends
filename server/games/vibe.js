const { shuffle, standings, optNum } = require('./util');

// Vibe Check: one player sees a secret spot on a scale (e.g. Cold 🥶 ↔ Hot 🔥) and gives a clue.
// Everyone else slides to where they think the spot is. The closer, the more points; the clue-giver
// earns the average of everyone's points.
const CLUE_MS = 60_000;
const GUESS_MS = 30_000;
const REVEAL_MS = 7_000;
const SCALES = [
  ['Cold 🥶', 'Hot 🔥'], ['Bad movie 🍅', 'Great movie 🏆'], ['Cheap 💸', 'Expensive 💎'], ['Overrated', 'Underrated'],
  ['Not spicy', 'Very spicy 🌶️'], ['Boring hobby 😴', 'Exciting hobby 🤩'], ['Useless', 'Useful'], ['Villain 😈', 'Hero 😇'],
  ['Not scary', 'Terrifying 😱'], ['Normal pet', 'Weird pet 🦎'], ['Healthy 🥗', 'Unhealthy 🍔'], ['Rare', 'Common'],
  ['Smells bad 🤢', 'Smells amazing 🌸'], ['Old-fashioned', 'Modern'], ['Quiet 🤫', 'Loud 📢'], ['Bollywood flop', 'Bollywood blockbuster'],
  ['Hard to do', 'Easy to do'], ['Sad song 😢', 'Happy song 🎉'], ['Casual 👕', 'Formal 🤵'], ['Forgettable', 'Unforgettable'],
  ['Soft 🧸', 'Hard 🪨'], ['Tiny 🐜', 'Huge 🐘'], ['Bad habit', 'Good habit'], ['Kid-friendly', 'Adults only'],
  ['Lazy Sunday', 'Productive Monday'], ['Introvert 📚', 'Extrovert 🎤'], ['Bad gift 🎁', 'Perfect gift 🎁'], ['Mild', 'Wild'],
  ['Easy exam', 'Impossible exam'], ['Ugly 👹', 'Beautiful 🌺'],
];

function round(room, g) {
  room.clearTimers();
  const ids = g.order.filter((id) => room.player(id)?.connected);
  if (g.round > g.rounds || ids.length < 2) return finish(room, g);
  do { g.pIdx = (g.pIdx + 1) % g.order.length; } while (!room.player(g.order[g.pIdx])?.connected);
  g.psychic = g.order[g.pIdx];
  g.scale = g.deck[(g.round - 1) % g.deck.length];
  g.target = 5 + Math.floor(Math.random() * 91);
  g.clue = null;
  g.guesses = {};
  g.phase = 'clue';
  g.endsAt = Date.now() + CLUE_MS;
  room.setTimer(() => { g.clue = '🤐 (no clue)'; toGuess(room, g); }, CLUE_MS);
  room.broadcast();
}

function toGuess(room, g) {
  room.clearTimers();
  g.phase = 'guess';
  g.endsAt = Date.now() + GUESS_MS;
  room.setTimer(() => reveal(room, g), GUESS_MS);
  room.broadcast();
}

const pointsFor = (d) => (d <= 4 ? 4 : d <= 9 ? 3 : d <= 18 ? 2 : d <= 30 ? 1 : 0);

function reveal(room, g) {
  if (g.phase !== 'guess') return;
  room.clearTimers();
  g.gains = {};
  const pts = Object.entries(g.guesses).map(([id, v]) => { const p = pointsFor(Math.abs(v - g.target)); g.gains[id] = p; room.addScore(id, p); return p; });
  const psy = pts.length ? Math.round(pts.reduce((a, b) => a + b, 0) / pts.length) : 0;
  g.gains[g.psychic] = psy;
  room.addScore(g.psychic, psy);
  const bull = Object.keys(g.gains).filter((id) => id !== g.psychic && g.gains[id] === 4);
  if (bull.length) room.system(`🎯 Bullseye: ${bull.map((id) => room.name(id)).join(', ')}!`, 'good');
  g.phase = 'reveal';
  g.endsAt = Date.now() + REVEAL_MS;
  room.setTimer(() => { g.round++; round(room, g); }, REVEAL_MS);
  room.broadcast();
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(`🏆 ${g.results[0]?.name} is perfectly on the same wavelength!`, 'good');
  room.broadcast();
}

const guessers = (room, g) => room.connectedIds().filter((id) => id !== g.psychic);

module.exports = {
  title: 'Vibe Check',
  minPlayers: 3,
  create(room) {
    const order = shuffle(room.connectedIds());
    return { order, pIdx: -1, round: 1, rounds: optNum(room, 'rounds', [1, 2, 3], 1) * order.length, deck: shuffle(SCALES), guesses: {} };
  },
  start: (room, g) => round(room, g),
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) {
    if (g.phase === 'over') return;
    if (pid === g.psychic && g.phase !== 'reveal') { g.round++; round(room, g); }
    else if (g.phase === 'guess' && guessers(room, g).every((id) => id in g.guesses)) reveal(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'clue' && g.phase === 'clue' && pid === g.psychic) {
      const clue = String(data.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60);
      if (!clue) return;
      g.clue = clue;
      toGuess(room, g);
    } else if (data.type === 'guess' && g.phase === 'guess' && pid !== g.psychic) {
      const v = Math.round(Number(data.value));
      if (!Number.isFinite(v) || v < 0 || v > 100) return;
      g.guesses[pid] = v;
      if (data.lock) { g.locked = g.locked || new Set(); g.locked.add(pid); }
      if (guessers(room, g).every((id) => g.locked?.has(id))) { g.locked = new Set(); reveal(room, g); }
      else room.broadcast();
    }
  },
  view(room, g, pid) {
    const psychic = pid === g.psychic;
    return {
      phase: g.phase, round: g.round, rounds: g.rounds, psychic: g.psychic, scale: g.scale, clue: g.clue, endsAt: g.endsAt,
      target: psychic || g.phase === 'reveal' || g.phase === 'over' ? g.target : null,
      myGuess: g.guesses?.[pid] ?? null, locked: [...(g.locked || [])],
      guesses: g.phase === 'reveal' ? g.guesses : null, gains: g.phase === 'reveal' ? g.gains : null,
      results: g.results || null,
    };
  },
};
