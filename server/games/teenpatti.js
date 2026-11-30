const { shuffle, optNum } = require('./util');

// Teen Patti with pretend chips (no real money). Everyone antes a boot, gets 3 cards and starts "blind".
// On your turn: Chaal (bet), Raise (double the stake), See your cards, Pack (fold), or Show when 2 are left.
// Blind players bet 1× the stake, seen players 2×. Last player standing, or the best hand at Show, wins the pot.
// Hands: Trail > Pure sequence > Sequence > Colour > Pair > High card. A-K-Q is the top sequence, A-2-3 the second.
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♦', '♣'];
const START_CHIPS = 1000;
const BOOT = 10;
const MAX_STAKE = 160; // blind stake cap, keeps hands from running away
const TURN_MS = 30_000;
const SHOW_MS = 7_000;
const NAMES = ['High card', 'Pair', 'Colour', 'Sequence', 'Pure sequence', 'Trail'];

// Score a hand as [category, tiebreakers…] for comparison.
function handValue(cards) {
  const v = cards.map((c) => RANKS.indexOf(c.rank)).sort((a, b) => b - a);
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const trail = v[0] === v[2];
  const pair = !trail && (v[0] === v[1] || v[1] === v[2]);
  let seq = null;
  if (v[0] - 1 === v[1] && v[1] - 1 === v[2]) seq = v[0] === 12 ? 100 : v[0]; // A-K-Q highest
  if (v[0] === 12 && v[1] === 1 && v[2] === 0) seq = 99; // A-2-3 second highest
  if (trail) return [5, v[0]];
  if (seq !== null && flush) return [4, seq];
  if (seq !== null) return [3, seq];
  if (flush) return [2, ...v];
  if (pair) { const p = v[0] === v[1] ? v[0] : v[1]; const k = v[0] === v[1] ? v[2] : v[0]; return [1, p, k]; }
  return [0, ...v];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };

const inHand = (g) => g.seats.filter((id) => !g.packed[id]);

function deal(room, g) {
  room.clearTimers();
  g.handNo++;
  const live = g.seats.filter((id) => g.chips[id] >= BOOT && room.player(id)?.connected);
  if (live.length < 2) return finish(room, g);
  const deck = shuffle(RANKS.flatMap((r) => SUITS.map((s) => ({ rank: r, suit: s }))));
  g.cards = {};
  g.seen = {};
  g.packed = {};
  g.pot = 0;
  g.stake = BOOT;
  g.reveal = null;
  g.seats.forEach((id) => {
    if (!live.includes(id)) { g.packed[id] = true; return; }
    g.cards[id] = [deck.pop(), deck.pop(), deck.pop()];
    g.chips[id] -= BOOT;
    g.pot += BOOT;
  });
  g.phase = 'play';
  g.dealer = (g.dealer + 1) % g.seats.length;
  g.turn = g.dealer;
  nextTurn(room, g, false);
  g.log = [`Hand ${g.handNo}: everyone put ${BOOT} in the pot`];
}

function nextTurn(room, g, advance = true) {
  const n = g.seats.length;
  let t = g.turn;
  for (let k = 0; k < n; k++) {
    t = (t + (advance || k ? 1 : 0)) % n;
    if (!g.packed[g.seats[t]]) break;
  }
  g.turn = t;
  room.clearTimers();
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => { act(room, g, g.seats[g.turn], { type: 'pack' }, true); room.broadcast(); }, TURN_MS);
}

function winHand(room, g, winner, why) {
  room.clearTimers();
  g.chips[winner] += g.pot;
  g.log.push(`${room.name(winner)} wins ${g.pot} chips${why ? ` (${why})` : ''}`);
  room.system(`💰 ${room.name(winner)} wins the pot of ${g.pot}${why ? `, ${why}` : ''}!`, 'good');
  g.pot = 0;
  g.phase = 'showdown';
  g.endsAt = Date.now() + SHOW_MS;
  syncScores(room, g);
  room.setTimer(() => { if (g.handNo >= g.hands) finish(room, g); else { deal(room, g); room.broadcast(); } }, SHOW_MS);
}

function syncScores(room, g) {
  g.seats.forEach((id) => { const p = room.player(id); if (p) p.score = g.chips[id] - START_CHIPS; });
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  syncScores(room, g);
  g.results = g.seats.filter((id) => room.player(id)).map((id) => ({ id, name: room.name(id), color: room.player(id).color, score: g.chips[id] }))
    .sort((a, b) => b.score - a.score);
  room.system(`🏆 ${g.results[0]?.name} ends with the most chips (${g.results[0]?.score})!`, 'good');
  room.broadcast();
}

