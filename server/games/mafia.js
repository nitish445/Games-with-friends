const { shuffle, pick, optNum, optBool } = require('./util');

// Mafia: secret roles, night kills, day accusations and trials.
//
// Flow: intro (role reveal) → night → [storytime] → morning → day (accuse) → [defense → judgement] → dusk → night …
// Night: the Mafia choose a victim, the Doctor protects someone (never the same person two nights running),
// the Detective investigates (the Godfather looks innocent to them).
// Day: everyone votes who to put on trial (or abstains); the Sheriff's vote counts double. Most votes goes
// on trial (a tie means nobody). On trial: last words, then everyone votes Guilty or Innocent.
// The Jester wins alone if the town executes them. Village wins when all Mafia are gone; Mafia win when
// they equal or outnumber everyone else. Every vote is public and kept in the town records.
const INTRO_MS = 7_000;
const NIGHT_MS = 40_000;
const STORY_MS = 60_000;
const MORNING_MS = 7_000;
const STORY_READ_MS = 14_000;
const DEFENSE_MS = 25_000;
const JUDGE_MS = 15_000;
const DUSK_MS = 8_000;
const MIN_TOTAL = 4;

const ROLES = {
  mafia: { name: 'Mafia', emoji: '🔪', team: 'mafia', blurb: 'Each night, agree with your fellow Mafia on someone to eliminate. By day, blend in.' },
  godfather: { name: 'Godfather', emoji: '🎩', team: 'mafia', blurb: 'You lead the Mafia. You choose victims with your team, and the Detective sees you as innocent.' },
  doctor: { name: 'Doctor', emoji: '💉', team: 'village', blurb: 'Each night, protect one person (you can pick yourself), but not the same person two nights in a row.' },
  detective: { name: 'Detective', emoji: '🕵️', team: 'village', blurb: 'Each night, investigate one person to learn if they are Mafia. (The Godfather fools you!)' },
  sheriff: { name: 'Sheriff', emoji: '⭐', team: 'village', blurb: 'Your votes count twice during the day. Use your influence wisely!' },
  jester: { name: 'Jester', emoji: '🃏', team: 'jester', blurb: 'You win ALONE if the town votes you out. Act suspicious… but not too suspicious!' },
  villager: { name: 'Villager', emoji: '🧑‍🌾', team: 'village', blurb: 'Find the Mafia by talking, watching the votes, and voting during the day.' },
};
const KILL_TEXTS = [
  '{x} never woke up 💤', '{x} was found face-down in the village pond 🌊', '{x} went to buy milk at midnight and never came back 🥛',
  '{x} was “accidentally” locked in the cold storage 🧊', '{x} was last seen arguing with a stranger in a black hat 🎩',
  '{x} slipped on a very suspicious banana peel 🍌', '{x}’s chai was a little too strong last night ☕',
];
const SAVE_TEXTS = [
  'The Mafia struck, but the Doctor got there just in time! 💉 Nobody died.',
  'A scream in the night… but the Doctor patched everyone up. 💉 Nobody died.',
];
const BOT_NAMES = ['Raju', 'Pinky', 'Bunty', 'Chintu', 'Golu', 'Babli', 'Tinku', 'Sweety'];
const BOT_LINES = [
  'I was asleep the whole night, I swear 😴', 'Something about {x} feels suspicious 🤔', 'Trust me, I’m just a simple villager.',
  'Why is nobody talking about {x}? 👀', 'I have a strong gut feeling today.', '{x}, where were you last night?',
  'Let’s not rush this vote…', 'My chai went cold, that’s how stressed I am ☕', 'Look at who {x} voted for yesterday…',
];
const BOT_PLEAS = [
  'I’m innocent! I was making Maggi all night 🍜', 'You’re making a huge mistake…', 'Check the votes! I’m being framed!',
  'If you vote me out, the Mafia wins. Think about it.', 'I literally have no idea what’s going on 😭',
];

