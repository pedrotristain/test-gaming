// 5 min cave crawl - game content.
// Everything players see (cards, heroes, bosses, decks, rules numbers, prompts) lives here,
// so the game can be rebalanced or extended without touching the rules code in cave-crawl.js.
//
// Symbol lists are written as "<count> <resource>" pairs separated by commas, e.g. "2 Red, 1 Blue".
// Resource keys ("red") and names ("Red") both work, in any case.

// Folder (relative to this file) that holds the images.
export const ASSET_DIR = '5 min cave crawl/Assets/images/';

export const ACTION_SYMBOLS = [
  'blink', 'burn-down', 'counter-spell', 'gem', 'gust-storm', 'heal', 'life-stream',
  'light-shield', 'light-smite', 'magnet', 'mass-heal', 'miracle', 'mountain-black',
  'mountain-white', 'person-black', 'person-white', 'posion', 'single-heal',
  'soothing-breeze', 'telekinesis-small', 'telekinesis', 'warmth', 'wolf-black', 'wolf-white',
];

export const CORNER_ASSETS = ['black', 'blue', 'green', 'purple', 'red', 'yellow'];

// The 5 colored resources. Resource icons are loaded from icons/resources/circles by key.
export const RESOURCES = {
  red: { name: 'Red', color: '#d23f2c', deck: 'red', image: 'cards/resources/red-resource.png' },
  yellow: { name: 'Yellow', color: '#e2ac1f', deck: 'yellow', image: 'cards/resources/yellow-resource.png' },
  green: { name: 'Green', color: '#43a33a', deck: 'green', image: 'cards/resources/green-resource.png' },
  purple: { name: 'Purple', color: '#9a3db3', deck: 'purple', image: 'cards/resources/purple-resource.png' },
  blue: { name: 'Blue', color: '#2c8acb', deck: 'blue', image: 'cards/resources/blue-resource.png' },
};

// Where the icon circle sits on a single-resource card image: [center x, center y, radius] as fractions of the image width.
export const RESOURCE_ICON_CROP = [0.192, 0.192, 0.145];

// Double resource cards ("a+b" keys in DECKS) -> image.
export const DOUBLE_CARD_IMAGES = {
  'red+red': 'cards/resources/red-red-resource.png',
  'red+blue': 'cards/resources/red-blue-resource.png',
  'red+green': 'cards/resources/red-green-resource.png',
  'red+purple': 'cards/resources/red-purple-resource.png',
  'red+yellow': 'cards/resources/red-yellow-resource.png',
  'blue+blue': 'cards/resources/blue-blue-resource.png',
  'green+green': 'cards/resources/green-green-resource.png',
  'purple+purple': 'cards/resources/purple-purple-resource.png',
  'yellow+yellow': 'cards/resources/yellow-yellow-resource.png',
};

// Hero / deck colors. `back` is the background image for that colored deck's cards.
export const COLORS = {
  red: { name: 'Red', hex: '#c8382a', back: 'cards/backgrounds/red.png' },
  yellow: { name: 'Yellow', hex: '#d9a21b', back: 'cards/backgrounds/yellow.png' },
  green: { name: 'Green', hex: '#3f9a37', back: 'cards/backgrounds/green.png' },
  purple: { name: 'Purple', hex: '#8e3aa8', back: 'cards/backgrounds/purple.png' },
  blue: { name: 'Blue', hex: '#2a7fbf', back: 'cards/backgrounds/blue.png' },
};

// Effects shared by action cards, hero abilities and events:
//   defeat {doorTypes}            defeat the first open card of one of these types
//   cancelEvent                   skip an open Event without resolving it
//   symbols {symbols}             counts as these resource symbols
//   wild                          counts as one symbol the player picks
//   heal                          target puts their discard pile on top of their draw pile
//   allDrawFromDiscard {count}    every player draws from their own discard pile
//   stopTime {allDraw?}           pause the timer until someone plays a card
//   targetsDraw {count}           each target draws
//   othersDraw {count}            everyone except the user draws
//   selfDraw {count}              the user draws
//   targetsDrawFromDiscard {count}
//   donation                      target 1 gives their hand to target 2, then draws a new hand
//   steal                         target gives the user their hand, then draws a new hand
// `targets: n` asks the player to pick n different players; `others: true` excludes themselves.
export const ABILITY_COST = 3; // cards discarded to use a hero ability

