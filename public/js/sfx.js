/* Sound effects synthesized with Web Audio (no files to download) + phone vibration. */
window.Sfx = (() => {
  let ctx = null;
  let muted = false;
  try { muted = localStorage.getItem('gwf-muted') === '1'; } catch { /* storage blocked */ }

  const audio = () => {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  };
  // Browsers only allow audio after a user gesture: unlock on the first tap/key.
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => audio(), { once: true, capture: true }));

  function tone(freq, at, dur, type = 'sine', vol = 0.14, slideTo) {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime + at;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const SOUNDS = {
    turn: () => { tone(660, 0, 0.12); tone(880, 0.12, 0.2); },
    good: () => { tone(523, 0, 0.1); tone(659, 0.09, 0.1); tone(784, 0.18, 0.25); },
    bad: () => tone(196, 0, 0.3, 'sawtooth', 0.07, 130),
    pop: () => tone(700, 0, 0.08, 'triangle', 0.1, 1200),
    go: () => tone(1046, 0, 0.22, 'square', 0.07),
    msg: () => tone(1250, 0, 0.05, 'sine', 0.05),
    start: () => { [392, 523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.18, 'triangle', 0.1)); },
    win: () => { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, i * 0.11, 0.22, 'triangle', 0.12)); },
    spin: () => tone(180, 0, 2.6, 'sawtooth', 0.04, 900),
    dice: () => { for (let i = 0; i < 6; i++) tone(300 + Math.random() * 500, i * 0.05, 0.04, 'square', 0.05); },
    card: () => tone(1800, 0, 0.04, 'triangle', 0.06, 900),
    tick: () => tone(1500, 0, 0.03, 'square', 0.03),
  };
  const VIBES = { turn: [60, 40, 60], go: [120], bad: [200], win: [80, 50, 80, 50, 160] };

  return {
    get muted() { return muted; },
    play(name) {
      if (muted) return;
      try { SOUNDS[name]?.(); } catch { /* audio unavailable */ }
      if (VIBES[name] && navigator.vibrate) try { navigator.vibrate(VIBES[name]); } catch { /* not allowed */ }
    },
    // A musical note (for games like Memory Sequence and Tap Tap Dhol).
    note(freq, dur = 0.3, type = 'triangle', vol = 0.18) { if (!muted) try { tone(freq, 0, dur, type, vol); } catch { /* audio unavailable */ } },
    toggle() {
      muted = !muted;
      try { localStorage.setItem('gwf-muted', muted ? '1' : '0'); } catch { /* ignore */ }
      if (!muted) SOUNDS.pop();
      return muted;
    },
  };
})();