const isMafiaRole = (r) => r === 'mafia' || r === 'godfather';
const living = (g) => g.order.filter((id) => g.alive[id]);
const isMafia = (g, id) => isMafiaRole(g.roles[id]);
const mafiaAlive = (g) => living(g).filter((id) => isMafia(g, id));
const withRole = (g, role) => living(g).filter((id) => g.roles[id] === role);
const isBot = (g, id) => id in g.bots;
const nm = (room, g, id) => (isBot(g, id) ? `🤖 ${g.bots[id]}` : room.name(id));
const weight = (g, id) => (g.roles[id] === 'sheriff' ? 2 : 1);
const fill = (t, x) => t.replace('{x}', x);

function assignRoles(ids, o) {
  const n = ids.length;
  const nMafia = n >= 10 ? 3 : n >= 7 ? 2 : 1;
  const roles = Array(nMafia).fill('mafia');
  if (o.godfather && n >= 5) roles[0] = 'godfather';
  roles.push('doctor');
  if (n >= 5) roles.push('detective');
  if (o.sheriff && roles.length < n - 1) roles.push('sheriff');
  if (o.jester && n >= 5 && roles.length < n - 1) roles.push('jester');
  while (roles.length < n) roles.push('villager');
  const shuffled = shuffle(roles);
  return Object.fromEntries(ids.map((id, i) => [id, shuffled[i]]));
}

function checkWin(room, g) {
  const m = mafiaAlive(g).length;
  const others = living(g).length - m;
  if (m === 0) return end(room, g, 'village');
  if (m >= others) return end(room, g, 'mafia');
  return false;
}

function end(room, g, winner, jesterId) {
  room.clearTimers();
  g.phase = 'over';
  g.winner = winner;
  if (winner === 'jester') room.addScore(jesterId, 6);
  else g.order.forEach((id) => { if (ROLES[g.roles[id]].team === winner) room.addScore(id, 3); });
  g.order.forEach((id) => { if (g.alive[id]) room.addScore(id, 1); });
  room.system(winner === 'village' ? '🎉 The Village wins! All the Mafia are gone.'
    : winner === 'mafia' ? '🔪 The Mafia win! They took over the town.'
      : `🃏 ${nm(room, g, jesterId)} was the JESTER and wanted to be voted out. The Jester wins!`, 'good');
  g.results = [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));
  room.broadcast();
  return true;
}

// ---------- Bots ----------
function botsNight(room, g) {
  for (const id of living(g).filter((x) => isBot(g, x))) {
    const role = g.roles[id];
    if (!['mafia', 'godfather', 'doctor', 'detective'].includes(role)) continue;
    room.setTimer(() => {
      if (g.phase !== 'night' || !g.alive[id]) return;
      let target = null;
      if (isMafiaRole(role)) {
        const picks = Object.values(g.mafiaVotes).filter((t) => g.alive[t]);
        target = picks.length ? pick(picks) : pick(living(g).filter((x) => !isMafia(g, x)));
      } else if (role === 'doctor') target = pick(living(g).filter((x) => x !== g.lastSave));
      else target = pick(living(g).filter((x) => x !== id && !g.findings.some((f) => f.id === x)));
      if (target) nightAction(room, g, id, target);
    }, 3000 + Math.random() * 9000);
  }
}

