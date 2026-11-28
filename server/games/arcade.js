const { standings, optChoice } = require('./util');

// Score attack: everyone plays their own copy of the game (same random seed, so it's fair) right in
// their browser, and sends their score when they finish. Live scores show while playing.
// Highest score wins. Solo players just chase their personal best.
function makeArcade({ title, variants = null, lowerIsBetter = false }) {
  const finish = (room, g) => {
    room.clearTimers();
    g.phase = 'over';
    g.results = standings(room).map((r) => ({ ...r, note: g.players[r.id]?.done ? g.players[r.id].label || '' : 'didn’t finish' }));
    if (g.order.length > 1) room.system(`🏆 ${g.results[0]?.name} wins ${title}!`, 'good');
    else room.system(`🏁 ${title}: ${g.players[g.order[0]]?.label || g.players[g.order[0]]?.score || 0}`, 'good');
    room.broadcast();
  };
  const live = (room, g) => g.order.filter((id) => room.player(id)?.connected);
  return {
    title,
    minPlayers: 1,
    create(room) {
      const order = room.connectedIds();
      return {
        seed: Math.floor(Math.random() * 2 ** 31), phase: 'play', order,
        variant: variants ? optChoice(room, 'variant', variants, variants[0]) : null,
        players: Object.fromEntries(order.map((id) => [id, { score: 0, done: false }])),
      };
    },
    join(room, g, pid) { if (!g.players[pid]) { g.order.push(pid); g.players[pid] = { score: 0, done: false }; } },
    leave(room, g) { if (g.phase === 'play' && live(room, g).every((id) => g.players[id].done)) finish(room, g); },
    action(room, g, pid, data) {
      const p = g.players[pid];
      if (!p || p.done || g.phase !== 'play') return;
      const score = Math.max(0, Math.min(1e9, Math.floor(Number(data.score) || 0)));
      if (data.type === 'progress') {
        p.score = score;
        // Others' live scores: at most one update a second.
        if (!g.pending) { g.pending = true; room.setTimer(() => { g.pending = false; room.broadcast(); }, 1000); }
      } else if (data.type === 'done') {
        Object.assign(p, { score, done: true, label: String(data.label || '').slice(0, 40) });
        // Points: the score itself, or (for "lower is better" games like time) a points conversion done by the client.
        room.addScore(pid, score);
        if (live(room, g).every((id) => g.players[id].done)) finish(room, g); else room.broadcast();
      }
    },
    view(room, g, pid) {
      return {
        phase: g.phase, seed: g.seed, variant: g.variant, lowerIsBetter,
        me: g.players[pid] || null,
        board: g.order.filter((id) => room.player(id)).map((id) => ({ id, score: g.players[id].score, done: g.players[id].done, label: g.players[id].label || '' })),
        results: g.results || null,
      };
    },
  };
}

module.exports = { makeArcade };
