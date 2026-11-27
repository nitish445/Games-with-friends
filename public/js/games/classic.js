/* Ludo, Tambola, Bluff. */
(() => {
  // ---------- Ludo ----------
  (() => {
    let app, el, lastRollId = null;
    const YARD = { red: [0, 0], green: [0, 9], yellow: [9, 9], blue: [9, 0] };
    const SPOTS = [[2, 2], [2, 4], [4, 2], [4, 4]];
    const HOME = { red: [7.5, 6.5], green: [6.5, 7.5], yellow: [7.5, 8.5], blue: [8.5, 7.5] };
    const NAMES = { red: 'Red', green: 'Green', yellow: 'Yellow', blue: 'Blue' };
    const FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

    // Where a token sits, in board units (0–15), as [row, col] of its centre.
    function spot(b, color, step, i) {
      if (step === -1) { const [r, c] = YARD[color]; return [r + SPOTS[i][0], c + SPOTS[i][1]]; }
      if (step === 56) return HOME[color];
      if (step >= 51) { const [r, c] = b.homeCol[color][step - 51]; return [r + 0.5, c + 0.5]; }
      const [r, c] = b.track[(b.start[color] + step) % 52];
      return [r + 0.5, c + 0.5];
    }

    function boardHtml(b) {
      const cls = Array.from({ length: 15 }, () => Array(15).fill(''));
      b.track.forEach(([r, c], i) => { cls[r][c] = 'tr'; });
      for (const [color, idx] of Object.entries(b.start)) { const [r, c] = b.track[idx]; cls[r][c] = `tr start ${color}`; }
      b.safe.forEach((i) => { const [r, c] = b.track[i]; if (!cls[r][c].includes('start')) cls[r][c] = 'tr safe'; });
      for (const [color, cells] of Object.entries(b.homeCol)) cells.forEach(([r, c]) => { cls[r][c] = `hc ${color}`; });
      let cells = '';
      for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) {
        if ((r < 6 || r > 8) && (c < 6 || c > 8)) continue; // yards are drawn separately
        if (r >= 6 && r <= 8 && c >= 6 && c <= 8) continue; // centre
        cells += `<div class="lc ${cls[r][c]}" style="grid-row:${r + 1};grid-column:${c + 1}">${cls[r][c].includes('safe') || cls[r][c].includes('start') ? '★' : ''}</div>`;
      }
      const yards = Object.entries(YARD).map(([color, [r, c]]) => `<div class="yard ${color}" style="grid-row:${r + 1}/span 6;grid-column:${c + 1}/span 6"><div class="yard-in">${SPOTS.map(() => '<i></i>').join('')}</div></div>`).join('');
      return `<div class="ludo-board">${yards}${cells}<div class="lhome" style="grid-row:7/span 3;grid-column:7/span 3"></div></div>`;
    }

    App.registerGame('ludo', {
      mount(c, a) { app = a; el = c; lastRollId = null; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.colors?.[id] ? `${{ red: '🔴', green: '🟢', yellow: '🟡', blue: '🔵' }[g.colors[id]]} ${g.tokens[id].filter((s) => s === 56).length}/4 home` : ''),
      myTurn: (g, me) => g.phase === 'play' && g.seats[g.turn] === me,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Ludo'); app.bindResults(el); return; }
        const me = app.pid, cur = g.seats[g.turn], myTurn = cur === me;
        if (!el.querySelector('.ludo')) {
          el.innerHTML = `<div class="ludo"><div class="ludo-top" data-top></div><div class="ludo-wrap">${boardHtml(g.board)}<div class="ludo-tokens" data-tokens></div></div></div>`;
        }
        if (g.lastRoll && g.lastRoll.rollId !== lastRollId) { if (lastRollId !== null) Sfx.play('dice'); lastRollId = g.lastRoll.rollId; }
        const myColor = g.colors[me];
        const die = g.lastRoll ? `<span class="ludo-die ${g.colors[g.lastRoll.id]}" data-k="${g.lastRoll.rollId}">${FACES[g.lastRoll.value]}</span>` : '<span class="ludo-die">🎲</span>';
        el.querySelector('[data-top]').innerHTML = `${die}
          <div class="ludo-info"><b>${myTurn ? `<span class="you">Your turn${myColor ? ` (${NAMES[myColor]})` : ''}!</span>` : `${app.pname(cur)}’s turn (${NAMES[g.colors[cur]]})`}</b> ${app.timer(g.endsAt)}
          <br><small>${g.movable.length ? 'Tap a glowing token to move it' : g.lastMove ? app.esc(g.lastMove.text) : 'Roll a 6 to bring a token out'}</small></div>
          ${myTurn && g.roll === null && !g.waiting ? '<button class="btn primary" data-roll>🎲 Roll</button>' : ''}`;
        el.querySelector('[data-roll]')?.addEventListener('click', () => app.action({ type: 'roll' }));
        // Tokens: group by position so stacked tokens fan out a little.
        const all = [];
        g.seats.forEach((id) => g.tokens[id].forEach((step, i) => all.push({ id, i, color: g.colors[id], pos: spot(g.board, g.colors[id], step, i) })));
        const groups = {};
        all.forEach((t) => { const k = t.pos.join(','); (groups[k] = groups[k] || []).push(t); });
        const tokens = el.querySelector('[data-tokens]');
        const existing = new Map([...tokens.children].map((n) => [n.dataset.key, n]));
        all.forEach((t) => {
          const key = `${t.id}:${t.i}`;
          const grp = groups[t.pos.join(',')], k = grp.indexOf(t), n = grp.length;
          const off = n > 1 ? (k - (n - 1) / 2) * 0.35 : 0;
          let node = existing.get(key);
          if (!node) { node = document.createElement('button'); node.dataset.key = key; tokens.appendChild(node); }
          node.className = `ltok ${t.color} ${t.id === me && g.movable.includes(t.i) ? 'can' : ''}`;
          node.style.left = `${((t.pos[1] + off) / 15) * 100}%`;
          node.style.top = `${((t.pos[0] - (n > 1 ? off * 0.5 : 0)) / 15) * 100}%`;
          node.disabled = !(t.id === me && g.movable.includes(t.i));
          node.onclick = () => app.action({ type: 'move', token: t.i });
        });
      },
    });
  })();

  // ---------- Tambola ----------
  (() => {
    let app, el, lastCalled = null;
    App.registerGame('tambola', {
      mount(c, a) { app = a; el = c; lastCalled = null; },
      tag: (g, id) => { const won = Object.entries(g?.claims || {}).filter(([, p]) => p === id).map(([k]) => g.prizes[k].label); return won.length ? `🎉 ${won.join(', ')}` : ''; },
      update(g) {
        if (g.phase === 'over' && !g.ticket) { el.innerHTML = app.resultsHtml(g.results, '🏆 Tambola'); app.bindResults(el); return; }
        if (g.last !== lastCalled) { if (g.last) Sfx.play('pop'); lastCalled = g.last; }
        const marks = new Set(g.marks), called = new Set(g.called);
        const ticket = g.ticket ? `<div class="tb-ticket">${g.ticket.map((row) => row.map((n) => n
          ? `<button class="tb-n ${marks.has(n) ? 'on' : ''}" data-n="${n}" ${g.phase !== 'play' ? 'disabled' : ''}>${n}</button>`
          : '<span class="tb-n empty"></span>').join('')).join('')}</div>` : '<p class="muted">Watching. You joined after tickets were dealt.</p>';
        const claims = Object.entries(g.prizes).map(([k, p]) => {
          const by = g.claims[k];
          return `<button class="tb-claim ${by ? 'done' : ''}" data-claim="${k}" ${by || g.phase !== 'play' || !g.ticket ? 'disabled' : ''}>
            <b>${p.label}</b><small>${by ? `✓ ${app.pname(by)}` : `+${p.pts}`}</small></button>`;
        }).join('');
        const board = Array.from({ length: 90 }, (_, i) => `<span class="${called.has(i + 1) ? 'on' : ''} ${g.last === i + 1 ? 'last' : ''}">${i + 1}</span>`).join('');
        el.innerHTML = `<div class="tambola">
          ${g.phase === 'over' ? `<div class="tb-over">${app.resultsHtml(g.results, '🏆 Tambola')}</div>` : ''}
          <div class="tb-call">
            <div class="tb-ball" data-k="${g.last}">${g.last ?? '…'}</div>
            <div><b>${g.last ? (g.call ? `“${app.esc(g.call)}”` : `Number ${g.last}`) : 'Get ready…'}</b>
              <br><small>${g.called.length}/90 called ${g.phase === 'play' ? `· next ${app.timer(g.endsAt)}` : ''}</small></div>
          </div>
          ${ticket}
          <p class="muted tb-hint">${g.autoMark ? 'Auto-mark is on. Just claim when you’ve got it!' : 'Tap numbers on your ticket as they’re called, then claim a prize. Wrong claims cost points!'}</p>
          <div class="tb-claims">${claims}</div>
          <details class="tb-board" ${matchMedia('(min-width: 561px)').matches ? 'open' : ''}><summary>All called numbers</summary><div class="tb-grid">${board}</div></details>
        </div>`;
        el.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => app.action({ type: 'mark', n: Number(b.dataset.n) })));
        el.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = () => app.action({ type: 'claim', prize: b.dataset.claim })));
        app.bindResults(el);
      },
    });
  })();

  // ---------- Bluff ----------
  (() => {
    let app, el, selected = new Set(), handKey = '';
    const red = (s) => s === '♥' || s === '♦';
    const card = (c, extra = '') => `<div class="pc ${red(c.suit) ? 'red' : ''} ${extra}" data-id="${c.id}"><span>${c.rank}</span><span>${c.suit}</span></div>`;
    App.registerGame('bluff', {
      mount(c, a) { app = a; el = c; selected = new Set(); },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : g?.claim ? [g.claim.id] : []),
      tag: (g, id) => (g?.counts?.[id] !== undefined ? `🂠 ${g.counts[id]}` : ''),
      myTurn: (g, me) => g.phase === 'play' && g.seats[g.turn] === me,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, `🏆 ${app.pname(g.winner)} wins Bluff!`); app.bindResults(el); return; }
        const me = app.pid, cur = g.seats[g.turn], myTurn = g.phase === 'play' && cur === me;
        const key = g.hand.map((c) => c.id).join(',');
        if (key !== handKey) { handKey = key; selected = new Set([...selected].filter((id) => g.hand.some((c) => c.id === id))); }
        if (!myTurn) selected.clear();
        const seats = g.seats.map((id) => `<div class="cc-opp ${id === cur && g.phase === 'play' ? 'turn' : ''}">${app.avatar(app.player(id), 24)}<span>${app.pname(id)}${id === me ? ' (you)' : ''}</span><b>🂠 ${g.counts[id]}</b></div>`).join('');
        let center;
        if (g.phase === 'call') {
          const mine = g.claim.id === me, passed = g.passed.includes(me);
          center = `<div class="bl-claim"><small>${app.pname(g.claim.id)} says:</small><b>${g.claim.count} × ${g.claim.rank}</b>
            ${mine ? '<p class="muted">Keep a straight face… 😐</p>' : passed ? '<p class="muted">You believed them. Waiting…</p>'
              : '<div class="bl-actions"><button class="btn bl-call" data-call>🚨 BLUFF!</button><button class="btn" data-pass>👍 Believe</button></div>'}
            ${app.timer(g.endsAt)}</div>`;
        } else if (g.phase === 'reveal') {
          const r = g.reveal;
          center = `<div class="bl-claim"><small>${app.pname(r.caller)} called bluff on ${app.pname(r.liar)}…</small>
            <div class="bl-cards">${r.cards.map((c) => card(c, c.rank === g.claim?.rank || !r.lie ? 'ok' : 'liar')).join('')}</div>
            <b class="${r.lie ? 'caught' : 'honest'}">${r.lie ? '🚨 Caught lying!' : '😇 It was the truth!'}</b>
            <small>${app.pname(r.loser)} picks up ${r.pileSize} cards</small></div>`;
        } else {
          center = `<div class="bl-pile"><div class="bl-stack">🂠<small>${g.pile}</small></div><div><small>Next play must be</small><b class="bl-rank">${g.rank}s</b></div></div>`;
        }
        el.innerHTML = `<div class="bluff">
          <div class="cc-opps">${seats}</div>
          <p class="status">${myTurn ? `<span class="you">Your turn!</span> Play 1–4 cards as <b>${g.rank}s</b>, truth or lie 😏` : g.phase === 'play' ? `${app.pname(cur)} is playing ${g.rank}s…` : ''} ${g.phase === 'play' ? app.timer(g.endsAt) : ''}</p>
          ${center}
          ${myTurn ? `<button class="btn primary" data-play ${selected.size ? '' : 'disabled'}>Play ${selected.size || ''} as ${g.rank}${selected.size === 1 ? '' : 's'} ▶</button>` : ''}
          <div class="bl-hand">${g.hand.map((c) => card(c, `${selected.has(c.id) ? 'sel' : ''} ${myTurn ? 'can' : ''} ${c.rank === g.rank && myTurn ? 'match' : ''}`)).join('')}</div>
        </div>`;
        if (myTurn) el.querySelectorAll('.bl-hand .pc').forEach((n) => (n.onclick = () => {
          const id = Number(n.dataset.id);
          if (selected.has(id)) selected.delete(id); else if (selected.size < 4) selected.add(id);
          Sfx.play('card');
          this.update(g);
        }));
        el.querySelector('[data-play]')?.addEventListener('click', () => { app.action({ type: 'play', cards: [...selected] }); selected.clear(); });
        el.querySelector('[data-call]')?.addEventListener('click', () => app.action({ type: 'call' }));
        el.querySelector('[data-pass]')?.addEventListener('click', () => app.action({ type: 'pass' }));
      },
    });
  })();
})();