function botsDay(room, g) {
  const bots = living(g).filter((x) => isBot(g, x));
  if (bots.length && Math.random() < 0.85) {
    const speaker = pick(bots);
    room.setTimer(() => {
      if (g.phase !== 'day' || !g.alive[speaker]) return;
      const x = nm(room, g, pick(living(g).filter((id) => id !== speaker)));
      room.chat({ from: speaker, name: `🤖 ${g.bots[speaker]}`, color: '#adb5bd', text: fill(pick(BOT_LINES), x) });
    }, 4000 + Math.random() * 8000);
  }
  for (const id of bots) {
    room.setTimer(() => {
      if (g.phase !== 'day' || !g.alive[id]) return;
      const others = living(g).filter((x) => x !== id);
      let target;
      if (isMafia(g, id)) target = pick(others.filter((x) => !isMafia(g, x))) || 'abstain';
      else {
        const counts = tally(g);
        const lead = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
        target = lead && lead !== id && Math.random() < 0.7 ? lead : Math.random() < 0.2 ? 'abstain' : pick(others);
      }
      dayVote(room, g, id, target);
    }, 10000 + Math.random() * Math.min(40000, g.dayMs * 0.6));
  }
}

function botsTrial(room, g) {
  if (isBot(g, g.accused)) {
    room.setTimer(() => { if (g.phase === 'defense') defend(room, g, g.accused, pick(BOT_PLEAS)); }, 3000 + Math.random() * 3000);
  }
}

function botsJudge(room, g) {
  for (const id of living(g).filter((x) => isBot(g, x) && x !== g.accused)) {
    room.setTimer(() => {
      if (g.phase !== 'judgement') return;
      const guilty = isMafia(g, id) ? !isMafia(g, g.accused) : Math.random() < 0.65;
      judge(room, g, id, guilty ? 'guilty' : 'innocent');
    }, 2000 + Math.random() * 7000);
  }
}

// ---------- Night ----------
function night(room, g) {
  room.clearTimers();
  g.day++;
  g.phase = 'night';
  g.mafiaVotes = {};
  g.save = null;
  g.check = null;
  g.story = null;
  g.accused = null;
  g.trial = null;
  g.endsAt = Date.now() + NIGHT_MS;
  room.system(`🌙 Night ${g.day} falls. Everyone close your eyes… Mafia, Doctor and Detective, make your moves.`);
  room.setTimer(() => resolveNight(room, g), NIGHT_MS);
  botsNight(room, g);
  room.broadcast();
}

function nightDone(g) {
  const mafiaDone = mafiaAlive(g).every((id) => g.mafiaVotes[id]);
  const docDone = !withRole(g, 'doctor').length || g.save;
  const detDone = !withRole(g, 'detective').length || g.check;
  return mafiaDone && docDone && detDone;
}

function nightAction(room, g, pid, target) {
  if (g.phase !== 'night' || !g.alive[pid] || !g.alive[target]) return;
  const role = g.roles[pid];
  if (isMafiaRole(role) && !isMafia(g, target)) g.mafiaVotes[pid] = target;
  else if (role === 'doctor' && target !== g.lastSave) g.save = target;
  else if (role === 'detective' && target !== pid && !g.check) g.check = target;
  else return;
  if (nightDone(g)) resolveNight(room, g);
  else room.broadcast();
}

function resolveNight(room, g) {
  if (g.phase !== 'night') return;
  room.clearTimers();
  const counts = {};
  Object.values(g.mafiaVotes).forEach((t) => { counts[t] = (counts[t] || 0) + 1; });
  const max = Math.max(0, ...Object.values(counts));
  const victim = shuffle(Object.keys(counts).filter((t) => counts[t] === max))[0] || null;
  g.pending = victim && victim !== g.save ? { kind: 'killed', id: victim } : { kind: victim ? 'saved' : 'quiet', id: victim };
  g.lastSave = g.save;
  // The Godfather looks innocent to the Detective.
  if (g.check) g.findings.push({ id: g.check, mafia: g.roles[g.check] === 'mafia', night: g.day });

  const humans = g.order.filter((id) => !isBot(g, id) && room.player(id)?.connected && id !== g.pending.id);
  const ghosts = humans.filter((id) => !g.alive[id]);
  const teller = g.storyteller && humans.length ? pick(ghosts.length ? ghosts : humans) : null;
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
  let text;
  if (ev.kind === 'killed') {
    g.alive[ev.id] = false;
    g.lastEvent = { kind: 'killed', id: ev.id, role: g.roles[ev.id], flavor: fill(pick(KILL_TEXTS), nm(room, g, ev.id)) };
    text = `☠️ ${g.lastEvent.flavor}. They were a ${ROLES[g.roles[ev.id]].emoji} ${ROLES[g.roles[ev.id]].name}.`;
    room.system(text, 'warn');
  } else {
    g.lastEvent = { kind: ev.kind, flavor: ev.kind === 'saved' ? pick(SAVE_TEXTS) : '🌅 A quiet night. Nobody died.' };
    text = g.lastEvent.flavor;
    room.system(text, 'good');
  }
  g.history.push({ day: g.day, kind: 'night', event: g.lastEvent, story: g.story || null, teller: g.story ? g.teller : null });
  if (checkWin(room, g)) return;
  g.phase = 'morning';
  g.endsAt = Date.now() + (g.story ? STORY_READ_MS : MORNING_MS);
  room.setTimer(() => day(room, g), g.story ? STORY_READ_MS : MORNING_MS);
  room.broadcast();
}

