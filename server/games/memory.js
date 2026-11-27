const { EMOJI } = require('./content');
const { shuffle } = require('./util');
const { makeTurns } = require('./turns');

// Memory Match: flip two cards per turn. Find a pair to score and go again.
const TURN_MS = 20_000;
const PEEK_MS = 1_300;
const TITLE = 'Memory Match';

const turns = makeTurns({
  turnMs: TURN_MS,
  onTimeout(room, g) {
    g.flipped = [];
    turns.advance(room, g);
    room.broadcast();
  },
});

module.exports = {
  title: TITLE,
  minPlayers: 2,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 8);
    const pairs = seats.length > 4 ? 15 : 12;
    const faces = shuffle(EMOJI).slice(0, pairs);
    return { seats, turn: 0, phase: 'play', cards: shuffle([...faces, ...faces]), matched: Array(pairs * 2).fill(null), flipped: [], locked: false };
  },
  start: (room, g) => turns.startTimer(room, g),
  leave(room, g, pid) {
    if (g.phase !== 'play') return;
    if (turns.current(g) === pid) { g.flipped = []; g.locked = false; }
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (data.type !== 'flip' || g.phase !== 'play' || g.locked || turns.current(g) !== pid) return;
    const i = Number(data.index);
    if (!Number.isInteger(i) || i < 0 || i >= g.cards.length || g.matched[i] || g.flipped.includes(i)) return;
    g.flipped.push(i);
    if (g.flipped.length === 2) {
      const [a, b] = g.flipped;
      if (g.cards[a] === g.cards[b]) {
        g.matched[a] = g.matched[b] = pid;
        g.flipped = [];
        room.addScore(pid, 1);
        if (g.matched.every(Boolean)) turns.finish(room, g, TITLE);
        else turns.startTimer(room, g); // found a pair: go again
      } else {
        // Show both cards briefly, then hand the turn over.
        g.locked = true;
        room.clearTimers();
        room.setTimer(() => {
          g.locked = false;
          g.flipped = [];
          turns.advance(room, g);
          room.broadcast();
        }, PEEK_MS);
      }
    }
    room.broadcast();
  },
  view: (room, g) => ({
    seats: g.seats,
    turn: g.turn,
    phase: g.phase,
    cards: g.cards.map((face, i) => (g.matched[i] || g.flipped.includes(i) ? face : null)),
    matched: g.matched,
    flipped: g.flipped,
    endsAt: g.endsAt,
    results: g.results || null,
  }),
};
