const { shuffle, optNum } = require('./util');

// Mafia: secret roles. Night: Mafia choose a victim, the Doctor protects someone, the Detective
// investigates someone. Day: everyone discusses and votes someone out. Village wins when all Mafia
// are gone; Mafia win when they equal or outnumber everyone else.
const NIGHT_MS = 40_000;
const MORNING_MS = 7_000;
const DUSK_MS = 7_000;
const ROLES = {
  mafia: { name: 'Mafia', emoji: '🔪', team: 'mafia', blurb: 'Each night, agree with your fellow Mafia on someone to eliminate. By day, blend in.' },
  doctor: { name: 'Doctor', emoji: '💉', team: 'village', blurb: 'Each night, choose one person to protect (you can pick yourself).' },
  detective: { name: 'Detective', emoji: '🕵️', team: 'village', blurb: 'Each night, investigate one person to learn if they are Mafia.' },
  villager: { name: 'Villager', emoji: '🧑‍🌾', team: 'village', blurb: 'Find the Mafia by talking and voting during the day.' },
};

const living = (g) => g.order.filter((id) => g.alive[id]);
const withRole = (g, role) => living(g).filter((id) => g.roles[id] === role);

function assignRoles(ids) {
  const n = ids.length;
  const mafia = n >= 10 ? 3 : n >= 7 ? 2 : 1;
  const roles = [...Array(mafia).fill('mafia'), 'doctor'];
  if (n >= 5) roles.push('detective');
  while (roles.length < n) roles.push('villager');
  const shuffled = shuffle(roles);
  return Object.fromEntries(ids.map((id, i) => [id, shuffled[i]]));
}

function checkWin(room, g) {
  const m = withRole(g, 'mafia').length;
  const others = living(g).length - m;
  if (m === 0) return end(room, g, 'village');
  if (m >= others) return end(room, g, 'mafia');
  return false;
}

