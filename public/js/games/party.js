/* Trivia Quiz and Most Likely To. */
(() => {
  const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9'];
  const SHAPES = ['▲', '◆', '●', '■'];

  // ---------- Trivia ----------
  (() => {
    let app, el;
    App.registerGame('trivia', {
      mount(c, a) { app = a; el = c; },
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (g.phase === 'question') return g.answered.includes(id) ? '✅ answered' : '🤔 thinking';
        return g.gains[id] ? `+${g.gains[id]}` : g.answers[id] !== undefined ? '❌' : '💤';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.teamBar(g.teams, g.teamScores) + app.resultsHtml(g.results, '🏆 Quiz results'); app.bindResults(el); return; }
        const reveal = g.phase === 'reveal';
        const online = app.state.players.filter((p) => p.connected).length;
        const opts = g.options.map((o, i) => {
          const pickers = reveal ? Object.keys(g.answers).filter((id) => g.answers[id] === i) : [];
          const cls = [
            g.myAnswer === i ? 'mine' : '',
            reveal && i === g.correct ? 'right' : '',
            reveal && i !== g.correct ? 'dim' : '',
          ].join(' ');
          return `<button class="opt ${cls}" data-opt="${i}" style="--c:${COLORS[i]}" ${g.myAnswer !== null || reveal ? 'disabled' : ''}>
            <span class="shape">${SHAPES[i]}</span><span class="otext">${app.esc(o)}</span>
            <span class="pickers">${pickers.map((id) => app.avatar(app.player(id), 22)).join('')}</span></button>`;
        }).join('');
        let note;
        if (reveal) {
          const mine = g.gains[app.pid];
          note = mine ? `<span class="you">Correct! +${mine}</span>` : g.myAnswer === null ? 'You didn’t answer' : 'Not quite!';
        } else note = g.myAnswer !== null ? `Locked in! ${g.answered.length}/${online} answered` : `${g.answered.length}/${online} answered`;
        el.innerHTML = `<div class="trivia">${app.teamBar(g.teams, g.teamScores)}
          <p class="status">Question ${g.number}/${g.total} ${app.timer(g.endsAt)}</p>
          <h2 class="question">${app.esc(g.question)}</h2>
          <div class="opts">${opts}</div>
          <p class="status small">${note}</p></div>`;
        el.querySelectorAll('[data-opt]').forEach((b) => (b.onclick = () => app.action({ type: 'answer', choice: Number(b.dataset.opt) })));
      },
    });
  })();

  // ---------- Most Likely To ----------
  (() => {
    let app, el;
    App.registerGame('mostlikely', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.winners && g.phase === 'result' ? g.winners : []),
      tag(g, id) {
        if (!g) return '';
        if (g.phase === 'vote') return g.voted.includes(id) ? '🗳️ voted' : '';
        if (g.phase === 'result' && g.counts?.[id]) return `${g.counts[id]} vote${g.counts[id] > 1 ? 's' : ''}`;
        return '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Who knows the group best'); app.bindResults(el); return; }
        const players = app.state.players.filter((p) => p.connected || g.counts?.[p.id]);
        const result = g.phase === 'result';
        const grid = players.map((p) => {
          const n = g.counts?.[p.id] || 0;
          const cls = [g.myVote === p.id ? 'on' : '', result && g.winners.includes(p.id) ? 'winner' : ''].join(' ');
          const voters = result ? Object.keys(g.votes).filter((v) => g.votes[v] === p.id).map((v) => app.pname(v)).join(', ') : '';
          return `<button data-vote="${p.id}" class="${cls}" ${result || p.id === app.pid ? 'disabled' : ''}>
            ${app.avatar(p, 40)}<span>${app.esc(p.name)}${p.id === app.pid ? ' (you)' : ''}</span>
            ${result ? `<span class="count">${'👉'.repeat(Math.min(n, 6))} ${n || ''}</span><span class="count">${voters}</span>` : ''}</button>`;
        }).join('');
        const online = app.state.players.filter((p) => p.connected).length;
        const sub = result
          ? (g.winners.length ? `${g.winners.map((id) => app.pname(id)).join(' & ')}! ${g.winners.includes(g.myVote) ? '<span class="you">You called it (+1)</span>' : ''}` : 'Nobody voted 🤷')
          : g.myVote ? `Vote locked in. ${g.voted.length}/${online} voted` : `Tap a friend. ${g.voted.length}/${online} voted`;
        el.innerHTML = `<div class="ml">
          <p class="status">Round ${g.round}/${g.rounds} ${app.timer(g.endsAt)}</p>
          <h2 class="question">${app.esc(g.prompt).replace(/^(Who’s most likely to )(.*)\?$/, '$1<span class="hl">$2</span>?')}</h2>
          <p class="status small">${sub}</p>
          <div class="vote-grid big">${grid}</div></div>`;
        el.querySelectorAll('[data-vote]').forEach((b) => (b.onclick = () => app.action({ type: 'vote', target: b.dataset.vote })));
      },
    });
  })();
})();
