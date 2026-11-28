/* Word lists shared by the server and the browser: Shabd, Jumble, Word Search, Flags & Capitals, Daily Challenge. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SoloWords = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const w = (s) => s.trim().split(/\s+/);
  // Shabd answers: common 5-letter words.
  const SHABD_EN = w(`
    apple beach brain bread brick brush candy chair chalk charm cheek chess chief child cloud clock coast crane cream crown
    dance dream drink earth fairy feast field flame float flour flute fruit ghost giant glass globe grape grass green heart
    honey horse house juice knife laugh lemon light lucky magic mango maple march money month mouse music night noise ocean
    olive onion opera paint panda paper party peace pearl phone piano pilot pizza plant plate point power pride queen quiet
    radio rains river robot rocket roses round royal salad sauce scarf scale scene seven shade shake sheep shelf shell shine
    shirt shoes skirt sleep smile smoke snack snake space spice spoon sport stage stair stamp stars steam stone storm story
    sugar sunny swing sword table teeth thumb tiger toast tower train treat truck tulip uncle video voice watch water whale
    wheel windy world worry yacht young zebra bench blaze camel cargo daisy eagle fever frost glove guard habit ivory jelly
    kneel lodge mercy nurse orbit plaza quilt ruler saint tango ultra vivid waltz basil blend bloom cabin canal cliff comet
    coral daily depth diary entry fable fancy fresh grain grove happy hobby humor jolly kites ledge lunar medal motor
    novel otter petal pouch prize quest relax rival rusty salty scout shiny silky spark sweet thick topic urban vocal
  `).filter((x) => x.length === 5);
  // Hinglish answers (Hindi words written in English letters).
  const SHABD_HI = w(`
    pyaar dosti khana paani chalo masti dhoom naach gaana jaldi thoda accha bhaag kaise kitna dekho sapna mausi dilli laddu
    barfi kheer lassi dhaba tikka halwa pakka jhoot chota naani daadi tabla sitar mandi bazar rasta gaadi kursi dabba thali
    mirch haldi nimbu papad achar sabzi makki basti janam kasam sanam zinda jalwa nazar munda yaari bahut zyada kamal gyaan
  `).filter((x) => x.length === 5);

  const JUMBLE = {
    Animals: w('tiger elephant monkey rabbit donkey camel parrot peacock giraffe zebra turtle dolphin penguin squirrel buffalo leopard kangaroo octopus spider cobra'),
    Food: w('samosa biryani paneer jalebi pakora khichdi mango banana laddoo chutney paratha noodles pizza burger sandwich popcorn chocolate rasgulla halwa omelette'),
    Cities: w('mumbai delhi kolkata chennai jaipur lucknow bhopal indore nagpur pune surat kochi patna ranchi agra amritsar shimla manali udaipur mysuru'),
    Things: w('umbrella pillow bicycle mirror ladder blanket scissors bottle candle guitar camera laptop wallet kettle helmet pencil rocket magnet compass balloon'),
    Sports: w('cricket football hockey tennis kabaddi badminton chess carrom boxing cycling archery wrestling swimming javelin volleyball'),
  };

  const SEARCH = {
    'Indian food': w('SAMOSA BIRYANI DOSA IDLI JALEBI PANEER LASSI CHAI PAKORA HALWA KHEER NAAN'),
    Animals: w('TIGER LION ZEBRA CAMEL MONKEY PANDA KOALA OTTER EAGLE SHARK WHALE HORSE'),
    Cricket: w('BAT BALL WICKET STUMPS SIX FOUR OVER BOWLER UMPIRE PITCH CATCH RUNS'),
    Bollywood: w('FILM SONG DANCE HERO VILLAIN SCRIPT CAMERA ACTION TICKET POPCORN STAR DRAMA'),
    Festivals: w('DIWALI HOLI EID ONAM PONGAL LOHRI DUSSEHRA RAKHI NAVRATRI BIHU CHRISTMAS GURPURAB'),
    Space: w('PLANET ROCKET COMET MOON STAR ORBIT GALAXY ALIEN SATURN MARS NEBULA METEOR'),
  };

  // [flag, country, capital (null = skip in capital questions)]
  const FLAGS = [
    ['🇮🇳', 'India', 'New Delhi'], ['🇺🇸', 'United States', 'Washington, D.C.'], ['🇬🇧', 'United Kingdom', 'London'], ['🇫🇷', 'France', 'Paris'],
    ['🇩🇪', 'Germany', 'Berlin'], ['🇮🇹', 'Italy', 'Rome'], ['🇪🇸', 'Spain', 'Madrid'], ['🇵🇹', 'Portugal', 'Lisbon'], ['🇳🇱', 'Netherlands', 'Amsterdam'],
    ['🇧🇪', 'Belgium', 'Brussels'], ['🇨🇭', 'Switzerland', 'Bern'], ['🇦🇹', 'Austria', 'Vienna'], ['🇸🇪', 'Sweden', 'Stockholm'], ['🇳🇴', 'Norway', 'Oslo'],
    ['🇩🇰', 'Denmark', 'Copenhagen'], ['🇫🇮', 'Finland', 'Helsinki'], ['🇮🇪', 'Ireland', 'Dublin'], ['🇵🇱', 'Poland', 'Warsaw'], ['🇬🇷', 'Greece', 'Athens'],
    ['🇹🇷', 'Turkey', 'Ankara'], ['🇷🇺', 'Russia', 'Moscow'], ['🇺🇦', 'Ukraine', 'Kyiv'], ['🇨🇳', 'China', 'Beijing'], ['🇯🇵', 'Japan', 'Tokyo'],
    ['🇰🇷', 'South Korea', 'Seoul'], ['🇵🇰', 'Pakistan', 'Islamabad'], ['🇧🇩', 'Bangladesh', 'Dhaka'], ['🇳🇵', 'Nepal', 'Kathmandu'], ['🇱🇰', 'Sri Lanka', null],
    ['🇧🇹', 'Bhutan', 'Thimphu'], ['🇲🇻', 'Maldives', 'Malé'], ['🇦🇫', 'Afghanistan', 'Kabul'], ['🇮🇷', 'Iran', 'Tehran'], ['🇮🇶', 'Iraq', 'Baghdad'],
    ['🇸🇦', 'Saudi Arabia', 'Riyadh'], ['🇦🇪', 'United Arab Emirates', 'Abu Dhabi'], ['🇶🇦', 'Qatar', 'Doha'], ['🇪🇬', 'Egypt', 'Cairo'], ['🇿🇦', 'South Africa', null],
    ['🇳🇬', 'Nigeria', 'Abuja'], ['🇰🇪', 'Kenya', 'Nairobi'], ['🇪🇹', 'Ethiopia', 'Addis Ababa'], ['🇲🇦', 'Morocco', 'Rabat'], ['🇬🇭', 'Ghana', 'Accra'],
    ['🇹🇿', 'Tanzania', 'Dodoma'], ['🇧🇷', 'Brazil', 'Brasília'], ['🇦🇷', 'Argentina', 'Buenos Aires'], ['🇨🇱', 'Chile', 'Santiago'], ['🇨🇴', 'Colombia', 'Bogotá'],
    ['🇵🇪', 'Peru', 'Lima'], ['🇲🇽', 'Mexico', 'Mexico City'], ['🇨🇦', 'Canada', 'Ottawa'], ['🇨🇺', 'Cuba', 'Havana'], ['🇯🇲', 'Jamaica', 'Kingston'],
    ['🇦🇺', 'Australia', 'Canberra'], ['🇳🇿', 'New Zealand', 'Wellington'], ['🇮🇩', 'Indonesia', null], ['🇲🇾', 'Malaysia', 'Kuala Lumpur'], ['🇸🇬', 'Singapore', 'Singapore'],
    ['🇹🇭', 'Thailand', 'Bangkok'], ['🇻🇳', 'Vietnam', 'Hanoi'], ['🇵🇭', 'Philippines', 'Manila'], ['🇲🇲', 'Myanmar', 'Naypyidaw'], ['🇰🇭', 'Cambodia', 'Phnom Penh'],
    ['🇲🇳', 'Mongolia', 'Ulaanbaatar'], ['🇰🇿', 'Kazakhstan', 'Astana'], ['🇨🇿', 'Czechia', 'Prague'], ['🇭🇺', 'Hungary', 'Budapest'], ['🇷🇴', 'Romania', 'Bucharest'],
    ['🇮🇸', 'Iceland', 'Reykjavík'], ['🇭🇷', 'Croatia', 'Zagreb'], ['🇷🇸', 'Serbia', 'Belgrade'], ['🇧🇬', 'Bulgaria', 'Sofia'], ['🇫🇯', 'Fiji', 'Suva'],
    ['🇺🇾', 'Uruguay', 'Montevideo'], ['🇻🇪', 'Venezuela', 'Caracas'], ['🇸🇳', 'Senegal', 'Dakar'], ['🇿🇼', 'Zimbabwe', 'Harare'],
  ];

  // Colour each letter of a guess: 2 = right spot, 1 = in the word elsewhere, 0 = not in the word.
  function score(guess, answer) {
    const res = Array(5).fill(0), left = {};
    for (let i = 0; i < 5; i++) { if (guess[i] === answer[i]) res[i] = 2; else left[answer[i]] = (left[answer[i]] || 0) + 1; }
    for (let i = 0; i < 5; i++) if (!res[i] && left[guess[i]]) { res[i] = 1; left[guess[i]]--; }
    return res;
  }
  // Mix up a word so it doesn't come out the same.
  function scramble(word, rnd) {
    for (let k = 0; k < 20; k++) {
      const a = word.split('');
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      if (a.join('') !== word) return a.join('');
    }
    return word.split('').reverse().join('');
  }
  // Day number for daily puzzles (same for everyone in the same time zone).
  const dayNumber = (d = new Date()) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);

  return { SHABD_EN, SHABD_HI, JUMBLE, SEARCH, FLAGS, score, scramble, dayNumber };
}));
