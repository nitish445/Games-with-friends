/* Typing Race and Reflex: both keep persistent DOM so typing/clicking is never interrupted by re-renders. */
(() => {
  // ---------- Typing Race ----------
  (() => {
    let app, el, game, input, textEl, roundKey, lastSent = 0, sentFinish = false;

    function build() {
      el.innerHTML = `<div class="typing">
        <p class="status" data-status></p>
        <div class="type-text" data-text></div>
        <input class="type-input" data-input autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Wait for the start…" />
        <div class="race" data-race></div></div>`;
      input = el.querySelector('[data-input]');
      textEl = el.querySelector('[data-text]');
      input.addEventListener('paste', (e) => e.preventDefault());
      input.addEventListener('drop', (e) => e.preventDefault());
      input.addEventListener('input', onInput);
      roundKey = null;
    }

    function renderText() {
      const t = game.text || '';
      const v = input.value;
      let ok = 0;
      while (ok < v.length && v[ok] === t[ok]) ok++;
      const bad = Math.max(0, Math.min(v.length, t.length) - ok);
      const esc = app.esc;
      textEl.innerHTML = `<span class="ok">${esc(t.slice(0, ok))}</span><span class="bad">${esc(t.slice(ok, ok + bad))}</span><span class="cur">${esc(t[ok + bad] || '')}</span>${esc(t.slice(ok + bad + 1))}`;
      input.classList.toggle('err', bad > 0 || v.length > t.length);
      return ok;
    }

    function onInput() {
      if (!game || game.phase !== 'race') return;
      const ok = renderText();
      const t = game.text;
      if (ok > lastSent && (ok - lastSent >= 4 || t[ok - 1] === ' ' || ok === t.length)) {
        lastSent = ok;
        app.action({ type: 'progress', n: ok });
      }
      if (input.value === t && !sentFinish) {
        sentFinish = true;
        app.action({ type: 'finish', text: input.value });
      }
    }

    App.registerGame('typing', {
      mount(c, a) { app = a; el = c; build(); },
      tag(g, id) {
        const f = g?.finished?.find((x) => x.id === id);
        return f ? `#${f.place} · ${f.wpm} wpm` : '';
      },
      update(g) {
        game = g;
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Typing Race results'); app.bindResults(el); input = null; return; }
        if (!input || !el.contains(input)) build();
        const key = `${g.round}:${g.text}`;
        if (key !== roundKey) { roundKey = key; input.value = ''; lastSent = 0; sentFinish = false; }
        const mine = g.finished.find((f) => f.id === app.pid);
        const racing = g.phase === 'race' && !mine;
        const wasDisabled = input.disabled;
        input.disabled = !racing;
        input.placeholder = g.phase === 'countdown' ? 'Get ready…' : racing ? 'Type here!' : '';
        if (racing && wasDisabled) input.focus();
        const status = g.phase === 'countdown'
          ? `Round ${g.round}/${g.rounds}: starting in ${app.timer(g.startAt)}`
          : g.phase === 'race'
            ? (mine ? `<span class="you">Finished #${mine.place} · ${mine.wpm} WPM (+${mine.pts})</span> ${app.timer(g.endsAt)}` : `Round ${g.round}/${g.rounds}: GO! ${app.timer(g.endsAt)}`)
            : `Round ${g.round} results ${app.timer(g.endsAt)}`;
        el.querySelector('[data-status]').innerHTML = status;
        renderText();
        const len = g.text.length;
        const rows = app.state.players.filter((p) => p.connected || g.progress[p.id]).map((p) => {
          const f = g.finished.find((x) => x.id === p.id);
          const pct = Math.round(((g.progress[p.id] || 0) / len) * 100);
          return { p, f, pct };
        }).sort((a, b) => (a.f?.place ?? 99) - (b.f?.place ?? 99) || b.pct - a.pct);
        el.querySelector('[data-race]').innerHTML = rows.map(({ p, f, pct }) => `
          <div class="lane">${app.avatar(p, 26)}<span class="lname">${app.esc(p.name)}</span>
            <div class="bar"><i style="width:${pct}%;background:${p.color}"></i></div>
            <span class="lres">${f ? `🏁 #${f.place} · ${f.wpm} wpm` : `${pct}%`}</span></div>`).join('');
      },
    });
  })();

  // ---------- Reflex ----------
  (() => {
    let app, el, game, panel, goSeen = -1, goTime = 0, myClick = null;

    function build() {
      el.innerHTML = `<div class="reflex">
        <p class="status" data-status></p>
        <button class="reflex-panel" data-panel></button>
        <div class="reflex-list" data-list></div></div>`;
      panel = el.querySelector('[data-panel]');
      panel.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(); });
    }

    function hit() {
      if (!game || myClick || game.clicks[app.pid]) return;
      if (game.phase === 'wait') {
        myClick = { early: true };
        app.action({ type: 'click' });
      } else if (game.phase === 'go' && goSeen === game.goId) {
        const ms = Math.round(performance.now() - goTime);
        myClick = ms < 90 ? { early: true } : { ms };
        app.action({ type: 'click', ms, goId: game.goId });
      } else return;
      paint();
    }

    function onKey(e) {
      if (e.code === 'Space' && el.querySelector('.reflex') && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); hit(); }
    }

    function paint() {
      const g = game;
      const c = myClick || g.clicks[app.pid];
      let cls, text;
      if (g.phase === 'wait') {
        cls = c?.early ? 'early' : 'wait';
        text = c?.early ? 'Too soon! 😬<small>Wait for the next round</small>' : `Wait for green…<small>${App.touch ? 'Tap the moment it turns green' : 'Click or press Space when it turns green'}</small>`;
      } else if (g.phase === 'go') {
        cls = c ? (c.early ? 'early' : 'done') : 'go';
        text = c ? (c.early ? 'Too soon! 😬' : `${c.ms} ms<small>Waiting for the others…</small>`) : (App.touch ? 'TAP! ⚡' : 'CLICK! ⚡');
      } else {
        cls = 'done';
        text = c?.early ? 'Too soon this round 😬' : c?.ms ? `${c.ms} ms${c.pts ? `<small>+${c.pts} points</small>` : ''}` : 'Too slow 🐢';
      }
      panel.className = `reflex-panel ${cls}`;
      panel.innerHTML = text;
    }

    App.registerGame('reflex', {
      mount(c, a) { app = a; el = c; build(); window.addEventListener('keydown', onKey); },
      unmount() { window.removeEventListener('keydown', onKey); },
      tag(g, id) {
        const c = g?.clicks?.[id];
        if (!c) return '';
        if (c.early) return '😬 too soon';
        return g.phase === 'go' ? '✅ clicked' : `${c.ms} ms`;
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Fastest reflexes'); app.bindResults(el); panel = null; return; }
        if (!panel || !el.contains(panel)) build();
        if (!game || game.goId !== g.goId) myClick = null; // new round
        if (g.phase === 'go' && goSeen !== g.goId) { goSeen = g.goId; goTime = performance.now(); Sfx.play('go'); }
        game = g;
        if (g.clicks[app.pid]) myClick = g.clicks[app.pid];
        el.querySelector('[data-status]').innerHTML = `Round ${g.round}/${g.rounds} ${g.phase === 'go' || g.phase === 'result' ? app.timer(g.endsAt) : ''}`;
        paint();
        if (g.phase === 'result') {
          const ranked = app.state.players.filter((p) => g.clicks[p.id] || p.connected).map((p) => ({ p, c: g.clicks[p.id] }))
            .sort((a, b) => (a.c?.ms ?? 1e9) - (b.c?.ms ?? 1e9));
          el.querySelector('[data-list]').innerHTML = ranked.map(({ p, c }, i) => `
            <div class="row">${c?.ms ? `<b>${i + 1}</b>` : '<b>–</b>'}${app.avatar(p, 26)}<span class="pname">${app.esc(p.name)}</span>
            <span>${c?.early ? '😬 too soon' : c?.ms ? `${c.ms} ms` : '🐢 no click'}</span>${c?.pts ? `<span class="pscore">+${c.pts}</span>` : ''}</div>`).join('');
        } else el.querySelector('[data-list]').innerHTML = '';
      },
    });
  })();
})();
