/* Business Board UI: ring board, tap a square for details, roll/buy/build, and trade with friends. */
(() => {
  let app, el, focus = null, tradeOpen = false, tradeDraft = null, lastRoll = 0;
  const rupee = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
  const ICON = { start: '🏁', chance: '❓', tax: '🧾', jail: '🚔', free: '☕', gotojail: '👮', transport: '🚆', utility: '⚡' };
  const TICON = { 'Rajdhani Express': '🚆', Metro: '🚇', Airport: '✈️', Port: '🚢' };
  // Square index → grid cell (9×9 ring, START bottom-right, going clockwise).
  function rc(i) {
    if (i <= 8) return [8, 8 - i];
    if (i <= 16) return [8 - (i - 8), 0];
    if (i <= 24) return [0, i - 16];
    return [i - 24, 8];
  }
  const DICE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

  function tile(g, b, i) {
    const [r, c] = rc(i);
    const owner = b.owner ? app.player(b.owner) : null;
    const here = g.seats.filter((id) => !g.broke[id] && g.pos[id] === i);
    const icon = b.type === 'transport' ? TICON[b.name] : ICON[b.type] || '';
    return `<button class="bb-sq ${b.type} ${focus === i ? 'focus' : ''} ${[0, 8, 16, 24].includes(i) ? 'corner' : ''}" style="grid-row:${r + 1};grid-column:${c + 1};${owner ? `--own:${owner.color}` : ''}" data-sq="${i}">
      ${b.color ? `<i class="band" style="background:${b.color}"></i>` : ''}
      <span class="nm">${icon ? `<em>${icon}</em>` : ''}${app.esc(b.type === 'city' || [0, 8, 16, 24].includes(i) ? b.name : b.type === 'chance' ? '' : b.name.split(' ')[0])}</span>
      ${b.houses ? `<span class="hs">${b.houses === 4 ? '🏨' : '🏠'.repeat(b.houses)}</span>` : b.price && !b.owner ? `<span class="pr">${b.price >= 1000 ? `${b.price / 1000}k` : b.price}</span>` : ''}
      ${owner ? '<span class="own"></span>' : ''}
      ${here.length ? `<span class="tokens">${here.map((id) => `<b style="background:${app.player(id)?.color || '#888'}">${app.esc(app.player(id)?.name?.[0] || '?')}</b>`).join('')}</span>` : ''}</button>`;
  }

  function detail(g) {
    if (focus === null) return '';
    const b = g.board[focus], me = app.pid, myTurn = g.seats[g.turn] === me;
    const rows = [];
    if (b.price) rows.push(`Price ${rupee(b.price)}`);
    if (b.type === 'city') rows.push(`Rent ${rupee(Math.round(b.price / 8))} · full group ×2 · houses ${rupee(b.house)} each`);
    if (b.type === 'transport') rows.push('Rent ₹250, doubling for each transport the owner has');
    if (b.type === 'utility') rows.push('Rent = ₹60 × dice roll');
    if (b.type === 'tax') rows.push(`Pay ${rupee(b.amount)}`);
    if (b.owner) rows.push(`Owner: <b>${app.pname(b.owner)}</b> · rent now ${b.type === 'utility' ? '₹60 × dice' : rupee(b.rent)}`);
    const canBuild = b.canBuild && myTurn && g.phase !== 'buy' && b.houses < 4;
    return `<div class="bb-detail">${b.color ? `<i class="band" style="background:${b.color}"></i>` : ''}<b>${app.esc(b.name)}</b>
      <p>${rows.join('<br>')}</p>
      ${b.owner === me && b.type === 'city' ? `<div class="bb-row">
        <button class="btn small" data-build ${canBuild ? '' : 'disabled'}>${b.houses === 3 ? '🏨 Build hotel' : '🏡 Build house'} (${rupee(b.house)})</button>
        <button class="btn small ghost" data-sell ${b.houses && myTurn ? '' : 'disabled'}>Sell house (+${rupee(b.house / 2)})</button></div>
        ${b.canBuild ? '' : '<p class="muted">Own the whole colour group to build.</p>'}` : ''}</div>`;
  }

  function tradeSheet(g) {
    const me = app.pid;
    const t = tradeDraft;
    const others = g.seats.filter((id) => id !== me && !g.broke[id]);
    if (!t.to) t.to = others[0];
    const props = (id) => g.board.map((b, i) => ({ b, i })).filter(({ b }) => b.owner === id && b.price);
    const list = (id, key) => props(id).map(({ b, i }) => `<label class="bb-chip"><input type="checkbox" data-t="${key}" value="${i}" ${t[key].props.includes(i) ? 'checked' : ''} ${b.houses ? 'disabled' : ''}>
      <i style="background:${b.color || '#868e96'}"></i>${app.esc(b.name)}</label>`).join('') || '<p class="muted">Nothing to trade</p>';
    return `<div class="bb-trade"><h4>🤝 Make a deal</h4>
      <div class="bb-row">${others.map((id) => `<button class="btn small ${t.to === id ? 'primary' : ''}" data-to="${id}">${app.pname(id)}</button>`).join('')}</div>
      <div class="bb-cols"><div><h5>You give</h5>${list(me, 'give')}<input type="number" min="0" step="100" data-cash="give" value="${t.give.cash || ''}" placeholder="+ cash ₹" /></div>
        <div><h5>You get</h5>${list(t.to, 'get')}<input type="number" min="0" step="100" data-cash="get" value="${t.get.cash || ''}" placeholder="+ cash ₹" /></div></div>
      <div class="bb-row"><button class="btn primary" data-send-trade>Send offer</button><button class="btn ghost" data-close-trade>Cancel</button></div></div>`;
  }

  App.registerGame('business', {
    mount(c, a) { app = a; el = c; focus = null; tradeOpen = false; },
    highlight: (g) => (g?.phase !== 'over' ? [g.seats[g.turn]] : []),
    tag: (g, id) => (!g?.cash || g.phase === 'over' ? '' : g.broke[id] ? '💸 bankrupt' : `${rupee(g.cash[id])}${g.jail[id] ? ' 🚔' : ''}`),
    myTurn: (g) => g.phase !== 'over' && g.seats[g.turn] === App.pid,
    update(g) {
      if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Business tycoons'); app.bindResults(el); return; }
      const me = app.pid, myTurn = g.seats[g.turn] === me, playing = g.seats.includes(me) && !g.broke[me];
      const cur = g.seats[g.turn];
      const here = g.board[g.pos[cur]];
      if (g.rollNo !== lastRoll) { if (lastRoll) Sfx.play('dice'); lastRoll = g.rollNo; }
      const t = g.trade;
      const incoming = t && t.to === me;
      const tradeTxt = t ? `${t.give.props.map((i) => g.board[i].name).concat(t.give.cash ? [rupee(t.give.cash)] : []).join(', ') || 'nothing'} ⇄ ${t.get.props.map((i) => g.board[i].name).concat(t.get.cash ? [rupee(t.get.cash)] : []).join(', ') || 'nothing'}` : '';
      // Keep the scroll position of the stage steady across updates.
      el.innerHTML = `<div class="bb">
        <div class="bb-board">${g.board.map((b, i) => tile(g, b, i)).join('')}
          <div class="bb-center">
            <div class="bb-dice">${DICE[g.dice[0]]}${DICE[g.dice[1]]}</div>
            <p class="bb-turn">${myTurn ? '<span class="you">Your turn</span>' : `${app.pname(cur)}’s turn`} ${app.timer(g.endsAt)}</p>
            <p class="muted bb-round">Round ${Math.min(g.round, g.rounds)}/${g.rounds}</p>
            ${g.card ? `<div class="bb-card" data-n="${g.card.n}">❓ ${app.esc(g.card.text)}</div>` : ''}
            <div class="bb-log">${g.log.slice(0, 4).map((l) => `<div>${app.esc(l)}</div>`).join('')}</div>
          </div></div>
        ${incoming ? `<div class="bb-offer">🤝 <b>${app.pname(t.from)}</b> offers: ${app.esc(tradeTxt)}
          <div class="bb-row"><button class="btn small primary" data-accept>Accept</button><button class="btn small ghost" data-decline>Decline</button></div></div>`
          : t ? `<p class="muted bb-pending">🤝 ${app.pname(t.from)} → ${app.pname(t.to)}: ${app.esc(tradeTxt)} ${t.from === me ? '<button class="btn small ghost" data-decline>Cancel</button>' : ''}</p>` : ''}
        <div class="bb-actions">
          ${myTurn && g.phase === 'roll' ? `<button class="btn primary" data-roll>🎲 Roll</button>${g.jail[me] ? `<button class="btn small" data-payjail ${g.cash[me] >= 500 ? '' : 'disabled'}>Pay ₹500 to leave jail</button>` : ''}` : ''}
          ${myTurn && g.phase === 'buy' ? `<button class="btn primary" data-buy ${g.cash[me] >= here.price ? '' : 'disabled'}>Buy ${app.esc(here.name)} · ${rupee(here.price)}</button><button class="btn ghost" data-pass>Pass</button>` : ''}
          ${myTurn && g.phase === 'end' ? '<button class="btn primary" data-end>End turn ✔</button>' : ''}
          ${playing && !t ? '<button class="btn small" data-open-trade>🤝 Trade</button>' : ''}
        </div>
        ${tradeOpen && playing && !t ? tradeSheet(g) : ''}
        ${detail(g)}
        <div class="bb-money">${g.seats.map((id) => `<span class="${g.broke[id] ? 'broke' : ''} ${id === cur ? 'cur' : ''}"><b style="background:${app.player(id)?.color || '#888'}"></b>${app.pname(id)} ${g.broke[id] ? '💸' : rupee(g.cash[id])}</span>`).join('')}</div>
        <p class="muted bb-help">Tap any square for details. Own a full colour group to double rent and build houses.</p>
      </div>`;
      const act = (type, extra) => () => app.action({ type, ...extra });
      el.querySelectorAll('[data-sq]').forEach((b) => (b.onclick = () => { focus = focus === Number(b.dataset.sq) ? null : Number(b.dataset.sq); this.update(g); }));
      el.querySelector('[data-roll]')?.addEventListener('click', act('roll'));
      el.querySelector('[data-payjail]')?.addEventListener('click', act('payJail'));
      el.querySelector('[data-buy]')?.addEventListener('click', () => { app.action({ type: 'buy' }); Sfx.play('good'); });
      el.querySelector('[data-pass]')?.addEventListener('click', act('pass'));
      el.querySelector('[data-end]')?.addEventListener('click', act('end'));
      el.querySelector('[data-build]')?.addEventListener('click', act('build', { sq: focus }));
      el.querySelector('[data-sell]')?.addEventListener('click', act('sell', { sq: focus }));
      el.querySelector('[data-accept]')?.addEventListener('click', act('tradeReply', { accept: true }));
      el.querySelector('[data-decline]')?.addEventListener('click', act('tradeReply', { accept: false }));
      el.querySelector('[data-open-trade]')?.addEventListener('click', () => { tradeOpen = !tradeOpen; tradeDraft = { to: null, give: { props: [], cash: 0 }, get: { props: [], cash: 0 } }; this.update(g); });
      if (tradeOpen && tradeDraft) {
        el.querySelectorAll('[data-to]').forEach((b) => (b.onclick = () => { tradeDraft.to = b.dataset.to; tradeDraft.get.props = []; this.update(g); }));
        el.querySelectorAll('[data-t]').forEach((x) => (x.onchange = () => {
          const side = tradeDraft[x.dataset.t], i = Number(x.value);
          side.props = x.checked ? [...side.props, i] : side.props.filter((p) => p !== i);
        }));
        el.querySelectorAll('[data-cash]').forEach((x) => (x.oninput = () => { tradeDraft[x.dataset.cash].cash = Math.max(0, Number(x.value) || 0); }));
        el.querySelector('[data-close-trade]')?.addEventListener('click', () => { tradeOpen = false; this.update(g); });
        el.querySelector('[data-send-trade]')?.addEventListener('click', () => { app.action({ type: 'trade', ...tradeDraft }); tradeOpen = false; });
      }
    },
  });
})();
