/* RPS Showdown: simultaneous rock-paper-scissors against the whole room. */
(() => {
  const ICON = { rock: '✊', paper: '✋', scissors: '✌️' };
  let app, el;

  App.registerGame('rps', {
    mount(c, a) { app = a; el = c; },
    tag(g, id) {
      if (!g) return '';
      if (g.phase === 'pick') return g.picked.includes(id) ? '✅ ready' : '🤔 thinking';
      if (g.phase === 'result' && g.picks) return g.picks[id] ? `${ICON[g.picks[id]]} +${g.gains[id] || 0}` : 'no pick';
      return '';
    },
    update(g) {
      if (g.phase === 'over') {
        el.innerHTML = app.resultsHtml(g.results, '🏆 Final scores');
        app.bindResults(el);
        return;
      }
      const head = `<p class="status">Round ${g.round}/${g.rounds} ${app.timer(g.endsAt)}</p>`;
      if (g.phase === 'pick') {
        el.innerHTML = `<div class="center">${head}
          <p>${g.myPick ? 'Locked in! Waiting for the others…' : 'Pick your throw — you score a point for each player you beat.'}</p>
          <div class="rps-choices">${Object.entries(ICON).map(([k, v]) => `<button data-pick="${k}" class="${g.myPick === k ? 'on' : ''}" ${g.myPick ? 'disabled' : ''} title="${k}">${v}</button>`).join('')}</div>
          <p class="muted">${g.picked.length}/${app.state.players.filter((p) => p.connected).length} ready</p>
        </div>`;
        el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => app.action({ type: 'pick', choice: b.dataset.pick })));
      } else {
        const cards = app.state.players.filter((p) => g.picks[p.id] || p.connected).map((p) => `
          <div class="rps-card">${app.avatar(p, 26)}<div><b>${app.esc(p.name)}</b></div>
          <div class="big">${g.picks[p.id] ? ICON[g.picks[p.id]] : '💤'}</div>
          <div class="gain">+${g.gains[p.id] || 0}</div></div>`).join('');
        el.innerHTML = `<div>${head}<div class="rps-grid">${cards}</div></div>`;
      }
    },
  });
})();
