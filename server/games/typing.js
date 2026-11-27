const { TYPING } = require('./content');
const { shuffle, standings, optNum } = require('./util');

// Race to type the sentence exactly. Placing earns points; everyone sees live progress.
const COUNTDOWN_MS = 3_500;
const RACE_MS = 60_000;
const RESULT_MS = 6_000;
const PLACE_POINTS = [100, 75, 55, 40, 30, 25, 20, 15];

function startRound(room, g) {
  room.clearTimers();
  g.text = g.texts[g.round - 1];
  g.progress = {};
  g.finished = [];
  g.phase = 'countdown';
  g.startAt = Date.now() + COUNTDOWN_MS;
  g.endsAt = g.startAt;
  room.setTimer(() => {
    g.phase = 'race';
    g.endsAt = g.startAt + RACE_MS;
    room.broadcast();
  }, COUNTDOWN_MS);
  room.setTimer(() => endRound(room, g), COUNTDOWN_MS + RACE_MS);
  room.broadcast();
}

function endRound(room, g) {
  if (g.phase !== 'race') return;
  room.clearTimers();
  g.phase = 'result';
  g.endsAt = Date.now() + RESULT_MS;
  room.setTimer(() => {
    if (g.round >= g.rounds) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} wins the Typing Race!`, 'good');
      room.broadcast();
    } else {
      g.round++;
      startRound(room, g);
    }
  }, RESULT_MS);
  room.broadcast();
}

module.exports = {
  title: 'Typing Race',
  minPlayers: 1,
  create: (room) => {
    const rounds = optNum(room, 'rounds', [1, 3, 5], 3);
    return { round: 1, rounds, texts: shuffle(TYPING).slice(0, rounds), progress: {}, finished: [] };
  },
  start: (room, g) => startRound(room, g),
  leave(room, g) {
    if (g.phase === 'race' && room.connectedIds().every((id) => g.finished.some((f) => f.id === id))) endRound(room, g);
  },
  action(room, g, pid, data) {
    if (g.phase !== 'race' || g.finished.some((f) => f.id === pid)) return;
    if (data.type === 'progress') {
      const n = Math.min(g.text.length, Math.max(0, Math.floor(Number(data.n) || 0)));
      if (n > (g.progress[pid] || 0)) { g.progress[pid] = n; room.broadcast(); }
    } else if (data.type === 'finish') {
      if (data.text !== g.text) return;
      const ms = Date.now() - g.startAt;
      const wpm = Math.round((g.text.length / 5) / (ms / 60_000));
      if (wpm > 250) return; // not humanly possible: ignore
      const place = g.finished.length + 1;
      const pts = PLACE_POINTS[place - 1] ?? 10;
      g.finished.push({ id: pid, wpm, place, pts });
      g.progress[pid] = g.text.length;
      room.addScore(pid, pts);
      if (room.connectedIds().every((id) => g.finished.some((f) => f.id === id))) endRound(room, g);
      else room.broadcast();
    }
  },
  view: (room, g) => ({
    phase: g.phase,
    round: g.round,
    rounds: g.rounds,
    text: g.text,
    startAt: g.startAt,
    endsAt: g.endsAt,
    progress: g.progress,
    finished: g.finished,
    results: g.results || null,
  }),
};
