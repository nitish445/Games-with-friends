const { shuffle, standings, optNum } = require('./util');

// 13-card Indian Rummy. Draw from the closed deck or the open pile, then discard.
// Arrange your 13 cards into sequences and sets; you need at least 2 sequences, one of them pure (no jokers).
// The wild-joker rank (shown face up under the deck) and printed jokers can stand in for any card.
// Finish by declaring: valid = you win the deal; invalid = 80 points and you're out.
// Losers count the cards left outside valid groups (A, K, Q, J = 10). Drop before drawing = 20, later = 40.
// Each deal: everyone scores 80 − their points (winner 80), so lower points = more score.
const SUITS = ['S', 'H', 'D', 'C'];
const TURN_MS = 45_000;
const SHOW_MS = 12_000;
const MAX_PTS = 80;

const value = (c, wild) => (c.s === 'J' || c.r === wild ? 0 : c.r === 1 || c.r > 10 ? 10 : c.r);
const isJoker = (c, wild) => c.s === 'J' || c.r === wild;

function makeDeck(decks) {
  const cards = [];
  let id = 0;
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) for (let r = 1; r <= 13; r++) cards.push({ id: id++, r, s });
    cards.push({ id: id++, r: 0, s: 'J' });
  }
  return shuffle(cards);
}

// ---- Meld checks ----
function isSet(cards, wild) {
  if (cards.length < 3 || cards.length > 4) return false;
  const nat = cards.filter((c) => !isJoker(c, wild));
  if (!nat.length) return true;
  return nat.every((c) => c.r === nat[0].r) && new Set(nat.map((c) => c.s)).size === nat.length;
}
function runFits(ranks, size) {
  // ranks: distinct natural ranks; jokers fill the gaps. Ace may be low (1) or high (14).
  const tryR = (rs) => !rs.length || Math.max(...rs) - Math.min(...rs) + 1 <= size;
  return tryR(ranks) || (ranks.includes(1) && tryR(ranks.map((r) => (r === 1 ? 14 : r))));
}
function isPureSeq(cards) {
  if (cards.length < 3 || cards.some((c) => c.s === 'J')) return false;
  if (!cards.every((c) => c.s === cards[0].s)) return false;
  const rs = cards.map((c) => c.r);
  return new Set(rs).size === rs.length && runFits(rs, cards.length);
}
function isSeq(cards, wild) {
  if (cards.length < 3) return false;
  if (isPureSeq(cards)) return true;
  const nat = cards.filter((c) => !isJoker(c, wild));
  if (!nat.every((c) => c.s === nat[0]?.s)) return false;
  const rs = nat.map((c) => c.r);
  return new Set(rs).size === rs.length && runFits(rs, cards.length);
}
function kindOf(cards, wild) {
  if (isPureSeq(cards)) return 'pure';
  if (isSeq(cards, wild)) return 'seq';
  if (isSet(cards, wild)) return 'set';
  return null;
}

// Points for an arrangement (groups of cards), following the standard rules.
function scoreGroups(groups, wild) {
  const kinds = groups.map((g) => kindOf(g, wild));
  const pure = kinds.filter((k) => k === 'pure').length;
  const seqs = kinds.filter((k) => k === 'pure' || k === 'seq').length;
  const all = groups.flat();
  let pts;
  if (!pure) pts = all.reduce((t, c) => t + value(c, wild), 0);
  else if (seqs < 2) pts = groups.filter((g, i) => kinds[i] !== 'pure').flat().reduce((t, c) => t + value(c, wild), 0);
  else pts = groups.filter((g, i) => !kinds[i]).flat().reduce((t, c) => t + value(c, wild), 0);
  return { pts: Math.min(MAX_PTS, pts), valid: pts === 0 && !!pure && seqs >= 2, kinds };
}

