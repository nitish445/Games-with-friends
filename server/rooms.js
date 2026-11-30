const games = require('./games');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COLORS = ['#ff6b6b', '#4dabf7', '#51cf66', '#fcc419', '#cc5de8', '#ff922b', '#20c997', '#f06595', '#748ffc', '#94d82d', '#22b8cf', '#e64980'];
const MAX_PLAYERS = 12;
const RECONNECT_GRACE_MS = 30_000;
const BOT_NAMES = ['Raju', 'Pinky', 'Golu', 'Chintu', 'Munni', 'Bablu', 'Tinku', 'Guddu'];

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);

class Room {
  constructor(io, code, onEmpty) {
    this.io = io;
    this.code = code;
    this.players = []; // ordered: { id, name, color, score, connected, socketId }
    this.hostId = null;
    this.gameType = null;
    this.game = null;
    this.timers = new Set(); // game timers, cleared whenever a game ends
    this.onEmpty = onEmpty;
    this.msgId = 0;
    this.opts = {}; // host's settings for the current game
    this.session = new Map(); // tonight's leaderboard: pid -> { name, color, pts, wins, games }
  }

  player(id) { return this.players.find((p) => p.id === id); }
  // 🤖 Computer players only count in games that support them (game module has `bots`).
  connected() { return this.players.filter((p) => p.connected && (!p.bot || this.botsOk)); }
  humans() { return this.players.filter((p) => p.connected && !p.bot); }
  isBot(id) { return !!this.player(id)?.bot; }

  // Make sure exactly n computer players sit in the room.
  syncBots(n) {
    const bots = this.players.filter((p) => p.bot);
    bots.slice(n).forEach((b) => { this.players = this.players.filter((p) => p !== b); });
    const used = new Set(this.players.map((x) => x.color));
    for (let k = bots.length; k < n && this.players.length < MAX_PLAYERS; k++) {
      const name = BOT_NAMES.find((x) => !this.players.some((p) => p.name === `🤖 ${x}`)) || `Bot ${k + 1}`;
      const color = COLORS.find((c) => !used.has(c)) || COLORS[k % COLORS.length];
      used.add(color);
      this.players.push({ id: `bot-${Math.random().toString(36).slice(2, 9)}`, name: `🤖 ${name}`, color, score: 0, connected: true, bot: true });
    }
  }

  // After every update, give computer players a moment and then let them act (one action at a time).
  scheduleBots() {
    const mod = this.module();
    clearTimeout(this.botTimer);
    if (!this.game || !mod?.botAct || !this.botsOk || !this.players.some((p) => p.bot)) return;
    const game = this.game;
    this.botTimer = setTimeout(() => {
      if (game !== this.game) return;
      try { mod.botAct(this, game); } catch (err) { console.error(`[${this.code}] bot error`, err); }
    }, 700 + Math.random() * 700);
  }
  connectedIds() { return this.connected().map((p) => p.id); }
  name(id) { return this.player(id)?.name ?? 'Someone'; }

  addScore(id, pts) {
    const p = this.player(id);
    if (p) p.score += pts;
  }

  emitAll(ev, data) { this.io.to(this.code).emit(ev, data); }
  emitTo(id, ev, data) {
    const p = this.player(id);
    if (p?.connected && p.socketId) this.io.to(p.socketId).emit(ev, data);
  }

  // Chat message. `only` optionally restricts the recipients (array of player ids).
  chat(msg, only) {
    const m = { id: ++this.msgId, ts: Date.now(), ...msg };
    if (only) only.forEach((id) => this.emitTo(id, 'chat', m));
    else this.emitAll('chat', m);
  }
  system(text, kind = 'info', only) { this.chat({ system: true, kind, text }, only); }

  setTimer(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }
  clearTimers() { this.timers.forEach(clearTimeout); this.timers.clear(); }

  module() { return this.gameType ? games[this.gameType] : null; }

  view(pid) {
    const mod = this.module();
    return {
      code: this.code,
      hostId: this.hostId,
      me: pid,
      players: this.players.map(({ id, name, color, score, connected, media }) => ({ id, name, color, score, connected, media: connected ? media || null : null })),
      gameType: this.gameType,
      opts: this.opts,
      session: [...this.session.entries()]
        .map(([id, v]) => ({ id, ...v }))
        .sort((a, b) => b.pts - a.pts || b.wins - a.wins),
      game: mod && this.game ? mod.view(this, this.game, pid) : null,
    };
  }

