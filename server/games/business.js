const { shuffle, pick, optNum } = require('./util');

// Business Board: a property-trading board game across Indian cities (original board & rules).
// Roll, move, buy cities, charge rent, build houses (a full colour group doubles rent and lets you build),
// trade with friends, and don't go bankrupt. Ends when one player is left or after the set number of rounds:
// then the richest (cash + property + houses) wins.
const START_CASH = 12000, PASS_START = 2000, JAIL_FINE = 500, TURN_MS = 60_000;
const G = [
  { name: 'Brown', color: '#8d5524', house: 500 }, { name: 'Sky', color: '#4dabf7', house: 500 },
  { name: 'Pink', color: '#e64980', house: 1000 }, { name: 'Orange', color: '#fd7e14', house: 1000 },
  { name: 'Red', color: '#e03131', house: 1500 }, { name: 'Green', color: '#2f9e44', house: 1500 },
];
const city = (name, group, price) => ({ type: 'city', name, group, price });
const T = (name) => ({ type: 'transport', name, price: 2000 });
const BOARD = [
  { type: 'start', name: 'START' }, city('Patna', 0, 600), { type: 'chance', name: 'Surprise' }, city('Ranchi', 0, 600), city('Bhopal', 0, 700),
  T('Rajdhani Express'), city('Jaipur', 1, 1000), { type: 'tax', name: 'Income Tax', amount: 2000 },
  { type: 'jail', name: 'Jail' }, city('Udaipur', 1, 1000), city('Jodhpur', 1, 1100), { type: 'utility', name: 'Power Company', price: 1500 },
  city('Lucknow', 2, 1400), T('Metro'), city('Kanpur', 2, 1400), city('Varanasi', 2, 1500),
  { type: 'free', name: 'Chai Break' }, city('Kolkata', 3, 1800), { type: 'chance', name: 'Surprise' }, city('Guwahati', 3, 1800), city('Bhubaneswar', 3, 1900),
  T('Airport'), city('Chennai', 4, 2200), city('Hyderabad', 4, 2200),
  { type: 'gotojail', name: 'Go to Jail' }, city('Kochi', 4, 2400), { type: 'chance', name: 'Surprise' }, city('Bengaluru', 5, 2800), T('Port'),
  city('Delhi', 5, 3000), { type: 'tax', name: 'GST', amount: 1000 }, city('Mumbai', 5, 3500),
];
const JAIL = 8;
const HOUSE_MULT = [1, 5, 15, 35, 50]; // 4 houses = hotel
const CARDS = [
  { text: 'Won a quiz contest! +₹1,500', cash: 1500 }, { text: 'Diwali bonus! +₹1,000', cash: 1000 },
  { text: 'Traffic challan. −₹500', cash: -500 }, { text: 'Phone screen cracked. −₹800', cash: -800 },
  { text: 'It’s your birthday! Collect ₹300 from everyone 🎂', each: 300 }, { text: 'Wedding season: pay ₹200 to every player 💍', each: -200 },
  { text: 'Advance to START', move: 0 }, { text: 'Go to Jail!', jail: true }, { text: 'Move back 3 squares', back: 3 },
  { text: 'Catch the Rajdhani Express 🚆', move: 5 }, { text: 'House repairs: ₹200 per house', repairs: 200 },
  { text: 'Tax refund! +₹700', cash: 700 }, { text: 'Fly to Mumbai ✈️', move: 31 },
];
const cell = (g, sq) => g.props[sq];
const isProp = (sq) => ['city', 'transport', 'utility'].includes(BOARD[sq].type);

function ownsGroup(g, pid, group) {
  return BOARD.every((b, i) => b.type !== 'city' || b.group !== group || g.props[i]?.owner === pid);
}
function rentOf(g, sq, dice) {
  const b = BOARD[sq], p = g.props[sq];
  if (!p) return 0;
  if (b.type === 'transport') return 250 * 2 ** (BOARD.filter((x, i) => x.type === 'transport' && g.props[i]?.owner === p.owner).length - 1);
  if (b.type === 'utility') return 60 * dice;
  const base = Math.round(b.price / 8);
  if (!p.houses && ownsGroup(g, p.owner, b.group)) return base * 2;
  return base * HOUSE_MULT[p.houses];
}
const worth = (g, pid) => g.cash[pid] + BOARD.reduce((t, b, i) => t + (g.props[i]?.owner === pid ? b.price + (g.props[i].houses || 0) * G[b.group]?.house : 0), 0);
const live = (g) => g.seats.filter((id) => !g.broke[id]);

function log(g, text) { g.log.unshift(text); g.log = g.log.slice(0, 8); }