// Best possible arrangement of a hand (minimum points). Exhaustive over all valid melds, with memoisation.
function solve(hand, wild) {
  const n = hand.length;
  const melds = [];
  for (let m = 1; m < 1 << n; m++) {
    let bits = 0;
    for (let x = m; x; x &= x - 1) bits++;
    if (bits < 3) continue;
    const cards = hand.filter((_, i) => m & (1 << i));
    const k = kindOf(cards, wild);
    if (k) melds.push({ m, k, low: m & -m });
  }
  const byLow = new Map();
  for (const md of melds) {
    // index each meld by every card in it, so we can always extend from the lowest free card
    for (let i = 0; i < n; i++) if (md.m & (1 << i)) { if (!byLow.has(i)) byLow.set(i, []); byLow.get(i).push(md); }
  }
  const memo = new Map();
  // Returns best covered value for (remaining mask) for each flag state: key = pure(0/1)*3 + min(seqs,2)
  function rec(mask) {
    if (memo.has(mask)) return memo.get(mask);
    const out = new Map([[0, { v: 0, pick: [] }]]);
    if (mask) {
      let i = 0;
      while (!(mask & (1 << i))) i++;
      const add = (key, v, pick) => { const cur = out.get(key); if (!cur || v > cur.v) out.set(key, { v, pick }); };
      // Leave card i as deadwood
      for (const [key, r] of rec(mask & ~(1 << i))) add(key, r.v, r.pick);
      for (const md of byLow.get(i) || []) {
        if ((md.m & mask) !== md.m) continue;
        const cardsVal = hand.reduce((t, c, j) => t + (md.m & (1 << j) ? value(c, wild) : 0), 0);
        for (const [key, r] of rec(mask & ~md.m)) {
          let pure = key >= 3 ? 1 : 0, seqs = key % 3;
          if (md.k === 'pure') { pure = 1; seqs = Math.min(2, seqs + 1); } else if (md.k === 'seq') seqs = Math.min(2, seqs + 1);
          add(pure * 3 + seqs, r.v + cardsVal, [md, ...r.pick]);
        }
      }
    }
    memo.set(mask, out);
    return out;
  }
  const res = rec((1 << n) - 1);
  // Best arrangement under the real scoring rules.
  let best = null;
  for (const [, r] of res) {
    const used = r.pick.reduce((m, md) => m | md.m, 0);
    const groups = r.pick.map((md) => hand.filter((_, j) => md.m & (1 << j)));
    const rest = hand.filter((_, j) => !(used & (1 << j)));
    if (rest.length) groups.push(rest);
    const s = scoreGroups(groups, wild);
    if (!best || s.pts < best.pts) best = { ...s, groups };
  }
  return best;
}

const order = (c) => (c.s === 'J' ? 99 : SUITS.indexOf(c.s) * 20 + c.r);

function deal(room, g) {
  room.clearTimers();
  const ids = g.order.filter((id) => room.player(id)?.connected);
  g.deck = makeDeck(ids.length > 2 ? 2 : 1);
  g.wildCard = g.deck.pop();
  g.wild = g.wildCard.s === 'J' ? 1 : g.wildCard.r; // a printed joker turned up makes Aces wild
  g.hands = {};
  for (const id of ids) {
    const h = g.deck.splice(0, 13).sort((a, b) => order(a) - order(b));
    g.hands[id] = [...SUITS.map((s) => h.filter((c) => c.s === s)), h.filter((c) => c.s === 'J')].filter((x) => x.length);
  }
  g.open = [g.deck.pop()];
  g.seats = ids;
  g.status = Object.fromEntries(ids.map((id) => [id, 'in']));
  g.drawn = {};
  g.turn = (g.deal - 1) % ids.length;
  g.phase = 'play';
  g.hasDrawn = false;
  g.result = null;
  startTurn(room, g);
}

const inPlay = (g) => g.seats.filter((id) => g.status[id] === 'in');

function startTurn(room, g) {
  room.clearTimers();
  g.hasDrawn = false;
  g.endsAt = Date.now() + TURN_MS;
  const pid = g.seats[g.turn];
  room.setTimer(() => {
    // Out of time: draw (if needed) and throw away the drawn card.
    if (!g.hasDrawn) drawCard(g, pid, 'closed');
    const last = g.hands[pid].flat().find((c) => c.id === g.lastDrawn) || g.hands[pid].flat().pop();
    discard(room, g, pid, last.id);
    room.broadcast();
  }, TURN_MS);
}

function drawCard(g, pid, from) {
  if (!g.deck.length) { const top = g.open.pop(); g.deck = shuffle(g.open); g.open = [top]; }
  const card = from === 'open' ? g.open.pop() : g.deck.pop();
  g.hands[pid].push([card]);
  g.lastDrawn = card.id;
  g.hasDrawn = true;
  g.drawn[pid] = true;
}