  // Add the finished game to tonight's leaderboard: 3/2/1 points for 1st/2nd/3rd, and a win for 1st.
  bankGame() {
    if (!this.game || this.banked) return;
    this.banked = true;
    const scored = this.players.filter((p) => p.score > 0).sort((a, b) => b.score - a.score);
    if (!scored.length) return;
    const ranks = [];
    scored.forEach((p, i) => { ranks.push(i > 0 && p.score === scored[i - 1].score ? ranks[i - 1] : i); });
    (this.gamePlayers || []).forEach((id) => {
      const p = this.player(id);
      if (!p) return;
      const e = this.session.get(id) || { name: p.name, color: p.color, pts: 0, wins: 0, games: 0 };
      e.name = p.name; e.color = p.color; e.games++;
      this.session.set(id, e);
    });
    scored.forEach((p, i) => {
      const e = this.session.get(p.id) || { name: p.name, color: p.color, pts: 0, wins: 0, games: 1 };
      e.pts += [3, 2, 1][ranks[i]] || 0;
      if (ranks[i] === 0) e.wins++;
      this.session.set(p.id, e);
    });
  }

  broadcast() {
    this.humans().forEach((p) => this.emitTo(p.id, 'room:state', this.view(p.id)));
    this.scheduleBots();
  }

  startGame(type, opts = {}) {
    const mod = games[type];
    if (!mod) return 'Unknown game';
    // Computer players: games that support them take the host's chosen number; other games drop them.
    const wantBots = mod.bots ? Math.max(0, Math.min(mod.maxBots || 5, Math.floor(Number(opts?.bots) || 0))) : 0;
    this.syncBots(wantBots);
    this.botsOk = !!mod.bots;
    if (this.connected().length < mod.minPlayers) return `${mod.title} needs at least ${mod.minPlayers} players${mod.bots ? ' (add 🤖 computer players in the settings)' : ''}`;
    // Settings are plain short values; each game validates the ones it uses.
    const clean = {};
    if (opts && typeof opts === 'object') {
      for (const [k, v] of Object.entries(opts).slice(0, 20)) {
        if (/^[a-zA-Z]{1,20}$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) clean[k] = typeof v === 'string' ? v.slice(0, 3000) : v;
      }
    }
    // Game-specific checks that depend on settings (e.g. Mafia needs 4 including bots).
    const prevOpts = this.opts;
    this.opts = clean;
    const problem = mod.check?.(this);
    if (problem) { this.opts = prevOpts; return problem; }
    this.bankGame();
    this.clearTimers();
    this.players.forEach((p) => { p.score = 0; });
    this.banked = false;
    this.gamePlayers = this.connectedIds();
    this.gameType = type;
    this.game = mod.create(this);
    this.system(`🎮 ${mod.title} started!`, 'good');
    if (mod.start) mod.start(this, this.game);
    this.broadcast();
    return null;
  }

  stopGame() {
    clearTimeout(this.botTimer);
    this.bankGame();
    this.clearTimers();
    this.gameType = null;
    this.game = null;
    this.broadcast();
  }

  pickNewHost() {
    if (this.player(this.hostId)?.connected) return;
    const next = this.humans()[0];
    if (next && next.id !== this.hostId) {
      this.hostId = next.id;
      this.system(`👑 ${next.name} is now the host`);
    }
  }

  removePlayer(id) {
    const idx = this.players.findIndex((p) => p.id === id);
    if (idx === -1) return;
    const [p] = this.players.splice(idx, 1);
    this.system(`${p.name} left`, 'warn');
    const mod = this.module();
    if (mod?.leave && this.game) mod.leave(this, this.game, id);
    this.pickNewHost();
    if (!this.players.some((x) => !x.bot)) { clearTimeout(this.botTimer); this.players = []; this.clearTimers(); this.onEmpty(this); return; }
    this.broadcast();
  }
}

class RoomManager {
  // opts.customCode: let room:create pass its own code (peer-to-peer hosts pick theirs first).
  constructor(io, opts = {}) {
    this.io = io;
    this.opts = opts;
    this.rooms = new Map();
  }

