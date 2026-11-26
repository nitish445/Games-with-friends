/* Tic-Tac-Toe and Connect Four share the same 1v1 "winner stays on" flow. */
(() => {
  const MARKS = {
    tictactoe: ['X', 'O'],
    connect4: ['🔴', '🟡'],
  };

  function make(type) {
    let app, el;
    return {
      mount(container, a) { app = a; el = container; },
      highlight: (g) => (g ? g.seats : []),
      tag(g, id) {
        if (!g) return '';
        const s = g.seats.indexOf(id);
        if (s >= 0) return `playing ${MARKS[type][s]}`;
        const q = g.queue.indexOf(id);
        return q >= 0 ? `up next #${q + 1}` : '';
      },
      update(g) {
        const [m0, m1] = MARKS[type];
        const me = g.mySeat;
        const myTurn = !g.result && g.seats.length === 2 && g.turn === me;
        let status;
        if (g.seats.length < 2) status = 'Waiting for another player to join…';
        else if (g.result?.winner) status = g.result.winner === app.pid ? '<span class="you">You win! 🎉</span>' : `${app.pname(g.result.winner)} wins!`;
        else if (g.result?.draw) status = 'It’s a draw 🤝';
        else if (myTurn) status = '<span class="you">Your turn!</span>';
        else status = `${app.pname(g.seats[g.turn])}’s turn`;

        const seats = g.seats.map((id, i) => `<span class="seat ${!g.result && g.turn === i ? 'turn' : ''}"><span class="mark">${[m0, m1][i]}</span>${app.pname(id)}${id === app.pid ? ' (you)' : ''}</span>`).join('<b>vs</b>');
        const win = new Set(g.result?.line || []);
        let board;
        if (type === 'tictactoe') {
          board = `<div class="ttt">${g.board.map((v, i) => `<button data-cell="${i}" class="${v !== null ? `s${v}` : ''} ${win.has(i) ? 'win' : ''} ${myTurn ? 'mine' : ''}" ${!myTurn || v !== null ? 'disabled' : ''}>${v === null ? '' : [m0, m1][v] === 'X' ? '✕' : '◯'}</button>`).join('')}</div>`;
        } else {
          const cols = Array.from({ length: 7 }, (_, c) => `<div class="col" data-col="${c}">${Array.from({ length: 6 }, (_, r) => {
            const i = r * 7 + c, v = g.board[i];
            return `<div class="cell ${v !== null ? `s${v}` : ''} ${win.has(i) ? 'win' : ''} ${i === g.last ? 'last' : ''}"></div>`;
          }).join('')}</div>`).join('');
          board = `<div class="c4 ${myTurn ? 'active' : ''}">${cols}</div>`;
        }
        const canNext = g.result && (me >= 0 || app.isHost());
        const queue = g.queue.length ? `<p class="queue">Up next: ${g.queue.map((id) => app.pname(id)).join(', ')}</p>` : '';
        el.innerHTML = `<div class="duel">
          <div class="duel-players">${seats}</div>
          <p class="status">${status}</p>
          ${board}
          ${canNext ? '<button class="btn primary" data-next>Next round ▶</button>' : ''}
          ${me < 0 && g.seats.length === 2 ? '<p class="queue">You’re watching — winner stays on, you’ll rotate in.</p>' : ''}
          ${queue}
        </div>`;
        el.querySelectorAll('[data-cell]').forEach((b) => (b.onclick = () => app.action({ type: 'move', cell: Number(b.dataset.cell) })));
        if (myTurn) el.querySelectorAll('[data-col]').forEach((c) => (c.onclick = () => app.action({ type: 'move', col: Number(c.dataset.col) })));
        el.querySelector('[data-next]')?.addEventListener('click', () => app.action({ type: 'next' }));
      },
    };
  }

  App.registerGame('tictactoe', make('tictactoe'));
  App.registerGame('connect4', make('connect4'));
})();