// Pay `amount` (to another player, or the bank when `to` is null). Sells houses, then property, if needed.
function charge(room, g, pid, amount, to) {
  if (amount <= 0) return true;
  if (g.cash[pid] < amount) liquidate(room, g, pid, amount);
  if (g.cash[pid] >= amount) {
    g.cash[pid] -= amount;
    if (to) g.cash[to] += amount;
    return true;
  }
  // Bankrupt: everything left goes to the creditor (cash) / bank (property).
  if (to) g.cash[to] += g.cash[pid];
  g.cash[pid] = 0;
  g.broke[pid] = true;
  BOARD.forEach((_, i) => { if (g.props[i]?.owner === pid) delete g.props[i]; });
  log(g, `💸 ${room.name(pid)} is bankrupt!`);
  room.system(`💸 ${room.name(pid)} went bankrupt!`, 'warn');
  return false;
}
function liquidate(room, g, pid, need) {
  const mine = BOARD.map((b, i) => i).filter((i) => g.props[i]?.owner === pid);
  for (const i of mine.slice().sort((a, b) => (g.props[b].houses || 0) - (g.props[a].houses || 0))) {
    while (g.props[i].houses && g.cash[pid] < need) { g.props[i].houses--; g.cash[pid] += G[BOARD[i].group].house / 2; log(g, `🏚️ ${room.name(pid)} sold a house in ${BOARD[i].name}`); }
  }
  for (const i of mine.sort((a, b) => BOARD[a].price - BOARD[b].price)) {
    if (g.cash[pid] >= need) break;
    if (g.props[i]?.houses) continue;
    g.cash[pid] += BOARD[i].price / 2;
    delete g.props[i];
    log(g, `🏷️ ${room.name(pid)} sold ${BOARD[i].name} to the bank`);
  }
}

function startTurn(room, g) {
  room.clearTimers();
  if (live(g).length <= 1 || g.round > g.rounds) return finish(room, g);
  g.phase = 'roll';
  g.doubles = 0;
  g.dice = g.dice || [1, 1];
  armTimer(room, g);
}
function armTimer(room, g) {
  room.clearTimers();
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => { autoPlay(room, g); room.broadcast(); }, TURN_MS);
}
function autoPlay(room, g) {
  const pid = g.seats[g.turn];
  if (g.phase === 'roll') roll(room, g, pid);
  if (g.phase === 'buy') { log(g, `⏰ ${room.name(pid)} didn’t buy ${BOARD[g.pos[pid]].name}`); g.phase = 'end'; }
  if (g.phase === 'end' || g.phase === 'roll') endTurn(room, g);
}

function moveTo(room, g, pid, sq, passStart = true) {
  if (passStart && sq < g.pos[pid] && sq !== JAIL) { g.cash[pid] += PASS_START; log(g, `🏁 ${room.name(pid)} passed START +₹2,000`); }
  g.pos[pid] = sq;
}

function roll(room, g, pid) {
  const d = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
  g.dice = d;
  g.rollNo = (g.rollNo || 0) + 1;
  const dbl = d[0] === d[1];
  if (g.jail[pid]) {
    if (dbl) { g.jail[pid] = 0; log(g, `🎲 ${room.name(pid)} rolled doubles and walks out of jail!`); }
    else if (g.jail[pid] >= 3) { g.jail[pid] = 0; charge(room, g, pid, JAIL_FINE, null); log(g, `🚔 ${room.name(pid)} paid ₹500 after 3 tries`); }
    else { g.jail[pid]++; log(g, `🚔 ${room.name(pid)} stays in jail`); g.phase = 'end'; return; }
    g.doubles = 0;
  } else if (dbl) {
    g.doubles++;
    if (g.doubles === 3) { goJail(room, g, pid, 'rolled 3 doubles'); return; }
  }
  const to = (g.pos[pid] + d[0] + d[1]) % BOARD.length;
  moveTo(room, g, pid, to);
  land(room, g, pid, d[0] + d[1]);
  if (g.phase !== 'buy' && !g.broke[pid] && !g.jail[pid]) g.phase = dbl && g.doubles ? 'roll' : 'end';
}

function goJail(room, g, pid, why) {
  g.pos[pid] = JAIL;
  g.jail[pid] = 1;
  g.doubles = 0;
  g.phase = 'end';
  log(g, `🚔 ${room.name(pid)} goes to jail (${why})`);
}

