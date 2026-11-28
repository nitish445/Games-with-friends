/* Scribble: canvas drawing + guessing (guesses go through the chat box). */
(() => {
  const W = 800, H = 600;
  const COLORS = ['#000000', '#ffffff', '#7f7f7f', '#c1c1c1', '#ef130b', '#ff7100', '#ffe400', '#00cc00', '#00b2ff', '#231fd3', '#a300ba', '#d37caa', '#a0522d', '#00ffa2'];
  const SIZES = [3, 7, 14, 26];

  let app, root, canvas, ctx, overlay, tools, ro;
  let ops = [];
  let game = null;
  let turnId = null;
  let color = '#000000', size = 7, tool = 'brush';
  let drawing = false, last = null, strokeId = 0;

  const canDraw = () => game && game.phase === 'drawing' && game.drawer === app.pid;

  function drawOp(op) {
    if (op.type === 'seg') {
      ctx.strokeStyle = op.c;
      ctx.lineWidth = op.s;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(op.x0 * W, op.y0 * H);
      ctx.lineTo(op.x1 * W, op.y1 * H);
      ctx.stroke();
    } else if (op.type === 'fill') {
      floodFill(Math.floor(op.x * W), Math.floor(op.y * H), op.c);
    }
  }

  function redraw() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ops.forEach(drawOp);
  }

  function floodFill(x, y, hex) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const fill = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const at = (y * W + x) * 4;
    const target = [d[at], d[at + 1], d[at + 2]];
    if (target.every((v, i) => Math.abs(v - fill[i]) < 4)) return;
    const tol = 60;
    const match = (i) => Math.abs(d[i] - target[0]) + Math.abs(d[i + 1] - target[1]) + Math.abs(d[i + 2] - target[2]) <= tol;
    const seen = new Uint8Array(W * H);
    const stack = [[x, y]];
    while (stack.length) {
      const [px, py] = stack.pop();
      let lx = px;
      while (lx >= 0 && !seen[py * W + lx] && match((py * W + lx) * 4)) lx--;
      lx++;
      let up = false, down = false;
      for (let cx = lx; cx < W; cx++) {
        const p = py * W + cx;
        if (seen[p] || !match(p * 4)) break;
        seen[p] = 1;
        d[p * 4] = fill[0]; d[p * 4 + 1] = fill[1]; d[p * 4 + 2] = fill[2]; d[p * 4 + 3] = 255;
        if (py > 0) { const m = !seen[p - W] && match((p - W) * 4); if (m && !up) stack.push([cx, py - 1]); up = m; }
        if (py < H - 1) { const m = !seen[p + W] && match((p + W) * 4); if (m && !down) stack.push([cx, py + 1]); down = m; }
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function point(e) {
    const r = canvas.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }

  function emit(op) {
    ops.push(op);
    drawOp(op);
    app.action(op);
  }

  function onDown(e) {
    if (!canDraw()) return;
    e.preventDefault();
    const p = point(e);
    strokeId = Date.now() * 10 + Math.floor(Math.random() * 10);
    if (tool === 'fill') return emit({ type: 'fill', x: p.x, y: p.y, c: color, id: strokeId });
    drawing = true;
    last = p;
    canvas.setPointerCapture?.(e.pointerId);
    emit({ type: 'seg', x0: p.x, y0: p.y, x1: p.x, y1: p.y, c: tool === 'eraser' ? '#ffffff' : color, s: size, id: strokeId });
  }
  function onMove(e) {
    if (!drawing || !canDraw()) return;
    const p = point(e);
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.002) return;
    emit({ type: 'seg', x0: last.x, y0: last.y, x1: p.x, y1: p.y, c: tool === 'eraser' ? '#ffffff' : color, s: size, id: strokeId });
    last = p;
  }
  function onUp() { drawing = false; }

  // Keep the canvas at 4:3 and as large as the space allows.
  function fit() {
    const wrap = canvas.parentElement;
    const w = wrap.clientWidth, h = wrap.clientHeight || w * 0.75;
    const scale = Math.min(w / W, h / H);
    canvas.style.width = `${Math.floor(W * scale)}px`;
    canvas.style.height = `${Math.floor(H * scale)}px`;
    overlay.style.width = canvas.style.width;
    overlay.style.height = canvas.style.height;
  }

  function renderTools() {
    // Two groups: a colour strip (swipeable on phones) and sizes + tool buttons.
    tools.innerHTML = `
      <div class="sc-colors">${COLORS.map((c) => `<button class="swatch ${c === color && tool !== 'eraser' ? 'on' : ''}" data-color="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>
      <div class="sc-actions">
        ${SIZES.map((s) => `<button class="size ${s === size ? 'on' : ''}" data-size="${s}" title="Brush size"><i style="width:${Math.min(24, s)}px;height:${Math.min(24, s)}px"></i></button>`).join('')}
        <button class="size size-cycle on" data-cycle title="Brush size (tap to change)"><i style="width:${Math.min(24, size)}px;height:${Math.min(24, size)}px"></i></button>
        <button class="btn small tool ${tool === 'brush' ? 'on' : ''}" data-tool="brush" title="Brush">🖌️</button>
        <button class="btn small tool ${tool === 'fill' ? 'on' : ''}" data-tool="fill" title="Fill bucket">🪣</button>
        <button class="btn small tool ${tool === 'eraser' ? 'on' : ''}" data-tool="eraser" title="Eraser">🧽</button>
        <button class="btn small tool" data-undo title="Undo">↶<span class="long-label"> Undo</span></button>
        <button class="btn small tool" data-clear title="Clear canvas">🗑️<span class="long-label"> Clear</span></button>
      </div>`;
  }

  function onToolClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.color) { color = b.dataset.color; if (tool === 'eraser') tool = 'brush'; }
    if (b.dataset.size) size = Number(b.dataset.size);
    if ('cycle' in b.dataset) size = SIZES[(SIZES.indexOf(size) + 1) % SIZES.length];
    if (b.dataset.tool) tool = b.dataset.tool;
    if ('undo' in b.dataset) app.action({ type: 'undo' });
    if ('clear' in b.dataset) app.action({ type: 'clear' });
    renderTools();
  }

  function onKey(e) {
    if (canDraw() && (e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); app.action({ type: 'undo' }); }
  }

  const spaced = (w) => [...w].map((c) => (c === ' ' ? '  ' : c)).join(' ');

  App.registerGame('scribble', {
    mount(el, a) {
      app = a;
      el.innerHTML = `<div class="scribble"><div data-teams></div>
        <div class="sc-top"><span class="pill" data-round></span><div class="sc-word" data-word></div><span data-timer></span></div>
        <div class="sc-canvas-wrap"><canvas width="${W}" height="${H}"></canvas><div class="sc-overlay hidden"></div></div>
        <div class="sc-tools hidden"></div>
      </div>`;
      root = el.querySelector('.scribble');
      canvas = el.querySelector('canvas');
      ctx = canvas.getContext('2d', { willReadFrequently: true });
      overlay = el.querySelector('.sc-overlay');
      tools = el.querySelector('.sc-tools');
      renderTools();
      tools.addEventListener('click', onToolClick);
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('keydown', onKey);
      ro = new ResizeObserver(fit);
      ro.observe(canvas.parentElement);
      ops = [];
      turnId = null;
      redraw();
      app.action({ type: 'sync' });
    },

    unmount() {
      ro?.disconnect();
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      game = null;
    },

    onDraw(op) {
      if (op.type === 'sync') { ops = op.strokes; redraw(); return; }
      ops.push(op);
      drawOp(op);
    },

    highlight: (g) => (g?.drawer ? [g.drawer] : []),
    tag(g, id) {
      if (!g || g.phase === 'over') return '';
      if (id === g.drawer) return '✏️ drawing';
      if (g.guessed.includes(id)) return '✅ guessed';
      if (g.teams && g.drawer) return g.teams[id] === g.teams[g.drawer] ? '🎯 guessing' : '🥷 can steal';
      return '';
    },

    update(g) {
      game = g;
      if (g.turnId !== turnId) {
        if (turnId !== null) { ops = []; redraw(); }
        turnId = g.turnId;
      }
      const me = app.pid;
      const drawerName = app.pname(g.drawer);
      root.querySelector('[data-teams]').innerHTML = g.teams ? app.teamBar(g.teams, g.teamScores) : '';
      root.querySelector('[data-round]').textContent = `Round ${g.round}/${g.rounds}`;
      root.querySelector('[data-timer]').innerHTML = ['choosing', 'drawing', 'reveal'].includes(g.phase) ? app.timer(g.endsAt) : '';

      const wordEl = root.querySelector('[data-word]');
      if (g.phase === 'drawing') {
        const letters = g.word.replace(/[^a-z0-9_]/gi, '').length;
        wordEl.innerHTML = g.drawer === me
          ? `<small>Draw this:</small>${app.esc(g.word)}`
          : g.knows
            ? `<small>You got it! 🎉</small>${app.esc(g.word)}`
            : `<small>${g.teams && g.teams[me] !== g.teams[g.drawer] ? '🥷 Steal it for half points' : 'Guess the word'} · ${letters} letters</small>${app.esc(spaced(g.word))}`;
      } else if (g.phase === 'choosing') {
        wordEl.innerHTML = `<small>${g.drawer === me ? 'Your turn!' : `${drawerName} is choosing`}</small>…`;
      } else if (g.phase === 'reveal') {
        wordEl.innerHTML = `<small>The word was</small>${app.esc(g.word || '—')}`;
      } else {
        wordEl.innerHTML = '';
      }

      tools.classList.toggle('hidden', !canDraw());
      canvas.classList.toggle('can-draw', canDraw());

      let html = '';
      if (g.phase === 'choosing' && g.choices) {
        html = `<div><h3>Pick a word to draw</h3><div class="sc-choices">${g.choices.map((w, i) => `<button class="btn primary" data-choose="${i}">${app.esc(w)}</button>`).join('')}</div></div>`;
      } else if (g.phase === 'choosing') {
        html = `<div><h3>${drawerName} is choosing a word…</h3><p class="muted">Get ready to guess!</p></div>`;
      } else if (g.phase === 'reveal') {
        const who = g.guessed.map((id) => app.pname(id)).join(', ');
        html = `<div><h3>The word was “${app.esc(g.word || '—')}”</h3><p class="muted">${who ? `Guessed by ${who}` : 'Nobody guessed it 😅'}</p></div>`;
      } else if (g.phase === 'over') {
        html = app.resultsHtml(g.results, '🏆 Final scores');
      }
      overlay.classList.toggle('hidden', !html);
      overlay.style.background = g.phase === 'reveal' ? 'rgba(20,18,43,.55)' : '';
      overlay.innerHTML = html;
      overlay.querySelectorAll('[data-choose]').forEach((b) => (b.onclick = () => app.action({ type: 'choose', index: Number(b.dataset.choose) })));
      app.bindResults(overlay);
      fit();
    },
  });
})();
