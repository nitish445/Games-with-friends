/* Party games: Dumb Charades, Truth or Dare, Never Have I Ever, Mafia. */
(() => {
  // ---------- Dumb Charades ----------
  (() => {
    let app, el;
    // One persistent <video> for the actor's camera, moved into each re-render (so it never flickers).
    const camEl = document.createElement('video');
    camEl.className = 'ch-cam';
    camEl.autoplay = true;
    camEl.playsInline = true;
    camEl.muted = true; // their voice already plays through the call
    function placeCam(g) {
      const slot = el.querySelector('[data-cam]');
      if (!slot) return;
      const s = Call.streamOf(g.actor);
      if (s && Call.camOf(g.actor)) {
        if (camEl.srcObject !== s) camEl.srcObject = s;
        camEl.classList.toggle('mirror', g.actor === app.pid);
        camEl.classList.toggle('self', g.actor === app.pid); // the actor only needs a small preview of themselves
        slot.appendChild(camEl);
        camEl.play().catch(() => {});
      }
    }
    App.registerGame('charades', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.actor ? [g.actor] : []),
      tag(g, id) {
        if (!g || g.phase === 'over') return g?.teams ? ['🔴', '🔵'][g.teams[id]] || '' : '';
        if (id === g.actor) return '🎭 acting';
        if (g.teams && g.guessed.includes(id)) return `${['🔴', '🔵'][g.teams[id]]} ✅ got it`;
        if (g.teams) return ['🔴 Red', '🔵 Blue'][g.teams[id]] || '';
        return g.guessed.includes(id) ? '✅ got it' : '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.teamBar(g.teams, g.teamScores) + app.resultsHtml(g.results, '🏆 Charades champions'); app.bindResults(el); return; }
        const me = app.pid, actor = app.pname(g.actor), isActor = g.actor === me;
        const spaced = (t) => app.esc(t).replace(/ /g, '&nbsp;&nbsp;&nbsp;').split('').join('');
        let body = '';
        if (g.phase === 'pick') {
          body = isActor
            ? `<h3 class="ch-head">Pick something to act 🎭</h3><div class="ch-choices">${g.choices.map((c, i) => `
                <button class="ch-choice" data-choose="${i}"><small>${app.esc(c.category)}</small>${app.esc(c.title)}</button>`).join('')}</div>`
            : `<div class="ch-big">🎭</div><h3 class="ch-head">${actor} is picking what to act…</h3><p class="muted">Get ready to guess! Watch them on your video call.</p>`;
        } else if (g.phase === 'act' || g.phase === 'reveal') {
          const latest = g.hints[g.hints.length - 1];
          const fresh = latest && Date.now() - latest.at < 8000;
          const titleBox = isActor || g.phase === 'reveal'
            ? `<div class="ch-title ${isActor && g.phase === 'act' ? 'pinned' : ''}"><small>${g.phase === 'reveal' ? 'It was' : `Act this (${app.esc(g.category)}):`}</small>${app.esc(g.title)}</div>`
            : g.knows
              ? `<div class="ch-title got"><small>You got it! 🎉</small>${app.esc(g.title)}</div>`
              : g.canGuess
                ? `<div class="ch-title mask"><small>${app.esc(g.category)} · ${g.words} word${g.words > 1 ? 's' : ''} · guess in chat 👇</small>${spaced(g.title)}</div>`
                : `<div class="ch-title mask"><small>Other team’s turn: watch and wait 👀 · ${g.words} word${g.words > 1 ? 's' : ''}</small>${spaced(g.title)}</div>`;
          const hintSign = latest ? `<div class="ch-sign ${fresh ? 'pop' : ''}" data-hint-at="${latest.at}">${app.esc(latest.label)}</div>` : '';
          const history = g.hints.length > 1 ? `<div class="ch-history">${g.hints.slice(0, -1).reverse().map((h) => `<span>${app.esc(h.label)}</span>`).join('')}</div>` : '';
          let controls = '';
          if (isActor && g.phase === 'act') {
            const words = Array.from({ length: g.words }, (_, i) => `<button class="btn small" data-hint="word" data-n="${i + 1}">Word ${i + 1}</button>`).join('');
            const syl = [1, 2, 3, 4].map((n) => `<button class="btn small" data-hint="syllables" data-n="${n}">${n} syl.</button>`).join('');
            controls = `<div class="ch-controls">
              <p class="muted">Act it out on camera, no talking! Tap a sign to flash it on everyone’s screen:</p>
              <div class="ch-row">${['movie', 'action', 'sounds', 'small', 'whole'].map((k) => `<button class="btn small" data-hint="${k}">${{ movie: '🎬 Movie', action: '🙌 Action', sounds: '👂 Sounds like', small: '🤏 Small word', whole: '🌍 Whole thing' }[k]}</button>`).join('')}</div>
              <div class="ch-row">${words}</div>
              <div class="ch-row">${syl}<button class="btn small" data-hint="close">🔥 Close!</button><button class="btn small" data-hint="nope">🙅 Nope</button></div>
              <button class="btn small ghost" data-skip>Give up this one</button></div>`;
          } else if (g.phase === 'reveal') {
            controls = `<p class="muted">${g.guessed.length ? `Got it: ${g.guessed.map((id) => app.pname(id)).join(', ')}` : 'Nobody got it 😅'}</p>`;
          } else {
            controls = `<p class="muted">${actor} is acting 🎭 Watch, then type your guesses in the chat.</p>`;
          }
          // The actor on camera, big, while they act.
          let cam = '';
          if (g.phase === 'act') {
            if (Call.camOf(g.actor)) cam = '<div class="ch-cam-slot" data-cam></div>';
            else if (isActor) cam = `<button class="btn primary ch-cam-btn" data-cam-on>📹 ${Call.inCall ? 'Turn on your camera' : 'Join with video'} so everyone can watch you act</button>`;
            else if (!Call.inCall) cam = '<p class="muted ch-cam-tip">📞 Tip: join the call (top bar) to watch the actor live!</p>';
          }
          // The actor needs the hint signs first; guessers want the actor's video first.
          body = isActor ? `${titleBox}${hintSign}${controls}${cam}${history}` : `${cam}${hintSign}${titleBox}${history}${controls}`;
        }
        el.innerHTML = `<div class="charades">${app.teamBar(g.teams, g.teamScores)}
          <p class="status">Round ${g.round}/${g.rounds} · ${actor}${isActor ? ' (you)' : ''} ${g.phase === 'over' ? '' : app.timer(g.endsAt)}</p>${body}</div>`;
        el.querySelectorAll('[data-choose]').forEach((b) => (b.onclick = () => app.action({ type: 'choose', index: Number(b.dataset.choose) })));
        el.querySelectorAll('[data-hint]').forEach((b) => (b.onclick = () => app.action({ type: 'hint', kind: b.dataset.hint, n: Number(b.dataset.n) || undefined })));
        el.querySelector('[data-skip]')?.addEventListener('click', () => confirm('Give up on this one?') && app.action({ type: 'skip' }));
        el.querySelector('[data-cam-on]')?.addEventListener('click', () => Call.enableCam());
        placeCam(g);
      },
    });
  })();

  // ---------- Truth or Dare ----------
  (() => {
    let app, el, shownAngle = null;
    const BOTTLE = `<svg viewBox="0 0 40 120" class="bottle-svg"><defs><linearGradient id="bg1" x1="0" x2="1"><stop offset="0" stop-color="#2f9e44"/><stop offset=".5" stop-color="#69db7c"/><stop offset="1" stop-color="#2b8a3e"/></linearGradient></defs>
      <rect x="15" y="2" width="10" height="8" rx="2" fill="#fcc419"/><path d="M15 10h10v22c0 6 11 12 11 24v56a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6V56c0-12 11-18 11-24z" fill="url(#bg1)"/>
      <rect x="8" y="64" width="24" height="26" rx="3" fill="#fff" opacity=".85"/><text x="20" y="81" font-size="10" text-anchor="middle" font-weight="900" fill="#2b8a3e">T|D</text></svg>`;
    App.registerGame('truthdare', {
      mount(c, a) { app = a; el = c; shownAngle = null; },
      highlight: (g) => (g?.target ? [g.target] : g?.spinner ? [g.spinner] : []),
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (id === g.target && g.phase !== 'spin') return '🎯 in the hot seat';
        if (id === g.spinner && g.phase === 'spin') return '🍾 spinning';
        return '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Bravest players'); app.bindResults(el); return; }
        const me = app.pid;
        const n = g.seats.length;
        const seats = g.seats.map((id, i) => {
          const a = (2 * Math.PI * i) / n - Math.PI / 2;
          const x = 50 + 41 * Math.cos(a), y = 50 + 41 * Math.sin(a);
          const p = app.player(id);
          const cls = [id === g.target && g.phase !== 'spinning' && g.phase !== 'spin' ? 'hot' : '', id === g.spinner && g.phase === 'spin' ? 'spinner' : ''].join(' ');
          return `<div class="td-seat ${cls}" style="left:${x}%;top:${y}%">${app.avatar(p, 38)}<span>${app.esc(p?.name || '?')}</span></div>`;
        }).join('');
        let panel = '';
        if (g.phase === 'spin') {
          panel = g.spinner === me
            ? `<button class="btn primary big td-spin" data-spin>🍾 Spin the bottle!</button>`
            : `<p class="status">${app.pname(g.spinner)} is about to spin… ${app.timer(g.endsAt)}</p>`;
        } else if (g.phase === 'spinning') {
          panel = '<p class="status">Spinning… 🌀</p>';
        } else if (g.phase === 'choose') {
          panel = g.target === me
            ? `<p class="status"><span class="you">It’s you!</span> Truth or Dare? ${app.timer(g.endsAt)}</p>
               <div class="td-pick"><button class="td-btn truth" data-kind="truth">😇 Truth</button><button class="td-btn dare" data-kind="dare">😈 Dare</button></div>`
            : `<p class="status">${app.pname(g.target)} is choosing… ${app.timer(g.endsAt)}</p>`;
        } else if (g.phase === 'task') {
          const mine = g.target === me;
          panel = `<div class="td-card ${g.kind}"><small>${g.kind === 'truth' ? '😇 TRUTH' : '😈 DARE'} for ${app.pname(g.target)}</small><p>${app.esc(g.prompt)}</p></div>
            ${mine ? `<div class="td-actions"><button class="btn primary" data-done>✅ Done</button>
              ${g.swapped ? '' : '<button class="btn" data-swap>🔄 Swap</button>'}<button class="btn ghost" data-chicken>🐔 Chicken out</button></div>`
            : g.spinner === me ? '<div class="td-actions"><button class="btn primary" data-done>✅ They did it</button></div>'
            : `<p class="muted" style="text-align:center">Waiting for ${app.pname(g.target)}… ${app.timer(g.endsAt)}</p>`}`;
        }
        el.innerHTML = `<div class="td ${g.phase === 'task' || g.phase === 'choose' ? 'focus' : ''}">
          <p class="status">Spin ${g.turn}/${g.turns}</p>
          <div class="td-circle ${g.phase === 'task' || g.phase === 'choose' ? 'small' : ''}">${seats}<div class="td-bottle" style="transform:translate(-50%,-50%) rotate(${shownAngle ?? g.spinAngle}deg)">${BOTTLE}</div></div>
          <div class="td-panel">${panel}</div></div>`;
        const bottle = el.querySelector('.td-bottle');
        if (shownAngle !== g.spinAngle) {
          // Animate the spin from where the bottle was to where the server says it lands.
          requestAnimationFrame(() => {
            bottle.style.transition = shownAngle === null ? 'none' : 'transform 3s cubic-bezier(.15,.7,.2,1)';
            if (shownAngle !== null) Sfx.play('spin');
            bottle.style.transform = `translate(-50%,-50%) rotate(${g.spinAngle}deg)`;
            shownAngle = g.spinAngle;
          });
        }
        el.querySelector('[data-spin]')?.addEventListener('click', () => app.action({ type: 'spin' }));
        el.querySelectorAll('[data-kind]').forEach((b) => (b.onclick = () => app.action({ type: 'choose', kind: b.dataset.kind })));
        el.querySelector('[data-done]')?.addEventListener('click', () => app.action({ type: 'done' }));
        el.querySelector('[data-swap]')?.addEventListener('click', () => app.action({ type: 'swap' }));
        el.querySelector('[data-chicken]')?.addEventListener('click', () => app.action({ type: 'chicken' }));
      },
    });
  })();

  // ---------- Never Have I Ever ----------
  (() => {
    let app, el;
    App.registerGame('neverhave', {
      mount(c, a) { app = a; el = c; },
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (g.phase === 'answer') return g.answered.includes(id) ? '🤐 answered' : '🤔';
        return g.answers?.[id] ? '🙋 has!' : g.answers && id in g.answers ? '😇 never' : '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Wildest lives'); app.bindResults(el); return; }
        const online = app.state.players.filter((p) => p.connected).length;
        let body;
        if (g.phase === 'answer') {
          body = g.mine === null
            ? `<div class="nh-btns"><button class="nh-btn have" data-have="1">🙋<span>I have</span></button><button class="nh-btn never" data-have="0">🙅<span>Never</span></button></div>
               <p class="muted">Answers stay secret until everyone has answered. ${g.answered.length}/${online} answered</p>`
            : `<p class="status">${g.mine ? '🙋 You have… 👀' : '😇 You never have'}</p><p class="muted">Waiting for others… ${g.answered.length}/${online}</p>`;
        } else {
          const col = (have) => app.state.players.filter((p) => g.answers[p.id] === have)
            .map((p) => `<div class="nh-person">${app.avatar(p, 36)}<span>${app.esc(p.name)}</span></div>`).join('') || '<span class="muted">nobody</span>';
          body = `<div class="nh-reveal"><div><h4>🙋 Have</h4>${col(true)}</div><div><h4>😇 Never</h4>${col(false)}</div></div>`;
        }
        el.innerHTML = `<div class="nh">
          <p class="status">${g.round}/${g.rounds} ${app.timer(g.endsAt)}</p>
          <div class="nh-card">${app.esc(g.prompt)}</div>${body}</div>`;
        el.querySelectorAll('[data-have]').forEach((b) => (b.onclick = () => app.action({ type: 'answer', have: b.dataset.have === '1' })));
      },
    });
  })();

  // ---------- Mafia ----------
  (() => {
    let app, el, showRole = true, draft = '', notes = {}, notesKey = '', recordsOpen = false, lastPhase = '';
    const NOTE = ['', '🤔', '✅'];
    const loadNotes = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || '{}'); } catch { return {}; } };
    const saveNotes = () => { try { sessionStorage.setItem(notesKey, JSON.stringify(notes)); } catch { /* ignore */ } };

    App.registerGame('mafia', {
      mount(c, a) { app = a; el = c; showRole = true; draft = ''; notesKey = `gwf-mafia-notes-${a.state.code}-${Date.now()}`; notes = {}; },
      tag(g, id) {
        if (!g) return '';
        if (!g.alive[id]) return `☠️ ${g.roles[id] ? g.roleInfo[g.roles[id]].name : 'out'}`;
        if (g.phase === 'story' && g.teller === id) return '📖 storyteller';
        if (g.accused === id && ['defense', 'judgement'].includes(g.phase)) return '⚖️ on trial';
        if (g.phase === 'day' && g.votes?.[id]) return '🗳️ voted';
        return '';
      },
      myTurn: (g, me) => (g.phase === 'story' && g.teller === me) || (g.phase === 'defense' && g.accused === me)
        || (g.phase === 'night' && g.me?.alive && ['mafia', 'godfather', 'doctor', 'detective'].includes(g.me.role)),
      update(g) {
        // New phase (e.g. day → trial): start at the top so the important part is in view.
        if (g.phase !== lastPhase) { lastPhase = g.phase; el.scrollTop = 0; }
        const me = app.pid;
        const role = g.me;
        const night = g.phase === 'night' || g.phase === 'story';
        const who = (id) => (g.bots?.[id] ? `🤖 ${app.esc(g.bots[id])}` : app.pname(id));
        const face = (id, size) => (g.bots?.[id] ? app.avatar({ name: g.bots[id], color: '#adb5bd' }, size) : app.avatar(app.player(id), size));
        const roleName = (id) => (g.roles[id] ? `${g.roleInfo[g.roles[id]].emoji} ${g.roleInfo[g.roles[id]].name}` : '');
        const star = (id) => (g.sheriffs?.includes(id) ? '⭐' : '');
        const faces = (ids) => ids.map((id) => `<span class="mf-voter" title="${who(id)}">${face(id, 20)}${star(id)}</span>`).join('');

        // 📜 Town records: every night's outcome, every vote, every verdict.
        const records = g.history?.length ? `<details class="mf-records" ${recordsOpen ? 'open' : ''}><summary>📜 Town records (${g.history.filter((h) => h.kind !== 'night').length} votes)</summary>
          ${g.history.slice().reverse().map((h) => {
            if (h.kind === 'night') return `<div class="mr night"><b>🌙 Night ${h.day}</b> ${h.event.kind === 'killed' ? `☠️ ${who(h.event.id)} (${roleName(h.event.id) || app.esc(g.roleInfo[h.event.role]?.name || '')})` : h.event.kind === 'saved' ? '💉 Doctor saved someone' : 'Quiet night'}</div>`;
            if (h.kind === 'votes') {
              const rows = Object.entries(h.votes).map(([v, t]) => `<span>${who(v)}${star(v)} → ${t === 'abstain' ? '🤷 abstain' : who(t)}</span>`).join('');
              return `<div class="mr"><b>☀️ Day ${h.day} votes</b>${h.accused ? ` → ${who(h.accused)} ${g.trialMode ? 'on trial' : 'out'}` : ' → nobody'}<div class="mr-votes">${rows || '<span class="muted">no votes</span>'}</div></div>`;
            }
            return `<div class="mr"><b>⚖️ Trial of ${who(h.accused)}</b> ${h.executed ? `→ OUT (${g.roleInfo[h.role]?.emoji || ''} ${g.roleInfo[h.role]?.name || ''})` : '→ spared'}
              ${h.defense ? `<div class="muted">“${app.esc(h.defense)}”</div>` : ''}
              <div class="mr-votes"><span>👎 Guilty (${h.guiltyN}): ${h.guilty.map(who).join(', ') || '—'}</span><span>👍 Innocent (${h.innocentN}): ${h.innocent.map(who).join(', ') || '—'}</span></div></div>`;
          }).join('')}</details>` : '';

        const roleCard = role ? `<div class="mf-role ${role.team} ${showRole ? '' : 'hidden-role'}" data-toggle-role>
            ${showRole ? `<div class="mf-emoji">${role.emoji}</div><div><small>Your secret role${role.alive ? '' : ' (eliminated 👻)'}</small><b>${role.name}</b>
            <p>${role.blurb}</p>${g.team.length > 1 && g.team.includes(me) ? `<p>🔪 Your team: ${g.team.map((id) => `${who(id)}${g.roles[id] === 'godfather' ? ' 🎩' : ''}`).join(', ')}</p>` : ''}
            <span class="muted">tap to hide</span></div>` : '<span>🔒 Tap to see your role</span>'}</div>` : '<p class="muted">You’re watching this game.</p>';

        const bind = () => {
          el.querySelector('[data-toggle-role]')?.addEventListener('click', () => { showRole = !showRole; this.update(g); });
          el.querySelector('.mf-records')?.addEventListener('toggle', (e) => { recordsOpen = e.target.open; });
        };

        // 🎴 Role reveal
        if (g.phase === 'intro') {
          el.innerHTML = `<div class="mafia is-night"><div class="mf-banner">🎭 The town of secrets ${app.timer(g.endsAt)}</div>
            ${role ? `<div class="mf-flip"><div class="mf-flip-in"><div class="mf-face back">🂠</div>
              <div class="mf-face front ${role.team}"><small>You are…</small><div class="big">${role.emoji}</div><b>${role.name}</b><p>${role.blurb}</p></div></div></div>
              ${g.team.length > 1 && g.team.includes(me) ? `<p class="status">🔪 Your Mafia team: ${g.team.map(who).join(', ')}</p>` : ''}` : '<p class="muted">Roles are being dealt…</p>'}
            <p class="muted" style="text-align:center">Keep it secret! Night falls in a moment…</p></div>`;
          return;
        }

        if (g.phase === 'over') {
          const roles = g.order.map((id) => `<div class="mf-p ${g.alive[id] ? '' : 'dead'}">${face(id, 30)}<span>${who(id)}</span><small>${roleName(id)}</small></div>`).join('');
          const title = g.winner === 'village' ? '🎉 The Village wins!' : g.winner === 'mafia' ? '🔪 The Mafia win!' : '🃏 The Jester wins!';
          el.innerHTML = `<div class="mafia"><div class="mf-banner ${g.winner}">${title}</div>
            <div class="mf-grid">${roles}</div>${records}${app.resultsHtml(g.results, 'Scores')}</div>`;
          app.bindResults(el); bind();
          return;
        }

        // 📖 Storyteller
        if (g.phase === 'story') {
          const input = el.querySelector('[data-story]');
          if (input) draft = input.value;
          const t = g.truth;
          const truth = t ? (t.kind === 'killed' ? `☠️ <b>${who(t.id)}</b> was attacked by the Mafia and didn’t survive.`
            : t.kind === 'saved' ? `💉 The Mafia attacked <b>${who(t.id)}</b>, but the Doctor saved them!` : '🌙 Nothing happened. The Mafia didn’t strike.') : '';
          el.innerHTML = `<div class="mafia is-night">
            <div class="mf-banner">📖 Storytime ${app.timer(g.endsAt)}</div>
            ${g.teller === me ? `<div class="mf-story-card"><small>Only you know what happened last night:</small><p>${truth}</p></div>
              <p class="mf-instr">Make up a dramatic, funny story that announces it, without revealing who the Mafia are! Type it or tell it on the call.</p>
              <textarea data-story maxlength="400" rows="4" placeholder="It was a dark and stormy night in our village…"></textarea>
              <div class="td-actions"><button class="btn primary" data-tell>📖 Tell the story</button><button class="btn ghost" data-skip-story>Just announce it</button></div>`
            : `<div class="ch-big">📖</div><p class="status">${who(g.teller)} is writing the story of last night…</p><p class="muted" style="text-align:center">Listen closely: the truth is hidden in the tale.</p>`}
          </div>`;
          const box = el.querySelector('[data-story]');
          if (box) { box.value = draft; box.focus(); }
          el.querySelector('[data-tell]')?.addEventListener('click', () => { app.action({ type: 'story', text: box.value }); draft = ''; });
          el.querySelector('[data-skip-story]')?.addEventListener('click', () => { app.action({ type: 'story', text: '' }); draft = ''; });
          return;
        }

        // ⚖️ Trial: last words, then Guilty / Innocent
        if (g.phase === 'defense' || g.phase === 'judgement') {
          const accused = g.accused, mine = accused === me, tr = g.trial;
          const input = el.querySelector('[data-defense]');
          if (input) draft = input.value;
          const canJudge = g.phase === 'judgement' && role?.alive && !mine;
          const votersLeft = g.order.filter((id) => g.alive[id] && id !== accused).length;
          el.innerHTML = `<div class="mafia trial">
            <div class="mf-banner">⚖️ ${g.phase === 'defense' ? 'Last words' : 'The verdict'} ${app.timer(g.endsAt)}</div>
            <div class="mf-dock">${face(accused, 72)}<b>${who(accused)}${mine ? ' (you!)' : ''}</b><small>is on trial</small>
              ${tr.defense ? `<p class="mf-plea">“${app.esc(tr.defense)}”</p>` : g.phase === 'defense' && !mine ? '<p class="muted">Defending themselves… (listen on the call!)</p>' : ''}</div>
            ${g.phase === 'defense' && mine ? `<p class="mf-instr">Convince them you’re innocent! Type your defence or say it on the call.</p>
              <textarea data-defense maxlength="300" rows="3" placeholder="I’m innocent because…"></textarea>
              <div class="td-actions"><button class="btn primary" data-defend>🗣️ Say it</button><button class="btn ghost" data-defend-skip>Stay silent</button></div>` : ''}
            ${canJudge ? (tr.myVerdict ? `<p class="status">You voted ${tr.myVerdict === 'guilty' ? '👎 GUILTY' : tr.myVerdict === 'innocent' ? '👍 INNOCENT' : '🤷 abstain'}</p>`
              : `<div class="nh-btns"><button class="nh-btn guilty" data-judge="guilty">👎<span>Guilty</span></button><button class="nh-btn never" data-judge="innocent">👍<span>Innocent</span></button></div>
                 <button class="btn small ghost" data-judge="abstain" style="justify-self:center">🤷 Abstain</button>`) : ''}
            ${g.phase === 'judgement' ? `<p class="muted" style="text-align:center">${tr.voted.length}/${votersLeft} have voted. Votes are revealed with the verdict.${g.sheriffs?.includes(me) ? ' ⭐ Your vote counts double.' : ''}</p>` : ''}
            ${g.phase === 'defense' ? votesPanel() : ''}
            ${records}</div>`;
          const box = el.querySelector('[data-defense]');
          if (box) { box.value = draft; box.focus(); }
          el.querySelector('[data-defend]')?.addEventListener('click', () => { app.action({ type: 'defend', text: box.value }); draft = ''; });
          el.querySelector('[data-defend-skip]')?.addEventListener('click', () => { app.action({ type: 'defend', text: '' }); draft = ''; });
          el.querySelectorAll('[data-judge]').forEach((b) => (b.onclick = () => app.action({ type: 'judge', choice: b.dataset.judge })));
          bind();
          return;
        }

        // Who voted for whom today (shown on the trial screen too).
        function votesPanel() {
          const v = Object.entries(g.votes || {});
          if (!v.length) return '';
          return `<div class="mf-votelist"><b>🗳️ Today’s votes</b>${v.map(([a, t]) => `<span>${who(a)}${star(a)} → ${t === 'abstain' ? '🤷' : who(t)}</span>`).join('')}</div>`;
        }

        // What can I do right now?
        let instr = '', pickable = () => false, picked = null, act = null;
        if (role?.alive && g.phase === 'night') {
          if (role.team === 'mafia') {
            instr = 'Choose who to eliminate tonight. Agree with your team (Mafia chat is private at night).';
            pickable = (id) => g.alive[id] && !g.team.includes(id); picked = g.mafiaVotes?.[me]; act = 'night';
          } else if (role.role === 'doctor') {
            instr = g.lastSave ? `Choose someone to protect tonight (not ${who(g.lastSave)} again).` : 'Choose someone to protect tonight.';
            pickable = (id) => g.alive[id] && id !== g.lastSave; picked = g.mySave; act = 'night';
          } else if (role.role === 'detective') {
            instr = g.myCheck ? `You’re investigating ${who(g.myCheck)}… result in the morning.` : 'Choose someone to investigate.';
            pickable = (id) => g.alive[id] && id !== me && !g.myCheck; picked = g.myCheck; act = 'night';
          } else instr = '😴 You’re asleep. Wait for morning…';
        } else if (role?.alive && g.phase === 'day') {
          instr = `${g.trialMode ? 'Vote who to put on trial' : 'Vote who to eliminate'} (or abstain). Everyone sees your vote!${g.sheriffs?.includes(me) ? ' ⭐ Yours counts double.' : ''}`;
          pickable = (id) => g.alive[id] && id !== me; picked = g.votes?.[me]; act = 'vote';
        } else if (role && !role.alive) instr = '👻 You’re out, but you can watch and chat with other ghosts.';

        const votersFor = (id) => Object.entries(g.votes || {}).filter(([, t]) => t === id).map(([v]) => v);
        const abstainers = votersFor('abstain');
        const mafiaPicks = (id) => Object.entries(g.mafiaVotes || {}).filter(([, t]) => t === id).map(([v]) => who(v));
        const people = g.order.map((id) => {
          const alive = g.alive[id];
          const can = act && pickable(id);
          const vfor = g.phase === 'day' ? votersFor(id) : [];
          const extra = [
            !alive ? `<small>☠️ ${roleName(id)}</small>` : '',
            g.team.includes(id) && g.team.includes(me) ? `<small>🔪 team${g.roles[id] === 'godfather' ? ' 🎩' : ''}</small>` : '',
            g.phase === 'night' && g.team.includes(me) && mafiaPicks(id).length ? `<small>🎯 ${mafiaPicks(id).join(', ')}</small>` : '',
            role?.role === 'detective' && g.findings.find((f) => f.id === id) ? `<small>${g.findings.find((f) => f.id === id).mafia ? '🔴 Mafia!' : '🟢 innocent'}</small>` : '',
            role?.role === 'doctor' && g.phase === 'night' && id === g.lastSave ? '<small>💉 saved last night</small>' : '',
            g.phase === 'day' && g.votes?.[id] ? `<small class="mf-myvote">voted → ${g.votes[id] === 'abstain' ? '🤷' : who(g.votes[id])}</small>` : '',
          ].join('');
          const note = notes[id] || 0;
          return `<div class="mf-cell"><button class="mf-p ${alive ? '' : 'dead'} ${picked === id ? 'on' : ''}" ${can ? `data-pick="${id}"` : 'disabled'}>
            ${face(id, 34)}<span>${who(id)}${id === me ? ' (you)' : ''}</span>${extra}
            ${vfor.length ? `<div class="mf-voters">${faces(vfor)}<b>${g.counts?.[id] || 0}</b></div>` : ''}</button>
            ${id !== me && alive ? `<button class="mf-note" data-note="${id}" title="Your private note">${NOTE[note] || '✎'}</button>` : ''}</div>`;
        }).join('');

        const ev = g.lastEvent;
        const news = g.phase === 'morning' && ev ? (ev.kind === 'killed' ? `☠️ ${app.esc(ev.flavor || '')}. They were ${roleName(ev.id)}.` : app.esc(ev.flavor || ''))
          : g.phase === 'dusk' && ev ? (ev.kind === 'voted' ? `⚖️ ${who(ev.id)} is out. They were ${roleName(ev.id)}.` : ev.kind === 'spared' ? `😇 ${who(ev.id)} was found innocent.` : ev.tie ? '🤝 A tie: nobody goes on trial.' : '🤷 Nobody was voted out.') : '';
        const verdictBox = g.phase === 'dusk' && g.trial && g.trial.guilty ? `<div class="mf-verdict"><b>${g.trial.executed ? '👎 GUILTY' : '👍 INNOCENT'}</b> (${g.trial.guiltyN} vs ${g.trial.innocentN})
          <div><span>👎 ${g.trial.guilty.map(who).join(', ') || '—'}</span><span>👍 ${g.trial.innocent.map(who).join(', ') || '—'}</span></div></div>` : '';
        const banner = g.phase === 'night' ? `🌙 Night ${g.day}` : g.phase === 'day' ? `☀️ Day ${g.day}` : g.phase === 'morning' ? '🌅 Morning' : '🌆 Dusk';

        el.innerHTML = `<div class="mafia ${night ? 'is-night' : ''}">
          <div class="mf-banner">${banner} ${app.timer(g.endsAt)}</div>
          ${roleCard}
          ${g.phase === 'morning' && g.story ? `<div class="mf-story-card told"><small>📖 The story of last night</small><p>“${app.esc(g.story)}”</p></div>` : ''}
          ${news ? `<p class="status">${news}</p>` : ''}
          ${verdictBox}
          ${instr ? `<p class="mf-instr">${instr}</p>` : ''}
          ${g.phase === 'day' && role?.alive ? `<button class="btn small ${picked === 'abstain' ? 'primary' : ''}" data-pick="abstain">🤷 Abstain</button>` : ''}
          ${g.phase === 'day' && abstainers.length ? `<p class="muted mf-abst">🤷 Abstained: ${abstainers.map(who).join(', ')}</p>` : ''}
          <div class="mf-grid">${people}</div>
          ${g.phase === 'day' ? '<p class="muted small" style="text-align:center">✎ Tap the pencil to privately mark players 🤔 suspicious or ✅ trusted.</p>' : ''}
          ${records}</div>`;
        el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => app.action({ type: act, target: b.dataset.pick })));
        el.querySelectorAll('[data-note]').forEach((b) => (b.onclick = () => { const id = b.dataset.note; notes[id] = ((notes[id] || 0) + 1) % 3; saveNotes(); this.update(g); }));
        bind();
      },
    });
  })();
})();
