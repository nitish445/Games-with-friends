// Content for Would You Rather, Emoji Guess, Hangman and Spy Words.

// [option A, option B]
const WYR = [
  ['Be able to fly', 'Be invisible'], ['Never use social media again', 'Never watch another movie'],
  ['Always be 10 minutes late', 'Always be 20 minutes early'], ['Live without music', 'Live without movies'],
  ['Have unlimited pizza', 'Have unlimited biryani'], ['Talk to animals', 'Speak every language'],
  ['Be the funniest person in the room', 'Be the smartest person in the room'], ['Explore space', 'Explore the deep ocean'],
  ['Have no phone for a month', 'Have no internet at home for a year'], ['Know when you’ll die', 'Know how you’ll die'],
  ['Be famous', 'Be rich and unknown'], ['Only eat sweet food', 'Only eat spicy food'],
  ['Live in the mountains', 'Live by the beach'], ['Have a rewind button for life', 'Have a pause button for life'],
  ['Read minds', 'See the future'], ['Never feel cold again', 'Never feel hot again'],
  ['Win the lottery', 'Live twice as long'], ['Have a personal chef', 'Have a personal driver'],
  ['Be stuck in a lift with your boss', 'Be stuck in a lift with your ex'], ['Lose your phone', 'Lose your wallet'],
  ['Only whisper', 'Only shout'], ['Give up chocolate forever', 'Give up chips forever'],
  ['Be a famous singer', 'Be a famous actor'], ['Travel to the past', 'Travel to the future'],
  ['Have super strength', 'Have super speed'], ['Always have to sing instead of speak', 'Always have to dance everywhere you go'],
  ['Have a pet dragon', 'Have a pet unicorn'], ['Work from home forever', 'Work from a beach café forever'],
  ['Know every language', 'Play every instrument'], ['Have free flights for life', 'Have free food for life'],
];
const WYR_HI = [
  ['Zindagi bhar chai', 'Zindagi bhar coffee'], ['Shaadi mein naachna compulsory', 'Shaadi mein gaana compulsory'],
  ['Mummy ko apna phone dena', 'Papa ko apni chat history dikhana'], ['Roz Maggi khana', 'Roz khichdi khana'],
  ['Bina AC ki garmi', 'Bina geyser ki sardi'], ['Traffic mein 2 ghante', 'Line mein 2 ghante'],
  ['Sab relatives ko “haan” bolna', 'Sab relatives ko “naa” bolna'], ['Exam mein first aana', 'Crush ka reply aana'],
  ['Goa trip with friends', 'Manali trip with family'], ['Bollywood hero banna', 'Cricket captain banna'],
  ['Bina mirchi ka khana', 'Bina namak ka khana'], ['Har din Monday', 'Har din exam'],
  ['Phone ki battery hamesha 10%', 'Internet hamesha slow'], ['Pakode baarish mein', 'Ice-cream sardi mein'],
  ['Saari zindagi ek hi gaana sunna', 'Saari zindagi ek hi movie dekhna'],
];

// [emoji puzzle, answer, ...also accepted]
const EMOJI = {
  Bollywood: [
    ['3️⃣🤪', '3 Idiots', 'three idiots'], ['🚂🇨🇭💑', 'Dilwale Dulhania Le Jayenge', 'ddlj'], ['🏏🌧️👑💰', 'Lagaan'],
    ['🤼‍♀️👨‍👧‍👧🥇', 'Dangal'], ['👽📻🙏', 'PK'], ['👸✈️🗼', 'Queen'], ['🚗🇪🇸👬🐂', 'Zindagi Na Milegi Dobara', 'znmd'],
    ['🏃‍♂️🇮🇳🏅', 'Bhaag Milkha Bhaag'], ['🦸‍♂️👽🎭', 'Krrish'], ['⚔️👑🏰🌊', 'Baahubali', 'bahubali'],
    ['👨‍⚕️🔪🔁', 'Munna Bhai MBBS', 'munna bhai'], ['🏑🇮🇳👩‍👩‍👧‍👧', 'Chak De India', 'chak de'], ['🧒🎨🌟', 'Taare Zameen Par'],
    ['😂😂🏠💸', 'Hera Pheri'], ['👻🏚️😱🌀', 'Bhool Bhulaiyaa', 'bhool bhulaiya'], ['🎤🧢🛺', 'Gully Boy'],
    ['🚂👊🇮🇳🇮🇳', 'RRR'], ['🌲🪓🔥😎', 'Pushpa'], ['🧑‍🦯🎹🔫', 'Andhadhun'], ['👦🤖🛸🌌', 'Koi Mil Gaya'],
  ],
  Hollywood: [
    ['🦁👑', 'The Lion King', 'lion king'], ['🚢🧊💔', 'Titanic'], ['🕷️🧑', 'Spider-Man', 'spiderman'], ['❄️👸⛄', 'Frozen'],
    ['🦖🏞️', 'Jurassic Park'], ['🐼🥋', 'Kung Fu Panda'], ['🐠🔍', 'Finding Nemo', 'nemo'], ['🏠🧒🎄', 'Home Alone'],
    ['🧸🤠🚀', 'Toy Story'], ['👽📞🏠', 'E.T.', 'et'], ['⚡👓🧙', 'Harry Potter'], ['🐀👨‍🍳', 'Ratatouille'],
    ['🎈🏠👴', 'Up'], ['🏴‍☠️🌊⚓', 'Pirates of the Caribbean'], ['🦍🏙️', 'King Kong'], ['🌌⚔️🤖', 'Star Wars'],
    ['💊🕶️💻', 'The Matrix', 'matrix'], ['🧠💭🌀', 'Inception'], ['🦈🌊😱', 'Jaws'], ['🐒👦🐻🐯', 'The Jungle Book', 'jungle book'],
    ['🏎️💨😡', 'Fast and Furious', 'fast & furious', 'the fast and the furious'], ['👨‍🔬⏰🚗', 'Back to the Future'],
    ['💍🌋🧝', 'The Lord of the Rings', 'lord of the rings', 'lotr'], ['🧞🪔🐒', 'Aladdin'], ['🍫🏭🎩', 'Charlie and the Chocolate Factory'],
  ],
  Phrases: [
    ['⏰💰', 'Time is money'], ['🍰', 'Piece of cake'], ['🐦🐦🪨', 'Kill two birds with one stone'], ['☔🐱🐶', 'Raining cats and dogs'],
    ['🍎👁️', 'Apple of my eye'], ['🧊🔨', 'Break the ice'], ['🐘🏠', 'Elephant in the room'], ['🌙🔵', 'Once in a blue moon'],
    ['🍏📅👨‍⚕️🚫', 'An apple a day keeps the doctor away'], ['🐱👜', 'Let the cat out of the bag'], ['🍳➡️🔥', 'Out of the frying pan into the fire'],
    ['💔🦵🎭', 'Break a leg'], ['🤐', 'Zip it'], ['💤🌙👀', 'Sleep on it'],
  ],
};