  newCode(preferred) {
    if (preferred && /^[A-Z0-9]{4}$/.test(preferred) && !this.rooms.has(preferred)) return preferred;
    let code;
    do {
      code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }

  join(socket, room, pid, rawName) {
    const name = clean(rawName, 16) || 'Player';
    let p = room.player(pid);
    if (p) {
      // Reconnecting player (e.g. page refresh) keeps their score and seat.
      if (p.removeTimer) clearTimeout(p.removeTimer);
      p.removeTimer = null;
      p.connected = true;
      p.socketId = socket.id;
      p.name = name;
      room.system(`${p.name} reconnected`);
    } else {
      if (room.players.length >= MAX_PLAYERS) return 'Room is full';
      const used = new Set(room.players.map((x) => x.color));
      const color = COLORS.find((c) => !used.has(c)) || COLORS[room.players.length % COLORS.length];
      p = { id: pid, name, color, score: 0, connected: true, socketId: socket.id };
      room.players.push(p);
      room.system(`${name} joined`, 'good');
      const mod = room.module();
      if (mod?.join && room.game) mod.join(room, room.game, pid);
    }
    if (!room.hostId || !room.player(room.hostId)?.connected) room.hostId = pid;
    socket.join(room.code);
    socket.data.room = room;
    socket.data.pid = pid;
    room.broadcast();
    return null;
  }

  handle(socket) {
    const validPid = (pid) => typeof pid === 'string' && /^[a-zA-Z0-9_-]{6,40}$/.test(pid);
    const reply = (cb, data) => typeof cb === 'function' && cb(data);

    socket.on('room:create', ({ name, pid, code: wanted } = {}, cb) => {
      if (!validPid(pid)) return reply(cb, { error: 'Bad player id' });
      this.leave(socket);
      const code = this.newCode(this.opts.customCode ? clean(wanted, 4).toUpperCase() : null);
      const room = new Room(this.io, code, (r) => this.rooms.delete(r.code));
      this.rooms.set(code, room);
      const error = this.join(socket, room, pid, name);
      reply(cb, error ? { error } : { code });
    });

    socket.on('room:join', ({ code, name, pid } = {}, cb) => {
      if (!validPid(pid)) return reply(cb, { error: 'Bad player id' });
      const room = this.rooms.get(clean(code, 8).toUpperCase());
      if (!room) return reply(cb, { error: 'Room not found — check the code' });
      if (socket.data.room !== room) this.leave(socket);
      const error = this.join(socket, room, pid, name);
      reply(cb, error ? { error } : { code: room.code });
    });

    socket.on('room:leave', () => this.leave(socket, true));

    socket.on('chat', (text) => {
      const { room, pid } = socket.data;
      if (!room) return;
      const t = clean(text, 200);
      if (!t) return;
      const mod = room.module();
      if (mod?.chat && room.game && mod.chat(room, room.game, pid, t)) return;
      const p = room.player(pid);
      room.chat({ from: pid, name: p.name, color: p.color, text: t });
    });

    socket.on('game:start', (arg, cb) => {
      const { room, pid } = socket.data;
      if (!room || room.hostId !== pid) return reply(cb, { error: 'Only the host can start a game' });
      const type = typeof arg === 'string' ? arg : String(arg?.type || '');
      const error = room.startGame(type, typeof arg === 'object' ? arg.opts : {});
      reply(cb, error ? { error } : { ok: true });
    });

    // Voice/video call status. The audio/video itself flows directly between browsers (WebRTC);
    // the room only shares who is in the call, their call peer id, and mic/camera state.
    socket.on('media', (m = {}) => {
      const { room, pid } = socket.data;
      const p = room?.player(pid);
      if (!p || typeof m !== 'object') return;
      const inCall = m.inCall === true && typeof m.peerId === 'string' && /^[a-zA-Z0-9-]{6,64}$/.test(m.peerId);
      const was = !!p.media?.inCall;
      p.media = inCall ? { inCall: true, peerId: m.peerId, mic: m.mic !== false, cam: m.cam === true } : null;
      if (inCall && !was) room.system(`📞 ${p.name} joined the call`);
      if (!inCall && was) room.system(`📞 ${p.name} left the call`);
      room.broadcast();
    });

    // Emoji reactions float across everyone's screen.
    const REACTIONS = ['😂', '🔥', '😱', '👏', '❤️', '💀', '🤯', '🎉'];
    let lastReact = 0;
    socket.on('react', (emoji) => {
      const { room, pid } = socket.data;
      if (!room || !REACTIONS.includes(emoji) || Date.now() - lastReact < 250) return;
      lastReact = Date.now();
      const p = room.player(pid);
      room.emitAll('react', { emoji, name: p?.name, color: p?.color });
    });

    socket.on('game:stop', () => {
      const { room, pid } = socket.data;
      if (room && room.hostId === pid) room.stopGame();
    });

    socket.on('game:action', (data) => {
      const { room, pid } = socket.data;
      const mod = room?.module();
      if (!mod || !room.game || !data || typeof data !== 'object') return;
      try {
        mod.action(room, room.game, pid, data, socket);
      } catch (err) {
        console.error(`[${room.code}] ${room.gameType} action error`, err);
      }
    });

    socket.on('disconnect', () => this.leave(socket));
  }

  // Leaving explicitly removes the player now; a dropped connection gets a grace period to reconnect.
  leave(socket, explicit = false) {
    const { room, pid } = socket.data;
    if (!room) return;
    socket.data.room = null;
    socket.leave(room.code);
    const p = room.player(pid);
    if (!p || p.socketId !== socket.id) return;
    if (explicit) return room.removePlayer(pid);
    p.connected = false;
    p.socketId = null;
    p.media = null;
    room.pickNewHost();
    room.broadcast();
    p.removeTimer = setTimeout(() => {
      if (!p.connected) room.removePlayer(pid);
    }, RECONNECT_GRACE_MS);
  }
}

module.exports = { RoomManager, Room };
