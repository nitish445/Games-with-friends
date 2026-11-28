/* Checkers, Reversi, Higher or Lower, Math Sprint, Colour Trap, Spot the Odd Emoji. */
(() => {
  // Shared top/bottom bars for 2-player duel games (seats, whose turn, result, resign / next game).
  function duelHead(app, g, names) {
    const me = app.pid;
    const status = g.seats.length < 2 ? 'Waiting for an opponent…'
      : g.result ? (g.result.winner ? `${g.result.winner === me ? '<span class="you">You win!</span>' : `${app.pname(g.result.winner)} wins`} ${app.esc(g.result.how || '')}` : `🤝 Draw ${app.esc(g.result.how || '')}`)
        : `${g.seats[g.turn] === me ? '<span class="you">Your turn</span>' : `${app.pname(g.seats[g.turn])}’s turn`} ${app.timer(g.endsAt)}`;
    const seats = g.seats.map((id, i) => `<span class="seat ${!g.result && g.turn === i ? 'turn' : ''}">${names[i]} ${app.pname(id)}${id === me ? ' (you)' : ''}</span>`).join('<b>vs</b>');
    return `<div class="duel-players">${seats}</div><p class="status">${status}</p>`;
  }
  function duelFoot(app, g) {
    const seat = g.mySeat;
    return `<div class="td-actions">
      ${seat >= 0 && !g.result && g.seats.length === 2 ? '<button class="btn small ghost" data-resign>🏳️ Resign</button>' : ''}
      ${g.result && (seat >= 0 || app.isHost()) ? '<button class="btn primary" data-next>Next game ▶</button>' : ''}</div>
      ${g.queue.length ? `<p class="queue">Up next: ${g.queue.map((id) => app.pname(id)).join(', ')} · winner stays on</p>` : seat < 0 ? '<p class="queue">You’re watching.</p>' : ''}`;
  }
  function bindFoot(app, el) {
    el.querySelector('[data-resign]')?.addEventListener('click', () => confirm('Resign this game?') && app.action({ type: 'resign' }));
    el.querySelector('[data-next]')?.addEventListener('click', () => app.action({ type: 'next' }));
  }
  const duelTag = (names) => (g, id) => {
    if (!g) return '';
    const s = g.seats.indexOf(id);
    if (s >= 0) return names[s];
    const q = g.queue.indexOf(id);
    return q >= 0 ? `up next #${q + 1}` : '';
  };

  // ---------- Checkers ----------
  (() => {
    let app, el, sel = null;
    const NAMES = ['🔴', '⚫'];
    App.registerGame('checkers', {
      mount(c, a) { app = a; el = c; sel = null; },
      highlight: (g) => (g && !g.result ? [g.seats[g.turn]] : []),
      tag: duelTag(NAMES),
      myTurn: (g) => g.moves.length > 0,
      update(g) {
        const myTurn = g.moves.length > 0;
        if (g.chain !== null && myTurn) sel = g.chain;
        if (!myTurn) sel = null;
        const targets = sel === null ? [] : g.moves.filter((m) => m.from === sel);
        const movable = new Set(g.moves.map((m) => m.from));
        const order = [...Array(64).keys()];
        if (g.mySeat === 1) order.reverse();
        const cells = order.map((i) => {
          const r = Math.floor(i / 8), c = i % 8, p = g.board[i];
          const dark = (r + c) % 2 === 1;
          const t = targets.find((m) => m.to === i);
          const cls = [dark ? 'dk' : 'lt', i === sel ? 'sel' : '', t ? 'dot' : '', myTurn && movable.has(i) && sel === null ? 'can' : '', g.last && (i === g.last.from || i === g.last.to) ? 'last' : ''].join(' ');
          return `<button class="ck ${cls}" data-sq="${i}">${p ? `<span class="ckp ${p.toLowerCase() === 'r' ? 'r' : 'b'}">${p === p.toUpperCase() ? '♛' : ''}</span>` : ''}</button>`;
        }).join('');
        el.innerHTML = `<div class="duel">${duelHead(app, g, NAMES)}
          ${g.chain !== null && myTurn ? '<p class="muted">Keep jumping! 🦘</p>' : myTurn && g.moves[0]?.cap !== undefined ? '<p class="muted">You must capture!</p>' : ''}
          <div class="ck-board">${cells}</div>${duelFoot(app, g)}</div>`;
        el.querySelectorAll('[data-sq]').forEach((b) => (b.onclick = () => {
          if (!myTurn) return;
          const i = Number(b.dataset.sq);
          const t = targets.find((m) => m.to === i);
          if (t) { app.action({ type: 'move', move: { from: t.from, to: t.to } }); Sfx.play('card'); sel = null; return; }
          if (g.chain === null) { sel = movable.has(i) ? (sel === i ? null : i) : null; this.update(g); }
        }));
        bindFoot(app, el);
      },
    });
  })();

  // ---------- Reversi ----------
  (() => {
    let app, el;
    const NAMES = ['⚫', '⚪'];
    App.registerGame('reversi', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g && !g.result ? [g.seats[g.turn]] : []),
      tag: duelTag(NAMES),
      myTurn: (g) => g.moves.length > 0,
      update(g) {
        const can = new Set(g.moves.map((m) => m.at));
        const cells = g.board.map((v, i) => `<button class="rv ${can.has(i) ? 'can' : ''} ${g.last?.at === i ? 'last' : ''}" data-at="${i}" ${can.has(i) ? '' : 'disabled'}>
          ${v === null ? '' : `<span class="rvd ${v === 0 ? 'b' : 'w'}"></span>`}</button>`).join('');
        el.innerHTML = `<div class="duel">${duelHead(app, g, NAMES)}
          <p class="muted">⚫ ${g.counts[0]} · ⚪ ${g.counts[1]}</p>
          <div class="rv-board">${cells}</div>${duelFoot(app, g)}</div>`;
        el.querySelectorAll('.rv.can').forEach((b) => (b.onclick = () => { app.action({ type: 'move', move: { at: Number(b.dataset.at) } }); Sfx.play('card'); }));
        bindFoot(app, el);
      },
    });
  })();

  // Shared bits for the quick-answer games.
  const qTag = (g, id) => {
    if (!g || g.phase === 'over') return '';
    if (g.phase === 'ask') return g.answered.includes(id) ? '✅' : '';
    return g.gains?.[id] ? `${g.gains[id] > 0 ? '+' : ''}${g.gains[id]}` : '';
  };
  const qHead = (app, g, label) => `<p class="status">${label} · ${g.round}/${g.rounds} ${g.phase === 'ask' ? app.timer(g.endsAt) : ''}</p>`;
  const qResult = (app, g) => {
    if (g.phase !== 'reveal') return '';
    const mine = g.mine;
    const fastest = g.order?.length ? `⚡ Fastest: ${app.pname(g.order[0])}` : 'Nobody got it!';
    return `<p class="status">${mine ? (mine.ok ? `<span class="you">Correct! +${g.gains[app.pid]}</span>` : '❌ Wrong') : '⏰ Too slow'} · ${fastest}</p>`;
  };
  const qOver = (app, el, g, title) => { el.innerHTML = app.resultsHtml(g.results, title); app.bindResults(el); };

  // ---------- Higher or Lower ----------
  (() => {
    let app, el;
    App.registerGame('highlow', {
      mount(c, a) { app = a; el = c; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') return qOver(app, el, g, '🏆 Higher or Lower');
        const p = g.pub, rev = g.phase === 'reveal';
        const card = (k) => {
          const name = k === 'a' ? p.a : p.b;
          const cls = [g.mine?.value === k ? 'on' : '', rev && g.answer === k ? 'right' : '', rev && g.answer !== k ? 'dim' : ''].join(' ');
          return `<button class="hl-card ${k} ${cls}" data-k="${k}" ${g.mine || rev ? 'disabled' : ''}><b>${app.esc(name)}</b>
            ${rev ? `<span class="hl-val">${Number(p.reveal[name]).toLocaleString('en-IN')} ${app.esc(p.unit)}</span>` : ''}</button>`;
        };
        el.innerHTML = `<div class="hl">${qHead(app, g, '⬆️⬇️ Which is bigger?')}
          <p class="hl-cat">${app.esc(p.cat)}</p>
          <div class="hl-cards">${card('a')}<span class="hl-vs">VS</span>${card('b')}</div>${qResult(app, g)}</div>`;
        el.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => app.action({ type: 'answer', value: b.dataset.k })));
      },
    });
  })();

  // ---------- Math Sprint ----------
  (() => {
    let app, el;
    App.registerGame('math', {
      mount(c, a) { app = a; el = c; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') return qOver(app, el, g, '🏆 Math Sprint');
        const ask = g.phase === 'ask' && !g.mine;
        el.innerHTML = `<div class="ms">${qHead(app, g, '🧮 Quick!')}
          <div class="ms-q">${app.esc(g.pub.text)} = ${g.phase === 'reveal' ? `<span class="you">${g.answer}</span>` : '?'}</div>
          ${ask ? '<form class="row-input" data-form><input data-ans inputmode="numeric" pattern="-?[0-9]*" autocomplete="off" placeholder="Answer" /><button class="btn primary">Go</button></form>'
            : g.phase === 'ask' ? `<p class="status">${g.mine.ok ? '✅ Correct, waiting…' : '❌ Wrong, wait for the next one'}</p>` : ''}
          ${qResult(app, g)}</div>`;
        const inp = el.querySelector('[data-ans]');
        if (inp) inp.focus();
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); if (inp.value.trim()) app.action({ type: 'answer', value: inp.value }); });
      },
    });
  })();

  // ---------- Colour Trap ----------
  (() => {
    let app, el;
    App.registerGame('colourtrap', {
      mount(c, a) { app = a; el = c; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') return qOver(app, el, g, '🏆 Colour Trap');
        const p = g.pub, rev = g.phase === 'reveal';
        el.innerHTML = `<div class="ct-game">${qHead(app, g, '🎨 Tap the INK colour, not the word!')}
          <div class="ct-word" style="color:${p.ink}" data-k="${g.round}">${p.word}</div>
          <div class="ct-opts">${p.options.map((o) => `<button class="ct-opt ${g.mine?.value === o.name ? 'on' : ''} ${rev && g.answer === o.name ? 'right' : ''}" data-v="${o.name}" ${g.mine || rev ? 'disabled' : ''}>
            <i style="background:${o.hex}"></i>${o.name}</button>`).join('')}</div>${qResult(app, g)}</div>`;
        el.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => app.action({ type: 'answer', value: b.dataset.v })));
      },
    });
  })();

  // ---------- Spot the Odd Emoji ----------
  (() => {
    let app, el;
    App.registerGame('oddemoji', {
      mount(c, a) { app = a; el = c; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') return qOver(app, el, g, '🏆 Sharpest eyes');
        const p = g.pub, rev = g.phase === 'reveal';
        el.innerHTML = `<div class="oe">${qHead(app, g, '🔍 Find the odd one out!')}
          <div class="oe-grid" style="grid-template-columns:repeat(${p.size},1fr)">${p.cells.map((e, i) => `<button class="oe-c ${rev && i === g.answer ? 'right' : ''} ${g.mine?.value === i && !g.mine.ok ? 'wrong' : ''}" data-i="${i}" ${g.mine || rev ? 'disabled' : ''}>${e}</button>`).join('')}</div>
          ${g.mine && !g.mine.ok && !rev ? '<p class="status">❌ Not that one! Wait for the next round.</p>' : ''}${qResult(app, g)}</div>`;
        el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => app.action({ type: 'answer', value: Number(b.dataset.i) })));
      },
    });
  })();
})();