// ---------- Day ----------
function day(room, g) {
  room.clearTimers();
  g.phase = 'day';
  g.votes = {};
  g.endsAt = Date.now() + g.dayMs;
  room.system(g.trialMode
    ? '☀️ Day time! Discuss, then vote who to put on trial. Everyone can see who votes for whom.'
    : '☀️ Day time! Discuss and vote who to eliminate (or abstain). Everyone can see who votes for whom.');
  room.setTimer(() => endDay(room, g), g.dayMs);
  botsDay(room, g);
  room.broadcast();
}

// Votes per target; the Sheriff counts twice. Abstentions don't count.
function tally(g) {
  const counts = {};
  for (const [voter, t] of Object.entries(g.votes)) {
    if (t === 'abstain' || !g.alive[t]) continue;
    counts[t] = (counts[t] || 0) + weight(g, voter);
  }
  return counts;
}

function dayVote(room, g, pid, target) {
  if (g.phase !== 'day' || !g.alive[pid]) return;
  if (target !== 'abstain' && (!g.alive[target] || target === pid)) return;
  g.votes[pid] = target;
  if (living(g).every((id) => g.votes[id])) endDay(room, g);
  else room.broadcast();
}

function endDay(room, g) {
  if (g.phase !== 'day') return;
  room.clearTimers();
  const counts = tally(g);
  const max = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter((t) => counts[t] === max);
  const accused = max > 0 && top.length === 1 ? top[0] : null;
  g.history.push({ day: g.day, kind: 'votes', votes: { ...g.votes }, counts, accused });
  if (!accused) {
    g.lastEvent = { kind: 'novote', tie: max > 0 };
    room.system(max ? '🤝 It’s a tie! Nobody goes on trial today.' : '🤷 Everyone abstained. Nobody goes on trial today.');
    return dusk(room, g);
  }
  if (!g.trialMode) return execute(room, g, accused, null);
  g.accused = accused;
  g.trial = { accused, defense: null, verdict: {}, guilty: [], innocent: [] };
  g.phase = 'defense';
  g.endsAt = Date.now() + DEFENSE_MS;
  room.system(`⚖️ ${nm(room, g, accused)} is on trial! Last words…`, 'warn');
  room.setTimer(() => toJudgement(room, g), DEFENSE_MS);
  botsTrial(room, g);
  room.broadcast();
}

function defend(room, g, pid, text) {
  if (g.phase !== 'defense' || pid !== g.accused) return;
  g.trial.defense = String(text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300) || null;
  if (g.trial.defense) room.chat({ system: true, kind: 'info', text: `⚖️ ${nm(room, g, pid)}: “${g.trial.defense}”` });
  toJudgement(room, g);
}

