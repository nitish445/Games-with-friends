const { SCENES, HOTSEAT, TRIOS, WHO_PROMPTS, PHRASES } = require('./batch3-content');
const { shuffle, standings, optNum } = require('./util');

const clean = (t, max = 120) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const live = (room, ids) => ids.filter((id) => room.player(id)?.connected);
function over(room, g, msg) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(msg(g.results[0]?.name), 'good');
  room.broadcast();
}

// ======================= Caption This =======================
// Everyone writes a caption for the same scene; then everyone votes (anonymously) for the funniest one.
// +1 point per vote, +1 bonus for the round's top caption.
const CAP_WRITE = 70_000, CAP_VOTE = 35_000, CAP_RESULT = 8_000;
const caption = {
  title: 'Caption This',
  minPlayers: 3,
  create: (room) => ({ deck: shuffle(SCENES).slice(0, optNum(room, 'rounds', [3, 5, 8], 5)), round: 0, order: room.connectedIds() }),
  start(room, g) { this.next(room, g); },
  next(room, g) {
    room.clearTimers();
    if (g.round >= g.deck.length) return over(room, g, (n) => `🏆 ${n} is the caption king!`);
    g.scene = g.deck[g.round++];
    g.caps = {}; g.votes = {}; g.tokens = {}; g.phase = 'write';
    g.endsAt = Date.now() + CAP_WRITE;
    room.setTimer(() => this.toVote(room, g), CAP_WRITE);
    room.broadcast();
  },
  toVote(room, g) {
    room.clearTimers();
    const ids = Object.keys(g.caps);
    if (ids.length < 2) { room.system('Not enough captions, next scene!', 'warn'); return this.next(room, g); }
    g.list = shuffle(ids);
    g.phase = 'vote';
    g.endsAt = Date.now() + CAP_VOTE;
    room.setTimer(() => this.result(room, g), CAP_VOTE);
    room.broadcast();
  },
  result(room, g) {
    room.clearTimers();
    g.tally = {};
    Object.values(g.votes).forEach((id) => { g.tally[id] = (g.tally[id] || 0) + 1; });
    const best = Math.max(0, ...Object.values(g.tally));
    g.gains = {};
    for (const [id, n] of Object.entries(g.tally)) { g.gains[id] = n + (n === best ? 1 : 0); room.addScore(id, g.gains[id]); }
    const winners = Object.keys(g.tally).filter((id) => g.tally[id] === best);
    if (best) room.system(`😂 Top caption: “${g.caps[winners[0]]}” by ${winners.map((id) => room.name(id)).join(' & ')}`, 'good');
    g.phase = 'result';
    g.endsAt = Date.now() + CAP_RESULT;
    room.setTimer(() => this.next(room, g), CAP_RESULT);
    room.broadcast();
  },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g) { this.sync(room, g); },
  sync(room, g) {
    const ps = live(room, g.order);
    if (g.phase === 'write' && ps.every((id) => g.caps[id])) this.toVote(room, g);
    else if (g.phase === 'vote' && ps.filter((id) => g.list.some((x) => x !== id)).every((id) => g.votes[id])) this.result(room, g);
    else room.broadcast();
  },
  action(room, g, pid, data) {
    if (data.type === 'caption' && g.phase === 'write') {
      const t = clean(data.text, 140);
      if (!t) return;
      g.caps[pid] = t;
      this.sync(room, g);
    } else if (data.type === 'vote' && g.phase === 'vote' && g.caps[data.id] && data.id !== pid && !g.votes[pid]) {
      g.votes[pid] = data.id;
      this.sync(room, g);
    }
  },
  view(room, g, pid) {
    const shown = g.phase === 'result';
    return {
      phase: g.phase, round: g.round, rounds: g.deck.length, scene: g.scene, endsAt: g.endsAt,
      mine: g.caps?.[pid] || null, written: Object.keys(g.caps || {}), voted: Object.keys(g.votes || {}), myVote: g.votes?.[pid] || null,
      list: g.phase === 'vote' || shown ? g.list.map((id) => ({ id: id === pid || shown ? id : null, key: id, text: g.caps[id], votes: shown ? g.tally[id] || 0 : null, gain: shown ? g.gains[id] || 0 : null })) : null,
      results: g.results || null,
    };
  },
};
// The UI needs a stable key to vote with, but must not learn the author: map keys to opaque tokens.
caption.view = ((base) => function view(room, g, pid) {
  const v = base.call(this, room, g, pid);
  if (v.list) {
    g.tokens = g.tokens || {};
    v.list = v.list.map((x) => { const t = g.tokens[x.key] || (g.tokens[x.key] = Math.random().toString(36).slice(2, 9)); return { ...x, key: t }; });
  }
  return v;
})(caption.view);
caption.action = ((base) => function action(room, g, pid, data) {
  if (data.type === 'vote') data = { ...data, id: Object.keys(g.tokens || {}).find((id) => g.tokens[id] === data.key) };
  return base.call(this, room, g, pid, data);
})(caption.action);