function takeOut(g, pid, cardId) {
  for (const grp of g.hands[pid]) {
    const i = grp.findIndex((c) => c.id === cardId);
    if (i >= 0) { const [c] = grp.splice(i, 1); g.hands[pid] = g.hands[pid].filter((x) => x.length); return c; }
  }
  return null;
}

function nextTurn(room, g) {
  const live = inPlay(g);
  if (live.length === 1) return endDeal(room, g, live[0], 'everyone else is out');
  do g.turn = (g.turn + 1) % g.seats.length; while (g.status[g.seats[g.turn]] !== 'in');
  startTurn(room, g);
}

function discard(room, g, pid, cardId) {
  const c = takeOut(g, pid, cardId);
  if (!c) return false;
  g.open.push(c);
  g.last = { pid, card: c };
  nextTurn(room, g);
  return true;
}

function endDeal(room, g, winner, how) {
  room.clearTimers();
  g.phase = 'show';
  const pts = {};
  for (const id of g.seats) {
    if (id === winner) pts[id] = 0;
    else if (g.status[id] === 'dropped') pts[id] = g.dropPts[id];
    else if (g.status[id] === 'wrong') pts[id] = MAX_PTS;
    else { const best = solve(g.hands[id].flat(), g.wild); pts[id] = best.pts; g.hands[id] = best.groups; } // fair: each loser's best arrangement
  }
  for (const id of g.seats) {
    const gain = id === winner ? MAX_PTS : MAX_PTS - pts[id];
    if (gain > 0) room.addScore(id, gain);
  }
  g.result = { winner, how, pts };
  room.system(`🃏 ${room.name(winner)} wins the deal${how ? ` (${how})` : ''}!`, 'good');
  g.endsAt = Date.now() + SHOW_MS;
  room.setTimer(() => {
    if (g.deal >= g.deals) {
      g.phase = 'over';
      g.results = standings(room);
      room.system(`🏆 ${g.results[0]?.name} wins Rummy!`, 'good');
      room.broadcast();
    } else { g.deal++; deal(room, g); room.broadcast(); }
  }, SHOW_MS);
}