function land(room, g, pid, total) {
  const sq = g.pos[pid], b = BOARD[sq];
  g.phase = 'end';
  if (isProp(sq)) {
    const p = cell(g, sq);
    if (!p) { g.phase = 'buy'; return; }
    if (p.owner !== pid) {
      const rent = rentOf(g, sq, total);
      if (charge(room, g, pid, rent, p.owner)) log(g, `💰 ${room.name(pid)} paid ₹${rent.toLocaleString('en-IN')} rent to ${room.name(p.owner)} (${b.name})`);
    }
  } else if (b.type === 'tax') {
    if (charge(room, g, pid, b.amount, null)) log(g, `🧾 ${room.name(pid)} paid ${b.name} ₹${b.amount.toLocaleString('en-IN')}`);
  } else if (b.type === 'gotojail') goJail(room, g, pid, 'landed on Go to Jail');
  else if (b.type === 'chance') {
    const c = pick(CARDS);
    g.card = { text: c.text, for: pid, n: (g.card?.n || 0) + 1 };
    log(g, `❓ ${room.name(pid)}: ${c.text}`);
    if (c.cash > 0) g.cash[pid] += c.cash;
    else if (c.cash < 0) charge(room, g, pid, -c.cash, null);
    else if (c.each) {
      for (const o of live(g).filter((x) => x !== pid)) {
        if (c.each > 0) charge(room, g, o, c.each, pid); else charge(room, g, pid, -c.each, o);
      }
    } else if (c.jail) goJail(room, g, pid, 'Surprise card');
    else if (c.back) { g.pos[pid] = (g.pos[pid] - c.back + BOARD.length) % BOARD.length; land(room, g, pid, total); }
    else if (c.move !== undefined) { moveTo(room, g, pid, c.move); if (c.move !== 0) land(room, g, pid, total); }
    else if (c.repairs) {
      const houses = BOARD.reduce((t, _, i) => t + (g.props[i]?.owner === pid ? g.props[i].houses || 0 : 0), 0);
      charge(room, g, pid, houses * c.repairs, null);
    }
  }
}

function endTurn(room, g) {
  const n = g.seats.length;
  let wrapped = false;
  for (let k = 1; k <= n; k++) {
    const i = (g.turn + k) % n;
    if (i <= g.turn && !wrapped) { g.round++; wrapped = true; }
    if (!g.broke[g.seats[i]] && room.player(g.seats[i])?.connected) { g.turn = i; break; }
  }
  startTurn(room, g);
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  const rank = g.seats.map((id) => ({ id, w: g.broke[id] ? 0 : worth(g, id) })).sort((a, b) => b.w - a.w);
  rank.forEach((r) => { if (r.w) room.addScore(r.id, Math.round(r.w / 100)); });
  g.results = rank.filter((r) => room.player(r.id)).map((r) => ({ ...room.player(r.id), id: r.id, score: room.player(r.id).score, note: g.broke[r.id] ? 'bankrupt' : `₹${r.w.toLocaleString('en-IN')}` }));
  room.system(`🏆 ${room.name(rank[0].id)} is the business tycoon with ₹${rank[0].w.toLocaleString('en-IN')}!`, 'good');
}

function validTradeSide(g, pid, side) {
  const props = [...new Set((Array.isArray(side?.props) ? side.props : []).map(Number))];
  const cash = Math.max(0, Math.floor(Number(side?.cash) || 0));
  if (props.some((i) => !isProp(i) || g.props[i]?.owner !== pid)) return null;
  // No trading a city while its colour group has houses.
  if (props.some((i) => BOARD[i].type === 'city' && BOARD.some((b, j) => b.group === BOARD[i].group && b.type === 'city' && g.props[j]?.houses))) return null;
  if (cash > g.cash[pid]) return null;
  return { props, cash };
}

