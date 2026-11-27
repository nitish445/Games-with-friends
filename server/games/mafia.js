const { shuffle, pick, optNum, optBool } = require('./util');

// Mafia: secret roles. Night: the Mafia choose a victim, the Doctor protects someone (not the same
// person two nights running), the Detective investigates someone. Optional Sheriff: their day vote
// counts double. Day: everyone discusses and votes; abstaining is allowed and the most votes is out
// (a tie means nobody). Optional Storyteller mode: each morning one player privately learns what
// happened in the night and makes up the story that announces it. Bots can fill empty seats.
// Village wins when all Mafia are gone; Mafia win when they equal or outnumber everyone else.
const NIGHT_MS = 40_000;
const STORY_MS = 60_000;
const MORNING_MS = 7_000;
const STORY_READ_MS = 14_000;
const DUSK_MS = 7_000;
const MIN_TOTAL = 4;
const ROLES = {
  mafia: { name: 'Mafia', emoji: '🔪', team: 'mafia', blurb: 'Each night, agree with your fellow Mafia on someone to eliminate. By day, blend in.' },
  doctor: { name: 'Doctor', emoji: '💉', team: 'village', blurb: 'Each night, protect one person (you can pick yourself), but not the same person two nights in a row.' },
  detective: { name: 'Detective', emoji: '🕵️', team: 'village', blurb: 'Each night, investigate one person to learn if they are Mafia.' },
  sheriff: { name: 'Sheriff', emoji: '⭐', team: 'village', blurb: 'Your vote counts twice during the day. Use your influence wisely!' },
  villager: { name: 'Villager', emoji: '🧑‍🌾', team: 'village', blurb: 'Find the Mafia by talking and voting during the day.' },
};
const BOT_NAMES = ['Raju', 'Pinky', 'Bunty', 'Chintu', 'Golu', 'Babli', 'Tinku', 'Sweety'];
const BOT_LINES = [
  'I was asleep the whole night, I swear 😴', 'Something about {x} feels suspicious 🤔', 'Trust me, I’m just a simple villager.',
  'Why is nobody talking about {x}? 👀', 'I have a strong gut feeling today.', '{x}, where were you last night?',
  'Let’s not rush this vote…', 'My chai went cold, that’s how stressed I am ☕',
];

const living = (g) => g.order.filter((id) => g.alive[id]);
const withRole = (g, role) => living(g).filter((id) => g.roles[id] === role);
const isBot = (g, id) => id in g.bots;
const nm = (room, g, id) => (isBot(g, id) ? `🤖 ${g.bots[id]}` : room.name(id));

