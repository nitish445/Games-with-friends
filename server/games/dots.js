const { shuffle } = require('./util');
const { makeTurns } = require('./turns');

// Dots & Boxes for 2–4 players. Complete a box to score a point and take another turn.
const N = 5; // boxes per side
const TURN_MS = 30_000;
const TITLE = 'Dots & Boxes';

const allLines = () => {
  const out = [];
  for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) out.push(`h${r}-${c}`);
  for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) out.push(`v${r}-${c}`);
  return out;
};
const LINES = new Set(allLines());

function boxDone(lines, r, c) {
  return r >= 0 && r < N && c >= 0 && c < N
    && lines[`h${r}-${c}`] && lines[`h${r + 1}-${c}`] && lines[`v${r}-${c}`] && lines[`v${r}-${c + 1}`];
}

function play(room, g, pid, id) {
  g.lines[id] = pid;
  g.last = id;
  const [, kind, a, b] = id.match(/^([hv])(\d+)-(\d+)$/);
  const r = Number(a), c = Number(b);
  const touching = kind === 'h' ? [[r - 1, c], [r, c]] : [[r, c - 1], [r, c]];
  let scored = 0;
  for (const [br, bc] of touching) {
    if (boxDone(g.lines, br, bc) && !g.boxes[br * N + bc]) { g.boxes[br * N + bc] = pid; scored++; }
  }
  if (scored) room.addScore(pid, scored);
  if (g.boxes.every(Boolean)) turns.finish(room, g, TITLE);
  else if (scored) turns.startTimer(room, g); // same player goes again
  else turns.advance(room, g);
}

// On timeout, play a random line so the game keeps moving.
const turns = makeTurns({
  turnMs: TURN_MS,
  onTimeout(room, g) {
    const free = [...LINES].filter((l) => !g.lines[l]);
    room.system(`⏰ ${room.name(turns.current(g))} ran out of time, so a random line was drawn.`);
    play(room, g, turns.current(g), shuffle(free)[0]);
    room.broadcast();
  },
});

module.exports = {
  title: TITLE,
  minPlayers: 2,
  create: (room) => ({
    n: N, seats: shuffle(room.connectedIds()).slice(0, 4), turn: 0, phase: 'play',
    lines: {}, boxes: Array(N * N).fill(null), last: null,
  }),
  start: (room, g) => turns.startTimer(room, g),
  leave(room, g, pid) {
    if (g.phase !== 'play') return;
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (data.type !== 'line' || g.phase !== 'play' || turns.current(g) !== pid) return;
    if (!LINES.has(data.id) || g.lines[data.id]) return;
    play(room, g, pid, data.id);
    room.broadcast();
  },
  view: (room, g) => ({
    n: g.n, seats: g.seats, turn: g.turn, phase: g.phase, lines: g.lines, boxes: g.boxes,
    last: g.last, endsAt: g.endsAt, results: g.results || null,
  }),
};
