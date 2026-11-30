/* Carrom: rotate the board so your side is at the bottom; slide to place the striker, drag back to aim & shoot. */
(() => {
  const P = window.CarromPhysics;
  const SIZE = 600;
  let app, el, cv, ctx, game = null, seenShot = 0, anim = null, t = 0.5, aim = null, ro = null;
  const COL = { w: '#f8f0dc', b: '#2b2b2b', q: '#e03131', s: '#4dabf7' };

  // Board → view coordinates (so my baseline is at the bottom) and back.
  const side = () => (game?.mySeat >= 0 ? game.mySide : 0);
  const toView = (x, y) => [[x, y], [1 - x, 1 - y], [y, 1 - x], [1 - y, x]][side()];
  const fromView = (a, b) => [[a, b], [1 - a, 1 - b], [1 - b, a], [b, 1 - a]][side()];
  const vecFromView = (a, b) => [[a, b], [-a, -b], [-b, a], [b, -a]][side()];

  function drawBoard(pieces, striker) {
    if (!ctx) return;
    const s = SIZE;
    ctx.fillStyle = '#4a2c1d'; ctx.fillRect(0, 0, s, s);
    const pad = 0; // the playing surface fills the canvas; the frame is CSS
    ctx.fillStyle = '#f1d5a5'; ctx.fillRect(pad, pad, s - pad * 2, s - pad * 2);
    ctx.strokeStyle = '#7a4b2a'; ctx.lineWidth = 2;
    // Baselines on all four sides
    for (let k = 0; k < 4; k++) {
      const a = P.strikerAt(k, 0), b = P.strikerAt(k, 1);
      const [ax, ay] = toView(...a), [bx, by] = toView(...b);
      const off = 0.018;
      const nx = ay === by ? 0 : 1, ny = ay === by ? 1 : 0;
      for (const o of [-off, off]) { ctx.beginPath(); ctx.moveTo((ax + nx * o) * s, (ay + ny * o) * s); ctx.lineTo((bx + nx * o) * s, (by + ny * o) * s); ctx.stroke(); }
      for (const [ex, ey] of [[ax, ay], [bx, by]]) { ctx.beginPath(); ctx.arc(ex * s, ey * s, off * s, 0, Math.PI * 2); ctx.fillStyle = '#c92a2a'; ctx.fill(); ctx.stroke(); }
    }
    // Centre circles
    ctx.beginPath(); ctx.arc(s / 2, s / 2, 0.13 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(s / 2, s / 2, 0.03 * s, 0, Math.PI * 2); ctx.strokeStyle = '#c92a2a'; ctx.stroke();
    // Pockets
    for (const [px, py] of P.POCKETS) {
      const [vx, vy] = toView(px, py);
      ctx.beginPath(); ctx.arc(vx * s, vy * s, P.POCKET_R * s, 0, Math.PI * 2); ctx.fillStyle = '#1a1a1a'; ctx.fill();
    }
    const disc = (x, y, r, kind) => {
      const [vx, vy] = toView(x, y);
      const g = ctx.createRadialGradient((vx - r * 0.3) * s, (vy - r * 0.3) * s, r * s * 0.1, vx * s, vy * s, r * s);
      g.addColorStop(0, kind === 'b' ? '#666' : '#fff'); g.addColorStop(1, COL[kind]);
      ctx.beginPath(); ctx.arc(vx * s, vy * s, r * s, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#0006'; ctx.stroke();
      ctx.beginPath(); ctx.arc(vx * s, vy * s, r * s * 0.6, 0, Math.PI * 2); ctx.strokeStyle = kind === 'b' ? '#fff3' : '#0002'; ctx.stroke();
    };
    pieces.forEach((p) => { if (p && !p.in) disc(p.x, p.y, p.kind === 's' ? P.STRIKER_R : P.COIN_R, p.kind); });
    if (striker) {
      disc(striker[0], striker[1], P.STRIKER_R, 's');
      if (aim) {
        const [sx, sy] = toView(...striker);
        const len = Math.min(1, aim.power) * 0.35;
        ctx.setLineDash([8, 8]); ctx.lineWidth = 3; ctx.strokeStyle = '#1971c2cc';
        ctx.beginPath(); ctx.moveTo(sx * s, sy * s); ctx.lineTo((sx + aim.dx * len) * s, (sy + aim.dy * len) * s); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `hsl(${120 - aim.power * 120}, 80%, 45%)`;
        ctx.fillRect(sx * s - 30, sy * s + 34, 60 * Math.min(1, aim.power), 7);
      }
    }
  }

  const myTurn = () => game?.phase === 'play' && game.seats[game.turn] === app.pid && !anim;
  function strikerPos() {
    if (!myTurn()) return null;
    return P.freeSpot(game.pieces, ...P.strikerAt(game.mySide, t), P.STRIKER_R);
  }
  const redraw = () => { if (game && !anim) drawBoard(game.pieces, strikerPos()); };

  function replay(shot, done) {
    const res = P.simulate(shot.before, { frames: true });
    const ids = shot.before;
    let i = 0;
    cancelAnimationFrame(anim);
    const tick = () => {
      const f = res.frames[i];
      drawBoard(ids.map((p, k) => (f[k] ? { ...p, x: f[k][0], y: f[k][1], in: false } : null)));
      i += 1;
      if (i < res.frames.length) anim = requestAnimationFrame(tick);
      else { anim = null; done(); }
    };
    if (shot.pocketed.length) setTimeout(() => Sfx.play('pop'), 300);
    anim = requestAnimationFrame(tick);
  }

  function pointer(e) {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  function onDown(e) {
    if (!myTurn()) return;
    const [a, b] = pointer(e);
    const sp = strikerPos();
    const [sx, sy] = toView(...sp);
    if (Math.hypot(a - sx, b - sy) < 0.09) { aim = { from: [sx, sy], dx: 0, dy: -1, power: 0 }; cv.setPointerCapture(e.pointerId); }
    else if (b > 0.75) { // tap near your baseline to slide the striker there
      t = Math.min(1, Math.max(0, (a - P.LINE_MIN) / (P.LINE_MAX - P.LINE_MIN)));
      el.querySelector('[data-pos]').value = String(Math.round(t * 1000));
      redraw();
    }
  }
  function onMove(e) {
    if (!aim) return;
    const [a, b] = pointer(e);
    // Slingshot: pull back from the striker; the shot goes the opposite way.
    const dx = aim.from[0] - a, dy = aim.from[1] - b, d = Math.hypot(dx, dy);
    if (d < 0.005) return;
    aim.dx = dx / d; aim.dy = dy / d; aim.power = Math.min(1, d / 0.3);
    redraw();
  }
  function onUp() {
    if (!aim) return;
    const a = aim;
    aim = null;
    if (a.power < 0.08) { redraw(); return; }
    const speed = 0.35 + a.power * (P.MAX_SPEED - 0.35);
    const [vx, vy] = vecFromView(a.dx * speed, a.dy * speed);
    app.action({ type: 'shoot', t, vx, vy });
    Sfx.play('card');
  }

  App.registerGame('carrom', {
    mount(c, a) {
      app = a; el = c; seenShot = 0; anim = null; aim = null; t = 0.5;
      el.innerHTML = `<div class="cr">
        <p class="status" data-status></p>
        <div class="cr-board"><canvas width="${SIZE}" height="${SIZE}"></canvas></div>
        <div class="cr-controls" data-controls><input type="range" min="0" max="1000" value="500" data-pos aria-label="Striker position" />
          <p class="muted">Slide to place the striker · drag back from it and let go to shoot</p></div>
        <div data-info></div></div>`;
      cv = el.querySelector('canvas'); ctx = cv.getContext('2d');
      cv.addEventListener('pointerdown', onDown);
      cv.addEventListener('pointermove', onMove);
      cv.addEventListener('pointerup', onUp);
      cv.addEventListener('pointercancel', () => { aim = null; redraw(); });
      el.querySelector('[data-pos]').oninput = (e) => { t = Number(e.target.value) / 1000; redraw(); };
    },
    unmount() { cancelAnimationFrame(anim); anim = null; ro?.disconnect(); game = null; },
    highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
    tag: (g, id) => (g?.phase === 'play' && g.seats[g.turn] === id ? '🎯 shooting' : g?.queenPending === id ? '👑 cover!' : ''),
    myTurn: (g) => g.phase === 'play' && g.seats[g.turn] === App.pid,
    update(g) {
      const first = !game;
      game = g;
      if (g.phase === 'over') {
        const show = () => { el.innerHTML = app.resultsHtml(g.results, '🏆 Carrom'); app.bindResults(el); };
        if (g.shot && g.shot.no !== seenShot && !first) { seenShot = g.shot.no; replay(g.shot, show); } else show();
        return;
      }
      const statusEl = el.querySelector('[data-status]');
      const info = () => {
        const L = g.lastGain;
        statusEl.innerHTML = `${g.practice ? `🎯 Practice · shot ${g.shots + 1} · ` : ''}${myTurn() ? '<span class="you">Your shot!</span>' : `${app.pname(g.seats[g.turn])}’s shot`} ${app.timer(g.endsAt)} · ⚪ ${g.left.w} ⚫ ${g.left.b}${g.left.q ? ' 🔴 1' : ''}`;
        const ctl = el.querySelector('[data-controls]');
        const wasHidden = ctl.classList.contains('hidden');
        ctl.classList.toggle('hidden', !myTurn());
        if (wasHidden && myTurn()) ctl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // small phones: bring the striker into view
        el.querySelector('[data-info]').innerHTML = `${L ? `<p class="muted cr-note">${app.pname(L.pid)}: ${L.pts > 0 ? `<b class="you">+${L.pts}</b>` : L.pts < 0 ? `<b>${L.pts}</b>` : 'no points'} ${L.coins.map((k) => ({ w: '⚪', b: '⚫', q: '🔴' }[k])).join('')}</p>` : ''}
          ${g.notes.map((n) => `<p class="muted cr-note">${app.esc(n)}</p>`).join('')}
          <p class="muted cr-note">⚪ 20 · ⚫ 10 · 🔴 50 (cover it!) · striker in a pocket −10</p>`;
      };
      if (g.shot && g.shot.no !== seenShot && !first) {
        seenShot = g.shot.no;
        statusEl.innerHTML = `🎯 ${app.pname(g.shot.by)} shoots…`;
        el.querySelector('[data-controls]').classList.add('hidden');
        replay(g.shot, () => this.update(game)); // show the newest state once the replay ends
      } else {
        if (g.shot) seenShot = g.shot.no;
        if (!anim) { info(); redraw(); }
      }
    },
  });
})();
