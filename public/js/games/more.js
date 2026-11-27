/* Fake Answers, Antakshari, Battleship, Word Chain. */
(() => {
  // Keeps whatever the player is typing across re-renders.
  function keepInput(el, sel, fn) {
    const old = el.querySelector(sel);
    const state = old ? { v: old.value, f: document.activeElement === old } : null;
    fn();
    const inp = el.querySelector(sel);
    if (inp && state) { inp.value = state.v; if (state.f) inp.focus(); }
    return inp;
  }

  // ---------- Fake Answers ----------
  (() => {
    let app, el;
    App.registerGame('fake', {
      mount(c, a) { app = a; el = c; },
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (g.phase === 'write') return g.wrote.includes(id) ? '✍️ done' : '🤔 writing';
        if (g.phase === 'pick') return g.picked.includes(id) ? '✅ picked' : '';
        return g.gains?.[id] ? `+${g.gains[id]}` : '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Master of lies'); app.bindResults(el); return; }
        const online = app.state.players.filter((p) => p.connected).length;
        const q = app.esc(g.q).replace('___', '<span class="fk-blank">_____</span>');
        let body = '';
        if (g.phase === 'write') {
          body = g.myFake
            ? `<p class="status">Your fake: <span class="you">“${app.esc(g.myFake)}”</span></p><p class="muted">Waiting for others… ${g.wrote.length}/${online}</p>`
            : `<p class="muted">Write a believable <b>fake</b> answer to fool your friends:</p>
               <form class="row-input" data-form><input data-text maxlength="40" placeholder="Your fake answer…" autocomplete="off" /><button class="btn primary">Submit</button></form>
               <p class="muted">${g.wrote.length}/${online} written</p>`;
        } else {
          const reveal = g.phase === 'reveal';
          body = `<p class="muted">${reveal ? `The truth: <b class="you">${app.esc(g.real)}</b>` : 'Which one is the REAL answer?'}</p>
            <div class="fk-opts">${g.options.map((o) => `
              <button class="fk-opt ${g.myPick === o.i ? 'on' : ''} ${reveal && o.real ? 'real' : ''} ${o.mine ? 'mine' : ''}" data-i="${o.i}" ${reveal || o.mine || g.myPick !== null ? 'disabled' : ''}>
                <span>${app.esc(o.text)}</span>
                ${o.mine && !reveal ? '<small>your fake</small>' : ''}
                ${reveal ? `<small>${o.real ? '✅ TRUE' : `🤥 by ${o.authors.map((x) => app.pname(x)).join(', ')}`}${o.pickers.length ? ` · fooled: ${o.pickers.map((x) => app.pname(x)).join(', ')}` : ''}</small>` : ''}
              </button>`).join('')}</div>
            ${!reveal ? `<p class="muted">${g.picked.length}/${online} picked</p>` : ''}`;
        }
        const inp = keepInput(el, '[data-text]', () => {
          el.innerHTML = `<div class="fake"><p class="status">Round ${g.round}/${g.rounds} ${app.timer(g.endsAt)}</p><div class="nh-card fk-q">${q}</div>${body}</div>`;
        });
        if (inp && !this.focused) { inp.focus(); this.focused = true; }
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) app.action({ type: 'fake', text: t }); });
        el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => app.action({ type: 'pick', i: Number(b.dataset.i) })));
        if (g.phase !== 'write') this.focused = false;
      },
    });
  })();

  // ---------- Antakshari ----------
  (() => {
    let app, el;
    App.registerGame('antakshari', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.singer ? [g.singer] : []),
      tag: (g, id) => (g?.singer === id && g.phase !== 'over' ? '🎤 singing' : ''),
      myTurn: (g, me) => g.phase === 'sing' && g.singer === me,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Antakshari stars'); app.bindResults(el); return; }
        const me = app.pid, mine = g.singer === me;
        let body;
        if (g.phase === 'sing') {
          body = mine
            ? `<p class="status"><span class="you">Your turn! Sing a song starting with “${g.letter}”</span></p>
               <p class="muted">Sing it on the call 🎶, then type its first line here:</p>
               <form class="row-input" data-form><input data-text maxlength="120" placeholder="${g.letter}…" autocomplete="off" autocapitalize="sentences" /><button class="btn primary">🎤 Sung!</button></form>
               <button class="btn small ghost" data-pass>🙈 Pass</button>`
            : `<p class="status">${app.pname(g.singer)} is thinking of a song with “${g.letter}”… 🎶</p>`;
        } else {
          body = `<div class="ak-line">🎤 ${app.pname(g.singer)}: “${app.esc(g.line)}”</div>
            ${mine ? '<p class="muted">Waiting for the group’s verdict…</p>'
              : g.myVote === null ? `<p class="muted">Did they really sing it, and does it count?</p>
                <div class="nh-btns"><button class="nh-btn have" data-ok="1">👍<span>Counts!</span></button><button class="nh-btn never" data-ok="0">👎<span>Nope</span></button></div>`
              : `<p class="status">You voted ${g.myVote ? '👍' : '👎'}</p>`}`;
        }
        const history = g.history.length ? `<div class="ak-history">${g.history.slice().reverse().map((h) => `
          <div class="${h.ok ? 'ok' : 'no'}"><b>${h.letter}</b> ${app.pname(h.id)}: ${h.line ? app.esc(h.line) : '<i>no song</i>'} ${h.ok ? '✅' : '❌'}</div>`).join('')}</div>` : '';
        const inp = keepInput(el, '[data-text]', () => {
          el.innerHTML = `<div class="antakshari"><p class="status">Turn ${g.turn}/${g.turns} ${app.timer(g.endsAt)}</p>
            <div class="ak-letter" data-k="${g.letter}">${g.letter}</div>${body}${history}</div>`;
        });
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) app.action({ type: 'sing', line: t }); });
        el.querySelector('[data-pass]')?.addEventListener('click', () => app.action({ type: 'pass' }));
        el.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = () => app.action({ type: 'vote', ok: b.dataset.ok === '1' })));
      },
    });
  })();

  // ---------- Battleship ----------
  (() => {
    let app, el, lastShot = null;
    const grid = (cells, opts = {}) => `<div class="bs-grid ${opts.cls || ''}">${cells.map((v, i) => `
      <button class="bs-c ${v}" ${opts.fire && !v.match(/hit|miss|sunk/) ? `data-fire="${i}"` : 'disabled'}>${v === 'hit' ? '🔥' : v === 'sunk' ? '💥' : v === 'miss' ? '•' : ''}</button>`).join('')}</div>`;
    const fleet = (list) => `<div class="bs-fleet">${list.map((s) => `<span class="${s.sunk ? 'sunk' : ''}">${s.name} ${'■'.repeat(s.size)}</span>`).join('')}</div>`;
    App.registerGame('battleship', {
      mount(c, a) { app = a; el = c; lastShot = null; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.seats?.includes(id) ? (g.phase === 'setup' ? (g.ready[id] ? '✅ ready' : '⚓ placing') : '🚢 captain') : '👀 watching'),
      myTurn: (g, me) => g.phase === 'play' && g.seats[g.turn] === me,
      update(g) {
        if (g.last && JSON.stringify(g.last) !== lastShot) { lastShot = JSON.stringify(g.last); Sfx.play(g.last.hit ? 'good' : 'pop'); }
        const me = app.pid, player = g.me >= 0, enemy = player ? g.seats[1 - g.me] : null;
        if (g.phase === 'over') {
          el.innerHTML = `<div class="battleship">${app.resultsHtml(g.results, `🏆 ${app.pname(g.winner)} wins!`)}
            <div class="bs-boards">${g.seats.map((id) => `<div><h4>${app.pname(id)}’s fleet</h4>${grid(g.boards[id], { cls: 'small' })}</div>`).join('')}</div></div>`;
          app.bindResults(el);
          return;
        }
        if (g.phase === 'setup') {
          el.innerHTML = `<div class="battleship">
            <p class="status">${player ? (g.ready[me] ? 'Ready! Waiting for your opponent…' : 'Your fleet is placed. Shuffle until you like it, then Ready!') : `${app.pname(g.seats[0])} vs ${app.pname(g.seats[1])} are placing their ships…`}</p>
            ${player ? `${g.ready[me] ? '' : '<div class="td-actions"><button class="btn" data-shuffle>🔀 Shuffle</button><button class="btn primary" data-ready>✅ Ready</button></div>'}
              ${grid(g.boards[me])}${fleet(g.fleets[me])}` : ''}</div>`;
          el.querySelector('[data-shuffle]')?.addEventListener('click', () => app.action({ type: 'shuffle' }));
          el.querySelector('[data-ready]')?.addEventListener('click', () => app.action({ type: 'ready' }));
          return;
        }
        const myTurn = player && g.seats[g.turn] === me;
        const lastTxt = g.last ? `${app.pname(g.last.id)} fired: ${g.last.sunk ? `💥 sank the ${g.last.sunk}!` : g.last.hit ? '🔥 HIT, fire again!' : '🌊 miss'}` : 'Fire away!';
        el.innerHTML = player ? `<div class="battleship">
            <p class="status">${myTurn ? '<span class="you">Your turn: tap the enemy grid to fire!</span>' : `${app.pname(enemy)} is aiming…`} ${app.timer(g.endsAt)}</p>
            <p class="muted bs-last">${lastTxt}</p>
            <div class="bs-boards">
              <div><h4>🎯 ${app.pname(enemy)}’s waters</h4>${grid(g.boards[enemy], { fire: myTurn, cls: myTurn ? 'aim' : '' })}${fleet(g.fleets[enemy])}</div>
              <div><h4>🚢 Your fleet</h4>${grid(g.boards[me], { cls: 'small' })}</div>
            </div></div>`
          : `<div class="battleship"><p class="status">${app.pname(g.seats[g.turn])} is firing… ${app.timer(g.endsAt)}</p><p class="muted bs-last">${lastTxt}</p>
            <div class="bs-boards">${g.seats.map((id) => `<div><h4>${app.pname(id)}’s fleet</h4>${grid(g.boards[id], { cls: 'small' })}${fleet(g.fleets[id])}</div>`).join('')}</div></div>`;
        el.querySelectorAll('[data-fire]').forEach((b) => (b.onclick = () => app.action({ type: 'fire', cell: Number(b.dataset.fire) })));
      },
    });
  })();

  // ---------- Word Chain ----------
  (() => {
    let app, el;
    App.registerGame('wordchain', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.current ? [g.current] : []),
      tag: (g, id) => (g?.lives?.[id] !== undefined ? (g.lives[id] ? '❤️'.repeat(g.lives[id]) : '💀 out') : ''),
      myTurn: (g, me) => g.phase === 'type' && g.current === me,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Word Chain'); app.bindResults(el); return; }
        const me = app.pid, mine = g.current === me, out = g.lives[me] === 0;
        const bomb = g.phase === 'type' ? `<div class="wc-bomb" style="--dur:${g.turnMs}ms" data-k="${g.endsAt}"><b>${g.letter}</b></div>` : '';
        let body;
        if (g.phase === 'type') {
          body = mine
            ? `<p class="status"><span class="you">Your word! Starts with “${g.letter}”</span></p>
               <form class="row-input" data-form><input data-text maxlength="24" placeholder="${g.letter.toLowerCase()}…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" /><button class="btn primary">Go</button></form>`
            : `<p class="status">${app.pname(g.current)} needs a word with “${g.letter}”… ${out ? '<br><small class="muted">You’re out, enjoy the show 👀</small>' : ''}</p>`;
        } else {
          body = `<div class="ak-line">${app.pname(g.current)}: <b>${app.esc(g.pending)}</b></div>
            ${mine || out ? '<p class="muted">Checking with the group…</p>'
              : g.objected ? '<p class="status">You said ❌ not a word</p>'
              : '<div class="td-actions"><button class="btn" data-object>❌ Not a word!</button><button class="btn primary" data-ok>👍 OK</button></div>'}`;
        }
        const chain = g.chain.length ? `<div class="wc-chain">${g.chain.map((c) => `<span title="${app.pname(c.id)}">${app.esc(c.word)}</span>`).join('<i>→</i>')}</div>` : '';
        const inp = keepInput(el, '[data-text]', () => {
          el.innerHTML = `<div class="wordchain"><p class="status">${app.timer(g.endsAt)}</p>${bomb}${body}${chain}</div>`;
        });
        if (inp && mine && document.activeElement !== inp) inp.focus();
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) { app.action({ type: 'word', word: t }); inp.value = ''; } });
        el.querySelector('[data-object]')?.addEventListener('click', () => app.action({ type: 'object' }));
        el.querySelector('[data-ok]')?.addEventListener('click', () => app.action({ type: 'ok' }));
      },
    });
  })();
})();