function assignRoles(ids, sheriff) {
  const n = ids.length;
  const mafia = n >= 10 ? 3 : n >= 7 ? 2 : 1;
  const roles = [...Array(mafia).fill('mafia'), 'doctor'];
  if (n >= 5) roles.push('detective');
  if (sheriff && roles.length < n - 1) roles.push('sheriff'); // keep at least one plain villager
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

// ---------- Bots ----------
function botNight(room, g) {
  for (const id of living(g).filter((x) => isBot(g, x))) {
    const role = g.roles[id];
    if (!['mafia', 'doctor', 'detective'].includes(role)) continue;
    room.setTimer(() => {
      if (g.phase !== 'night' || !g.alive[id]) return;
      let target = null;
      if (role === 'mafia') {
        // Back up a teammate's pick if there is one, otherwise choose at random.
        const picks = Object.values(g.mafiaVotes).filter((t) => g.alive[t]);
        target = picks.length ? pick(picks) : pick(living(g).filter((x) => g.roles[x] !== 'mafia'));
      } else if (role === 'doctor') target = pick(living(g).filter((x) => x !== g.lastSave));
      else target = pick(living(g).filter((x) => x !== id && !g.findings.some((f) => f.id === x)));
      if (target) nightAction(room, g, id, target);
    }, 3000 + Math.random() * 9000);
  }
}

function botDay(room, g) {
  const bots = living(g).filter((x) => isBot(g, x));
  // One bot says something to get the discussion going.
  if (bots.length && Math.random() < 0.8) {
    const speaker = pick(bots);
    room.setTimer(() => {
      if (g.phase !== 'day') return;
      const x = nm(room, g, pick(living(g).filter((id) => id !== speaker)));
      room.chat({ from: speaker, name: `🤖 ${g.bots[speaker]}`, color: '#adb5bd', text: pick(BOT_LINES).replace('{x}', x) });
    }, 4000 + Math.random() * 8000);
  }
  for (const id of bots) {
    room.setTimer(() => {
      if (g.phase !== 'day' || !g.alive[id]) return;
      const others = living(g).filter((x) => x !== id);
      let target;
      if (g.roles[id] === 'mafia') target = pick(others.filter((x) => g.roles[x] !== 'mafia')) || 'abstain';
      else {
        // Villager bots go with the crowd if there's a front-runner, sometimes abstain.
        const counts = tally(g);
        const lead = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
        target = lead && lead !== id && Math.random() < 0.7 ? lead : Math.random() < 0.2 ? 'abstain' : pick(others);
      }
      dayVote(room, g, id, target);
    }, 10000 + Math.random() * Math.min(40000, g.dayMs * 0.6));
  }
}

// ---------- Phases ----------
function night(room, g) {
  room.clearTimers();
  g.day++;
  g.phase = 'night';
  g.mafiaVotes = {};
  g.save = null;
  g.check = null;
  g.story = null;
  g.endsAt = Date.now() + NIGHT_MS;
  room.system(`🌙 Night ${g.day} falls. Everyone close your eyes… Mafia, Doctor and Detective, make your moves.`);
  room.setTimer(() => resolveNight(room, g), NIGHT_MS);
  botNight(room, g);
  room.broadcast();
}

function nightDone(g) {
  const mafiaDone = withRole(g, 'mafia').every((id) => g.mafiaVotes[id]);
  const docDone = !withRole(g, 'doctor').length || g.save;
  const detDone = !withRole(g, 'detective').length || g.check;
  return mafiaDone && docDone && detDone;
}

function nightAction(room, g, pid, target) {
  if (g.phase !== 'night' || !g.alive[pid] || !g.alive[target]) return;
  const role = g.roles[pid];
  if (role === 'mafia' && g.roles[target] !== 'mafia') g.mafiaVotes[pid] = target;
  else if (role === 'doctor' && target !== g.lastSave) g.save = target;
  else if (role === 'detective' && target !== pid && !g.check) g.check = target;
  else return;
  if (nightDone(g)) resolveNight(room, g);
  else room.broadcast();
}

// Work out what happened, then either hand it to a storyteller or announce it straight away.
function resolveNight(room, g) {
  if (g.phase !== 'night') return;
  room.clearTimers();
  const counts = {};
  Object.values(g.mafiaVotes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const victim = shuffle(Object.keys(counts).filter((t) => counts[t] === max))[0] || null;
  g.pending = victim && victim !== g.save ? { kind: 'killed', id: victim } : { kind: victim ? 'saved' : 'quiet', id: victim };
  g.lastSave = g.save;
  if (g.check) g.findings.push({ id: g.check, mafia: g.roles[g.check] === 'mafia', night: g.day });

  // Storyteller: a human who isn't the victim (ghosts make great narrators).
  const humans = g.order.filter((id) => !isBot(g, id) && room.player(id)?.connected && id !== g.pending.id);
  const teller = g.storyteller && humans.length ? pick(humans.filter((id) => !g.alive[id]).length ? humans.filter((id) => !g.alive[id]) : humans) : null;
  if (teller) {
    g.phase = 'story';
    g.teller = teller;
    g.endsAt = Date.now() + STORY_MS;
    room.system(`📖 ${nm(room, g, teller)} is writing the story of last night…`);
    room.setTimer(() => announce(room, g), STORY_MS);
    room.broadcast();
  } else announce(room, g);
}

function announce(room, g) {
  if (g.phase !== 'night' && g.phase !== 'story') return;
  room.clearTimers();
  const ev = g.pending;
  if (g.story) room.chat({ system: true, kind: 'info', text: `📖 ${nm(room, g, g.teller)} tells the tale: “${g.story}”` });
  if (ev.kind === 'killed') {
    g.alive[ev.id] = false;
    g.lastEvent = { kind: 'killed', id: ev.id, role: g.roles[ev.id] };
    room.system(`☠️ ${nm(room, g, ev.id)} was eliminated in the night. They were a ${ROLES[g.roles[ev.id]].name}.`, 'warn');
  } else {
    g.lastEvent = { kind: ev.kind };
    room.system(ev.kind === 'saved' ? '💉 The Mafia struck, but the Doctor saved their target! Nobody died.' : '🌅 A quiet night. Nobody died.', 'good');
  }
  if (checkWin(room, g)) return;
  g.phase = 'morning';
  g.endsAt = Date.now() + (g.story ? STORY_READ_MS : MORNING_MS);
  room.setTimer(() => day(room, g), g.story ? STORY_READ_MS : MORNING_MS);
  room.broadcast();
}

function day(room, g) {
  room.clearTimers();
  g.phase = 'day';
  g.votes = {};
  g.endsAt = Date.now() + g.dayMs;
  room.system('☀️ Day time! Discuss in chat (or on your call) and vote. You can abstain; the most votes is out, and a tie means nobody.');
  room.setTimer(() => dusk(room, g), g.dayMs);
  botDay(room, g);
  room.broadcast();
}

// Votes per target; the Sheriff's vote counts twice. Abstentions don't count.
function tally(g) {
  const counts = {};
  for (const [voter, t] of Object.entries(g.votes)) {
    if (t === 'abstain' || !g.alive[t]) continue;
    counts[t] = (counts[t] || 0) + (g.roles[voter] === 'sheriff' ? 2 : 1);
  }
  return counts;
}

function dayVote(room, g, pid, target) {
  if (g.phase !== 'day' || !g.alive[pid]) return;
  if (target !== 'abstain' && (!g.alive[target] || target === pid)) return;
  g.votes[pid] = target;
  if (living(g).every((id) => g.votes[id])) dusk(room, g);
  else room.broadcast();
}

function dusk(room, g) {
  if (g.phase !== 'day') return;
  room.clearTimers();
  const counts = tally(g);
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((t) => counts[t] === max);
  g.dayCounts = counts;
  if (max > 0 && top.length === 1) {
    const out = top[0];
    g.alive[out] = false;
    g.lastEvent = { kind: 'voted', id: out, role: g.roles[out] };
    room.system(`⚖️ The town voted out ${nm(room, g, out)}. They were a ${ROLES[g.roles[out]].emoji} ${ROLES[g.roles[out]].name}!`, g.roles[out] === 'mafia' ? 'good' : 'warn');
  } else {
    g.lastEvent = { kind: 'novote' };
    room.system(max ? '🤝 It’s a tie! Nobody was eliminated today.' : '🤷 Everyone abstained. Nobody was eliminated today.');
  }
  if (checkWin(room, g)) return;
  g.phase = 'dusk';
  g.endsAt = Date.now() + DUSK_MS;
  room.setTimer(() => night(room, g), DUSK_MS);
  room.broadcast();
}

module.exports = {
  title: 'Mafia',
  minPlayers: 2,
  // 4+ including bots.
  check(room) {
    const total = room.connectedIds().length + optNum(room, 'bots', [0, 1, 2, 3, 4], 0);
    return total < MIN_TOTAL ? `Mafia needs ${MIN_TOTAL} players. Add ${MIN_TOTAL - total} bot${MIN_TOTAL - total > 1 ? 's' : ''} in the game settings!` : null;
  },
  create(room) {
    const nBots = optNum(room, 'bots', [0, 1, 2, 3, 4], 0);
    const bots = Object.fromEntries(shuffle(BOT_NAMES).slice(0, nBots).map((name, i) => [`bot-${i + 1}`, name]));
    const order = shuffle([...room.connectedIds(), ...Object.keys(bots)]);
    return {
      order, bots, roles: assignRoles(order, optBool(room, 'sheriff')), alive: Object.fromEntries(order.map((id) => [id, true])),
      day: 0, phase: 'night', mafiaVotes: {}, votes: {}, findings: [], lastEvent: null, lastSave: null,
      storyteller: room.opts?.storyteller !== false && room.opts?.storyteller !== 'false',
      dayMs: optNum(room, 'dayTime', [60, 120, 180], 120) * 1000,
    };
  },
  start(room, g) {
    room.system(`🎭 Roles have been dealt${Object.keys(g.bots).length ? ` (with ${Object.keys(g.bots).length} bot${Object.keys(g.bots).length > 1 ? 's' : ''})` : ''}. Check your card, and keep it secret!`);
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
    if (g.phase === 'night' && nightDone(g)) resolveNight(room, g);
    else if (g.phase === 'story' && g.teller === pid) announce(room, g);
    else if (g.phase === 'day' && living(g).every((id) => g.votes[id])) dusk(room, g);
  },

  // Night: only the Mafia can talk (to each other). The dead talk only among themselves.
  chat(room, g, pid, text) {
    if (g.phase === 'over' || !g.order.includes(pid)) return false;
    const p = room.player(pid);
    const msg = { from: pid, name: p.name, color: p.color, text };
    if (!g.alive[pid]) {
      room.chat({ ...msg, name: `👻 ${p.name}`, secret: true }, g.order.filter((id) => !g.alive[id] && !isBot(g, id)));
      return true;
    }
    if (g.phase === 'night' || g.phase === 'story') {
      if (g.roles[pid] === 'mafia' && g.phase === 'night') {
        room.chat({ ...msg, name: `🔪 ${p.name}`, secret: true }, withRole(g, 'mafia').filter((id) => !isBot(g, id)));
        return true;
      }
      room.system('🤫 Shh, it’s night. You can talk again in the morning.', 'warn', [pid]);
      return true;
    }
    return false;
  },

  action(room, g, pid, data) {
    if (data.type === 'story' && g.phase === 'story' && pid === g.teller) {
      const text = String(data.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 400);
      g.story = text || null;
      return announce(room, g);
    }
    if (!g.alive[pid]) return;
    if (data.type === 'night') nightAction(room, g, pid, data.target);
    else if (data.type === 'vote') dayVote(room, g, pid, data.target);
  },

  view(room, g, pid) {
    const role = g.roles[pid];
    const over = g.phase === 'over';
    const teller = g.phase === 'story' && pid === g.teller;
    return {
      phase: g.phase,
      day: g.day,
      endsAt: g.endsAt,
      order: g.order,
      alive: g.alive,
      bots: g.bots,
      me: g.order.includes(pid) ? { role, ...ROLES[role], alive: g.alive[pid] } : null,
      team: role === 'mafia' || over ? g.order.filter((id) => g.roles[id] === 'mafia') : [],
      roles: over ? g.roles : Object.fromEntries(g.order.filter((id) => !g.alive[id]).map((id) => [id, g.roles[id]])),
      roleInfo: ROLES,
      // Night info is private to the relevant role
      mafiaVotes: role === 'mafia' ? g.mafiaVotes : null,
      mySave: role === 'doctor' ? g.save : null,
      lastSave: role === 'doctor' ? g.lastSave : null,
      myCheck: role === 'detective' ? g.check : null,
      findings: role === 'detective' ? g.findings : [],
      sheriff: role === 'sheriff',
      // Storyteller: only they learn what happened, until they tell it.
      teller: g.phase === 'story' ? g.teller : null,
      truth: teller ? g.pending : null,
      story: g.phase === 'morning' ? g.story : null,
      votes: g.phase === 'day' || g.phase === 'dusk' ? g.votes : null,
      counts: g.phase === 'day' || g.phase === 'dusk' ? tally(g) : null,
      lastEvent: g.lastEvent,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