module.exports = {
  title: 'Rummy',
  minPlayers: 2,
  solve, kindOf, scoreGroups,
  check: (room) => (room.connectedIds().length > 6 ? 'Rummy is for 2–6 players.' : null),
  bots: true,
  maxBots: 5,
  // Computer player: take the open card only if it helps, throw the card that leaves the fewest points, declare when valid.
  botAct(room, g) {
    if (g.phase !== 'play') return;
    const pid = g.seats[g.turn];
    if (!room.isBot(pid) || g.status[pid] !== 'in') return;
    const act = (data) => module.exports.action(room, g, pid, data);
    const hand = g.hands[pid].flat();
    const bestWithout = (cards) => {
      let best = null;
      for (const c of cards) {
        const rest = cards.filter((x) => x !== c);
        const r = solve(rest, g.wild);
        // Prefer keeping jokers; among equals throw the highest-value card.
        const key = r.pts * 100 - value(c, g.wild) + (isJoker(c, g.wild) ? 1e6 : 0);
        if (!best || key < best.key) best = { key, card: c, res: r };
      }
      return best;
    };
    if (!g.hasDrawn) {
      const top = g.open[g.open.length - 1];
      const now = solve(hand, g.wild).pts;
      const canOpen = top && !(isJoker(top, g.wild) && g.drawn[pid]);
      const withOpen = canOpen ? bestWithout([...hand, top]) : null;
      return act({ type: 'draw', from: withOpen && (withOpen.res.pts < now - 4 || isJoker(top, g.wild)) && withOpen.card.id !== top.id ? 'open' : 'closed' });
    }
    const pickc = bestWithout(hand);
    g.hands[pid] = pickc.res.groups.concat([[pickc.card]]); // keep the bot's hand tidy for the reveal
    if (pickc.res.valid) return act({ type: 'declare', card: pickc.card.id });
    return act({ type: 'discard', card: pickc.card.id });
  },
  create: (room) => ({ order: shuffle(room.connectedIds()).slice(0, 6), deal: 1, deals: optNum(room, 'rounds', [1, 3, 5], 3), dropPts: {} }),
  start(room, g) { deal(room, g); room.broadcast(); },
  leave(room, g, pid) {
    if (g.phase !== 'play' || g.status?.[pid] !== 'in') return;
    g.status[pid] = 'dropped';
    g.dropPts[pid] = MAX_PTS;
    if (g.seats[g.turn] === pid) { if (g.hasDrawn) g.open.push(g.hands[pid].flat().pop()); nextTurn(room, g); }
    else if (inPlay(g).length === 1) endDeal(room, g, inPlay(g)[0], 'everyone else is out');
    room.broadcast();
  },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || !g.hands[pid]) return;
    const mine = g.seats[g.turn] === pid && g.status[pid] === 'in';
    switch (data.type) {
      case 'arrange': {
        // groups: arrays of card ids, must be exactly the cards in hand
        const have = g.hands[pid].flat();
        if (!Array.isArray(data.groups)) return;
        const ids = data.groups.flat().map(Number);
        if (ids.length !== have.length || new Set(ids).size !== ids.length || !ids.every((id) => have.some((c) => c.id === id))) return;
        g.hands[pid] = data.groups.map((grp) => grp.map((id) => have.find((c) => c.id === Number(id)))).filter((x) => x.length).slice(0, 13);
        return room.broadcast();
      }
      case 'auto': {
        g.hands[pid] = solve(g.hands[pid].flat(), g.wild).groups;
        return room.broadcast();
      }
      case 'draw': {
        if (!mine || g.hasDrawn) return;
        if (data.from === 'open') {
          const top = g.open[g.open.length - 1];
          if (!top || (isJoker(top, g.wild) && g.drawn[pid])) return; // jokers can't be picked from the open pile (except first turn)
        }
        drawCard(g, pid, data.from === 'open' ? 'open' : 'closed');
        return room.broadcast();
      }
      case 'discard': {
        if (!mine || !g.hasDrawn) return;
        if (discard(room, g, pid, Number(data.card))) room.broadcast();
        return;
      }
      case 'declare': {
        if (!mine || !g.hasDrawn) return;
        const c = takeOut(g, pid, Number(data.card));
        if (!c) return;
        g.open.push(c);
        const s = scoreGroups(g.hands[pid], g.wild);
        if (s.valid) return endDeal(room, g, pid, 'valid declaration ✅'), room.broadcast();
        g.status[pid] = 'wrong';
        room.system(`❌ ${room.name(pid)} made a wrong declaration (80 points) and is out.`, 'warn');
        nextTurn(room, g);
        return room.broadcast();
      }
      case 'drop': {
        if (!mine || g.hasDrawn) return;
        g.status[pid] = 'dropped';
        g.dropPts[pid] = g.drawn[pid] ? 40 : 20;
        room.system(`🏳️ ${room.name(pid)} dropped (${g.dropPts[pid]} points).`);
        nextTurn(room, g);
        return room.broadcast();
      }
    }
  },
  view(room, g, pid) {
    const show = g.phase === 'show';
    const hand = g.hands?.[pid];
    return {
      phase: g.phase, deal: g.deal, deals: g.deals, seats: g.seats, turn: g.turn, endsAt: g.endsAt, hasDrawn: g.hasDrawn,
      wildCard: g.wildCard, wild: g.wild, open: g.open?.slice(-1)[0] || null, deckLeft: g.deck?.length || 0, last: g.last || null,
      status: g.status, counts: Object.fromEntries((g.seats || []).map((id) => [id, g.hands[id].flat().length])),
      hand: hand ? hand.map((grp) => ({ cards: grp, kind: kindOf(grp, g.wild) })) : null,
      myPts: hand ? scoreGroups(hand, g.wild).pts : null,
      canTakeOpen: !!g.open?.length && !(isJoker(g.open[g.open.length - 1], g.wild) && g.drawn?.[pid]),
      result: g.result, shown: show ? Object.fromEntries(g.seats.map((id) => [id, g.hands[id].map((grp) => ({ cards: grp, kind: kindOf(grp, g.wild) }))])) : null,
      results: g.results || null,
    };
  },
};