// ======================= Hot Seat =======================
// One player sits in the hot seat. Everyone answers a question about them; they answer it too.
// Then the hot-seat player picks which guesses were right (+2 each; they get +1 per friend who knows them).
const HS_WRITE = 60_000, HS_PICK = 40_000, HS_RESULT = 8_000;
const hotseat = {
  title: 'Hot Seat',
  minPlayers: 2,
  create: (room) => {
    const order = shuffle(room.connectedIds());
    const laps = optNum(room, 'rounds', [1, 2], 1);
    return { order, turns: Array.from({ length: laps }, () => order).flat(), turn: 0, questions: shuffle(HOTSEAT) };
  },
  start(room, g) { this.next(room, g); },
  next(room, g) {
    room.clearTimers();
    while (g.turn < g.turns.length && !room.player(g.turns[g.turn])?.connected) g.turn++;
    if (g.turn >= g.turns.length) return over(room, g, (n) => `🏆 ${n} knows everyone best!`);
    g.hot = g.turns[g.turn];
    g.question = g.questions[g.turn % g.questions.length].replace('{name}', room.name(g.hot));
    g.answers = {}; g.picks = []; g.phase = 'write';
    g.endsAt = Date.now() + HS_WRITE;
    room.setTimer(() => this.toPick(room, g), HS_WRITE);
    room.broadcast();
  },
  toPick(room, g) {
    room.clearTimers();
    if (!room.player(g.hot)?.connected || Object.keys(g.answers).filter((id) => id !== g.hot).length === 0) { g.turn++; return this.next(room, g); }
    g.phase = 'pick';
    g.endsAt = Date.now() + HS_PICK;
    room.setTimer(() => this.result(room, g), HS_PICK);
    room.broadcast();
  },
  result(room, g) {
    room.clearTimers();
    g.gains = {};
    for (const id of g.picks) { g.gains[id] = 2; room.addScore(id, 2); }
    if (g.picks.length) { g.gains[g.hot] = g.picks.length; room.addScore(g.hot, g.picks.length); }
    room.system(g.picks.length ? `🔥 ${g.picks.map((id) => room.name(id)).join(', ')} know${g.picks.length === 1 ? 's' : ''} ${room.name(g.hot)} well!` : `😅 Nobody knows ${room.name(g.hot)}!`, g.picks.length ? 'good' : 'warn');
    g.phase = 'result';
    g.endsAt = Date.now() + HS_RESULT;
    room.setTimer(() => { g.turn++; this.next(room, g); }, HS_RESULT);
    room.broadcast();
  },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) {
    if (pid === g.hot && g.phase !== 'result') { g.turn++; return this.next(room, g); }
    if (g.phase === 'write' && live(room, g.order).every((id) => g.answers[id])) this.toPick(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'answer' && g.phase === 'write') {
      const t = clean(data.text, 100);
      if (!t) return;
      g.answers[pid] = t;
      if (live(room, g.order).every((id) => g.answers[id])) this.toPick(room, g); else room.broadcast();
    } else if (data.type === 'pick' && g.phase === 'pick' && pid === g.hot) {
      g.picks = [...new Set((Array.isArray(data.ids) ? data.ids : []).filter((id) => id !== g.hot && g.answers[id]))];
      this.result(room, g);
    }
  },
  view(room, g, pid) {
    const open = g.phase !== 'write';
    return {
      phase: g.phase, hot: g.hot, question: g.question, endsAt: g.endsAt, turn: g.turn + 1, turns: g.turns.length,
      mine: g.answers?.[pid] || null, written: Object.keys(g.answers || {}),
      answers: open ? Object.entries(g.answers).map(([id, text]) => ({ id, text })) : null,
      picks: g.phase === 'result' ? g.picks : null, gains: g.phase === 'result' ? g.gains : null,
      results: g.results || null,
    };
  },
};

