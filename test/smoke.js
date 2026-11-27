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
  if (process.env.TRACE) console.log(new Date().toISOString().slice(14, 23), 'waiting:', label);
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

  // --- Dumb Charades
  await start('charades');
  const actorC = byPid(a.state.game.actor);
  assert.strictEqual(actorC.state.game.choices.length, 3, 'actor gets 3 choices');
  actorC.act({ type: 'choose', index: 1 });
  await until(() => actorC.state.game.phase === 'act', 'acting');
  const movie = actorC.state.game.title;
  const watchers = [a, b, c].filter((p) => p !== actorC);
  assert.notStrictEqual(watchers[0].state.game.title, movie, 'guessers see a masked title');
  actorC.act({ type: 'hint', kind: 'word', n: 1 });
  await until(() => watchers[0].state.game.hints.length === 1, 'hint shown');
  assert.match(watchers[0].state.game.hints[0].label, /Word 1/);
  watchers[0].s.emit('chat', `The ${movie.toUpperCase()}!`);
  await until(() => watchers[0].state.game.knows, 'charades guess (ignores "the", case and punctuation)');
  watchers[1].s.emit('chat', movie);
  await until(() => a.state.game.phase === 'reveal', 'charades reveal when everyone guessed');

  // --- Never Have I Ever
  await start('neverhave');
  a.act({ type: 'answer', have: true }); b.act({ type: 'answer', have: false });
  await wait(100);
  assert.strictEqual(a.state.game.answers, null, 'answers stay secret until all answer');
  c.act({ type: 'answer', have: true });
  await until(() => a.state.game.phase === 'reveal', 'never reveal');
  assert.strictEqual(a.state.game.answers[b.pid], false);
  assert.strictEqual(score(a), 1); assert.strictEqual(score(b), 0);

  // --- Truth or Dare
  await start('truthdare');
  const spinner = byPid(a.state.game.spinner);
  spinner.act({ type: 'spin' });
  await until(() => a.state.game.phase === 'choose', 'bottle stopped', 6000);
  const target = byPid(a.state.game.target);
  assert.notStrictEqual(target, spinner, 'bottle never picks the spinner');
  target.act({ type: 'choose', kind: 'dare' });
  await until(() => a.state.game.phase === 'task' && a.state.game.prompt, 'dare shown');
  target.act({ type: 'done' });
  await until(() => a.state.game.phase === 'spin' && a.state.game.spinner === target.pid, 'target spins next');
  assert.strictEqual(score(target), 1);

  // --- Snakes & Ladders
  await start('snakes');
  for (let i = 0; i < 25 && a.state.game.phase === 'play'; i++) {
    const g = a.state.game, before = g.last?.rollId ?? 0;
    byPid(g.seats[g.turn]).act({ type: 'roll' });
    await until(() => (a.state.game.last?.rollId ?? 0) > before, 'roll');
  }
  assert.ok(Object.values(a.state.game.pos).every((n) => n >= 0 && n <= 100), 'positions on the board');
  assert.ok(Object.values(a.state.game.pos).some((n) => n > 0), 'pieces moved');

  // --- Color Clash
  await start('colorclash');
  const handTotal = () => Object.values(a.state.game.counts).reduce((x, y) => x + y, 0);
  assert.strictEqual(handTotal(), 21, '7 cards each');
  let moves = 0;
  for (let i = 0; i < 30 && a.state.game.phase === 'play'; i++) {
    const g0 = a.state.game, cur = byPid(g0.seats[g0.turn]);
    await until(() => cur.state.game.seats[cur.state.game.turn] === cur.pid, 'own view in sync');
    const v = cur.state.game, snapshot = JSON.stringify([a.state.game.turn, a.state.game.counts, a.state.game.top]);
    if (v.playable.length) {
      const card = v.hand.find((x) => x.id === v.playable[0]);
      cur.act({ type: 'play', id: card.id, color: card.color === 'wild' ? 'blue' : undefined });
    } else cur.act({ type: v.drew ? 'pass' : 'draw' });
    await until(() => JSON.stringify([a.state.game.turn, a.state.game.counts, a.state.game.top]) !== snapshot || a.state.game.phase !== 'play', 'card game progressed');
    moves++;
  }
  assert.ok(moves >= 10, 'played many card turns');

  // --- Mafia (needs 4)
  const d = client(url, 'Dee');
  await new Promise((r) => d.s.on('connect', r));
  await d.emit('room:join', { code, name: 'Dee', pid: d.pid });
  await until(() => a.state.players.filter((p) => p.connected).length === 4, 'four players');
  const four = [a, b, c, d];
  const byPid4 = (pid) => four.find((x) => x.pid === pid);
  await a.emit('game:start', 'mafia');
  await until(() => four.every((p) => p.state.gameType === 'mafia' && p.state.game?.phase === 'night'), 'night 1');
  const roleOf = (p) => p.state.game.me.role;
  const mafiaP = four.find((p) => roleOf(p) === 'mafia');
  const doctorP = four.find((p) => roleOf(p) === 'doctor');
  assert.ok(mafiaP && doctorP, 'mafia and doctor dealt');
  assert.ok(four.filter((p) => p !== mafiaP).every((p) => p.state.game.team.length === 0), 'only the mafia know the mafia');
  const victim = four.find((p) => p !== mafiaP && p !== doctorP);
  mafiaP.act({ type: 'night', target: victim.pid });
  doctorP.act({ type: 'night', target: doctorP.pid });
  await until(() => a.state.game.phase === 'morning', 'morning');
  assert.strictEqual(a.state.game.alive[victim.pid], false, 'victim eliminated');
  await until(() => a.state.game.phase === 'day', 'day', 9000);
  four.filter((p) => a.state.game.alive[p.pid] && p !== mafiaP).forEach((p) => p.act({ type: 'vote', target: mafiaP.pid }));
  mafiaP.act({ type: 'vote', target: doctorP.pid });
  await until(() => a.state.game.phase === 'over', 'mafia over');
  assert.strictEqual(a.state.game.winner, 'village');
  a.s.emit('game:stop'); // no acknowledgement for this event
  d.s.emit('room:leave');
  await until(() => a.state.players.length === 3, 'dee left');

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
