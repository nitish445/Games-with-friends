const { shuffle, standings } = require('./util');
const { makeTurns } = require('./turns');

// Color Clash: match the top card by colour or symbol. Skip, Reverse, +2, Wild and Wild +4.
// First to empty their hand wins the round and scores points for the cards left in other hands.
const COLORS = ['red', 'yellow', 'green', 'blue'];
const TURN_MS = 30_000;
const HAND = 7;
const TITLE = 'Color Clash';

function newDeck() {
  let id = 0;
  const deck = [];
  for (const color of COLORS) {
    deck.push({ id: id++, color, value: '0' });
    for (let k = 0; k < 2; k++) {
      for (let n = 1; n <= 9; n++) deck.push({ id: id++, color, value: String(n) });
      for (const v of ['skip', 'reverse', 'draw2']) deck.push({ id: id++, color, value: v });
    }
  }
  for (let k = 0; k < 4; k++) {
    deck.push({ id: id++, color: 'wild', value: 'wild' });
    deck.push({ id: id++, color: 'wild', value: 'wild4' });
  }
  return shuffle(deck);
}

const points = (c) => (/^\d$/.test(c.value) ? Number(c.value) : c.color === 'wild' ? 50 : 20);
const playable = (g, c) => c.color === 'wild' || c.color === g.color || c.value === g.top.value;

function drawCards(g, pid, n) {
  const got = [];
  for (let i = 0; i < n; i++) {
    if (!g.pile.length) {
      // Reshuffle the discard pile (except the top card) into a new draw pile.
      g.pile = shuffle(g.discard.splice(0, g.discard.length - 1));
      if (!g.pile.length) break;
    }
    const c = g.pile.pop();
    g.hands[pid].push(c);
    got.push(c);
  }
  return got;
}

function step(g, n = 1) {
  const len = g.seats.length;
  g.turn = (((g.turn + g.dir * n) % len) + len) % len;
}

const turns = makeTurns({
  turnMs: TURN_MS,
  onTimeout(room, g) {
    const pid = turns.current(g);
    if (!g.drew) drawCards(g, pid, 1);
    g.drew = false;
    g.last = { id: pid, text: `${room.name(pid)} ran out of time and drew a card` };
    step(g);
    turns.startTimer(room, g);
    room.broadcast();
  },
});

function play(room, g, pid, card, chosen) {
  g.hands[pid] = g.hands[pid].filter((c) => c.id !== card.id);
  g.discard.push(card);
  g.top = card;
  g.color = card.color === 'wild' ? chosen : card.color;
  g.drew = false;
  const name = room.name(pid);
  const label = { skip: 'Skip', reverse: 'Reverse', draw2: '+2', wild: 'Wild', wild4: 'Wild +4' }[card.value] || card.value;
  g.last = { id: pid, text: `${name} played ${card.color === 'wild' ? '' : card.color + ' '}${label}${card.color === 'wild' ? ` → ${chosen}` : ''}` };

  if (!g.hands[pid].length) {
    const pts = Object.entries(g.hands).reduce((s, [id, h]) => (id === pid ? s : s + h.reduce((a, c) => a + points(c), 0)), 0);
    room.addScore(pid, pts);
    room.clearTimers();
    g.phase = 'over';
    g.winner = pid;
    g.results = standings(room);
    room.system(`🏆 ${name} emptied their hand and wins ${pts} points!`, 'good');
    return;
  }
  if (g.hands[pid].length === 1) room.system(`🔥 ${name} has ONE card left!`, 'warn');

  const two = g.seats.length === 2;
  if (card.value === 'reverse') { g.dir *= -1; step(g, two ? 2 : 1); }
  else if (card.value === 'skip') step(g, 2);
  else if (card.value === 'draw2' || card.value === 'wild4') {
    step(g);
    const victim = turns.current(g);
    drawCards(g, victim, card.value === 'draw2' ? 2 : 4);
    g.last.text += `. ${room.name(victim)} draws ${card.value === 'draw2' ? 2 : 4}!`;
    step(g);
  } else step(g);
  turns.startTimer(room, g);
}

module.exports = {
  title: TITLE,
  minPlayers: 2,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 10);
    const g = { seats, turn: 0, dir: 1, phase: 'play', pile: newDeck(), discard: [], hands: {}, drew: false, last: null };
    seats.forEach((id) => { g.hands[id] = []; drawCards(g, id, HAND); });
    // The first card is always a number card.
    let first;
    do { first = g.pile.pop(); if (!/^\d$/.test(first.value)) g.pile.unshift(first); } while (!/^\d$/.test(first.value));
    g.discard.push(first);
    g.top = first;
    g.color = first.color;
    return g;
  },
  start: (room, g) => turns.startTimer(room, g),
  leave(room, g, pid) {
    if (g.phase !== 'play' || !g.seats.includes(pid)) return;
    g.pile.unshift(...(g.hands[pid] || []));
    delete g.hands[pid];
    if (turns.current(g) === pid) g.drew = false;
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || turns.current(g) !== pid) return;
    if (data.type === 'play') {
      const card = g.hands[pid].find((c) => c.id === Number(data.id));
      if (!card || !playable(g, card)) return;
      if (g.drew && card.id !== g.drewId) return; // after drawing, only the drawn card may be played
      if (card.color === 'wild' && !COLORS.includes(data.color)) return;
      play(room, g, pid, card, data.color);
      room.broadcast();
    } else if (data.type === 'draw' && !g.drew) {
      const [c] = drawCards(g, pid, 1);
      g.last = { id: pid, text: `${room.name(pid)} drew a card` };
      if (c && playable(g, c)) { g.drew = true; g.drewId = c.id; }
      else { step(g); turns.startTimer(room, g); }
      room.broadcast();
    } else if (data.type === 'pass' && g.drew) {
      g.drew = false;
      step(g);
      turns.startTimer(room, g);
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const mine = g.hands[pid] || [];
    const myTurn = g.phase === 'play' && turns.current(g) === pid;
    const order = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    return {
      phase: g.phase,
      seats: g.seats,
      turn: g.turn,
      dir: g.dir,
      top: g.top,
      color: g.color,
      counts: Object.fromEntries(g.seats.map((id) => [id, g.hands[id]?.length ?? 0])),
      hand: [...mine].sort((a, b) => order[a.color] - order[b.color] || String(a.value).localeCompare(String(b.value), undefined, { numeric: true })),
      playable: myTurn ? mine.filter((c) => playable(g, c) && (!g.drew || c.id === g.drewId)).map((c) => c.id) : [],
      drew: myTurn && g.drew,
      pile: g.pile.length,
      last: g.last,
      endsAt: g.endsAt,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
