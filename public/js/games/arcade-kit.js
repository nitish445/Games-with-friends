/* Shared shell for solo / score-attack games: seeded randomness, personal bests, swipe + keys, end screen. */
window.ArcadeKit = (() => {
  // Small fast seeded random generator, so everyone in a room gets the same tiles/pieces.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const bestKey = (k) => `gwf-best-${k}`;
  function getBest(k) { try { return Number(localStorage.getItem(bestKey(k))) || 0; } catch { return 0; } }
  function saveBest(k, score, lower) {
    const old = getBest(k);
    const better = lower ? score > 0 && (!old || score < old) : score > old;
    if (better) try { localStorage.setItem(bestKey(k), String(score)); } catch { /* storage blocked */ }
    return { best: better ? score : old, isNew: better && (lower ? true : old > 0 || score > 0) };
  }
  // Swipe detection on an element: calls fn('left'|'right'|'up'|'down') or fn('tap').
  function swipe(target, fn, minDist = 24) {
    let sx = 0, sy = 0, on = false;
    target.addEventListener('pointerdown', (e) => { on = true; sx = e.clientX; sy = e.clientY; });
    target.addEventListener('pointerup', (e) => {
      if (!on) return;
      on = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < minDist) return fn('tap', e);
      fn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), e);
    });
    target.addEventListener('pointercancel', () => { on = false; });
  }
  const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down', A: 'left', D: 'right', W: 'up', S: 'down' };

  /* register(type, title, game) — game.setup(area, api, g) starts a fresh game and may return a cleanup function.
     api: rng, score(n) (live score), over(score, label) (finish), key(fn) (keyboard), variant, best, bestKey. */
  function register(type, title, game) {
    let app, el, seed = null, cleanup = null, ended = false, lastSent = 0, keyFns = [], curApi = null;
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      keyFns.forEach((f) => f(e));
    };
    const fmt = game.format || ((n) => Number(n).toLocaleString('en-IN'));
    function others(g) {
      const list = g.board.filter((b) => b.id !== app.pid);
      if (!list.length) return '';
      return `<div class="ar-others">${list.map((b) => `<span>${app.pname(b.id)} <b>${b.done ? (b.label || fmt(b.score)) : fmt(b.score)}</b>${b.done ? ' ✓' : ''}</span>`).join('')}</div>`;
    }
    App.registerGame(type, {
      mount(c, a) {
        app = a; el = c; seed = null;
        el.innerHTML = `<div class="ar"><div class="ar-top"><span class="ar-score">Score <b data-score>0</b></span><span class="ar-best">Best <b data-best>–</b></span>
          <button class="btn small ghost" data-quit>End</button></div><div data-others></div><div class="ar-area" data-area></div><div class="ar-end hidden" data-end></div></div>`;
        window.addEventListener('keydown', onKey);
      },
      unmount() { cleanup?.(); cleanup = null; window.removeEventListener('keydown', onKey); },
      tag: (g, id) => { const b = g?.board?.find((x) => x.id === id); return !b || g.phase === 'over' ? '' : b.done ? `✓ ${b.label || fmt(b.score)}` : fmt(b.score); },
      update(g) {
        const k = `${type}${g.variant ? `-${g.variant}` : ''}`;
        if (g.seed !== seed) {
          seed = g.seed; ended = false;
          cleanup?.(); keyFns = [];
          el.querySelector('[data-end]').classList.add('hidden');
          el.querySelector('[data-area]').classList.remove('hidden');
          el.querySelector('[data-quit]').classList.remove('hidden');
          const best = getBest(k);
          el.querySelector('[data-best]').textContent = best ? fmt(best) : '–';
          el.querySelector('[data-score]').textContent = fmt(0);
          const api = {
            rng: rng(g.seed), variant: g.variant, best, multi: g.board.length > 1,
            key: (fn) => keyFns.push((e) => { const d = KEYS[e.key]; if (fn(e, d)) e.preventDefault(); }),
            score(n) {
              el.querySelector('[data-score]').textContent = fmt(n);
              if (Date.now() - lastSent > 1500) { lastSent = Date.now(); app.action({ type: 'progress', score: n }); }
            },
            over(n, label) {
              if (ended) return;
              ended = true;
              const { best: b, isNew } = saveBest(k, n, game.lower);
              el.querySelector('[data-score]').textContent = label || fmt(n);
              el.querySelector('[data-best]').textContent = fmt(b);
              el.querySelector('[data-quit]').classList.add('hidden');
              api.ended = { n, label, isNew };
              Sfx.play(isNew ? 'win' : 'bad');
              app.action({ type: 'done', score: game.points ? game.points(n) : n, label: label || '' });
              showEnd(g);
            },
          };
          curApi = api;
          el.querySelector('[data-quit]').onclick = () => { if (confirm('End this game and submit your score?')) (game.quit ? game.quit(api) : api.over(game.current?.() ?? 0)); };
          cleanup = game.setup(el.querySelector('[data-area]'), api, g) || null;
        }
        el.querySelector('[data-others]').innerHTML = others(g);
        if (ended || g.phase === 'over') showEnd(g);
      },
    });
    function showEnd(g) {
      const end = el.querySelector('[data-end]');
      end.classList.remove('hidden');
      const e = curApi?.ended;
      const mine = g.me;
      if (g.phase === 'over') {
        // Results replace the board; the final board stays visible for a moment first.
        const area = el.querySelector('[data-area]'); // this game's board only (the container is reused by the next game)
        if (!area.classList.contains('hidden') && !end.dataset.hiding) {
          end.dataset.hiding = '1';
          const s0 = seed;
          setTimeout(() => { delete end.dataset.hiding; if (!area.isConnected || seed !== s0) return; area.classList.add('hidden'); end.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, mine?.done ? 900 : 0);
        }
        end.innerHTML = `${e?.isNew ? '<p class="ar-new">🎉 New personal best!</p>' : ''}${app.resultsHtml(g.results, `🏁 ${title}`)}`;
        app.bindResults(end);
      } else {
        end.innerHTML = `<div class="ar-wait"><b>${mine?.label || fmt(mine?.score || 0)}</b> ${e?.isNew ? '🎉 New best!' : ''}<p class="muted">Waiting for the others to finish…</p></div>`;
        end.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }
  return { rng, register, swipe, getBest };
})();