function act(room, g, pid, data, auto) {
  if (g.phase !== 'play' || g.seats[g.turn] !== pid) return;
  const name = room.name(pid);
  const mult = g.seen[pid] ? 2 : 1;
  if (data.type === 'see') {
    if (g.seen[pid]) return;
    g.seen[pid] = true;
    g.log.push(`${name} looked at their cards 👀`);
    return room.broadcast(); // still their turn
  }
  if (data.type === 'pack') {
    g.packed[pid] = true;
    g.log.push(`${name} ${auto ? 'ran out of time and packed' : 'packed'} 🏳️`);
    const left = inHand(g);
    if (left.length === 1) return winHand(room, g, left[0], 'everyone else packed');
    return nextTurn(room, g);
  }
  if (data.type === 'chaal' || data.type === 'raise') {
    if (data.type === 'raise' && g.stake < MAX_STAKE) g.stake = Math.min(MAX_STAKE, g.stake * 2);
    const bet = g.stake * mult;
    if (g.chips[pid] < bet) return room.system('Not enough chips for that, try Show or Pack.', 'warn', [pid]);
    g.chips[pid] -= bet;
    g.pot += bet;
    g.log.push(`${name} ${data.type === 'raise' ? 'raised' : 'played chaal'}: ${bet} ${g.seen[pid] ? '(seen)' : '(blind)'}`);
    syncScores(room, g);
    return nextTurn(room, g);
  }
  if (data.type === 'show') {
    const left = inHand(g);
    if (left.length !== 2) return;
    const bet = g.stake * mult;
    const pay = Math.min(bet, g.chips[pid]);
    g.chips[pid] -= pay;
    g.pot += pay;
    const [a, b] = left;
    const va = handValue(g.cards[a]), vb = handValue(g.cards[b]);
    const c = cmp(va, vb);
    // On a tie, the player who asked for the show loses.
    const winner = c > 0 ? a : c < 0 ? b : left.find((id) => id !== pid);
    g.reveal = { [a]: NAMES[va[0]], [b]: NAMES[vb[0]] };
    g.log.push(`${name} asked for a SHOW`);
    return winHand(room, g, winner, NAMES[handValue(g.cards[winner])[0]]);
  }
}

module.exports = {
  title: 'Teen Patti',
  minPlayers: 2,
  handValue, cmp,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 6);
    return { seats, chips: Object.fromEntries(seats.map((id) => [id, START_CHIPS])), hands: optNum(room, 'rounds', [5, 10, 20], 10), handNo: 0, dealer: -1, turn: 0, log: [], packed: {}, seen: {}, cards: {} };
  },
  start(room, g) { syncScores(room, g); deal(room, g); },
  bots: true,
  maxBots: 5,
  // Computer player: plays blind for a while, looks, then bets by hand strength (with a little bluffing).
  botAct(room, g) {
    if (g.phase !== 'play') return;
    const pid = g.seats[g.turn];
    if (!room.isBot(pid) || g.packed[pid]) return;
    const go = (type) => module.exports.action(room, g, pid, { type });
    const left = inHand(g).length;
    if (!g.seen[pid] && (g.stake >= 40 || Math.random() < 0.3)) return go('see');
    const bet = g.stake * (g.seen[pid] ? 2 : 1);
    if (g.chips[pid] < bet) return go(left === 2 ? 'show' : 'pack');
    if (!g.seen[pid]) return go('chaal');
    const [cat, top] = handValue(g.cards[pid]);
    const bluff = Math.random() < 0.12;
    if (cat === 0 && top < 10 && g.stake >= 20 && !bluff && Math.random() < 0.75) return go('pack');
    if (left === 2 && (cat >= 1 || (top >= 11 && Math.random() < 0.4))) return go('show');
    if ((cat >= 2 || bluff) && g.stake < MAX_STAKE && Math.random() < 0.5) return go('raise');
    return go('chaal');
  },
  leave(room, g, pid) {
    if (!g.seats.includes(pid) || g.phase === 'over') return;
    if (g.phase === 'play' && !g.packed[pid]) {
      g.packed[pid] = true;
      const left = inHand(g);
      if (left.length === 1) winHand(room, g, left[0], 'everyone else left or packed');
      else if (g.seats[g.turn] === pid) nextTurn(room, g);
    }
  },
  action(room, g, pid, data) { act(room, g, pid, data); room.broadcast(); },
  view(room, g, pid) {
    const show = g.phase === 'showdown' || g.phase === 'over';
    const myTurn = g.phase === 'play' && g.seats[g.turn] === pid;
    const mult = g.seen[pid] ? 2 : 1;
    return {
      phase: g.phase, seats: g.seats, turn: g.turn, chips: g.chips, pot: g.pot, stake: g.stake, handNo: g.handNo, hands: g.hands,
      seen: g.seen, packed: g.packed, endsAt: g.endsAt, log: g.log.slice(-6), maxStake: MAX_STAKE,
      // You only see your own cards once you choose to "see" them; at a show, both finalists' cards are revealed.
      myCards: g.seen[pid] || show ? g.cards[pid] || null : null,
      shown: show && g.reveal ? Object.fromEntries(Object.keys(g.reveal).map((id) => [id, { cards: g.cards[id], hand: g.reveal[id] }])) : null,
      myHand: (g.seen[pid] || show) && g.cards[pid] ? NAMES[handValue(g.cards[pid])[0]] : null,
      can: myTurn ? {
        see: !g.seen[pid], chaal: g.stake * mult, raise: g.stake < MAX_STAKE ? Math.min(MAX_STAKE, g.stake * 2) * mult : null,
        show: inHand(g).length === 2 ? g.stake * mult : null,
      } : null,
      results: g.results || null,
    };
  },
};
