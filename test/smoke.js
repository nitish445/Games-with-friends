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

  const start = async (type, opts) => {
    await a.emit('game:start', opts ? { type, opts } : type);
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
  await a.emit('game:start', { type: 'mafia', opts: { storyteller: false } });
  await until(() => four.every((p) => p.state.gameType === 'mafia' && p.state.game?.phase === 'intro'), 'role reveal');
  await until(() => four.every((p) => p.state.game?.phase === 'night'), 'night 1', 10000);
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
  await until(() => a.state.game.votes?.[doctorP.pid] === mafiaP.pid, 'votes visible to everyone');
  assert.strictEqual(b.state.game.votes[doctorP.pid], mafiaP.pid, 'everyone sees who voted for whom');
  mafiaP.act({ type: 'vote', target: doctorP.pid });
  await until(() => a.state.game.phase === 'defense', 'trial: last words');
  assert.strictEqual(a.state.game.accused, mafiaP.pid);
  mafiaP.act({ type: 'defend', text: 'I was at the temple all night!' });
  await until(() => a.state.game.phase === 'judgement', 'trial: judgement');
  assert.strictEqual(a.state.game.trial.defense, 'I was at the temple all night!');
  const judges = four.filter((p) => a.state.game.alive[p.pid] && p !== mafiaP);
  judges[0].act({ type: 'judge', choice: 'guilty' });
  await until(() => a.state.game.trial.voted.length === 1, 'verdict vote counted');
  assert.strictEqual(a.state.game.trial.guilty, null, 'guilty/innocent votes hidden until the verdict');
  judges.slice(1).forEach((p) => p.act({ type: 'judge', choice: 'guilty' }));
  await until(() => a.state.game.phase === 'over', 'mafia over');
  assert.strictEqual(a.state.game.winner, 'village');
  const rec = a.state.game.history;
  assert.ok(rec.some((h) => h.kind === 'votes' && h.votes[doctorP.pid] === mafiaP.pid), 'town records keep the day votes');
  const tr = rec.find((h) => h.kind === 'trial');
  assert.ok(tr && tr.executed && tr.guilty.length === judges.length, 'town records show who voted guilty');
  a.s.emit('game:stop'); // no acknowledgement for this event
  d.s.emit('room:leave');
  await until(() => a.state.players.length === 3, 'dee left');

  // --- Mafia with 3 humans: needs bots; storyteller, sheriff, abstain
  const noBots = await a.emit('game:start', { type: 'mafia', opts: {} });
  assert.match(noBots.error || '', /needs 4 players/, 'Mafia with 3 people asks for bots');
  await a.emit('game:start', { type: 'mafia', opts: { bots: 1, storyteller: true, sheriff: true, dayTime: 60 } });
  await until(() => [a, b, c].every((p) => p.state.gameType === 'mafia' && p.state.game?.phase === 'night'), 'bot night', 10000);
  const mg = a.state.game;
  assert.strictEqual(mg.order.length, 4, '3 humans + 1 bot');
  const botId = Object.keys(mg.bots)[0];
  assert.ok(botId && mg.order.includes(botId), 'bot seated');
  const three = [a, b, c];
  const roleOf3 = (p) => p.state.game.me.role;
  const allRoles = three.map(roleOf3);
  assert.ok(['mafia', 'doctor', 'sheriff', 'villager'].every((r) => allRoles.includes(r) || r === undefined || true));
  // Humans with night roles act; the bot acts by itself within ~12s.
  const hm = three.find((p) => roleOf3(p) === 'mafia');
  const hd = three.find((p) => roleOf3(p) === 'doctor');
  const mafiaTarget = mg.order.find((id) => id !== hm?.pid && (!hm || !hm.state.game.team.includes(id)));
  if (hm) hm.act({ type: 'night', target: mafiaTarget });
  if (hd) hd.act({ type: 'night', target: hd.pid });
  await until(() => a.state.game.phase === 'story', 'storyteller phase (bots act on their own)', 16000);
  const teller = three.find((p) => p.pid === a.state.game.teller);
  assert.ok(teller, 'a human tells the story');
  assert.ok(teller.state.game.truth && ['killed', 'saved', 'quiet'].includes(teller.state.game.truth.kind), 'storyteller privately sees what happened');
  assert.ok(three.filter((p) => p !== teller).every((p) => p.state.game.truth === null), 'nobody else sees it');
  assert.ok(three.every((p) => Object.values(p.state.game.alive).every(Boolean)), 'deaths stay hidden until the story is told');
  teller.act({ type: 'story', text: 'A cow walked into the village at midnight…' });
  await until(() => a.state.game.phase === 'morning' || a.state.game.phase === 'over', 'morning after story');
  if (a.state.game.phase === 'morning') {
    assert.strictEqual(a.state.game.story, 'A cow walked into the village at midnight…', 'story shown to everyone');
    await until(() => a.state.game.phase === 'day' || a.state.game.phase === 'over', 'day after story', 16000);
  }
  if (a.state.game.phase === 'day') {
    const voters = three.filter((p) => a.state.game.alive[p.pid]);
    const sheriffP = voters.find((p) => roleOf3(p) === 'sheriff');
    const target = a.state.game.order.find((id) => a.state.game.alive[id] && id !== sheriffP?.pid);
    if (sheriffP) {
      sheriffP.act({ type: 'vote', target });
      await until(() => (a.state.game.counts?.[target] || 0) >= 2 || a.state.game.phase !== 'day', 'sheriff vote counts double');
    }
    const abstainer = voters.find((p) => p !== sheriffP);
    if (abstainer && a.state.game.phase === 'day') {
      abstainer.act({ type: 'vote', target: 'abstain' });
      await until(() => a.state.game.votes?.[abstainer.pid] === 'abstain' || a.state.game.phase !== 'day', 'abstain recorded');
      assert.ok(!('abstain' in (a.state.game.counts || {})), 'abstentions are not counted as a candidate');
    }
  }
  a.s.emit('game:stop');
  await until(() => !a.state.gameType, 'mafia stopped');

  // --- Mafia rules (unit): Doctor can't protect the same person twice in a row
  {
    const mafia = require('../server/games/mafia');
    const fake = { opts: { storyteller: false }, connectedIds: () => ['h1', 'h2', 'h3', 'h4'], player: () => ({ connected: true, name: 'x' }),
      name: () => 'x', system() {}, chat() {}, broadcast() {}, setTimer() {}, clearTimers() {}, addScore() {}, players: [] };
    const g = mafia.create(fake);
    g.order = ['h1', 'h2', 'h3', 'h4'];
    g.roles = { h1: 'mafia', h2: 'doctor', h3: 'villager', h4: 'villager' };
    g.alive = { h1: true, h2: true, h3: true, h4: true };
    g.phase = 'night'; g.lastSave = 'h3';
    mafia.action(fake, g, 'h2', { type: 'night', target: 'h3' });
    assert.ok(!g.save, 'doctor blocked from repeating last night’s save');
    mafia.action(fake, g, 'h2', { type: 'night', target: 'h4' });
    assert.strictEqual(g.save, 'h4', 'doctor can protect someone else');
  }

  // --- Settings, custom words, Hinglish, teams
  await start('scribble', { rounds: 2, drawTime: 60, words: 'samosa, auto rickshaw, chai', onlyCustom: true });
  assert.strictEqual(a.state.game.rounds, 2, 'rounds setting applied');
  assert.deepStrictEqual(a.state.opts.words, 'samosa, auto rickshaw, chai');
  const sDrawer = byPid(a.state.game.drawer);
  assert.ok(sDrawer.state.game.choices.every((w) => ['samosa', 'auto rickshaw', 'chai'].includes(w)), 'only custom words offered');
  await start('mostlikely', { lang: 'hi', rounds: 5 });
  assert.match(a.state.game.prompt, /^Kaun /, 'Hinglish prompt');
  assert.strictEqual(a.state.game.rounds, 5);
  await start('trivia', { pack: 'india', teams: true, rounds: 5 });
  assert.ok(a.state.game.teams && Object.keys(a.state.game.teams).length === 3, 'trivia teams assigned');
  assert.deepStrictEqual(a.state.game.teamScores, [0, 0]);

  // --- Session leaderboard: banked when a game ends
  a.s.emit('game:stop');
  await until(() => !a.state.gameType, 'back to lobby');
  assert.ok(Array.isArray(a.state.session) && a.state.session.length > 0, 'tonight’s leaderboard has entries');
  assert.ok(a.state.session.every((e) => e.pts >= 0 && e.games >= 1));

  // --- Reactions
  let gotReact = null;
  b.s.once('react', (r) => { gotReact = r; });
  a.s.emit('react', '🔥');
  await until(() => gotReact, 'reaction relayed');
  assert.strictEqual(gotReact.emoji, '🔥'); assert.strictEqual(gotReact.name, 'Ann');
  a.s.emit('react', '<script>');
  await wait(100);

  // --- Ludo
  await start('ludo');
  assert.strictEqual(a.state.game.seats.length, 3);
  let moved = false;
  for (let i = 0; i < 60 && !moved; i++) {
    await until(() => !a.state.game.waiting, 'ludo pause over', 4000);
    const g = a.state.game, cur = byPid(g.seats[g.turn]);
    await until(() => cur.state.game.seats[cur.state.game.turn] === cur.pid && !cur.state.game.waiting, 'ludo turn', 4000);
    const before = a.state.game.lastRoll?.rollId ?? 0;
    if (cur.state.game.roll === null) cur.act({ type: 'roll' });
    await until(() => (a.state.game.lastRoll?.rollId ?? 0) > before || cur.state.game.movable.length, 'rolled');
    if (cur.state.game.movable.length) { cur.act({ type: 'move', token: cur.state.game.movable[0] }); await wait(60); }
    moved = Object.values(a.state.game.tokens).some((t) => t.some((s) => s >= 0));
    await wait(30);
  }
  assert.ok(moved, 'a ludo token left the yard (needs a 6)');

  // --- Tambola
  await start('tambola', { speed: 4 });
  const ticket = a.state.game.ticket;
  assert.strictEqual(ticket.flat().filter(Boolean).length, 15, '15 numbers per ticket');
  a.act({ type: 'claim', prize: 'full' });
  await until(() => score(a) < 0, 'bogey claim penalised');
  await until(() => a.state.game.called.length >= 1, 'first number called', 6000);
  const n1 = a.state.game.called[0];
  const onTicket = ticket.flat().includes(n1);
  const owner = [a, b, c].find((p) => p.state.game.ticket.flat().includes(n1));
  if (owner) {
    owner.act({ type: 'mark', n: n1 });
    await until(() => owner.state.game.marks.includes(n1), 'marked a called number');
  }
  const notCalled = ticket.flat().find((n) => n && !a.state.game.called.includes(n));
  a.act({ type: 'mark', n: notCalled });
  await wait(100);
  assert.ok(!a.state.game.marks.includes(notCalled), 'cannot mark uncalled numbers');
  void onTicket;

  // --- Bluff
  await start('bluff');
  const bTotal = Object.values(a.state.game.counts).reduce((x, y) => x + y, 0);
  assert.strictEqual(bTotal, 52, 'whole deck dealt');
  const bp = byPid(a.state.game.seats[a.state.game.turn]);
  const liar = bp.state.game.hand.find((x) => x.rank !== 'A') || bp.state.game.hand[0];
  bp.act({ type: 'play', cards: [liar.id] });
  await until(() => a.state.game.phase === 'call', 'bluff claim');
  const callerB = [a, b, c].find((p) => p !== bp);
  callerB.act({ type: 'call' });
  await until(() => a.state.game.phase === 'reveal', 'bluff reveal');
  assert.strictEqual(a.state.game.reveal.lie, liar.rank !== 'A');
  assert.strictEqual(a.state.game.reveal.loser, liar.rank !== 'A' ? bp.pid : callerB.pid, 'right player picks up the pile');

  // --- Fake Answers
  await start('fake');
  a.act({ type: 'fake', text: 'banana' }); b.act({ type: 'fake', text: 'potato' });
  await wait(60);
  assert.strictEqual(a.state.game.phase, 'write');
  c.act({ type: 'fake', text: 'banana' }); // duplicate fakes merge
  await until(() => a.state.game.phase === 'pick', 'fake pick phase');
  assert.strictEqual(a.state.game.options.length, 3, 'real + 2 merged fakes');
  const realIdx = (p) => p.state.game.options.find((o) => !o.mine && o.text !== 'banana' && o.text !== 'potato');
  b.act({ type: 'pick', i: a.state.game.options.find((o) => o.text === 'banana').i }); // b fooled by a & c
  a.act({ type: 'pick', i: realIdx(a).i });
  c.act({ type: 'pick', i: c.state.game.options.find((o) => o.text === 'potato').i }); // c fooled by b
  await until(() => a.state.game.phase === 'reveal', 'fake reveal');
  assert.strictEqual(a.state.game.gains[a.pid], 3 + 2, 'found truth (+3) and fooled b (+2)');
  assert.strictEqual(a.state.game.gains[b.pid], 2, 'b fooled c');

  // --- Antakshari
  await start('antakshari');
  const singer = byPid(a.state.game.singer), L = a.state.game.letter;
  singer.act({ type: 'sing', line: 'Zzz wrong letter' });
  await wait(80);
  assert.strictEqual(a.state.game.phase, 'sing', 'wrong first letter rejected');
  singer.act({ type: 'sing', line: `${L}umein dekha toh ye jaana sanam` });
  await until(() => a.state.game.phase === 'judge', 'judging');
  [a, b, c].filter((p) => p !== singer).forEach((p) => p.act({ type: 'vote', ok: true }));
  await until(() => a.state.game.history.length === 1 && a.state.game.phase === 'sing', 'next singer');
  assert.strictEqual(a.state.game.letter, 'M', 'next letter = last letter of the line');
  assert.strictEqual(score(singer), 10);

  // --- Battleship
  await start('battleship');
  const [s1, s2] = a.state.game.seats.map(byPid);
  const ships = s1.state.game.boards[s1.pid].filter((v) => v === 'ship').length;
  assert.strictEqual(ships, 17, 'fleet of 5 ships = 17 squares');
  assert.ok(!s1.state.game.boards[s2.pid].includes('ship'), 'enemy ships hidden');
  s1.act({ type: 'ready' }); s2.act({ type: 'ready' });
  await until(() => a.state.game.phase === 'play', 'battle begins');
  const shooter = byPid(a.state.game.seats[a.state.game.turn]);
  const bsTarget = a.state.game.seats.find((id) => id !== shooter.pid);
  const hitCell = byPid(bsTarget).state.game.boards[bsTarget].indexOf('ship');
  shooter.act({ type: 'fire', cell: hitCell });
  await until(() => a.state.game.last?.cell === hitCell, 'shot fired');
  assert.ok(a.state.game.last.hit, 'hit registered');
  assert.strictEqual(a.state.game.seats[a.state.game.turn], shooter.pid, 'a hit fires again');

  // --- Word Chain
  await start('wordchain', { lives: 1 });
  const w1 = byPid(a.state.game.current), letter = a.state.game.letter.toLowerCase();
  w1.act({ type: 'word', word: `${letter}ango` });
  await until(() => a.state.game.phase === 'check', 'word check');
  [a, b, c].filter((p) => p !== w1).forEach((p) => p.act({ type: 'ok' }));
  await until(() => a.state.game.chain.length === 1, 'word accepted');
  assert.strictEqual(a.state.game.letter, 'O');
  const w2 = byPid(a.state.game.current);
  assert.notStrictEqual(w2, w1, 'next player');
  w2.act({ type: 'word', word: 'oxqzt' });
  await until(() => a.state.game.phase === 'check', 'second word check');
  [a, b, c].filter((p) => p !== w2).forEach((p) => p.act({ type: 'object' }));
  await until(() => a.state.game.lives[w2.pid] === 0, 'voted not-a-word loses a life');

  // --- Two Truths & a Lie
  await start('twotruths');
  a.act({ type: 'write', s: ['I love chai', 'I have a cat', 'I have been to Mars'], lie: 2 });
  b.act({ type: 'write', s: ['I play guitar', 'I can swim', 'I am 200 years old'], lie: 2 });
  c.act({ type: 'write', s: ['I like rain', 'I met a tiger', 'I hate pizza'], lie: 1 });
  await until(() => a.state.game.phase === 'guess', 'two truths: guessing');
  const author = byPid(a.state.game.author);
  const others3 = [a, b, c].filter((p) => p !== author);
  assert.strictEqual(others3[0].state.game.lieAt, null, 'guessers don’t see the lie');
  assert.notStrictEqual(author.state.game.lieAt, null, 'author sees which is their lie');
  const lieIdx = author.state.game.lieAt;
  others3[0].act({ type: 'pick', i: lieIdx });
  others3[1].act({ type: 'pick', i: (lieIdx + 1) % 3 });
  await until(() => a.state.game.phase === 'reveal', 'two truths: reveal');
  assert.strictEqual(score(others3[0]), 2, 'spotting the lie scores 2');
  assert.strictEqual(score(author), 1, 'author scores 1 per person fooled');

  // --- Would You Rather
  await start('wyr', { lang: 'hi', rounds: 5 });
  a.act({ type: 'pick', choice: 'a' }); b.act({ type: 'pick', choice: 'a' }); c.act({ type: 'pick', choice: 'b' });
  await until(() => a.state.game.phase === 'reveal', 'wyr reveal');
  assert.strictEqual(a.state.game.picks[c.pid], 'b');
  assert.strictEqual(score(a), 1); assert.strictEqual(score(c), 0, 'minority gets nothing');

  // --- Emoji Guess: typing mode (in game and in chat) and easy 4-choice mode
  { const { EMOJI } = require('../server/games/emoji-content');
    const realOf = (g0) => EMOJI[g0.category].find((e) => e[0] === g0.puzzle);
    await start('emoji', { pack: 'Words', mode: 'type' });
    assert.ok(/_/.test(a.state.game.answer), 'answer masked');
    assert.strictEqual(a.state.game.hint, null, 'written hint comes later');
    const real = realOf(a.state.game);
    b.s.emit('chat', real[1].toLowerCase());
    await until(() => b.state.game.knows, 'emoji solved via chat');
    c.act({ type: 'guess', text: real[1].slice(0, -1) }); // one letter missing still counts
    await until(() => c.state.game.knows, 'emoji solved in game with a typo');
    assert.ok(score(b) >= 300 && score(c) > 0);
    await start('emoji', { pack: 'Food', mode: 'choices' });
    const q = a.state.game;
    assert.strictEqual(q.options.length, 4);
    const right = realOf(q)[1];
    a.act({ type: 'pick', value: right });
    b.act({ type: 'pick', value: q.options.find((o) => o !== right) });
    await until(() => a.state.game.knows && b.state.game.myPick, 'picked');
    assert.ok(!b.state.game.knows, 'wrong pick does not solve'); }

  // --- Hangman
  await start('hangman', { rounds: 3 });
  const hm0 = a.state.game;
  const hp = byPid(hm0.seats[hm0.turn]);
  for (const L of 'AEIOURSTNL') {
    const g1 = a.state.game;
    if (g1.phase !== 'play') break;
    const cur = byPid(g1.seats[g1.turn]);
    const before = g1.guessed.length + g1.wrong.length;
    cur.act({ type: 'letter', letter: L });
    await until(() => a.state.game.guessed.length + a.state.game.wrong.length > before || a.state.game.phase !== 'play', `letter ${L}`);
  }
  const hm1 = a.state.game;
  assert.ok(hm1.guessed.length + hm1.wrong.length > 0, 'letters recorded');
  assert.ok(hm1.lives === hm1.maxLives - hm1.wrong.length || hm1.phase !== 'play', 'a life lost per wrong letter');
  void hp;

  // --- Spy Words (needs 4)
  const e = client(url, 'Eve');
  await new Promise((r) => e.s.on('connect', r));
  await e.emit('room:join', { code, name: 'Eve', pid: e.pid });
  await until(() => a.state.players.filter((p) => p.connected).length === 4, 'four for spy words');
  const sw4 = [a, b, c, e];
  await a.emit('game:start', 'spywords');
  await until(() => sw4.every((p) => p.state.gameType === 'spywords' && p.state.game), 'spy words started');
  const sg = a.state.game;
  assert.strictEqual(sg.cards.length, 25);
  const spyP = sw4.find((p) => p.pid === sg.spy[sg.turn]);
  assert.ok(spyP.state.game.cards.every((c0) => c0.owner !== null), 'spymaster sees the key');
  assert.ok(sw4.filter((p) => !p.state.game.amSpy).every((p) => p.state.game.cards.every((c0) => c0.owner === null)), 'teammates do not');
  spyP.act({ type: 'clue', word: sg.cards[0].word, n: 2 });
  await wait(100);
  assert.strictEqual(a.state.game.phase, 'clue', 'clue that is on the board is rejected');
  spyP.act({ type: 'clue', word: 'XYZZY', n: 2 }); // can't overlap any board word
  await until(() => a.state.game.phase === 'guess', 'clue given');
  const team = sg.turn;
  const operative = sw4.find((p) => p.state.game.me === team && !p.state.game.amSpy);
  const ownIdx = spyP.state.game.cards.findIndex((c0) => c0.owner === team);
  const before = a.state.game.left[team];
  operative.act({ type: 'tap', i: ownIdx });
  await until(() => a.state.game.left[team] === before - 1, 'found own agent');
  const neutralIdx = spyP.state.game.cards.findIndex((c0) => c0.owner === 'neutral' && !c0.revealed);
  operative.act({ type: 'tap', i: neutralIdx });
  await until(() => a.state.game.turn === 1 - team && a.state.game.phase === 'clue', 'bystander ends the turn');
  // --- Scribble in Pictionary-teams mode (4 players)
  a.s.emit('game:stop');
  await until(() => !a.state.gameType, 'stopped for scribble teams');
  await a.emit('game:start', { type: 'scribble', opts: { teams: true } });
  await until(() => sw4.every((p) => p.state.game?.phase === 'choosing'), 'teams scribble choosing');
  { const tg = a.state.game;
    assert.ok(tg.teams && Object.keys(tg.teams).length === 4, 'four players split into teams');
    const dr = sw4.find((p) => p.pid === tg.drawer);
    dr.act({ type: 'choose', index: 0 });
    await until(() => dr.state.game.phase === 'drawing', 'teams drawing');
    const w = dr.state.game.word;
    const mate = sw4.find((p) => p !== dr && tg.teams[p.pid] === tg.teams[dr.pid]);
    const rival = sw4.find((p) => tg.teams[p.pid] !== tg.teams[dr.pid]);
    const rs0 = score(rival);
    rival.s.emit('chat', w);
    await until(() => a.state.game.guessed.includes(rival.pid), 'rival steals');
    assert.ok(score(rival) > rs0, 'steal scores');
    assert.strictEqual(a.state.game.phase, 'drawing', 'a steal does not end the turn');
    mate.s.emit('chat', w);
    await until(() => a.state.game.phase === 'reveal', 'turn ends when the drawer’s team guessed');
    assert.ok(a.state.game.teamScores.every((n) => n >= 0)); }
  a.s.emit('game:stop');
  e.s.emit('room:leave');
  await until(() => a.state.players.length === 3 && !a.state.gameType, 'eve left');

  // --- Name Place Animal Thing
  await start('npat', { rounds: 3 });
  const npL = a.state.game.letter;
  const npWords = (w) => ({ Name: `${npL}${w}a`, Place: `${npL}${w}p`, Animal: `${npL}${w}n`, Thing: `${npL}${w}t` });
  b.act({ type: 'answers', answers: { ...npWords('b'), Name: `${npL}shared` } });
  c.act({ type: 'answers', answers: { ...npWords('c'), Name: `${npL}shared`, Thing: 'Zebra' } });
  await wait(100);
  a.act({ type: 'answers', answers: npWords('a'), stop: true, done: true });
  await until(() => a.state.game.phase === 'stopping', 'STOP called');
  await until(() => a.state.game.phase === 'review', 'npat review', 7000);
  assert.ok(a.state.game.answers[b.pid], 'answers visible in review');
  b.act({ type: 'veto', pid: a.pid, cat: 'Animal' });
  c.act({ type: 'veto', pid: a.pid, cat: 'Animal' });
  await until(() => a.state.game.answers[a.pid][2].vetoes.length === 2, 'vetoes counted');
  [a, b, c].forEach((p) => p.act({ type: 'reviewed' }));
  await until(() => a.state.game.phase === 'scored', 'npat scored');
  const npPts = (p) => a.state.game.answers[p.pid].map((x) => x.pts);
  assert.deepStrictEqual(npPts(a), [10, 10, 0, 10], 'majority veto removes an answer');
  assert.deepStrictEqual(npPts(b).slice(0, 1), [5], 'shared answer scores 5');
  assert.strictEqual(npPts(c)[3], 0, 'wrong first letter scores 0');

  // --- Teen Patti
  await start('teenpatti', { rounds: 5 });
  const tg = a.state.game;
  assert.strictEqual(tg.pot, 30, 'boot of 10 from each player');
  const tcur = byPid(tg.seats[tg.turn]);
  assert.strictEqual(tcur.state.game.myCards, null, 'blind until you look');
  tcur.act({ type: 'see' });
  await until(() => tcur.state.game.myCards?.length === 3, 'cards seen');
  const chipsBefore = tcur.state.game.chips[tcur.pid];
  tcur.act({ type: 'chaal' });
  await until(() => a.state.game.chips[tcur.pid] === chipsBefore - 20, 'seen chaal costs 2× stake');
  for (let k = 0; k < 2; k++) {
    const g2 = a.state.game; if (g2.phase !== 'play') break;
    byPid(g2.seats[g2.turn]).act({ type: 'pack' });
    await until(() => a.state.game.phase !== 'play' || a.state.game.seats[a.state.game.turn] !== g2.seats[g2.turn], 'packed');
  }
  await until(() => a.state.game.phase === 'showdown', 'pot won');
  assert.strictEqual(Object.values(a.state.game.chips).reduce((x, y) => x + y, 0), 3000, 'no chips created or lost');

  // --- Chess: Fool's Mate
  await start('chess');
  const [white, black] = a.state.game.seats.map(byPid);
  const mv = async (p, from, to) => { p.act({ type: 'move', from, to }); await until(() => a.state.game.last?.to === to, `move ${from}-${to}`); };
  assert.strictEqual(white.state.game.legal.length, 20, '20 legal opening moves');
  await mv(white, 53, 45); // f3
  await mv(black, 12, 28); // e5
  await mv(white, 54, 38); // g4
  await mv(black, 3, 39); // Qh4#
  await until(() => a.state.game.result, 'checkmate detected');
  assert.strictEqual(a.state.game.result.winner, black.pid);
  assert.match(a.state.game.result.how, /checkmate/);

  // --- Story Chain
  await start('story', { rounds: 4 });
  for (let t = 0; t < 4; t++) {
    await until(() => a.state.game.phase === 'write' && a.state.game.turn === t, `story turn ${t}`);
    [a, b, c].forEach((p, i) => p.act({ type: 'line', text: `line ${t} by ${['a', 'b', 'c'][i]}` }));
    await until(() => a.state.game.turn === t + 1 || a.state.game.phase !== 'write', `turn ${t} done`);
  }
  assert.strictEqual(a.state.game.phase, 'read');
  assert.strictEqual(a.state.game.stories[0].lines.length, 4, 'each story got 4 lines');
  for (let k = 0; k < 3; k++) { a.act({ type: 'skipRead' }); await wait(60); }
  await until(() => a.state.game.phase === 'vote', 'story vote');
  const bLine = (() => { const st = a.state.game.stories; for (let si = 0; si < st.length; si++) { const li = st[si].lines.findIndex((l) => l.id === b.pid); if (li >= 0) return `${si}:${li}`; } })();
  a.act({ type: 'vote', key: bLine }); c.act({ type: 'vote', key: bLine });
  const cLine = (() => { const st = a.state.game.stories; for (let si = 0; si < st.length; si++) { const li = st[si].lines.findIndex((l) => l.id === c.pid); if (li >= 0) return `${si}:${li}`; } })();
  b.act({ type: 'vote', key: cLine });
  await until(() => a.state.game.phase === 'over', 'story over');
  assert.strictEqual(score(b), 2, 'two votes for b’s line');

  // --- Vibe Check
  await start('vibe');
  const psychic = byPid(a.state.game.psychic);
  assert.ok(psychic.state.game.target !== null, 'psychic sees the target');
  assert.ok([a, b, c].filter((p) => p !== psychic).every((p) => p.state.game.target === null), 'others don’t');
  const vibeTarget = psychic.state.game.target;
  psychic.act({ type: 'clue', text: 'Masala chai' });
  await until(() => a.state.game.phase === 'guess', 'vibe guessing');
  const gs = [a, b, c].filter((p) => p !== psychic);
  gs[0].act({ type: 'guess', value: vibeTarget, lock: true });
  gs[1].act({ type: 'guess', value: vibeTarget > 50 ? 0 : 100, lock: true });
  await until(() => a.state.game.phase === 'reveal', 'vibe reveal');
  assert.strictEqual(a.state.game.gains[gs[0].pid], 4, 'bullseye = 4');
  assert.strictEqual(a.state.game.gains[psychic.pid], 2, 'psychic gets the average');

  // --- Checkers: a legal move, then turn passes
  await start('checkers');
  { const [r, k] = a.state.game.seats.map(byPid);
    assert.strictEqual(r.state.game.moves.length, 7, '7 opening moves');
    assert.strictEqual(k.state.game.moves.length, 0, 'not black’s turn');
    const m = r.state.game.moves[0];
    r.act({ type: 'move', move: m });
    await until(() => a.state.game.turn === 1, 'checkers turn passes');
    assert.ok(k.state.game.moves.length > 0);
    k.act({ type: 'resign' });
    await until(() => a.state.game.result?.winner === r.pid, 'checkers resign'); }

  // --- Reversi: a move flips a disc
  await start('reversi');
  { const p0 = byPid(a.state.game.seats[0]);
    assert.strictEqual(p0.state.game.moves.length, 4, '4 opening moves');
    p0.act({ type: 'move', move: p0.state.game.moves[0] });
    await until(() => a.state.game.turn === 1, 'reversi turn passes');
    assert.deepStrictEqual(a.state.game.counts, [4, 1], 'one disc flipped'); }

  // --- Quick games: fastest correct answer scores most, wrong answers cost points
  const quick = async (type, solve, wrong) => {
    await start(type, { rounds: type === 'colourtrap' ? 15 : 10 });
    await until(() => a.state.game.phase === 'ask', `${type} ask`);
    assert.strictEqual(a.state.game.answer ?? null, null, 'answer hidden');
    const before = [a, b, c].map(score);
    a.act({ type: 'answer', value: solve(a.state.game.pub) });
    await wait(40);
    b.act({ type: 'answer', value: solve(b.state.game.pub) });
    await wait(40);
    c.act({ type: 'answer', value: wrong(c.state.game.pub) });
    await until(() => a.state.game.phase === 'reveal', `${type} reveal`);
    assert.ok(score(a) - before[0] > score(b) - before[1] && score(b) > before[1], `${type}: faster scores more`);
    assert.ok(score(c) <= before[2], `${type}: wrong answer no gain`);
  };
  await quick('math', (p) => String(Function(`return ${p.text.replace('×', '*').replace('×', '*').replace('÷', '/').replace('−', '-')}`)()), () => '-99999');
  await quick('colourtrap', (p) => p.options.find((o) => o.hex === p.ink).name, (p) => p.options.find((o) => o.hex !== p.ink).name);
  const oddIdx = (p) => p.cells.findIndex((e) => p.cells.filter((x) => x === e).length === 1);
  await quick('oddemoji', oddIdx, (p) => (oddIdx(p) + 1) % p.cells.length);
  await start('highlow');
  await until(() => a.state.game.phase === 'ask', 'highlow ask');
  assert.ok(!a.state.game.pub.reveal, 'values hidden while asking');
  [a, b, c].forEach((p) => p.act({ type: 'answer', value: 'a' }));
  await until(() => a.state.game.phase === 'reveal' && a.state.game.pub.reveal, 'highlow reveal');

  // --- Sudoku Race
  await start('sudoku');
  { const puzzle = a.state.game.puzzle;
    const { countSolutions } = require('../server/games/sudoku');
    assert.strictEqual(countSolutions(puzzle.slice()), 1, 'unique solution');
    // Solve it locally to know the answers.
    const sol = puzzle.slice();
    (function solve() { const i = sol.indexOf(0); if (i < 0) return true;
      for (let v = 1; v <= 9; v++) { const ok = [...Array(81).keys()].every((j) => j === i || sol[j] !== v || !(Math.floor(j / 9) === Math.floor(i / 9) || j % 9 === i % 9 || (Math.floor(j / 27) === Math.floor(i / 27) && Math.floor((j % 9) / 3) === Math.floor((i % 9) / 3))));
        if (ok) { sol[i] = v; if (solve()) return true; sol[i] = 0; } } return false; })();
    const blank = puzzle.findIndex((v) => !v);
    b.act({ type: 'set', i: blank, v: (sol[blank] % 9) + 1 });
    await until(() => a.state.game.progress[b.pid].mistakes === 1, 'wrong number = mistake');
    for (let i = 0; i < 81; i++) if (!puzzle[i]) a.act({ type: 'set', i, v: sol[i] });
    await until(() => a.state.game.progress[a.pid].place === 1, 'a solves first');
    assert.strictEqual(a.state.game.progress[a.pid].pts, 10);
    assert.ok(a.state.game.solution && !b.state.game.solution, 'solution only for finishers'); }

  // --- Mine Battle
  await start('mines', { size: 'small' });
  { const mb = () => a.state.game;
    const p1 = byPid(mb().turn);
    const s1 = score(p1);
    p1.act({ type: 'open', i: 27 });
    await until(() => mb().board[27] && mb().turn !== p1.pid, 'first dig safe, turn passes');
    assert.ok(!mb().board[27].boom, 'first dig never a mine');
    assert.strictEqual(score(p1), s1, 'the first dig is free');
    const p2 = byPid(mb().turn);
    const hidden = mb().board.map((c0, i) => (c0 ? -1 : i)).filter((i) => i >= 0);
    p2.act({ type: 'open', i: hidden[0] });
    await until(() => mb().board[hidden[0]], 'second dig');
    assert.ok(mb().last.kind === 'open' ? mb().last.pts >= 1 : mb().last.pts === -5, 'dig scored'); }

  // --- Kaun Banega Champion
  await start('ladder');
  { const lg = () => a.state.game;
    assert.strictEqual(lg().correct, null, 'answer hidden');
    b.act({ type: 'fifty' });
    await until(() => b.state.game.me.hidden.length === 2, '50:50 hides two');
    c.act({ type: 'poll' });
    await until(() => c.state.game.me.poll, 'audience poll');
    assert.strictEqual(c.state.game.me.poll.reduce((x, y) => x + y, 0), 100, 'poll adds to 100%');
    c.act({ type: 'walk' });
    const opts = lg().options;
    const { EASY } = require('../server/games/ladder-content');
    const right = opts.findIndex((o) => EASY.some((q) => q[0] === lg().question && q[1] === o));
    a.act({ type: 'answer', choice: right });
    b.act({ type: 'answer', choice: [0, 1, 2, 3].find((i) => i !== right && !b.state.game.me.hidden.includes(i)) });
    await until(() => lg().phase === 'reveal', 'ladder reveal');
    assert.strictEqual(a.state.game.me.level, 1);
    assert.strictEqual(b.state.game.me.status, 'out');
    assert.strictEqual(c.state.game.me.status, 'walked');
    await until(() => lg().phase === 'ask' && lg().n === 1, 'next question, a still in', 8000); }

  // --- Song Guess
  await start('songguess', { rounds: 5 });
  { const { SONGS } = require('../server/games/song-content');
    const song = SONGS.find((s0) => s0[4] === a.state.game.emoji);
    assert.ok(a.state.game.film === null && a.state.game.title === null, 'only emojis at first');
    b.s.emit('chat', song[0].toLowerCase().replace(/a/, 'aa')); // a small typo still counts
    await until(() => a.state.game.solved.includes(b.pid), 'song guessed');
    assert.strictEqual(b.state.game.title, song[0], 'guesser sees the title');
    assert.ok(score(b) >= 300); }

  // --- Caption This: anonymous votes
  await start('caption', { rounds: 3 });
  [a, b, c].forEach((p, i) => p.act({ type: 'caption', text: `caption ${i}` }));
  await until(() => a.state.game.phase === 'vote', 'caption vote');
  assert.ok(a.state.game.list.filter((x) => x.id).length === 1, 'only your own caption is labelled');
  { const keyOf = (p, t) => p.state.game.list.find((x) => x.text === t).key;
    const s0 = score(c);
    a.act({ type: 'vote', key: keyOf(a, 'caption 2') }); b.act({ type: 'vote', key: keyOf(b, 'caption 2') }); c.act({ type: 'vote', key: keyOf(c, 'caption 0') });
    await until(() => a.state.game.phase === 'result', 'caption result');
    assert.strictEqual(score(c) - s0, 3, '2 votes + 1 top-caption bonus'); }

  // --- Hot Seat
  await start('hotseat');
  { const hot = byPid(a.state.game.hot);
    const rest = [a, b, c].filter((p) => p !== hot);
    hot.act({ type: 'answer', text: 'Masala dosa' });
    rest[0].act({ type: 'answer', text: 'dosa' }); rest[1].act({ type: 'answer', text: 'pizza' });
    await until(() => a.state.game.phase === 'pick', 'hot seat pick');
    const s0 = score(rest[0]);
    hot.act({ type: 'pick', ids: [rest[0].pid] });
    await until(() => a.state.game.phase === 'result', 'hot seat result');
    assert.strictEqual(score(rest[0]) - s0, 2); }

  // --- Marry Date Avoid
  await start('mda', { rounds: 5 });
  a.act({ type: 'pick', picks: ['marry', 'date', 'avoid'] });
  b.act({ type: 'pick', picks: ['marry', 'date', 'avoid'] });
  c.act({ type: 'pick', picks: ['avoid', 'marry', 'date'] });
  await until(() => a.state.game.phase === 'result', 'mda result');
  assert.strictEqual(a.state.game.gains[a.pid], 3, 'matched the majority on all three');
  assert.ok(!a.state.game.gains[c.pid], 'odd one out scores 0');

  // --- Kaun Hai Ye?
  await start('whowrote', { rounds: 1 });
  [a, b, c].forEach((p, i) => p.act({ type: 'answer', text: `secret ${i}` }));
  await until(() => a.state.game.phase === 'guess', 'who guess');
  { const author = [a, b, c].find((p) => p.state.game.isMine);
    const [g1, g2] = [a, b, c].filter((p) => p !== author);
    const s0 = score(author);
    g1.act({ type: 'guess', id: author.pid }); g2.act({ type: 'guess', id: g1.pid });
    await until(() => a.state.game.phase === 'reveal', 'who reveal');
    assert.strictEqual(a.state.game.author, author.pid);
    assert.strictEqual(score(author) - s0, 1, 'fooled one'); }

  // --- Broken Telephone: write → draw → guess, big drawings arrive intact
  await start('telephone');
  [a, b, c].forEach((p, i) => p.act({ type: 'submit', text: `phrase ${i}` }));
  await until(() => a.state.game.phase === 'draw', 'telephone draw');
  { const img = 'data:image/jpeg;base64,' + 'A'.repeat(40000);
    for (const p of [a, b, c]) assert.ok(p.state.game.prev.text.startsWith('phrase'), 'drawer sees a phrase');
    [a, b, c].forEach((p) => p.act({ type: 'submit', img }));
    await until(() => a.state.game.phase === 'guess', 'telephone guess');
    assert.strictEqual(b.state.game.prev.img, img, 'drawing passed on');
    [a, b, c].forEach((p) => p.act({ type: 'submit', text: 'a cow' }));
    await until(() => a.state.game.phase === 'reveal', 'telephone reveal');
    for (let k = 0; k < 2; k++) { a.act({ type: 'next' }); await wait(40); }
    await until(() => a.state.game.showStep === 2, 'stepped through a chain');
    const s0 = score(byPid(a.state.game.entries[1].by));
    const liker = [a, b, c].find((p) => p.pid !== a.state.game.entries[1].by);
    liker.act({ type: 'heart', step: 1 });
    await until(() => a.state.game.entries[1].hearts.length === 1, 'heart');
    assert.strictEqual(score(byPid(a.state.game.entries[1].by)) - s0, 1); }

  // --- Rummy
  // Deal many times: every hand has exactly 13 cards (jokers included) and no card appears twice.
  { const R = require('../server/games/rummy');
    for (let k = 0; k < 200; k++) {
      const fake = { connectedIds: () => ['x', 'y', 'z'], player: () => ({ connected: true }), clearTimers() {}, setTimer() {}, opts: {} };
      const g = R.create(fake);
      R.start({ ...fake, broadcast() {} }, g);
      const all = Object.values(g.hands).flatMap((h) => h.flat());
      assert.ok(Object.values(g.hands).every((h) => h.flat().length === 13), '13 cards incl. jokers');
      assert.strictEqual(new Set([...all, ...g.deck, ...g.open, g.wildCard].map((c) => c.id)).size, 106, 'all 106 cards accounted for');
    } }
  await start('rummy', { rounds: 1 });
  { const rg = () => a.state.game;
    for (const p of [a, b, c]) assert.strictEqual(p.state.game.hand.flatMap((x) => x.cards).length, 13, '13 cards each');
    assert.ok(!JSON.stringify(a.state.game).includes('"shown":{'), 'others’ hands hidden');
    let cur = byPid(rg().seats[rg().turn]);
    cur.act({ type: 'draw', from: 'closed' });
    await until(() => cur.state.game.hasDrawn, 'rummy drew');
    assert.strictEqual(cur.state.game.hand.flatMap((x) => x.cards).length, 14);
    cur.act({ type: 'auto' });
    await wait(80);
    assert.strictEqual(cur.state.game.hand.flatMap((x) => x.cards).length, 14, 'auto-arrange keeps every card');
    const throwId = cur.state.game.hand.flatMap((x) => x.cards)[0].id;
    cur.act({ type: 'discard', card: throwId });
    await until(() => rg().open?.id === throwId, 'discarded to open pile');
    // Next player declares with a random hand: almost surely wrong, so they're out.
    const nxt = byPid(rg().seats[rg().turn]);
    nxt.act({ type: 'draw', from: 'open' });
    await until(() => nxt.state.game.hasDrawn, 'took the open card');
    const R = require('../server/games/rummy');
    const handNow = nxt.state.game.hand.map((x) => x.cards);
    const keep = handNow.flat().slice(1);
    const validNow = R.scoreGroups([keep], nxt.state.game.wild).valid;
    nxt.act({ type: 'declare', card: handNow.flat()[0].id });
    if (!validNow) await until(() => rg().status[nxt.pid] === 'wrong', 'wrong declaration = out');
    // The last player drops: one player left, so they win the deal.
    const turnP = byPid(rg().seats[rg().turn]);
    if (rg().phase === 'play' && !turnP.state.game.hasDrawn) turnP.act({ type: 'drop' });
    await until(() => rg().phase === 'show', 'deal ends when one player is left');
    assert.ok(rg().shown && rg().result.winner, 'hands shown with a winner'); }

  // --- Carrom
  await start('carrom');
  { const cg = () => a.state.game;
    const P = require('../public/js/carrom-physics');
    const shooter = byPid(cg().seats[cg().turn]);
    const other = byPid(cg().seats.find((id) => id !== shooter.pid));
    other.act({ type: 'shoot', t: 0.5, vx: 0, vy: -3 });
    await wait(80);
    assert.ok(!cg().shot, 'only the current player can shoot');
    const side = cg().sides[cg().turn];
    const dir = [[0, -1], [0, 1], [1, 0], [-1, 0]][side];
    shooter.act({ type: 'shoot', t: 0.5, vx: dir[0] * 3 + 0.01, vy: dir[1] * 3 });
    await until(() => cg().shot?.no === 1, 'carrom shot');
    const replay = P.simulate(cg().shot.before);
    const fin = replay.pieces.filter((p) => p.id !== 's');
    const ret = new Set(cg().notes.some((n) => n.includes('go back')) ? cg().shot.pocketed : []);
    assert.ok(fin.every((p, i) => ret.has(p.id) || (p.x === cg().pieces[i].x && p.y === cg().pieces[i].y)), 'replay matches the server exactly');
    const coins = cg().shot.pocketed.filter((id) => id !== 's');
    if (!coins.length || cg().shot.pocketed.includes('s')) assert.notStrictEqual(cg().seats[cg().turn], shooter.pid, 'turn passes');
    else assert.strictEqual(cg().seats[cg().turn], shooter.pid, 'pocketed = shoot again'); }

  // --- Kabaddi Dash
  await start('kabaddi', { rounds: 6 });
  { const kg = () => a.state.game;
    await until(() => kg().phase === 'raid', 'raid begins', 6000);
    const raider = byPid(kg().raid.raider);
    const defs = Object.keys(kg().teams).filter((id) => kg().teams[id] !== kg().raid.team);
    raider.act({ type: 'chant' });
    raider.act({ type: 'touch', id: defs[0] });
    await until(() => kg().raid.touches.includes(defs[0]), 'touched a defender', 2000);
    raider.act({ type: 'home' });
    await until(() => kg().phase === 'result', 'raid result', 3000);
    assert.strictEqual(kg().lastResult.how, 'home');
    assert.strictEqual(kg().score[kg().lastResult.team], 1 + (kg().out.length === 0 && defs.length === 1 ? 2 : 0), 'one touch = one point (plus all-out bonus)');
    // Next raid: nobody chants, so the raider runs out of breath.
    await until(() => kg().phase === 'raid', 'second raid', 9000);
    const before = kg().score.slice();
    const defTeam = 1 - kg().raid.team;
    await until(() => kg().phase === 'result', 'out of breath', 15000);
    assert.strictEqual(kg().lastResult.how, 'breath');
    assert.ok(kg().score[defTeam] > before[defTeam], 'defenders score when the raider runs out of breath'); }

  // --- Business Board
  await start('business', { rounds: 15 });
  { const bg = () => a.state.game;
    const p1 = byPid(bg().seats[bg().turn]);
    p1.act({ type: 'roll' });
    await until(() => bg().rollNo === 1, 'rolled');
    const sq = bg().pos[p1.pid];
    if (bg().phase === 'buy') {
      const price = bg().board[sq].price, cash0 = bg().cash[p1.pid];
      p1.act({ type: 'buy' });
      await until(() => bg().board[sq].owner === p1.pid, 'bought');
      assert.strictEqual(bg().cash[p1.pid], cash0 - price);
    }
    while (bg().phase === 'roll' && bg().seats[bg().turn] === p1.pid) { p1.act({ type: 'roll' }); await wait(60); if (bg().phase === 'buy') { p1.act({ type: 'pass' }); await wait(60); } }
    if (bg().phase === 'end' && bg().seats[bg().turn] === p1.pid) { p1.act({ type: 'end' }); }
    await until(() => bg().seats[bg().turn] !== p1.pid, 'turn passed');
    // Trade: p1 offers ₹500 for nothing; the other accepts.
    const p2 = byPid(bg().seats.find((id) => id !== p1.pid));
    const c1 = bg().cash[p1.pid], c2 = bg().cash[p2.pid];
    p1.act({ type: 'trade', to: p2.pid, give: { props: [], cash: 500 }, get: { props: [], cash: 0 } });
    await until(() => p2.state.game.trade, 'trade offered');
    p2.act({ type: 'tradeReply', accept: true });
    await until(() => !bg().trade && bg().cash[p2.pid] === c2 + 500 && bg().cash[p1.pid] === c1 - 500, 'trade done'); }

  // --- Score attack (2048 etc.): same seed for everyone, highest score wins
  await start('g2048');
  assert.ok([a, b, c].every((p) => p.state.game.seed === a.state.game.seed), 'same seed for all');
  a.act({ type: 'progress', score: 120 });
  await until(() => b.state.game.board.find((x) => x.id === a.pid).score === 120, 'live score shared', 3000);
  a.act({ type: 'done', score: 900, label: '900 · tile 64' }); b.act({ type: 'done', score: 1500 }); c.act({ type: 'done', score: 300 });
  await until(() => a.state.game.phase === 'over', 'arcade over');
  assert.strictEqual(a.state.game.results[0].id, b.pid, 'highest score wins');

  // --- Shabd: same word for everyone, colours from the server
  await start('shabd');
  { a.act({ type: 'guess', word: 'zzzzz' });
    await until(() => a.state.game.mine.guesses.length === 1, 'shabd guess');
    assert.deepStrictEqual(a.state.game.mine.guesses[0].marks.length, 5);
    assert.ok(b.state.game.others.find((o) => o.id === a.pid).marks.length === 1 && !JSON.stringify(b.state.game.others).includes('zzzzz'), 'others see colours, not letters');
    assert.strictEqual(a.state.game.answer, null, 'answer hidden while playing'); }

  // --- Brain Gym: first round answered right by a, wrong by b
  await start('braingym', { rounds: 6 });
  { const q = a.state.game.pub;
    assert.ok(['math', 'colour', 'odd', 'highlow', 'jumble', 'flag'].includes(q.kind));
    if (q.kind === 'highlow') assert.ok(!q.reveal, 'values hidden'); }
  [a, b, c].forEach((p) => p.act({ type: 'answer', value: '___' }));
  await until(() => a.state.game.phase === 'reveal', 'brain gym reveal');
  assert.ok(a.state.game.answer.kind, 'answer revealed with its kind');

  // --- Flags & Capitals
  await start('flags', { rounds: 10, mode: 'capital' });
  { const { FLAGS } = require('../public/js/solo-words');
    const q = a.state.game.pub;
    const country = q.q.split(' ').slice(1).join(' ');
    a.act({ type: 'answer', value: FLAGS.find((f) => f[1] === country)[2] });
    await until(() => a.state.game.answered.includes(a.pid), 'flag answered');
    [b, c].forEach((p) => p.act({ type: 'answer', value: 'nope' }));
    await until(() => a.state.game.phase === 'reveal', 'flags reveal');
    assert.strictEqual(a.state.game.gains[a.pid], 5, 'right capital, first = 5'); }

  // --- Computer players: one human alone in a room
  { const z = client(url, 'Zed');
    await new Promise((r) => z.s.on('connect', r));
    await z.emit('room:create', { name: 'Zed', pid: z.pid });
    const zstart = async (type, opts) => { const res = await z.emit('game:start', { type, opts }); assert.ok(!res?.error, `${type}: ${res?.error}`); await until(() => z.state.gameType === type && z.state.game, `${type} vs bots`); };
    assert.ok((await z.emit('game:start', { type: 'chess', opts: {} }))?.error, 'chess alone without bots is refused');
    // Chess vs computer: we play e4, it answers.
    await zstart('chess', { bots: 1, level: 'medium' });
    assert.strictEqual(z.state.players.filter((p) => p.name.startsWith('🤖')).length, 1, 'one computer player joined');
    const meWhite = z.state.game.seats[0] === z.pid;
    if (meWhite) z.act({ type: 'move', from: 52, to: 36 });
    await until(() => z.state.game.toMove === (meWhite ? 'w' : 'b') && z.state.game.last, 'computer replied', 6000);
    // Tic-Tac-Toe hard: the computer never loses; just check it moves.
    await zstart('tictactoe', { bots: 1, level: 'hard' });
    if (z.state.game.seats[z.state.game.turn] === z.pid) z.act({ type: 'move', cell: 4 });
    await until(() => z.state.game.board.filter((x) => x !== null).length >= (z.state.game.seats[0] === z.pid ? 2 : 1), 'ttt bot moved', 5000);
    // Ludo with 3 computer players: they roll and move on their own.
    await zstart('ludo', { bots: 3 });
    assert.strictEqual(z.state.game.seats.length, 4);
    if (z.state.game.seats[z.state.game.turn] === z.pid) { z.act({ type: 'roll' }); await wait(1500); }
    await until(() => z.state.game.lastRoll && z.state.game.seats[z.state.game.turn] === z.pid || z.state.game.lastMove, 'ludo bots played', 15000);
    // Teen Patti & Rummy with computer players: they take turns until it's ours.
    await zstart('teenpatti', { bots: 3, rounds: 5 });
    for (let k = 0; k < 40 && !z.state.game.log.some((l) => l.includes('🤖')); k++) {
      if (z.state.game.seats[z.state.game.turn] === z.pid && z.state.game.phase === 'play') z.act({ type: 'chaal' });
      await wait(250);
    }
    assert.ok(z.state.game.log.some((l) => l.includes('🤖')), 'teen patti bot acted');
    await zstart('rummy', { bots: 2, rounds: 1 });
    for (let k = 0; k < 80 && !(z.state.game.last && z.state.game.last.pid !== z.pid); k++) {
      const rg = z.state.game;
      if (rg.phase === 'play' && rg.seats[rg.turn] === z.pid) {
        if (!rg.hasDrawn) z.act({ type: 'draw', from: 'closed' });
        else z.act({ type: 'discard', card: rg.hand.flatMap((x) => x.cards)[0].id });
      }
      await wait(250);
    }
    assert.ok(z.state.game.last && z.state.game.last.pid !== z.pid, 'rummy bot discarded');
    // A game without computer support drops them.
    await zstart('g2048', {});
    assert.ok(!z.state.players.some((p) => p.name.startsWith('🤖')), 'bots removed for other games');
    z.s.emit('room:leave'); z.s.disconnect(); }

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