const HANGMAN = {
  Movies: ['DANGAL', 'LAGAAN', 'SHOLAY', 'TITANIC', 'AVATAR', 'FROZEN', 'INCEPTION', 'GHAJINI', 'BAAHUBALI', 'PADMAAVAT', 'JAWAN', 'PATHAAN', 'SHREK', 'MOANA', 'COCO'],
  Animals: ['ELEPHANT', 'GIRAFFE', 'KANGAROO', 'PENGUIN', 'DOLPHIN', 'OCTOPUS', 'CHEETAH', 'PEACOCK', 'BUTTERFLY', 'CROCODILE', 'TORTOISE', 'SQUIRREL'],
  Food: ['BIRYANI', 'SAMOSA', 'JALEBI', 'PANEER', 'DOSA', 'PIZZA', 'NOODLES', 'PANCAKE', 'CHOCOLATE', 'PANI PURI', 'BUTTER CHICKEN', 'GULAB JAMUN'],
  Places: ['MUMBAI', 'JAIPUR', 'KASHMIR', 'GOA', 'LONDON', 'PARIS', 'TOKYO', 'DUBAI', 'SINGAPORE', 'TAJ MAHAL', 'NEW YORK', 'HIMALAYAS'],
  Things: ['UMBRELLA', 'TOOTHBRUSH', 'HEADPHONES', 'BACKPACK', 'TELEVISION', 'BICYCLE', 'KEYBOARD', 'LANTERN', 'SUNGLASSES', 'PRESSURE COOKER'],
};

// Spy Words board words: short, concrete, many meanings.
const SPY_WORDS = `APPLE BANK BAT BEAR BELL BERRY BOARD BOLT BOMB BOOT BOTTLE BOW BOX BRIDGE BRUSH BUCK BUG CAKE CAMEL CANADA CAP CAR CARD
CAST CAT CELL CHAIR CHECK CHEST CHINA CHOCOLATE CHURCH CIRCLE CLIFF CLOUD CLUB CODE COLD COMIC COMPOUND COPPER COTTON COURT COVER CRANE CROWN
CYCLE DANCE DATE DAY DECK DIAMOND DICE DOCTOR DOG DRAFT DRAGON DRESS DRILL DROP DUCK EAGLE EGG ENGINE EYE FACE FAIR FALL FAN FENCE FIELD
FIGURE FILE FILM FIRE FISH FLUTE FLY FOOT FORK GAME GARDEN GHOST GIANT GLASS GLOVE GOLD GRASS GREEN HAND HAWK HEAD HEART HOLE HONEY HOOK
HORN HORSE HOSPITAL HOTEL ICE INDIA IRON JACK JAM JET JUPITER KANGAROO KEY KID KING KITE KIWI KNIFE KNIGHT LAB LAP LASER LEAD LEMON LIGHT
LINE LINK LION LOCK LOG MAGIC MAIL MAP MARCH MASS MATCH MERCURY MILK MINE MINT MODEL MOON MOUSE MUG NAIL NET NIGHT NOTE NURSE OCTOPUS OIL
OPERA ORANGE OWL PAN PANTS PAPER PARK PASS PENGUIN PIANO PIE PILOT PIN PIPE PIRATE PIT PITCH PLANE PLATE PLAY PLOT POINT POLE POOL PORT
POST PRESS PRINCESS PUMPKIN PUPIL QUEEN RABBIT RACKET RAY RING ROBOT ROCK ROOT ROSE ROUND RULER SATURN SCALE SCHOOL SCREEN SEAL SHADOW SHARK
SHIP SHOE SHOP SINK SLIP SNOW SOCK SOLDIER SPACE SPELL SPIDER SPRING STAR STICK STOCK STRAW STRING SUIT SWING TABLE TAIL TAP TEA TEMPLE
TIGER TIME TOOTH TORCH TOWER TRACK TRAIN TRIANGLE TRIP TRUNK TUBE TURKEY UNICORN VAN WAKE WATCH WAVE WEB WHALE WHIP WIND WITCH WORM YARD`.split(/\s+/);

module.exports = { WYR, WYR_HI, EMOJI, HANGMAN, SPY_WORDS };