function toJudgement(room, g) {
  if (g.phase !== 'defense') return;
  room.clearTimers();
  g.phase = 'judgement';
  g.endsAt = Date.now() + JUDGE_MS;
  room.setTimer(() => verdict(room, g), JUDGE_MS);
  botsJudge(room, g);
  room.broadcast();
}

function judge(room, g, pid, choice) {
  if (g.phase !== 'judgement' || !g.alive[pid] || pid === g.accused || !['guilty', 'innocent', 'abstain'].includes(choice)) return;
  g.trial.verdict[pid] = choice;
  if (living(g).filter((id) => id !== g.accused).every((id) => g.trial.verdict[id])) verdict(room, g);
  else room.broadcast();
}

function verdict(room, g) {
  if (g.phase !== 'judgement') return;
  room.clearTimers();
  const t = g.trial;
  t.guilty = Object.keys(t.verdict).filter((id) => t.verdict[id] === 'guilty');
  t.innocent = Object.keys(t.verdict).filter((id) => t.verdict[id] === 'innocent');
  const sum = (ids) => ids.reduce((n, id) => n + weight(g, id), 0);
  t.guiltyN = sum(t.guilty);
  t.innocentN = sum(t.innocent);
  t.executed = t.guiltyN > t.innocentN;
  g.history.push({ day: g.day, kind: 'trial', accused: t.accused, defense: t.defense, guilty: t.guilty, innocent: t.innocent, guiltyN: t.guiltyN, innocentN: t.innocentN, executed: t.executed, role: t.executed ? g.roles[t.accused] : null });
  if (t.executed) return execute(room, g, t.accused, t);
  g.lastEvent = { kind: 'spared', id: t.accused };
  room.system(`😇 ${nm(room, g, t.accused)} was found INNOCENT (${t.guiltyN} guilty vs ${t.innocentN} innocent) and goes free.`, 'good');
  dusk(room, g);
}

function execute(room, g, id, trial) {
  g.alive[id] = false;
  g.lastEvent = { kind: 'voted', id, role: g.roles[id], trial: !!trial };
  if (!trial) g.history[g.history.length - 1].executed = true;
  room.system(`⚖️ The town has spoken: ${nm(room, g, id)} is out${trial ? ` (${trial.guiltyN} guilty vs ${trial.innocentN} innocent)` : ''}. They were a ${ROLES[g.roles[id]].emoji} ${ROLES[g.roles[id]].name}!`,
    isMafia(g, id) ? 'good' : 'warn');
  if (g.roles[id] === 'jester') return end(room, g, 'jester', id);
  if (checkWin(room, g)) return;
  dusk(room, g);
}