// ======================= Marry Date Avoid =======================
// Three silly things; give each one 💍 Marry, 🌹 Date or 🏃 Avoid (one each).
// +1 for every item where you picked what most people picked.
const MDA_PICK = 30_000, MDA_RESULT = 9_000;
const CHOICES = ['marry', 'date', 'avoid'];
const mda = {
  title: 'Marry Date Avoid',
  minPlayers: 2,
  create: (room) => ({ deck: shuffle(TRIOS).slice(0, optNum(room, 'rounds', [5, 8, 12], 8)), round: 0, order: room.connectedIds() }),
  start(room, g) { this.next(room, g); },
  next(room, g) {
    room.clearTimers();
    if (g.round >= g.deck.length) return over(room, g, (n) => `🏆 ${n} thinks most like the group!`);
    g.items = shuffle(g.deck[g.round++]);
    g.picks = {}; g.phase = 'pick';
    g.endsAt = Date.now() + MDA_PICK;
    room.setTimer(() => this.result(room, g), MDA_PICK);
    room.broadcast();
  },
  result(room, g) {
    if (g.phase !== 'pick') return;
    room.clearTimers();
    // counts[item][choice]
    g.counts = g.items.map((_, i) => Object.fromEntries(CHOICES.map((c) => [c, Object.values(g.picks).filter((p) => p[i] === c).length])));
    g.gains = {};
    for (const [id, p] of Object.entries(g.picks)) {
      let pts = 0;
      g.items.forEach((_, i) => { const top = Math.max(...Object.values(g.counts[i])); if (g.counts[i][p[i]] === top) pts++; });
      if (Object.keys(g.picks).length > 1 && pts) { g.gains[id] = pts; room.addScore(id, pts); }
    }
    g.phase = 'result';
    g.endsAt = Date.now() + MDA_RESULT;
    room.setTimer(() => this.next(room, g), MDA_RESULT);
    room.broadcast();
  },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g) { if (g.phase === 'pick' && live(room, g.order).every((id) => g.picks[id])) this.result(room, g); },
  action(room, g, pid, data) {
    if (data.type !== 'pick' || g.phase !== 'pick' || g.picks[pid] || !Array.isArray(data.picks)) return;
    const p = data.picks.slice(0, 3);
    if (p.length !== 3 || CHOICES.some((c) => !p.includes(c))) return;
    g.picks[pid] = p;
    if (live(room, g.order).every((id) => g.picks[id])) this.result(room, g); else room.broadcast();
  },
  view(room, g, pid) {
    const shown = g.phase === 'result';
    return {
      phase: g.phase, round: g.round, rounds: g.deck.length, items: g.items, endsAt: g.endsAt,
      mine: g.picks?.[pid] || null, done: Object.keys(g.picks || {}),
      counts: shown ? g.counts : null, all: shown ? g.picks : null, gains: shown ? g.gains : null, results: g.results || null,
    };
  },
};

