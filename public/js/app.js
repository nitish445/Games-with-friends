/* Core client: connection, rooms, lobby, players, chat. Game UIs register themselves via App.registerGame. */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Settings the host can pick before starting. Keys must match what each server game reads.
  const S = {
    rounds: (values, def, label = 'Rounds') => ({ key: 'rounds', label, type: 'choice', values, def }),
    lang: { key: 'lang', label: 'Language', type: 'choice', values: ['en', 'hi', 'mix'], labels: { en: 'English', hi: 'Hinglish', mix: 'Mix' }, def: 'en' },
    teams: { key: 'teams', label: 'Play in teams (🔴 Red vs 🔵 Blue)', type: 'bool' },
    level: { key: 'level', label: '🤖 Computer level', type: 'choice', values: ['easy', 'medium', 'hard'], labels: { easy: '😊 Easy', medium: '🙂 Medium', hard: '😈 Hard' }, def: 'medium' },
    // Computer players. In solo, defaults to enough to start the game.
    bots: (max, soloDef = 1) => ({ key: 'bots', label: '🤖 Computer players', type: 'choice', values: Array.from({ length: max + 1 }, (_, i) => i), labels: { 0: 'None' }, def: 0, soloDef }),
  };
  const GAMES = [
    { cat: 'solo', type: 'daily', emoji: '🗓️', title: 'Daily Challenge', min: 1, desc: 'A new set every day, the same for everyone: today’s word, 5 jumbles and speed maths. Keep your streak and share your score!' },
    { cat: 'solo', type: 'shabd', emoji: '🟩', title: 'Shabd', min: 1, desc: 'Guess the 5-letter word in 6 tries: 🟩 right spot, 🟨 wrong spot. English or Hinglish! Race friends on the same word.',
      settings: [{ key: 'lang', label: 'Words', type: 'choice', values: ['en', 'hi'], labels: { en: 'English', hi: 'Hinglish' }, def: 'en' }] },
    { cat: 'solo', type: 'braingym', emoji: '🏋️', title: 'Brain Gym', min: 1, desc: 'A mixed workout: maths, colours, odd emoji, bigger-or-smaller, jumbles and flags, one after another.', settings: [S.rounds([6, 12, 18], 12)] },
    { cat: 'solo', type: 'wordsearch', emoji: '🔎', title: 'Word Search', min: 1, desc: 'Find 8 hidden words (any direction!) in a themed grid. Faster = more points.' },
    { cat: 'solo', type: 'nonogram', emoji: '🖼️', title: 'Nonogram', min: 1, desc: 'Use the number clues to shade the grid and reveal a hidden picture.',
      settings: [{ key: 'variant', label: 'Puzzle', type: 'choice', values: ['10', '5'], labels: { 10: '10×10 picture', 5: '5×5 quick' }, def: '10' }] },
    { cat: 'solo', type: 'jumble', emoji: '🔤', title: 'Jumble', min: 1, desc: 'Unscramble the word before time runs out: animals, food, cities, sports and more.', settings: [S.rounds([10, 15, 20], 10)] },
    { cat: 'solo', type: 'flags', emoji: '🌍', title: 'Flags & Capitals', min: 1, desc: 'Name the country from its flag, or pick its capital. 80 countries.',
      settings: [S.rounds([10, 15, 20], 10), { key: 'mode', label: 'Questions', type: 'choice', values: ['mix', 'flag', 'capital'], labels: { mix: 'Mix', flag: 'Flags', capital: 'Capitals' }, def: 'mix' }] },
    { cat: 'solo', type: 'solitaire', emoji: '🂡', title: 'Solitaire', min: 1, desc: 'Classic patience: build the four suits from Ace to King. Tap a card and it moves itself!',
      settings: [{ key: 'variant', label: 'Draw', type: 'choice', values: ['1', '3'], labels: { 1: 'Draw 1 (easier)', 3: 'Draw 3 (classic)' }, def: '1' }] },
    { cat: 'solo', type: 'minesweeper', emoji: '💣', title: 'Minesweeper', min: 1, desc: 'Clear the field without hitting a mine. Numbers tell you how many mines are next door.',
      settings: [{ key: 'variant', label: 'Level', type: 'choice', values: ['easy', 'medium', 'hard'], labels: { easy: 'Easy 9×9', medium: 'Medium 12×12', hard: 'Hard 14×14' }, def: 'easy' }] },
    { cat: 'solo', type: 'fruit', emoji: '🍉', title: 'Fruit Slice', min: 1, desc: 'Swipe to slice flying fruit, combo for bonus points, and never touch a 💣!' },
    { cat: 'solo', type: 'dhol', emoji: '🥁', title: 'Tap Tap Dhol', min: 1, desc: 'Rhythm game: tap DHA, GE, NA, TIN as the beats hit the line. Build a combo!' },
    { cat: 'solo', type: 'g2048', emoji: '🔢', title: '2048', min: 1, desc: 'Swipe to slide tiles; equal numbers merge. Can you make 2048? With friends: same tiles, highest score wins.' },
    { cat: 'solo', type: 'snake', emoji: '🐍', title: 'Snake', min: 1, desc: 'Eat apples, grow longer, get faster. Don’t bite yourself!' },
    { cat: 'solo', type: 'blocks', emoji: '🧱', title: 'Falling Blocks', min: 1, desc: 'Stack the falling shapes and clear full lines. It speeds up every 10 lines.' },
    { cat: 'solo', type: 'memory1', emoji: '🎵', title: 'Memory Sequence', min: 1, desc: 'Watch the lights and sounds, then repeat the pattern. One more step each round.' },
    { cat: 'solo', type: 'slide', emoji: '🧩', title: 'Slide Puzzle', min: 1, desc: 'Slide the numbered tiles back into order in as few moves as you can.',
      settings: [{ key: 'variant', label: 'Size', type: 'choice', values: ['3', '4', '5'], labels: { 3: '3×3 easy', 4: '4×4 classic', 5: '5×5 hard' }, def: '4' }] },
    { cat: 'party', type: 'charades', emoji: '🎭', title: 'Dumb Charades', min: 2, desc: 'Act out a movie on your video call, no talking! Everyone else guesses in chat.',
      settings: [S.rounds([1, 2, 3], 2), { key: 'actTime', label: 'Acting time', type: 'choice', values: [60, 100, 150], unit: 's', def: 100 },
        { key: 'category', label: 'What to act', type: 'choice', values: ['all', 'Bollywood', 'Hollywood', 'Actions'], labels: { all: 'Everything' }, def: 'all' },
        S.teams, { key: 'words', label: 'Your own titles (one per line or comma-separated)', type: 'text', placeholder: 'e.g. Rahul’s wedding dance, Our Goa trip' },
        { key: 'onlyCustom', label: 'Use only my titles', type: 'bool' }] },
    { cat: 'party', type: 'truthdare', emoji: '🍾', title: 'Truth or Dare', min: 2, desc: 'Spin the bottle! Whoever it picks chooses Truth or Dare… or chickens out 🐔',
      settings: [S.rounds([10, 15, 25], 15, 'Spins'), S.lang,
        { key: 'truths', label: 'Your own truths', type: 'text', placeholder: 'One per line' },
        { key: 'dares', label: 'Your own dares', type: 'text', placeholder: 'One per line' }] },
    { cat: 'party', type: 'mafia', emoji: '🔪', title: 'Mafia', min: 2, desc: 'Secret roles. The Mafia strike at night; the town argues and votes by day. Bots can fill in if you’re short!',
      settings: [{ key: 'storyteller', label: '📖 Storyteller mode: each morning a player makes up the story of the night', type: 'bool', def: true },
        { key: 'trial', label: '⚖️ Trials: the accused gets last words, then Guilty/Innocent vote', type: 'bool', def: true },
        { key: 'sheriff', label: '⭐ Add a Sheriff (their vote counts double)', type: 'bool' },
        { key: 'jester', label: '🃏 Add a Jester (wins alone if voted out, 5+ players)', type: 'bool' },
        { key: 'godfather', label: '🎩 Add a Godfather (Mafia boss the Detective can’t catch, 5+ players)', type: 'bool' },
        { key: 'bots', label: '🤖 Bots (Mafia needs 4 players in total)', type: 'choice', values: [0, 1, 2, 3, 4], def: 0 },
        { key: 'dayTime', label: 'Discussion time', type: 'choice', values: [60, 120, 180], unit: 's', def: 120 }] },
    { cat: 'party', type: 'antakshari', emoji: '🎵', title: 'Antakshari', min: 2, desc: 'Sing a song starting with the last letter of the previous one! Others vote if it counts.',
      settings: [S.rounds([10, 20, 30], 20, 'Turns'), { key: 'time', label: 'Time to start singing', type: 'choice', values: [20, 30, 45], unit: 's', def: 30 }] },
    { cat: 'party', type: 'fake', emoji: '🤥', title: 'Fake Answers', min: 3, desc: 'Write a fake answer to a weird question, then spot the real one. Fool your friends!',
      settings: [S.rounds([3, 5, 8], 5)] },
    { cat: 'party', type: 'scribble', emoji: '✏️', title: 'Scribble', min: 2, desc: 'One player draws, everyone else races to guess the word in chat.',
      settings: [S.rounds([2, 3, 4, 5], 3), { key: 'drawTime', label: 'Drawing time', type: 'choice', values: [60, 80, 120], unit: 's', def: 80 },
        { key: 'words', label: 'Your own words', type: 'text', placeholder: 'e.g. samosa, auto rickshaw, our teacher' },
        { key: 'onlyCustom', label: 'Use only my words', type: 'bool' },
        { key: 'teams', label: 'Pictionary teams (🔴 vs 🔵, needs 4+). Your team guesses, the other team can steal for half points', type: 'bool' }] },
    { cat: 'party', type: 'imposter', emoji: '🕵️', title: 'Imposter', min: 3, desc: 'Everyone knows the secret word, except one. Give clues, then vote out the imposter.',
      settings: [S.rounds([1, 2, 3], 2, 'Clue rounds')] },
    { cat: 'party', type: 'npat', emoji: '📝', title: 'Name Place Animal Thing', min: 2, desc: 'The classic! One letter, fill every category fast. Shout STOP when you’re done!',
      settings: [S.rounds([3, 5, 8], 5), { key: 'time', label: 'Time per round', type: 'choice', values: [45, 60, 90], unit: 's', def: 60 },
        { key: 'extra', label: '🎬🍲 Also Movie & Food', type: 'bool' }] },
    { cat: 'party', type: 'story', emoji: '📜', title: 'Story Chain', min: 3, desc: 'Write the next line seeing only the line before. Then read the chaos aloud and vote the funniest line!',
      settings: [S.rounds([4, 6, 8], 6, 'Lines per story')] },
    { cat: 'party', type: 'vibe', emoji: '🎚️', title: 'Vibe Check', min: 3, desc: 'One clue, one secret spot on a scale (Cold ↔ Hot). Slide to where you think it is!',
      settings: [S.rounds([1, 2, 3], 1, 'Turns each')] },
    { cat: 'party', type: 'spywords', emoji: '🕵️‍♀️', title: 'Spy Words', min: 4, desc: '🔴 vs 🔵 teams. Spymasters give one-word clues; teammates find their agents and dodge the assassin 💀' },
    { cat: 'party', type: 'twotruths', emoji: '🤞', title: 'Two Truths & a Lie', min: 3, desc: 'Write 3 facts about yourself, one fake. Can your friends spot the lie?' },
    { cat: 'party', type: 'wyr', emoji: '🤔', title: 'Would You Rather', min: 2, desc: 'Impossible choices! See how the group splits, with a point for siding with the majority.',
      settings: [S.rounds([5, 10, 15], 10), S.lang] },
    { cat: 'party', type: 'telephone', emoji: '📞', title: 'Broken Telephone', min: 3, desc: 'Write a phrase, the next person draws it, the next guesses the drawing… then watch how wrong it all went! 😂' },
    { cat: 'party', type: 'caption', emoji: '😂', title: 'Caption This', min: 3, desc: 'A silly scene appears. Everyone writes a caption, then votes for the funniest (anonymously).', settings: [S.rounds([3, 5, 8], 5)] },
    { cat: 'party', type: 'hotseat', emoji: '🔥', title: 'Hot Seat', min: 2, desc: 'One friend in the hot seat. Everyone guesses their answer to a question about them. Who knows them best?', settings: [S.rounds([1, 2], 1, 'Turns each')] },
    { cat: 'party', type: 'whowrote', emoji: '🕵️', title: 'Kaun Hai Ye?', min: 3, desc: 'Everyone answers a personal question anonymously. Then guess who wrote each answer. Fool your friends for points!', settings: [S.rounds([1, 2, 3], 2, 'Questions')] },
    { cat: 'party', type: 'mda', emoji: '💍', title: 'Marry Date Avoid', min: 2, desc: 'Maggi, Biryani or Pani puri? Give each a 💍, 🌹 or 🏃. Match the group’s majority to score.', settings: [S.rounds([5, 8, 12], 8)] },
    { cat: 'party', type: 'songguess', emoji: '🎵', title: 'Song Guess', min: 1, desc: 'Name the Bollywood song from emoji clues, then the film, year and singers. Guess early for more points!',
      settings: [S.rounds([5, 10, 15], 10), { key: 'era', label: 'Songs', type: 'choice', values: ['all', 'classic', 'modern'], labels: { all: 'All', classic: 'Before 2005', modern: '2005 onwards' }, def: 'all' }] },
    { cat: 'party', type: 'ladder', emoji: '💰', title: 'Kaun Banega Champion', min: 1, desc: 'Everyone climbs the ₹1 crore question ladder together. 50:50, audience poll, or walk away with your winnings!' },
    { cat: 'party', type: 'emoji', emoji: '😀', title: 'Emoji Guess', min: 1, desc: 'Decode emoji puzzles: ☀️👓 = Sunglasses! Movies, food, places, word combos & phrases, with hints that unlock as you go.',
      settings: [
        { key: 'mode', label: 'How to answer', type: 'choice', values: ['choices', 'type'], labels: { choices: '👆 Pick from 4 (easy)', type: '⌨️ Type it (harder)' }, def: 'choices' },
        { key: 'pack', label: 'Puzzles', type: 'choice', values: ['all', 'Words', 'Food', 'Places', 'Bollywood', 'Hollywood', 'Phrases'], labels: { all: 'Everything', Words: 'Word combos' }, def: 'all' },
        S.rounds([5, 10, 15], 10)] },
    { cat: 'party', type: 'neverhave', emoji: '🙋', title: 'Never Have I Ever', min: 2, desc: 'Answer secretly, then the big reveal: who has done it? 👀',
      settings: [S.rounds([8, 12, 20], 12), S.lang] },
    { cat: 'party', type: 'mostlikely', emoji: '👉', title: 'Most Likely To', min: 3, desc: 'Who’s most likely to…? Vote for a friend and score by matching the crowd.',
      settings: [S.rounds([5, 8, 12], 8), S.lang] },
    { cat: 'party', type: 'wordchain', emoji: '🔤', title: 'Word Chain', min: 2, desc: 'Say a word starting with the last letter of the previous one, before the timer runs out!',
      settings: [{ key: 'time', label: 'Starting time per word', type: 'choice', values: [10, 15, 20], unit: 's', def: 15 }, { key: 'lives', label: 'Lives', type: 'choice', values: [1, 2, 3], def: 3 }] },
    { cat: 'board', type: 'teenpatti', emoji: '🂡', title: 'Teen Patti', min: 2, desc: 'The 3-card favourite with pretend chips: blind or seen, chaal, raise, show or pack!',
      settings: [S.rounds([5, 10, 20], 10, 'Hands')] },
    { cat: 'board', type: 'chess', emoji: '♟️', title: 'Chess', min: 2, desc: 'Full rules: castling, en passant, promotion, checkmate. Winner stays on for the next challenger.' },
    { cat: 'board', type: 'business', emoji: '🏙️', title: 'Business Board', min: 2, desc: 'Buy Indian cities, collect rent, build houses & hotels, make deals with friends. Richest after the last round wins!',
      settings: [S.rounds([15, 25, 40], 25)] },
    { cat: 'board', type: 'carrom', emoji: '🎯', title: 'Carrom', min: 1, desc: 'Flick the striker! Real physics, 2–4 players, each from their own side. ⚪ 20, ⚫ 10, 🔴 queen 50 (cover her!). Alone = practice: clear the board in as few shots as you can.' },
    { cat: 'board', type: 'rummy', emoji: '🃏', title: 'Rummy', min: 2, desc: '13-card Indian Rummy: make sequences and sets, wild jokers, pure sequence rule, drop or declare. Auto-arrange helps!',
      settings: [S.rounds([1, 3, 5], 3, 'Deals')] },
    { cat: 'board', type: 'mines', emoji: '💣', title: 'Mine Battle', min: 1, desc: 'One shared minefield, take turns. Dig safe cells for points, flag mines to go again, and don’t go 💥!',
      settings: [{ key: 'size', label: 'Board', type: 'choice', values: ['small', 'medium', 'large'], labels: { small: 'Small 8×8', medium: 'Medium 10×10', large: 'Large 12×12' }, def: 'medium' }] },
    { cat: 'board', type: 'checkers', emoji: '🔴', title: 'Checkers', min: 2, desc: 'Classic draughts: diagonal moves, compulsory jumps, multi-jumps and kings. Winner stays on.' },
    { cat: 'board', type: 'reversi', emoji: '⚫', title: 'Reversi', min: 2, desc: 'Sandwich your opponent’s discs to flip them. Most discs when the board fills up wins.' },
    { cat: 'board', type: 'ludo', emoji: '🎲', title: 'Ludo', min: 2, desc: 'The classic! Roll a 6 to come out, capture opponents, race all 4 tokens home.' },
    { cat: 'board', type: 'tambola', emoji: '🎟️', title: 'Tambola', min: 1, desc: 'Housie! Mark called numbers on your ticket and claim Early Five, Lines and Full House.',
      settings: [{ key: 'speed', label: 'Seconds between numbers', type: 'choice', values: [4, 6, 9], unit: 's', def: 6 }, { key: 'autoMark', label: 'Auto-mark my ticket', type: 'bool' }] },
    { cat: 'board', type: 'bluff', emoji: '🃏', title: 'Bluff', min: 2, desc: 'Play cards face-down and claim what they are. Call “Bluff!” if you think someone’s lying.' },
    { cat: 'board', type: 'colorclash', emoji: '🌈', title: 'Color Clash', min: 2, desc: 'The colour-matching card game: Skip, Reverse, +2, Wild +4. Empty your hand first!' },
    { cat: 'board', type: 'battleship', emoji: '🚢', title: 'Battleship', min: 2, desc: 'Hide your fleet, then take turns firing at your opponent’s grid. Sink them all!' },
    { cat: 'board', type: 'snakes', emoji: '🐍', title: 'Snakes & Ladders', min: 2, desc: 'Roll the dice, climb ladders, dodge snakes. First to 100 wins.' },
    { cat: 'board', type: 'tictactoe', emoji: '❌', title: 'Tic-Tac-Toe', min: 2, desc: 'Classic 1v1. With more players, winner stays on.' },
    { cat: 'board', type: 'connect4', emoji: '🟡', title: 'Connect Four', min: 2, desc: 'Drop discs, connect four in a row. Winner stays on.' },
    { cat: 'board', type: 'dots', emoji: '🟦', title: 'Dots & Boxes', min: 2, desc: '2–4 players draw lines. Close a box to score and go again.' },
    { cat: 'board', type: 'memory', emoji: '🃏', title: 'Memory Match', min: 2, desc: 'Take turns flipping cards. Find a pair to score and flip again.' },
    { cat: 'quick', type: 'kabaddi', emoji: '🤼', title: 'Kabaddi Dash', min: 2, desc: '🔴 vs 🔵! Raiders mash KABADDI to keep breathing and tag defenders; defenders time the perfect TACKLE.',
      settings: [S.rounds([6, 10, 14], 10, 'Raids')] },
    { cat: 'quick', type: 'sudoku', emoji: '🔢', title: 'Sudoku Race', min: 1, desc: 'Same puzzle for everyone. Race to solve it first; wrong numbers count as mistakes.',
      settings: [{ key: 'level', label: 'Difficulty', type: 'choice', values: ['easy', 'medium', 'hard'], labels: { easy: 'Easy · 10 min', medium: 'Medium · 15 min', hard: 'Hard · 20 min' }, def: 'easy' }] },
    { cat: 'quick', type: 'colourtrap', emoji: '🎨', title: 'Colour Trap', min: 1, desc: 'The word says RED but it’s painted blue. Tap the INK colour, fast! Harder than it looks.',
      settings: [S.rounds([15, 20, 30], 20)] },
    { cat: 'quick', type: 'oddemoji', emoji: '🔍', title: 'Spot the Odd Emoji', min: 1, desc: 'One emoji in the grid is different. First to spot it wins the round!', settings: [S.rounds([10, 15, 20], 10)] },
    { cat: 'quick', type: 'math', emoji: '🧮', title: 'Math Sprint', min: 1, desc: 'Quick sums that get harder. Fastest correct answer scores the most.', settings: [S.rounds([10, 15, 20], 10)] },
    { cat: 'quick', type: 'highlow', emoji: '⬆️', title: 'Higher or Lower', min: 1, desc: 'Which is taller, faster, bigger or heavier? Mountains, animals, planets, countries…', settings: [S.rounds([10, 15, 20], 10)] },
    { cat: 'quick', type: 'hangman', emoji: '🪢', title: 'Hangman', min: 1, desc: 'Take turns picking letters. Six lives for the group; solve it on your turn for a bonus!',
      settings: [S.rounds([3, 5, 8], 5, 'Words')] },
    { cat: 'quick', type: 'trivia', emoji: '🧠', title: 'Trivia Quiz', min: 1, desc: 'Everyone answers at once. Faster correct answers score more.',
      settings: [S.rounds([5, 10, 15], 10, 'Questions'), { key: 'pack', label: 'Questions', type: 'choice', values: ['general', 'india'], labels: { general: 'General (English)', india: 'India (Hinglish)' }, def: 'general' },
        { key: 'time', label: 'Time per question', type: 'choice', values: [10, 15, 20], unit: 's', def: 15 }, S.teams] },
    { cat: 'quick', type: 'typing', emoji: '⌨️', title: 'Typing Race', min: 1, desc: 'Race to type the sentence perfectly. Live progress bars and WPM.', settings: [S.rounds([1, 3, 5], 3)] },
    { cat: 'quick', type: 'reflex', emoji: '⚡', title: 'Reflex', min: 1, desc: 'Wait for green, then tap! Fastest reactions win; jump early and you’re out.', settings: [S.rounds([3, 5, 10], 5)] },
    { cat: 'quick', type: 'rps', emoji: '✊', title: 'RPS Showdown', min: 2, desc: 'Everyone throws at once. Score a point for every player you beat.', settings: [S.rounds([3, 5, 10], 5)] },
  ];
  // Games you can play against the computer: extra settings are added in front of their own.
  const BOT_SETTINGS = {
    chess: [S.level, S.bots(1)], checkers: [S.level, S.bots(1)], reversi: [S.level, S.bots(1)], tictactoe: [S.level, S.bots(1)], connect4: [S.level, S.bots(1)],
    ludo: [S.bots(3, 3)], snakes: [S.bots(5, 2)], teenpatti: [S.bots(5, 3)], rummy: [S.bots(5, 2)],
  };
  GAMES.forEach((g) => {
    if (!BOT_SETTINGS[g.type]) return;
    g.bots = true;
    g.desc += ' 🤖 Play vs computer too!';
    g.settings = [...BOT_SETTINGS[g.type], ...(g.settings || [])];
  });
  const CATS = { solo: '🧩 Solo & arcade', party: '🎉 Party games', board: '🎲 Board & card games', quick: '⚡ Quick games' };
  // Playable alone: one-player games, and games where 🤖 computer players fill the seats.
  const soloOK = (g) => g.min <= 1 || g.bots;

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

    // Phones/tablets: used for "Tap" vs "Click" wording and native sharing.
    touch: window.matchMedia?.('(pointer: coarse)').matches ?? false,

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
    // 🔴 Red 120 · 🔵 Blue 90, with "(your team)".
    teamBar(teams, scores) {
      if (!teams || !scores) return '';
      const mine = teams[this.pid];
      const lead = scores[0] === scores[1] ? -1 : scores[0] > scores[1] ? 0 : 1;
      return `<div class="team-bar">${['🔴 Red', '🔵 Blue'].map((n, i) => `<span class="team-pill t${i} ${lead === i ? 'lead' : ''}">${n} ${scores[i]}${mine === i ? ' · you' : ''}</span>`).join('')}</div>`;
    },
    // Shared "game over" panel with host controls.
    resultsHtml(results, title) {
      const medals = ['🥇', '🥈', '🥉'];
      return `<div class="results"><h3>${title}</h3>
        ${results.map((p, i) => `<div class="row"><span class="rank">${medals[i] || i + 1}</span>${this.avatar(p, 28)}<span class="pname">${esc(p.name)}</span>${p.note ? `<span class="muted">${esc(p.note)}</span>` : ""}<span class="pscore">${p.score}</span></div>`).join('')}
        ${this.isHost()
          ? `<div class="actions"><button class="btn primary" data-again>Play again</button><button class="btn" data-lobby>Back to lobby</button></div>`
          : `<p class="muted" style="text-align:center">Waiting for the host…</p>`}
      </div>`;
    },
    bindResults(el) {
      el.querySelector('[data-again]')?.addEventListener('click', () => this.startGame(this.state.gameType));
      el.querySelector('[data-lobby]')?.addEventListener('click', () => this.socket?.emit('game:stop'));
    },
    // Start with the host's saved settings for this game (used by "Play again" too).
    startGame(type, opts) {
      const settings = opts ?? this.savedSettings(type);
      this.socket.emit('game:start', { type, opts: settings }, (res) => res?.error && this.toast(res.error));
    },
    savedSettings(type) {
      try { return JSON.parse(localStorage.getItem(`gwf-set-${type}`) || '{}'); } catch { return {}; }
    },

    // Settings sheet shown to the host before starting a game that has options.
    openSettings(type) {
      const g = GAMES.find((x) => x.type === type);
      if (!g.settings?.length) return this.startGame(type, {});
      const saved = this.savedSettings(type);
      const val = (f) => {
        if (f.key === 'bots' && this.solo) return Math.max(Number(saved.bots) || 0, f.soloDef); // alone: always enough computer players
        return f.key in saved ? saved[f.key] : f.def ?? (f.type === 'bool' ? false : '');
      };
      const field = (f) => {
        if (f.type === 'choice') {
          return `<div class="set-field"><span>${f.label}</span><div class="seg" data-key="${f.key}">${f.values.map((v) => `
            <button type="button" class="${String(val(f)) === String(v) ? 'on' : ''}" data-v="${esc(v)}">${esc(f.labels?.[v] ?? v)}${f.unit || ''}</button>`).join('')}</div></div>`;
        }
        if (f.type === 'bool') return `<label class="set-field set-bool"><input type="checkbox" data-key="${f.key}" ${val(f) ? 'checked' : ''}/><span>${f.label}</span></label>`;
        return `<label class="set-field"><span>${f.label}</span><textarea data-key="${f.key}" rows="2" maxlength="3000" placeholder="${esc(f.placeholder || '')}">${esc(val(f))}</textarea></label>`;
      };
      const sheet = $('#sheet');
      sheet.innerHTML = `<div class="sheet-card" role="dialog" aria-label="${esc(g.title)} settings">
        <div class="sheet-head"><span class="emoji">${g.emoji}</span><div><h3>${g.title}</h3><p>${g.desc}</p></div></div>
        <div class="sheet-body">${g.settings.map(field).join('')}</div>
        <div class="sheet-actions"><button class="btn ghost" data-cancel>Cancel</button><button class="btn primary" data-go>Start ▶</button></div></div>`;
      sheet.classList.remove('hidden');
      sheet.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => {
        b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      }));
      const close = () => { sheet.classList.add('hidden'); sheet.innerHTML = ''; };
      sheet.querySelector('[data-cancel]').onclick = close;
      sheet.onclick = (e) => { if (e.target === sheet) close(); };
      sheet.querySelector('[data-go]').onclick = () => {
        const opts = {};
        g.settings.forEach((f) => {
          if (f.type === 'choice') {
            const v = sheet.querySelector(`.seg[data-key="${f.key}"] .on`)?.dataset.v;
            opts[f.key] = typeof f.values[0] === 'number' ? Number(v) : v;
          } else if (f.type === 'bool') opts[f.key] = sheet.querySelector(`[data-key="${f.key}"]`).checked;
          else opts[f.key] = sheet.querySelector(`[data-key="${f.key}"]`).value.trim();
        });
        try { localStorage.setItem(`gwf-set-${type}`, JSON.stringify(opts)); } catch { /* ignore */ }
        close();
        this.startGame(type, opts);
      };
    },

    // Floating emoji reactions.
    showReaction({ emoji, name, color }) {
      const layer = $('#reactLayer');
      const el = document.createElement('div');
      el.className = 'float-react';
      el.style.left = `${8 + Math.random() * 80}%`;
      el.innerHTML = `<span class="fe">${emoji}</span><span class="fn" style="background:${color}">${esc(name || '')}</span>`;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 2600);
      Sfx.play('pop');
    },

    boot() {
      const nameInput = $('#nameInput');
      const codeInput = $('#codeInput');
      nameInput.value = store.get('gwf-name', '');
      const urlCode = new URLSearchParams(location.search).get('room');
      if (urlCode) codeInput.value = urlCode.toUpperCase();

      const showError = (msg) => { $('#homeError').textContent = msg; };
      const status = (t) => { $('#connStatus').textContent = t; };
      const busy = (on) => { $('#createBtn').disabled = on; $('#joinBtn').disabled = on; $('#soloBtn').disabled = on; };

      // Two ways to play:
      //  - "server": the Node server (npm start / Render / Railway) serves the Socket.IO client.
      //  - "p2p": static hosting (Vercel etc.). The room creator's tab runs the game, friends connect over WebRTC.
      // A separate game server (GAME_SERVER_URL) works on any network, so it wins when configured.
      const remote = window.GWF_CONFIG?.server;
      this.mode = typeof io === 'function' || (remote && window.Net?.io) ? 'server' : window.Net ? 'p2p' : 'none';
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
        document.body.classList.toggle('solo', !!this.socket.solo);
        if (!this.socket.solo) {
          this.solo = false;
          store.set('gwf-room', res.code);
          history.replaceState(null, '', `${location.pathname}?room=${res.code}`);
        }
        $('#home').classList.add('hidden');
        $('#room').classList.remove('hidden');
        document.body.classList.add('in-room');
        $('#chatLog').innerHTML = '';
        this.setUnread(0);
        this.chatChoice = {};
        this.lastChatKey = null;
        setTimeout(() => this.wake?.(), 0);
        if (this.socket.isHost && !this.socket.solo) this.system('You’re hosting this room from this tab. Keep it open: closing or refreshing it ends the room for everyone.');
      };

      if (this.mode === 'server') {
        const opts = { reconnectionDelayMax: 3000 };
        this.socket = typeof io === 'function' ? io(opts) : Net.io(remote, opts);
        this.attach(this.socket);
        status('🟡 Connecting to server…');
        // Free servers (e.g. Render) sleep when idle and take ~30–60s to wake up.
        const started = Date.now();
        const slow = setTimeout(() => { if (!this.socket.connected) status('🟡 Waking up the game server… this can take up to a minute the first time.'); }, 4000);
        this.socket.on('connect', () => { clearTimeout(slow); status('🟢 Connected'); });
        this.socket.on('connect_error', () => { if (Date.now() - started > 90000) status('🔴 Can’t reach the game server, retrying…'); });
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
          } else if (!(await this.waitForServer(showError))) {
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
          } else if (!(await this.waitForServer(showError))) {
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

      const solo = async () => {
        const name = nameInput.value.trim() || 'You';
        if (nameInput.value.trim()) store.set('gwf-name', name, true);
        busy(true);
        try {
          this.dropP2P();
          const { socket, code } = Net.startLocal();
          this.socket = socket;
          this.solo = true;
          this.attach(socket);
          const res = await request(socket, 'room:create', { name, pid, code });
          if (res?.error) throw new Error(res.error);
          enter(res);
        } catch (e) {
          this.dropP2P();
          showError(e.message || 'Something went wrong, please try again.');
        } finally { busy(false); }
      };
      $('#soloBtn').onclick = solo;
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
        if (this.touch && navigator.share) {
          try { await navigator.share({ title: 'Games with Friends', text: `Join my game room ${this.state.code}!`, url }); return; }
          catch (e) { if (e?.name === 'AbortError') return; }
        }
        try { await navigator.clipboard.writeText(url); this.toast('Invite link copied!'); } catch { prompt('Copy this link:', url); }
      };
      const muteBtn = $('#muteBtn');
      const paintMute = () => { muteBtn.textContent = Sfx.muted ? '🔇' : '🔊'; muteBtn.title = Sfx.muted ? 'Sound off' : 'Sound on'; };
      paintMute();
      muteBtn.onclick = () => { Sfx.toggle(); paintMute(); };
      const bar = $('#reactBar');
      bar.innerHTML = ['😂', '🔥', '😱', '👏', '❤️', '💀', '🤯', '🎉'].map((e) => `<button type="button" data-react="${e}">${e}</button>`).join('');
      bar.onclick = (e) => {
        const b = e.target.closest('[data-react]');
        if (b) { this.socket?.emit('react', b.dataset.react); if (window.matchMedia('(max-width: 560px)').matches) bar.classList.add('hidden'); }
      };
      $('#reactBtn').onclick = () => bar.classList.toggle('hidden');

      $('#leaveBtn').onclick = () => {
        if (this.socket?.isHost && !this.solo && !confirm('You’re the host. Leaving closes the room for everyone. Leave?')) return;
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
        if (this.socket?.isHost && !this.solo && this.state) { e.preventDefault(); e.returnValue = ''; }
      });

      this.setupMobile();
      Call.init(this);
      window.addEventListener('gwf-call', () => { if (this.state?.game && this.current) this.current.ui.update(this.state.game, this.state); });
      setInterval(() => this.tickTimers(), 250);
    },

    setupMobile() {
      // Size the room to the *visible* area, so the on-screen keyboard never hides the chat box or the game.
      const vv = window.visualViewport;
      const fit = () => {
        const h = vv ? vv.height : window.innerHeight;
        document.documentElement.style.setProperty('--app-h', `${Math.round(h)}px`);
        const kb = !!vv && window.innerHeight - vv.height > 120 && document.activeElement?.tagName === 'INPUT';
        document.body.classList.toggle('kb-open', kb);
        if (document.body.classList.contains('in-room') && window.scrollY) window.scrollTo(0, 0);
      };
      (vv || window).addEventListener('resize', fit);
      vv?.addEventListener('scroll', fit);
      window.addEventListener('orientationchange', () => setTimeout(fit, 300));
      document.addEventListener('focusin', () => setTimeout(fit, 50));
      document.addEventListener('focusout', () => setTimeout(fit, 50));
      fit();

      // Phones: during most games the chat shrinks to a one-line ticker so the game gets the space.
      // The 💬 button expands it; that choice sticks until the game changes.
      this.unread = 0;
      this.chatChoice = {};
      $('#chatToggle').addEventListener('click', () => {
        const key = this.state?.gameType || 'lobby';
        this.chatChoice[key] = !$('.chat').classList.contains('collapsed');
        this.applyChatMode();
        $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
      });

      // Keep the screen on while in a room (a sleeping phone drops the connection, and a sleeping host ends the room).
      const wake = async () => {
        if (!document.body.classList.contains('in-room') || document.visibilityState !== 'visible' || !navigator.wakeLock || this.wakeLock) return;
        try {
          this.wakeLock = await navigator.wakeLock.request('screen');
          this.wakeLock.addEventListener('release', () => { this.wakeLock = null; });
        } catch { /* not allowed (e.g. battery saver) */ }
      };
      this.wake = wake;
      document.addEventListener('visibilitychange', wake);
    },

    applyChatMode() {
      const key = this.state?.gameType || 'lobby';
      const chatty = key === 'lobby';
      const collapsed = this.chatChoice?.[key] ?? !chatty;
      $('.chat').classList.toggle('collapsed', collapsed);
      if (!collapsed) this.setUnread(0);
      const log = $('#chatLog');
      log.scrollTop = log.scrollHeight;
    },

    setUnread(n) {
      this.unread = n;
      const b = $('#chatBadge');
      b.textContent = n > 9 ? '9+' : String(n);
      b.classList.toggle('hidden', !n);
    },

    // Wire a socket (Socket.IO or peer-to-peer) to the UI.
    attach(s) {
      s.on('room:state', (st) => { if (s === this.socket) this.render(st); });
      s.on('chat', (m) => { if (s === this.socket) this.addChat(m); });
      s.on('draw', (op) => { if (s === this.socket) this.current?.ui.onDraw?.(op); });
      s.on('react', (r) => { if (s === this.socket) this.showReaction(r); });
      s.on('disconnect', () => { if (s === this.socket && this.state) this.toast('Connection lost, reconnecting…'); });
      // Rejoin after a dropped connection (same player id, so score and seat are kept).
      s.on('connect', () => {
        const code = store.get('gwf-room', null);
        const name = store.get('gwf-name', null);
        if (s === this.socket && this.state && code && name) {
          s.emit('room:join', { code, name, pid: this.pid }, (res) => {
            if (res?.error) return this.leaveToHome(res.error);
            this.toast('Reconnected!');
            Call.announce(); // the room forgets call state on disconnect
          });
        }
      });
      s.on('host-lost', () => {
        if (s !== this.socket) return;
        this.dropP2P();
        this.leaveToHome('Lost connection to the host. They may have closed the room.');
      });
    },

    // Resolves true once connected (waiting up to ~75s for a sleeping server to wake up).
    waitForServer(showError) {
      if (this.socket.connected) return Promise.resolve(true);
      showError('Waking up the game server… (up to a minute the first time)');
      return new Promise((resolve) => {
        const t = setTimeout(() => { this.socket.off('connect', ok); resolve(false); }, 75000);
        const ok = () => { clearTimeout(t); resolve(true); };
        this.socket.once('connect', ok);
      });
    },

    dropP2P() {
      if ((this.mode === 'p2p' || this.solo) && this.socket) {
        if (this.solo) { this.solo = false; document.body.classList.remove('solo'); }
        this.socket.disconnect();
        this.socket = null;
      }
    },

    system(text) { this.addChat({ system: true, kind: 'warn', text }); },

    leaveToHome(err) {
      Call.leave();
      this.unmountGame();
      this.state = null;
      store.set('gwf-room', '');
      history.replaceState(null, '', location.pathname);
      $('#room').classList.add('hidden');
      $('#home').classList.remove('hidden');
      document.body.classList.remove('in-room');
      this.wakeLock?.release().catch(() => {});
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
      if (!m.system && $('.chat').classList.contains('collapsed') && window.matchMedia('(max-width: 560px)').matches) this.setUnread(this.unread + 1);
      if (m.system && m.kind === 'good') { li.classList.add('flash'); if (Date.now() - (this.lastGood || 0) > 600) { this.lastGood = Date.now(); Sfx.play('good'); } }
      else if (!m.system && m.from !== this.pid && document.hidden === false) Sfx.play('msg');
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
      // Solo: hide the chat box unless this game is played by typing guesses in chat.
      document.body.classList.toggle('chat-game', ['songguess', 'scribble', 'charades'].includes(st.gameType));
      Call.onState();
      $('#roomCode').textContent = st.code;
      const title = GAMES.find((g) => g.type === st.gameType)?.title;
      $('#stageBar').classList.toggle('hidden', !st.gameType);
      $('#gameTitle').textContent = title ? `${GAMES.find((g) => g.type === st.gameType).emoji} ${title}` : '';
      $('#stopBtn').classList.toggle('hidden', !this.isHost());
      $('#chatTitle').textContent = st.gameType === 'scribble' ? 'Chat & guesses' : 'Chat';
      $('#chatInput').placeholder = st.gameType === 'scribble' ? 'Type your guess…' : 'Say something…';
      if (this.lastChatKey !== (st.gameType || 'lobby')) { this.lastChatKey = st.gameType || 'lobby'; this.applyChatMode(); }

      const stage = $('#stage');
      if (!st.gameType) {
        if (this.current) stage.scrollTop = 0;
        this.unmountGame();
        this.renderLobby(stage);
        this.renderPlayers();
        this.cueKey = null;
        return;
      }
      if (this.current?.type !== st.gameType) {
        this.unmountGame();
        stage.innerHTML = '';
        const ui = this.games[st.gameType];
        this.current = { type: st.gameType, ui };
        stage.scrollTop = 0; // a new game starts at the top, not where the last one was scrolled
        ui.mount(stage, this);
      }
      this.current.ui.update(st.game, st);
      this.renderPlayers();
      this.tickTimers();
      this.soundCues(st);
    },

    // Play a chime when it becomes your turn, a fanfare when a game starts or ends.
    soundCues(st) {
      const g = st.game, me = this.pid, ui = this.current?.ui;
      const myTurn = !!g && (ui?.myTurn ? ui.myTurn(g, me) : (
        (g.phase === 'play' || g.phase === undefined) && g.seats?.[g.turn] === me
        || (g.phase === 'clue' && g.current === me)
        || (g.phase === 'choosing' && g.drawer === me)
        || (g.phase === 'pick' && g.actor === me)
        || (g.phase === 'spin' && g.spinner === me)
        || (g.phase === 'choose' && g.target === me)));
      const key = `${st.gameType}`;
      if (this.cueKey !== key) { this.cueKey = key; this.wasMyTurn = false; this.wasOver = false; Sfx.play('start'); }
      if (myTurn && !this.wasMyTurn) Sfx.play('turn');
      this.wasMyTurn = myTurn;
      const over = g?.phase === 'over';
      if (over && !this.wasOver) Sfx.play('win');
      this.wasOver = over;
    },

    callIcon(p) { return p.media?.inCall ? (p.media.cam ? '📹' : p.media.mic ? '🎤' : '🔇') : ''; },

    renderPlayers() {
      const st = this.state;
      const hl = this.current?.ui.highlight?.(st.game) || [];
      $('#playerCount').textContent = `(${st.players.filter((p) => p.connected).length})`;
      $('#playerList').innerHTML = [...st.players]
        .sort((a, b) => (st.gameType ? b.score - a.score : 0))
        .map((p) => {
          const tags = [p.id === st.hostId ? '👑 host' : '', p.id === this.pid ? 'you' : '', !p.connected ? 'reconnecting…' : '', this.callIcon(p), this.current?.ui.tag?.(st.game, p.id) || '']
            .filter(Boolean).join(' · ');
          return `<li class="${p.id === this.pid ? 'me' : ''} ${p.connected ? '' : 'off'} ${hl.includes(p.id) ? 'hl' : ''}">
            ${this.avatar(p)}<span class="pname">${esc(p.name)}<small>${tags || '&nbsp;'}</small></span>
            ${st.gameType ? `${p.note ? `<span class="muted">${esc(p.note)}</span>` : ""}<span class="pscore">${p.score}</span>` : ''}</li>`;
        }).join('');
        // Compact chips for phones/tablets, where the side panel is hidden.
        $('#playerStrip').innerHTML = [...st.players]
          .sort((a, b) => (st.gameType ? b.score - a.score : 0))
          .map((p) => {
            const tag = this.current?.ui.tag?.(st.game, p.id) || (p.id === st.hostId ? '👑 host' : '');
            return `<div class="chip ${p.id === this.pid ? 'me' : ''} ${p.connected ? '' : 'off'} ${hl.includes(p.id) ? 'hl' : ''}" title="${esc(tag)}">
              ${this.avatar(p, 24)}<span class="cname">${esc(p.name)}${p.id === st.hostId ? ' 👑' : ''}${p.media?.inCall ? ` ${this.callIcon(p)}` : ''}</span>${st.gameType ? `<span class="cscore">${p.score}</span>` : ''}</div>`;
          }).join('');
    },

    renderLobby(stage) {
      const n = this.state.players.filter((p) => p.connected).length;
      const host = this.isHost();
      const url = `${location.origin}${location.pathname}?room=${this.state.code}`;
      stage.innerHTML = `<div class="lobby">
        <h3>${host ? 'Pick a game' : 'Lobby'}</h3>
        <p>${host ? 'You’re the host — choose what to play.' : `Waiting for ${this.pname(this.state.hostId)} to pick a game…`}</p>
        ${this.solo ? '<div class="invite top">🧍 Solo mode: everything runs on this device, no internet needed. Want friends? Go back and create a room.</div>'
          : `<div class="invite top">📨 Invite friends: <code>${esc(url)}</code> <span>or room code <b style="color:var(--accent)">${this.state.code}</b></span></div>`}
        ${this.state.session?.length ? `<div class="session"><h4>🏆 Tonight’s leaderboard</h4>${this.state.session.slice(0, 10).map((p, i) => `
          <div class="srow"><span class="rank">${['🥇', '🥈', '🥉'][i] || i + 1}</span>${this.avatar(p, 24)}<span class="pname">${esc(p.name)}</span>
          <span class="muted">${p.wins} win${p.wins === 1 ? '' : 's'} · ${p.games} game${p.games === 1 ? '' : 's'}</span><span class="pscore">${p.pts}</span></div>`).join('')}
          <p class="muted small">Each game: 🥇 3 pts, 🥈 2, 🥉 1</p></div>` : ''}
        <div class="lobby-tools">
          <input data-search type="search" placeholder="🔍 Search ${GAMES.filter((g) => !this.solo || soloOK(g)).length} games…" value="${esc(this.lobbyQ || '')}" autocomplete="off" />
          <div class="cat-chips">${[['all', 'All'], ...Object.entries(CATS)].map(([k, l]) => `<button data-catf="${k}" class="${(this.lobbyCat || 'all') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        ${(() => {
          const q = (this.lobbyQ || '').trim().toLowerCase();
          const match = (g) => (!this.solo || soloOK(g)) && (!q || `${g.title} ${g.desc}`.toLowerCase().includes(q)) && ((this.lobbyCat || 'all') === 'all' || g.cat === this.lobbyCat);
          return GAMES.some(match) ? '' : '<p class="muted" style="text-align:center">No games match. Try another word!</p>';
        })()}
        ${Object.entries(CATS).filter(([cat]) => (this.lobbyCat || 'all') === 'all' || cat === this.lobbyCat).map(([cat, label]) => {
          const q = (this.lobbyQ || '').trim().toLowerCase();
          const list = GAMES.filter((g) => g.cat === cat && (!this.solo || soloOK(g)) && (!q || `${g.title} ${g.desc}`.toLowerCase().includes(q)));
          return list.length ? `<h4 class="cat-head">${label} <span class="muted">${list.length}</span></h4><div class="game-grid">${list.map((g) => `
          <button class="game-card" data-type="${g.type}" ${!host || (n < g.min && !g.bots) ? 'disabled' : ''}>
            <span class="emoji">${g.emoji}</span><span class="gt">${g.title}</span>
            <span class="gd">${g.desc}</span>
            <span class="gp">${n < g.min && !g.bots ? `Needs ${g.min}+ players` : host ? `${this.touch ? 'Tap' : 'Click'} to ${g.settings ? 'set up' : 'start'} ▶` : `${g.min}+ players`}${!this.solo && g.min <= 1 ? ' · 🧍 solo OK' : ''}${g.bots ? ' · 🤖 vs computer' : ''}</span>
          </button>`).join('')}</div>` : '';
        }).join('')}
        <p class="credit">Created and developed by <b>Nitish Kumar</b></p>
      </div>`;
      stage.querySelectorAll('.game-card').forEach((b) => (b.onclick = () => this.openSettings(b.dataset.type)));
      // Search + category filter (kept across the lobby's re-renders).
      const search = stage.querySelector('[data-search]');
      if (this.lobbyFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
      search.oninput = () => { this.lobbyQ = search.value; this.lobbyFocus = true; this.renderLobby(stage); };
      search.onblur = () => { this.lobbyFocus = false; };
      stage.querySelectorAll('[data-catf]').forEach((b) => (b.onclick = () => { this.lobbyCat = b.dataset.catf; this.renderLobby(stage); }));
    },
  };

  window.App = App;
})();
