/* Imposter: clue rounds, then a vote. */
(() => {
  let app, el, draft = '';

  App.registerGame('imposter', {
    mount(c, a) { app = a; el = c; draft = ''; },
    highlight: (g) => (g?.current ? [g.current] : []),
    tag(g, id) {
      if (!g) return '';
      if (g.phase === 'over' && id === g.imposter) return '😈 imposter';
      if (g.phase === 'clue' && id === g.current) return '💬 giving a clue';
      if (g.phase === 'vote') return g.voted.includes(id) ? '🗳️ voted' : '';
      return '';
    },
    update(g) {
      // Preserve whatever the player is typing across re-renders.
      const input = el.querySelector('input[data-text]');
      if (input) draft = input.value;
      const hadFocus = input && document.activeElement === input;

      const secret = g.spectator
        ? `<div class="secret-card"><div class="label">Spectating · Category</div><div class="value">${app.esc(g.category)}</div></div>`
        : g.isImposter
          ? `<div class="secret-card imp-card"><div class="label">You are the</div><div class="value">😈 IMPOSTER</div><div>Category: <b>${app.esc(g.category)}</b> — blend in and figure out the word!</div></div>`
          : `<div class="secret-card"><div class="label">Category: ${app.esc(g.category)} · Secret word</div><div class="value">${app.esc(g.word)}</div><div>One player doesn’t know it. Give clues that prove you do — without giving it away.</div></div>`;

      const clues = g.clues.length
        ? `<ul class="clues">${g.clues.map((c) => `<li><b>${app.pname(c.id)}</b><span>${app.esc(c.text)}</span></li>`).join('')}</ul>`
        : '<p class="muted">No clues yet.</p>';

      let body = '';
      if (g.phase === 'clue') {
        const mine = g.current === app.pid;
        body = `<p class="status">${mine ? '<span class="you">Your turn — give a one-word clue</span>' : `${app.pname(g.current)} is thinking of a clue…`} ${app.timer(g.endsAt)}</p>
          ${mine ? `<form class="row-input" data-form="clue"><input data-text maxlength="30" placeholder="Your clue…" autocomplete="off" /><button class="btn primary">Send</button></form>` : ''}
          <h4>Clues (${g.clueRounds} rounds)</h4>${clues}`;
      } else if (g.phase === 'vote') {
        const canVote = !g.spectator;
        body = `<p class="status">Who is the imposter? ${app.timer(g.endsAt)}</p>
          <p class="muted" style="text-align:center">${g.voted.length}/${g.order.filter((id) => app.player(id)?.connected).length} voted · discuss in chat!</p>
          <div class="vote-grid">${g.order.filter((id) => app.player(id)).map((id) => `
            <button data-vote="${id}" class="${g.myVote === id ? 'on' : ''}" ${!canVote || id === app.pid ? 'disabled' : ''}>
              ${app.avatar(app.player(id), 34)}${app.pname(id)}${id === app.pid ? ' (you)' : ''}</button>`).join('')}</div>
          <h4>Clues</h4>${clues}`;
      } else if (g.phase === 'guess') {
        const mine = g.isImposter;
        body = `<p class="status">${app.pname(g.imposter)} was caught! ${app.timer(g.endsAt)}</p>
          <p style="text-align:center">${mine ? 'Last chance — guess the secret word to steal the win:' : 'They get one guess at the secret word to steal the win…'}</p>
          ${mine ? `<form class="row-input" data-form="guess"><input data-text maxlength="30" placeholder="The word is…" autocomplete="off" /><button class="btn primary">Guess</button></form>` : ''}
          <h4>Clues</h4>${clues}`;
      } else if (g.phase === 'over') {
        const headline = g.imposterWins ? `😈 ${app.pname(g.imposter)} (the imposter) wins!` : `🎉 The crew caught ${app.pname(g.imposter)}!`;
        const votes = Object.entries(g.votes || {}).map(([v, t]) => `${app.pname(v)} → ${app.pname(t)}`).join(' · ');
        body = `<p class="status">${headline}</p>
          <p style="text-align:center">The word was <b>${app.esc(g.word)}</b>.${votes ? `<br><span class="muted">Votes: ${votes}</span>` : ''}</p>
          ${app.resultsHtml(g.results, 'Scores')}`;
      }

      el.innerHTML = `<div class="imp">${g.phase === 'over' ? '' : secret}${body}</div>`;

      const form = el.querySelector('[data-form]');
      if (form) {
        const inp = form.querySelector('input');
        inp.value = draft;
        if (hadFocus || !input) inp.focus();
        form.onsubmit = (e) => {
          e.preventDefault();
          const text = inp.value.trim();
          if (!text) return;
          draft = '';
          app.action({ type: form.dataset.form, text });
        };
      } else {
        draft = '';
      }
      el.querySelectorAll('[data-vote]').forEach((b) => (b.onclick = () => app.action({ type: 'vote', target: b.dataset.vote })));
      app.bindResults(el);
    },
  });
})();
