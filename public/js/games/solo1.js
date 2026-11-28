/* 2048, Snake, Falling Blocks, Memory Sequence, Slide Puzzle (solo or score attack). */
(() => {
  const K = ArcadeKit;

  // ---------- 2048 ----------
  K.register('g2048', '2048', {
    current: () => cur2048,
    setup(area, api) {
      let grid = Array(16).fill(0), score = 0, fresh = -1, merged = new Set(), over = false;
      const spawn = () => {
        const empty = grid.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
        if (!empty.length) return;
        fresh = empty[Math.floor(api.rng() * empty.length)];
        grid[fresh] = api.rng() < 0.9 ? 2 : 4;
      };
      const line = (dir, k) => [0, 1, 2, 3].map((j) => (dir === 'left' ? k * 4 + j : dir === 'right' ? k * 4 + 3 - j : dir === 'up' ? j * 4 + k : (3 - j) * 4 + k));
      function move(dir) {
        if (over) return;
        let moved = false;
        merged = new Set();
        for (let k = 0; k < 4; k++) {
          const idx = line(dir, k);
          const vals = idx.map((i) => grid[i]).filter(Boolean);
          const out = [];
          for (let i = 0; i < vals.length; i++) {
            if (vals[i] === vals[i + 1]) { out.push(vals[i] * 2); score += vals[i] * 2; merged.add(idx[out.length - 1]); i++; } else out.push(vals[i]);
          }
          idx.forEach((gi, j) => { const v = out[j] || 0; if (grid[gi] !== v) moved = true; grid[gi] = v; });
        }
        if (!moved) return;
        spawn();
        api.score(score);
        cur2048 = score;
        draw();
        if (!canMove()) { over = true; setTimeout(() => api.over(score, `${score.toLocaleString('en-IN')} · tile ${Math.max(...grid)}`), 400); }
      }
      const canMove = () => grid.some((v, i) => !v || (i % 4 < 3 && v === grid[i + 1]) || (i < 12 && v === grid[i + 4]));
      function draw() {
        area.innerHTML = `<div class="t2048">${grid.map((v, i) => `<div class="t2 ${v ? `v${Math.min(v, 4096)}` : ''} ${i === fresh ? 'pop' : ''} ${merged.has(i) ? 'merge' : ''}">${v || ''}</div>`).join('')}</div>
          <p class="muted ar-help">Swipe or use arrow keys. Merge equal tiles to reach 2048!</p>`;
      }
      cur2048 = 0;
      spawn(); spawn(); draw();
      K.swipe(area, (d) => d !== 'tap' && move(d));
      api.key((e, d) => { if (d) { move(d); return true; } return false; });
      area.style.touchAction = 'none';
    },
  });
  let cur2048 = 0;

  // ---------- Snake ----------
  let snakeScore = 0;
  K.register('snake', 'Snake', {
    current: () => snakeScore,
    setup(area, api) {
      const N = 17, S = 340, C = S / N;
      area.innerHTML = `<canvas class="sn-cv" width="${S}" height="${S}"></canvas><div class="pad4">${['up', 'left', 'down', 'right'].map((d) => `<button data-d="${d}">${{ up: '▲', left: '◀', down: '▼', right: '▶' }[d]}</button>`).join('')}</div>
        <p class="muted ar-help">Swipe on the board, use the buttons or arrow keys. Eat 🍎, don’t hit the walls or yourself!</p>`;
      const cv = area.querySelector('canvas'), ctx = cv.getContext('2d');
      let snake = [[8, 12], [8, 13], [8, 14]], dir = 'up', queue = [], food = null, timer = null, started = false, dead = false, eaten = 0;
      snakeScore = 0;
      const V = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
      const placeFood = () => {
        do food = [Math.floor(api.rng() * N), Math.floor(api.rng() * N)]; while (snake.some(([x, y]) => x === food[0] && y === food[1]));
      };
      function draw() {
        ctx.fillStyle = '#1b2a1b'; ctx.fillRect(0, 0, S, S);
        for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if ((x + y) % 2) { ctx.fillStyle = '#213321'; ctx.fillRect(x * C, y * C, C, C); }
        ctx.font = `${C * 0.9}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🍎', food[0] * C + C / 2, food[1] * C + C / 2 + 1);
        snake.forEach(([x, y], i) => { ctx.fillStyle = i ? '#51cf66' : '#94d82d'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x * C + 1, y * C + 1, C - 2, C - 2, 5); else ctx.rect(x * C + 1, y * C + 1, C - 2, C - 2); ctx.fill(); });
        if (!started) { ctx.fillStyle = '#000a'; ctx.fillRect(0, S / 2 - 24, S, 48); ctx.fillStyle = '#fff'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('Swipe or press an arrow to start', S / 2, S / 2); }
      }
      function step() {
        if (queue.length) dir = queue.shift();
        const [hx, hy] = snake[0], [dx, dy] = V[dir];
        const head = [hx + dx, hy + dy];
        if (head[0] < 0 || head[1] < 0 || head[0] >= N || head[1] >= N || snake.slice(0, -1).some(([x, y]) => x === head[0] && y === head[1])) {
          dead = true; clearTimeout(timer); draw();
          ctx.fillStyle = '#e0313188'; ctx.fillRect(head[0] * C, head[1] * C, C, C);
          return api.over(snakeScore, `${snakeScore} · length ${snake.length}`);
        }
        snake.unshift(head);
        if (head[0] === food[0] && head[1] === food[1]) { eaten++; snakeScore += 10 + Math.floor(eaten / 5) * 5; api.score(snakeScore); Sfx.play('pop'); placeFood(); } else snake.pop();
        draw();
        timer = setTimeout(step, Math.max(65, 150 - eaten * 3));
      }
      const turn = (d) => {
        if (dead || !d || d === 'tap') return;
        const last = queue.length ? queue[queue.length - 1] : dir;
        if (d !== last && d !== OPP[last] && queue.length < 3) queue.push(d);
        if (!started) { started = true; step(); }
      };
      placeFood(); draw();
      K.swipe(cv, turn, 12);
      cv.style.touchAction = 'none';
      area.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); turn(b.dataset.d); }));
      api.key((e, d) => { if (d) { turn(d); return true; } return false; });
      return () => clearTimeout(timer);
    },
  });

  // ---------- Falling Blocks ----------
  let blockScore = 0;
  K.register('blocks', 'Falling Blocks', {
    current: () => blockScore,
    setup(area, api) {
      const W = 10, H = 20, C = 24;
      const SHAPES = {
        I: [[0, 1], [1, 1], [2, 1], [3, 1]], O: [[1, 0], [2, 0], [1, 1], [2, 1]], T: [[1, 0], [0, 1], [1, 1], [2, 1]],
        S: [[1, 0], [2, 0], [0, 1], [1, 1]], Z: [[0, 0], [1, 0], [1, 1], [2, 1]], J: [[0, 0], [0, 1], [1, 1], [2, 1]], L: [[2, 0], [0, 1], [1, 1], [2, 1]],
      };
      const COLORS = { I: '#22b8cf', O: '#fcc419', T: '#9c36b5', S: '#51cf66', Z: '#ff6b6b', J: '#4dabf7', L: '#ff922b' };
      area.innerHTML = `<div class="fb"><canvas width="${W * C}" height="${H * C}"></canvas><div class="fb-side"><small>Next</small><canvas class="fb-next" width="96" height="72"></canvas><small>Lines</small><b data-lines>0</b><small>Level</small><b data-level>1</b></div></div>
        <div class="fb-btns"><button data-k="left">◀</button><button data-k="rot">⟳</button><button data-k="right">▶</button><button data-k="soft">▼</button><button data-k="drop">⤓</button></div>
        <p class="muted ar-help">Tap the board to rotate, swipe ◀ ▶ to move, swipe down to drop. Keys: arrows + space.</p>`;
      const cv = area.querySelector('canvas'), ctx = cv.getContext('2d'), nctx = area.querySelector('.fb-next').getContext('2d');
      const board = Array.from({ length: H }, () => Array(W).fill(null));
      let bag = [], piece = null, next = null, lines = 0, level = 1, timer = null, dead = false;
      blockScore = 0;
      const take = () => { if (!bag.length) { bag = Object.keys(SHAPES); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(api.rng() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop(); };
      const cells = (p) => p.cells.map(([x, y]) => [x + p.x, y + p.y]);
      const fits = (p) => cells(p).every(([x, y]) => x >= 0 && x < W && y < H && (y < 0 || !board[y][x]));
      const spawn = () => {
        const k = next || take();
        next = take();
        piece = { k, cells: SHAPES[k].map((c) => [...c]), x: 3, y: k === 'I' ? -1 : 0 };
        if (!fits(piece)) { dead = true; clearTimeout(timer); draw(); api.over(blockScore, `${blockScore.toLocaleString('en-IN')} · ${lines} lines`); }
      };
      const rotate = () => {
        if (piece.k === 'O') return;
        const size = piece.k === 'I' ? 4 : 3;
        const r = { ...piece, cells: piece.cells.map(([x, y]) => [size - 1 - y, x]) };
        for (const dx of [0, -1, 1, -2, 2]) { const t = { ...r, x: r.x + dx }; if (fits(t)) { piece = t; return; } }
      };
      const shift = (dx, dy) => { const t = { ...piece, x: piece.x + dx, y: piece.y + dy }; if (fits(t)) { piece = t; return true; } return false; };
      function lock() {
        cells(piece).forEach(([x, y]) => { if (y >= 0) board[y][x] = COLORS[piece.k]; });
        let cleared = 0;
        for (let y = H - 1; y >= 0; y--) if (board[y].every(Boolean)) { board.splice(y, 1); board.unshift(Array(W).fill(null)); cleared++; y++; }
        if (cleared) {
          lines += cleared;
          blockScore += [0, 100, 300, 500, 800][cleared] * level;
          level = 1 + Math.floor(lines / 10);
          api.score(blockScore);
          Sfx.play(cleared >= 4 ? 'win' : 'good');
          area.querySelector('[data-lines]').textContent = lines;
          area.querySelector('[data-level]').textContent = level;
        }
        spawn();
      }
      function tick() {
        if (dead) return;
        if (!shift(0, 1)) lock();
        draw();
        if (!dead) timer = setTimeout(tick, Math.max(90, 650 - (level - 1) * 55));
      }
      const block = (c, x, y, col, s = C) => { c.fillStyle = col; c.fillRect(x * s + 1, y * s + 1, s - 2, s - 2); c.fillStyle = '#ffffff33'; c.fillRect(x * s + 1, y * s + 1, s - 2, 4); };
      function draw() {
        ctx.fillStyle = '#101225'; ctx.fillRect(0, 0, W * C, H * C);
        ctx.strokeStyle = '#ffffff0d';
        for (let x = 0; x <= W; x++) { ctx.beginPath(); ctx.moveTo(x * C, 0); ctx.lineTo(x * C, H * C); ctx.stroke(); }
        board.forEach((row, y) => row.forEach((col, x) => col && block(ctx, x, y, col)));
        if (piece && !dead) {
          let gy = 0;
          while (fits({ ...piece, y: piece.y + gy + 1 })) gy++;
          cells(piece).forEach(([x, y]) => { if (y + gy >= 0) { ctx.strokeStyle = COLORS[piece.k]; ctx.strokeRect(x * C + 2, (y + gy) * C + 2, C - 4, C - 4); } });
          cells(piece).forEach(([x, y]) => y >= 0 && block(ctx, x, y, COLORS[piece.k]));
        }
        nctx.fillStyle = '#101225'; nctx.fillRect(0, 0, 96, 72);
        if (next) SHAPES[next].forEach(([x, y]) => block(nctx, x + 0.5, y + 0.8, COLORS[next], 20));
      }
      const act = (k) => {
        if (dead) return;
        if (k === 'left') shift(-1, 0); else if (k === 'right') shift(1, 0); else if (k === 'rot') rotate();
        else if (k === 'soft') { if (shift(0, 1)) { blockScore += 1; api.score(blockScore); } }
        else if (k === 'drop') { let n = 0; while (shift(0, 1)) n++; blockScore += n * 2; api.score(blockScore); lock(); }
        draw();
      };
      area.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); act(b.dataset.k); }));
      K.swipe(cv, (d) => act({ tap: 'rot', left: 'left', right: 'right', down: 'drop', up: 'rot' }[d]));
      cv.style.touchAction = 'none';
      api.key((e, d) => {
        const k = e.key === ' ' ? 'drop' : d === 'up' ? 'rot' : d === 'down' ? 'soft' : d;
        if (!k) return false;
        act(k); return true;
      });
      spawn(); draw();
      timer = setTimeout(tick, 700);
      return () => clearTimeout(timer);
    },
  });

  // ---------- Memory Sequence ----------
  let memScore = 0;
  K.register('memory1', 'Memory Sequence', {
    current: () => memScore,
    setup(area, api) {
      const PADS = [['#ff6b6b', 330], ['#51cf66', 392], ['#4dabf7', 494], ['#fcc419', 587]];
      area.innerHTML = `<p class="status ms-msg" data-msg>Watch the pattern…</p><div class="mseq">${PADS.map(([c], i) => `<button class="mpad" data-p="${i}" style="--c:${c}"></button>`).join('')}</div>
        <p class="muted ar-help">Repeat the pattern. It grows by one each round.</p>`;
      const seq = [];
      let input = 0, listening = false, alive = true, timers = [];
      memScore = 0;
      const flash = (i, ms = 380) => {
        const b = area.querySelector(`[data-p="${i}"]`);
        b.classList.add('lit'); Sfx.note(PADS[i][1], ms / 1000);
        timers.push(setTimeout(() => b.classList.remove('lit'), ms));
      };
      function round() {
        seq.push(Math.floor(api.rng() * 4));
        listening = false; input = 0;
        area.querySelector('[data-msg]').textContent = `Round ${seq.length}: watch…`;
        const gap = Math.max(260, 620 - seq.length * 25);
        seq.forEach((p, k) => timers.push(setTimeout(() => flash(p, gap * 0.7), 600 + k * gap)));
        timers.push(setTimeout(() => { listening = true; area.querySelector('[data-msg]').textContent = 'Your turn!'; }, 600 + seq.length * gap));
      }
      area.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!listening || !alive) return;
        const i = Number(b.dataset.p);
        flash(i, 220);
        if (i !== seq[input]) {
          alive = false;
          area.querySelector('[data-msg]').textContent = `❌ Oops! You remembered ${seq.length - 1}.`;
          return api.over(memScore, `${seq.length - 1} steps`);
        }
        input++;
        if (input === seq.length) { memScore = seq.length * 10; api.score(memScore); listening = false; timers.push(setTimeout(round, 700)); }
      }));
      timers.push(setTimeout(round, 500));
      return () => timers.forEach(clearTimeout);
    },
  });

  // ---------- Slide Puzzle ----------
  K.register('slide', 'Slide Puzzle', {
    quit: (api) => api.over(0, 'gave up'),
    setup(area, api) {
      const n = Number(api.variant) || 4;
      let tiles = [...Array(n * n).keys()].map((i) => (i + 1) % (n * n)); // 0 = blank, solved order
      // Shuffle with random legal moves, so it's always solvable.
      let blank = n * n - 1, prev = -1;
      for (let k = 0; k < n * n * 40; k++) {
        const r = Math.floor(blank / n), c = blank % n;
        const opts = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].filter(([y, x]) => y >= 0 && y < n && x >= 0 && x < n).map(([y, x]) => y * n + x).filter((i) => i !== prev);
        const t = opts[Math.floor(api.rng() * opts.length)];
        [tiles[blank], tiles[t]] = [tiles[t], tiles[blank]];
        prev = blank; blank = t;
      }
      let moves = 0, start = 0, done = false, clock = null;
      const secs = () => (start ? Math.floor((Date.now() - start) / 1000) : 0);
      const solved = () => tiles.every((v, i) => v === (i + 1) % (n * n));
      function draw() {
        area.innerHTML = `<p class="status">🧩 ${n}×${n} · moves <b>${moves}</b> · ⏱️ <b data-t>${secs()}s</b></p>
          <div class="slide" style="grid-template-columns:repeat(${n},1fr)">${tiles.map((v, i) => `<button class="sl ${v ? '' : 'blank'} ${v && v === (i + 1) % (n * n) ? 'ok' : ''}" data-i="${i}" ${v ? '' : 'disabled'}>${v || ''}</button>`).join('')}</div>
          <p class="muted ar-help">Tap a tile in the same row or column as the gap to slide it. Put 1 to ${n * n - 1} in order.</p>`;
        area.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); tap(Number(b.dataset.i)); }));
      }
      function tap(i) {
        if (done) return;
        const b = tiles.indexOf(0);
        const [r, c, br, bc] = [Math.floor(i / n), i % n, Math.floor(b / n), b % n];
        if (r !== br && c !== bc) return;
        if (!start) { start = Date.now(); clock = setInterval(() => { const t = area.querySelector('[data-t]'); if (t) t.textContent = `${secs()}s`; }, 1000); }
        const step = r === br ? (c > bc ? 1 : -1) : (r > br ? n : -n);
        for (let k = b; k !== i; k += step) { tiles[k] = tiles[k + step]; moves++; }
        tiles[i] = 0;
        Sfx.play('card');
        draw();
        if (solved()) {
          done = true; clearInterval(clock);
          const base = { 3: 1000, 4: 3000, 5: 6000 }[n] || 3000;
          const pts = Math.max(50, base - moves * 4 - secs() * 3);
          api.score(pts);
          api.over(pts, `${moves} moves · ${secs()}s`);
        }
      }
      draw();
      return () => clearInterval(clock);
    },
  });
})();
