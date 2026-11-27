const { shuffle, standings, optNum } = require('./util');

// Antakshari: sing a song that starts with the given letter (on your call), type its first line here,
// and the others vote whether it counts. The next singer gets the LAST letter of that line.
const JUDGE_MS = 12_000;
const START_LETTERS = 'ABDGHJKMPRST'.split('');
const firstLetter = (s) => (String(s).match(/[a-z]/i) || [''])[0].toUpperCase();
const lastLetter = (s) => { const m = String(s).match(/[a-z](?=[^a-z]*$)/i); return m ? m[0].toUpperCase() : null; };

function nextTurn(room, g) {
  room.clearTimers();
  g.turn++;
  if (g.turn > g.turns) return finish(room, g);
  const ids = g.order.filter((id) => room.player(id)?.connected);
  if (!ids.length) return finish(room, g);
  g.singerIdx = (g.singerIdx + 1) % g.order.length;
  while (!room.player(g.order[g.singerIdx])?.connected) g.singerIdx = (g.singerIdx + 1) % g.order.length;
  g.singer = g.order[g.singerIdx];
  g.phase = 'sing';
  g.line = null;
  g.votes = {};
  g.endsAt = Date.now() + g.singMs;
  room.setTimer(() => {
    room.system(`⏰ ${room.name(g.singer)} couldn’t think of a song with “${g.letter}”!`, 'warn');
    g.history.push({ id: g.singer, letter: g.letter, line: null, ok: false });
    nextTurn(room, g);
    room.broadcast();
  }, g.singMs);
  room.broadcast();
}

function judge(room, g) {
  if (g.phase !== 'judge') return;
  room.clearTimers();
  const v = Object.values(g.votes);
  const no = v.filter((x) => !x).length, yes = v.filter(Boolean).length;
  const ok = no <= yes; // ties and silence go to the singer
  g.history.push({ id: g.singer, letter: g.letter, line: g.line, ok });
  if (ok) {
    room.addScore(g.singer, 10);
    const next = lastLetter(g.line) || g.letter;
    room.system(`🎵 Counts! Next song starts with “${next}”.`, 'good');
    g.letter = next;
  } else {
    room.system(`👎 The group says that doesn’t count. Same letter “${g.letter}” for the next singer.`, 'warn');
  }
  nextTurn(room, g);
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(`🏆 ${g.results[0]?.name} is the Antakshari star! 🎤`, 'good');
  room.broadcast();
}

module.exports = {
  title: 'Antakshari',
  minPlayers: 2,
  create: (room) => ({
    order: shuffle(room.connectedIds()), singerIdx: -1, turn: 0, history: [],
    turns: optNum(room, 'rounds', [10, 20, 30], 20), singMs: optNum(room, 'time', [20, 30, 45], 30) * 1000,
    letter: shuffle(START_LETTERS)[0], phase: 'sing', votes: {},
  }),
  start: (room, g) => { room.system(`🎤 Antakshari shuru! First letter: “${g.letter}”`); nextTurn(room, g); },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) {
    if (g.phase === 'over') return;
    if (pid === g.singer) { g.turn--; nextTurn(room, g); }
    else if (g.phase === 'judge' && room.connectedIds().filter((id) => id !== g.singer).every((id) => id in g.votes)) judge(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'sing' && g.phase === 'sing' && pid === g.singer) {
      const line = String(data.line || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 120);
      if (line.length < 3) return;
      if (firstLetter(line) !== g.letter) {
        room.system(`Your song must start with “${g.letter}”!`, 'warn', [pid]);
        return;
      }
      room.clearTimers();
      g.line = line;
      g.phase = 'judge';
      g.votes = {};
      g.endsAt = Date.now() + JUDGE_MS;
      room.system(`🎤 ${room.name(pid)}: “${line}”`);
      room.setTimer(() => judge(room, g), JUDGE_MS);
      room.broadcast();
    } else if (data.type === 'vote' && g.phase === 'judge' && pid !== g.singer) {
      g.votes[pid] = !!data.ok;
      if (room.connectedIds().filter((id) => id !== g.singer).every((id) => id in g.votes)) judge(room, g);
      else room.broadcast();
    } else if (data.type === 'pass' && g.phase === 'sing' && pid === g.singer) {
      g.history.push({ id: g.singer, letter: g.letter, line: null, ok: false });
      room.system(`🙈 ${room.name(pid)} passed on “${g.letter}”.`);
      nextTurn(room, g);
      room.broadcast();
    }
  },
  view: (room, g, pid) => ({
    phase: g.phase,
    turn: Math.min(g.turn, g.turns),
    turns: g.turns,
    singer: g.singer,
    letter: g.letter,
    line: g.line,
    endsAt: g.endsAt,
    myVote: g.votes?.[pid] ?? null,
    voted: Object.keys(g.votes || {}),
    history: g.history.slice(-6),
    results: g.results || null,
  }),
};