// ======================= Kaun Hai Ye? =======================
// Everyone answers a personal prompt. Then each answer is shown and everyone guesses who wrote it.
// Right guess = +1. The writer gets +1 for every person they fooled.
const WHO_WRITE = 60_000, WHO_GUESS = 20_000, WHO_REVEAL = 5_000;
const whowrote = {
  title: 'Kaun Hai Ye?',
  minPlayers: 3,
  create: (room) => ({ prompts: shuffle(WHO_PROMPTS).slice(0, optNum(room, 'rounds', [1, 2, 3], 2)), round: 0, order: room.connectedIds() }),
  start(room, g) { this.next(room, g); },
  next(room, g) {
    room.clearTimers();
    if (g.round >= g.prompts.length) return over(room, g, (n) => `🏆 ${n} knows the gang best!`);
    g.prompt = g.prompts[g.round++];
    g.answers = {}; g.phase = 'write';
    g.endsAt = Date.now() + WHO_WRITE;
    room.setTimer(() => this.toGuess(room, g), WHO_WRITE);
    room.broadcast();
  },
  toGuess(room, g) {
    room.clearTimers();
    g.queue = shuffle(Object.keys(g.answers));
    if (g.queue.length < 2) { room.system('Not enough answers, next prompt!', 'warn'); return this.next(room, g); }
    g.qi = 0;
    this.ask(room, g);
  },
  ask(room, g) {
    room.clearTimers();
    if (g.qi >= g.queue.length) return this.next(room, g);
    g.author = g.queue[g.qi];
    g.guesses = {}; g.phase = 'guess';
    g.endsAt = Date.now() + WHO_GUESS;
    room.setTimer(() => this.reveal(room, g), WHO_GUESS);
    room.broadcast();
  },
  reveal(room, g) {
    if (g.phase !== 'guess') return;
    room.clearTimers();
    g.gains = {};
    let fooled = 0;
    for (const [id, guess] of Object.entries(g.guesses)) {
      if (guess === g.author) { g.gains[id] = 1; room.addScore(id, 1); } else fooled++;
    }
    if (fooled) { g.gains[g.author] = fooled; room.addScore(g.author, fooled); }
    g.phase = 'reveal';
    g.endsAt = Date.now() + WHO_REVEAL;
    room.setTimer(() => { g.qi++; this.ask(room, g); }, WHO_REVEAL);
    room.broadcast();
  },
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g) { this.sync(room, g); },
  sync(room, g) {
    const ps = live(room, g.order);
    if (g.phase === 'write' && ps.every((id) => g.answers[id])) this.toGuess(room, g);
    else if (g.phase === 'guess' && ps.filter((id) => id !== g.author).every((id) => g.guesses[id])) this.reveal(room, g);
    else room.broadcast();
  },
  action(room, g, pid, data) {
    if (data.type === 'answer' && g.phase === 'write') {
      const t = clean(data.text, 120);
      if (!t) return;
      g.answers[pid] = t;
      this.sync(room, g);
    } else if (data.type === 'guess' && g.phase === 'guess' && pid !== g.author && !g.guesses[pid] && g.answers[data.id] !== undefined) {
      g.guesses[pid] = data.id;
      this.sync(room, g);
    }
  },
  view(room, g, pid) {
    const rev = g.phase === 'reveal';
    return {
      phase: g.phase, round: g.round, rounds: g.prompts.length, prompt: g.prompt, endsAt: g.endsAt,
      mine: g.answers?.[pid] || null, written: Object.keys(g.answers || {}),
      text: g.phase === 'guess' || rev ? g.answers[g.author] : null, isMine: g.author === pid && g.phase !== 'write',
      suspects: g.answers ? Object.keys(g.answers) : [], n: (g.qi || 0) + 1, of: g.queue?.length || 0,
      myGuess: g.guesses?.[pid] || null, guessed: Object.keys(g.guesses || {}),
      author: rev ? g.author : null, guesses: rev ? g.guesses : null, gains: rev ? g.gains : null,
      results: g.results || null,
    };
  },
};

