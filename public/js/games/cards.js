/* Color Clash (card game) and Snakes & Ladders. */
(() => {
  // ---------- Color Clash ----------
  (() => {
    let app, el, pendingWild = null, lastTop = null;
    const SYM = { skip: '⊘', reverse: '⇄', draw2: '+2', wild: '✦', wild4: '+4' };
    const card = (c, extra = '') => `<div class="cc-card ${c.color} ${extra}" ${extra.includes('can') ? `data-card="${c.id}"` : ''}>
      <span class="cc-corner">${SYM[c.value] || c.value}</span><span class="cc-mid">${SYM[c.value] || c.value}</span></div>`;
    App.registerGame('colorclash', {
      mount(c, a) { app = a; el = c; pendingWild = null; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.counts?.[id] !== undefined ? `🂠 ${g.counts[id]} card${g.counts[id] === 1 ? '' : 's'}` : ''),
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, `🏆 ${app.pname(g.winner)} wins the round!`); app.bindResults(el); return; }
        const me = app.pid, cur = g.seats[g.turn], myTurn = cur === me;
        if (lastTop !== g.top.id) { if (lastTop !== null) Sfx.play('card'); lastTop = g.top.id; }
        const opp = g.seats.map((id) => `<div class="cc-opp ${id === cur ? 'turn' : ''}">${app.avatar(app.player(id), 26)}<span>${app.pname(id)}${id === me ? ' (you)' : ''}</span>
          <b class="${g.counts[id] === 1 ? 'one' : ''}">🂠 ${g.counts[id]}</b></div>`).join(`<span class="cc-dir">${g.dir === 1 ? '➜' : '⬅'}</span>`);
        const hand = g.hand.map((c) => card(c, g.playable.includes(c.id) ? 'can' : myTurn ? 'dim' : '')).join('');
        el.innerHTML = `<div class="cc">
          <div class="cc-opps">${opp}</div>
          <p class="status">${myTurn ? `<span class="you">Your turn!</span>${g.drew ? ' Play the card you drew, or pass.' : g.playable.length ? '' : ' No match: draw a card.'}` : `${app.pname(cur)}’s turn`} ${app.timer(g.endsAt)}</p>
          <div class="cc-table">
            <button class="cc-pile" data-draw ${myTurn && !g.drew ? '' : 'disabled'}><span>DRAW</span><small>${g.pile}</small></button>
            <div class="cc-top">${card(g.top)}<div class="cc-color ${g.color}">${g.color}</div></div>
          </div>
          <p class="cc-last">${g.last ? app.esc(g.last.text) : 'Match the colour or symbol!'}</p>
          ${g.drew ? '<button class="btn" data-pass>Pass ➜</button>' : ''}
          <div class="cc-hand">${hand}</div>
          ${pendingWild !== null ? `<div class="cc-picker"><p>Pick a colour</p>${['red', 'yellow', 'green', 'blue'].map((c) => `<button class="${c}" data-color="${c}"></button>`).join('')}</div>` : ''}
        </div>`;
        el.querySelectorAll('[data-card]').forEach((d) => (d.onclick = () => {
          const c = g.hand.find((x) => x.id === Number(d.dataset.card));
          if (c.color === 'wild') { pendingWild = c.id; this.update(g); }
          else app.action({ type: 'play', id: c.id });
        }));
        el.querySelectorAll('[data-color]').forEach((b) => (b.onclick = () => { app.action({ type: 'play', id: pendingWild, color: b.dataset.color }); pendingWild = null; }));
        el.querySelector('.cc-picker')?.addEventListener('click', (e) => { if (e.target.classList.contains('cc-picker')) { pendingWild = null; this.update(g); } });
        el.querySelector('[data-draw]')?.addEventListener('click', () => app.action({ type: 'draw' }));
        el.querySelector('[data-pass]')?.addEventListener('click', () => app.action({ type: 'pass' }));
        if (!myTurn) pendingWild = null;
      },
    });
  })();

  // ---------- Snakes & Ladders ----------
  (() => {
    let app, el, shown = {}, lastRoll = null, timers = [];
    // Cell n (1..100) → centre in % of the board. Row 1 is at the bottom and rows snake back and forth.
    const xy = (n) => {
      if (n < 1) return { x: -4, y: 104 };
      const r = Math.floor((n - 1) / 10), c = (n - 1) % 10;
      const col = r % 2 === 0 ? c : 9 - c;
      return { x: col * 10 + 5, y: (9 - r) * 10 + 5 };
    };
    const FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

    function boardSvg(g) {
      let s = '';
      for (const [a, b] of Object.entries(g.ladders)) {
        const p = xy(+a), q = xy(+b);
        const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy), nx = (-dy / len) * 1.8, ny = (dx / len) * 1.8;
        let rungs = '';
        for (let t = 0.12; t < 1; t += 0.14) rungs += `<line x1="${p.x + dx * t + nx}" y1="${p.y + dy * t + ny}" x2="${p.x + dx * t - nx}" y2="${p.y + dy * t - ny}"/>`;
        s += `<g class="ladder"><line x1="${p.x + nx}" y1="${p.y + ny}" x2="${q.x + nx}" y2="${q.y + ny}"/><line x1="${p.x - nx}" y1="${p.y - ny}" x2="${q.x - nx}" y2="${q.y - ny}"/>${rungs}</g>`;
      }
      let k = 0;
      for (const [a, b] of Object.entries(g.snakes)) {
        const h = xy(+a), t = xy(+b);
        const mx = (h.x + t.x) / 2, my = (h.y + t.y) / 2, w = k++ % 2 ? 9 : -9;
        const d = `M${h.x} ${h.y} C ${mx + w} ${h.y + (t.y - h.y) * 0.25}, ${mx - w} ${t.y - (t.y - h.y) * 0.25}, ${t.x} ${t.y}`;
        const hue = [140, 100, 30, 280, 190][k % 5];
        s += `<g class="snake"><path d="${d}" stroke="hsl(${hue} 70% 35%)" stroke-width="3.4"/><path d="${d}" stroke="hsl(${hue} 75% 55%)" stroke-width="2" stroke-dasharray="1.2 1.6"/>
          <circle cx="${h.x}" cy="${h.y}" r="2.4" fill="hsl(${hue} 70% 35%)"/><circle cx="${h.x - 0.8}" cy="${h.y - 0.6}" r=".5" fill="#fff"/><circle cx="${h.x + 0.8}" cy="${h.y - 0.6}" r=".5" fill="#fff"/></g>`;
      }
      return `<svg class="sl-svg" viewBox="0 0 100 100">${s}</svg>`;
    }

    function placeTokens(g) {
      const tokens = el.querySelectorAll('.sl-token');
      const at = {};
      g.seats.forEach((id) => { const n = shown[id] ?? 0; (at[n] = at[n] || []).push(id); });
      tokens.forEach((t) => {
        const id = t.dataset.id, n = shown[id] ?? 0, group = at[n] || [id], i = group.indexOf(id);
        const p = xy(n), off = group.length > 1 ? (i - (group.length - 1) / 2) * 2.6 : 0;
        t.style.left = `${p.x + off}%`;
        t.style.top = `${p.y - (group.length > 1 ? (i % 2) * 2 : 0)}%`;
      });
    }

    App.registerGame('snakes', {
      mount(c, a) { app = a; el = c; shown = {}; lastRoll = null; },
      unmount() { timers.forEach(clearTimeout); },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.pos?.[id] !== undefined ? `📍 ${g.pos[id] || 'start'}` : ''),
      update(g) {
        if (g.phase === 'over' && lastRoll === g.last?.rollId) { el.innerHTML = app.resultsHtml(g.results, '🏆 Snakes & Ladders'); app.bindResults(el); return; }
        const me = app.pid, cur = g.seats[g.turn], myTurn = g.phase === 'play' && cur === me;
        if (!el.querySelector('.sl')) {
          let cells = '';
          for (let r = 9; r >= 0; r--) for (let c = 0; c < 10; c++) {
            const n = r % 2 === 0 ? r * 10 + c + 1 : r * 10 + (9 - c) + 1;
            cells += `<div class="sl-cell ${(r + c) % 2 ? 'b' : 'a'} ${n === 100 ? 'goal' : ''}">${n === 100 ? '🏁' : n}</div>`;
          }
          el.innerHTML = `<div class="sl"><div class="sl-top" data-top></div>
            <div class="sl-board">${cells}${boardSvg(g)}${g.seats.map((id) => {
              const p = app.player(id);
              return `<div class="sl-token" data-id="${id}" style="background:${p?.color}">${app.esc(p?.name?.[0]?.toUpperCase() || '?')}</div>`;
            }).join('')}</div></div>`;
          g.seats.forEach((id) => { shown[id] = g.pos[id]; });
          lastRoll = g.last?.rollId ?? null;
          placeTokens(g);
        }
        // Animate the latest move: walk to the landing square, then slide down the snake / up the ladder.
        if (g.last && g.last.rollId !== lastRoll) {
          lastRoll = g.last.rollId;
          Sfx.play('dice');
          const { id, landed, to, via } = g.last;
          shown[id] = landed;
          placeTokens(g);
          if (via) timers.push(setTimeout(() => { shown[id] = to; placeTokens(g); }, 750));
          if (g.phase === 'over') timers.push(setTimeout(() => this.update(g), 2200));
        } else {
          g.seats.forEach((id) => { if (shown[id] === undefined) shown[id] = g.pos[id]; });
        }
        el.querySelectorAll('.sl-token').forEach((t) => t.classList.toggle('active', t.dataset.id === cur));
        const roll = g.last ? `<span class="sl-die" data-roll="${g.last.rollId}">${FACES[g.last.value]}</span>` : '<span class="sl-die">🎲</span>';
        const lastText = g.last ? `${app.pname(g.last.id)} rolled ${g.last.value}${g.last.via === 'snake' ? ' 🐍 ouch!' : g.last.via === 'ladder' ? ' 🪜 up!' : ''}` : 'Roll to start!';
        el.querySelector('[data-top]').innerHTML = `${roll}
          <div class="sl-info"><b>${g.phase !== 'play' ? 'Game over!' : myTurn ? '<span class="you">Your turn!</span>' : `${app.pname(cur)}’s turn`}</b> ${g.phase === 'play' ? app.timer(g.endsAt) : ''}<br><small>${lastText}</small></div>
          ${myTurn ? '<button class="btn primary" data-roll-btn>🎲 Roll</button>' : ''}`;
        el.querySelector('[data-roll-btn]')?.addEventListener('click', () => app.action({ type: 'roll' }));
      },
    });
  })();
})();
