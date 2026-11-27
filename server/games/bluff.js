const { shuffle, standings } = require('./util');
const { makeTurns } = require('./turns');

// Bluff (a.k.a. Cheat). Ranks go A, 2, 3 … K, A … Each turn you play 1–4 cards face-down and claim
// they're all the current rank. Anyone can call "Bluff!" right after. If the cards weren't all that
// rank, the liar picks up the whole pile; if they were, the caller picks it up. First to empty their hand wins.
const TITLE = 'Bluff';
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const TURN_MS = 30_000;
const CALL_MS = 7_000;
const REVEAL_MS = 4_000;

const turns = makeTurns({
  turnMs: TURN_MS,
  onTimeout(room, g) {
    // Out of time: play one random card automatically.
    const pid = turns.current(g);
    const c = shuffle(g.hands[pid])[0];
    if (c) play(room, g, pid, [c.id]);
    room.broadcast();
  },
});

function deal(ids) {
  let id = 0;
  const deck = [];
  const decks = ids.length > 6 ? 2 : 1;
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (const r of RANKS) deck.push({ id: id++, rank: r, suit: s });
  const hands = Object.fromEntries(ids.map((p) => [p, []]));
  shuffle(deck).forEach((c, i) => hands[ids[i % ids.length]].push(c));
  return hands;
}

function play(room, g, pid, ids) {
  const cards = ids.map((id) => g.hands[pid].find((c) => c.id === id)).filter(Boolean);
  if (!cards.length || cards.length > 4 || new Set(ids).size !== ids.length) return;
  g.hands[pid] = g.hands[pid].filter((c) => !ids.includes(c.id));
  g.pile.push(...cards);
  g.claim = { id: pid, count: cards.length, rank: RANKS[g.rankIdx], cards };
  g.passes = new Set();
  g.phase = 'call';
  g.endsAt = Date.now() + CALL_MS;
  room.clearTimers();
  room.setTimer(() => afterCall(room, g, null), CALL_MS);
  room.system(`🂠 ${room.name(pid)} played ${cards.length} card${cards.length > 1 ? 's' : ''}: “${cards.length} × ${g.claim.rank}”`);
}

function afterCall(room, g, caller) {
  room.clearTimers();
  const claim = g.claim;
  if (caller) {
    const lie = claim.cards.some((c) => c.rank !== claim.rank);
    const loser = lie ? claim.id : caller;
    g.hands[loser].push(...g.pile);
    g.reveal = { caller, liar: claim.id, lie, cards: claim.cards, loser, pileSize: g.pile.length };
    g.pile = [];
    room.system(lie
      ? `🚨 ${room.name(caller)} called Bluff and was RIGHT! ${room.name(claim.id)} picks up the pile.`
      : `😬 ${room.name(caller)} called Bluff but ${room.name(claim.id)} was telling the truth! ${room.name(caller)} picks up the pile.`, lie ? 'good' : 'warn');
    if (lie) room.addScore(caller, 5); else room.addScore(claim.id, 5);
    g.phase = 'reveal';
    g.endsAt = Date.now() + REVEAL_MS;
    room.setTimer(() => next(room, g), REVEAL_MS);
  } else next(room, g);
}

function next(room, g) {
  // Winning: an empty hand that survived the bluff call.
  const winner = g.seats.find((id) => g.hands[id] && !g.hands[id].length);
  if (winner) {
    room.clearTimers();
    room.addScore(winner, 50);
    g.seats.forEach((id) => { if (id !== winner) room.addScore(id, Math.max(0, 20 - g.hands[id].length)); });
    g.phase = 'over';
    g.winner = winner;
    g.results = standings(room);
    room.system(`🏆 ${room.name(winner)} got rid of all their cards and wins Bluff!`, 'good');
    return;
  }
  g.phase = 'play';
  g.claim = null;
  g.reveal = null;
  g.rankIdx = (g.rankIdx + 1) % RANKS.length;
  turns.advance(room, g);
}

module.exports = {
  title: TITLE,
  minPlayers: 2,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 10);
    return { seats, turn: 0, phase: 'play', hands: deal(seats), pile: [], rankIdx: 0, claim: null, reveal: null };
  },
  start: (room, g) => turns.startTimer(room, g),
  leave(room, g, pid) {
    if (g.phase === 'over' || !g.seats.includes(pid)) return;
    g.pile.push(...(g.hands[pid] || []));
    delete g.hands[pid];
    if (g.claim?.id === pid) { g.claim = null; g.phase = 'play'; }
    if (!turns.removeSeat(room, g, pid)) { turns.finish(room, g, TITLE); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (data.type === 'play' && g.phase === 'play' && turns.current(g) === pid && Array.isArray(data.cards)) {
      play(room, g, pid, data.cards.map(Number));
      room.broadcast();
    } else if (data.type === 'call' && g.phase === 'call' && g.seats.includes(pid) && pid !== g.claim.id) {
      afterCall(room, g, pid);
      room.broadcast();
    } else if (data.type === 'pass' && g.phase === 'call' && g.seats.includes(pid) && pid !== g.claim.id) {
      // Everyone (except the player) can wave it through to speed things up.
      g.passes.add(pid);
      if (g.seats.filter((id) => id !== g.claim.id).every((id) => g.passes.has(id))) afterCall(room, g, null);
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const order = Object.fromEntries(RANKS.map((r, i) => [r, i]));
    return {
      phase: g.phase,
      seats: g.seats,
      turn: g.turn,
      rank: RANKS[g.rankIdx],
      counts: Object.fromEntries(g.seats.map((id) => [id, g.hands[id]?.length ?? 0])),
      hand: [...(g.hands[pid] || [])].sort((a, b) => order[a.rank] - order[b.rank] || a.suit.localeCompare(b.suit)),
      pile: g.pile.length,
      claim: g.claim ? { id: g.claim.id, count: g.claim.count, rank: g.claim.rank } : null,
      passed: g.phase === 'call' ? [...(g.passes || [])] : [],
      reveal: g.reveal,
      endsAt: g.endsAt,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
