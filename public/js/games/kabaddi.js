/* Kabaddi Dash UI: raiders mash KABADDI! and tap defenders; defenders time their TACKLE. */
(() => {
  let app, el, game = null, raf = null, got = 0, lastKey = '';
  const TEAM = ['🔴 Red', '🔵 Blue'];

  // Animate the breath bar and tackle marker between server updates.
  function loop() {
    raf = requestAnimationFrame(loop);
    const g = game;
    if (!g?.raid || g.phase !== 'raid') return;
    const dt = performance.now() - got;
    const bar = el.querySelector('[data-breath]');
    if (bar) {
      const b = Math.max(0, g.raid.breath - (g.raid.drain * dt) / 1000);
      bar.style.width = `${b}%`;
      bar.classList.toggle('low', b < 30);
    }
    const m = g.raid.marker, mk = el.querySelector('[data-marker]');
    if (m && mk) {
      const x = (((m.phase + dt) % m.period) + m.period) % m.period / m.period;
      const pos = x < 0.5 ? x * 2 : 2 - x * 2;
      mk.style.left = `${pos * 100}%`;
      mk.classList.toggle('in', pos >= m.zone[0] && pos <= m.zone[1]);
    }
    const ex = el.querySelector('[data-tackle]');
    if (ex) ex.classList.toggle('hot', g.raid.exposedMs - dt > 0);
  }

  App.registerGame('kabaddi', {
    mount(c, a) { app = a; el = c; lastKey = ''; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); },
    unmount() { cancelAnimationFrame(raf); game = null; },
    highlight: (g) => (g?.raid && g.phase !== 'over' ? [g.raid.raider] : []),
    tag: (g, id) => {
      if (!g?.teams || g.phase === 'over') return '';
      const t = g.teams[id] === 0 ? '🔴' : '🔵';
      if (g.raid?.raider === id) return `${t} 🏃 raiding`;
      return `${t}${g.out.includes(id) ? ' ❌ out' : ''}${g.raid?.touches.includes(id) ? ' 👋 touched' : ''}`;
    },
    update(g) {
      game = g; got = performance.now();
      if (g.phase === 'over') { lastKey = 'over'; el.innerHTML = app.teamBar(g.teams, g.score) + app.resultsHtml(g.results, '🏆 Kabaddi Dash'); app.bindResults(el); return; }
      const me = app.pid, r = g.raid, myTeam = g.teams[me];
      const raider = r?.raider === me, defending = r && myTeam === 1 - r.team, out = g.out.includes(me);
      const defenders = Object.keys(g.teams).filter((id) => g.teams[id] === 1 - (r?.team ?? 0));
      const head = `${app.teamBar(g.teams, g.score)}<p class="status">Raid ${g.raidNo}/${g.raids} · ${r ? `${TEAM[r.team]} raiding: <b>${app.pname(r.raider)}</b>` : ''} ${app.timer(g.endsAt)}</p>`;
      if (g.phase === 'ready' || g.phase === 'result') {
        const L = g.lastResult;
        lastKey = '';
        el.innerHTML = `<div class="kb-dash">${head}
          ${g.phase === 'result' && L ? `<div class="kd-big">${L.how === 'home' ? (L.pts ? `🏃 +${L.pts} for ${TEAM[L.team]}` : '🏃 Back home, no points')
            : L.how === 'tackle' ? `🛑 TACKLE! ${app.pname(L.tackler)} +${L.pts}` : '😮‍💨 Out of breath!'}</div>` : `<div class="kd-big">${raider ? '🏃 You’re the raider! Get ready…' : defending ? '🛡️ Defend! Get ready to tackle' : '👀 Next raid…'}</div>`}
          <p class="muted kd-help">${raider ? 'Tap <b>KABADDI!</b> fast to keep breathing, tap defenders to touch them, then run home.' : defending ? 'When the raider reaches for someone or runs home, hit <b>TACKLE</b> with your marker in the green zone. Miss and you’re out!' : 'Cheer for your team!'}</p></div>`;
        return;
      }
      // Live raid: keep the layout stable so fast taps don't fight re-renders.
      const key = `${g.raidNo}${raider}${defending}${out}`;
      if (key !== lastKey) {
        lastKey = key;
        el.innerHTML = `<div class="kb-dash">${head.replace(/<p class="status">[\s\S]*<\/p>/, '<p class="status" data-st></p>')}
          <div class="kd-breath"><b data-breath></b><span>Breath</span></div>
          <div class="kd-court" data-court></div>
          <div data-ctl></div></div>`;
      }
      el.querySelector('[data-st]').innerHTML = `Raid ${g.raidNo}/${g.raids} · ${TEAM[r.team]}: <b>${app.pname(r.raider)}</b> ${r.returning ? '↩ running home!' : r.reaching ? `👋 reaching for ${app.pname(r.reaching)}!` : ''} ${app.timer(g.endsAt)}`;
      el.querySelector('.team-bar')?.replaceWith(Object.assign(document.createElement('div'), { innerHTML: app.teamBar(g.teams, g.score) }).firstChild);
      el.querySelector('[data-court]').innerHTML = defenders.map((id) => {
        const isOut = g.out.includes(id), touched = r.touches.includes(id), reach = r.reaching === id;
        return `<button class="kd-def ${isOut ? 'out' : ''} ${touched ? 'touched' : ''} ${reach ? 'reach' : ''}" data-id="${id}" ${raider && !isOut && !touched && !r.reaching && !r.returning ? '' : 'disabled'}>
          ${app.avatar(app.player(id) || { name: '?', color: '#888' }, 30)}<span>${app.pname(id)}</span><small>${isOut ? '❌ out' : touched ? '👋 touched' : reach ? '…' : ''}</small></button>`;
      }).join('') || '<p class="muted">No defenders standing!</p>';
      const ctl = el.querySelector('[data-ctl]');
      const ctlKey = raider ? `r${!!r.returning}` : defending && !out ? `d${r.tried}` : 'w';
      if (ctl.dataset.k !== ctlKey) {
        ctl.dataset.k = ctlKey;
        ctl.innerHTML = raider ? `<div class="kd-raid"><button class="kd-chant" data-chant>KABADDI!</button>
            <button class="btn ${r.touches.length ? 'primary' : ''}" data-home ${r.returning ? 'disabled' : ''}>${r.returning ? '↩ Running…' : `↩ Run home (${r.touches.length})`}</button></div>`
          : defending && !out ? `<div class="kd-def-ctl"><div class="kd-meter"><i style="left:${36}%;width:${28}%"></i><b data-marker></b></div>
            <button class="kd-tackle" data-tackle ${r.tried ? 'disabled' : ''}>${r.tried ? 'Tried!' : '🛑 TACKLE'}</button></div>`
            : `<p class="muted" style="text-align:center">${out ? '❌ You’re out. You’ll come back when your team scores.' : '📣 Your teammate is raiding!'}</p>`;
        ctl.querySelector('[data-chant]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); app.action({ type: 'chant' }); navigator.vibrate?.(8); });
        ctl.querySelector('[data-home]')?.addEventListener('click', () => app.action({ type: 'home' }));
        ctl.querySelector('[data-tackle]')?.addEventListener('pointerdown', (e) => { e.preventDefault(); app.action({ type: 'tackle' }); Sfx.play('pop'); });
      } else if (raider) {
        const h = ctl.querySelector('[data-home]');
        if (h && !r.returning) { h.textContent = `↩ Run home (${r.touches.length})`; h.classList.toggle('primary', r.touches.length > 0); }
      }
      el.querySelectorAll('.kd-def:not(:disabled)').forEach((b) => (b.onclick = () => { app.action({ type: 'touch', id: b.dataset.id }); Sfx.play('card'); }));
    },
  });
})();
