// Higher or Lower data: well-known values. Pairs are only drawn when one is clearly bigger (≥ 25%).
const HIGHLOW = [
  { cat: 'Height (m)', unit: 'm', items: [['Mount Everest', 8849], ['K2', 8611], ['Kilimanjaro', 5895], ['Mont Blanc', 4806], ['Mount Fuji', 3776], ['Denali', 6190], ['Aconcagua', 6961], ['Burj Khalifa', 828], ['Eiffel Tower', 330], ['Statue of Liberty', 93], ['Qutub Minar', 73], ['Empire State Building', 443], ['Petronas Towers', 452], ['Leaning Tower of Pisa', 56], ['Statue of Unity', 182]] },
  { cat: 'Top speed (km/h)', unit: 'km/h', items: [['Cheetah', 110], ['Lion', 80], ['Elephant', 40], ['Usain Bolt', 44], ['House cat', 48], ['Kangaroo', 70], ['Tortoise', 0.3], ['Peregrine falcon (dive)', 389], ['Snail', 0.05], ['Grizzly bear', 56], ['Giraffe', 60], ['Pig', 17], ['Chicken', 14]] },
  { cat: 'Diameter (km)', unit: 'km', items: [['Jupiter', 139820], ['Saturn', 116460], ['Uranus', 50724], ['Earth', 12742], ['Mars', 6779], ['Mercury', 4879], ['The Moon', 3474], ['The Sun', 1392700]] },
  { cat: 'Area (km²)', unit: 'km²', items: [['Russia', 17098000], ['Canada', 9985000], ['India', 3287000], ['Australia', 7692000], ['Brazil', 8516000], ['Japan', 378000], ['United Kingdom', 243600], ['Sri Lanka', 65600], ['Nepal', 147500], ['France', 551700], ['Egypt', 1010000], ['Singapore', 735], ['Goa', 3702], ['Rajasthan', 342239]] },
  { cat: 'Weight (kg)', unit: 'kg', items: [['Blue whale', 150000], ['African elephant', 6000], ['Giraffe', 1200], ['Horse', 500], ['Lion', 190], ['Adult human', 70], ['Golden retriever', 30], ['House cat', 4.5], ['Hamster', 0.1], ['Hippopotamus', 1500], ['Gorilla', 160], ['Ostrich', 120]] },
];
// Spot the Odd Emoji: [common, odd] look-alikes.
const ODD = [['😀', '😃'], ['😂', '🤣'], ['🙂', '🙃'], ['😺', '😸'], ['🐶', '🐕'], ['🌕', '🌝'], ['🍎', '🍅'], ['🍏', '🍐'], ['⚽', '🏀'], ['🌸', '💮'], ['🐟', '🐠'], ['🔴', '🟠'], ['🟦', '🟪'], ['💙', '💜'], ['🌲', '🌳'], ['🍊', '🍑'], ['🐻', '🐨'], ['🌼', '🌻'], ['🕐', '🕑'], ['🔶', '🔸'], ['😐', '😑'], ['🐄', '🐂'], ['🚗', '🚙'], ['🥭', '🍑']];
module.exports = { HIGHLOW, ODD };