function end(room, g, winner) {
  room.clearTimers();
  g.phase = 'over';
  g.winner = winner;
  g.order.forEach((id) => {
    if (ROLES[g.roles[id]].team === winner) room.addScore(id, 3);
    if (g.alive[id]) room.addScore(id, 1);
  });
  room.system(winner === 'village' ? '🎉 The Village wins! All the Mafia are gone.' : '🔪 The Mafia win! They took over the town.', 'good');
  g.results = [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
  room.broadcast();
  return true;
}

function night(room, g) {
  room.clearTimers();
  g.day++;
  g.phase = 'night';
  g.mafiaVotes = {};
  g.save = null;
  g.check = null;
  g.endsAt = Date.now() + NIGHT_MS;
  room.system(`🌙 Night ${g.day} falls. Everyone close your eyes… Mafia, Doctor and Detective, make your moves.`);
  room.setTimer(() => morning(room, g), NIGHT_MS);
  room.broadcast();
}

function nightDone(g) {
  const mafia = withRole(g, 'mafia');
  const mafiaDone = mafia.every((id) => g.mafiaVotes[id]);
  const docDone = !withRole(g, 'doctor').length || g.save;
  const detDone = !withRole(g, 'detective').length || g.check;
  return mafiaDone && docDone && detDone;
}

function morning(room, g) {
  if (g.phase !== 'night') return;
  room.clearTimers();
  // Mafia target = most-voted among their votes (ties: random among top).
  const counts = {};
  Object.values(g.mafiaVotes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = shuffle(Object.keys(counts).filter((t) => counts[t] === max));
  const victim = top[0] || null;
  if (victim && victim !== g.save) {
    g.alive[victim] = false;
    g.lastEvent = { kind: 'killed', id: victim, role: g.roles[victim] };
    room.system(`☠️ ${room.name(victim)} was eliminated in the night. They were a ${ROLES[g.roles[victim]].name}.`, 'warn');
  } else {
    g.lastEvent = { kind: victim ? 'saved' : 'quiet' };
    room.system(victim ? '💉 The Mafia struck, but the Doctor saved their target! Nobody died.' : '🌅 A quiet night. Nobody died.', 'good');
  }
  const det = withRole(g, 'detective')[0];
  if (det && g.check) g.findings.push({ id: g.check, mafia: g.roles[g.check] === 'mafia', night: g.day });
  if (checkWin(room, g)) return;
  g.phase = 'morning';
  g.endsAt = Date.now() + MORNING_MS;
  room.setTimer(() => day(room, g), MORNING_MS);
  room.broadcast();
}

function day(room, g) {
  room.clearTimers();
  g.phase = 'day';
  g.votes = {};
  g.endsAt = Date.now() + g.dayMs;
  room.system('☀️ Day time! Discuss in chat (or on your call) and vote who to eliminate. You can also vote to skip.');
  room.setTimer(() => dusk(room, g), g.dayMs);
  room.broadcast();
}

function dusk(room, g) {
  if (g.phase !== 'day') return;
  room.clearTimers();
  const counts = {};
  Object.values(g.votes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((t) => counts[t] === max);
  g.dayCounts = counts;
  if (top.length === 1 && top[0] !== 'skip') {
    const out = top[0];
    g.alive[out] = false;
    g.lastEvent = { kind: 'voted', id: out, role: g.roles[out] };
    room.system(`⚖️ The town voted out ${room.name(out)}. They were a ${ROLES[g.roles[out]].emoji} ${ROLES[g.roles[out]].name}!`, g.roles[out] === 'mafia' ? 'good' : 'warn');
  } else {
    g.lastEvent = { kind: 'novote' };
    room.system('🤷 No majority. Nobody was eliminated today.');
  }
  if (checkWin(room, g)) return;
  g.phase = 'dusk';
  g.endsAt = Date.now() + DUSK_MS;
  room.setTimer(() => night(room, g), DUSK_MS);
  room.broadcast();
}

module.exports = {
  title: 'Mafia',
  minPlayers: 4,
  create(room) {
    const order = shuffle(room.connectedIds());
    return {
      order, roles: assignRoles(order), alive: Object.fromEntries(order.map((id) => [id, true])),
      day: 0, phase: 'night', mafiaVotes: {}, votes: {}, findings: [], lastEvent: null, dayMs: optNum(room, 'dayTime', [60, 120, 180], 120) * 1000,
    };
  },
  start(room, g) {
    room.system('🎭 Roles have been dealt. Check your card, and keep it secret!');
    night(room, g);
  },
  leave(room, g, pid) {
    if (!g.order.includes(pid) || g.phase === 'over') return;
    if (g.alive[pid]) {
      g.alive[pid] = false;
      room.system(`${room.name(pid)} left the game. They were a ${ROLES[g.roles[pid]].name}.`);
    }
    delete g.mafiaVotes[pid];
    delete g.votes[pid];
    if (checkWin(room, g)) return;
    if (g.phase === 'night' && nightDone(g)) morning(room, g);
    else if (g.phase === 'day' && living(g).every((id) => g.votes[id])) dusk(room, g);
  },

  // Night: only the Mafia can talk (to each other). The dead talk only among themselves.
  chat(room, g, pid, text) {
    if (g.phase === 'over' || !g.order.includes(pid)) return false;
    const p = room.player(pid);
    const msg = { from: pid, name: p.name, color: p.color, text };
    if (!g.alive[pid]) {
      room.chat({ ...msg, name: `👻 ${p.name}`, secret: true }, g.order.filter((id) => !g.alive[id]));
      return true;
    }
    if (g.phase === 'night') {
      if (g.roles[pid] === 'mafia') { room.chat({ ...msg, name: `🔪 ${p.name}`, secret: true }, withRole(g, 'mafia')); return true; }
      room.system('🤫 Shh, it’s night. You can talk again in the morning.', 'warn', [pid]);
      return true;
    }
    return false;
  },

  action(room, g, pid, data) {
    if (!g.alive[pid]) return;
    const target = data.target;
    if (g.phase === 'night' && data.type === 'night') {
      const role = g.roles[pid];
      if (!g.alive[target]) return;
      if (role === 'mafia' && g.roles[target] !== 'mafia') g.mafiaVotes[pid] = target;
      else if (role === 'doctor') g.save = target;
      else if (role === 'detective' && target !== pid && !g.check) g.check = target;
      else return;
      if (nightDone(g)) morning(room, g);
      else room.broadcast();
    } else if (g.phase === 'day' && data.type === 'vote') {
      if (target !== 'skip' && (!g.alive[target] || target === pid)) return;
      g.votes[pid] = target;
      if (living(g).every((id) => g.votes[id])) dusk(room, g);
      else room.broadcast();
    }
  },

  view(room, g, pid) {
    const role = g.roles[pid];
    const over = g.phase === 'over';
    return {
      phase: g.phase,
      day: g.day,
      endsAt: g.endsAt,
      order: g.order,
      alive: g.alive,
      me: g.order.includes(pid) ? { role, ...ROLES[role], alive: g.alive[pid] } : null,
      team: role === 'mafia' || over ? g.order.filter((id) => g.roles[id] === 'mafia') : [],
      roles: over ? g.roles : Object.fromEntries(g.order.filter((id) => !g.alive[id]).map((id) => [id, g.roles[id]])),
      roleInfo: ROLES,
      // Night info is private to the relevant role
      mafiaVotes: role === 'mafia' ? g.mafiaVotes : null,
      mySave: role === 'doctor' ? g.save : null,
      myCheck: role === 'detective' ? g.check : null,
      findings: role === 'detective' ? g.findings : [],
      nightDone: g.phase === 'night' ? {
        mafia: withRole(g, 'mafia').every((id) => g.mafiaVotes[id]),
      } : null,
      votes: g.phase === 'day' || g.phase === 'dusk' ? g.votes : null,
      lastEvent: g.lastEvent,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
