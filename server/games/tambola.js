const { shuffle, optNum, optBool } = require('./util');

// Tambola / Housie. Numbers 1–90 are called one by one. Mark them on your ticket and claim prizes:
// Early Five, Top / Middle / Bottom Line, Full House. A wrong claim ("bogey") costs points.
const PRIZES = {
  early: { label: 'Early Five', pts: 50 },
  top: { label: 'Top Line', pts: 75 },
  middle: { label: 'Middle Line', pts: 75 },
  bottom: { label: 'Bottom Line', pts: 75 },
  full: { label: 'Full House', pts: 150 },
};
const BOGEY = 25;
const CALLS = {
  1: 'Kelly’s eye', 2: 'One little duck', 3: 'Cup of tea', 4: 'Knock at the door', 5: 'Man alive', 7: 'Lucky seven',
  8: 'Garden gate', 9: 'Doctor’s orders', 10: 'Dus ka dum', 11: 'Legs eleven', 12: 'One dozen', 13: 'Unlucky for some',
  16: 'Sweet sixteen', 18: 'Voting age', 20: 'One score', 21: 'Key of the door', 22: 'Two little ducks', 25: 'Duck and dive',
  26: 'Republic Day', 30: 'Dirty thirty', 33: 'All the threes', 44: 'All the fours', 45: 'Halfway there', 50: 'Half a century',
  55: 'All the fives', 66: 'Clickety click', 69: 'Ulta pulta', 77: 'Sunset strip', 80: 'Gandhi’s breakfast', 88: 'Two fat ladies',
  89: 'Nearly there', 90: 'Top of the shop',
};

// A valid ticket: 3 rows × 9 columns, 5 numbers per row, every column used, column c holds c*10..c*10+9 (1–9 and 80–90).
function makeTicket() {
  for (;;) {
    const counts = Array(9).fill(1);
    let extra = 6;
    while (extra) { const c = Math.floor(Math.random() * 9); if (counts[c] < 3) { counts[c]++; extra--; } }
    const grid = [[], [], []].map(() => Array(9).fill(null));
    const rowCount = [0, 0, 0];
    let ok = true;
    // Place the fullest columns first so rows balance out.
    for (const c of [...counts.keys()].sort((a, b) => counts[b] - counts[a])) {
      const rows = [0, 1, 2].sort((a, b) => rowCount[a] - rowCount[b] || Math.random() - 0.5).slice(0, counts[c]);
      if (rows.some((r) => rowCount[r] >= 5)) { ok = false; break; }
      rows.forEach((r) => { grid[r][c] = true; rowCount[r]++; });
    }
    if (!ok || rowCount.some((n) => n !== 5)) continue;
    for (let c = 0; c < 9; c++) {
      const lo = c === 0 ? 1 : c * 10, hi = c === 8 ? 90 : c * 10 + 9;
      const rows = [0, 1, 2].filter((r) => grid[r][c]);
      const nums = shuffle(Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)).slice(0, rows.length).sort((a, b) => a - b);
      rows.forEach((r, i) => { grid[r][c] = nums[i]; });
    }
    return grid;
  }
}

const ticketNums = (t) => t.flat().filter(Boolean);
const rowNums = (t, r) => t[r].filter(Boolean);

function callNext(room, g) {
  if (g.phase !== 'play') return;
  if (!g.bag.length) return end(room, g, 'All 90 numbers have been called!');
  const n = g.bag.pop();
  g.called.push(n);
  if (g.autoMark) g.seats.forEach((id) => { if (ticketNums(g.tickets[id]).includes(n)) g.marks[id].add(n); });
  g.endsAt = Date.now() + g.speedMs;
  room.setTimer(() => callNext(room, g), g.speedMs);
  room.broadcast();
}

function end(room, g, why) {
  room.clearTimers();
  g.phase = 'over';
  room.system(`🎟️ ${why}`, 'good');
  g.results = [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
  room.broadcast();
}

function valid(g, pid, prize) {
  const t = g.tickets[pid], called = new Set(g.called), marked = g.marks[pid];
  // A number counts if it's been called AND you marked it (that's half the fun!).
  const ok = (n) => called.has(n) && marked.has(n);
  if (prize === 'early') return ticketNums(t).filter(ok).length >= 5;
  if (prize === 'full') return ticketNums(t).every(ok);
  return rowNums(t, { top: 0, middle: 1, bottom: 2 }[prize]).every(ok);
}

module.exports = {
  title: 'Tambola',
  minPlayers: 1,
  create(room) {
    const seats = room.connectedIds();
    return {
      seats, phase: 'play', called: [], bag: shuffle(Array.from({ length: 90 }, (_, i) => i + 1)),
      tickets: Object.fromEntries(seats.map((id) => [id, makeTicket()])),
      marks: Object.fromEntries(seats.map((id) => [id, new Set()])),
      claims: {}, // prize -> pid
      speedMs: optNum(room, 'speed', [4, 6, 9], 6) * 1000,
      autoMark: optBool(room, 'autoMark'),
    };
  },
  start(room, g) {
    room.system('🎟️ Your tickets are ready! First number in a few seconds…');
    g.endsAt = Date.now() + 3000;
    room.setTimer(() => callNext(room, g), 3000);
  },
  join(room, g, pid) {
    if (g.tickets[pid] || g.phase !== 'play') return;
    g.seats.push(pid);
    g.tickets[pid] = makeTicket();
    g.marks[pid] = new Set();
  },
  action(room, g, pid, data) {
    if (g.phase !== 'play' || !g.tickets[pid]) return;
    if (data.type === 'mark') {
      const n = Number(data.n);
      if (!ticketNums(g.tickets[pid]).includes(n)) return;
      if (g.marks[pid].has(n)) g.marks[pid].delete(n);
      else if (g.called.includes(n)) g.marks[pid].add(n);
      else return room.system(`${n} hasn’t been called yet!`, 'warn', [pid]);
      room.emitTo(pid, 'room:state', room.view(pid));
    } else if (data.type === 'claim') {
      const prize = data.prize;
      if (!PRIZES[prize] || g.claims[prize]) return;
      if (valid(g, pid, prize)) {
        g.claims[prize] = pid;
        room.addScore(pid, PRIZES[prize].pts);
        room.system(`🎉 ${room.name(pid)} claimed ${PRIZES[prize].label}! (+${PRIZES[prize].pts})`, 'good');
        if (prize === 'full') return end(room, g, `${room.name(pid)} got the Full House! 🏠`);
      } else {
        room.addScore(pid, -BOGEY);
        room.system(`🚨 Bogey! ${room.name(pid)} claimed ${PRIZES[prize].label} too early (−${BOGEY}).`, 'warn');
      }
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const last = g.called[g.called.length - 1];
    return {
      phase: g.phase,
      called: g.called,
      last: last ?? null,
      call: last ? CALLS[last] || null : null,
      ticket: g.tickets[pid] || null,
      marks: g.marks[pid] ? [...g.marks[pid]] : [],
      claims: g.claims,
      prizes: PRIZES,
      autoMark: g.autoMark,
      endsAt: g.endsAt,
      results: g.results || null,
    };
  },
};