// `icon` is the round portrait used in the dungeon (your hero and the other players' seats).
export const HEROES = [
  { id: 'red-witch', name: 'Red Witch', color: 'red', image: 'mats/heroes/red-witch-hero-mat.png', icon: 'icons/heroes/red-witch-icon.png', ability: { name: 'Fireball', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } } },
  { id: 'red-mage', name: 'Red Mage', color: 'red', image: 'mats/heroes/red-mage-hero-mat.png', icon: 'icons/heroes/red-mage-icon.png', ability: { name: 'Fireflies', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } } },
  { id: 'yellow-mage', name: 'Yellow Mage', color: 'yellow', image: 'mats/heroes/yellow-mage-hero-mat.png', icon: 'icons/heroes/yellow-mage-icon.png', ability: { name: 'Thunder Storm', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } } },
  { id: 'yellow-witch', name: 'Yellow Witch', color: 'yellow', image: 'mats/heroes/yellow-witch-hero-mat.png', icon: 'icons/heroes/yellow-witch-icon.png', ability: { name: 'Inspire', text: 'Everyone else draws 2 cards', effect: { type: 'othersDraw', count: 2 } } },
  { id: 'green-witch', name: 'Green Witch', color: 'green', image: 'mats/heroes/green-witch-hero-mat.png', icon: 'icons/heroes/green-witch-icon.png', ability: { name: 'Flight', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } } },
  { id: 'green-mage', name: 'Green Mage', color: 'green', image: 'mats/heroes/green-mage-hero-mat.png', icon: 'icons/heroes/green-mage-icon.png', ability: { name: 'Aerokinesis', text: 'Another player draws 4 cards', effect: { type: 'targetsDraw', count: 4, targets: 1, others: true } } },
  { id: 'purple-mage', name: 'Purple Mage', color: 'purple', image: 'mats/heroes/purple-mage-hero-mat.png', icon: 'icons/heroes/purple-mage-icon.png', ability: { name: 'Alkahestry', text: 'Draw 5 cards', effect: { type: 'selfDraw', count: 5 } } },
  { id: 'purple-witch', name: 'Purple Witch', color: 'purple', image: 'mats/heroes/purple-witch-hero-mat.png', icon: 'icons/heroes/purple-witch-icon.png', ability: { name: 'Portals', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } } },
  { id: 'blue-mage', name: 'Blue Mage', color: 'blue', image: 'mats/heroes/blue-mage-hero-mat.png', icon: 'icons/heroes/blue-mage-icon.png', ability: { name: 'Freeze Time', text: 'Pause time until someone plays a card', effect: { type: 'stopTime' } } },
  { id: 'blue-witch', name: 'Blue Witch', color: 'blue', image: 'mats/heroes/blue-witch-hero-mat.png', icon: 'icons/heroes/blue-witch-icon.png', ability: { name: 'Ice Bridge', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } } },
];

