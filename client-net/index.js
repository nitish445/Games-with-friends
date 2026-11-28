/*
 * Peer-to-peer mode for static hosting (Vercel, Netlify, GitHub Pages…).
 *
 * The player who creates a room runs the exact same RoomManager + game modules as the Node server,
 * inside their browser tab. Friends connect to that tab over WebRTC data channels (PeerJS; its free
 * public broker is only used to set up connections). Small adapters below mimic the bits of the
 * Socket.IO API that server/rooms.js and public/js/app.js use, so the game code is shared unchanged.
 */
const { Peer } = require('peerjs');
const { io: ioClient } = require('socket.io-client');
const { RoomManager } = require('../server/rooms');

const PREFIX = 'gwf-games-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const PING_MS = 3000;
const DEAD_MS = 12000; // no message for this long = connection is gone
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// PeerJS's JSON channel rejects messages over ~16 KB (and that error used to drop the player).
// Big messages (drawings, long game states) are split into pieces and put back together on arrival.
const PIECE = 4000; // chars; ≤ 12 KB even if every char takes 3 bytes
const enc = new TextEncoder();
function packets(msg) {
  const s = JSON.stringify(msg);
  if (s.length * 3 < 15000 || enc.encode(s).length < 15000) return [msg];
  const id = Math.random().toString(36).slice(2, 10);
  const n = Math.ceil(s.length / PIECE);
  return Array.from({ length: n }, (_, i) => ({ t: 'c', id, i, n, d: s.slice(i * PIECE, (i + 1) * PIECE) }));
}
function assembler() {
  const parts = new Map();
  // Returns the whole message once every piece is in, otherwise null.
  return (m) => {
    if (m?.t !== 'c') return m;
    if (typeof m.d !== 'string' || !(m.n > 0) || m.n > 2000) return null;
    let p = parts.get(m.id);
    if (!p) { p = []; parts.set(m.id, p); if (parts.size > 20) parts.delete(parts.keys().next().value); }
    p[m.i] = m.d;
    if (p.filter((x) => x !== undefined).length < m.n) return null;
    parts.delete(m.id);
    try { return JSON.parse(p.join('')); } catch { return null; }
  };
}

// ICE servers help browsers find a path to each other through home routers and firewalls.
// PeerJS's defaults (Google STUN + PeerJS's free TURN relay) plus Cloudflare STUN, plus any TURN relay
// the site owner configured (window.GWF_CONFIG.turn, written at build time from env vars).
function iceServers() {
  const list = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
  ];
  const turn = window.GWF_CONFIG?.turn;
  if (turn?.urls?.length) list.unshift({ urls: turn.urls, username: turn.username, credential: turn.credential });
  return list;
}

// Optional self-hosted PeerJS broker: ?peerHost=host:port or window.GWF_PEER_HOST.
function peerOptions() {
  const opts = { debug: 0, config: { iceServers: iceServers(), sdpSemantics: 'unified-plan' } };
  const custom = new URLSearchParams(location.search).get('peerHost') || window.GWF_PEER_HOST;
  if (custom) {
    const [host, port] = custom.split(':');
    Object.assign(opts, { host, port: Number(port) || 443, path: '/', secure: (Number(port) || 443) === 443 });
  }
  return opts;
}

class Emitter {
  constructor() { this.handlers = new Map(); }
  on(ev, fn) { if (!this.handlers.has(ev)) this.handlers.set(ev, []); this.handlers.get(ev).push(fn); return this; }
  off(ev, fn) { const l = this.handlers.get(ev); if (l && l.includes(fn)) l.splice(l.indexOf(fn), 1); return this; }
  once(ev, fn) { const w = (...a) => { this.off(ev, w); fn(...a); }; return this.on(ev, w); }
  fire(ev, ...args) { [...(this.handlers.get(ev) || [])].forEach((fn) => fn(...args)); }
}

// ---------- Host side: what server/rooms.js sees as `io` and `socket` ----------

class HostIO {
  constructor() { this.sockets = new Map(); this.rooms = new Map(); }
  to(target) { return { emit: (ev, data) => this.deliver(target, ev, data) }; }
  deliver(target, ev, data, except) {
    const ids = this.sockets.has(target) ? [target] : [...(this.rooms.get(target) || [])];
    ids.forEach((id) => { if (id !== except) this.sockets.get(id)?.send(ev, data); });
  }
}

