/*
 * Voice & video calls inside a room.
 *
 * Every participant connects directly to every other (WebRTC "mesh", via PeerJS, including its
 * free relay servers for strict networks). The room only shares who's in the call and their
 * mic/camera state, so this works the same with the Node server and on static hosting (Vercel).
 * To avoid two people calling each other at once, the player with the smaller id always dials.
 */
window.Call = (() => {
  const $ = (s) => document.querySelector(s);
  let app = null;
  let peer = null;
  let stream = null;
  let inCall = false;
  let joining = false;
  let mini = false;
  let retryTimer = null;
  const conns = new Map(); // pid -> { call, peerId, stream, at }
  const attempts = new Map(); // pid -> last dial time
  const tiles = new Map(); // pid -> tile element
  const meters = new Map(); // pid -> { source, analyser }
  let audioCtx = null;
  let meterTimer = null;

  try { mini = localStorage.getItem('gwf-call-mini') === '1'; } catch { /* ignore */ }

  const members = () => (app?.state?.players || []).filter((p) => p.connected && p.media?.inCall);
  const micOn = () => !!stream?.getAudioTracks()[0]?.enabled;
  const camOn = () => { const t = stream?.getVideoTracks()[0]; return !!t && t.enabled && t.readyState === 'live'; };

  // Tell the game screen something changed (e.g. so Charades can show the actor's camera).
  const changed = () => window.dispatchEvent(new Event('gwf-call'));

  function announce() {
    setTimeout(changed, 0);
    if (!app?.socket) return;
    app.socket.emit('media', inCall && peer ? { inCall: true, peerId: peer.id, mic: micOn(), cam: camOn() } : { inCall: false });
  }

  function getMedia(video) {
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: video ? { width: { ideal: 480 }, height: { ideal: 360 }, frameRate: { ideal: 20, max: 24 }, facingMode: 'user' } : false,
    });
  }

  function openPeer() {
    return new Promise((resolve, reject) => {
      const p = new Net.Peer(`gwf-call-${Math.random().toString(36).slice(2, 12)}`, Net.peerOptions());
      const done = () => { clearTimeout(t); p.off('open', onOpen); p.off('error', onErr); };
      const onOpen = () => { done(); resolve(p); };
      const onErr = (e) => { done(); p.destroy(); reject(e); };
      const t = setTimeout(() => onErr(new Error('timeout')), 15000);
      p.on('open', onOpen);
      p.on('error', onErr);
    });
  }

  async function join(video) {
    if (inCall || joining) return;
    if (!navigator.mediaDevices?.getUserMedia) return app.toast('Calls need a secure (https) page and an up-to-date browser.');
    if (!window.Net?.Peer) return app.toast('The call service didn’t load. Please refresh.');
    joining = true;
    render();
    try {
      stream = await getMedia(video);
    } catch (e) {
      joining = false;
      render();
      return app.toast(e?.name === 'NotAllowedError'
        ? `Please allow ${video ? 'camera and microphone' : 'microphone'} access to join the call.`
        : `Couldn’t start your ${video ? 'camera' : 'microphone'}. Is another app using it?`);
    }
    try {
      peer = await openPeer();
    } catch {
      stopStream();
      joining = false;
      render();
      return app.toast('Couldn’t reach the call service. Check your internet and try again.');
    }
    peer.on('call', onIncoming);
    peer.on('error', (e) => console.warn('[call]', e.type || e));
    peer.on('disconnected', () => { if (inCall && peer && !peer.destroyed) setTimeout(() => peer && !peer.destroyed && peer.reconnect(), 1000); });
    inCall = true;
    joining = false;
    attempts.clear();
    retryTimer = setInterval(sync, 3000);
    announce();
    Sfx.play('good');
    sync();
  }

  function stopStream() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  function leave({ silent = false } = {}) {
    if (!inCall && !joining) return;
    inCall = false;
    joining = false;
    clearInterval(retryTimer);
    conns.forEach((c) => c.call.close());
    conns.clear();
    peer?.destroy();
    peer = null;
    stopStream();
    [...tiles.keys()].forEach(removeTile);
    if (!silent) announce();
    render();
  }

  function onIncoming(call) {
    const pid = call.metadata?.pid;
    if (!inCall || !pid) { call.close(); return; }
    call.answer(stream);
    wire(pid, call);
  }

  function dial(pid, peerId) {
    attempts.set(pid, Date.now());
    // Always offer to receive video, so a voice-only caller still sees the other person's camera.
    const call = peer.call(peerId, stream, { metadata: { pid: app.pid }, constraints: { offerToReceiveAudio: true, offerToReceiveVideo: true } });
    if (call) wire(pid, call);
  }

  function wire(pid, call) {
    const old = conns.get(pid);
    if (old && old.call !== call) old.call.close();
    const entry = { call, peerId: call.peer, stream: null, at: Date.now() };
    conns.set(pid, entry);
    call.on('stream', (s) => { entry.stream = s; render(); changed(); });
    const drop = () => { if (conns.get(pid) === entry) { conns.delete(pid); render(); } };
    call.on('close', drop);
    call.on('error', () => { call.close(); drop(); });
    // Notice dead connections quickly (ICE failure), so we can redial.
    const pc = call.peerConnection;
    if (pc) pc.addEventListener('iceconnectionstatechange', () => { if (['failed', 'closed'].includes(pc.iceConnectionState)) { call.close(); drop(); } });
  }

  // Keep connections in line with who the room says is in the call.
  function sync() {
    if (!inCall || !peer) { render(); return; }
    const ms = members();
    for (const [pid, c] of conns) {
      const m = ms.find((p) => p.id === pid);
      // Gone, rejoined with a new call id, or stuck without media for too long: drop it.
      if (!m || m.media.peerId !== c.peerId || (!c.stream && Date.now() - c.at > 15000)) { c.call.close(); conns.delete(pid); }
    }
    for (const m of ms) {
      if (m.id === app.pid || conns.has(m.id)) continue;
      if (app.pid < m.id && Date.now() - (attempts.get(m.id) || 0) > 4000) dial(m.id, m.media.peerId);
    }
    render();
  }

  // ---------- Speaking indicator ----------
  function meter(pid, s) {
    if (meters.has(pid) || !s?.getAudioTracks().length) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(s);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      meters.set(pid, { source, analyser, data: new Uint8Array(analyser.fftSize) });
      if (!meterTimer) meterTimer = setInterval(tickMeters, 120);
    } catch { /* not supported */ }
  }
  function tickMeters() {
    if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {});
    meters.forEach((m, pid) => {
      m.analyser.getByteTimeDomainData(m.data);
      let sum = 0;
      for (const v of m.data) sum += (v - 128) * (v - 128);
      const rms = Math.sqrt(sum / m.data.length);
      tiles.get(pid)?.classList.toggle('speaking', rms > 6);
    });
    if (!meters.size) { clearInterval(meterTimer); meterTimer = null; }
  }

  // ---------- Tiles ----------
  function tileFor(pid) {
    let t = tiles.get(pid);
    if (!t) {
      t = document.createElement('div');
      t.className = 'ct';
      t.dataset.pid = pid;
      t.innerHTML = '<video autoplay playsinline></video><div class="ct-av"></div><span class="ct-name"></span>';
      t.addEventListener('click', () => t.classList.toggle('big'));
      tiles.set(pid, t);
    }
    return t;
  }
  function removeTile(pid) {
    const m = meters.get(pid);
    if (m) { try { m.source.disconnect(); } catch { /* ignore */ } meters.delete(pid); }
    tiles.get(pid)?.remove();
    tiles.delete(pid);
  }

  function render() {
    if (!app?.state) return;
    const ms = members();
    const bar = $('#callBar');
    const btn = $('#callBtn');
    btn.classList.toggle('hidden', inCall);
    btn.classList.toggle('live', ms.length > 0);
    btn.textContent = joining ? '⏳' : '📞';
    btn.title = ms.length ? `${ms.length} in the call. Join!` : 'Start a voice or video call';
    const show = inCall || ms.length > 0;
    bar.classList.toggle('hidden', !show);
    bar.classList.toggle('mini', mini);
    if (!show) return;

    // Tiles: everyone in the call (me first).
    const wrap = $('#callTiles');
    const order = [...ms].sort((a, b) => (a.id === app.pid ? -1 : b.id === app.pid ? 1 : 0));
    const keep = new Set();
    order.forEach((p) => {
      keep.add(p.id);
      const t = tileFor(p.id);
      const me = p.id === app.pid;
      const s = me ? stream : conns.get(p.id)?.stream;
      const video = t.querySelector('video');
      if (s && video.srcObject !== s) { video.srcObject = s; video.muted = me; video.play().catch(() => {}); }
      if (s) meter(p.id, s);
      const cam = me ? camOn() : !!p.media?.cam && !!s?.getVideoTracks().length;
      t.classList.toggle('cam', cam && !mini);
      t.classList.toggle('me', me);
      t.classList.toggle('waiting', !me && inCall && !s);
      const av = t.querySelector('.ct-av');
      av.style.background = p.color;
      av.textContent = p.name[0]?.toUpperCase() || '?';
      t.querySelector('.ct-name').textContent = `${me ? 'You' : p.name}${p.media?.mic === false ? ' 🔇' : ''}${!me && inCall && !s ? ' …' : ''}`;
      if (t.parentElement !== wrap) wrap.appendChild(t);
    });
    [...tiles.keys()].forEach((pid) => { if (!keep.has(pid)) removeTile(pid); });

    const ctrls = $('#callCtrls');
    ctrls.innerHTML = inCall
      ? `<button class="cb ${micOn() ? '' : 'off'}" data-c="mic" title="${micOn() ? 'Mute' : 'Unmute'}">${micOn() ? '🎤' : '🔇'}</button>
         <button class="cb ${camOn() ? '' : 'off'}" data-c="cam" title="${camOn() ? 'Turn camera off' : 'Turn camera on'}">${camOn() ? '📹' : '📷'}</button>
         <button class="cb" data-c="mini" title="${mini ? 'Show videos' : 'Shrink videos'}">${mini ? '⤢' : '⤡'}</button>
         <button class="cb end" data-c="leave" title="Leave the call">📞</button>`
      : `<span class="call-hint">${ms.length} in the call</span>
         <button class="btn small" data-c="voice">🎤 Join</button><button class="btn small primary" data-c="video">📹 Join</button>`;
    ctrls.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => control(b.dataset.c)));
  }

  async function control(c) {
    if (c === 'voice') return join(false);
    if (c === 'video') return join(true);
    if (c === 'leave') { leave(); Sfx.play('pop'); return; }
    if (c === 'mini') {
      mini = !mini;
      try { localStorage.setItem('gwf-call-mini', mini ? '1' : '0'); } catch { /* ignore */ }
      return render();
    }
    if (c === 'mic') {
      const t = stream?.getAudioTracks()[0];
      if (t) t.enabled = !t.enabled;
    }
    if (c === 'cam') return toggleCam();
    announce();
    render();
  }

  async function toggleCam() {
    const t = stream?.getVideoTracks()[0];
    if (t) { t.enabled = !t.enabled; announce(); render(); return; }
    // Joined with voice only: rejoin with the camera (everyone redials automatically).
    const micWasOn = micOn();
    leave({ silent: true });
    await join(true);
    const a = stream?.getAudioTracks()[0];
    if (a && !micWasOn) { a.enabled = false; announce(); render(); }
  }

  return {
    init(a) {
      app = a;
      $('#callBtn').onclick = () => {
        const menu = $('#callMenu');
        menu.classList.toggle('hidden');
      };
      $('#callMenu').onclick = (e) => {
        const b = e.target.closest('[data-c]');
        if (!b) return;
        $('#callMenu').classList.add('hidden');
        control(b.dataset.c);
      };
      document.addEventListener('click', (e) => {
        if (!e.target.closest('#callMenu') && !e.target.closest('#callBtn')) $('#callMenu').classList.add('hidden');
      });
    },
    onState: () => sync(),
    leave: () => leave(),
    announce: () => { if (inCall) announce(); },
    get inCall() { return inCall; },
    // For games that want to show someone's camera big (e.g. the Charades actor).
    streamOf(pid) { return pid === app?.pid ? stream : conns.get(pid)?.stream || null; },
    camOf(pid) {
      if (pid === app?.pid) return camOn();
      const p = app?.player(pid);
      return !!p?.media?.cam && !!conns.get(pid)?.stream?.getVideoTracks().length;
    },
    enableCam: () => (inCall ? (camOn() ? null : toggleCam()) : join(true)),
  };
})();
