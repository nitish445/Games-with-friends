// Words for Scribble — concrete, drawable things.
const SCRIBBLE_WORDS = `
apple banana pizza burger donut cake ice cream cookie sandwich carrot pineapple watermelon cheese egg popcorn taco
cat dog fish bird snake elephant giraffe lion tiger monkey penguin rabbit turtle frog octopus shark whale spider
butterfly bee snail owl duck horse cow pig chicken dinosaur unicorn dragon crab jellyfish kangaroo zebra bat
house castle bridge tent lighthouse pyramid igloo windmill skyscraper church barn school hospital tower
car bus bicycle train airplane rocket helicopter boat submarine tractor skateboard truck scooter sailboat
sun moon star cloud rainbow lightning snowman volcano mountain island tree flower cactus mushroom leaf
river waterfall beach desert tornado planet comet
phone laptop television camera clock lamp chair table bed door window key umbrella glasses hat shoe sock
shirt crown ring necklace backpack book pencil scissors hammer ladder candle balloon gift kite guitar piano
drum trumpet violin microphone headphones robot ghost vampire pirate wizard astronaut ninja mermaid alien
zombie king queen clown chef doctor firefighter
football basketball tennis bowling trophy medal dice puzzle chess
toothbrush mirror bathtub toilet fridge oven sofa bucket broom vacuum
heart skull eye nose ear hand foot tooth brain bone
fire ice bubble magnet compass map treasure anchor sword shield bow arrow
spaghetti hot dog french fries sushi noodles pancake lollipop cupcake
traffic light stop sign mailbox fence campfire hammock swing slide sandcastle
`.trim().split(/\s+/);

// Some multi-word entries got split above; rebuild them explicitly.
const MULTI = ['ice cream', 'hot dog', 'french fries', 'traffic light', 'stop sign'];
const multiParts = new Set(MULTI.join(' ').split(' '));
const singles = SCRIBBLE_WORDS.filter((w) => !multiParts.has(w));
const words = [...new Set([...singles, ...MULTI])];

// Imposter: everyone except the imposter sees the secret word; the imposter only sees the category.
const IMPOSTER_PACKS = {
  Food: ['pizza', 'sushi', 'tacos', 'pancakes', 'burger', 'ice cream', 'spaghetti', 'popcorn', 'chocolate', 'salad', 'curry', 'donut'],
  Animals: ['penguin', 'giraffe', 'shark', 'kangaroo', 'owl', 'elephant', 'octopus', 'camel', 'panda', 'snake', 'dolphin', 'parrot'],
  Places: ['beach', 'airport', 'hospital', 'library', 'zoo', 'casino', 'gym', 'cinema', 'school', 'supermarket', 'museum', 'space station'],
  Jobs: ['doctor', 'pilot', 'chef', 'teacher', 'firefighter', 'magician', 'astronaut', 'farmer', 'dentist', 'lawyer', 'barber', 'detective'],
  Sports: ['football', 'tennis', 'swimming', 'boxing', 'golf', 'basketball', 'skiing', 'cricket', 'surfing', 'chess', 'bowling', 'cycling'],
  Things: ['umbrella', 'toothbrush', 'mirror', 'candle', 'backpack', 'camera', 'pillow', 'ladder', 'wallet', 'headphones', 'keys', 'clock'],
  Movies: ['Titanic', 'Harry Potter', 'Star Wars', 'Frozen', 'Jurassic Park', 'The Lion King', 'Toy Story', 'Avatar', 'Batman', 'Shrek', 'Spider-Man', 'Finding Nemo'],
  Activities: ['camping', 'dancing', 'cooking', 'gardening', 'karaoke', 'fishing', 'painting', 'shopping', 'hiking', 'gaming', 'yoga', 'baking'],
};

module.exports = { SCRIBBLE_WORDS: words, IMPOSTER_PACKS };
