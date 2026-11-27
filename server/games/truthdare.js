const { TRUTHS, DARES } = require('./fun-content');
const { TRUTHS_HI, DARES_HI } = require('./hinglish');
const { shuffle, standings, optNum, optChoice, optList } = require('./util');

// Truth or Dare with spin-the-bottle. The chosen player picks Truth or Dare, then does it (+1)
// or chickens out (-1). They spin the bottle next.
const SPIN_MS = 20_000;
const SPIN_ANIM_MS = 3_200;
const CHOOSE_MS = 20_000;
const TASK_MS = 120_000;

const alive = (room, g) => g.order.filter((id) => room.player(id)?.connected);

function draw(g, kind) {
  const deck = kind === 'truth' ? 'truths' : 'dares';
  if (!g[deck].length) g[deck] = shuffle(g.source[deck]);
  return g[deck].pop();
}

// Build the truth/dare pools from the chosen language plus the host's own prompts.
function pools(room) {
  const lang = optChoice(room, 'lang', ['en', 'hi', 'mix'], 'en');
  const pickLang = (en, hi) => (lang === 'en' ? en : lang === 'hi' ? hi : [...en, ...hi]);
  const truths = optList(room, 'truths', 100), dares = optList(room, 'dares', 100);
  return {
    truths: [...pickLang(TRUTHS, TRUTHS_HI), ...truths, ...truths], // custom ones count double, so they come up often
    dares: [...pickLang(DARES, DARES_HI), ...dares, ...dares],
  };
}

function toSpin(room, g) {
  room.clearTimers();
  g.turn++;
  if (g.turn > g.turns) return finish(room, g);
  const ids = alive(room, g);
  if (ids.length < 2) return finish(room, g);
  if (!ids.includes(g.spinner)) g.spinner = ids[0];
  g.phase = 'spin';
  g.target = null;
  g.kind = null;
  g.prompt = null;
  g.swapped = false;
  g.endsAt = Date.now() + SPIN_MS;
  room.setTimer(() => spin(room, g), SPIN_MS);
  room.broadcast();
}

function spin(room, g) {
  if (g.phase !== 'spin') return;
  room.clearTimers();
  const ids = alive(room, g).filter((id) => id !== g.spinner);
  // Favour people who've had fewer turns, so everyone gets picked.
  const fewest = Math.min(...ids.map((id) => g.picked[id] || 0));
  const pool = ids.filter((id) => (g.picked[id] || 0) <= fewest + 1);
  g.target = shuffle(pool)[0];
  g.picked[g.target] = (g.picked[g.target] || 0) + 1;
  // Point the bottle at the target's seat around the circle, plus a few full turns.
  const seats = alive(room, g);
  const angle = (360 * seats.indexOf(g.target)) / seats.length;
  g.spinAngle = (g.spinAngle || 0) + 360 * 4 + ((angle - (g.spinAngle || 0)) % 360 + 360) % 360;
  g.phase = 'spinning';
  g.endsAt = Date.now() + SPIN_ANIM_MS;
  room.setTimer(() => {
    g.phase = 'choose';
    g.endsAt = Date.now() + CHOOSE_MS;
    room.system(`🍾 The bottle points at ${room.name(g.target)}!`);
    room.setTimer(() => choose(room, g, Math.random() < 0.5 ? 'truth' : 'dare'), CHOOSE_MS);
    room.broadcast();
  }, SPIN_ANIM_MS);
  room.broadcast();
}

function choose(room, g, kind) {
  if (g.phase !== 'choose') return;
  room.clearTimers();
  g.kind = kind;
  g.prompt = draw(g, kind);
  g.phase = 'task';
  g.endsAt = Date.now() + TASK_MS;
  room.setTimer(() => resolve(room, g, true), TASK_MS);
  room.broadcast();
}

function resolve(room, g, done) {
  if (g.phase !== 'task') return;
  room.addScore(g.target, done ? 1 : -1);
  room.system(done ? `✅ ${room.name(g.target)} did it! (+1)` : `🐔 ${room.name(g.target)} chickened out! (-1)`, done ? 'good' : 'warn');
  g.history.push({ id: g.target, kind: g.kind, prompt: g.prompt, done });
  g.spinner = g.target;
  toSpin(room, g);
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  room.system(`🏆 ${g.results[0]?.name} is the bravest of them all!`, 'good');
  room.broadcast();
}

module.exports = {
  title: 'Truth or Dare',
  minPlayers: 2,
  create: (room) => {
    const order = shuffle(room.connectedIds());
    const source = pools(room);
    return {
      order, spinner: order[0], turn: 0, turns: optNum(room, 'rounds', [10, 15, 25], 15), picked: {}, history: [],
      source, truths: shuffle(source.truths), dares: shuffle(source.dares), spinAngle: 0,
    };
  },
  start: (room, g) => toSpin(room, g),
  join(room, g, pid) { if (!g.order.includes(pid)) g.order.push(pid); },
  leave(room, g, pid) {
    g.order = g.order.filter((id) => id !== pid);
    if (alive(room, g).length < 2) return finish(room, g);
    if (pid === g.target && ['spinning', 'choose', 'task'].includes(g.phase)) { g.turn--; toSpin(room, g); }
    else if (pid === g.spinner && g.phase === 'spin') { g.spinner = alive(room, g)[0]; g.turn--; toSpin(room, g); }
  },
  action(room, g, pid, data) {
    if (data.type === 'spin' && g.phase === 'spin' && pid === g.spinner) spin(room, g);
    else if (data.type === 'choose' && g.phase === 'choose' && pid === g.target && ['truth', 'dare'].includes(data.kind)) choose(room, g, data.kind);
    else if (data.type === 'swap' && g.phase === 'task' && pid === g.target && !g.swapped) {
      g.swapped = true;
      g.prompt = draw(g, g.kind);
      room.system(`🔄 ${room.name(pid)} swapped for a new ${g.kind}.`);
      room.broadcast();
    } else if (data.type === 'done' && g.phase === 'task' && (pid === g.target || pid === g.spinner)) resolve(room, g, true);
    else if (data.type === 'chicken' && g.phase === 'task' && pid === g.target) resolve(room, g, false);
  },
  view: (room, g) => ({
    phase: g.phase,
    turn: Math.min(g.turn, g.turns),
    turns: g.turns,
    seats: alive(room, g),
    spinner: g.spinner,
    target: g.target,
    spinAngle: g.spinAngle,
    kind: g.kind,
    prompt: g.prompt,
    swapped: g.swapped,
    endsAt: g.endsAt,
    history: g.history.slice(-5),
    results: g.results || null,
  }),
};