function dusk(room, g) {
  room.clearTimers();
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
    const on = (k, def) => (room.opts?.[k] === undefined ? def : optBool(room, k));
    return {
      order, bots,
      roles: assignRoles(order, { sheriff: optBool(room, 'sheriff'), jester: optBool(room, 'jester'), godfather: optBool(room, 'godfather') }),
      alive: Object.fromEntries(order.map((id) => [id, true])),
      day: 0, phase: 'intro', mafiaVotes: {}, votes: {}, findings: [], history: [], lastEvent: null, lastSave: null,
      storyteller: on('storyteller', true),
      trialMode: on('trial', true),
      dayMs: optNum(room, 'dayTime', [60, 120, 180], 120) * 1000,
    };
  },
  start(room, g) {
    const nb = Object.keys(g.bots).length;
    room.system(`🎭 Roles have been dealt${nb ? ` (with ${nb} bot${nb > 1 ? 's' : ''})` : ''}. Keep yours secret!`);
    g.endsAt = Date.now() + INTRO_MS;
    room.setTimer(() => night(room, g), INTRO_MS);
  },
  leave(room, g, pid) {
    if (!g.order.includes(pid) || g.phase === 'over') return;
    if (g.alive[pid]) {
      g.alive[pid] = false;
      room.system(`${room.name(pid)} left the game. They were a ${ROLES[g.roles[pid]].name}.`);
    }
    delete g.mafiaVotes[pid];
    delete g.votes[pid];
    if (g.trial) delete g.trial.verdict[pid];
    if (checkWin(room, g)) return;
    if (g.phase === 'night' && nightDone(g)) resolveNight(room, g);
    else if (g.phase === 'story' && g.teller === pid) announce(room, g);
    else if (g.phase === 'day' && living(g).every((id) => g.votes[id])) endDay(room, g);
    else if ((g.phase === 'defense' || g.phase === 'judgement') && pid === g.accused) dusk(room, g);
    else if (g.phase === 'judgement' && living(g).filter((id) => id !== g.accused).every((id) => g.trial.verdict[id])) verdict(room, g);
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
      if (isMafia(g, pid) && g.phase === 'night') {
        room.chat({ ...msg, name: `🔪 ${p.name}`, secret: true }, mafiaAlive(g).filter((id) => !isBot(g, id)));
        return true;
      }
      room.system('🤫 Shh, it’s night. You can talk again in the morning.', 'warn', [pid]);
      return true;
    }
    return false;
  },

  action(room, g, pid, data) {
    if (data.type === 'story' && g.phase === 'story' && pid === g.teller) {
      g.story = String(data.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 400) || null;
      return announce(room, g);
    }
    if (!g.alive[pid]) return;
    if (data.type === 'night') nightAction(room, g, pid, data.target);
    else if (data.type === 'vote') dayVote(room, g, pid, data.target);
    else if (data.type === 'defend') defend(room, g, pid, data.text);
    else if (data.type === 'judge') judge(room, g, pid, data.choice);
  },

  view(room, g, pid) {
    const role = g.roles[pid];
    const over = g.phase === 'over';
    const mafiaMe = isMafiaRole(role);
    const teller = g.phase === 'story' && pid === g.teller;
    const trial = g.trial && {
      accused: g.trial.accused,
      defense: g.trial.defense,
      // Guilty/innocent votes stay secret until the verdict, then everyone sees who voted what.
      voted: Object.keys(g.trial.verdict),
      myVerdict: g.trial.verdict[pid] || null,
      guilty: g.phase === 'judgement' ? null : g.trial.guilty,
      innocent: g.phase === 'judgement' ? null : g.trial.innocent,
      guiltyN: g.trial.guiltyN, innocentN: g.trial.innocentN, executed: g.trial.executed,
    };
    return {
      phase: g.phase,
      day: g.day,
      endsAt: g.endsAt,
      order: g.order,
      alive: g.alive,
      bots: g.bots,
      me: g.order.includes(pid) ? { role, ...ROLES[role], alive: g.alive[pid] } : null,
      team: mafiaMe || over ? g.order.filter((id) => isMafia(g, id)) : [],
      roles: over ? g.roles : Object.fromEntries(g.order.filter((id) => !g.alive[id]).map((id) => [id, g.roles[id]])),
      roleInfo: ROLES,
      mafiaVotes: mafiaMe ? g.mafiaVotes : null,
      mySave: role === 'doctor' ? g.save : null,
      lastSave: role === 'doctor' ? g.lastSave : null,
      myCheck: role === 'detective' ? g.check : null,
      findings: role === 'detective' ? g.findings : [],
      sheriffs: g.order.filter((id) => g.roles[id] === 'sheriff' && (over || !g.alive[id] || id === pid)),
      teller: g.phase === 'story' ? g.teller : null,
      truth: teller ? g.pending : null,
      story: g.phase === 'morning' ? g.story : null,
      trialMode: g.trialMode,
      votes: ['day', 'defense', 'judgement'].includes(g.phase) ? g.votes : null,
      counts: g.phase === 'day' ? tally(g) : null,
      accused: g.accused || null,
      trial,
      lastEvent: g.lastEvent,
      history: g.history,
      winner: g.winner || null,
      results: g.results || null,
    };
  },
};
