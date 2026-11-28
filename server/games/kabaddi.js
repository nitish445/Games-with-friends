const { shuffle, standings, optNum, makeTeams } = require('./util');

// Kabaddi Dash: 🔴 Red vs 🔵 Blue, teams take turns raiding.
// RAIDER: keep tapping KABADDI! (your breath drains), tap defenders to touch them, then run home to score
//         1 point per defender touched (they're out). Run out of breath, or take too long, and you're out.
// DEFENDERS: while the raider is reaching for someone or running home, they're exposed: hit TACKLE when your
//         moving marker is in the green zone. Success = raider out, +1 (+2 "super tackle" with 3 or fewer
//         defenders left in a 5+ team). Miss = you're out and the raiders get the point.
// Out players come back as their team scores. Wiping out the whole team = ALL OUT, +2.
const TEAM = ['🔴 Red', '🔵 Blue'];
const RAID_MS = 30_000, DRAIN = 9, CHANT = 6.5, REACH_MS = 800, RETURN_MS = 1500, EXPOSE_MS = 1400;
const PERIOD = 1500, ZONE = [0.36, 0.64], GAP_MS = 3500, TICK = 200;

const marker = (raid, pid, now) => {
  const x = (((now - raid.startedAt + raid.seed[pid]) % PERIOD) + PERIOD) % PERIOD / PERIOD;
  return x < 0.5 ? x * 2 : 2 - x * 2; // triangle wave 0 → 1 → 0
};
const alive = (g, team) => Object.keys(g.teams).filter((id) => g.teams[id] === team && !g.out.has(id));

function breath(raid, now) { return Math.max(0, raid.breath - (DRAIN * (now - raid.bAt)) / 1000); }

function revive(g, team, n) {
  for (let k = 0; k < n; k++) { const id = g.outOrder.find((x) => g.teams[x] === team && g.out.has(x)); if (!id) break; g.out.delete(id); g.outOrder = g.outOrder.filter((x) => x !== id); }
}
function knockOut(g, id) { if (!g.out.has(id)) { g.out.add(id); g.outOrder.push(id); } }

function point(room, g, team, n, who) {
  g.score[team] += n;
  if (who) room.addScore(who, n);
  revive(g, team, n);
  // All out: every defender of the other team is out
  const other = 1 - team;
  if (Object.keys(g.teams).some((id) => g.teams[id] === other) && !alive(g, other).length) {
    g.score[team] += 2;
    if (who) room.addScore(who, 2);
    room.system(`💥 ALL OUT! ${TEAM[team]} +2`, 'good');
    Object.keys(g.teams).filter((id) => g.teams[id] === other).forEach((id) => g.out.delete(id));
    g.outOrder = g.outOrder.filter((id) => g.teams[id] !== other);
  }
}

function nextRaid(room, g) {
  room.clearTimers();
  if (g.raidNo >= g.raids) return finish(room, g);
  const team = g.raidNo % 2;
  g.raidNo++;
  let cand = alive(g, team).filter((id) => room.player(id)?.connected);
  if (!cand.length) { revive(g, team, 1); cand = alive(g, team).filter((id) => room.player(id)?.connected); }
  if (!cand.length) return finish(room, g);
  // Rotate raiders within the team
  g.lastRaider[team] = (g.lastRaider[team] + 1) % cand.length;
  const raider = cand[g.lastRaider[team]];
  const now = Date.now();
  g.raid = {
    raider, team, breath: 100, bAt: now, touches: [], reaching: null, returning: null, exposedUntil: 0,
    startedAt: now + GAP_MS, seed: Object.fromEntries(Object.keys(g.teams).map((id) => [id, Math.floor(Math.random() * PERIOD)])),
    taps: [], tackled: new Set(),
  };
  g.phase = 'ready';
  g.endsAt = now + GAP_MS;
  room.setTimer(() => { g.phase = 'raid'; g.raid.bAt = Date.now(); g.endsAt = Date.now() + RAID_MS; tick(room, g); room.broadcast(); }, GAP_MS);
  room.broadcast();
}

function endRaid(room, g, how) {
  const r = g.raid;
  room.clearTimers();
  const def = 1 - r.team;
  g.phase = 'result';
  if (how === 'home') {
    r.touches.forEach((id) => knockOut(g, id));
    if (r.touches.length) point(room, g, r.team, r.touches.length, r.raider);
    g.lastResult = { how, team: r.team, pts: r.touches.length, raider: r.raider };
    room.system(r.touches.length ? `🏃 ${room.name(r.raider)} is home with ${r.touches.length} point${r.touches.length > 1 ? 's' : ''}!` : `🏃 ${room.name(r.raider)} came back empty-handed.`, r.touches.length ? 'good' : '');
  } else {
    knockOut(g, r.raider);
    // Super tackle needs a real team: 5+ players on the side, 3 or fewer still standing.
    const big = Object.values(g.teams).filter((t) => t === def).length >= 5;
    const pts = how === 'tackle' && big && alive(g, def).length <= 3 ? 2 : 1;
    point(room, g, def, pts, how === 'tackle' ? r.tackler : null);
    g.lastResult = { how, team: def, pts, raider: r.raider, tackler: r.tackler || null };
    room.system(how === 'tackle' ? `🛑 ${room.name(r.tackler)} tackled ${room.name(r.raider)}!${pts === 2 ? ' SUPER TACKLE +2' : ''}` : `😮‍💨 ${room.name(r.raider)} ran out of breath!`, 'warn');
  }
  g.endsAt = Date.now() + GAP_MS;
  room.setTimer(() => nextRaid(room, g), GAP_MS);
}

