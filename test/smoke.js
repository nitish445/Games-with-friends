// End-to-end smoke test: starts the server and plays every game with three socket clients.
const assert = require('assert');
const { io: connect } = require('socket.io-client');
const { server } = require('../server');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function client(url, name) {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  const c = { s, name, pid: `test${name}${Math.random().toString(36).slice(2, 8)}`, state: null, chats: [] };
  s.on('room:state', (st) => { c.state = st; });
  s.on('chat', (m) => c.chats.push(m));
  c.emit = (ev, data) => new Promise((r) => s.emit(ev, data, r));
  c.act = (data) => s.emit('game:action', data);
  return c;
}

async function until(fn, label, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await wait(20); }
  throw new Error(`Timed out waiting for: ${label}`);
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  const [a, b, c] = ['Ann', 'Bob', 'Cat'].map((n) => client(url, n));
  await Promise.all([a, b, c].map((x) => new Promise((r) => x.s.on('connect', r))));

  const { code } = await a.emit('room:create', { name: a.name, pid: a.pid });
  assert.match(code, /^[A-Z0-9]{4}$/);
  assert.deepStrictEqual(await b.emit('room:join', { code, name: b.name, pid: b.pid }), { code });
  await c.emit('room:join', { code, name: c.name, pid: c.pid });
  assert.ok((await b.emit('room:join', { code: 'ZZZZ', name: 'x', pid: b.pid + 'x' })).error);
  await until(() => a.state?.players.length === 3, 'three players');
  assert.strictEqual(a.state.hostId, a.pid);
  assert.ok((await b.emit('game:start', 'rps')).error, 'non-host cannot start');
  const byPid = (pid) => [a, b, c].find((x) => x.pid === pid);

  // --- Tic-Tac-Toe
  await a.emit('game:start', 'tictactoe');
  await until(() => a.state.game?.seats, 'ttt state');
  let [x, o] = a.state.game.seats.map(byPid);
  for (const [p, cell] of [[x, 0], [o, 3], [x, 1], [o, 4], [x, 2]]) {
    p.act({ type: 'move', cell });
    await wait(30);
  }
  await until(() => a.state.game.result?.winner === x.pid, 'ttt winner');
  assert.deepStrictEqual(a.state.game.result.line, [0, 1, 2]);
  x.act({ type: 'next' });
  await until(() => a.state.game.roundNo === 2, 'ttt next round');
  assert.ok(a.state.game.seats.includes(x.pid) && a.state.game.seats.includes(c.pid), 'winner stays on, loser rotates out');

  // --- Connect Four
  await a.emit('game:start', 'connect4');
  await until(() => a.state.gameType === 'connect4', 'c4 state');
  [x, o] = a.state.game.seats.map(byPid);
  for (const [p, col] of [[x, 0], [o, 1], [x, 0], [o, 1], [x, 0], [o, 1], [x, 0]]) { p.act({ type: 'move', col }); await wait(30); }
  await until(() => a.state.game.result?.winner === x.pid, 'c4 vertical win');

  // --- RPS
  await a.emit('game:start', 'rps');
  await until(() => a.state.game?.phase === 'pick', 'rps pick');
  a.act({ type: 'pick', choice: 'rock' }); b.act({ type: 'pick', choice: 'scissors' }); c.act({ type: 'pick', choice: 'scissors' });
  await until(() => a.state.game.phase === 'result', 'rps result');
  assert.strictEqual(a.state.game.gains[a.pid], 2);
  assert.strictEqual(a.state.players.find((p) => p.id === a.pid).score, 2);

  const start = async (type) => {
    await a.emit('game:start', type);
    await until(() => [a, b, c].every((p) => p.state.gameType === type && p.state.game), `${type} started`);
  };
  const score = (p) => a.state.players.find((x) => x.id === p.pid).score;

  // --- Trivia
  await start('trivia');
  assert.strictEqual(a.state.game.options.length, 4);
  assert.strictEqual(a.state.game.correct, null, 'answer hidden while asking');
  [a, b, c].forEach((p, i) => p.act({ type: 'answer', choice: i }));
  await until(() => a.state.game.phase === 'reveal', 'trivia reveal');
  const right = [a, b, c][a.state.game.correct];
  if (right) assert.ok(score(right) >= 500, 'correct answer scores');

  // --- Most Likely To
  await start('mostlikely');
  a.act({ type: 'vote', target: c.pid }); b.act({ type: 'vote', target: c.pid }); c.act({ type: 'vote', target: a.pid });
  await until(() => a.state.game.phase === 'result', 'mostlikely result');
  assert.deepStrictEqual(a.state.game.winners, [c.pid]);
  assert.strictEqual(score(a), 1); assert.strictEqual(score(c), 0);

  // --- Typing Race
  await start('typing');
  await until(() => a.state.game.phase === 'race', 'typing race begins', 6000);
  const text = a.state.game.text;
  b.act({ type: 'progress', n: 5 });
  await until(() => a.state.game.progress[b.pid] === 5, 'typing progress');
  a.act({ type: 'finish', text: text + 'x' }); // wrong text is ignored
  await wait(100);
  assert.strictEqual(a.state.game.finished.length, 0);
  await wait(4000); // keep the WPM humanly plausible
  b.act({ type: 'finish', text });
  await until(() => a.state.game.finished.length === 1, 'typing finish');
  assert.strictEqual(a.state.game.finished[0].id, b.pid);
  assert.strictEqual(score(b), 100);

  // --- Reflex
  await start('reflex');
  a.act({ type: 'click' }); // too early
  await until(() => a.state.game.clicks[a.pid]?.early, 'early click recorded');
  await until(() => a.state.game.phase === 'go', 'reflex go', 7000);
  await wait(250);
  const goId = a.state.game.goId;
  b.act({ type: 'click', ms: 180, goId }); c.act({ type: 'click', ms: 230, goId });
  await until(() => a.state.game.phase === 'result', 'reflex result');
  assert.strictEqual(score(b), 5); assert.strictEqual(score(c), 3); assert.strictEqual(score(a), 0);

  // --- Dots & Boxes
  await start('dots');
  const cur = () => byPid(a.state.game.seats[a.state.game.turn]);
  for (const id of ['h0-0', 'v0-0', 'h1-0']) { const p = cur(); p.act({ type: 'line', id }); await until(() => a.state.game.lines[id], id); }
  const closer = cur();
  closer.act({ type: 'line', id: 'v0-1' });
  await until(() => a.state.game.boxes[0] === closer.pid, 'box claimed');
  assert.strictEqual(cur(), closer, 'closing a box gives another turn');
  assert.strictEqual(score(closer), 1);

  // --- Memory Match
  await start('memory');
  const m = a.state.game;
  assert.ok(m.cards.every((x) => x === null), 'cards start face down');
  const first = byPid(m.seats[m.turn]);
  first.act({ type: 'flip', index: 0 });
  await until(() => a.state.game.cards[0] !== null, 'card flipped');
  first.act({ type: 'flip', index: 1 });
  await until(() => a.state.game.flipped.length === 0 && (a.state.game.matched[0] || a.state.game.seats[a.state.game.turn] !== first.pid), 'pair resolved', 3000);

  // --- Imposter
  await a.emit('game:start', 'imposter');
  await until(() => [a, b, c].every((p) => p.state.gameType === 'imposter' && p.state.game?.phase === 'clue'), 'imposter clue');
  const views = [a, b, c].map((p) => p.state.game);
  assert.strictEqual(views.filter((v) => v.isImposter).length, 1, 'exactly one imposter');
  assert.ok(views.filter((v) => !v.isImposter).every((v) => v.word), 'crew sees the word');
  assert.ok(views.find((v) => v.isImposter).word === null, 'imposter does not see the word');
  for (let i = 0; i < 6; i++) {
    const cur = byPid(a.state.game.current);
    cur.act({ type: 'clue', text: `clue${i}` });
    await until(() => a.state.game.clues.length === i + 1, `clue ${i}`);
  }
  await until(() => a.state.game.phase === 'vote', 'vote phase');
  const imp = [a, b, c].find((p) => p.state.game.isImposter);
  const crew = [a, b, c].filter((p) => p !== imp);
  crew.forEach((p) => p.act({ type: 'vote', target: imp.pid }));
  imp.act({ type: 'vote', target: crew[0].pid });
  await until(() => a.state.game.phase === 'guess', 'imposter caught');
  imp.act({ type: 'guess', text: 'definitely wrong' });
  await until(() => a.state.game.phase === 'over', 'imposter over');
  assert.strictEqual(a.state.game.imposterWins, false);

  // --- Scribble
  await a.emit('game:start', 'scribble');
  await until(() => [a, b, c].every((p) => p.state.game?.phase === 'choosing'), 'scribble choosing');
  const drawer = byPid(a.state.game.drawer);
  assert.strictEqual(drawer.state.game.choices.length, 3);
  assert.strictEqual(a.state.game.choices === null || drawer === a, true, 'only drawer sees choices');
  drawer.act({ type: 'choose', index: 0 });
  await until(() => drawer.state.game.phase === 'drawing', 'drawing');
  const word = drawer.state.game.word;
  const guessers = [a, b, c].filter((p) => p !== drawer);
  assert.notStrictEqual(guessers[0].state.game.word, word, 'guessers see masked word');
  let gotSeg = false;
  guessers[0].s.on('draw', (op) => { if (op.type === 'seg') gotSeg = true; });
  drawer.act({ type: 'seg', x0: 0.1, y0: 0.1, x1: 0.5, y1: 0.5, c: '#ff0000', s: 5, id: 1 });
  await until(() => gotSeg, 'stroke relayed');
  guessers[0].s.emit('chat', word.toUpperCase());
  await until(() => guessers[0].state.game.knows, 'first guess correct');
  guessers[1].s.emit('chat', word);
  await until(() => a.state.game.phase === 'reveal', 'turn ends when everyone guessed');
  assert.ok(guessers[0].state.players.find((p) => p.id === guessers[0].pid).score > 0);

  // --- Reconnect keeps seat and score, host transfer on leave
  const scoreBefore = b.state.players.find((p) => p.id === b.pid).score;
  b.s.disconnect();
  await until(() => a.state.players.find((p) => p.id === b.pid)?.connected === false, 'b disconnected');
  const b2 = client(url, 'Bob');
  b2.pid = b.pid;
  await new Promise((r) => b2.s.on('connect', r));
  await b2.emit('room:join', { code, name: 'Bob', pid: b.pid });
  await until(() => b2.state?.players.find((p) => p.id === b.pid)?.connected, 'b reconnected');
  assert.strictEqual(b2.state.players.find((p) => p.id === b.pid).score, scoreBefore);
  a.s.emit('room:leave');
  await until(() => b2.state.hostId !== a.pid && b2.state.players.length === 2, 'host transferred');

  console.log('✅ All smoke tests passed');
  [a, b2, c].forEach((p) => p.s.disconnect());
  server.close();
  process.exit(0);
})().catch((e) => { console.error('❌', e); process.exit(1); });