// Action card names and text are drawn over their deck's background.
export const ACTIONS = {
  magicBomb: { name: 'Mana Gem', text: 'Counts as one of each resource', image: 'cards/actions/blue-action-cards-card-1.png', effect: { type: 'symbols', symbols: ['red', 'yellow', 'green', 'purple', 'blue'] } },
  fireball: { name: 'Banish', text: 'Defeat a Monster', image: 'cards/actions/blue-action-cards-card-2.png', effect: { type: 'defeat', doorTypes: ['monster'] } },
  cancel: { name: 'Counter Spell', text: 'Skip an Event without resolving it', image: 'cards/actions/blue-action-cards-card-3.png', effect: { type: 'cancelEvent' } },
  smite: { name: 'Light Smite', text: 'Defeat a Monster', image: 'cards/actions/yellow-action-cards-card-2.png', effect: { type: 'defeat', doorTypes: ['monster'] } },
  holyHandGrenade: { name: 'Miracle', text: 'Defeat ANY Door Card, Mini Boss, Event or Boss', image: 'cards/actions/yellow-action-cards-card-3.png', effect: { type: 'defeat', doorTypes: ['event', 'monster', 'person', 'obstacle', 'miniboss', 'boss'] } },
  heal: { name: 'Heal', text: 'Choose a player. They put their discard pile back on top of their draw pile', image: 'cards/actions/yellow-action-cards-card-4.png', effect: { type: 'heal', targets: 1 } },
  healthPotion: { name: 'Mass Heal', text: 'All players draw 3 cards from the discard pile', image: 'cards/actions/yellow-action-cards-card-1.png', effect: { type: 'allDrawFromDiscard', count: 3 } },
  divineShield: { name: 'Light Shield', text: 'Pause time until someone plays a card. All players draw 1 card', image: 'cards/actions/yellow-action-cards-card-5.png', effect: { type: 'stopTime', allDraw: 1 } },
  enrage: { name: 'Warmth', text: 'Choose 2 players to draw 3 cards each', image: 'cards/actions/red-action-cards-card-1.png', effect: { type: 'targetsDraw', count: 3, targets: 2 } },
  mightyLeap: { name: 'Burn Down', text: 'Defeat an Obstacle', image: 'cards/actions/red-action-cards-card-2.png', effect: { type: 'defeat', doorTypes: ['obstacle'] } },
  sprint: { name: 'Blink', text: 'Defeat an Obstacle', image: 'cards/actions/purple-action-cards-card-4.png', effect: { type: 'defeat', doorTypes: ['obstacle'] } },
  backstab: { name: 'Poison', text: 'Defeat a Person', image: 'cards/actions/purple-action-cards-card-2.png', effect: { type: 'defeat', doorTypes: ['person'] } },
  donation: { name: 'Magnetism', text: 'Pick a player, then who receives their hand. They draw a new hand', image: 'cards/actions/purple-action-cards-card-3.png', effect: { type: 'donation', targets: 2 } },
  steal: { name: 'Telekinesis', text: "Steal another player's hand (add it to your own)", image: 'cards/actions/purple-action-cards-card-1.png', effect: { type: 'steal', targets: 1, others: true } },
  snipe: { name: 'Gust Storm', text: 'Defeat a Person', image: 'cards/actions/green-action-cards-card-2.png', effect: { type: 'defeat', doorTypes: ['person'] } },
  healingHerbs: { name: 'Soothing Breeze', text: 'Choose a player to draw 4 cards from their discard pile', image: 'cards/actions/green-action-cards-card-1.png', effect: { type: 'targetsDrawFromDiscard', count: 4, targets: 1 } },
  wild: { name: 'Life Stream', text: 'Counts as any resource you choose', image: 'cards/actions/green-action-cards-card-3.png', effect: { type: 'wild' } },
};

// Colored decks: card key -> copies. Keys are a resource key, a double "a+b", or an ACTIONS key.
export const DECKS = {
  blue: { red: 3, blue: 9, yellow: 5, green: 7, purple: 6, 'blue+blue': 2, magicBomb: 3, fireball: 4, cancel: 1 },
  yellow: { red: 6, blue: 8, yellow: 9, green: 6, purple: 3, 'yellow+yellow': 2, smite: 1, holyHandGrenade: 1, heal: 1, healthPotion: 1, divineShield: 2 },
  red: { red: 5, blue: 3, yellow: 7, green: 5, purple: 6, 'red+red': 2, 'red+green': 2, 'red+purple': 2, 'red+blue': 2, 'red+yellow': 2, enrage: 2, mightyLeap: 2 },
  purple: { red: 7, blue: 6, yellow: 5, green: 3, purple: 7, 'purple+purple': 3, sprint: 3, backstab: 3, donation: 1, steal: 2 },
  green: { red: 4, blue: 4, yellow: 3, green: 9, purple: 7, 'green+green': 2, snipe: 1, healingHerbs: 2, wild: 8 },
};

// `gradient` paints the card face from top-left to bottom-right; `icon` sits next to the type label.
export const DOOR_TYPES = {
  monster: { label: 'Monster', color: '#8c2d25', gradient: ['#2f9e44', '#f2c94c'], icon: '🐺' },
  person: { label: 'Person', color: '#2d5f8c', gradient: ['#f2c94c', '#7b3fb5'], icon: '🧑' },
  obstacle: { label: 'Obstacle', color: '#5d6b2c', gradient: ['#7b3fb5', '#2f9e44'], icon: '⛰️' },
  miniboss: { label: 'Mini-Boss', color: '#5b2a7a', gradient: ['#e83e8c', '#c0392b'], icon: '👑' },
  event: { label: 'Event', color: '#b5651d', gradient: ['#c0392b', '#e83e8c'], icon: '★' },
  boss: { label: 'Boss', color: '#1d1d24', gradient: ['#3a0d0d', '#8e1b1b'], icon: '💀' },
};