function tick(room, g) {
  const r = g.raid, now = Date.now();
  if (g.phase !== 'raid') return;
  if (r.reaching && now >= r.reaching.at) { if (!r.touches.includes(r.reaching.id)) r.touches.push(r.reaching.id); r.reaching = null; Object.assign(g, { dirty: true }); }
  if (r.returning && now >= r.returning) return endRaid(room, g, 'home'), room.broadcast();
  if (breath(r, now) <= 0 || now >= g.endsAt) return endRaid(room, g, 'breath'), room.broadcast();
  room.setTimer(() => tick(room, g), TICK);
  if (g.dirty) { g.dirty = false; room.broadcast(); }
}

function finish(room, g) {
  room.clearTimers();
  g.phase = 'over';
  g.results = standings(room);
  const [r, b] = g.score;
  room.system(r === b ? `🤝 It’s a tie, ${r}–${b}!` : `🏆 ${TEAM[r > b ? 0 : 1]} wins Kabaddi ${Math.max(r, b)}–${Math.min(r, b)}!`, 'good');
  room.broadcast();
}

module.exports = {
  title: 'Kabaddi Dash',
  minPlayers: 2,
  create(room) {
    const teams = makeTeams(room.connectedIds());
    return { teams, out: new Set(), outOrder: [], score: [0, 0], raidNo: 0, raids: optNum(room, 'rounds', [6, 10, 14], 10), lastRaider: [-1, -1], phase: 'ready' };
  },
  start(room, g) { nextRaid(room, g); },
  join(room, g, pid) {
    if (pid in g.teams) return;
    const n = [0, 0];
    Object.values(g.teams).forEach((t) => n[t]++);
    g.teams[pid] = n[0] <= n[1] ? 0 : 1;
  },
  leave(room, g, pid) { if (g.phase === 'raid' && g.raid?.raider === pid) { endRaid(room, g, 'breath'); room.broadcast(); } },
  action(room, g, pid, data) {
    const r = g.raid, now = Date.now();
    if (g.phase !== 'raid' || !r) return;
    if (pid === r.raider) {
      if (data.type === 'chant') {
        r.taps = r.taps.filter((t) => now - t < 1000);
        if (r.taps.length >= 12) return; // no auto-clickers
        r.taps.push(now);
        r.breath = Math.min(100, breath(r, now) + CHANT);
        r.bAt = now;
        if (r.taps.length % 3 === 0) room.broadcast();
      } else if (data.type === 'touch' && !r.reaching && !r.returning) {
        const id = String(data.id);
        if (g.teams[id] !== 1 - r.team || g.out.has(id) || r.touches.includes(id)) return;
        r.reaching = { id, at: now + REACH_MS };
        r.exposedUntil = now + EXPOSE_MS;
        room.broadcast();
      } else if (data.type === 'home' && !r.returning) {
        r.returning = now + RETURN_MS;
        r.exposedUntil = now + RETURN_MS;
        r.reaching = null;
        room.broadcast();
      }
      return;
    }
    if (data.type === 'tackle' && g.teams[pid] === 1 - r.team && !g.out.has(pid) && !r.tackled.has(pid)) {
      if (now > r.exposedUntil) return; // only when the raider is exposed
      r.tackled.add(pid);
      const m = marker(r, pid, now);
      if (m >= ZONE[0] && m <= ZONE[1]) { r.tackler = pid; endRaid(room, g, 'tackle'); }
      else {
        knockOut(g, pid);
        r.touches = r.touches.filter((x) => x !== pid);
        point(room, g, r.team, 1, r.raider);
        room.system(`❌ ${room.name(pid)} missed the tackle and is out!`, 'warn');
      }
      room.broadcast();
    }
  },
  view(room, g, pid) {
    const r = g.raid, now = Date.now();
    return {
      phase: g.phase, teams: g.teams, score: g.score, raidNo: g.raidNo, raids: g.raids, out: [...g.out], endsAt: g.endsAt,
      teamScores: g.score, lastResult: g.phase === 'result' ? g.lastResult : null, results: g.results || null,
      raid: r ? {
        raider: r.raider, team: r.team, breath: breath(r, Math.max(now, r.bAt)), drain: g.phase === 'raid' ? DRAIN : 0, touches: r.touches,
        reaching: r.reaching?.id || null, returning: !!r.returning, exposedMs: Math.max(0, r.exposedUntil - now),
        // My tackle marker: where it is now, so the client can keep it moving.
        marker: g.teams[pid] === 1 - r.team && g.phase === 'raid' ? { phase: (((now - r.startedAt + r.seed[pid]) % PERIOD) + PERIOD) % PERIOD, period: PERIOD, zone: ZONE } : null,
        tried: r.tackled.has(pid),
      } : null,
    };
  },
};
