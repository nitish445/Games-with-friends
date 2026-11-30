/* Two Truths & a Lie, Would You Rather, Emoji Guess, Hangman, Spy Words. */
(() => {
  // ---------- Two Truths & a Lie ----------
  (() => {
    let app, el, drafts = ['', '', ''], lie = null;
    App.registerGame('twotruths', {
      mount(c, a) { app = a; el = c; drafts = ['', '', '']; lie = null; },
      highlight: (g) => (g?.author ? [g.author] : []),
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (g.phase === 'write') return g.wrote.includes(id) ? '✍️ ready' : '🤔 writing';
        if (id === g.author) return '🎤 in the spotlight';
        return g.picked.includes(id) ? '✅ guessed' : '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Lie detectors'); app.bindResults(el); return; }
        const me = app.pid;
        if (g.phase === 'write') {
          el.querySelectorAll('[data-s]').forEach((i) => { drafts[Number(i.dataset.s)] = i.value; });
          const online = app.state.players.filter((p) => p.connected).length;
          el.innerHTML = `<div class="tt"><p class="status">✍️ Write about yourself ${app.timer(g.endsAt)}</p>
            ${g.myWritten ? `<p class="status"><span class="you">Done! ✅</span></p><p class="muted" style="text-align:center">Waiting for others… ${g.wrote.length}/${online}</p>`
              : `<p class="muted">Write two TRUE things and one LIE about yourself. Tap 🤥 next to the lie.</p>
              ${[0, 1, 2].map((i) => `<div class="tt-row"><input data-s="${i}" maxlength="120" placeholder="${['I have been to Goa 5 times', 'I can cook biryani', 'I once met a celebrity'][i]}" autocomplete="off" />
                <button class="tt-lie ${lie === i ? 'on' : ''}" data-lie="${i}" title="This one is the lie">🤥</button></div>`).join('')}
              <button class="btn primary" data-submit ${lie === null ? 'disabled' : ''}>Submit</button>
              <p class="muted small">${g.wrote.length}/${online} ready</p>`}</div>`;
          el.querySelectorAll('[data-s]').forEach((i) => { i.value = drafts[Number(i.dataset.s)]; });
          el.querySelectorAll('[data-lie]').forEach((b) => (b.onclick = () => {
            el.querySelectorAll('[data-s]').forEach((i) => { drafts[Number(i.dataset.s)] = i.value; });
            lie = Number(b.dataset.lie); this.update(g);
          }));
          el.querySelector('[data-submit]')?.addEventListener('click', () => {
            el.querySelectorAll('[data-s]').forEach((i) => { drafts[Number(i.dataset.s)] = i.value.trim(); });
            if (drafts.some((d) => d.length < 3)) return app.toast('Write all three statements first!');
            app.action({ type: 'write', s: drafts, lie });
          });
          return;
        }
        const mine = g.author === me, reveal = g.phase === 'reveal';
        const opts = g.shown.map((t, i) => {
          const pickers = reveal ? Object.keys(g.picks).filter((id) => g.picks[id] === i) : [];
          const cls = [g.myPick === i ? 'on' : '', reveal && i === g.lieAt ? 'lie' : '', reveal && i !== g.lieAt ? 'truth' : '', mine && i === g.lieAt ? 'lie' : ''].join(' ');
          return `<button class="tt-opt ${cls}" data-i="${i}" ${mine || reveal || g.myPick !== null ? 'disabled' : ''}>
            <span>${app.esc(t)}</span>${reveal || (mine && i === g.lieAt) ? `<small>${i === g.lieAt ? '🤥 LIE' : '✅ true'}</small>` : ''}
            ${pickers.length ? `<span class="pickers">${pickers.map((id) => app.avatar(app.player(id), 20)).join('')}</span>` : ''}</button>`;
        }).join('');
        el.innerHTML = `<div class="tt">
          <p class="status">${app.avatar(app.player(g.author), 28)} ${mine ? '<span class="you">Your statements!</span>' : `${app.pname(g.author)}’s statements`} · ${g.idx + 1}/${g.total} ${reveal ? '' : app.timer(g.endsAt)}</p>
          <p class="muted" style="text-align:center">${mine ? 'Keep a straight face 😐 (others are guessing your lie)' : reveal ? '' : 'Which one is the LIE?'}</p>
          <div class="tt-opts">${opts}</div></div>`;
        el.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => app.action({ type: 'pick', i: Number(b.dataset.i) })));
      },
    });
  })();

  // ---------- Would You Rather ----------
  (() => {
    let app, el;
    App.registerGame('wyr', {
      mount(c, a) { app = a; el = c; },
      tag(g, id) {
        if (!g || g.phase === 'over') return '';
        if (g.phase === 'pick') return g.picked.includes(id) ? '✅' : '🤔';
        return g.picks?.[id] ? (g.picks[id] === 'a' ? '🅰️' : '🅱️') : '';
      },
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 In tune with the group'); app.bindResults(el); return; }
        const reveal = g.phase === 'reveal';
        const side = (k) => {
          const ids = reveal ? Object.keys(g.picks).filter((id) => g.picks[id] === k) : [];
          const total = reveal ? Object.keys(g.picks).length : 0;
          const pct = total ? Math.round((ids.length / total) * 100) : 0;
          return `<button class="wyr-opt ${k} ${g.mine === k ? 'on' : ''}" data-k="${k}" ${g.mine || reveal ? 'disabled' : ''}>
            <span class="wyr-text">${app.esc(k === 'a' ? g.a : g.b)}</span>
            ${reveal ? `<b class="wyr-pct">${pct}%</b><span class="pickers">${ids.map((id) => app.avatar(app.player(id), 22)).join('')}</span>` : ''}</button>`;
        };
        const online = app.state.players.filter((p) => p.connected).length;
        el.innerHTML = `<div class="wyr"><p class="status">Would you rather… ${g.round}/${g.rounds} ${app.timer(g.endsAt)}</p>
          <div class="wyr-opts">${side('a')}<div class="wyr-or">OR</div>${side('b')}</div>
          <p class="muted" style="text-align:center">${reveal ? 'Majority side gets a point' : g.mine ? `Locked in! ${g.picked.length}/${online}` : `${g.picked.length}/${online} picked`}</p></div>`;
        el.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => app.action({ type: 'pick', choice: b.dataset.k })));
      },
    });
  })();

  // ---------- Emoji Guess ----------
  (() => {
    let app, el;
    const CAT = { Bollywood: '🎬 Bollywood movie', Hollywood: '🍿 Hollywood movie', Food: '🍲 Food & drink', Words: '🧩 Word combo', Places: '🌍 Place', Phrases: '💬 Phrase' };
    App.registerGame('emoji', {
      mount(c, a) { app = a; el = c; el.dataset.key = ''; },
      tag: (g, id) => (g?.phase === 'over' ? '' : g?.solved?.includes(id) ? '✅ got it' : g?.picks?.[id] ? '❌' : ''),
      update(g) {
        if (g.phase === 'over') { el.dataset.key = ''; el.innerHTML = app.resultsHtml(g.results, '🏆 Emoji masters'); app.bindResults(el); return; }
        const rev = g.phase === 'reveal';
        const mask = g.knows ? `<div class="eg-ans got"><small>${rev ? 'It was' : 'You got it! 🎉'}</small>${app.esc(g.answer)}</div>`
          : `<div class="eg-ans">${g.answer.split(' ').map((w) => `<span class="eg-word">${[...w].map((ch) => `<i class="${ch === '_' ? '' : 'on'}">${ch === '_' ? '' : app.esc(ch)}</i>`).join('')}</span>`).join('')}</div>`;
        const hintLine = g.hint ? `<div class="eg-hint">💡 ${app.esc(g.hint)}</div>`
          : `<div class="eg-hint wait">💡 Hint unlocks in ${app.timer(g.nextHintAt)}</div>`;
        const opts = g.mode === 'choices' ? `<div class="eg-opts">${g.options.map((o) => {
          const cls = [g.myPick === o ? 'on' : '', (rev || g.knows) && o === (g.knows ? g.answer : '') ? 'right' : '', g.myPick === o && !g.solved.includes(app.pid) ? 'wrong' : ''].join(' ');
          return `<button class="eg-opt ${cls}" data-o="${app.esc(o)}" ${g.myPick || g.knows || rev ? 'disabled' : ''}>${app.esc(o)}</button>`;
        }).join('')}</div>` : '';
        const typing = g.mode === 'type' && !g.knows && !rev;
        const status = `${g.knows ? '' : g.myPick ? '❌ Not that one, wait for the next puzzle' : g.near === 'close' ? '🔥 So close! Check the spelling' : g.near === 'no' ? '❌ Not quite, keep trying' : ''}`;
        // Keep the typing box (and what you typed) when others' updates arrive.
        const key = `${g.round}${g.phase}${g.knows}${typing}`;
        if (typing && el.dataset.key === key) {
          el.querySelector('[data-dyn]').innerHTML = `${hintLine}${mask}<p class="status eg-st">${status}</p>`;
          return;
        }
        el.dataset.key = key;
        el.innerHTML = `<div class="eg">
          <p class="status">${CAT[g.category] || app.esc(g.category)} · ${g.round}/${g.rounds} ${g.phase === 'guess' ? app.timer(g.endsAt) : ''} ${!g.knows && !rev ? `· worth <b class="you">${g.points}+</b>` : ''}</p>
          <div class="emj-puzzle" data-k="${g.round}">${g.puzzle}</div>
          <p class="muted eg-len">${g.words.length} word${g.words.length > 1 ? 's' : ''} · ${g.words.join(' + ')} letters</p>
          <div data-dyn>${hintLine}${g.mode === 'type' ? mask : ''}<p class="status eg-st">${status}</p></div>
          ${opts}${g.mode === 'choices' ? `<div class="eg-small">${mask}</div>` : ''}
          ${typing ? '<form class="row-input" data-form><input data-guess autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type your answer…" /><button class="btn primary">Guess</button></form>' : ''}
          ${g.solved.length ? `<p class="muted" style="text-align:center">✅ ${g.solved.map((id) => app.pname(id)).join(', ')}</p>` : ''}</div>`;
        el.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => { app.action({ type: 'pick', value: b.dataset.o }); Sfx.play('pop'); }));
        const f = el.querySelector('[data-form]');
        if (f) {
          const inp = f.querySelector('[data-guess]');
          if (!App.touch) inp.focus();
          f.onsubmit = (e) => { e.preventDefault(); const t = inp.value.trim(); if (t) { app.action({ type: 'guess', text: t }); inp.select(); } };
        }
      },
    });
  })();

  // ---------- Hangman ----------
  (() => {
    let app, el;
    const STAGES = ['', '😐', '😟', '😰', '😨', '😱', '💀'];
    App.registerGame('hangman', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g?.phase === 'play' ? [g.seats[g.turn]] : []),
      tag: (g, id) => (g?.phase === 'play' && g.seats[g.turn] === id ? '🎯 their turn' : ''),
      update(g) {
        if (g.phase === 'over') { el.innerHTML = app.resultsHtml(g.results, '🏆 Hangman'); app.bindResults(el); return; }
        const me = app.pid, myTurn = g.phase === 'play' && g.seats[g.turn] === me;
        const used = new Set([...g.guessed, ...g.wrong]);
        const keys = 'QWERTYUIOPASDFGHJKLZXCVBNM'.split('').map((L) => `<button class="hm-key ${g.guessed.includes(L) ? 'hit' : g.wrong.includes(L) ? 'miss' : ''}" data-l="${L}" ${!myTurn || used.has(L) ? 'disabled' : ''}>${L}</button>`).join('');
        const hearts = '❤️'.repeat(g.lives) + '🖤'.repeat(g.maxLives - g.lives);
        const solveBox = el.querySelector('[data-solve]');
        const draft = solveBox ? solveBox.value : '';
        el.innerHTML = `<div class="hm"><p class="status">${g.phase === 'play' ? (myTurn ? '<span class="you">Your turn!</span>' : `${app.pname(g.seats[g.turn])}’s turn`) : 'Next word…'} ${app.timer(g.endsAt)}</p>
          <p class="muted" style="text-align:center">${app.esc(g.category)} · word ${g.wordNo}/${g.words} · ${hearts} <span class="hm-face">${STAGES[g.maxLives - g.lives] || ''}</span></p>
          <div class="hm-word">${[...g.masked].map((c) => (c === ' ' ? '<i class="gap"></i>' : `<span class="${c === '_' ? '' : 'got'}">${c === '_' ? '' : c}</span>`)).join('')}</div>
          ${g.last ? `<p class="muted" style="text-align:center">${app.pname(g.last.id)} picked “${g.last.letter}”: ${g.last.hits ? `✅ ×${g.last.hits}` : '❌'}</p>` : ''}
          <div class="hm-keys">${keys}</div>
          ${myTurn ? '<form class="row-input" data-form><input data-solve maxlength="30" placeholder="…or solve the whole thing" autocomplete="off" /><button class="btn">Solve</button></form>' : ''}</div>`;
        el.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => app.action({ type: 'letter', letter: b.dataset.l })));
        const inp = el.querySelector('[data-solve]');
        if (inp) inp.value = draft;
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => { e.preventDefault(); if (inp.value.trim()) app.action({ type: 'solve', text: inp.value }); });
      },
      onKey: null,
    });
  })();

  // ---------- Spy Words ----------
  (() => {
    let app, el;
    const TEAM = ['🔴 Red', '🔵 Blue'];
    App.registerGame('spywords', {
      mount(c, a) { app = a; el = c; },
      highlight: (g) => (g ? [g.spy[g.turn]] : []),
      tag: (g, id) => (g?.teams?.[id] !== undefined ? `${['🔴', '🔵'][g.teams[id]]}${g.spy.includes(id) ? ' 🕵️ spymaster' : ''}` : ''),
      myTurn: (g, me) => (g.phase === 'clue' && g.spy[g.turn] === me) || (g.phase === 'guess' && g.teams[me] === g.turn && !g.spy.includes(me)),
      update(g) {
        const me = app.pid, myTeam = g.me, mySpy = g.amSpy;
        const canTap = g.phase === 'guess' && myTeam === g.turn && !mySpy;
        const cards = g.cards.map((c, i) => {
          const cls = c.owner === null ? '' : c.owner === 0 ? 'red' : c.owner === 1 ? 'blue' : c.owner;
          return `<button class="sw-card ${cls} ${c.revealed ? 'rev' : mySpy || g.phase === 'over' ? 'key' : ''}" data-i="${i}" ${canTap && !c.revealed ? '' : 'disabled'}>
            <span>${c.word}</span>${c.revealed && c.owner === 'assassin' ? '<i>💀</i>' : ''}</button>`;
        }).join('');
        const over = g.phase === 'over';
        let status;
        if (over) status = `🏆 ${TEAM[g.winner]} wins!`;
        else if (g.phase === 'clue') status = g.spy[g.turn] === me ? '<span class="you">You’re the spymaster: give a clue!</span>' : `${TEAM[g.turn]} spymaster ${app.pname(g.spy[g.turn])} is thinking…`;
        else status = `${TEAM[g.turn]}: “<b>${app.esc(g.clue.word)}</b>” for ${g.clue.n === 0 ? '∞' : g.clue.n} · ${g.guessesLeft >= 25 ? '' : `${g.guessesLeft} guess${g.guessesLeft === 1 ? '' : 'es'} left`}${canTap ? ' <span class="you">Tap a word!</span>' : ''}`;
        el.innerHTML = `<div class="sw">
          <div class="sw-score"><span class="sw-r">🔴 ${g.left[0]} left</span><span class="sw-turn ${g.turn === 0 ? 'sw-r' : 'sw-b'}">${over ? 'Game over' : `${TEAM[g.turn]}’s turn`} ${over ? '' : app.timer(g.endsAt)}</span><span class="sw-b">🔵 ${g.left[1]} left</span></div>
          <p class="status">${status}</p>
          ${myTeam !== null && !over ? `<p class="muted" style="text-align:center">You’re on ${TEAM[myTeam]}${mySpy ? ' as 🕵️ spymaster: you see the colours, your team doesn’t!' : `. Spymaster: ${app.pname(g.spy[myTeam])}`}</p>` : ''}
          ${g.phase === 'clue' && g.spy[g.turn] === me ? `<form class="row-input sw-clue" data-form><input data-word maxlength="24" placeholder="One-word clue" autocomplete="off" autocapitalize="characters" />
            <select data-n>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => `<option value="${n}">${n === 0 ? '∞' : n}</option>`).join('')}</select><button class="btn primary">Give clue</button></form>` : ''}
          <div class="sw-grid">${cards}</div>
          ${canTap ? '<button class="btn small ghost" data-end style="justify-self:center">✋ End our turn</button>' : ''}
          ${g.log.length ? `<div class="sw-log">${g.log.slice().reverse().map((l) => `<span class="${l.team === 0 ? 'sw-r' : 'sw-b'}">${l.word} ${l.n === 0 ? '∞' : l.n} → ${l.found}✓</span>`).join('')}</div>` : ''}
          ${over ? app.resultsHtml(g.results, 'Scores') : ''}</div>`;
        el.querySelectorAll('.sw-card[data-i]:not([disabled])').forEach((b) => (b.onclick = () => app.action({ type: 'tap', i: Number(b.dataset.i) })));
        el.querySelector('[data-end]')?.addEventListener('click', () => app.action({ type: 'endTurn' }));
        el.querySelector('[data-form]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          const w = el.querySelector('[data-word]').value.trim();
          if (w) app.action({ type: 'clue', word: w, n: Number(el.querySelector('[data-n]').value) });
        });
        if (over) app.bindResults(el);
      },
    });
  })();
})();
