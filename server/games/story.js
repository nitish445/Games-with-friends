const { shuffle, standings, optNum } = require('./util');

// Story Chain: one story per player, all written at the same time. Each turn you add a line to a
// different story, seeing ONLY the line before yours. Then the stories are read out and everyone
// votes for the funniest line (+1 per vote).
const WRITE_MS = 45_000;
const READ_MS_PER_LINE = 3_500;
const VOTE_MS = 40_000;
const OPENERS = [
  'It was a perfectly normal Tuesday until the goat walked into the meeting.',
  'Nobody expected the wedding DJ to be a retired astronaut.',
  'The auto-rickshaw driver said, “Hold on tight, we’re going to the Moon.”',
  'Grandma had one rule: never open the fridge after midnight.',
  'The WhatsApp group went silent after Rahul sent that photo.',
  'On the first day of college, the principal arrived on an elephant.',
  'The pizza delivery came with a note: “We know what you did.”',
  'My neighbour’s parrot started speaking fluent Spanish overnight.',
  'The cricket match was going fine until the ball started talking.',
  'Mom said the samosas were missing, and everyone looked at the dog.',
  'The Wi-Fi password was the answer to a mystery from 1987.',
  'Our school trip to the zoo ended with a monkey stealing the teacher’s phone.',
];
const clean = (t) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160);

function writeTurn(room, g) {
  room.clearTimers();
  g.phase = 'write';
  g.written = {};
  g.endsAt = Date.now() + WRITE_MS;
  room.setTimer(() => endTurn(room, g), WRITE_MS);
  room.broadcast();
}

// The story player `pid` writes on this turn: shift by turn number so everyone touches every story.
const storyFor = (g, pid) => (g.authors.indexOf(pid) + g.turn) % g.stories.length;

function endTurn(room, g) {
  if (g.phase !== 'write') return;
  room.clearTimers();
  for (const pid of g.authors) {
    const st = g.stories[storyFor(g, pid)];
    st.lines.push({ id: pid, text: g.written[pid] || '…(fell asleep while writing) 😴' });
  }
  g.turn++;
  if (g.turn >= g.lines) return read(room, g, 0);
  writeTurn(room, g);
}

function read(room, g, i) {
  room.clearTimers();
  g.phase = 'read';
  g.reading = i;
  const ms = READ_MS_PER_LINE * (g.stories[i].lines.length + 1);
  g.endsAt = Date.now() + ms;
  room.setTimer(() => (i + 1 < g.stories.length ? read(room, g, i + 1) : vote(room, g)), ms);
  room.broadcast();
}

function vote(room, g) {
  room.clearTimers();
  g.phase = 'vote';
  g.votes = {};
  g.endsAt = Date.now() + VOTE_MS;
  room.setTimer(() => tally(room, g), VOTE_MS);
  room.broadcast();
}

function tally(room, g) {
  if (g.phase !== 'vote') return;
  room.clearTimers();
  const counts = {};
  for (const key of Object.values(g.votes)) counts[key] = (counts[key] || 0) + 1;
  for (const [key, n] of Object.entries(counts)) {
    const [s, l] = key.split(':').map(Number);
    const line = g.stories[s]?.lines[l];
    if (line?.id) room.addScore(line.id, n);
  }
  g.counts = counts;
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (best) {
    const [s, l] = best[0].split(':').map(Number);
    const line = g.stories[s].lines[l];
    room.system(`😂 Funniest line (${best[1]} vote${best[1] > 1 ? 's' : ''}): “${line.text}” by ${room.name(line.id)}`, 'good');
  }
  g.phase = 'over';
  g.results = standings(room);
  room.broadcast();
}

module.exports = {
  title: 'Story Chain',
  minPlayers: 3,
  create(room) {
    const authors = shuffle(room.connectedIds());
    const openers = shuffle(OPENERS);
    return {
      authors, turn: 0, lines: optNum(room, 'rounds', [4, 6, 8], Math.min(6, Math.max(4, authors.length))),
      stories: authors.map((id, i) => ({ opener: openers[i % openers.length], lines: [] })),
      written: {}, votes: {},
    };
  },
  start: (room, g) => writeTurn(room, g),
  leave(room, g) {
    const here = g.authors.filter((id) => room.player(id)?.connected);
    if (g.phase === 'write' && here.every((id) => id in g.written)) endTurn(room, g);
    else if (g.phase === 'vote' && room.connectedIds().every((id) => id in g.votes)) tally(room, g);
  },
  action(room, g, pid, data) {
    if (data.type === 'line' && g.phase === 'write' && g.authors.includes(pid)) {
      const text = clean(data.text);
      if (text.length < 2) return;
      g.written[pid] = text;
      if (g.authors.filter((id) => room.player(id)?.connected).every((id) => id in g.written)) endTurn(room, g);
      else room.broadcast();
    } else if (data.type === 'skipRead' && g.phase === 'read' && pid === room.hostId) {
      g.reading + 1 < g.stories.length ? read(room, g, g.reading + 1) : vote(room, g);
    } else if (data.type === 'vote' && g.phase === 'vote') {
      const [s, l] = String(data.key || '').split(':').map(Number);
      const line = g.stories[s]?.lines[l];
      if (!line || line.id === pid) return;
      g.votes[pid] = `${s}:${l}`;
      if (room.connectedIds().every((id) => id in g.votes)) tally(room, g);
      else room.broadcast();
    }
  },
  view(room, g, pid) {
    const idx = g.authors.includes(pid) ? storyFor(g, pid) : -1;
    const st = idx >= 0 ? g.stories[idx] : null;
    const reveal = g.phase === 'read' || g.phase === 'vote' || g.phase === 'over';
    return {
      phase: g.phase, turn: g.turn, lines: g.lines, endsAt: g.endsAt, wrote: Object.keys(g.written || {}),
      myLine: g.written?.[pid] || null,
      // While writing you only see the previous line of the story you're adding to.
      prev: g.phase === 'write' && st ? (st.lines.length ? st.lines[st.lines.length - 1].text : st.opener) : null,
      first: g.phase === 'write' && st ? !st.lines.length : false,
      reading: g.reading ?? null,
      stories: reveal ? g.stories.slice(0, g.phase === 'read' ? g.reading + 1 : undefined) : null,
      myVote: g.votes?.[pid] || null,
      voted: Object.keys(g.votes || {}),
      counts: g.phase === 'over' ? g.counts : null,
      results: g.results || null,
    };
  },
};
