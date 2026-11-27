/* Dots & Boxes and Memory Match: turn-based games for 2+ players. */
(() => {
  // Seat pills + turn status shared by both games.
  function header(app, g) {
    const cur = g.seats[g.turn];
    const seats = g.seats.map((id) => {
      const p = app.player(id);
      return `<span class="seat ${g.phase === 'play' && id === cur ? 'turn' : ''}" style="border-color:${g.phase === 'play' && id === cur ? p?.color : 'transparent'}">${app.avatar(p, 20)} ${app.pname(id)} <b>${p?.score ?? 0}</b></span>`;
    }).join('');
    const watching = !g.seats.includes(app.pid) ? '<p class="queue">You’re watching this game.</p>' : '';
    const status = cur === app.pid ? '<span class="you">Your turn!</span>' : `${app.pname(cur)}’s turn`;
    return `<div class="duel-players">${seats}</div><p class="status">${status} ${app.timer(g.endsAt)}</p>${watching}`;
  }
  const tag = (g, id) => (g?.phase === 'play' && g.seats[g.turn] === id ? '🎯 their turn' : g && !g.seats.includes(id) ? '👀 watching' : '');

  // ---------- Dots & Boxes ----------
  (() => {
    let app, el;
    const GAP = 64, PAD = 18;
    App.registerGame('dots', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Boxes claimed'); app.bindResults(el); return; }
        const n = g.n, size = n * GAP + PAD * 2;
        const myTurn = g.seats[g.turn] === app.pid;
        const X = (c) => PAD + c * GAP, Y = (r) => PAD + r * GAP;
        let svg = '';
        g.boxes.forEach((owner, i) => {
          if (!owner) return;
          const p = app.player(owner);
          const r = Math.floor(i / n), c = i % n;
          svg += `<rect x="${X(c) + 3}" y="${Y(r) + 3}" width="${GAP - 6}" height="${GAP - 6}" rx="6" fill="${p?.color || '#888'}" opacity=".45"/>
            <text x="${X(c) + GAP / 2}" y="${Y(r) + GAP / 2 + 7}" text-anchor="middle" font-size="20" font-weight="800" fill="#fff">${app.esc(p?.name?.[0]?.toUpperCase() || '?')}</text>`;
        });
        const line = (id, x1, y1, x2, y2) => {
          const owner = g.lines[id];
          if (owner) {
            const color = app.player(owner)?.color || '#aaa';
            return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="7" stroke-linecap="round" ${id === g.last ? 'class="last"' : ''}/>`;
          }
          return `<g class="ln ${myTurn ? 'free' : ''}" data-line="${id}"><line class="vis" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
            <line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/></g>`;
        };
        for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) svg += line(`h${r}-${c}`, X(c) + 6, Y(r), X(c + 1) - 6, Y(r));
        for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) svg += line(`v${r}-${c}`, X(c), Y(r) + 6, X(c), Y(r + 1) - 6);
        for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) svg += `<circle cx="${X(c)}" cy="${Y(r)}" r="6" fill="var(--text)"/>`;
        el.innerHTML = `<div class="duel">${header(app, g)}
          <svg class="dots-board" viewBox="0 0 ${size} ${size}">${svg}</svg>
          <p class="queue">Complete the 4th side of a box to claim it and go again.</p></div>`;
        if (myTurn) el.querySelectorAll('[data-line]').forEach((l) => (l.onclick = () => app.action({ type: 'line', id: l.dataset.line })));
      },
    });
  })();

  // ---------- Memory Match ----------
  (() => {
    let app, el;
    App.registerGame('memory', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag,
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Pairs found'); app.bindResults(el); return; }
        const myTurn = g.seats[g.turn] === app.pid && g.flipped.length < 2;
        const cols = g.cards.length > 24 ? 6 : 6;
        const cards = g.cards.map((face, i) => {
          const owner = g.matched[i] ? app.player(g.matched[i]) : null;
          const up = face !== null;
          const style = owner ? `style="background:${owner.color}55;border-color:${owner.color}"` : '';
          return `<button class="mcard ${up ? 'up' : ''} ${owner ? 'matched' : ''}" data-card="${i}" ${style} ${!myTurn || up ? 'disabled' : ''}>${up ? face : ''}</button>`;
        }).join('');
        el.innerHTML = `<div class="duel">${header(app, g)}
          <div class="memory" style="grid-template-columns:repeat(${cols},1fr)">${cards}</div></div>`;
        el.querySelectorAll('[data-card]').forEach((b) => (b.onclick = () => app.action({ type: 'flip', index: Number(b.dataset.card) })));
      },
    });
  })();
})();