class HostSocket extends Emitter {
  constructor(io, id, send) {
    super();
    this.io = io;
    this.id = id;
    this.data = {};
    this.send = send;
    this.closed = false;
    io.sockets.set(id, this);
  }
  emit(ev, data) { this.send(ev, data); }
  join(room) { if (!this.io.rooms.has(room)) this.io.rooms.set(room, new Set()); this.io.rooms.get(room).add(this.id); }
  leave(room) { this.io.rooms.get(room)?.delete(this.id); }
  to(room) { return { emit: (ev, data) => this.io.deliver(room, ev, data, this.id) }; }
  receive(ev, data, ack) { this.fire(ev, data, ack); }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.io.sockets.delete(this.id);
    this.io.rooms.forEach((set) => set.delete(this.id));
    this.fire('disconnect');
  }
}

// ---------- Client side: what public/js/app.js sees as its socket ----------

class ClientSocket extends Emitter {
  constructor() { super(); this.connected = false; this.acks = new Map(); this.n = 0; this.transmit = () => {}; }
  emit(ev, data, cb) {
    let id;
    if (typeof cb === 'function') { id = ++this.n; this.acks.set(id, cb); }
    this.transmit({ t: 'e', ev, data, id });
  }
  timeout(ms) {
    return {
      emit: (ev, data, cb) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; cb(new Error('timeout')); } }, ms);
        this.emit(ev, data, (res) => { if (done) return; done = true; clearTimeout(t); cb(null, res); });
      },
    };
  }
  handle(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'a') { const cb = this.acks.get(msg.id); this.acks.delete(msg.id); cb?.(msg.res); }
    else if (msg.t === 'e') this.fire(msg.ev, msg.data);
  }
  disconnect() {}
}

function openPeer(id) {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, peerOptions()) : new Peer(peerOptions());
    const done = () => { clearTimeout(t); peer.off('open', onOpen); peer.off('error', onError); };
    const onOpen = () => { done(); resolve(peer); };
    const onError = (e) => { done(); peer.destroy(); reject(e); };
    const t = setTimeout(() => onError(Object.assign(new Error('Couldn’t reach the connection service. Check your internet and try again.'), { type: 'timeout' })), 15000);
    peer.on('open', onOpen);
    peer.on('error', onError);
  });
}

function keepSignaling(peer) {
  // Losing the broker doesn't drop existing connections, but we need it for new joins/reconnects.
  peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.reconnect(), 1000); });
  peer.on('error', (e) => console.warn('[p2p]', e.type, e.message));
}

// Create a room: this tab becomes the game server.
async function startHost() {
  let peer, code;
  for (let attempt = 0; attempt < 6 && !peer; attempt++) {
    code = randomCode();
    try { peer = await openPeer(PREFIX + code); }
    catch (e) {
      if (e.type === 'unavailable-id') continue;
      if (e.type === 'browser-incompatible') throw new Error('This browser doesn’t support peer-to-peer games. Try Chrome, Edge, Firefox or Safari.');
      throw new Error('Couldn’t reach the connection service. Check your internet and try again.');
    }
  }
  if (!peer) throw new Error('Couldn’t create a room, please try again.');
  keepSignaling(peer);

  const io = new HostIO();
  const manager = new RoomManager(io, { customCode: true });

  const conns = new Map(); // conn -> { hs, lastSeen }
  const send = (conn, msg) => { try { if (conn.open) packets(msg).forEach((x) => conn.send(x)); } catch { /* channel closing */ } };
  const drop = (conn) => { const c = conns.get(conn); if (!c) return; conns.delete(conn); c.hs.close(); conn.close(); };

  // Heartbeat both ways, so a vanished browser is noticed in seconds rather than minutes.
  const heartbeat = setInterval(() => {
    conns.forEach((c, conn) => (Date.now() - c.lastSeen > DEAD_MS ? drop(conn) : send(conn, { t: 'p' })));
  }, PING_MS);
  const goodbye = () => { conns.forEach((_, conn) => send(conn, { t: 'bye' })); };
  window.addEventListener('pagehide', goodbye);

  peer.on('connection', (conn) => {
    conn.on('open', () => {
      const hs = new HostSocket(io, `${conn.peer}:${conn.connectionId}`, (ev, data) => send(conn, { t: 'e', ev, data }));
      const entry = { hs, lastSeen: Date.now() };
      conns.set(conn, entry);
      manager.handle(hs);
      const join = assembler();
      conn.on('data', (raw) => {
        entry.lastSeen = Date.now();
        const msg = join(raw);
        if (!msg || msg.t !== 'e' || typeof msg.ev !== 'string' || msg.ev === 'room:create') return;
        const ack = msg.id ? (res) => send(conn, { t: 'a', id: msg.id, res }) : undefined;
        hs.receive(msg.ev, msg.data, ack);
      });
      conn.on('close', () => drop(conn));
      conn.on('error', () => drop(conn));
    });
  });

  // The host's own player talks to the in-tab server through an in-memory socket pair.
  const client = new ClientSocket();
  const local = new HostSocket(io, 'local-host', (ev, data) => {
    const copy = clone(data);
    queueMicrotask(() => client.handle({ t: 'e', ev, data: copy }));
  });
  client.transmit = (msg) => {
    const data = clone(msg.data);
    const ack = msg.id ? (res) => { const r = clone(res); queueMicrotask(() => client.handle({ t: 'a', id: msg.id, res: r })); } : undefined;
    queueMicrotask(() => local.receive(msg.ev, data, ack));
  };
  manager.handle(local);
  client.connected = true;
  client.isHost = true;
  client.disconnect = () => {
    client.connected = false;
    goodbye();
    clearInterval(heartbeat);
    window.removeEventListener('pagehide', goodbye);
    setTimeout(() => peer.destroy(), 300); // let the goodbyes go out first
  };
  return { socket: client, code };
}

