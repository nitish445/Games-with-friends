/* Name Place Animal Thing, Teen Patti, Chess, Story Chain, Vibe Check. */
(() => {
  // ---------- Name Place Animal Thing ----------
  (() => {
    let app, el, drafts = {}, roundKey = '', sendTimer = null;
    const ICON = { Name: '🧑', Place: '🗺️', Animal: '🐾', Thing: '📦', Movie: '🎬', Food: '🍲' };
    const send = (g, extra = {}) => { clearTimeout(sendTimer); app.action({ type: 'answers', answers: drafts, ...extra }); };
    App.registerGame('npat', {
      mount(c, a) { app = a; el = c; drafts = {}; roundKey = ''; },
      tag(g, id) {
        if (!g) return '';
        if (g.phase === 'write' || g.phase === 'stopping') return g.done.includes(id) ? '✅ done' : '✍️';
        if (g.phase === 'review') return g.reviewed.includes(id) ? '👍' : '🧐 reviewing';
        return '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Name Place Animal Thing'); app.bindResults(el); return; }
        const me = app.pid;
        const key = `${g.round}:${g.letter}`;
        if (key !== roundKey) { roundKey = key; drafts = {}; }
        if (g.phase === 'write' || g.phase === 'stopping') {
          el.querySelectorAll('[data-cat]').forEach((i) => { drafts[i.dataset.cat] = i.value; });
          const focused = document.activeElement?.dataset?.cat;
          const done = g.done.includes(me);
          const full = g.cats.every((c) => (drafts[c] || '').trim());
          const online = app.state.players.filter((p) => p.connected).length;
          el.innerHTML = `<div class="np">
            <div class="np-head"><div class="np-letter">${g.letter}</div><div><b>Round ${g.round}/${g.rounds}</b><br><span class="muted">Everything must start with “${g.letter}”</span></div>${app.timer(g.endsAt)}</div>
            ${g.phase === 'stopping' ? `<div class="np-stop">✋ ${app.pname(g.stopper)} shouted STOP! Finish up!</div>` : ''}
            ${g.cats.map((c) => `<label class="np-row"><span>${ICON[c] || '•'} ${c}</span><input data-cat="${c}" maxlength="40" autocomplete="off" autocapitalize="words" placeholder="${g.letter}…" ${done ? 'disabled' : ''} /></label>`).join('')}
            <div class="td-actions">${done ? `<p class="status">✅ Done. ${g.done.length}/${online} finished</p>`
              : `<button class="btn" data-done>✅ I’m done</button>${g.phase === 'write' ? `<button class="btn primary np-stopbtn" data-stop ${full ? '' : 'disabled'}>✋ STOP!</button>` : ''}`}</div>
            <p class="muted small" style="text-align:center">Unique answer = 10 · Same as someone = 5 · ${g.phase === 'write' ? 'Fill everything to unlock STOP' : ''}</p></div>`;
          el.querySelectorAll('[data-cat]').forEach((i) => {
            i.value = drafts[i.dataset.cat] || '';
            if (i.dataset.cat === focused) i.focus();
            i.oninput = () => {
              drafts[i.dataset.cat] = i.value;
              clearTimeout(sendTimer);
              sendTimer = setTimeout(() => send(g), 500);
              const stop = el.querySelector('[data-stop]');
              if (stop) stop.disabled = !g.cats.every((c) => (drafts[c] || '').trim());
            };
          });
          el.querySelector('[data-done]')?.addEventListener('click', () => send(g, { done: true }));
          el.querySelector('[data-stop]')?.addEventListener('click', () => send(g, { stop: true, done: true }));
          return;
        }
        // Review / scored: answers per category; tap ❌ on answers that don't count.
        const ids = Object.keys(g.answers);
        const scored = g.phase === 'scored';
        el.innerHTML = `<div class="np">
          <div class="np-head"><div class="np-letter">${g.letter}</div><div><b>${scored ? 'Scores' : 'Check the answers'}</b><br><span class="muted">${scored ? '' : 'Tap ❌ on anything that doesn’t count'}</span></div>${app.timer(g.endsAt)}</div>
          ${g.cats.map((c, ci) => `<div class="np-cat"><h4>${ICON[c] || ''} ${c}</h4>${ids.map((id) => {
            const a = g.answers[id][ci];
            const vetoed = a.vetoes.includes(me);
            return `<div class="np-ans ${a.valid ? '' : 'bad'}">${app.avatar(app.player(id), 22)}<span class="np-t">${a.text ? app.esc(a.text) : '<i>—</i>'}</span>
              ${a.vetoes.length ? `<small>❌${a.vetoes.length}</small>` : ''}
              ${scored ? `<b class="np-pts">+${a.pts}</b>` : id !== me && a.text ? `<button class="np-veto ${vetoed ? 'on' : ''}" data-veto="${id}" data-c="${c}" title="Doesn’t count">❌</button>` : ''}</div>`;
          }).join('')}</div>`).join('')}
          ${!scored ? (g.reviewed.includes(me) ? '<p class="status">👍 Waiting for others…</p>' : '<button class="btn primary" data-ok style="justify-self:center">👍 Looks good</button>') : ''}</div>`;
        el.querySelectorAll('[data-veto]').forEach((b) => (b.onclick = () => app.action({ type: 'veto', pid: b.dataset.veto, cat: b.dataset.c })));
        el.querySelector('[data-ok]')?.addEventListener('click', () => app.action({ type: 'reviewed' }));
      },
    });
  })();

  // ---------- Teen Patti ----------
  (() => {
    let app, el;
    const red = (s) => s === '♥' || s === '♦';
    const card = (c) => `<div class="pc ${red(c.suit) ? 'red' : ''}"><span>${c.rank}</span><span>${c.suit}</span></div>`;
    App.registerGame('teenpatti', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.chips?.[id] !== undefined ? `🪙 ${g.chips[id]}${g.packed?.[id] ? ' · packed' : g.seen?.[id] ? ' · seen' : ' · blind'}` : ''),
      myTurn: (g, me) => g.phase === 'play' && g.seats[g.turn] === me,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Most chips'); app.bindResults(el); return; }
        const me = app.pid, cur = g.seats[g.turn];
        const rows = g.seats.map((id) => {
          const sh = g.shown?.[id];
          return `<div class="tp-seat ${id === cur && g.phase === 'play' ? 'turn' : ''} ${g.packed[id] ? 'packed' : ''}">
            ${app.avatar(app.player(id), 30)}<div class="tp-who"><b>${app.pname(id)}${id === me ? ' (you)' : ''}</b>
            <small>${g.packed[id] ? '🏳️ packed' : g.seen[id] ? '👀 seen' : '🙈 blind'}</small></div>
            ${sh ? `<div class="tp-show">${sh.cards.map(card).join('')}<small>${sh.hand}</small></div>` : ''}
            <span class="tp-chips">🪙 ${g.chips[id]}</span></div>`;
        }).join('');
        const mine = g.myCards
          ? `<div class="tp-cards">${g.myCards.map(card).join('')}</div><p class="status">${g.myHand ? `Your hand: <span class="you">${g.myHand}</span>` : ''}</p>`
          : g.packed[me] || !g.seats.includes(me) ? '' : '<div class="tp-cards"><div class="pc back">🂠</div><div class="pc back">🂠</div><div class="pc back">🂠</div></div><p class="muted" style="text-align:center">You’re playing blind (half price!)</p>';
        const c = g.can;
        const actions = c ? `<div class="tp-actions">
            ${c.see ? '<button class="btn" data-a="see">👀 See cards</button>' : ''}
            <button class="btn primary" data-a="chaal">Chaal 🪙${c.chaal}</button>
            ${c.raise ? `<button class="btn" data-a="raise">Raise 🪙${c.raise}</button>` : ''}
            ${c.show ? `<button class="btn" data-a="show">Show 🪙${c.show}</button>` : ''}
            <button class="btn ghost" data-a="pack">🏳️ Pack</button></div>` : '';
        el.innerHTML = `<div class="tp">
          <div class="tp-pot"><span>💰 Pot <b>${g.pot}</b></span><span>Stake ${g.stake}</span><span>Hand ${g.handNo}/${g.hands}</span>${g.phase === 'play' ? app.timer(g.endsAt) : ''}</div>
          <p class="status">${g.phase === 'play' ? (cur === me ? '<span class="you">Your turn!</span>' : `${app.pname(cur)} is thinking…`) : 'Next hand coming…'}</p>
          <div class="tp-seats">${rows}</div>
          ${mine}${actions}
          <div class="tp-log">${g.log.slice().reverse().map((l) => `<div>${app.esc(l)}</div>`).join('')}</div>
          <p class="muted small" style="text-align:center">Pretend chips only, just for fun. Trail › Pure sequence › Sequence › Colour › Pair › High card</p></div>`;
        el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => app.action({ type: b.dataset.a })));
      },
    });
  })();

  // ---------- Chess ----------
  (() => {
    let app, el, sel = null, promo = null;
    const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
    const g2 = (p) => `${GLYPH[p[1]]}︎`;
    App.registerGame('chess', {
      mount(c, a) { app = a; el = c; sel = null; promo = null; },
      highlight: (g) => (g && !g.result && g.seats.length === 2 ? [g.seats[g.toMove === 'w' ? 0 : 1]] : []),
      tag(g, id) {
        if (!g) return '';
        const s = g.seats.indexOf(id);
        if (s >= 0) return s === 0 ? '♔ White' : '♚ Black';
        const q = g.queue.indexOf(id);
        return q >= 0 ? `up next #${q + 1}` : '';
      },
      myTurn: (g, me) => !g.result && g.seats.length === 2 && g.seats[g.toMove === 'w' ? 0 : 1] === me,
      update(g) {
        const me = app.pid, seat = g.mySeat, flip = seat === 1;
        const myTurn = g.legal.length > 0;
        const targets = sel === null ? [] : g.legal.filter((m) => m[0] === sel);
        if (!myTurn) { sel = null; promo = null; }
        const order = [...Array(64).keys()];
        if (flip) order.reverse();
        const kingInCheck = g.check ? g.board.indexOf(`${g.toMove}K`) : -1;
        const cells = order.map((i) => {
          const r = Math.floor(i / 8), c = i % 8, p = g.board[i];
          const t = targets.find((m) => m[1] === i);
          const cls = [(r + c) % 2 ? 'dk' : 'lt', i === sel ? 'sel' : '', g.last && (i === g.last.from || i === g.last.to) ? 'last' : '', i === kingInCheck ? 'chk' : '', t ? (p ? 'cap' : 'dot') : ''].join(' ');
          return `<button class="cs ${cls}" data-sq="${i}">${p ? `<span class="pz ${p[0]}">${g2(p)}</span>` : ''}</button>`;
        }).join('');
        const whiteName = app.pname(g.seats[0]), blackName = app.pname(g.seats[1]);
        let status;
        if (g.seats.length < 2) status = 'Waiting for an opponent…';
        else if (g.result) status = g.result.winner ? `${g.result.winner === me ? '<span class="you">You win!</span>' : `${app.pname(g.result.winner)} wins`} ${g.result.how}` : `🤝 Draw: ${g.result.how}`;
        else status = `${myTurn ? '<span class="you">Your move</span>' : `${g.toMove === 'w' ? whiteName : blackName}’s move`} ${g.check ? '· ♚ CHECK!' : ''} ${app.timer(g.endsAt)}`;
        const caps = (col) => g.captured[col].map((p) => `<span class="pz ${p[0]}">${g2(p)}</span>`).join('');
        // Your own side is always at the bottom (the board flips for Black, so the labels do too).
        const label = (col) => col === 'b'
          ? `<div class="ch-players"><span class="seat ${g.toMove === 'b' && !g.result ? 'turn' : ''}">♚ ${blackName}${seat === 1 ? ' (you)' : ''} <span class="ch-caps">${caps('b')}</span></span></div>`
          : `<div class="ch-players"><span class="seat ${g.toMove === 'w' && !g.result ? 'turn' : ''}">♔ ${whiteName}${seat === 0 ? ' (you)' : ''} <span class="ch-caps">${caps('w')}</span></span></div>`;
        el.innerHTML = `<div class="chess">
          ${label(flip ? 'w' : 'b')}
          <p class="status">${status}</p>
          <div class="ch-board ${flip ? 'flip' : ''}">${cells}</div>
          ${label(flip ? 'b' : 'w')}
          ${promo ? `<div class="cc-picker ch-promo"><p>Promote to…</p>${['Q', 'R', 'B', 'N'].map((k) => `<button data-promo="${k}"><span class="pz ${seat === 0 ? 'w' : 'b'}">${GLYPH[k]}︎</span></button>`).join('')}</div>` : ''}
          <div class="td-actions">
            ${seat >= 0 && !g.result && g.seats.length === 2 ? '<button class="btn small ghost" data-resign>🏳️ Resign</button>' : ''}
            ${g.result && (seat >= 0 || app.isHost()) ? '<button class="btn primary" data-next>Next game ▶</button>' : ''}</div>
          ${g.queue.length ? `<p class="queue">Up next: ${g.queue.map((id) => app.pname(id)).join(', ')} · winner stays on</p>` : seat < 0 ? '<p class="queue">You’re watching.</p>' : ''}</div>`;
        el.querySelectorAll('[data-sq]').forEach((b) => (b.onclick = () => {
          if (!myTurn) return;
          const i = Number(b.dataset.sq);
          const mv = targets.find((m) => m[1] === i);
          if (mv) {
            if (mv[2]) { promo = mv; return this.update(g); }
            app.action({ type: 'move', from: mv[0], to: mv[1] }); sel = null; Sfx.play('card');
            return;
          }
          sel = g.legal.some((m) => m[0] === i) ? (sel === i ? null : i) : null;
          this.update(g);
        }));
        el.querySelectorAll('[data-promo]').forEach((b) => (b.onclick = () => { app.action({ type: 'move', from: promo[0], to: promo[1], promo: b.dataset.promo }); promo = null; sel = null; }));
        el.querySelector('[data-resign]')?.addEventListener('click', () => confirm('Resign this game?') && app.action({ type: 'resign' }));
        el.querySelector('[data-next]')?.addEventListener('click', () => app.action({ type: 'next' }));
      },
    });
  })();

  // ---------- Story Chain ----------
  (() => {
    let app, el, draft = '';
    App.registerGame('story', {
      mount(c, a) { app = a; el = c; draft = ''; },
      tag(g, id) {
        if (!g) return '';
        if (g.phase === 'write') return g.wrote.includes(id) ? '✍️ done' : '✍️ writing';
        if (g.phase === 'vote') return g.voted.includes(id) ? '🗳️' : '';
        return '';
      },
      update(g) {
        const me = app.pid;
        if (g.phase === 'write') {
          const box = el.querySelector('[data-line]');
          if (box) draft = box.value;
          const online = app.state.players.filter((p) => p.connected).length;
          el.innerHTML = `<div class="sc"><p class="status">📜 Line ${g.turn + 1}/${g.lines} ${app.timer(g.endsAt)}</p>
            ${g.myLine ? `<p class="status"><span class="you">Written! ✅</span></p><p class="muted" style="text-align:center">Waiting for others… ${g.wrote.length}/${online}</p>`
              : `<div class="sc-prev"><small>${g.first ? 'Your story starts like this:' : 'The line before yours (that’s all you get to see!):'}</small><p>“${app.esc(g.prev)}”</p></div>
                 <textarea data-line maxlength="160" rows="3" placeholder="…and then"></textarea>
                 <button class="btn primary" data-send style="justify-self:center">✍️ Add my line</button>`}</div>`;
          const t = el.querySelector('[data-line]');
          if (t) { t.value = draft; t.focus(); }
          el.querySelector('[data-send]')?.addEventListener('click', () => { if (t.value.trim()) { app.action({ type: 'line', text: t.value }); draft = ''; } });
          return;
        }
        const voting = g.phase === 'vote', over = g.phase === 'over';
        const stories = (g.phase === 'read' ? [g.stories[g.reading]] : g.stories).map((st, si0) => {
          const si = g.phase === 'read' ? g.reading : si0;
          return `<div class="sc-story"><h4>📖 Story ${si + 1}</h4><p class="sc-open">“${app.esc(st.opener)}”</p>
            ${st.lines.map((l, li) => {
              const key = `${si}:${li}`;
              const n = g.counts?.[key] || 0;
              const canVote = voting && l.id !== me;
              return `<${canVote ? 'button' : 'div'} class="sc-line ${g.myVote === key ? 'on' : ''}" ${canVote ? `data-vote="${key}"` : ''} style="animation-delay:${g.phase === 'read' ? li * 3.5 : 0}s">
                ${app.avatar(app.player(l.id), 20)}<span>${app.esc(l.text)}</span>${over && n ? `<b>😂 ${n}</b>` : ''}</${canVote ? 'button' : 'div'}>`;
            }).join('')}</div>`;
        }).join('');
        el.innerHTML = `<div class="sc ${g.phase === 'read' ? 'reading' : ''}">
          <p class="status">${g.phase === 'read' ? `📖 Story ${g.reading + 1} ${app.timer(g.endsAt)}` : voting ? `😂 Tap the funniest line (not yours) ${app.timer(g.endsAt)}` : '😂 The results'}</p>
          ${g.phase === 'read' && app.isHost() ? '<button class="btn small ghost" data-skip style="justify-self:center">Next ▶</button>' : ''}
          ${stories}${over ? app.resultsHtml(g.results, '🏆 Funniest writers') : ''}</div>`;
        el.querySelectorAll('[data-vote]').forEach((b) => (b.onclick = () => app.action({ type: 'vote', key: b.dataset.vote })));
        el.querySelector('[data-skip]')?.addEventListener('click', () => app.action({ type: 'skipRead' }));
        if (over) app.bindResults(el);
      },
    });
  })();

  // ---------- Vibe Check ----------
  (() => {
    let app, el, local = 50, roundKey = '';
    App.registerGame('vibe', {
      mount(c, a) { app = a; el = c; local = 50; roundKey = ''; },
      highlight: (g) => (g?.psychic ? [g.psychic] : []),
      tag: (g, id) => (g?.psychic === id && g.phase !== 'over' ? '🔮 giving the clue' : g?.locked?.includes(id) ? '🔒 locked' : ''),
      myTurn: (g, me) => (g.phase === 'clue' && g.psychic === me) || (g.phase === 'guess' && g.psychic !== me && !g.locked.includes(me)),
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 On the same wavelength'); app.bindResults(el); return; }
        const me = app.pid, psy = g.psychic === me;
        if (`${g.round}` !== roundKey) { roundKey = `${g.round}`; local = 50; }
        const marks = [];
        if (g.target !== null) marks.push(`<div class="vb-target" style="left:${g.target}%"><span>🎯</span></div>`);
        if (g.phase === 'reveal') Object.entries(g.guesses).forEach(([id, v]) => marks.push(`<div class="vb-mark" style="left:${v}%">${app.avatar(app.player(id), 22)}<small>+${g.gains[id] || 0}</small></div>`));
        const sliding = g.phase === 'guess' && !psy && !g.locked.includes(me);
        if (g.phase === 'guess' && !psy) marks.push(`<div class="vb-mark mine" style="left:${g.myGuess ?? local}%">${app.avatar(app.player(me), 24)}</div>`);
        const clueBox = g.phase === 'clue'
          ? (psy ? `<p class="mf-instr">Only you see 🎯. Give a clue that sits right there on the scale (a word, a thing, a person…).</p>
              <form class="row-input" data-form><input data-clue maxlength="60" placeholder="e.g. “Chai”" autocomplete="off" /><button class="btn primary">Give clue</button></form>`
            : `<p class="status">${app.pname(g.psychic)} is thinking of a clue… 🔮</p>`)
          : `<div class="vb-clue"><small>${app.pname(g.psychic)}’s clue</small><b>“${app.esc(g.clue)}”</b></div>`;
        el.innerHTML = `<div class="vb"><p class="status">Round ${g.round}/${g.rounds} ${g.phase !== 'reveal' ? app.timer(g.endsAt) : ''}</p>
          ${clueBox}
          <div class="vb-scale"><div class="vb-ends"><span>${app.esc(g.scale[0])}</span><span>${app.esc(g.scale[1])}</span></div>
            <div class="vb-bar">${marks.join('')}</div>
            ${sliding ? `<input type="range" min="0" max="100" value="${g.myGuess ?? local}" data-slide class="vb-range" />` : ''}</div>
          ${sliding ? '<button class="btn primary" data-lock style="justify-self:center">🔒 Lock in</button>' : g.phase === 'guess' ? `<p class="muted" style="text-align:center">${psy ? 'Watch them guess…' : 'Locked in!'} ${g.locked.length}/${app.state.players.filter((p) => p.connected).length - 1}</p>` : ''}
          ${g.phase === 'reveal' ? `<p class="muted" style="text-align:center">🎯 was at ${g.target}. Points: 4 bullseye · 3 close · 2 near · 1 warm. ${app.pname(g.psychic)} gets +${g.gains[g.psychic] || 0}</p>` : ''}</div>`;
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); const t = el.querySelector('[data-clue]').value.trim(); if (t) app.action({ type: 'clue', text: t }); });
        const range = el.querySelector('[data-slide]');
        if (range) range.oninput = () => { local = Number(range.value); const m = el.querySelector('.vb-mark.mine'); if (m) m.style.left = `${local}%`; };
        el.querySelector('[data-lock]')?.addEventListener('click', () => app.action({ type: 'guess', value: local, lock: true }));
      },
    });
  })();
})();
