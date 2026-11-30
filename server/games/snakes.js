const { shuffle } = require('./util');
const { makeTurns } = require('./turns');

// Snakes & Ladders for 2–6. Roll a 6 to roll again. Land exactly on 100 to win (overshoot bounces back).
const SNAKES = { 98: 79, 95: 75, 93: 73, 87: 36, 64: 60, 62: 19, 56: 53, 49: 11, 47: 26, 16: 6 };
const LADDERS = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
const TURN_MS = 15_000;
const TITLE = 'Snakes & Ladders';

const turns = makeTurns({ turnMs: TURN_MS, onTimeout: (room, g) => { roll(room, g, turns.current(g)); room.broadcast(); } });

function roll(room, g, pid) {
  const value = 1 + Math.floor(Math.random() * 6);
  const from = g.pos[pid];
  let to = from + value;
  if (to > 100) to = 100 - (to - 100); // bounce back
  let via = null, landed = to;
  if (SNAKES[to]) { via = 'snake'; to = SNAKES[to]; }
  else if (LADDERS[to]) { via = 'ladder'; to = LADDERS[to]; }
  g.pos[pid] = to;
  g.rollId++;
  g.last = { id: pid, value, from, landed, to, via, rollId: g.rollId };
  if (via === 'snake') room.system(`🐍 ${room.name(pid)} got bitten! ${landed} → ${to}`, 'warn');
  if (via === 'ladder') room.system(`🪜 ${room.name(pid)} climbed a ladder! ${landed} → ${to}`, 'good');
  if (to === 100) {
    room.clearTimers();
    g.phase = 'over';
    g.seats.forEach((id) => room.addScore(id, g.pos[id]));
    room.addScore(pid, 50);
    room.system(`🏆 ${room.name(pid)} reached 100 and wins!`, 'good');
    g.results = [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
    return;
  }
  if (value === 6) { room.system(`🎲 ${room.name(pid)} rolled a 6, roll again!`); turns.startTimer(room, g); }
  else turns.advance(room, g);
}

module.exports = {
  title: TITLE,
  minPlayers: 2,
  board: { SNAKES, LADDERS },
  create: (room) => {
    const seats = shuffle(room.connectedIds()).slice(0, 6);
    return { seats, turn: 0, phase: 'play', pos: Object.fromEntries(seats.map((id) => [id, 0])), last: null, rollId: 0 };
  },
  start: (room, g) => turns.startTimer(room, g),
  bots: true,
  maxBots: 5,
  botAct(room, g) {
    if (g.phase === 'play' && room.isBot(turns.current(g))) module.exports.action(room, g, turns.current(g), { type: 'roll' });
  },
  leave(room, g, pid) {
    if (g.phase !== 'play') return;
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (data.type !== 'roll' || g.phase !== 'play' || turns.current(g) !== pid) return;
    roll(room, g, pid);
    room.broadcast();
  },
  view: (room, g) => ({
    phase: g.phase, seats: g.seats, turn: g.turn, pos: g.pos, last: g.last, endsAt: g.endsAt,
    snakes: SNAKES, ladders: LADDERS, results: g.results || null,
  }),
};
