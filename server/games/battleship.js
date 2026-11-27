const { shuffle, standings } = require('./util');

// Battleship for two (others watch). Fleets are placed randomly; shuffle until you like it, then Ready.
// Take turns firing; a hit lets you fire again. Sink all five ships to win.
const N = 10;
const FLEET = [{ name: 'Carrier', size: 5 }, { name: 'Battleship', size: 4 }, { name: 'Cruiser', size: 3 }, { name: 'Submarine', size: 3 }, { name: 'Destroyer', size: 2 }];
const TURN_MS = 25_000;

function randomFleet() {
  for (;;) {
    const taken = new Set();
    const ships = [];
    let ok = true;
    for (const s of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const horiz = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (horiz ? N : N - s.size + 1));
        const c = Math.floor(Math.random() * (horiz ? N - s.size + 1 : N));
        const cells = Array.from({ length: s.size }, (_, k) => (horiz ? (r * N + c + k) : ((r + k) * N + c)));
        if (cells.some((x) => taken.has(x))) continue;
        cells.forEach((x) => taken.add(x));
        ships.push({ ...s, cells });
        placed = true;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
}

function startTimer(room, g) {
  room.clearTimers();
  g.endsAt = Date.now() + TURN_MS;
  room.setTimer(() => {
    // Out of time: fire at a random untouched square.
    const shooter = g.seats[g.turn];
    const free = shuffle([...Array(N * N).keys()].filter((i) => !g.shots[shooter].has(i)));
    fire(room, g, shooter, free[0]);
    room.broadcast();
  }, TURN_MS);
}

function fire(room, g, pid, cell) {
  const enemy = g.seats[1 - g.seats.indexOf(pid)];
  g.shots[pid].add(cell);
  const ship = g.fleets[enemy].find((s) => s.cells.includes(cell));
  g.last = { id: pid, cell, hit: !!ship, sunk: null };
  if (ship) {
    room.addScore(pid, 1);
    if (ship.cells.every((x) => g.shots[pid].has(x))) {
      g.last.sunk = ship.name;
      room.system(`💥 ${room.name(pid)} sank ${room.name(enemy)}’s ${ship.name}!`, 'good');
      if (g.fleets[enemy].every((s) => s.cells.every((x) => g.shots[pid].has(x)))) {
        room.clearTimers();
        room.addScore(pid, 20);
        g.phase = 'over';
        g.winner = pid;
        g.results = standings(room);
        room.system(`🏆 ${room.name(pid)} sank the whole fleet and wins Battleship!`, 'good');
        return;
      }
    }
    startTimer(room, g); // hit: fire again
  } else {
    g.turn = 1 - g.turn;
    startTimer(room, g);
  }
}

module.exports = {
  title: 'Battleship',
  minPlayers: 2,
  create(room) {
    const seats = shuffle(room.connectedIds()).slice(0, 2);
    return {
      seats, turn: 0, phase: 'setup', ready: {}, last: null,
      fleets: Object.fromEntries(seats.map((id) => [id, randomFleet()])),
      shots: Object.fromEntries(seats.map((id) => [id, new Set()])),
    };
  },
  leave(room, g, pid) {
    if (!g.seats.includes(pid) || g.phase === 'over') return;
    const other = g.seats.find((id) => id !== pid);
    room.clearTimers();
    room.addScore(other, 20);
    g.phase = 'over';
    g.winner = other;
    g.results = standings(room);
    room.system(`🏳️ ${room.name(other)} wins by forfeit.`, 'good');
  },
  action(room, g, pid, data) {
    if (!g.seats.includes(pid)) return;
    if (g.phase === 'setup') {
      if (data.type === 'shuffle' && !g.ready[pid]) g.fleets[pid] = randomFleet();
      else if (data.type === 'ready') {
        g.ready[pid] = true;
        if (g.seats.every((id) => g.ready[id])) { g.phase = 'play'; room.system('🚢 All hands on deck! Battle begins.'); startTimer(room, g); }
      } else return;
      room.broadcast();
    } else if (g.phase === 'play' && data.type === 'fire' && g.seats[g.turn] === pid) {
      const cell = Number(data.cell);
      if (!Number.isInteger(cell) || cell < 0 || cell >= N * N || g.shots[pid].has(cell)) return;
      fire(room, g, pid, cell);
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const me = g.seats.indexOf(pid);
    const over = g.phase === 'over';
    // For each board: what the shooter knows. Ships are shown on your own board, sunk ships on the enemy's.
    const boardOf = (owner) => {
      const shooter = g.seats[1 - g.seats.indexOf(owner)];
      const shots = g.shots[shooter];
      const fleet = g.fleets[owner];
      const showShips = owner === pid || over;
      return Array.from({ length: N * N }, (_, i) => {
        const ship = fleet.find((s) => s.cells.includes(i));
        const sunk = ship && ship.cells.every((x) => shots.has(x));
        if (shots.has(i)) return ship ? (sunk ? 'sunk' : 'hit') : 'miss';
        return ship && (showShips || sunk) ? 'ship' : '';
      });
    };
    const fleetStatus = (owner) => g.fleets[owner].map((s) => ({ name: s.name, size: s.size, sunk: s.cells.every((x) => g.shots[g.seats[1 - g.seats.indexOf(owner)]].has(x)) }));
    return {
      phase: g.phase,
      seats: g.seats,
      turn: g.turn,
      me,
      ready: g.ready,
      boards: Object.fromEntries(g.seats.map((id) => [id, boardOf(id)])),
      fleets: Object.fromEntries(g.seats.map((id) => [id, fleetStatus(id)])),
      last: g.last,
      endsAt: g.endsAt,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
