/* Solitaire, Minesweeper Classic, Tap Tap Dhol, Fruit Slice (solo or score attack). */
(() => {
  const K = ArcadeKit;

  // ---------- Solitaire (Klondike) ----------
  let solScore = 0;
  K.register('solitaire', 'Solitaire', {
    current: () => solScore,
    setup(area, api) {
      const draw3 = api.variant === '3';
      const SUITS = ['♠', '♥', '♦', '♣'], RED = new Set(['♥', '♦']);
      const RK = (r) => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[r] || String(r));
      let deck = [];
      SUITS.forEach((s) => { for (let r = 1; r <= 13; r++) deck.push({ s, r, up: false }); });
      for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(api.rng() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      const tab = Array.from({ length: 7 }, (_, c) => { const col = deck.splice(0, c + 1); col[c].up = true; return col; });
      let stock = deck, waste = [], found = [[], [], [], []], moves = 0, start = 0, done = false, history = [];
      solScore = 0;
      const snapshot = () => JSON.stringify({ tab, stock, waste, found, solScore });
      const restore = (str) => { const o = JSON.parse(str); tab.splice(0, 7, ...o.tab); stock = o.stock; waste = o.waste; found = o.found; solScore = o.solScore; };
      const canFound = (c, f) => (f.length ? f[f.length - 1].s === c.s && f[f.length - 1].r === c.r - 1 : c.r === 1);
      const canTab = (c, col) => (col.length ? (() => { const t = col[col.length - 1]; return t.up && RED.has(t.s) !== RED.has(c.s) && t.r === c.r + 1; })() : c.r === 13);
      const touch = () => { if (!start) start = Date.now(); moves++; };
      function flipTops() { tab.forEach((col) => { if (col.length && !col[col.length - 1].up) { col[col.length - 1].up = true; solScore += 5; } }); }
      function save() { history.push(snapshot()); if (history.length > 60) history.shift(); }
      // Tap a card: send it to a foundation if possible, otherwise to the best tableau column.
      function autoMove(from, idx) {
        const src = from === 'w' ? waste : tab[from];
        const card = src[idx];
        if (!card?.up) return false;
        const run = src.slice(idx);
        if (run.length === 1) {
          const f = found.findIndex((x) => canFound(card, x));
          if (f >= 0) { save(); found[f].push(src.pop()); solScore += 10; return true; }
        }
        const targets = tab.map((col, i) => i).filter((i) => i !== from && canTab(card, tab[i]));
        if (!targets.length) return false;
        // Prefer a column that has cards (don't waste empty columns on non-kings that came from a pile).
        const t = targets.sort((a, b) => (tab[b].length > 0) - (tab[a].length > 0))[0];
        save();
        tab[t].push(...src.splice(idx));
        if (from === 'w') solScore += 5;
        return true;
      }
      function drawStock() {
        save();
        if (!stock.length) { stock = waste.reverse().map((c) => ({ ...c, up: false })); waste = []; solScore = Math.max(0, solScore - 20); return; }
        for (let k = 0; k < (draw3 ? 3 : 1) && stock.length; k++) { const c = stock.pop(); c.up = true; waste.push(c); }
      }
      const won = () => found.every((f) => f.length === 13);
      const allUp = () => !stock.length && !waste.length && tab.every((col) => col.every((c) => c.up));
      function check() {
        flipTops();
        api.score(solScore);
        if (won() && !done) {
          done = true;
          const secs = Math.round((Date.now() - start) / 1000);
          solScore += Math.max(0, 700 - secs * 2);
          draw(); api.score(solScore); api.over(solScore, `won in ${secs}s · ${moves} moves`);
        }
      }
      const cardHtml = (c, attrs = '') => (c.up ? `<div class="sc ${RED.has(c.s) ? 'red' : ''}" ${attrs}><b>${RK(c.r)}</b><i>${c.s}</i><em>${c.s}</em></div>` : `<div class="sc back" ${attrs}></div>`);
      function draw() {
        const wasteShow = waste.slice(draw3 ? -3 : -1);
        area.innerHTML = `<div class="sol">
          <div class="sol-top">
            <div class="sol-pile" data-stock>${stock.length ? '<div class="sc back"></div>' : '<div class="sc empty">↻</div>'}</div>
            <div class="sol-pile sol-waste">${wasteShow.map((c, i) => cardHtml(c, i === wasteShow.length - 1 ? 'data-waste' : 'style="opacity:.9"')).join('') || '<div class="sc empty"></div>'}</div>
            <div class="sol-gap"></div>
            ${found.map((f, i) => `<div class="sol-pile" data-found="${i}">${f.length ? cardHtml(f[f.length - 1]) : `<div class="sc empty">${SUITS[i]}</div>`}</div>`).join('')}
          </div>
          <div class="sol-tab">${tab.map((col, ci) => `<div class="sol-col" data-col="${ci}">${col.map((c, i) => cardHtml(c, `data-c="${ci}:${i}" style="top:${col.slice(0, i).reduce((t, x) => t + (x.up ? 22 : 9), 0)}px"`)).join('') || '<div class="sc empty"></div>'}</div>`).join('')}</div>
          <div class="bb-row"><button class="btn small ghost" data-undo ${history.length ? '' : 'disabled'}>↩ Undo</button>${allUp() && !done ? '<button class="btn small primary" data-auto>⚡ Auto-finish</button>' : ''}</div>
          <p class="muted ar-help">Tap a card to move it automatically. Tap the deck to draw${draw3 ? ' 3' : ''}.</p></div>`;
        area.querySelector('[data-stock]').onclick = () => { if (done) return; touch(); drawStock(); draw(); };
        area.querySelector('[data-waste]')?.addEventListener('click', () => { if (!done && autoMove('w', waste.length - 1)) { touch(); Sfx.play('card'); check(); draw(); } else shake(); });
        area.querySelectorAll('[data-c]').forEach((el) => el.addEventListener('click', () => {
          if (done) return;
          const [ci, i] = el.dataset.c.split(':').map(Number);
          if (autoMove(ci, i)) { touch(); Sfx.play('card'); check(); draw(); } else shake(el);
        }));
        area.querySelector('[data-undo]').onclick = () => { if (history.length && !done) { restore(history.pop()); draw(); } };
        area.querySelector('[data-auto]')?.addEventListener('click', () => {
          let guard = 0;
          const step = () => {
            for (let ci = 0; ci < 7; ci++) { const col = tab[ci]; if (col.length && found.some((f) => canFound(col[col.length - 1], f))) { autoMove(ci, col.length - 1); check(); draw(); break; } }
            if (!done && guard++ < 60) setTimeout(step, 70);
          };
          step();
        });
      }
      const shake = (el) => { el?.classList.add('nope'); setTimeout(() => el?.classList.remove('nope'), 300); };
      draw();
      api.quitScore = () => solScore;
    },
    quit: (api) => api.over(solScore, `${solScore} points`),
  });

  // ---------- Minesweeper Classic ----------
  K.register('minesweeper', 'Minesweeper', {
    lower: false,
    quit: (api) => api.over(0, 'gave up'),
    setup(area, api) {
      const L = { easy: [9, 9, 10], medium: [12, 12, 24], hard: [14, 14, 38] }[api.variant] || [9, 9, 10];
      const [W, H, M] = L;
      const n = W * H;
      let mine = null, open = new Set(), flags = new Set(), flagMode = false, start = 0, dead = false, clock = null, done = false;
      const nb = (i) => { const r = Math.floor(i / W), c = i % W, out = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < H && cc >= 0 && cc < W) out.push(rr * W + cc); } return out; };
      const count = (i) => nb(i).filter((j) => mine[j]).length;
      function lay(safe) {
        const keep = new Set([safe, ...nb(safe)]);
        const spots = [...Array(n).keys()].filter((i) => !keep.has(i));
        for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(api.rng() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
        mine = Array(n).fill(false);
        spots.slice(0, M).forEach((i) => { mine[i] = true; });
      }
      const secs = () => (start ? Math.floor((Date.now() - start) / 1000) : 0);
      function reveal(i) {
        if (open.has(i) || flags.has(i)) return;
        if (mine[i]) { dead = true; open.add(i); return; }
        const stack = [i];
        while (stack.length) { const j = stack.pop(); if (open.has(j) || flags.has(j)) continue; open.add(j); if (!count(j)) nb(j).forEach((k) => !open.has(k) && !mine[k] && stack.push(k)); }
      }
      function tap(i) {
        if (dead || done) return;
        if (!mine) { lay(i); start = Date.now(); clock = setInterval(() => { const t = area.querySelector('[data-t]'); if (t) t.textContent = secs(); }, 1000); }
        if (flagMode && !open.has(i)) { if (flags.has(i)) flags.delete(i); else flags.add(i); return draw(); }
        if (open.has(i)) { // chord: open neighbours when the right number of flags is around
          const around = nb(i);
          if (around.filter((j) => flags.has(j)).length === count(i)) around.forEach((j) => reveal(j));
        } else reveal(i);
        if (dead) { clearInterval(clock); draw(); Sfx.play('bad'); return api.over(Math.round(open.size * 2), `💥 ${open.size - 1}/${n - M} cleared`); }
        if (open.size === n - M) {
          done = true; clearInterval(clock);
          const base = { easy: 1000, medium: 2500, hard: 5000 }[api.variant] || 1000;
          const pts = Math.max(100, base - secs() * 4);
          draw(); api.score(pts); return api.over(pts, `🏆 cleared in ${secs()}s`);
        }
        Sfx.play('card');
        draw();
      }
      function draw() {
        area.innerHTML = `<p class="status">💣 ${M - flags.size} · ⏱️ <b data-t>${secs()}</b>s</p>
          <div class="msw" style="grid-template-columns:repeat(${W},1fr)">${[...Array(n).keys()].map((i) => {
            const o = open.has(i), m = mine?.[i];
            if (o && m) return '<span class="mc boom">💥</span>';
            if ((dead) && m) return `<span class="mc mine">${flags.has(i) ? '🚩' : '💣'}</span>`;
            if (o) { const k = count(i); return `<span class="mc open n${k}" data-i="${i}">${k || ''}</span>`; }
            return `<span class="mc hid" data-i="${i}">${flags.has(i) ? '🚩' : ''}</span>`;
          }).join('')}</div>
          <div class="mb-modes"><button data-mode="dig" class="${flagMode ? '' : 'on'}">⛏️ Dig</button><button data-mode="flag" class="${flagMode ? 'on' : ''}">🚩 Flag</button></div>
          <p class="muted ar-help">Long-press (or right-click) to flag. Tap an open number to clear around it.</p>`;
        area.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { flagMode = b.dataset.mode === 'flag'; draw(); }));
      }
      let pressT = null, longed = false;
      area.addEventListener('pointerdown', (e) => {
        const t = e.target.closest('[data-i]'); if (!t) return;
        longed = false;
        pressT = setTimeout(() => { longed = true; const i = Number(t.dataset.i); if (!open.has(i) && mine) { if (flags.has(i)) flags.delete(i); else flags.add(i); navigator.vibrate?.(30); draw(); } }, 420);
      });
      area.addEventListener('pointerup', (e) => { clearTimeout(pressT); const t = e.target.closest('[data-i]'); if (t && !longed) tap(Number(t.dataset.i)); });
      area.addEventListener('pointerleave', () => clearTimeout(pressT));
      area.addEventListener('contextmenu', (e) => { const t = e.target.closest('[data-i]'); if (!t) return; e.preventDefault(); const i = Number(t.dataset.i); if (!open.has(i) && mine) { if (flags.has(i)) flags.delete(i); else flags.add(i); draw(); } longed = true; });
      area.style.userSelect = 'none';
      draw();
      return () => clearInterval(clock);
    },
  });

  // ---------- Tap Tap Dhol (rhythm) ----------
  let dholScore = 0;
  K.register('dhol', 'Tap Tap Dhol', {
    current: () => dholScore,
    setup(area, api) {
      const LANES = [['DHA', '#ff6b6b', 98, 'd'], ['GE', '#fcc419', 130, 'f'], ['NA', '#51cf66', 220, 'j'], ['TIN', '#4dabf7', 330, 'k']];
      const SONG_MS = 45000, TRAVEL = 1600, HIT_Y = 0.86;
      // Build a groove: a steady beat with fills, getting busier.
      const bpm = 108 + Math.floor(api.rng() * 24), beat = 60000 / bpm;
      const notes = [];
      for (let t = 1800, k = 0; t < SONG_MS; t += beat / 2, k++) {
        const busy = Math.min(0.85, 0.35 + t / SONG_MS / 1.5);
        if (k % 2 === 0 || api.rng() < busy * 0.5) notes.push({ t, lane: k % 8 === 0 ? 0 : Math.floor(api.rng() * 4), hit: null });
      }
      area.innerHTML = `<p class="status">🥁 <span data-combo>Combo 0</span> · <span data-judge>Get ready…</span></p>
        <canvas class="dh-cv" width="360" height="520"></canvas>
        <div class="dh-pads">${LANES.map(([n, c], i) => `<button data-l="${i}" style="--c:${c}">${n}</button>`).join('')}</div>
        <p class="muted ar-help">Tap the pad when a beat reaches the line. Keys: D F J K.</p>`;
      const cv = area.querySelector('canvas'), ctx = cv.getContext('2d');
      let t0 = performance.now() + 600, raf = null, combo = 0, best = 0, over = false, flash = [0, 0, 0, 0];
      dholScore = 0;
      const now = () => performance.now() - t0;
      function hit(l) {
        if (over) return;
        flash[l] = performance.now();
        Sfx.note(LANES[l][2], 0.18, l < 2 ? 'sine' : 'triangle', 0.25);
        const tn = now();
        const cand = notes.filter((n) => n.lane === l && n.hit === null && Math.abs(n.t - tn) < 180).sort((a, b) => Math.abs(a.t - tn) - Math.abs(b.t - tn))[0];
        const judge = area.querySelector('[data-judge]');
        if (!cand) { combo = 0; judge.textContent = 'Oops'; return; }
        const d = Math.abs(cand.t - tn);
        cand.hit = d < 60 ? 'perfect' : d < 120 ? 'good' : 'ok';
        combo++; best = Math.max(best, combo);
        dholScore += ({ perfect: 100, good: 60, ok: 30 }[cand.hit]) * (1 + Math.min(combo, 40) / 20);
        dholScore = Math.round(dholScore);
        api.score(dholScore);
        judge.textContent = { perfect: '✨ Perfect!', good: '👍 Good', ok: 'OK' }[cand.hit];
        area.querySelector('[data-combo]').textContent = `Combo ${combo}`;
      }
      function frame() {
        raf = requestAnimationFrame(frame);
        const W = cv.width, H = cv.height, tn = now(), lw = W / 4;
        ctx.fillStyle = '#16142b'; ctx.fillRect(0, 0, W, H);
        LANES.forEach(([, c], i) => {
          const f = Math.max(0, 1 - (performance.now() - flash[i]) / 200);
          ctx.fillStyle = i % 2 ? '#1c1a36' : '#201e3d'; ctx.fillRect(i * lw, 0, lw, H);
          if (f) { ctx.fillStyle = `${c}${Math.round(f * 90).toString(16).padStart(2, '0')}`; ctx.fillRect(i * lw, 0, lw, H); }
        });
        ctx.fillStyle = '#ffffff55'; ctx.fillRect(0, H * HIT_Y - 2, W, 4);
        for (const n of notes) {
          if (n.hit) continue;
          const p = 1 - (n.t - tn) / TRAVEL;
          if (p < 0 || p > 1.15) { if (p > 1.1 && n.hit === null) { n.hit = 'miss'; combo = 0; area.querySelector('[data-combo]').textContent = 'Combo 0'; } continue; }
          const y = p * H * HIT_Y, x = n.lane * lw + lw / 2;
          ctx.beginPath(); ctx.arc(x, y, lw * 0.32, 0, Math.PI * 2); ctx.fillStyle = LANES[n.lane][1]; ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = '#fff8'; ctx.stroke();
        }
        if (tn < 0) { ctx.fillStyle = '#fff'; ctx.font = 'bold 28px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Get ready!', W / 2, H / 2); }
        if (tn > SONG_MS + 800 && !over) {
          over = true;
          const hits = notes.filter((n) => n.hit && n.hit !== 'miss').length;
          api.over(dholScore, `${Math.round((hits / notes.length) * 100)}% · best combo ${best}`);
        }
      }
      raf = requestAnimationFrame(frame);
      area.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(Number(b.dataset.l)); }));
      api.key((e) => { const l = LANES.findIndex((x) => x[3] === e.key.toLowerCase()); if (l < 0 || e.repeat) return false; hit(l); return true; });
      return () => cancelAnimationFrame(raf);
    },
  });

  // ---------- Fruit Slice ----------
  let fruitScore = 0;
  K.register('fruit', 'Fruit Slice', {
    current: () => fruitScore,
    setup(area, api) {
      const FRUITS = ['🍉', '🍎', '🍊', '🍌', '🍍', '🥭', '🍓', '🍑', '🥥', '🍋'];
      area.innerHTML = `<p class="status">❤️ <span data-lives>❤️❤️❤️</span> · <span data-msg>Swipe through the fruit, avoid 💣</span></p><canvas class="fr-cv" width="420" height="560"></canvas>`;
      const cv = area.querySelector('canvas'), ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height, G = 900;
      let items = [], trail = [], lives = 3, over = false, raf = null, last = performance.now(), spawnIn = 600, elapsed = 0, pieces = [];
      fruitScore = 0;
      function spawn() {
        const n = 1 + Math.floor(api.rng() * Math.min(4, 1 + elapsed / 15000));
        for (let k = 0; k < n; k++) {
          const bomb = elapsed > 6000 && api.rng() < Math.min(0.22, 0.08 + elapsed / 200000);
          const x = 60 + api.rng() * (W - 120);
          items.push({ x, y: H + 40, vx: (W / 2 - x) * (0.4 + api.rng() * 0.5), vy: -(780 + api.rng() * 260), r: 30, e: bomb ? '💣' : FRUITS[Math.floor(api.rng() * FRUITS.length)], bomb, cut: false, rot: 0, vr: (api.rng() - 0.5) * 6 });
        }
        spawnIn = Math.max(450, 1300 - elapsed / 60);
      }
      const segHits = (ax, ay, bx, by, cx, cy, r) => {
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / l2));
        const px = ax + t * dx - cx, py = ay + t * dy - cy;
        return px * px + py * py < r * r;
      };
      function end(msg) {
        over = true;
        area.querySelector('[data-msg]').textContent = msg;
        api.over(fruitScore, `${fruitScore} · ${msg}`);
      }
      function frame(ts) {
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
        if (!over) { elapsed += dt * 1000; spawnIn -= dt * 1000; if (spawnIn <= 0) spawn(); }
        ctx.fillStyle = '#3b2314'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#4a2d1a'; for (let x = 0; x < W; x += 70) ctx.fillRect(x, 0, 3, H);
        for (const it of items) {
          it.vy += G * dt; it.x += it.vx * dt * 0.5; it.y += it.vy * dt; it.rot += it.vr * dt;
          if (!it.cut && !it.bomb && it.y > H + 50 && it.vy > 0) { it.gone = true; if (!over) { lives--; area.querySelector('[data-lives]').textContent = '❤️'.repeat(Math.max(0, lives)) + '🖤'.repeat(3 - Math.max(0, lives)); if (lives <= 0) end('3 fruits dropped'); } }
          if (it.y > H + 80 && it.vy > 0) it.gone = true;
          ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot); ctx.font = '52px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.e, 0, 0); ctx.restore();
        }
        items = items.filter((it) => !it.gone && !it.cut);
        for (const p of pieces) { p.vy += G * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; ctx.globalAlpha = Math.max(0, p.life); ctx.font = '34px serif'; ctx.fillText(p.e, p.x, p.y); ctx.globalAlpha = 1; }
        pieces = pieces.filter((p) => p.life > 0);
        const nowT = performance.now();
        trail = trail.filter((p) => nowT - p.t < 160);
        if (trail.length > 1) {
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath();
          trail.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
        }
      }
      const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, t: performance.now() }; };
      let down = false;
      cv.addEventListener('pointerdown', (e) => { down = true; cv.setPointerCapture(e.pointerId); trail = [pos(e)]; });
      cv.addEventListener('pointerup', () => { down = false; });
      cv.addEventListener('pointermove', (e) => {
        if (!down || over) return;
        const p = pos(e), q = trail[trail.length - 1] || p;
        trail.push(p);
        let sliced = 0;
        for (const it of items) {
          if (it.cut || !segHits(q.x, q.y, p.x, p.y, it.x, it.y, it.r + 6)) continue;
          if (it.bomb) { it.cut = true; Sfx.play('bad'); navigator.vibrate?.(200); return end('💥 sliced a bomb'); }
          it.cut = true; sliced++;
          pieces.push({ x: it.x - 10, y: it.y, vx: -120, vy: -150, e: it.e, life: 0.8 }, { x: it.x + 10, y: it.y, vx: 120, vy: -150, e: it.e, life: 0.8 });
        }
        if (sliced) {
          fruitScore += sliced * 10 + (sliced >= 3 ? sliced * 10 : 0);
          if (sliced >= 3) area.querySelector('[data-msg]').textContent = `🔥 ${sliced}× combo!`;
          Sfx.play('pop');
          api.score(fruitScore);
        }
      });
      cv.style.touchAction = 'none';
      raf = requestAnimationFrame(frame);
      return () => cancelAnimationFrame(raf);
    },
  });
})();