// Solo: a private room that lives only in this tab. No network needed at all.
function startLocal() {
  const io = new HostIO();
  const manager = new RoomManager(io, { customCode: true });
  const client = new ClientSocket();
  const local = new HostSocket(io, 'local-solo', (ev, data) => {
    const copy = clone(data);
    queueMicrotask(() => client.handle({ t: 'e', ev, data: copy }));
  });
  client.transmit = (msg) => {
    const data = clone(msg.data);
    const ack = msg.id ? (res) => { const r = clone(res); queueMicrotask(() => client.handle({ t: 'a', id: msg.id, res: r })); } : undefined;
    queueMicrotask(() => local.receive(msg.ev, data, ack));
  };
  manager.handle(local);
  client.connected = true;
  client.isHost = true;
  client.solo = true;
  client.disconnect = () => { client.connected = false; local.close(); };
  return { socket: client, code: randomCode() };
}

// Join a room: connect to the host's tab. Reconnects automatically if the link drops.
async function joinHost(code) {
  let peer;
  try { peer = await openPeer(null); }
  catch { throw new Error('Couldn’t reach the connection service. Check your internet and try again.'); }
  keepSignaling(peer);
  const client = new ClientSocket();
  let conn = null;
  let stopped = false;
  let lastSeen = Date.now();

  const watchdog = setInterval(() => {
    if (!conn || !client.connected) return;
    if (Date.now() - lastSeen > DEAD_MS) { const c = conn; conn = null; c.close(); onClose(); }
    else { try { conn.open && conn.send({ t: 'p' }); } catch { /* closing */ } }
  }, PING_MS);

  const connectOnce = () => new Promise((resolve, reject) => {
    const c = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
    const cleanup = () => { clearTimeout(t); peer.off('error', onErr); };
    const fail = (msg) => { cleanup(); c.close(); reject(new Error(msg)); };
    const onErr = (e) => { if (e.type === 'peer-unavailable') fail('Room not found. Check the code, and make sure the host still has the game open.'); };
    const t = setTimeout(() => fail('Couldn’t connect to the host. Some Wi-Fi networks block direct connections: try mobile data or another Wi-Fi, or ask the site owner to switch on the game server (see README).'), 15000);
    peer.on('error', onErr);
    c.on('open', () => {
      cleanup();
      conn = c;
      client.transmit = (m) => c.open && packets(m).forEach((x) => c.send(x));
      lastSeen = Date.now();
      const join = assembler();
      c.on('data', (raw) => {
        if (c !== conn) return;
        lastSeen = Date.now();
        const m = join(raw);
        if (!m) return;
        if (m?.t === 'bye') { stopped = true; client.connected = false; client.fire('host-lost'); return; }
        client.handle(m);
      });
      c.on('close', () => { if (c === conn) onClose(); });
      client.connected = true;
      client.fire('connect');
      resolve();
    });
  });

  async function onClose() {
    if (stopped || !client.connected) return;
    client.connected = false;
    client.fire('disconnect');
    for (let i = 0; i < 8 && !stopped; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      if (stopped) return;
      try { await connectOnce(); return; } catch { /* keep trying */ }
    }
    if (!stopped) client.fire('host-lost');
  }

  try { await connectOnce(); }
  catch (e) { peer.destroy(); throw e; }
  client.disconnect = () => { stopped = true; clearInterval(watchdog); client.connected = false; conn?.close(); peer.destroy(); };
  return client;
}

// Peer + options are also used by the voice/video call module (in both server and peer-to-peer modes).
window.Net = { startHost, startLocal, joinHost, Peer, peerOptions, io: ioClient };
