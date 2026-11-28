/* Sudoku Race, Mine Battle, Kaun Banega Champion, Song Guess. */
(() => {
  // ---------- Sudoku Race ----------
  (() => {
    let app, el, sel = -1, notesMode = false, notes = {}, lastWrongAt = 0, game = null, puzzleKey = '';
    const peers = (i, j) => Math.floor(i / 9) === Math.floor(j / 9) || i % 9 === j % 9
      || (Math.floor(i / 27) === Math.floor(j / 27) && Math.floor((i % 9) / 3) === Math.floor((j % 9) / 3));
    const onKey = (e) => {
      if (!game || game.phase !== 'play' || game.finished || e.target.closest('input, textarea')) return;
      if (/^[1-9]$/.test(e.key)) { enter(Number(e.key)); e.preventDefault(); }
      else if (e.key.startsWith('Arrow') && sel >= 0) {
        const d = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
        sel = Math.min(80, Math.max(0, sel + d)); render(); e.preventDefault();
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && sel >= 0) { delete notes[sel]; render(); }
    };
    function enter(v) {
      const g = game;
      if (sel < 0 || g.puzzle[sel] || g.grid[sel]) return;
      if (notesMode) {
        const s = new Set(notes[sel] || []);
        if (s.has(v)) s.delete(v); else s.add(v);
        notes[sel] = [...s];
        return render();
      }
      app.action({ type: 'set', i: sel, v });
    }
    function render() {
      const g = game;
      if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Sudoku Race'); app.bindResults(el); return; }
      const grid = g.solution && g.finished ? g.solution : g.grid;
      const selV = sel >= 0 ? grid[sel] : 0;
      const counts = Array(10).fill(0);
      grid.forEach((v) => counts[v]++);
      const wrongNow = g.lastWrong && g.lastWrong.at !== lastWrongAt ? g.lastWrong : null;
      if (wrongNow) { lastWrongAt = wrongNow.at; Sfx.play('bad'); navigator.vibrate?.(80); }
      const cells = grid.map((v, i) => {
        const cls = ['sd', g.puzzle[i] ? 'given' : v ? 'mine' : '', i === sel ? 'sel' : '', sel >= 0 && i !== sel && peers(i, sel) ? 'peer' : '',
          selV && v === selV ? 'same' : '', wrongNow?.i === i ? 'bad' : '',
          i % 9 === 2 || i % 9 === 5 ? 'br' : '', Math.floor(i / 9) === 2 || Math.floor(i / 9) === 5 ? 'bb' : ''].join(' ');
        const inner = v ? v : notes[i]?.length ? `<span class="sd-notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<i>${notes[i].includes(n) ? n : ''}</i>`).join('')}</span>` : '';
        return `<button class="${cls}" data-i="${i}">${inner}</button>`;
      }).join('');
      const others = Object.entries(g.progress).filter(([id]) => id !== app.pid)
        .map(([id, p]) => `<div class="sd-prog"><span>${app.pname(id)}</span><b style="width:${p.pct}%"></b><em>${p.place ? `#${p.place} ✅` : `${p.pct}%`}</em></div>`).join('');
      const mine = g.progress[app.pid];
      el.innerHTML = `<div class="sd-wrap">
        <p class="status">${g.finished ? `<span class="you">Solved! #${mine?.place} (+${mine?.pts})</span>` : `🔢 ${g.level} · ${mine?.pct ?? 0}% done`} · ❌ ${g.mistakes} ${app.timer(g.endsAt)}</p>
        <div class="sd-board">${cells}</div>
        ${g.finished ? '<p class="muted">Waiting for the others to finish…</p>' : `<div class="sd-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}" class="${counts[n] >= 9 ? 'done' : ''}">${n}</button>`).join('')}
          <button data-notes class="${notesMode ? 'on' : ''}">✏️ Notes</button></div>`}
        ${others ? `<div class="sd-others">${others}</div>` : ''}</div>`;
      el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { sel = Number(b.dataset.i); render(); }));
      el.querySelectorAll('[data-n]').forEach((b) => (b.onclick = () => enter(Number(b.dataset.n))));
      el.querySelector('[data-notes]')?.addEventListener('click', () => { notesMode = !notesMode; render(); });
    }
    App.registerGame('sudoku', {
      mount(c, a) { app = a; el = c; sel = -1; window.addEventListener('keydown', onKey); },
      unmount() { window.removeEventListener('keydown', onKey); game = null; },
      tag: (g, id) => { const p = g?.progress?.[id]; return !p || g.phase === 'over' ? '' : p.place ? `#${p.place} ✅` : `${p.pct}%`; },
      update(g) {
        const key = g.puzzle.join('');
        if (key !== puzzleKey) { puzzleKey = key; notes = {}; sel = -1; }
        game = g;
        Object.keys(notes).forEach((i) => { if (g.grid[i]) delete notes[i]; });
        render();
      },
    });
  })();

  // ---------- Mine Battle ----------
  (() => {
    let app, el, flagMode = false;
    App.registerGame('mines', {
      mount(c, a) { app = a; el = c; flagMode = false; },
      highlight: (g) => (g?.phase === 'play' ? [g.turn] : []),
      tag: (g, id) => (g?.phase === 'play' && g.turn === id ? '🎯 their turn' : ''),
      myTurn: (g) => g.phase === 'play' && g.turn === App.pid,
      update(g) {
        if (g.phase === 'over') {
          el.innerHTML = `<div class="mb-wrap">${board(g, false)}</div>` + app.resultsHtml(g.results, '🏆 Mine Battle');
          app.bindResults(el);
          return;
        }
        const mine = g.turn === app.pid;
        const L = g.last;
        const lastTxt = !L ? 'The first dig is always safe (and free)!'
          : L.kind === 'open' ? `⛏️ ${app.pname(L.pid)} opened ${L.n} cell${L.n === 1 ? '' : 's'}${L.pts ? ` (+${L.pts})` : ''}`
            : L.kind === 'boom' ? `💥 ${app.pname(L.pid)} hit a mine (−5)`
              : L.kind === 'flag' ? `🚩 ${app.pname(L.pid)} found a mine (+3) and goes again`
                : L.kind === 'badflag' ? `❌ ${app.pname(L.pid)} flagged a safe cell (−2)` : `⏰ ${app.pname(L.pid)} ran out of time`;
        el.innerHTML = `<div class="mb-wrap">
          <p class="status">${mine ? '<span class="you">Your turn!</span>' : `${app.pname(g.turn)}’s turn`} ${app.timer(g.endsAt)} · 💣 ${g.minesLeft} left</p>
          <p class="muted">${lastTxt}</p>
          ${board(g, mine)}
          <div class="mb-modes"><button data-mode="dig" class="${flagMode ? '' : 'on'}">⛏️ Dig</button><button data-mode="flag" class="${flagMode ? 'on' : ''}">🚩 Flag a mine</button></div>
          <p class="muted mb-help">Dig: +1 per safe cell (max 8). Correct flag: +3 & go again. Wrong flag −2, mine −5.</p></div>`;
        el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { flagMode = b.dataset.mode === 'flag'; this.update(g); }));
        if (!mine) return;
        el.querySelectorAll('.mbc.hid').forEach((b) => {
          let timer = null, long = false;
          b.onpointerdown = () => { long = false; timer = setTimeout(() => { long = true; app.action({ type: 'flag', i: Number(b.dataset.i) }); navigator.vibrate?.(40); }, 450); };
          b.onpointerup = b.onpointerleave = () => clearTimeout(timer);
          b.oncontextmenu = (e) => { e.preventDefault(); if (!long) app.action({ type: 'flag', i: Number(b.dataset.i) }); long = true; };
          b.onclick = () => { if (long) return; app.action({ type: flagMode ? 'flag' : 'open', i: Number(b.dataset.i) }); Sfx.play('card'); };
        });
      },
    });
    function board(g, mine) {
      const cells = g.board.map((c, i) => {
        if (!c) return `<button class="mbc hid ${mine ? 'can' : ''}" data-i="${i}" ${mine ? '' : 'disabled'}></button>`;
        const last = g.last?.i === i ? 'last' : '';
        if (c.boom) return `<span class="mbc boom ${last}">💥</span>`;
        if (c.flag) return `<span class="mbc flag ${last}" title="${App.pname(c.by)}">🚩</span>`;
        if (c.mine) return '<span class="mbc mine">💣</span>';
        return `<span class="mbc open n${c.n} ${last}">${c.n || ''}</span>`;
      }).join('');
      return `<div class="mb-board" style="grid-template-columns:repeat(${g.w},1fr)">${cells}</div>`;
    }
  })();

  // ---------- Kaun Banega Champion ----------
  (() => {
    let app, el;
    const L = ['A', 'B', 'C', 'D'];
    App.registerGame('ladder', {
      mount(c, a) { app = a; el = c; },
      tag: (g, id) => {
        const p = g?.players?.find((x) => x.id === id);
        if (!p || g.phase === 'over') return '';
        if (p.status === 'out') return `❌ ${g.prizes[p.level]}`;
        if (p.status === 'walked') return `🚶 ${g.prizes[p.level]}`;
        if (p.status === 'watch') return '👀';
        return g.phase === 'ask' ? (p.locked ? '🔒 locked' : '🤔') : g.prizes[p.level];
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Kaun Banega Champion'); app.bindResults(el); return; }
        const me = g.me, playing = me.status === 'in';
        const rev = g.phase === 'reveal';
        const opts = g.options.map((o, i) => {
          const hidden = me.hidden.includes(i);
          const cls = [hidden ? 'gone' : '', me.lock === i ? 'locked' : '', rev && i === g.correct ? 'right' : '', rev && me.lock === i && i !== g.correct ? 'wrong' : ''].join(' ');
          const poll = me.poll ? `<em style="width:${me.poll[i]}%"></em><small>${me.poll[i]}%</small>` : '';
          return `<button class="kb-opt ${cls}" data-c="${i}" ${!playing || me.lock !== null || hidden || rev ? 'disabled' : ''}>${poll}<b>${L[i]}:</b> ${hidden ? '' : app.esc(o)}</button>`;
        }).join('');
        const ladder = g.prizes.slice(1).map((p, k) => k + 1).map((lvl) => `<li class="${g.safe.includes(lvl) ? 'safe' : ''} ${lvl === g.n + 1 ? 'now' : ''} ${lvl <= me.level ? 'won' : ''}"><span>${lvl}</span>${g.prizes[lvl]}</li>`).join('');
        const mineMsg = me.status === 'out' ? `❌ You’re out with ${g.prizes[me.level]}` : me.status === 'walked' ? `🚶 You walked away with ${g.prizes[me.level]}`
          : me.status === 'watch' ? '👀 Watching this game' : rev ? (me.lock === g.correct ? `<span class="you">✅ Correct! ${g.prizes[g.n + 1]}</span>` : '') : me.lock !== null ? '🔒 Locked! Waiting for the others…' : 'Pick an answer to lock it in';
        el.innerHTML = `<div class="kb">
          <div class="kb-main">
            <p class="status">Question ${g.n + 1} for <b class="you">${g.prizes[g.n + 1]}</b> ${g.phase === 'ask' ? app.timer(g.endsAt) : ''}</p>
            <div class="kb-q" data-k="${g.n}">${app.esc(g.question)}</div>
            <div class="kb-opts">${opts}</div>
            <p class="status">${mineMsg}</p>
            ${playing && g.phase === 'ask' && me.lock === null ? `<div class="kb-life">
              <button class="btn small" data-l="fifty" ${me.fifty ? '' : 'disabled'}>✂️ 50:50</button>
              <button class="btn small" data-l="poll" ${me.pollUsed ? 'disabled' : ''}>📊 Audience poll</button>
              <button class="btn small ghost" data-walk>🚶 Walk away with ${g.prizes[me.level]}</button></div>` : ''}
          </div>
          <ol class="kb-ladder">${ladder}</ol></div>`;
        const now = el.querySelector('.kb-ladder .now');
        if (now && getComputedStyle(now.parentElement).flexDirection === 'row') now.parentElement.scrollLeft = now.offsetLeft - now.parentElement.clientWidth / 2;
        el.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
          if (confirm(`Lock answer ${L[b.dataset.c]}: “${g.options[b.dataset.c]}”?`)) app.action({ type: 'answer', choice: Number(b.dataset.c) });
        }));
        el.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => app.action({ type: b.dataset.l })));
        el.querySelector('[data-walk]')?.addEventListener('click', () => confirm(`Walk away with ${g.prizes[me.level]}?`) && app.action({ type: 'walk' }));
      },
    });
  })();

  // ---------- Song Guess ----------
  (() => {
    let app, el;
    App.registerGame('songguess', {
      mount(c, a) { app = a; el = c; },
      tag: (g, id) => (g?.solved?.includes(id) && g.phase !== 'over' ? '🎶 got it' : ''),
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Song Guess'); app.bindResults(el); return; }
        const spaced = (t) => app.esc(t).replace(/ /g, '&nbsp;&nbsp;&nbsp;');
        const clue = (icon, label, val) => `<div class="sg-clue ${val ? 'on' : ''}"><span>${icon}</span><div><small>${label}</small>${val ? app.esc(String(val)) : '🔒'}</div></div>`;
        el.innerHTML = `<div class="sg">
          <p class="status">🎵 Song ${g.round}/${g.rounds} ${g.phase === 'guess' ? app.timer(g.endsAt) : ''} ${g.phase === 'guess' && !g.knows ? `· worth <b class="you">${g.points}</b>` : ''}</p>
          <div class="emj-puzzle" data-k="${g.round}">${g.emoji}</div>
          <div class="sg-clues">${clue('🎬', 'Film', g.film)}${clue('📅', 'Year', g.year)}${clue('🎤', 'Singers', g.singers)}</div>
          <div class="ch-title ${g.knows ? 'got' : 'mask'}">${g.knows ? `<small>${g.phase === 'reveal' ? 'The song was' : 'You got it! 🎉'}</small>${app.esc(g.title)}`
            : g.title ? `<small>Type the song name in chat 👇</small>${spaced(g.title)}` : `<small>Type the song name in chat 👇</small>${g.words} word${g.words === 1 ? '' : 's'}`}</div>
          ${g.solved.length ? `<p class="muted" style="text-align:center">🎶 ${g.solved.map((id) => app.pname(id)).join(', ')}</p>` : ''}</div>`;
      },
    });
  })();
})();