// Door cards: "Name - symbols".
export const DOOR_CARDS = {
  monster: [
    'Orc Berserker - 2 Red, 1 Blue',
    "Will-o'-Wisp - 1 Purple, 1 Green",
    'Bone Lich - 1 Blue, 1 Red, 1 Yellow',
    'Skeleton Archer - 3 Green',
    'Fire Imp - 2 Purple',
    'Stone Golem - 2 Yellow, 1 Purple',
    'Kobold Trapper - 1 Blue, 1 Red',
    'Dark Elf Assassin - 1 Purple, 1 Green, 1 Red',
    'Frost Wyvern - 1 Yellow, 1 Green',
    'Bog Witch - 2 Blue, 1 Green',
    'Gnoll Raider - 2 Red',
    'Harpy Matriarch - 1 Yellow, 1 Green, 1 Blue',
    'Dire Wolf - 1 Red, 1 Purple',
    'Lizardman Scout - 1 Purple, 1 Blue, 1 Green',
    'Cave Troll - 2 Yellow',
    'Shadow Wraith - 2 Purple, 1 Yellow',
    'Cursed Mummy - 1 Blue, 1 Yellow',
    'Swamp Hydra - 1 Red, 1 Yellow, 1 Purple',
    'Fungal Myconid - 1 Green, 1 Red',
  ],
  person: [
    'Apprentice Wizard - 2 Blue',
    'Drama Queen - 1 Purple, 1 Yellow',
    'Dwarf Warrior - 2 Red, 1 Yellow',
    'Elven Ranger - 2 Green, 1 Purple',
    'Tavern Bard - 1 Blue, 1 Purple, 1 Yellow',
    'Royal Guard - 2 Yellow, 1 Blue',
    'Pickpocket - 2 Purple',
    'Village Healer - 1 Blue, 1 Green, 1 Yellow',
    'Hedge Knight - 1 Red, 1 Yellow',
    'Grumpy Blacksmith - 1 Purple, 1 Red, 1 Yellow',
    'Wandering Monk - 2 Blue, 1 Red',
    'Court Jester - 1 Blue, 1 Purple',
    'Shady Merchant - 1 Blue, 1 Purple, 1 Red',
    'Bounty Hunter - 2 Green',
    'Old Hermit - 1 Blue, 1 Green',
    'Nervous Squire - 1 Blue, 1 Red, 1 Green',
    'Fortune Teller - 1 Purple, 1 Green, 1 Yellow',
    'Retired Pirate - 1 Green, 1 Red',
  ],
  obstacle: [
    'Rockslide - 2 Yellow, 1 Purple',
    'River Crossing - 1 Purple, 1 Green',
    'Avalanche - 1 Purple, 1 Yellow, 1 Blue',
    'Spike Trap - 2 Purple',
    'Sealed Door - 2 Blue, 1 Red',
    'Poison Gas Cloud - 1 Blue, 1 Yellow',
    'Thorny Thicket - 1 Red, 1 Green, 1 Purple',
    'Arrow Volley - 2 Yellow',
    'Collapsing Bridge - 2 Purple, 1 Green',
    'Quicksand - 1 Purple, 1 Blue',
    'Cursed Fog - 1 Blue, 1 Green, 1 Yellow',
    'Riddle Gate - 2 Blue',
    'Raging Blizzard - 1 Yellow, 1 Red, 1 Blue',
    'Bottomless Chasm - 1 Green, 1 Yellow',
    'Overgrown Path - 2 Red, 1 Green',
    'Wild Stampede - 1 Purple, 1 Red, 1 Yellow',
    'Ambush at the Pass - 1 Red, 1 Green',
    'Magic Labyrinth - 1 Blue, 1 Purple, 1 Green',
  ],
};

// Challenge cards (horned-skull back).
export const MINI_BOSSES = [
  'A Low-Tech Mech - 2 Red, 3 Green',
  'A Miniature T-Rex - 2 Yellow, 2 Green, 2 Red',
  'A Very Mini Mini-Boss - 1 Purple, 1 Yellow, 1 Blue',
  'A Wizard of Ill Repute - 4 Blue, 2 Purple',
  'Giant Enemy Crab - 3 Green, 3 Yellow',
  'The Collector - 1 Yellow, 1 Green, 1 Red, 1 Blue, 1 Purple',
  'The Goblin King - 2 Blue, 1 Red, 2 Yellow',
  'The Rat King - 3 Purple, 3 Red',
  'The Dreaded Tri-Bread - 2 Purple, 1 Blue, 2 Green',
  'Das Boot! - 2 Red, 3 Purple',
];