module.exports = {
  title: 'Business Board',
  minPlayers: 2,
  BOARD,
  check: (room) => (room.connectedIds().length > 6 ? 'Business Board is for 2–6 players.' : null),
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 6);
    return {
      seats, turn: 0, round: 1, rounds: optNum(room, 'rounds', [15, 25, 40], 25),
      cash: Object.fromEntries(seats.map((id) => [id, START_CASH])), pos: Object.fromEntries(seats.map((id) => [id, 0])),
      jail: {}, broke: {}, props: {}, log: [], trade: null, phase: 'roll',
    };
  },
  start(room, g) { startTurn(room, g); room.broadcast(); },
  leave(room, g, pid) {
    if (g.phase === 'over' || g.broke[pid] || !g.seats.includes(pid)) return;
    if (g.seats[g.turn] === pid) { if (g.phase === 'buy') g.phase = 'end'; endTurn(room, g); room.broadcast(); }
  },
  action(room, g, pid, data) {
    if (g.phase === 'over' || !g.seats.includes(pid) || g.broke[pid]) return;
    const mine = g.seats[g.turn] === pid;
    const sq = Number(data.sq);
    switch (data.type) {
      case 'roll': if (!mine || g.phase !== 'roll') return; roll(room, g, pid); armTimer(room, g); break;
      case 'payJail':
        if (!mine || g.phase !== 'roll' || !g.jail[pid] || g.cash[pid] < JAIL_FINE) return;
        g.cash[pid] -= JAIL_FINE; g.jail[pid] = 0; log(g, `🚔 ${room.name(pid)} paid ₹500 to leave jail`);
        break;
      case 'buy': {
        if (!mine || g.phase !== 'buy') return;
        const b = BOARD[g.pos[pid]];
        if (g.cash[pid] < b.price) return;
        g.cash[pid] -= b.price;
        g.props[g.pos[pid]] = { owner: pid, houses: 0 };
        log(g, `🏠 ${room.name(pid)} bought ${b.name} for ₹${b.price.toLocaleString('en-IN')}`);
        g.phase = g.doubles && g.dice[0] === g.dice[1] ? 'roll' : 'end';
        break;
      }
      case 'pass': if (!mine || g.phase !== 'buy') return; g.phase = g.doubles && g.dice[0] === g.dice[1] ? 'roll' : 'end'; break;
      case 'build': {
        const b = BOARD[sq], p = g.props[sq];
        if (!mine || g.phase === 'buy' || b?.type !== 'city' || p?.owner !== pid || !ownsGroup(g, pid, b.group) || p.houses >= 4) return;
        const cost = G[b.group].house;
        if (g.cash[pid] < cost) return;
        g.cash[pid] -= cost; p.houses++;
        log(g, `${p.houses === 4 ? '🏨' : '🏡'} ${room.name(pid)} built in ${b.name}`);
        break;
      }
      case 'sell': {
        const b = BOARD[sq], p = g.props[sq];
        if (!mine || p?.owner !== pid || !p.houses) return;
        p.houses--; g.cash[pid] += G[b.group].house / 2;
        log(g, `🏚️ ${room.name(pid)} sold a house in ${b.name}`);
        break;
      }
      case 'end': if (!mine || g.phase !== 'end') return; endTurn(room, g); break;
      case 'trade': {
        if (g.trade) return;
        const to = String(data.to);
        if (to === pid || !g.seats.includes(to) || g.broke[to]) return;
        const give = validTradeSide(g, pid, data.give), get = validTradeSide(g, to, data.get);
        if (!give || !get || (!give.props.length && !give.cash && !get.props.length && !get.cash)) return;
        g.trade = { from: pid, to, give, get };
        log(g, `🤝 ${room.name(pid)} offered a trade to ${room.name(to)}`);
        break;
      }
      case 'tradeReply': {
        const t = g.trade;
        if (!t || (pid !== t.to && !(pid === t.from && !data.accept))) return;
        g.trade = null;
        if (!data.accept) { log(g, `🙅 Trade ${pid === t.from ? 'cancelled' : 'declined'}`); break; }
        const give = validTradeSide(g, t.from, t.give), get = validTradeSide(g, t.to, t.get);
        if (!give || !get) { log(g, '⚠️ Trade no longer possible'); break; }
        give.props.forEach((i) => { g.props[i].owner = t.to; });
        get.props.forEach((i) => { g.props[i].owner = t.from; });
        g.cash[t.from] += get.cash - give.cash;
        g.cash[t.to] += give.cash - get.cash;
        log(g, `✅ ${room.name(t.from)} and ${room.name(t.to)} made a deal!`);
        room.system(`🤝 ${room.name(t.from)} and ${room.name(t.to)} made a deal!`, 'good');
        break;
      }
      default: return;
    }
    if (live(g).length <= 1 && g.phase !== 'over') finish(room, g);
    else if (g.broke[g.seats[g.turn]] && g.phase !== 'over') endTurn(room, g);
    room.broadcast();
  },
  view(room, g, pid) {
    return {
      phase: g.phase, seats: g.seats, turn: g.turn, round: g.round, rounds: g.rounds, endsAt: g.endsAt,
      dice: g.dice, rollNo: g.rollNo || 0, cash: g.cash, pos: g.pos, jail: g.jail, broke: g.broke, log: g.log, card: g.card || null,
      board: BOARD.map((b, i) => ({ ...b, color: b.type === 'city' ? G[b.group].color : null, house: b.type === 'city' ? G[b.group].house : null, owner: g.props[i]?.owner || null, houses: g.props[i]?.houses || 0, rent: isProp(i) && g.props[i] ? rentOf(g, i, 7) : b.price ? Math.round(b.price / 10) : null, canBuild: b.type === 'city' && g.props[i]?.owner === pid && ownsGroup(g, pid, b.group) })),
      trade: g.trade, worth: Object.fromEntries(g.seats.map((id) => [id, worth(g, id)])), results: g.results || null,
    };
  },
};
