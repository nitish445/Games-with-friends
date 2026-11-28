const { quickRounds } = require('./quickrounds');
const { HIGHLOW, ODD } = require('./quick-content');
const { shuffle, pick } = require('./util');

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// 🧮 Math Sprint: quick sums; type the answer.
const mathSprint = quickRounds({
  title: 'Math Sprint', askMs: 15_000, revealMs: 3_000, wrongPenalty: 1,
  gen(g, i) {
    const level = Math.min(3, Math.floor(i / 4));
    const kind = pick(level === 0 ? ['+', '-'] : level === 1 ? ['+', '-', '×'] : ['+', '-', '×', '÷', '×+']);
    let a, b, c, text, answer;
    if (kind === '+') { a = rand(10, 30 + level * 40); b = rand(10, 30 + level * 40); text = `${a} + ${b}`; answer = a + b; }
    else if (kind === '-') { a = rand(20, 60 + level * 40); b = rand(5, a); text = `${a} − ${b}`; answer = a - b; }
    else if (kind === '×') { a = rand(3, 9 + level * 3); b = rand(3, 12); text = `${a} × ${b}`; answer = a * b; }
    else if (kind === '÷') { b = rand(3, 12); answer = rand(3, 15); a = b * answer; text = `${a} ÷ ${b}`; }
    else { a = rand(3, 12); b = rand(3, 9); c = rand(5, 40); text = `${a} × ${b} + ${c}`; answer = a * b + c; }
    return { pub: { text }, answer };
  },
  check: (ans, v) => Number(String(v).trim()) === ans,
});

// 🎨 Colour Trap: tap the INK colour, not the word.
const COLOURS = [['RED', '#e03131'], ['BLUE', '#1971c2'], ['GREEN', '#2f9e44'], ['YELLOW', '#f2c200'], ['PURPLE', '#9c36b5'], ['ORANGE', '#f76707']];
const colourTrap = quickRounds({
  title: 'Colour Trap', askMs: 5_000, revealMs: 2_000, wrongPenalty: 2, roundChoices: [15, 20, 30], defRounds: 20,
  gen() {
    const opts = shuffle(COLOURS).slice(0, 4);
    const ink = pick(opts);
    const word = Math.random() < 0.8 ? pick(opts.filter((o) => o !== ink)) : ink;
    return { pub: { word: word[0], ink: ink[1], options: opts.map(([n, hex]) => ({ name: n, hex })) }, answer: ink[0] };
  },
  check: (ans, v) => v === ans,
});

// 🔍 Spot the Odd Emoji: one emoji in the grid is different; first to find it wins the round.
const oddEmoji = quickRounds({
  title: 'Spot the Odd Emoji', askMs: 20_000, revealMs: 3_000, wrongPenalty: 1, points: [5, 3, 2, 1],
  gen(g, i) {
    const [common, odd] = pick(ODD);
    const size = i < 3 ? 5 : i < 7 ? 6 : 7;
    const at = rand(0, size * size - 1);
    return { pub: { size, common, odd, at: null, cells: Array.from({ length: size * size }, (_, k) => (k === at ? odd : common)) }, answer: at };
  },
  check: (ans, v) => Number(v) === ans,
});

// ⬆️⬇️ Higher or Lower: which of the two is bigger?
const highLow = quickRounds({
  title: 'Higher or Lower', askMs: 12_000, revealMs: 4_000, wrongPenalty: 0, points: [3, 2, 2, 1],
  gen() {
    for (;;) {
      const set = pick(HIGHLOW);
      const [a, b] = shuffle(set.items).slice(0, 2);
      const big = Math.max(a[1], b[1]), small = Math.min(a[1], b[1]);
      if (big / small < 1.25) continue;
      return { pub: { cat: set.cat, unit: set.unit, a: a[0], b: b[0], values: null, reveal: { [a[0]]: a[1], [b[0]]: b[1] } }, answer: a[1] > b[1] ? 'a' : 'b' };
    }
  },
  check: (ans, v) => v === ans,
});
// Values are part of pub (needed for the reveal) but must stay hidden while asking:
const hlView = highLow.view;
highLow.view = (room, g, pid) => {
  const v = hlView(room, g, pid);
  if (v.pub && v.phase === 'ask') v.pub = { ...v.pub, reveal: null };
  return v;
};

module.exports = { mathSprint, colourTrap, oddEmoji, highLow };