// ======================= Broken Telephone =======================
// Write a phrase → the next player draws it → the next describes the drawing → the next draws that… and so on.
// Then watch every chain unfold. Tap ❤️ on your favourite entries: each heart is +1 for its author.
const TEL_MS = { write: 50_000, draw: 80_000, guess: 40_000 };
const MAX_IMG = 160_000;
const telephone = {
  title: 'Broken Telephone',
  minPlayers: 3,
  create(room) {
    const order = shuffle(room.connectedIds());
    return { order, chains: order.map((id) => ({ owner: id, entries: [] })), step: 0, steps: Math.min(order.length, 8), hearts: {}, suggestions: {} };
  },
  start(room, g) { this.begin(room, g); },
  kind: (step) => (step === 0 ? 'write' : step % 2 ? 'draw' : 'guess'),
  // Player i works on chain (i - step) mod n at each step.
  chainOf(g, pid) { const i = g.order.indexOf(pid); return i < 0 ? null : g.chains[(i - g.step + g.order.length * 8) % g.order.length]; },
  begin(room, g) {
    room.clearTimers();
    const kind = this.kind(g.step);
    g.phase = kind;
    if (kind === 'write') g.order.forEach((id) => { g.suggestions[id] = shuffle(PHRASES).slice(0, 3); });
    g.endsAt = Date.now() + TEL_MS[kind];
    room.setTimer(() => this.endStep(room, g), TEL_MS[kind]);
    room.broadcast();
  },
  endStep(room, g) {
    room.clearTimers();
    const kind = this.kind(g.step);
    // Fill anything missing so every chain keeps going.
    g.order.forEach((id) => {
      const ch = this.chainOf(g, id);
      if (!ch.entries[g.step]) ch.entries[g.step] = kind === 'draw' ? { by: id, img: null } : { by: id, text: kind === 'write' ? g.suggestions[id]?.[0] || 'A mystery' : '(no guess)' };
    });
    g.step++;
    if (g.step >= g.steps) {
      g.phase = 'reveal';
      g.showChain = 0;
      g.showStep = 0;
      room.system('📞 Let’s see how the messages changed!', 'good');
      return room.broadcast();
    }
    this.begin(room, g);
  },
  done(room, g) { return live(room, g.order).every((id) => this.chainOf(g, id).entries[g.step]); },
  join() {},
  leave(room, g) { if (['write', 'draw', 'guess'].includes(g.phase) && this.done(room, g)) this.endStep(room, g); },
  action(room, g, pid, data) {
    if (data.type === 'submit' && g.phase === this.kind(g.step) && g.order.includes(pid)) {
      const ch = this.chainOf(g, pid);
      if (ch.entries[g.step]) return;
      if (g.phase === 'draw') {
        const img = typeof data.img === 'string' && data.img.length < MAX_IMG && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data.img) ? data.img : null;
        ch.entries[g.step] = { by: pid, img };
      } else {
        const t = clean(data.text, 80);
        if (!t) return;
        ch.entries[g.step] = { by: pid, text: t };
      }
      if (this.done(room, g)) this.endStep(room, g); else room.broadcast();
    } else if (data.type === 'next' && g.phase === 'reveal' && (pid === room.hostId || pid === g.chains[g.showChain].owner)) {
      if (g.showStep < g.steps - 1) g.showStep++;
      else if (g.showChain < g.chains.length - 1) { g.showChain++; g.showStep = 0; }
      else return over(room, g, (n) => `🏆 ${n} got the most hearts!`);
      room.broadcast();
    } else if (data.type === 'heart' && g.phase === 'reveal') {
      const key = `${g.showChain}:${Number(data.step)}`;
      const e = g.chains[g.showChain].entries[Number(data.step)];
      if (!e || e.by === pid || Number(data.step) > g.showStep) return;
      g.hearts[key] = g.hearts[key] || [];
      if (g.hearts[key].includes(pid)) return;
      g.hearts[key].push(pid);
      room.addScore(e.by, 1);
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const base = { phase: g.phase, step: g.step, steps: g.steps, endsAt: g.endsAt, results: g.results || null, host: room.hostId };
    if (g.phase === 'reveal' || g.phase === 'over') {
      const ch = g.chains[g.showChain];
      return {
        ...base, showChain: g.showChain, chains: g.chains.length, owner: ch.owner, showStep: g.showStep,
        entries: g.phase === 'over' ? [] : ch.entries.slice(0, g.showStep + 1).map((e, s) => ({ ...e, hearts: g.hearts[`${g.showChain}:${s}`] || [] })),
      };
    }
    const ch = this.chainOf(g, pid);
    const prev = ch && g.step > 0 ? ch.entries[g.step - 1] : null;
    return {
      ...base, playing: !!ch, prev: prev ? { text: prev.text ?? null, img: prev.img ?? null } : null,
      submitted: !!ch?.entries[g.step], suggestions: g.phase === 'write' ? g.suggestions[pid] || [] : null,
      waiting: live(room, g.order).filter((id) => !this.chainOf(g, id).entries[g.step]),
    };
  },
};

module.exports = { caption, hotseat, mda, whowrote, telephone };
