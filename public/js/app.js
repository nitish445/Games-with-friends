/* Core client: connection, rooms, lobby, players, chat. Game UIs register themselves via App.registerGame. */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const GAMES = [
    { type: 'scribble', emoji: '✏️', title: 'Scribble', min: 2, desc: 'One player draws, everyone else races to guess the word in chat.' },
    { type: 'imposter', emoji: '🕵️', title: 'Imposter', min: 3, desc: 'Everyone knows the secret word, except one. Give clues, then vote out the imposter.' },
    { type: 'trivia', emoji: '🧠', title: 'Trivia Quiz', min: 1, desc: '10 questions, everyone answers at once. Faster correct answers score more.' },
    { type: 'mostlikely', emoji: '👉', title: 'Most Likely To', min: 3, desc: 'Who’s most likely to…? Vote for a friend and score by matching the crowd.' },
    { type: 'typing', emoji: '⌨️', title: 'Typing Race', min: 1, desc: 'Race to type the sentence perfectly. Live progress bars and WPM.' },
    { type: 'reflex', emoji: '⚡', title: 'Reflex', min: 1, desc: 'Wait for green, then click! Fastest reactions win; jump early and you’re out.' },
    { type: 'tictactoe', emoji: '❌', title: 'Tic-Tac-Toe', min: 2, desc: 'Classic 1v1. With more players, winner stays on.' },
    { type: 'connect4', emoji: '🔴', title: 'Connect Four', min: 2, desc: 'Drop discs, connect four in a row. Winner stays on.' },
    { type: 'dots', emoji: '🟦', title: 'Dots & Boxes', min: 2, desc: '2–4 players draw lines. Close a box to score and go again.' },
    { type: 'memory', emoji: '🃏', title: 'Memory Match', min: 2, desc: 'Take turns flipping cards. Find a pair to score and flip again.' },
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
    action(data) { this.socket?.emit('game:action', data); },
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
      el.querySelector('[data-lobby]')?.addEventListener('click', () => this.socket?.emit('game:stop'));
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

      const showError = (msg) => { $('#homeError').textContent = msg; };
      const status = (t) => { $('#connStatus').textContent = t; };
      const busy = (on) => { $('#createBtn').disabled = on; $('#joinBtn').disabled = on; };

      // Two ways to play:
      //  - "server": the Node server (npm start / Render / Railway) serves the Socket.IO client.
      //  - "p2p": static hosting (Vercel etc.). The room creator's tab runs the game, friends connect over WebRTC.
      this.mode = typeof io === 'function' ? 'server' : window.Net ? 'p2p' : 'none';
      if (this.mode === 'none') {
        showError('Couldn’t load the game files. Please refresh the page.');
        return;
      }

      // Emit with an acknowledgement, and report instead of hanging if nothing answers.
      const request = (sock, ev, data) => new Promise((resolve) => {
        sock.timeout(10000).emit(ev, data, (err, res) => resolve(err ? { error: 'No response, please try again.' } : res));
      });

      const enter = (res) => {
        showError('');
        store.set('gwf-room', res.code);
        history.replaceState(null, '', `${location.pathname}?room=${res.code}`);
        $('#home').classList.add('hidden');
        $('#room').classList.remove('hidden');
        $('#chatLog').innerHTML = '';
        if (this.socket.isHost) this.system('You’re hosting this room from this tab. Keep it open: closing or refreshing it ends the room for everyone.');
      };

      if (this.mode === 'server') {
        this.socket = io({ reconnectionDelayMax: 3000 });
        this.attach(this.socket);
        status('🟡 Connecting to server…');
        this.socket.on('connect', () => status('🟢 Connected'));
        this.socket.on('connect_error', () => status('🔴 Can’t reach the server, retrying…'));
      } else {
        status('🌐 Peer-to-peer mode: the room runs in the creator’s browser');
      }

      const getName = () => {
        const n = nameInput.value.trim();
        if (!n) { showError('Pick a name first'); nameInput.focus(); return null; }
        store.set('gwf-name', n, true);
        return n;
      };

      const create = async () => {
        const name = getName();
        if (!name) return;
        busy(true);
        showError('Creating room…');
        try {
          let wanted;
          if (this.mode === 'p2p') {
            const { socket, code } = await Net.startHost();
            this.socket = socket;
            this.attach(socket);
            wanted = code;
          } else if (!this.socket.connected) {
            throw new Error('Can’t reach the game server right now. Please try again in a moment.');
          }
          const res = await request(this.socket, 'room:create', { name, pid, code: wanted });
          if (res?.error) throw new Error(res.error);
          enter(res);
        } catch (e) {
          this.dropP2P();
          showError(e.message || 'Something went wrong, please try again.');
        } finally { busy(false); }
      };

      const join = async () => {
        const name = getName();
        const code = codeInput.value.trim().toUpperCase();
        if (!name) return;
        if (code.length !== 4) { showError('Enter the 4-letter room code'); return; }
        busy(true);
        showError('Joining…');
        try {
          if (this.mode === 'p2p') {
            this.dropP2P();
            this.socket = await Net.joinHost(code);
            this.attach(this.socket);
          } else if (!this.socket.connected) {
            throw new Error('Can’t reach the game server right now. Please try again in a moment.');
          }
          const res = await request(this.socket, 'room:join', { code, name, pid });
          if (res?.error) throw new Error(res.error);
          enter(res);
        } catch (e) {
          this.dropP2P();
          showError(e.message || 'Couldn’t join, please try again.');
        } finally { busy(false); }
      };

      $('#createBtn').onclick = create;
      $('#joinBtn').onclick = join;
      codeInput.addEventListener('keydown', (e) => e.key === 'Enter' && join());
      nameInput.addEventListener('keydown', (e) => e.key === 'Enter' && (codeInput.value.trim() ? join() : create()));

      // Arriving via an invite link with a saved name: join straight away.
      if (urlCode && nameInput.value) {
        if (this.mode === 'p2p' || this.socket.connected) join();
        else this.socket.once('connect', join);
      } else (nameInput.value ? codeInput : nameInput).focus();

      $('#copyLink').onclick = async () => {
        const url = `${location.origin}${location.pathname}?room=${this.state.code}`;
        try { await navigator.clipboard.writeText(url); this.toast('Invite link copied!'); } catch { prompt('Copy this link:', url); }
      };
      $('#leaveBtn').onclick = () => {
        if (this.socket?.isHost && !confirm('You’re the host. Leaving closes the room for everyone. Leave?')) return;
        this.socket?.emit('room:leave');
        setTimeout(() => this.dropP2P(), 200);
        this.leaveToHome();
      };
      $('#stopBtn').onclick = () => { if (confirm('End the game for everyone?')) this.socket.emit('game:stop'); };
      $('#chatForm').onsubmit = (e) => {
        e.preventDefault();
        const t = $('#chatInput').value.trim();
        if (t) this.socket?.emit('chat', t);
        $('#chatInput').value = '';
      };

      // A peer-to-peer host closing their tab ends the room, so ask first.
      window.addEventListener('beforeunload', (e) => {
        if (this.socket?.isHost && this.state) { e.preventDefault(); e.returnValue = ''; }
      });

      setInterval(() => this.tickTimers(), 250);
    },

    // Wire a socket (Socket.IO or peer-to-peer) to the UI.
    attach(s) {
      s.on('room:state', (st) => { if (s === this.socket) this.render(st); });
      s.on('chat', (m) => { if (s === this.socket) this.addChat(m); });
      s.on('draw', (op) => { if (s === this.socket) this.current?.ui.onDraw?.(op); });
      s.on('disconnect', () => { if (s === this.socket && this.state) this.toast('Connection lost, reconnecting…'); });
      // Rejoin after a dropped connection (same player id, so score and seat are kept).
      s.on('connect', () => {
        const code = store.get('gwf-room', null);
        const name = store.get('gwf-name', null);
        if (s === this.socket && this.state && code && name) {
          s.emit('room:join', { code, name, pid: this.pid }, (res) => (res?.error ? this.leaveToHome(res.error) : this.toast('Reconnected!')));
        }
      });
      s.on('host-lost', () => {
        if (s !== this.socket) return;
        this.dropP2P();
        this.leaveToHome('Lost connection to the host. They may have closed the room.');
      });
    },

    dropP2P() {
      if (this.mode === 'p2p' && this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
    },

    system(text) { this.addChat({ system: true, kind: 'warn', text }); },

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
