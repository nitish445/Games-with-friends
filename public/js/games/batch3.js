/* Caption This, Hot Seat, Marry Date Avoid, Kaun Hai Ye?, Broken Telephone. */
(() => {
  // Rebuild the layout only when `key` changes (so typing and drawing survive other players' updates);
  // the parts marked [data-dyn] are refreshed every time.
  function stable(el, key, build, dyn) {
    if (el.dataset.key !== key) { el.innerHTML = build(); el.dataset.key = key; }
    const d = el.querySelector('[data-dyn]');
    if (d && dyn) d.innerHTML = dyn();
  }
  const writeForm = (ph, max = 120) => `<form class="row-input b3-form" data-form><input data-text maxlength="${max}" autocomplete="off" placeholder="${ph}" /><button class="btn primary">Send</button></form>`;
  function bindForm(el, app, type, extra = {}) {
    const f = el.querySelector('[data-form]');
    if (!f) return;
    const inp = f.querySelector('[data-text]');
    f.onsubmit = (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) { app.action({ type, text: t, ...extra }); Sfx.play('pop'); } };
  }
  const waitingFor = (app, ids) => (ids.length ? `<p class="muted b3-wait">⏳ Waiting for ${ids.map((id) => app.pname(id)).join(', ')}</p>` : '');
  const others = (app, ids) => app.state.players.filter((p) => p.connected && !ids.includes(p.id)).map((p) => p.id);
  const overHtml = (app, el, g, title) => { el.dataset.key = 'over'; el.innerHTML = app.resultsHtml(g.results, title); app.bindResults(el); };

  // ---------- Caption This ----------
  (() => {
    let app, el;
    App.registerGame('caption', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: (g, id) => (g?.phase === 'write' && g.written.includes(id) ? '✅' : g?.phase === 'vote' && g.voted.includes(id) ? '🗳️' : ''),
      update(g) {
        if (g.phase === 'over') return overHtml(app, el, g, '🏆 Caption kings');
        const head = () => `<div class="cap-scene"><div class="cap-emoji">${g.scene[0]}</div><p>${app.esc(g.scene[1])}</p></div>`;
        const status = () => `<p class="status">😂 Caption This · ${g.round}/${g.rounds} ${g.phase !== 'result' ? app.timer(g.endsAt) : ''}</p>`;
        if (g.phase === 'write') {
          stable(el, `w${g.round}${!!g.mine}`, () => `<div class="b3">${head()}<div data-dyn></div>
            ${g.mine ? '' : writeForm('Write a funny caption…', 140)}</div>`,
          () => `${status()}${g.mine ? `<p class="status">✅ Your caption: “${app.esc(g.mine)}”</p>` : ''}${waitingFor(app, others(app, g.written))}`);
          if (!g.mine) bindForm(el, app, 'caption');
          return;
        }
        const vote = g.phase === 'vote';
        stable(el, `${g.phase}${g.round}${g.myVote}`, () => `<div class="b3">${head()}<div data-dyn></div>
          <div class="cap-list">${g.list.map((x) => `<button class="cap-item ${x.id === app.pid && vote ? 'own' : ''} ${g.myVote && vote ? '' : ''}" data-key="${x.key}" ${!vote || x.id === app.pid || g.myVote ? 'disabled' : ''}>
            <span>“${app.esc(x.text)}”</span>${vote ? (x.id === app.pid ? '<small>your caption</small>' : '') : `<small>${app.pname(x.id)} · ${'😂'.repeat(Math.min(x.votes, 6)) || '—'} ${x.gain ? `+${x.gain}` : ''}</small>`}</button>`).join('')}</div></div>`,
        () => `${status()}<p class="status">${vote ? (g.myVote ? '🗳️ Voted! Waiting for others…' : 'Vote for the funniest caption!') : 'Results'}</p>`);
        el.querySelectorAll('.cap-item:not(:disabled)').forEach((b) => (b.onclick = () => { app.action({ type: 'vote', key: b.dataset.key }); Sfx.play('pop'); }));
      },
    });
  })();

  // ---------- Hot Seat ----------
  (() => {
    let app, el, picks = new Set();
    App.registerGame('hotseat', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      highlight: (g) => (g?.hot ? [g.hot] : []),
      tag: (g, id) => (g?.phase === 'over' ? '' : id === g?.hot ? '🔥 hot seat' : g?.phase === 'write' && g.written.includes(id) ? '✅' : ''),
      update(g) {
        if (g.phase === 'over') return overHtml(app, el, g, '🏆 Best friends award');
        const me = app.pid, hot = g.hot === me;
        const head = `<div class="hs-q"><div class="hs-seat">🔥 ${app.pname(g.hot)} is in the hot seat</div><h3>${app.esc(g.question)}</h3></div>`;
        const status = () => `<p class="status">${g.turn}/${g.turns} ${g.phase !== 'result' ? app.timer(g.endsAt) : ''}</p>`;
        if (g.phase === 'write') {
          stable(el, `w${g.turn}${!!g.mine}`, () => `<div class="b3">${head}<div data-dyn></div>${g.mine ? '' : writeForm(hot ? 'Your real answer…' : `Your guess about ${app.pname(g.hot)}…`, 100)}</div>`,
            () => `${status()}${g.mine ? `<p class="status">✅ ${hot ? 'Your answer' : 'Your guess'}: “${app.esc(g.mine)}”</p>` : `<p class="muted">${hot ? 'Answer honestly! Then you’ll pick who got it right.' : 'What would they say?'}</p>`}${waitingFor(app, others(app, g.written))}`);
          if (!g.mine) bindForm(el, app, 'answer');
          return;
        }
        if (g.phase === 'pick') picks = new Set([...picks].filter((id) => g.answers.some((a) => a.id === id)));
        else picks = new Set();
        const real = g.answers.find((a) => a.id === g.hot);
        const guesses = g.answers.filter((a) => a.id !== g.hot);
        stable(el, `${g.phase}${g.turn}`, () => `<div class="b3">${head}<div data-dyn></div>
          ${real ? `<div class="hs-real">🔥 ${app.pname(g.hot)} said: <b>“${app.esc(real.text)}”</b></div>` : ''}
          <div class="hs-list">${guesses.map((a) => `<button class="hs-item ${g.phase === 'result' && g.picks.includes(a.id) ? 'right' : ''}" data-id="${a.id}" ${g.phase === 'pick' && hot ? '' : 'disabled'}>
            <small>${app.pname(a.id)}</small>“${app.esc(a.text)}”${g.phase === 'result' && g.picks.includes(a.id) ? ' <b class="you">+2</b>' : ''}</button>`).join('')}</div>
          ${g.phase === 'pick' && hot ? '<button class="btn primary" data-done>Done ✔</button>' : ''}</div>`,
        () => `${status()}<p class="status">${g.phase === 'pick' ? (hot ? 'Tap every guess that’s right (or close enough!)' : `${app.pname(g.hot)} is picking the right guesses…`) : ''}</p>`);
        el.querySelectorAll('.hs-item:not(:disabled)').forEach((b) => (b.onclick = () => {
          if (picks.has(b.dataset.id)) picks.delete(b.dataset.id); else picks.add(b.dataset.id);
          b.classList.toggle('on', picks.has(b.dataset.id));
        }));
        el.querySelector('[data-done]')?.addEventListener('click', () => app.action({ type: 'pick', ids: [...picks] }));
      },
    });
  })();

  // ---------- Marry Date Avoid ----------
  (() => {
    let app, el, sel = {};
    const OPTS = [['marry', '💍', 'Marry'], ['date', '🌹', 'Date'], ['avoid', '🏃', 'Avoid']];
    App.registerGame('mda', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: (g, id) => (g?.phase === 'pick' && g.done.includes(id) ? '✅' : g?.gains?.[id] ? `+${g.gains[id]}` : ''),
      update(g) {
        if (g.phase === 'over') return overHtml(app, el, g, '🏆 Hive mind');
        if (el.dataset.key !== `r${g.round}` && g.phase === 'pick') sel = {};
        const rev = g.phase === 'result';
        const draw = () => {
          const mine = g.mine || g.items.map((_, i) => sel[i]);
          el.dataset.key = `r${g.round}${g.phase}`;
          el.innerHTML = `<div class="b3"><p class="status">💍🌹🏃 ${g.round}/${g.rounds} ${!rev ? app.timer(g.endsAt) : ''}</p>
            <p class="muted">${rev ? 'What everyone picked (+1 for each one where you matched the majority)' : g.mine ? '✅ Locked in! Waiting for others…' : 'Give each one a different choice'}</p>
            <div class="mda">${g.items.map((it, i) => `<div class="mda-row"><div class="mda-item">${app.esc(it)}</div>
              <div class="mda-opts">${OPTS.map(([k, e, l]) => {
                const n = rev ? g.counts[i][k] : null;
                const top = rev && n === Math.max(...Object.values(g.counts[i])) && n > 0;
                return `<button class="mda-opt ${mine[i] === k ? 'on' : ''} ${top ? 'top' : ''}" data-i="${i}" data-k="${k}" ${g.mine || rev ? 'disabled' : ''}>${e} ${l}${rev ? ` <b>${n}</b>` : ''}</button>`;
              }).join('')}</div></div>`).join('')}</div>
            ${!g.mine && !rev ? `<button class="btn primary" data-lock ${g.items.every((_, i) => sel[i]) ? '' : 'disabled'}>Lock in 🔒</button>` : ''}
            ${rev ? `<div class="mda-who">${Object.entries(g.all).map(([id, p]) => `<span>${app.pname(id)}: ${p.map((k) => OPTS.find((o) => o[0] === k)[1]).join('')}</span>`).join('')}</div>` : ''}</div>`;
          el.querySelectorAll('.mda-opt:not(:disabled)').forEach((b) => (b.onclick = () => {
            const i = Number(b.dataset.i), k = b.dataset.k;
            // Each choice is used once: taking one from another item swaps them.
            const j = Object.keys(sel).find((x) => sel[x] === k && Number(x) !== i);
            if (j !== undefined) { if (sel[i]) sel[j] = sel[i]; else delete sel[j]; }
            sel[i] = k;
            // With two set, the third is obvious.
            const left = OPTS.map((o) => o[0]).filter((x) => !Object.values(sel).includes(x));
            const empty = g.items.map((_, x) => x).filter((x) => !sel[x]);
            if (left.length === 1 && empty.length === 1) sel[empty[0]] = left[0];
            draw();
          }));
          el.querySelector('[data-lock]')?.addEventListener('click', () => { app.action({ type: 'pick', picks: g.items.map((_, i) => sel[i]) }); Sfx.play('pop'); });
        };
        draw();
      },
    });
  })();

  // ---------- Kaun Hai Ye? ----------
  (() => {
    let app, el;
    App.registerGame('whowrote', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: (g, id) => (g?.phase === 'write' && g.written.includes(id) ? '✅' : g?.phase === 'guess' && g.guessed.includes(id) ? '🤔' : g?.phase === 'reveal' && g.gains?.[id] ? `+${g.gains[id]}` : ''),
      update(g) {
        if (g.phase === 'over') return overHtml(app, el, g, '🏆 Detective of the group');
        const prompt = `<div class="hs-q"><div class="hs-seat">🕵️ Kaun Hai Ye? · ${g.round}/${g.rounds}</div><h3>${app.esc(g.prompt)}</h3></div>`;
        if (g.phase === 'write') {
          stable(el, `w${g.round}${!!g.mine}`, () => `<div class="b3">${prompt}<div data-dyn></div>${g.mine ? '' : writeForm('Your answer (keep it anonymous!)…', 120)}</div>`,
            () => `<p class="status">${app.timer(g.endsAt)}</p>${g.mine ? `<p class="status">✅ “${app.esc(g.mine)}”</p>` : '<p class="muted">Everyone will guess who wrote what 👀</p>'}${waitingFor(app, others(app, g.written))}`);
          if (!g.mine) bindForm(el, app, 'answer');
          return;
        }
        const rev = g.phase === 'reveal';
        const votes = (id) => (rev ? Object.entries(g.guesses).filter(([, x]) => x === id).map(([v]) => app.pname(v)) : []);
        el.dataset.key = '';
        el.innerHTML = `<div class="b3">${prompt}
          <p class="status">Answer ${g.n}/${g.of} ${!rev ? app.timer(g.endsAt) : ''}</p>
          <div class="who-text">“${app.esc(g.text)}”</div>
          <p class="status">${rev ? `✍️ It was <b class="you">${app.pname(g.author)}</b>${g.gains[g.author] ? ` (fooled ${g.gains[g.author]}, +${g.gains[g.author]})` : ''}`
            : g.isMine ? '🤫 This is yours! Keep a straight face…' : g.myGuess ? 'Locked in! Waiting…' : 'Who wrote this?'}</p>
          <div class="who-list">${g.suspects.map((id) => `<button class="who-btn ${g.myGuess === id ? 'on' : ''} ${rev && id === g.author ? 'right' : ''}" data-id="${id}" ${rev || g.isMine || g.myGuess || id === app.pid ? 'disabled' : ''}>
            ${app.avatar(app.player(id) || { name: '?', color: '#888' }, 26)}<span>${app.pname(id)}</span>${rev && votes(id).length ? `<small>${votes(id).join(', ')}</small>` : ''}</button>`).join('')}</div></div>`;
        el.querySelectorAll('.who-btn:not(:disabled)').forEach((b) => (b.onclick = () => { app.action({ type: 'guess', id: b.dataset.id }); Sfx.play('pop'); }));
      },
    });
  })();

  // ---------- Broken Telephone ----------
  (() => {
    let app, el, pad = null, autoSend = null;
    const COLORS = ['#111111', '#e03131', '#1971c2', '#2f9e44', '#f59f00', '#9c36b5', '#8d5524', '#ffffff'];
    function makePad(host) {
      const W = 480, H = 360;
      host.innerHTML = `<div class="tp-pad"><canvas width="${W}" height="${H}"></canvas>
        <div class="tp-tools">${COLORS.map((c, i) => `<button data-c="${c}" class="${i ? '' : 'on'}" style="background:${c}" title="${c === '#ffffff' ? 'Eraser' : ''}"></button>`).join('')}
        <button data-s="4" class="sz on">•</button><button data-s="12" class="sz">●</button><button data-undo>↩️</button><button data-clear>🗑️</button></div></div>`;
      const cv = host.querySelector('canvas'), ctx = cv.getContext('2d');
      let color = COLORS[0], size = 4, strokes = [], cur = null;
      const paint = () => {
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const s of strokes) {
          ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.beginPath();
          s.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          if (s.p.length === 1) ctx.lineTo(s.p[0][0] + 0.1, s.p[0][1]);
          ctx.stroke();
        }
      };
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
      cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); cur = { c: color, w: size * (color === '#ffffff' ? 2 : 1), p: [pos(e)] }; strokes.push(cur); paint(); };
      cv.onpointermove = (e) => { if (!cur) return; cur.p.push(pos(e)); paint(); };
      cv.onpointerup = cv.onpointercancel = () => { cur = null; };
      host.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => { color = b.dataset.c; host.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); }));
      host.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { size = Number(b.dataset.s); host.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b)); }));
      host.querySelector('[data-undo]').onclick = () => { strokes.pop(); paint(); };
      host.querySelector('[data-clear]').onclick = () => { if (strokes.length && confirm('Clear your drawing?')) { strokes = []; paint(); } };
      paint();
      return {
        empty: () => !strokes.length,
        image() {
          // Small JPEG so it travels quickly between phones.
          const out = document.createElement('canvas');
          out.width = 360; out.height = 270;
          out.getContext('2d').drawImage(cv, 0, 0, 360, 270);
          return out.toDataURL('image/jpeg', 0.6);
        },
      };
    }
    App.registerGame('telephone', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; pad = null; },
      unmount() { clearTimeout(autoSend); pad = null; },
      tag: (g, id) => (['write', 'draw', 'guess'].includes(g?.phase) ? (g.waiting.includes(id) ? '✏️' : '✅') : ''),
      update(g) {
        if (g.phase === 'over') { pad = null; return overHtml(app, el, g, '🏆 Most ❤️ hearts'); }
        if (g.phase === 'reveal') { pad = null; return reveal(g); }
        const head = () => `<p class="status">📞 Step ${g.step + 1}/${g.steps} ${app.timer(g.endsAt)}</p>`;
        if (!g.playing) { el.dataset.key = ''; el.innerHTML = `<div class="b3">${head()}<p class="status">👀 You joined mid-game. Watch the chains at the end!</p></div>`; return; }
        const key = `${g.phase}${g.step}${g.submitted}`;
        if (g.submitted) {
          pad = null;
          stable(el, key, () => '<div class="b3"><div data-dyn></div><p class="status">✅ Sent! Passing it on…</p></div>', () => head() + waitingFor(app, g.waiting));
          return;
        }
        if (g.phase === 'write') {
          stable(el, key, () => `<div class="b3"><div data-dyn></div><h3 class="tp-h">✍️ Write something for the next person to draw</h3>
            <div class="tp-sugg">${g.suggestions.map((s) => `<button class="chip-btn" data-s="${app.esc(s)}">${app.esc(s)}</button>`).join('')}</div>
            ${writeForm('Or write your own…', 80)}</div>`, head);
          el.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { el.querySelector('[data-text]').value = b.dataset.s; }));
          bindForm(el, app, 'submit');
        } else if (g.phase === 'draw') {
          stable(el, key, () => `<div class="b3"><div data-dyn></div><h3 class="tp-h">🎨 Draw: <span class="you">“${app.esc(g.prev?.text || '')}”</span></h3>
            <div data-pad></div><button class="btn primary" data-send>Send drawing ✔</button></div>`, head);
          if (!pad) {
            pad = makePad(el.querySelector('[data-pad]'));
            // Send whatever is drawn just before time runs out.
            clearTimeout(autoSend);
            const mine = pad;
            autoSend = setTimeout(() => { if (pad === mine && !mine.empty()) app.action({ type: 'submit', img: mine.image() }); }, Math.max(0, g.endsAt - Date.now() - 1500));
          }
          el.querySelector('[data-send]').onclick = () => {
            if (pad.empty() && !confirm('Send a blank drawing?')) return;
            clearTimeout(autoSend);
            app.action({ type: 'submit', img: pad.image() });
            Sfx.play('pop');
          };
        } else {
          stable(el, key, () => `<div class="b3"><div data-dyn></div><h3 class="tp-h">🤔 What is this drawing?</h3>
            ${g.prev?.img ? `<img class="tp-img" src="${g.prev.img}" alt="drawing">` : '<p class="muted">(They didn’t draw anything 😅 Make something up!)</p>'}
            ${writeForm('Describe it…', 80)}</div>`, head);
          bindForm(el, app, 'submit');
        }
        if (g.phase !== 'draw') pad = null;
      },
    });
    function reveal(g) {
      const canNext = app.pid === g.host || app.pid === g.owner;
      const last = g.showStep === g.steps - 1 && g.showChain === g.chains - 1;
      el.dataset.key = '';
      el.innerHTML = `<div class="b3"><p class="status">📞 ${app.pname(g.owner)}’s chain (${g.showChain + 1}/${g.chains})</p>
        <div class="tp-chain">${g.entries.map((e, s) => `<div class="tp-entry ${s === g.showStep ? 'new' : ''}">
          <small>${app.pname(e.by)} ${s === 0 ? 'wrote' : e.img !== undefined ? 'drew' : 'guessed'}</small>
          ${e.img !== undefined ? (e.img ? `<img class="tp-img" src="${e.img}" alt="drawing">` : '<p class="muted">(blank)</p>') : `<div class="tp-text">“${app.esc(e.text)}”</div>`}
          <button class="tp-heart ${e.hearts.includes(app.pid) ? 'on' : ''}" data-step="${s}" ${e.by === app.pid || e.hearts.includes(app.pid) ? 'disabled' : ''}>❤️ ${e.hearts.length || ''}</button></div>`).join('')}</div>
        ${canNext ? `<button class="btn primary" data-next>${last ? 'Finish 🏁' : g.showStep === g.steps - 1 ? 'Next chain ▶' : 'Reveal next ▶'}</button>` : `<p class="muted">${app.pname(g.owner)} or the host reveals the next step</p>`}</div>`;
      el.querySelectorAll('.tp-heart:not(:disabled)').forEach((b) => (b.onclick = () => { app.action({ type: 'heart', step: Number(b.dataset.step) }); Sfx.play('pop'); }));
      el.querySelector('[data-next]')?.addEventListener('click', () => app.action({ type: 'next' }));
      el.querySelector('.tp-entry.new')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  })();
})();
