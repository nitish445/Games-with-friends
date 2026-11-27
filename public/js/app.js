/* Core client: connection, rooms, lobby, players, chat. Game UIs register themselves via App.registerGame. */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const GAMES = [
    { type: 'scribble', emoji: '✏️', title: 'Scribble', min: 2, desc: 'One player draws, everyone else races to guess the word in chat.' },
    { type: 'imposter', emoji: '🕵️', title: 'Imposter', min: 3, desc: 'Everyone knows the secret word — except one. Give clues, then vote out the imposter.' },
    { type: 'tictactoe', emoji: '❌', title: 'Tic-Tac-Toe', min: 2, desc: 'Classic 1v1. With more players, winner stays on.' },
    { type: 'connect4', emoji: '🔴', title: 'Connect Four', min: 2, desc: 'Drop discs, connect four in a row. Winner stays on.' },
    { type: 'rps', emoji: '✊', title: 'RPS Showdown', min: 2, desc: 'Everyone throws at once. Score a point for every player you beat.' },
  ];

  // A per-tab player id lets a refresh rejoin the same seat with the same score.
  const store = {
    get(k, d) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k) ?? d; } catch { return d; } },
    set(k, v, persist) { try { sessionStorage.setItem(k, v); if (persist) localStorage.setItem(k, v); } catch { /* ignore */ } },
  };
  let pid = null;
  try { pid = sessionStorage.getItem('gwf-pid'); } catch { /* storage blocked */ }
  if (!pid) {
    pid = 'p' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    store.set('gwf-pid', pid);
  }

  const App = {
    socket: null,
    state: null,
    pid,
    esc,
    games: {},
    current: null, // { type, ui }

    registerGame(type, ui) { this.games[type] = ui; },
    action(data) { this.socket.emit('game:action', data); },
    player(id) { return this.state?.players.find((p) => p.id === id); },
    pname(id) { return esc(this.player(id)?.name ?? '?'); },
    isHost() { return this.state && this.state.hostId === this.pid; },
    toast(msg) {
      const t = $('#toast');
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(t._h);
      t._h = setTimeout(() => t.classList.remove('show'), 2200);
    },
    avatar(p, size = 32) {
      if (!p) return '';
      return `<span class="avatar" style="background:${p.color};width:${size}px;height:${size}px">${esc(p.name[0]?.toUpperCase() || '?')}</span>`;
    },
    timer(endsAt) { return `<span class="timer" data-ends="${endsAt}"></span>`; },
    // Shared "game over" panel with host controls.
    resultsHtml(results, title) {
      const medals = ['🥇', '🥈', '🥉'];
      return `<div class="results"><h3>${title}</h3>
        ${results.map((p, i) => `<div class="row"><span class="rank">${medals[i] || i + 1}</span>${this.avatar(p, 28)}<span class="pname">${esc(p.name)}</span><span class="pscore">${p.score}</span></div>`).join('')}
        ${this.isHost()
          ? `<div class="actions"><button class="btn primary" data-again>Play again</button><button class="btn" data-lobby>Back to lobby</button></div>`
          : `<p class="muted" style="text-align:center">Waiting for the host…</p>`}
      </div>`;
    },
    bindResults(el) {
      el.querySelector('[data-again]')?.addEventListener('click', () => this.startGame(this.state.gameType));
      el.querySelector('[data-lobby]')?.addEventListener('click', () => this.socket.emit('game:stop'));
    },
    startGame(type) {
      this.socket.emit('game:start', type, (res) => res?.error && this.toast(res.error));
    },

    boot() {
      const nameInput = $('#nameInput');
      const codeInput = $('#codeInput');
      nameInput.value = store.get('gwf-name', '');
      const urlCode = new URLSearchParams(location.search).get('room');
      if (urlCode) codeInput.value = urlCode.toUpperCase();

      const NO_SERVER = 'Can’t reach the game server. This site only works when the Node server is running '
        + '(<code>npm start</code>, or a host like Render/Railway). Static hosts such as GitHub Pages, Netlify or Vercel, '
        + 'or opening index.html directly, won’t work. See the README.';
      const showError = (msg, html) => { const e = $('#homeError'); e[html ? 'innerHTML' : 'textContent'] = msg; };
      const status = (t) => { $('#connStatus').textContent = t; };

      if (typeof io !== 'function') {
        // The Socket.IO client is served by our own server, so its absence means no server.
        const fail = () => showError(NO_SERVER, true);
        $('#createBtn').onclick = fail;
        $('#joinBtn').onclick = fail;
        fail();
        status('🔴 Offline');
        return;
      }

      this.socket = io({ reconnectionDelayMax: 3000 });
      const s = this.socket;
      status('🟡 Connecting to server…');
      s.on('connect', () => { status('🟢 Connected'); if ($('#homeError').innerHTML.includes('game server')) showError(''); });
      s.on('disconnect', () => status('🟡 Reconnecting…'));
      s.on('connect_error', () => { status('🔴 Can’t reach server — retrying…'); if (!this.state) showError(NO_SERVER, true); });

      // Emit with an acknowledgement, and tell the user instead of hanging if nothing answers.
      const request = (ev, data, cb) => {
        if (!s.connected) { showError(NO_SERVER, true); return; }
        showError('Connecting…');
        s.timeout(8000).emit(ev, data, (err, res) => cb(err ? { error: 'The server didn’t respond — please try again.' } : res));
      };

      const getName = () => {
        const n = nameInput.value.trim();
        if (!n) { showError('Pick a name first'); nameInput.focus(); return null; }
        store.set('gwf-name', n, true);
        return n;
      };
      const enter = (res) => {
        if (res?.error) { showError(res.error); return; }
        showError('');
        store.set('gwf-room', res.code);
        history.replaceState(null, '', `?room=${res.code}`);
        $('#home').classList.add('hidden');
        $('#room').classList.remove('hidden');
        $('#chatLog').innerHTML = '';
      };
      $('#createBtn').onclick = () => { const name = getName(); if (name) request('room:create', { name, pid }, enter); };
      const join = () => {
        const name = getName();
        const code = codeInput.value.trim().toUpperCase();
        if (!name) return;
        if (code.length !== 4) { showError('Enter the 4-letter room code'); return; }
        request('room:join', { code, name, pid }, enter);
      };
      $('#joinBtn').onclick = join;
      codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && join());
      nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && (codeInput.value.trim() ? join() : $('#createBtn').click()));
      // Arriving via an invite link with a saved name: join as soon as we're connected.
      if (urlCode && nameInput.value) s.once('connect', join);
      else (nameInput.value ? codeInput : nameInput).focus();

      // Auto-rejoin after a dropped connection or page refresh.
      s.on('connect', () => {
        const code = store.get('gwf-room', null);
        const name = store.get('gwf-name', null);
        if (this.state && code && name) s.emit('room:join', { code, name, pid }, (res) => res?.error && this.leaveToHome(res.error));
      });

      $('#copyLink').onclick = async () => {
        const url = `${location.origin}${location.pathname}?room=${this.state.code}`;
        try { await navigator.clipboard.writeText(url); this.toast('Invite link copied!'); } catch { prompt('Copy this link:', url); }
      };
      $('#leaveBtn').onclick = () => { s.emit('room:leave'); this.leaveToHome(); };
      $('#stopBtn').onclick = () => { if (confirm('End the game for everyone?')) s.emit('game:stop'); };
      $('#chatForm').onsubmit = (e) => {
        e.preventDefault();
        const t = $('#chatInput').value.trim();
        if (t) s.emit('chat', t);
        $('#chatInput').value = '';
      };

      s.on('room:state', (st) => this.render(st));
      s.on('chat', (m) => this.addChat(m));
      s.on('draw', (op) => this.current?.ui.onDraw?.(op));

      setInterval(() => this.tickTimers(), 250);
    },

    leaveToHome(err) {
      this.unmountGame();
      this.state = null;
      store.set('gwf-room', '');
      history.replaceState(null, '', location.pathname);
      $('#room').classList.add('hidden');
      $('#home').classList.remove('hidden');
      $('#homeError').textContent = err || '';
    },

    tickTimers() {
      document.querySelectorAll('[data-ends]').forEach((el) => {
        const left = Math.max(0, Math.ceil((Number(el.dataset.ends) - Date.now()) / 1000));
        el.textContent = `⏱ ${left}`;
        el.classList.toggle('low', left <= 5);
      });
    },

    addChat(m) {
      const log = $('#chatLog');
      const li = document.createElement('li');
      if (m.system) {
        li.className = `sys ${m.kind || ''}`;
        li.textContent = m.text;
      } else {
        if (m.secret) li.className = 'secret';
        li.innerHTML = `<b style="color:${m.color}">${esc(m.name)}:</b>${esc(m.text)}`;
      }
      const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      log.appendChild(li);
      while (log.children.length > 200) log.firstChild.remove();
      if (atBottom) log.scrollTop = log.scrollHeight;
    },

    unmountGame() {
      this.current?.ui.unmount?.();
      this.current = null;
    },

    render(st) {
      this.state = st;
      $('#roomCode').textContent = st.code;
      const title = GAMES.find((g) => g.type === st.gameType)?.title;
      $('#stageBar').classList.toggle('hidden', !st.gameType);
      $('#gameTitle').textContent = title ? `${GAMES.find((g) => g.type === st.gameType).emoji} ${title}` : '';
      $('#stopBtn').classList.toggle('hidden', !this.isHost());
      $('#chatTitle').textContent = st.gameType === 'scribble' ? 'Chat & guesses' : 'Chat';

      const stage = $('#stage');
      if (!st.gameType) {
        this.unmountGame();
        this.renderLobby(stage);
        this.renderPlayers();
        return;
      }
      if (this.current?.type !== st.gameType) {
        this.unmountGame();
        stage.innerHTML = '';
        const ui = this.games[st.gameType];
        this.current = { type: st.gameType, ui };
        ui.mount(stage, this);
      }
      this.current.ui.update(st.game, st);
      this.renderPlayers();
      this.tickTimers();
    },

    renderPlayers() {
      const st = this.state;
      const hl = this.current?.ui.highlight?.(st.game) || [];
      $('#playerCount').textContent = `(${st.players.filter((p) => p.connected).length})`;
      $('#playerList').innerHTML = [...st.players]
        .sort((a, b) => (st.gameType ? b.score - a.score : 0))
        .map((p) => {
          const tags = [p.id === st.hostId ? '👑 host' : '', p.id === this.pid ? 'you' : '', !p.connected ? 'reconnecting…' : '', this.current?.ui.tag?.(st.game, p.id) || '']
            .filter(Boolean).join(' · ');
          return `<li class="${p.id === this.pid ? 'me' : ''} ${p.connected ? '' : 'off'} ${hl.includes(p.id) ? 'hl' : ''}">
            ${this.avatar(p)}<span class="pname">${esc(p.name)}<small>${tags || '&nbsp;'}</small></span>
            ${st.gameType ? `<span class="pscore">${p.score}</span>` : ''}</li>`;
        }).join('');
    },

    renderLobby(stage) {
      const n = this.state.players.filter((p) => p.connected).length;
      const host = this.isHost();
      const url = `${location.origin}${location.pathname}?room=${this.state.code}`;
      stage.innerHTML = `<div class="lobby">
        <h3>${host ? 'Pick a game' : 'Lobby'}</h3>
        <p>${host ? 'You’re the host — choose what to play.' : `Waiting for ${this.pname(this.state.hostId)} to pick a game…`}</p>
        <div class="game-grid">${GAMES.map((g) => `
          <button class="game-card" data-type="${g.type}" ${!host || n < g.min ? 'disabled' : ''}>
            <span class="emoji">${g.emoji}</span><span class="gt">${g.title}</span>
            <span class="gd">${g.desc}</span>
            <span class="gp">${n < g.min ? `Needs ${g.min}+ players` : host ? 'Click to start ▶' : `${g.min}+ players`}</span>
          </button>`).join('')}
        </div>
        <div class="invite">📨 Invite friends: <code>${esc(url)}</code> <span>or room code <b style="color:var(--accent)">${this.state.code}</b></span></div>
      </div>`;
      stage.querySelectorAll('.game-card').forEach((b) => (b.onclick = () => this.startGame(b.dataset.type)));
    },
  };

  window.App = App;
})();