// Event effects: allDiscard {count}, ambush {count}, passHands, allDrawThenDiscard {count},
// allDraw {count}, giveAllToTarget, discardResource, allDiscardHand, targetDiscardHand.
// `choose` makes the party pick a 'player' or a 'resource' (random if nobody picks in time).
// Wrap words in **double asterisks** to print them in bold on the card.
export const EVENTS = [
  { name: 'A Boo Boo', text: 'All players **discard 1 card**.', effect: { type: 'allDiscard', count: 1 } },
  { name: 'Ambush!', text: '**Flip the next 2** Dungeon Cards. You must defeat both before moving on.', effect: { type: 'ambush', count: 2 } },
  { name: 'Confusion', text: 'All players **pass your hand** to the next player.', effect: { type: 'passHands' } },
  { name: 'An Ungodly Amount of Porcupines', text: 'All players **draw 3 cards** then **discard 3 cards**.', effect: { type: 'allDrawThenDiscard', count: 3 } },
  { name: 'Dungeon Error in Your Favor', text: 'All players **draw 5 cards**.', effect: { type: 'allDraw', count: 5 } },
  { name: 'Gimme a Hand!', text: 'Select a player: all players **pass their hands** to the selected player.', effect: { type: 'giveAllToTarget' }, choose: 'player' },
  { name: 'Locked Door!', text: 'Pick a Resource. All players **discard all cards** with that Resource.', effect: { type: 'discardResource' }, choose: 'resource' },
  { name: 'Sudden Illness', text: 'All players **discard your hand**.', effect: { type: 'allDiscardHand' } },
  { name: 'Trap Door', text: 'All players **discard 3 cards**.', effect: { type: 'allDiscard', count: 3 } },
  { name: 'Yet More Spikes!', text: 'Choose a player: that player **discards their hand**.', effect: { type: 'targetDiscardHand' }, choose: 'player' },
];

// Bosses in the order they must be defeated (one dungeon each).
// A boss with `finalForm` automatically reveals a second phase when its first form falls.
export const BOSSES = [
  { name: 'Otto the Beholder', image: 'mats/bosses/boss1.png', doors: 20, symbols: '2 Red, 2 Green, 3 Purple' },
  { name: 'Lazarus the Lich', image: 'mats/bosses/boss2.png', doors: 25, symbols: '7 Blue, 3 Yellow' },
  { name: 'The Tri-Elemental Menace', image: 'mats/bosses/boss3.png', doors: 30, symbols: '3 Yellow, 4 Red, 3 Purple' },
  { name: 'Sphere of Annihilation', image: 'mats/bosses/boss4.png', doors: 35, symbols: '1 Red, 4 Purple, 5 Green, 1 Yellow' },
  {
    name: 'Manafestation',
    image: 'mats/bosses/boss5.png',
    doors: 40,
    symbols: '3 Red, 3 Green, 3 Yellow, 3 Blue',
    finalForm: { name: 'Manafestation: Real Form', image: 'mats/bosses/boss6.png', symbols: '2 Red, 2 Green, 2 Yellow, 4 Purple, 5 Blue' },
  },
];

export const RULES = {
  timeLimitSec: 300, // per dungeon
  handSizes: { 1: 5, 2: 5, 3: 4, 4: 3, 5: 3 }, // starting / refill hand size by player count
  extraDeckAtPlayers: [1, 2], // player counts that add a second colored deck per player
  challengesPerPlayer: 2,
  minPlayers: 1, // the board game needs 2; 1 is allowed so you can try it solo
  maxPlayers: 5, // one hero per color
  eventDelaySec: 6, // time to choose a player/resource for an Event with `choose` before one is picked at random
  flipDelaySec: 0.5, // a flipped Dungeon card only counts played cards after this flip animation
  animSec: 0.8, // throw, draw and discard card animations
  flipNagSec: 5, // after this long without a flip, the Dungeon pile shakes and glows harder
  drawNagSec: 5, // after this long without collecting draws a card gave you, your Draw/Discard pile flashes
  tablePileMax: 120, // played cards kept in the messy pile on the table (oldest are removed)
  logLines: 6,
};

export const PROMPTS = {
  selectHero: 'Select your Hero to play! Only 1 of each Hero and only 1 Hero of each color can be Played. Choose Wisely!',
  tradeHero: 'Would you like to swap your hero with {from}? You get {fromHero} and you give them {toHero}.',
};
