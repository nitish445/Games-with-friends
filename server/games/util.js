const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const normalize = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// Final standings for the "game over" screen.
const standings = (room) =>
  [...room.players].sort((a, b) => b.score - a.score).map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score }));

// Host settings: a number from an allowed list, a boolean, or a list of custom words (one per line or comma).
const optNum = (room, key, allowed, def) => (allowed.includes(Number(room.opts?.[key])) ? Number(room.opts[key]) : def);
const optBool = (room, key) => room.opts?.[key] === true || room.opts?.[key] === 'true';
const optChoice = (room, key, allowed, def) => (allowed.includes(room.opts?.[key]) ? room.opts[key] : def);
const optList = (room, key, max = 200) => [...new Set(String(room.opts?.[key] || '')
  .split(/[\n,]+/).map((w) => w.replace(/[\u0000-\u001f]/g, '').trim()).filter((w) => w.length >= 2 && w.length <= 60))].slice(0, max);

// Split players into two teams (Red / Blue), alternating so sizes stay even.
function makeTeams(ids) {
  const teams = {};
  shuffle(ids).forEach((id, i) => { teams[id] = i % 2; });
  return teams;
}
const teamTotals = (room, teams) => {
  const t = [0, 0];
  for (const [id, team] of Object.entries(teams)) t[team] += room.player(id)?.score || 0;
  return t;
};

module.exports = { pick, shuffle, normalize, levenshtein, standings, optNum, optBool, optChoice, optList, makeTeams, teamTotals };
