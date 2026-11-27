const { shuffle, standings, optNum } = require('./util');

// Word Chain: say a word that starts with the last letter of the previous word, before time runs out.
// No dictionary: after each word the others have a few seconds to tap ❌ if it's not a real word
// (so Hindi/Hinglish words work too). Out of time or voted down = lose a life. Last one standing wins.
const CHECK_MS = 4_000;
const MIN_MS = 6_000;
const START_LETTERS = 'ABCDEFGHILMNOPRST'.split('');

const alive = (room, g) => g.order.filter((id) => g.lives[id] > 0 && room.player(id)?.connected);

function nextTurn(room, g, advance = true) {
  room.clearTimers();
  const ids = alive(room, g);
  if (ids.length <= 1 && g.order.length > 1) return finish(room, g, ids[0]);
  if (!ids.length) return finish(room, g, null);
  if (advance) {
    let i = g.order.indexOf(g.current);
    do { i = (i + 1) % g.order.length; } while (!ids.includes(g.order[i]));
    if (i <= g.order.indexOf(g.current)) g.lap++; // a full lap: the clock gets faster
    g.current = g.order[i];
  }
  g.phase = 'type';
  g.pending = null;
  g.objections = new Set();
  g.turnMs = Math.max(MIN_MS, g.baseMs - g.lap * 1000);
  g.endsAt = Date.now() + g.turnMs;
  room.setTimer(() => {
    loseLife(room, g, g.current, `⏰ ${room.name(g.current)} ran out of time`);
    nextTurn(room, g);
    room.broadcast();
  }, g.turnMs);
  room.broadcast();
}

function loseLife(room, g, pid, why) {
  g.lives[pid] = Math.max(0, g.lives[pid] - 1);
  room.system(`${why}${g.lives[pid] ? ` (${g.lives[pid]} ❤️ left)` : ' and is OUT! 💀'}`, 'warn');
}

function accept(room, g) {
  if (g.phase !== 'check') return;
  room.clearTimers();
  const others = alive(room, g).filter((id) => id !== g.current);
  const word = g.pending;
  if (others.length && g.objections.size >= Math.ceil(others.length / 2)) {
    loseLife(room, g, g.current, `❌ “${word}” was voted not a word. ${room.name(g.current)} loses a life`);
    nextTurn(room, g);
    return;
  }
  g.used.add(word);
  g.chain.push({ id: g.current, word });
  if (g.chain.length > 30) g.chain.shift();
  g.letter = word.slice(-1).toUpperCase();
  room.addScore(g.current, word.length);
  nextTurn(room, g);
}

function finish(room, g, winner) {
  room.clearTimers();
  g.phase = 'over';
  if (winner) room.addScore(winner, 25);
  g.results = standings(room);
  room.system(winner ? `🏆 ${room.name(winner)} is the last one standing!` : 'Game over!', 'good');
  room.broadcast();
}

module.exports = {
  title: 'Word Chain',
  minPlayers: 2,
  create(room) {
    const order = shuffle(room.connectedIds());
    const lives = optNum(room, 'lives', [1, 2, 3], 3);
    return {
      order, current: order[order.length - 1], lap: -1, used: new Set(), chain: [], phase: 'type',
      letter: shuffle(START_LETTERS)[0], lives: Object.fromEntries(order.map((id) => [id, lives])), maxLives: lives,
      baseMs: optNum(room, 'time', [10, 15, 20], 15) * 1000, objections: new Set(),
    };
  },
  start: (room, g) => nextTurn(room, g),
  join(room, g, pid) { if (!g.order.includes(pid)) { g.order.push(pid); g.lives[pid] = g.maxLives; } },
  leave(room, g, pid) {
    if (g.phase === 'over') return;
    g.lives[pid] = 0;
    if (pid === g.current) nextTurn(room, g);
    else if (alive(room, g).length <= 1) finish(room, g, alive(room, g)[0]);
  },
  action(room, g, pid, data) {
    if (data.type === 'word' && g.phase === 'type' && pid === g.current) {
      const word = String(data.word || '').toLowerCase().trim();
      const bad = !/^[a-z]{2,24}$/.test(word) ? 'Letters only, at least 2.'
        : word[0].toUpperCase() !== g.letter ? `It must start with “${g.letter}”.`
        : g.used.has(word) ? `“${word}” was already used!` : null;
      if (bad) return room.system(bad, 'warn', [pid]);
      room.clearTimers();
      g.pending = word;
      g.phase = 'check';
      g.objections = new Set();
      g.endsAt = Date.now() + CHECK_MS;
      room.setTimer(() => accept(room, g), CHECK_MS);
      room.broadcast();
    } else if (data.type === 'object' && g.phase === 'check' && pid !== g.current && g.lives[pid] > 0) {
      g.objections.add(pid);
      const others = alive(room, g).filter((id) => id !== g.current);
      if (g.objections.size >= Math.ceil(others.length / 2)) accept(room, g);
      else room.broadcast();
    } else if (data.type === 'ok' && g.phase === 'check' && pid !== g.current) {
      // Everyone happy? Move on without waiting.
      g.oks = g.oks?.word === g.pending ? g.oks : { word: g.pending, set: new Set() };
      g.oks.set.add(pid);
      const others = alive(room, g).filter((id) => id !== g.current);
      if (others.every((id) => g.oks.set.has(id))) accept(room, g);
    }
  },
  view: (room, g, pid) => ({
    phase: g.phase,
    order: g.order,
    current: g.current,
    letter: g.letter,
    pending: g.pending,
    objected: g.objections?.has(pid) || false,
    lives: g.lives,
    maxLives: g.maxLives,
    chain: g.chain.slice(-12),
    turnMs: g.turnMs,
    endsAt: g.endsAt,
    results: g.results || null,
  }),
};
