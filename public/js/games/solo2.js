/* Shabd, Jumble, Flags & Capitals, Brain Gym, Word Search, Nonogram, Daily Challenge. */
(() => {
  const W = window.SoloWords, K = window.ArcadeKit;
  const SQ = ['⬛', '🟨', '🟩'];

  // ---------- Shared word-guess board (Shabd + Daily) ----------
  function wordBoard(host, onSubmit) {
    let typed = '', guesses = [], locked = false;
    const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', '⏎ZXCVBNM⌫'];
    function render(msg = '') {
      const best = {};
      guesses.forEach((g) => [...g.word].forEach((ch, i) => { best[ch] = Math.max(best[ch] ?? -1, g.marks[i]); }));
      const rows = Array.from({ length: 6 }, (_, r) => {
        const g = guesses[r];
        const word = g ? g.word : r === guesses.length ? typed : '';
        return `<div class="sb-row ${r === guesses.length && msg ? 'shake' : ''}">${[0, 1, 2, 3, 4].map((i) => `<span class="sb-c ${g ? `m${g.marks[i]}` : word[i] ? 'typed' : ''}" style="${g ? `animation-delay:${i * 90}ms` : ''}">${(word[i] || '').toUpperCase()}</span>`).join('')}</div>`;
      }).join('');
      host.innerHTML = `<div class="sb-grid">${rows}</div><p class="muted sb-msg">${msg}</p>
        <div class="sb-kb">${ROWS.map((r) => `<div>${[...r].map((k) => `<button data-k="${k}" class="${k === '⏎' || k === '⌫' ? 'wide' : ''} ${best[k.toLowerCase()] !== undefined ? `m${best[k.toLowerCase()]}` : ''}">${k === '⏎' ? 'ENTER' : k}</button>`).join('')}</div>`).join('')}</div>`;
      host.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(b.dataset.k); }));
    }
    function press(k) {
      if (locked) return;
      if (k === '⌫' || k === 'Backspace') typed = typed.slice(0, -1);
      else if (k === '⏎' || k === 'Enter') {
        if (typed.length < 5) return render('Type 5 letters');
        const w = typed; typed = '';
        onSubmit(w);
        return;
      } else if (/^[a-zA-Z]$/.test(k) && typed.length < 5) typed += k.toLowerCase();
      render();
    }
    render();
    return {
      press,
      set(list, lock) { guesses = list; locked = !!lock; render(); },
      msg: (m) => render(m),
    };
  }
  const keyHandler = (getBoard) => (e) => {
    if (e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey) return;
    const b = getBoard();
    if (b && (/^[a-zA-Z]$/.test(e.key) || e.key === 'Enter' || e.key === 'Backspace')) { b.press(e.key); e.preventDefault(); }
  };

  // ---------- Shabd ----------
  (() => {
    let app, el, board = null, onKey = null, shown = 0;
    App.registerGame('shabd', {
      mount(c, a) {
        app = a; el = c; shown = 0;
        el.innerHTML = '<div class="sb"><p class="status" data-st></p><div data-board></div><div data-others class="sb-others"></div></div>';
        board = wordBoard(el.querySelector('[data-board]'), (w) => app.action({ type: 'guess', word: w }));
        onKey = keyHandler(() => board);
        window.addEventListener('keydown', onKey);
      },
      unmount() { window.removeEventListener('keydown', onKey); board = null; },
      tag: (g, id) => { const o = g?.others?.find((x) => x.id === id); return !o || g.phase === 'over' ? '' : o.solved ? `🟩 ${o.marks.length}/6` : `${o.marks.length}/6`; },
      update(g) {
        if (g.phase === 'over') {
          el.innerHTML = `<p class="sb-answer">The word was <b>${g.answer.toUpperCase()}</b></p>${app.resultsHtml(g.results, '🏆 Shabd')}`;
          app.bindResults(el);
          board = null;
          return;
        }
        const me = g.mine;
        if (me && me.guesses.length !== shown) { shown = me.guesses.length; Sfx.play(me.solved ? 'win' : 'card'); }
        board?.set(me?.guesses || [], me?.done);
        el.querySelector('[data-st]').innerHTML = `🔤 ${g.lang === 'hi' ? 'Hinglish' : 'English'} · ${me?.solved ? `<span class="you">Solved in ${me.guesses.length}! 🎉</span>` : me?.done ? '😅 Out of tries' : `Guess ${(me?.guesses.length || 0) + 1}/6`} ${app.timer(g.endsAt)}`;
        el.querySelector('[data-others]').innerHTML = g.others.map((o) => `<div class="sb-mini"><small>${app.pname(o.id)}</small>${o.marks.map((m) => `<div>${m.map((x) => SQ[x]).join('')}</div>`).join('') || '<div class="muted">…</div>'}</div>`).join('');
      },
    });
  })();

  // ---------- Quick-round helpers ----------
  const qHead = (app, g, label) => `<p class="status">${label} · ${g.round}/${g.rounds} ${g.phase === 'ask' ? app.timer(g.endsAt) : ''}</p>`;
  const qResult = (app, g) => (g.phase !== 'reveal' ? '' : `<p class="status">${g.mine ? (g.mine.ok ? `<span class="you">Correct! +${g.gains[app.pid]}</span>` : '❌ Wrong') : '⏰ Too slow'} · ${g.order?.length ? `⚡ ${app.pname(g.order[0])}` : 'Nobody got it'}</p>`);
  const qTag = (g, id) => (!g || g.phase === 'over' ? '' : g.phase === 'ask' ? (g.answered.includes(id) ? '✅' : '') : g.gains?.[id] ? `${g.gains[id] > 0 ? '+' : ''}${g.gains[id]}` : '');
  function typeForm(app, el, g, ph = 'Type your answer') {
    if (g.phase !== 'ask' || g.mine) return g.phase === 'ask' ? `<p class="status">${g.mine.ok ? '✅ Correct! Waiting…' : '❌ Wrong, wait for the next one'}</p>` : '';
    return `<form class="row-input" data-form><input data-ans autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${ph}" /><button class="btn primary">Go</button></form>`;
  }
  function bindType(app, el) {
    const f = el.querySelector('[data-form]');
    if (!f) return;
    const inp = f.querySelector('[data-ans]');
    if (!App.touch) inp.focus();
    f.onsubmit = (e) => { e.preventDefault(); if (inp.value.trim()) app.action({ type: 'answer', value: inp.value }); };
  }
  const opts = (g, list, render) => list.map((o) => `<button class="qz-opt ${g.mine?.value === o ? 'on' : ''} ${g.phase === 'reveal' && (g.answer?.a ?? g.answer) === o ? 'right' : ''}" data-v="${App.esc(o)}" ${g.mine || g.phase !== 'ask' ? 'disabled' : ''}>${render ? render(o) : App.esc(o)}</button>`).join('');
  const bindOpts = (app, el) => el.querySelectorAll('.qz-opt:not(:disabled)').forEach((b) => (b.onclick = () => app.action({ type: 'answer', value: b.dataset.v })));
  // Typing games: keep the input (and what's typed) across others' updates.
  function stableType(el, key, html) {
    const inp = el.querySelector('[data-ans]');
    const draft = inp?.value, focused = document.activeElement === inp;
    if (el.dataset.key === key && inp) { const dyn = el.querySelector('[data-dyn]'); if (dyn) dyn.innerHTML = html.dyn; return false; }
    el.dataset.key = key;
    el.innerHTML = html.full;
    const n = el.querySelector('[data-ans]');
    if (n && draft && key.endsWith('ask')) { n.value = draft; if (focused) n.focus(); }
    return true;
  }

  // ---------- Jumble ----------
  (() => {
    let app, el;
    App.registerGame('jumble', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') { el.dataset.key = ''; el.innerHTML = app.resultsHtml(g.results, '🏆 Jumble'); app.bindResults(el); return; }
        const p = g.pub;
        const tiles = [...p.scrambled].map((ch, i) => `<span class="jb-t" style="animation-delay:${i * 40}ms">${ch}</span>`).join('');
        const key = `${g.round}${g.phase}${g.mine ? 'm' : ''}${g.phase === 'ask' && !g.mine ? 'ask' : ''}`;
        const fresh = stableType(el, key, {
          full: `<div class="qz">${qHead(app, g, `🔤 ${app.esc(p.cat)}`)}<div class="jb">${tiles}</div>
            ${g.phase === 'reveal' ? `<p class="jb-ans">${app.esc(String(g.answer).toUpperCase())}</p>` : `<p class="muted">${p.len} letters</p>`}
            ${typeForm(app, el, g)}<div data-dyn>${qResult(app, g)}</div></div>`,
          dyn: qResult(app, g),
        });
        if (fresh) bindType(app, el);
      },
    });
  })();

  // ---------- Flags & Capitals ----------
  (() => {
    let app, el;
    App.registerGame('flags', {
      mount(c, a) { app = a; el = c; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Flags & Capitals'); app.bindResults(el); return; }
        const p = g.pub;
        el.innerHTML = `<div class="qz">${qHead(app, g, `🌍 ${app.esc(p.prompt)}`)}
          <div class="fl-q ${p.kind}" data-k="${g.round}">${app.esc(p.q)}</div>
          <div class="qz-opts">${opts(g, p.options)}</div>${qResult(app, g)}</div>`;
        bindOpts(app, el);
      },
    });
  })();

  // ---------- Brain Gym ----------
  (() => {
    let app, el;
    const LABEL = { math: '🧮 Quick maths', colour: '🎨 Tap the INK colour', odd: '🔍 Find the odd one', highlow: '⬆️ Which is bigger?', jumble: '🔤 Unscramble', flag: '🌍 Whose flag?' };
    App.registerGame('braingym', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: qTag,
      update(g) {
        if (g.phase === 'over') { el.dataset.key = ''; el.innerHTML = app.resultsHtml(g.results, '🏆 Brain Gym'); app.bindResults(el); return; }
        const p = g.pub, rev = g.phase === 'reveal', ans = g.answer?.a;
        const head = qHead(app, g, LABEL[p.kind]);
        if (p.kind === 'math' || p.kind === 'jumble') {
          const key = `${g.round}${g.phase}${g.mine ? 'm' : ''}${g.phase === 'ask' && !g.mine ? 'ask' : ''}`;
          const body = p.kind === 'math'
            ? `<div class="ms-q">${app.esc(p.text)} = ${rev ? `<span class="you">${ans}</span>` : '?'}</div>`
            : `<div class="jb">${[...p.scrambled].map((ch) => `<span class="jb-t">${ch}</span>`).join('')}</div><p class="muted">${app.esc(p.cat)}${rev ? ` · <b class="you">${app.esc(String(ans).toUpperCase())}</b>` : ''}</p>`;
          if (stableType(el, key, { full: `<div class="qz">${head}${body}${typeForm(app, el, g, p.kind === 'math' ? 'Answer' : 'Word')}<div data-dyn>${qResult(app, g)}</div></div>`, dyn: qResult(app, g) })) {
            const inp = el.querySelector('[data-ans]');
            if (inp && p.kind === 'math') inp.setAttribute('inputmode', 'numeric');
            bindType(app, el);
          }
          return;
        }
        el.dataset.key = '';
        let body = '';
        if (p.kind === 'colour') {
          body = `<div class="ct-word" style="color:${p.ink}">${p.word}</div><div class="ct-opts">${p.options.map((o) => `<button class="ct-opt qz-opt ${g.mine?.value === o.name ? 'on' : ''} ${rev && ans === o.name ? 'right' : ''}" data-v="${o.name}" ${g.mine || rev ? 'disabled' : ''}><i style="background:${o.hex}"></i>${o.name}</button>`).join('')}</div>`;
        } else if (p.kind === 'odd') {
          body = `<div class="oe-grid" style="grid-template-columns:repeat(${p.size},1fr)">${p.cells.map((e, i) => `<button class="oe-c qz-opt ${rev && i === ans ? 'right' : ''} ${g.mine?.value === i && !g.mine.ok ? 'wrong' : ''}" data-v="${i}" data-num ${g.mine || rev ? 'disabled' : ''}>${e}</button>`).join('')}</div>`;
        } else if (p.kind === 'highlow') {
          const card = (k) => `<button class="hl-card ${k} qz-opt ${g.mine?.value === k ? 'on' : ''} ${rev && ans === k ? 'right' : ''} ${rev && ans !== k ? 'dim' : ''}" data-v="${k}" ${g.mine || rev ? 'disabled' : ''}><b>${app.esc(k === 'a' ? p.a : p.b)}</b>${rev && p.reveal ? `<span class="hl-val">${Number(p.reveal[k === 'a' ? p.a : p.b]).toLocaleString('en-IN')} ${app.esc(p.unit)}</span>` : ''}</button>`;
          body = `<p class="hl-cat">${app.esc(p.cat)}</p><div class="hl-cards">${card('a')}<span class="hl-vs">VS</span>${card('b')}</div>`;
        } else {
          body = `<div class="fl-q flag">${app.esc(p.q)}</div><div class="qz-opts">${opts(g, p.options)}</div>`;
        }
        el.innerHTML = `<div class="qz">${head}${body}${qResult(app, g)}</div>`;
        el.querySelectorAll('.qz-opt:not(:disabled)').forEach((b) => (b.onclick = () => app.action({ type: 'answer', value: b.hasAttribute('data-num') ? Number(b.dataset.v) : b.dataset.v })));
      },
    });
  })();

  // ---------- Word Search (score attack) ----------
  let wsFound = 0;
  K.register('wordsearch', 'Word Search', {
    current: () => wsFound,
    setup(area, api) {
      const themes = Object.keys(W.SEARCH);
      const theme = themes[Math.floor(api.rng() * themes.length)];
      const words = W.SEARCH[theme].slice().sort(() => api.rng() - 0.5).slice(0, 8);
      const N = 11;
      const grid = Array(N * N).fill(null);
      const DIRS = [[1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [1, -1], [-1, -1], [-1, 1]];
      const placed = [];
      for (const word of words) {
        for (let t = 0; t < 300; t++) {
          const [dx, dy] = DIRS[Math.floor(api.rng() * (t < 150 ? 3 : 8))];
          const x0 = Math.floor(api.rng() * N), y0 = Math.floor(api.rng() * N);
          const cells = [...word].map((_, i) => [x0 + dx * i, y0 + dy * i]);
          if (!cells.every(([x, y]) => x >= 0 && y >= 0 && x < N && y < N && (!grid[y * N + x] || grid[y * N + x] === word[cells.findIndex((c) => c[0] === x && c[1] === y)]))) continue;
          cells.forEach(([x, y], i) => { grid[y * N + x] = word[i]; });
          placed.push({ word, cells: cells.map(([x, y]) => y * N + x) });
          break;
        }
      }
      const ABC = 'ABCDEFGHIJKLMNOPRSTUVWY';
      for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = ABC[Math.floor(api.rng() * ABC.length)];
      const found = new Set(), foundCells = new Set();
      let start = Date.now(), sel = null, hover = null, done = false;
      wsFound = 0;
      const line = (a, b) => {
        const ax = a % N, ay = Math.floor(a / N), bx = b % N, by = Math.floor(b / N);
        const dx = Math.sign(bx - ax), dy = Math.sign(by - ay), len = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
        if (!(ax === bx || ay === by || Math.abs(bx - ax) === Math.abs(by - ay))) return [a];
        return Array.from({ length: len + 1 }, (_, i) => (ay + dy * i) * N + ax + dx * i);
      };
      function draw() {
        const path = sel !== null && hover !== null ? new Set(line(sel, hover)) : new Set(sel !== null ? [sel] : []);
        area.innerHTML = `<p class="status">🔎 ${theme} · ${found.size}/${placed.length} found</p>
          <div class="ws" style="grid-template-columns:repeat(${N},1fr)">${grid.map((ch, i) => `<span class="ws-c ${foundCells.has(i) ? 'f' : ''} ${path.has(i) ? 'sel' : ''}" data-i="${i}">${ch}</span>`).join('')}</div>
          <div class="ws-words">${placed.map((p) => `<span class="${found.has(p.word) ? 'got' : ''}">${p.word}</span>`).join('')}</div>
          <p class="muted ar-help">Drag across a word (or tap its first and last letters).</p>`;
      }
      const cellAt = (e) => { const t = document.elementFromPoint(e.clientX, e.clientY); return t?.dataset?.i !== undefined && t.classList.contains('ws-c') ? Number(t.dataset.i) : null; };
      function finish(a, b) {
        const cells = line(a, b);
        const str = cells.map((i) => grid[i]).join('');
        const hit = placed.find((p) => !found.has(p.word) && (p.word === str || p.word === [...str].reverse().join('')) && p.cells.length === cells.length);
        if (hit) {
          found.add(hit.word); hit.cells.forEach((i) => foundCells.add(i));
          wsFound = found.size * 100; api.score(wsFound); Sfx.play('good');
          if (found.size === placed.length) {
            done = true;
            const secs = Math.round((Date.now() - start) / 1000);
            const pts = found.size * 100 + Math.max(0, 600 - secs * 2);
            draw(); api.score(pts); api.over(pts, `${found.size} words · ${secs}s`);
            return;
          }
        }
        draw();
      }
      let downAt = null;
      area.addEventListener('pointerdown', (e) => { if (done) return; const i = cellAt(e); if (i === null) return; e.preventDefault(); if (sel !== null && sel !== i) { const a = sel; sel = null; hover = null; finish(a, i); return; } sel = i; hover = i; downAt = i; draw(); });
      area.addEventListener('pointermove', (e) => { if (sel === null || downAt === null) return; const i = cellAt(e); if (i !== null && i !== hover) { hover = i; draw(); } });
      area.addEventListener('pointerup', (e) => { if (downAt === null) return; const i = cellAt(e); downAt = null; if (i !== null && i !== sel) { const a = sel; sel = null; hover = null; finish(a, i); } });
      area.style.touchAction = 'none';
      draw();
      api.quitScore = () => found.size * 100;
    },
    quit: (api) => api.over(wsFound, `${wsFound / 100} words`),
  });

  // ---------- Nonogram (score attack) ----------
  const PICS = {
    'a heart ❤️': ['..##..##..', '.########.', '##########', '##########', '##########', '.########.', '..######..', '...####...', '....##....', '..........'],
    'a tree 🌲': ['....##....', '...####...', '..######..', '.########.', '..######..', '.########.', '##########', '....##....', '....##....', '...####...'],
    'a smiley 🙂': ['..######..', '.#......#.', '#..#..#..#', '#..#..#..#', '#........#', '#.#....#.#', '#..####..#', '.#......#.', '..######..', '..........'],
    'a cup of chai ☕': ['.#.#.#....', '#.#.#.....', '..........', '#######...', '########..', '#######.#.', '########..', '#######...', '.#####....', '##########'],
    'a fish 🐟': ['..........', '..........', '...####...', '.#######.#', '##.#######', '##########', '.#######.#', '...####...', '..........', '..........'],
    'an umbrella ☂️': ['....##....', '..######..', '.########.', '##########', '#.#.##.#.#', '....##....', '....##....', '....##....', '..#.##....', '...##.....'],
    'a house 🏠': ['....##....', '...####...', '..######..', '.########.', '##########', '.########.', '.##.##.##.', '.##.##.##.', '.########.', '.########.'],
  };
  K.register('nonogram', 'Nonogram', {
    quit: (api) => api.over(0, 'gave up'),
    setup(area, api) {
      const n = Number(api.variant) || 10;
      let sol, name;
      if (n === 10) { const keys = Object.keys(PICS); name = keys[Math.floor(api.rng() * keys.length)]; sol = PICS[name].join('').split('').map((c) => c === '#'); }
      else { name = 'a random pattern'; sol = Array.from({ length: n * n }, () => api.rng() < 0.6); }
      const clue = (cells) => { const out = []; let run = 0; cells.forEach((v) => { if (v) run++; else if (run) { out.push(run); run = 0; } }); if (run) out.push(run); return out.length ? out : [0]; };
      const rowsOf = (g) => Array.from({ length: n }, (_, r) => g.slice(r * n, r * n + n));
      const colsOf = (g) => Array.from({ length: n }, (_, c) => Array.from({ length: n }, (_, r) => g[r * n + c]));
      const rowClues = rowsOf(sol).map(clue), colClues = colsOf(sol).map(clue);
      const cells = Array(n * n).fill(0); // 0 empty, 1 filled, 2 crossed
      let mode = 1, start = 0, done = false, painting = null;
      const filled = () => cells.map((v) => v === 1);
      const solved = () => { const f = filled(); return rowsOf(f).every((r, i) => clue(r).join() === rowClues[i].join()) && colsOf(f).every((c, i) => clue(c).join() === colClues[i].join()); };
      function draw() {
        const f = filled();
        const rowOk = rowsOf(f).map((r, i) => clue(r).join() === rowClues[i].join());
        const colOk = colsOf(f).map((c, i) => clue(c).join() === colClues[i].join());
        area.innerHTML = `<div class="ng" style="--n:${n}">
          <div></div><div class="ng-cols">${colClues.map((c, i) => `<div class="${colOk[i] ? 'ok' : ''}">${c.map((x) => `<span>${x}</span>`).join('')}</div>`).join('')}</div>
          <div class="ng-rows">${rowClues.map((c, i) => `<div class="${rowOk[i] ? 'ok' : ''}">${c.join(' ')}</div>`).join('')}</div>
          <div class="ng-grid">${cells.map((v, i) => `<span class="ng-c v${v} ${i % n === 4 && n === 10 ? 'br' : ''} ${Math.floor(i / n) === 4 && n === 10 ? 'bb' : ''}" data-i="${i}">${v === 2 ? '×' : ''}</span>`).join('')}</div></div>
          ${done ? `<p class="status you">🎉 It’s ${name}!</p>` : `<div class="mb-modes"><button data-mode="1" class="${mode === 1 ? 'on' : ''}">⬛ Fill</button><button data-mode="2" class="${mode === 2 ? 'on' : ''}">✖️ Cross</button></div>
          <p class="muted ar-help">Numbers show runs of filled squares in each row and column, in order. Drag to paint several.</p>`}`;
        area.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { mode = Number(b.dataset.mode); draw(); }));
      }
      const cellAt = (e) => { const t = document.elementFromPoint(e.clientX, e.clientY); return t?.classList?.contains('ng-c') ? Number(t.dataset.i) : null; };
      const paint = (i) => { if (i === null || done) return; if (painting === null) painting = cells[i] === mode ? 0 : mode; cells[i] = painting; };
      area.addEventListener('pointerdown', (e) => { const i = cellAt(e); if (i === null || done) return; e.preventDefault(); if (!start) start = Date.now(); painting = null; paint(i); draw(); });
      area.addEventListener('pointermove', (e) => { if (painting === null) return; const i = cellAt(e); if (i !== null && cells[i] !== painting) { paint(i); draw(); } });
      const up = () => {
        if (painting === null) return;
        painting = null;
        if (!done && solved()) {
          done = true;
          const secs = Math.round((Date.now() - start) / 1000);
          const pts = Math.max(100, (n === 10 ? 2500 : 700) - secs * 3);
          cells.forEach((v, i) => { if (v === 2) cells[i] = 0; });
          draw(); api.score(pts); api.over(pts, `${secs}s`);
        }
      };
      window.addEventListener('pointerup', up);
      area.style.touchAction = 'none';
      draw();
      return () => window.removeEventListener('pointerup', up);
    },
  });

  // ---------- Daily Challenge ----------
  K.register('daily', 'Daily Challenge', {
    quit: (api) => api.over(api.dailyScore?.() || 0, 'stopped early'),
    setup(area, api) {
      const day = W.dayNumber();
      const rnd = K.rng(day * 7919 + 13);
      const list = W.SHABD_EN;
      const word = list[(day * 7919) % list.length];
      const jumbles = Array.from({ length: 5 }, () => { const cats = Object.keys(W.JUMBLE); const c = cats[Math.floor(rnd() * cats.length)]; const wd = W.JUMBLE[c][Math.floor(rnd() * W.JUMBLE[c].length)]; return { c, wd, s: W.scramble(wd, rnd).toUpperCase() }; });
      const sums = Array.from({ length: 10 }, (_, i) => { const a = 3 + Math.floor(rnd() * (8 + i * 2)), b = 2 + Math.floor(rnd() * 9), op = i % 3; return op === 0 ? [`${a} + ${b * 3}`, a + b * 3] : op === 1 ? [`${a * 2} − ${b}`, a * 2 - b] : [`${a} × ${b}`, a * b]; });
      const res = { shabd: null, shabdTries: [], jumble: 0, mathOk: 0, mathSecs: 0 };
      let stage = 0, jIdx = 0, mIdx = 0, mStart = 0, kb = null, onKey = null;
      const total = () => (res.shabd ? (7 - res.shabd) * 100 : 0) + res.jumble * 60 + res.mathOk * 15 + (res.mathOk === 10 ? Math.max(0, 120 - res.mathSecs) : 0);
      api.dailyScore = total;
      const stored = (() => { try { return JSON.parse(localStorage.getItem('gwf-daily') || '{}'); } catch { return {}; } })();
      const playedToday = stored.day === day;
      const head = (t) => `<p class="status">🗓️ Daily #${day - 20000} · ${t}</p>`;
      function stageShabd() {
        area.innerHTML = `${head('1/3 · 🔤 Today’s word')}<div data-b></div>`;
        const tries = [];
        kb = wordBoard(area.querySelector('[data-b]'), (w) => {
          tries.push({ word: w, marks: W.score(w, word) });
          const won = w === word;
          kb.set(tries, won || tries.length >= 6);
          if (won || tries.length >= 6) {
            res.shabd = won ? tries.length : null; res.shabdTries = tries.map((t) => t.marks);
            api.score(total());
            Sfx.play(won ? 'win' : 'bad');
            kb.msg(won ? `🎉 Got it in ${tries.length}!` : `The word was ${word.toUpperCase()}`);
            setTimeout(() => { kb = null; stage = 1; stageJumble(); }, 1600);
          }
        });
        onKey = keyHandler(() => kb);
        window.addEventListener('keydown', onKey);
      }
      function stageJumble() {
        const j = jumbles[jIdx];
        area.innerHTML = `${head(`2/3 · 🧩 Jumble ${jIdx + 1}/5`)}<div class="jb">${[...j.s].map((ch) => `<span class="jb-t">${ch}</span>`).join('')}</div>
          <p class="muted">${j.c} · ${j.wd.length} letters</p><form class="row-input" data-f><input data-a autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Unscramble" /><button class="btn primary">Go</button></form>
          <button class="btn small ghost" data-skip>Skip ⏭</button><p class="muted" data-m></p>`;
        const inp = area.querySelector('[data-a]');
        if (!App.touch) inp.focus();
        const next = () => { jIdx++; if (jIdx >= 5) { stage = 2; stageMath(); } else stageJumble(); };
        area.querySelector('[data-f]').onsubmit = (e) => {
          e.preventDefault();
          if (inp.value.trim().toLowerCase().replace(/\s/g, '') === j.wd) { res.jumble++; api.score(total()); Sfx.play('good'); next(); }
          else { area.querySelector('[data-m]').textContent = '❌ Not quite, try again (or skip)'; inp.select(); }
        };
        area.querySelector('[data-skip]').onclick = () => { area.querySelector('[data-m]').textContent = `It was ${j.wd.toUpperCase()}`; setTimeout(next, 900); };
      }
      function stageMath() {
        if (!mStart) mStart = Date.now();
        const [q, a] = sums[mIdx];
        area.innerHTML = `${head(`3/3 · 🧮 Speed maths ${mIdx + 1}/10`)}<div class="ms-q">${q} = ?</div>
          <form class="row-input" data-f><input data-a inputmode="numeric" autocomplete="off" placeholder="Answer" /><button class="btn primary">Go</button></form><p class="muted">⏱️ Fast and right = bonus</p>`;
        const inp = area.querySelector('[data-a]');
        inp.focus();
        area.querySelector('[data-f]').onsubmit = (e) => {
          e.preventDefault();
          if (Number(inp.value.trim()) === a) { res.mathOk++; Sfx.play('pop'); } else Sfx.play('bad');
          mIdx++;
          api.score(total());
          if (mIdx < 10) return stageMath();
          res.mathSecs = Math.round((Date.now() - mStart) / 1000);
          finish();
        };
      }
      function shareText() {
        return `🎲 Games with Friends · Daily #${day - 20000}\n🔤 Shabd ${res.shabd ? `${res.shabd}/6` : 'X/6'}\n${res.shabdTries.map((m) => m.map((x) => SQ[x]).join('')).join('\n')}\n🧩 Jumble ${res.jumble}/5 · 🧮 Maths ${res.mathOk}/10 in ${res.mathSecs}s\n⭐ ${total()} points`;
      }
      function finish() {
        const pts = total();
        let streak = 1;
        if (!playedToday) {
          streak = stored.day === day - 1 ? (stored.streak || 0) + 1 : 1;
          try { localStorage.setItem('gwf-daily', JSON.stringify({ day, streak, pts, text: shareText() })); } catch { /* storage blocked */ }
        } else streak = stored.streak || 1;
        area.innerHTML = `${head('done!')}<pre class="dy-card">${App.esc(shareText())}</pre>
          <p class="status">🔥 Streak: <b class="you">${streak} day${streak === 1 ? '' : 's'}</b>${playedToday ? ' · (replay: streak unchanged)' : ''}</p>
          <div class="bb-row"><button class="btn primary" data-share>📤 Share result</button></div><p class="muted ar-help">Come back tomorrow for a new challenge! Everyone gets the same puzzles each day.</p>`;
        area.querySelector('[data-share]').onclick = async () => {
          const text = shareText();
          try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); App.toast?.('Copied! Paste it in WhatsApp 📋'); } } catch { /* cancelled */ }
        };
        api.over(pts, `⭐ ${pts}`);
      }
      if (playedToday) {
        area.innerHTML = `${head('already played today ✅')}<pre class="dy-card">${App.esc(stored.text || '')}</pre><p class="status">🔥 Streak: <b class="you">${stored.streak || 1}</b></p>
          <div class="bb-row"><button class="btn" data-again>Play again for fun</button></div>`;
        area.querySelector('[data-again]').onclick = () => stageShabd();
      } else stageShabd();
      return () => { if (onKey) window.removeEventListener('keydown', onKey); };
    },
  });
})();
