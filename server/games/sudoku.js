const { shuffle, standings, optChoice } = require('./util');

// Sudoku Race: everyone gets the same puzzle (with exactly one solution). Fill your own copy; the server checks
// every number. A wrong number counts as a mistake. Finishing order scores 10 / 7 / 5 / 3, minus 1 per mistake.
// When time runs out, unfinished players get points for how much they filled in.
const LEVELS = { easy: { clues: 40, mins: 10 }, medium: { clues: 32, mins: 15 }, hard: { clues: 27, mins: 20 } };
const FINISH_PTS = [10, 7, 5, 3];

const box = (i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);
const PEERS = [...Array(81).keys()].map((i) => [...Array(81).keys()].filter((j) => j !== i
  && (Math.floor(j / 9) === Math.floor(i / 9) || j % 9 === i % 9 || box(j) === box(i))));

function candidates(g, i) {
  let used = 0;
  for (const j of PEERS[i]) if (g[j]) used |= 1 << g[j];
  const out = [];
  for (let v = 1; v <= 9; v++) if (!(used & (1 << v))) out.push(v);
  return out;
}

// Count solutions up to `limit` (most-constrained cell first, so it stays fast).
function countSolutions(g, limit = 2) {
  let best = -1, bestC = null;
  for (let i = 0; i < 81; i++) {
    if (g[i]) continue;
    const c = candidates(g, i);
    if (!c.length) return 0;
    if (!bestC || c.length < bestC.length) { best = i; bestC = c; if (c.length === 1) break; }
  }
  if (best < 0) return 1;
  let n = 0;
  for (const v of bestC) {
    g[best] = v;
    n += countSolutions(g, limit - n);
    g[best] = 0;
    if (n >= limit) break;
  }
  return n;
}

function fill(g) {
  const i = g.indexOf(0);
  if (i < 0) return true;
  for (const v of shuffle(candidates(g, i))) { g[i] = v; if (fill(g)) return true; }
  g[i] = 0;
  return false;
}

function generate(clues) {
  const solution = Array(81).fill(0);
  fill(solution);
  const puzzle = solution.slice();
  let filled = 81;
  // Remove cells in symmetric pairs while the puzzle keeps a single solution.
  for (const i of shuffle([...Array(41).keys()])) {
    if (filled <= clues) break;
    const pair = [...new Set([i, 80 - i])];
    const saved = pair.map((k) => puzzle[k]);
    pair.forEach((k) => { puzzle[k] = 0; });
    if (countSolutions(puzzle.slice()) !== 1) pair.forEach((k, n) => { puzzle[k] = saved[n]; });
    else filled -= pair.length;
  }
  return { puzzle, solution };
}

function finish(room, g) {
  if (g.phase !== 'play') return;
  room.clearTimers();
  g.phase = 'over';
  const blanks = g.puzzle.filter((v) => !v).length;
  for (const id of g.order) {
    const p = g.players[id];
    if (p.finished) continue;
    const pct = blanks ? p.correct / blanks : 0;
    p.pts = Math.floor(pct * 5);
    if (p.pts) room.addScore(id, p.pts);
  }
  g.results = standings(room);
  room.system(g.finishers.length ? `🏆 ${room.name(g.finishers[0])} solved it first!` : '⏰ Time’s up! Nobody finished.', 'good');
  room.broadcast();
}

module.exports = {
  title: 'Sudoku Race',
  minPlayers: 1,
  generate, countSolutions,
  create(room) {
    const level = optChoice(room, 'level', Object.keys(LEVELS), 'easy');
    const { puzzle, solution } = generate(LEVELS[level].clues);
    const g = { level, puzzle, solution, order: room.connectedIds(), players: {}, finishers: [], phase: 'play' };
    g.order.forEach((id) => { g.players[id] = { grid: puzzle.slice(), mistakes: 0, correct: 0, finished: false }; });
    return g;
  },
  start(room, g) {
    const ms = LEVELS[g.level].mins * 60_000;
    g.endsAt = Date.now() + ms;
    room.setTimer(() => finish(room, g), ms);
    room.system(`🔢 ${g.level[0].toUpperCase() + g.level.slice(1)} Sudoku! First to solve it wins.`);
    room.broadcast();
  },
  join(room, g, pid) {
    if (!g.players[pid]) { g.order.push(pid); g.players[pid] = { grid: g.puzzle.slice(), mistakes: 0, correct: 0, finished: false }; }
  },
  leave(room, g) {
    if (g.phase === 'play' && g.order.filter((id) => room.player(id)?.connected).every((id) => g.players[id].finished)) finish(room, g);
  },
  action(room, g, pid, data) {
    const p = g.players[pid];
    if (data.type !== 'set' || g.phase !== 'play' || !p || p.finished) return;
    const i = Number(data.i), v = Number(data.v);
    if (!Number.isInteger(i) || i < 0 || i > 80 || g.puzzle[i] || !Number.isInteger(v) || v < 1 || v > 9) return;
    if (p.grid[i] === v) return;
    if (g.solution[i] !== v) {
      p.mistakes++;
      p.lastWrong = { i, v, at: Date.now() };
      return room.broadcast();
    }
    p.grid[i] = v;
    p.correct++;
    if (p.grid.every((x, k) => x === g.solution[k])) {
      p.finished = true;
      p.pts = Math.max(1, (FINISH_PTS[g.finishers.length] ?? 2) - p.mistakes);
      g.finishers.push(pid);
      room.addScore(pid, p.pts);
      room.system(`🎉 ${room.name(pid)} solved it! (#${g.finishers.length}, +${p.pts})`, 'good');
      if (g.order.filter((id) => room.player(id)?.connected).every((id) => g.players[id].finished)) return finish(room, g);
    }
    room.broadcast();
  },
  view(room, g, pid) {
    const p = g.players[pid];
    const blanks = g.puzzle.filter((v) => !v).length;
    return {
      phase: g.phase, level: g.level, puzzle: g.puzzle, endsAt: g.endsAt,
      grid: p?.grid || g.puzzle, mistakes: p?.mistakes || 0, lastWrong: p?.lastWrong || null, finished: !!p?.finished,
      solution: g.phase === 'over' || p?.finished ? g.solution : null,
      progress: Object.fromEntries(g.order.map((id) => [id, {
        pct: blanks ? Math.round((g.players[id].correct / blanks) * 100) : 100, mistakes: g.players[id].mistakes,
        place: g.finishers.indexOf(id) + 1 || null, pts: g.players[id].pts ?? null,
      }])),
      results: g.results || null,
    };
  },
};
