/* 13-card Rummy UI: tap cards to select; group, discard or declare. */
(() => {
  let app, el, sel = new Set();
  const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const RANK = (r) => ({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[r] || String(r));
  const KIND = { pure: '✅ Pure sequence', seq: '✅ Sequence', set: '✅ Set' };
  function card(c, g, opts = {}) {
    if (!c) return '<div class="rm-card empty"></div>';
    const joker = c.s === 'J', wild = !joker && c.r === g.wild;
    const red = c.s === 'H' || c.s === 'D';
    return `<button class="rm-card ${red ? 'red' : ''} ${joker ? 'jk' : ''} ${opts.sel ? 'sel' : ''} ${opts.cls || ''}" data-card="${c.id}" ${opts.disabled ? 'disabled' : ''}>
      ${joker ? '<b>🃏</b><small>JOKER</small>' : `<b>${RANK(c.r)}</b><i>${SYM[c.s]}</i>`}${wild ? '<em>J</em>' : ''}</button>`;
  }
  App.registerGame('rummy', {
    mount(c, a) { app = a; el = c; sel = new Set(); },
    highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
    tag: (g, id) => {
      if (!g?.status || g.phase === 'over') return '';
      const st = g.status[id];
      if (st === 'dropped') return '🏳️ dropped';
      if (st === 'wrong') return '❌ out';
      if (g.phase === 'show') return `${g.result.pts[id]} pts`;
      return `🂠 ${g.counts[id]}`;
    },
    myTurn: (g) => g.phase === 'play' && g.seats[g.turn] === App.pid,
    update(g) {
      if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Rummy'); app.bindResults(el); return; }
      if (g.phase === 'show') return show(g);
      const me = app.pid, myTurn = g.seats[g.turn] === me && g.status[me] === 'in';
      const all = (g.hand || []).flatMap((grp) => grp.cards);
      sel = new Set([...sel].filter((id) => all.some((c) => c.id === id)));
      const out = g.status[me] && g.status[me] !== 'in';
      const status = out ? (g.status[me] === 'dropped' ? '🏳️ You dropped. Watching this deal.' : '❌ Wrong declaration. Watching this deal.')
        : myTurn ? (g.hasDrawn ? '<span class="you">Discard a card, or declare</span>' : '<span class="you">Your turn: draw a card</span>')
          : `${app.pname(g.seats[g.turn])}’s turn`;
      const one = sel.size === 1 ? [...sel][0] : null;
      el.innerHTML = `<div class="rm">
        <p class="status">🃏 Deal ${g.deal}/${g.deals} · ${status} ${app.timer(g.endsAt)}</p>
        <div class="rm-table">
          <div class="rm-pile"><small>Wild joker</small>${card(g.wildCard, g, { disabled: true, cls: 'wildc' })}</div>
          <div class="rm-pile"><small>Deck (${g.deckLeft})</small><button class="rm-card back" data-draw="closed" ${myTurn && !g.hasDrawn ? '' : 'disabled'}>🂠</button></div>
          <div class="rm-pile"><small>Open pile</small>${g.open ? card(g.open, g, { disabled: !(myTurn && !g.hasDrawn && g.canTakeOpen), cls: 'open-top' }) : card(null, g)}</div>
        </div>
        ${g.last ? `<p class="muted rm-last">${app.pname(g.last.pid)} threw ${g.last.card.s === 'J' ? '🃏' : RANK(g.last.card.r) + SYM[g.last.card.s]}</p>` : ''}
        ${g.hand ? `<div class="rm-hand">${g.hand.map((grp, gi) => `<div class="rm-group ${grp.kind ? 'ok' : ''}" data-group="${gi}">
            <div class="rm-cards">${grp.cards.map((c) => card(c, g, { sel: sel.has(c.id) })).join('')}</div>
            <small>${grp.kind ? KIND[grp.kind] : grp.cards.length >= 3 ? '✗ Not a valid group' : '·'}</small></div>`).join('')}</div>
          <p class="muted rm-pts">Points if someone declares now: <b>${g.myPts}</b> · need 2 sequences, 1 pure</p>
          <div class="rm-actions">
            <button class="btn small" data-group-btn ${sel.size >= 1 ? '' : 'disabled'}>📦 Group selected</button>
            <button class="btn small" data-auto>✨ Auto-arrange</button>
            ${myTurn && g.hasDrawn ? `<button class="btn small primary" data-discard ${one !== null ? '' : 'disabled'}>🗑️ Discard</button>
              <button class="btn small good" data-declare ${one !== null ? '' : 'disabled'}>🏁 Declare</button>` : ''}
            ${myTurn && !g.hasDrawn ? '<button class="btn small ghost" data-drop>🏳️ Drop</button>' : ''}
          </div>` : '<p class="muted">You’re watching this deal.</p>'}
      </div>`;
      el.querySelectorAll('.rm-hand [data-card]').forEach((b) => (b.onclick = () => {
        const id = Number(b.dataset.card);
        if (sel.has(id)) sel.delete(id); else sel.add(id);
        this.update(g);
      }));
      el.querySelectorAll('[data-draw], .open-top:not(:disabled)').forEach((b) => (b.onclick = () => { app.action({ type: 'draw', from: b.dataset.draw ? 'closed' : 'open' }); Sfx.play('card'); }));
      el.querySelector('[data-group-btn]')?.addEventListener('click', () => {
        const groups = g.hand.map((grp) => grp.cards.filter((c) => !sel.has(c.id)).map((c) => c.id)).filter((x) => x.length);
        groups.push([...sel]);
        sel = new Set();
        app.action({ type: 'arrange', groups });
      });
      el.querySelector('[data-auto]')?.addEventListener('click', () => { sel = new Set(); app.action({ type: 'auto' }); });
      el.querySelector('[data-discard]')?.addEventListener('click', () => { app.action({ type: 'discard', card: one }); sel = new Set(); Sfx.play('card'); });
      el.querySelector('[data-declare]')?.addEventListener('click', () => {
        if (!confirm('Declare? The selected card is your finishing discard. A wrong declaration costs 80 points!')) return;
        app.action({ type: 'declare', card: one }); sel = new Set();
      });
      el.querySelector('[data-drop]')?.addEventListener('click', () => confirm('Drop out of this deal? (20 points before your first draw, 40 after)') && app.action({ type: 'drop' }));
    },
  });
  function show(g) {
    el.innerHTML = `<div class="rm"><p class="status">🏁 ${app.pname(g.result.winner)} wins the deal · ${app.esc(g.result.how)} ${app.timer(g.endsAt)}</p>
      ${g.seats.map((id) => `<div class="rm-show"><h4>${app.pname(id)} · <span class="${id === g.result.winner ? 'you' : ''}">${g.result.pts[id]} pts</span></h4>
        <div class="rm-hand small">${g.shown[id].map((grp) => `<div class="rm-group ${grp.kind ? 'ok' : ''}"><div class="rm-cards">${grp.cards.map((c) => card(c, g, { disabled: true })).join('')}</div></div>`).join('')}</div></div>`).join('')}</div>`;
  }
})();
