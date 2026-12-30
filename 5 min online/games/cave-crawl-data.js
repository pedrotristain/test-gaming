// 5 min cave crawl - game content.
// Everything players see (cards, heroes, bosses, decks, rules numbers, prompts) lives here,
// so the game can be rebalanced or extended without touching the rules code in cave-crawl.js.
//
// Symbol lists are written as "<count> <symbol>" pairs separated by commas, e.g. "2 RS, 1 BS".
// Short codes (RS, GA, YS, BS, PJ) and full names ("2 Red Swords", "1 Blue Scroll") both work.

// Folder (relative to this file) that holds the images.
export const ASSET_DIR = '5 min cave crawl/Assets/';

export const RESOURCES = {
  RS: { name: 'Red Sword', color: '#d23f2c', deck: 'red', image: 'card-red-sword.png' },
  YS: { name: 'Yellow Shield', color: '#e2ac1f', deck: 'yellow', image: 'card-yellow-shield.png' },
  GA: { name: 'Green Arrow', color: '#43a33a', deck: 'green', image: 'card-green-arrow.png' },
  PJ: { name: 'Purple Jump', color: '#9a3db3', deck: 'purple', image: 'card-purple-jump.png' },
  BS: { name: 'Blue Scroll', color: '#2c8acb', deck: 'blue', image: 'card-blue-scroll.png' },
};

// Hero / deck colors. `back` is the card-back image used for that colored deck.
export const COLORS = {
  red: { name: 'Red', hex: '#c8382a', back: 'card-background-red.png' },
  yellow: { name: 'Yellow', hex: '#d9a21b', back: 'card-background-yellow.png' },
  green: { name: 'Green', hex: '#3f9a37', back: 'card-background-green.png' },
  purple: { name: 'Purple', hex: '#8e3aa8', back: 'card-background-purple.png' },
  blue: { name: 'Blue', hex: '#2a7fbf', back: 'card-background-blue.png' },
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

// `face: [x, y]` is where the hero's face is on the mat image (0-1 of width/height); used for the round icon in the dungeon.
export const HEROES = [
  { id: 'barbarian', name: 'Barbarian', color: 'red', image: 'hero-mat-barbarian.webp', face: [0.5, 0.26], ability: { name: 'Slay', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } } },
  { id: 'gladiator', name: 'Gladiator', color: 'red', image: 'hero-mat-gladiator.webp', face: [0.555, 0.3], ability: { name: 'Intimidate', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } } },
  { id: 'paladin', name: 'Paladin', color: 'yellow', image: 'hero-mat-paladin.webp', face: [0.52, 0.21], ability: { name: 'Smite', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } } },
  { id: 'valkyrie', name: 'Valkyrie', color: 'yellow', image: 'hero-mat-valkyrie.webp', face: [0.4, 0.26], ability: { name: 'Inspire', text: 'Everyone else draws 2 cards', effect: { type: 'othersDraw', count: 2 } } },
  { id: 'ranger', name: 'Ranger', color: 'green', image: 'hero-mat-ranger.webp', face: [0.5, 0.22], ability: { name: 'Trick Shot', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } } },
  { id: 'huntress', name: 'Huntress', color: 'green', image: 'hero-mat-huntress.webp', face: [0.43, 0.23], ability: { name: 'Animal Companion', text: 'Another player draws 4 cards', effect: { type: 'targetsDraw', count: 4, targets: 1, others: true } } },
  { id: 'thief', name: 'Thief', color: 'purple', image: 'hero-mat-thief.webp', face: [0.55, 0.23], ability: { name: 'Pickpocket', text: 'Draw 5 cards', effect: { type: 'selfDraw', count: 5 } } },
  { id: 'ninja', name: 'Ninja', color: 'purple', image: 'hero-mat-ninja.webp', face: [0.44, 0.25], ability: { name: 'Vault', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } } },
  { id: 'wizard', name: 'Wizard', color: 'blue', image: 'hero-mat-wizard.webp', face: [0.51, 0.37], ability: { name: 'Stop Time', text: 'Pause time until someone plays a card', effect: { type: 'stopTime' } } },
  { id: 'sorceress', name: 'Sorceress', color: 'blue', image: 'hero-mat-sorceress.webp', face: [0.5, 0.21], ability: { name: 'Teleport', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } } },
];

export const ACTIONS = {
  magicBomb: { name: 'Magic Bomb', text: 'Counts as 1 of each symbol', effect: { type: 'symbols', symbols: ['RS', 'YS', 'GA', 'PJ', 'BS'] } },
  fireball: { name: 'Fireball', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } },
  cancel: { name: 'Cancel', text: 'Skip an Event without resolving it', effect: { type: 'cancelEvent' } },
  smite: { name: 'Smite', text: 'Defeat a Monster', effect: { type: 'defeat', doorTypes: ['monster'] } },
  holyHandGrenade: { name: 'Holy Hand Grenade', text: 'Defeat ANY card, Mini-Boss or Boss', effect: { type: 'defeat', doorTypes: ['event', 'monster', 'person', 'obstacle', 'miniboss', 'boss'] } },
  heal: { name: 'Heal', text: 'Target player puts their discard pile on top of their draw pile', effect: { type: 'heal', targets: 1 } },
  healthPotion: { name: 'Health Potion', text: 'ALL players draw 3 cards from their discard pile', effect: { type: 'allDrawFromDiscard', count: 3 } },
  divineShield: { name: 'Divine Shield', text: 'Stops time and ALL players draw 1 card', effect: { type: 'stopTime', allDraw: 1 } },
  enrage: { name: 'Enrage', text: '2 target players draw 3 cards each', effect: { type: 'targetsDraw', count: 3, targets: 2 } },
  mightyLeap: { name: 'Mighty Leap', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } },
  sprint: { name: 'Sprint', text: 'Defeat an Obstacle', effect: { type: 'defeat', doorTypes: ['obstacle'] } },
  backstab: { name: 'Backstab', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } },
  donation: { name: 'Donation', text: 'Pick a player, then who receives their hand. They draw a new hand', effect: { type: 'donation', targets: 2 } },
  steal: { name: 'Steal', text: 'Target player gives you their hand and draws a new hand', effect: { type: 'steal', targets: 1, others: true } },
  snipe: { name: 'Snipe', text: 'Defeat a Person', effect: { type: 'defeat', doorTypes: ['person'] } },
  healingHerbs: { name: 'Healing Herbs', text: 'Target player draws 4 cards from their discard pile', effect: { type: 'targetsDrawFromDiscard', count: 4, targets: 1 } },
  wild: { name: 'Wild', text: 'Counts as the resource you choose', effect: { type: 'wild' } },
};

// Colored decks: card key -> copies. Keys are a symbol code, a double "A+B", or an ACTIONS key.
export const DECKS = {
  blue: { RS: 3, BS: 9, YS: 5, GA: 7, PJ: 6, 'BS+BS': 2, magicBomb: 3, fireball: 4, cancel: 1 },
  yellow: { RS: 6, BS: 8, YS: 9, GA: 6, PJ: 3, 'YS+YS': 2, smite: 1, holyHandGrenade: 1, heal: 1, healthPotion: 1, divineShield: 2 },
  red: { RS: 5, BS: 3, YS: 7, GA: 5, PJ: 6, 'RS+RS': 2, 'RS+GA': 2, 'RS+PJ': 2, 'RS+BS': 2, 'RS+YS': 2, enrage: 2, mightyLeap: 2 },
  purple: { RS: 7, BS: 6, YS: 5, GA: 3, PJ: 7, 'PJ+PJ': 3, sprint: 3, backstab: 3, donation: 1, steal: 2 },
  green: { RS: 4, BS: 4, YS: 3, GA: 9, PJ: 7, 'GA+GA': 2, snipe: 1, healingHerbs: 2, wild: 8 },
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
    'Orc Berserker - 2 RS, 1 BS',
    "Will-o'-Wisp - 1 PJ, 1 GA",
    'Bone Lich - 1 BS, 1 RS, 1 YS',
    'Skeleton Archer - 3 GA',
    'Fire Imp - 2 PJ',
    'Stone Golem - 2 YS, 1 PJ',
    'Kobold Trapper - 1 BS, 1 RS',
    'Dark Elf Assassin - 1 PJ, 1 GA, 1 RS',
    'Frost Wyvern - 1 YS, 1 GA',
    'Bog Witch - 2 BS, 1 GA',
    'Gnoll Raider - 2 RS',
    'Harpy Matriarch - 1 YS, 1 GA, 1 BS',
    'Dire Wolf - 1 RS, 1 PJ',
    'Lizardman Scout - 1 PJ, 1 BS, 1 GA',
    'Cave Troll - 2 YS',
    'Shadow Wraith - 2 PJ, 1 YS',
    'Cursed Mummy - 1 BS, 1 YS',
    'Swamp Hydra - 1 RS, 1 YS, 1 PJ',
    'Fungal Myconid - 1 GA, 1 RS',
  ],
  person: [
    'Apprentice Wizard - 2 BS',
    'Drama Queen - 1 PJ, 1 YS',
    'Dwarf Warrior - 2 RS, 1 YS',
    'Elven Ranger - 2 GA, 1 PJ',
    'Tavern Bard - 1 BS, 1 PJ, 1 YS',
    'Royal Guard - 2 YS, 1 BS',
    'Pickpocket - 2 PJ',
    'Village Healer - 1 BS, 1 GA, 1 YS',
    'Hedge Knight - 1 RS, 1 YS',
    'Grumpy Blacksmith - 1 PJ, 1 RS, 1 YS',
    'Wandering Monk - 2 BS, 1 RS',
    'Court Jester - 1 BS, 1 PJ',
    'Shady Merchant - 1 BS, 1 PJ, 1 RS',
    'Bounty Hunter - 2 GA',
    'Old Hermit - 1 BS, 1 GA',
    'Nervous Squire - 1 BS, 1 RS, 1 GA',
    'Fortune Teller - 1 PJ, 1 GA, 1 YS',
    'Retired Pirate - 1 GA, 1 RS',
  ],
  obstacle: [
    'Rockslide - 2 YS, 1 PJ',
    'River Crossing - 1 PJ, 1 GA',
    'Avalanche - 1 PJ, 1 YS, 1 BS',
    'Spike Trap - 2 PJ',
    'Sealed Door - 2 BS, 1 RS',
    'Poison Gas Cloud - 1 BS, 1 YS',
    'Thorny Thicket - 1 RS, 1 GA, 1 PJ',
    'Arrow Volley - 2 YS',
    'Collapsing Bridge - 2 PJ, 1 GA',
    'Quicksand - 1 PJ, 1 BS',
    'Cursed Fog - 1 BS, 1 GA, 1 YS',
    'Riddle Gate - 2 BS',
    'Raging Blizzard - 1 YS, 1 RS, 1 BS',
    'Bottomless Chasm - 1 GA, 1 YS',
    'Overgrown Path - 2 RS, 1 GA',
    'Wild Stampede - 1 PJ, 1 RS, 1 YS',
    'Ambush at the Pass - 1 RS, 1 GA',
    'Magic Labyrinth - 1 BS, 1 PJ, 1 GA',
  ],
};

// Challenge cards (horned-skull back).
export const MINI_BOSSES = [
  'A Low-Tech Mech - 2 RS, 3 GA',
  'A Miniature T-Rex - 2 YS, 2 GA, 2 RS',
  'A Very Mini Mini-Boss - 1 PJ, 1 YS, 1 BS',
  'A Wizard of Ill Repute - 4 BS, 2 PJ',
  'Giant Enemy Crab - 3 GA, 3 YS',
  'The Collector - 1 YS, 1 GA, 1 RS, 1 BS, 1 PJ',
  'The Goblin King - 2 BS, 1 RS, 2 YS',
  'The Rat King - 3 PJ, 3 RS',
  'The Dreaded Tri-Bread - 2 PJ, 1 BS, 2 GA',
  'Das Boot! - 2 RS, 3 PJ',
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
// A boss with `finalForm` has a second phase: after it falls, flip the Dungeon pile once more to face its final form.
export const BOSSES = [
  { name: 'Baby Barbarian', image: 'boss-mat-boss1.webp', doors: 20, symbols: '2 RS, 2 GA, 3 PJ' },
  { name: 'The Grime Reaper', image: 'boss-mat-boss2.webp', doors: 25, symbols: '7 BS, 3 YS' },
  { name: 'Zola the Gorgon', image: 'boss-mat-boss3.webp', doors: 30, symbols: '3 YS, 4 RS, 3 PJ' },
  { name: "A Freakin' Dragon!!!", image: 'boss-mat-boss4.webp', doors: 35, symbols: '1 RS, 4 PJ, 5 GA, 1 YS' },
  {
    name: 'The Dungeon Master',
    image: 'boss-mat-boss5.webp',
    doors: 40,
    symbols: '3 RS, 3 GA, 3 YS, 3 BS',
    finalForm: { name: 'The Dungeon Master: Final Form', image: 'boss-mat-boss6.webp', symbols: '2 RS, 2 GA, 2 YS, 4 PJ, 5 BS' },
  },
];

export const RULES = {
  timeLimitSec: 300, // per dungeon
  handSizes: { 1: 5, 2: 5, 3: 4, 4: 3, 5: 3 }, // starting / refill hand size by player count
  extraDeckAtPlayers: [1, 2], // player counts that add a second colored deck per player
  challengesPerPlayer: 2,
  minPlayers: 1, // the board game needs 2; 1 is allowed so you can try it solo
  maxPlayers: 5, // one hero per color
  doorCountScale: 1, // e.g. 0.25 for quick test dungeons
  eventDelaySec: 6, // time to play Cancel / Holy Hand Grenade before an Event resolves
  flipDelaySec: 0.5, // a flipped Dungeon card only counts played cards after this flip animation
  animSec: 0.8, // throw, draw and discard card animations
  flipNagSec: 5, // after this long without a flip, the Dungeon pile shakes and glows harder
  tablePileMax: 120, // played cards kept in the messy pile on the table (oldest are removed)
  logLines: 6,
};

export const PROMPTS = {
  selectHero: 'Select your Hero to play! Only 1 of each Hero and only 1 Hero of each color can be Played. Choose Wisely!',
  swapHero: "Would you like to swap your hero? Select an unclaimed Hero Mat to swap to that hero or select another Player's Hero Mat to ask to trade with them.",
  tradeHero: 'Would you like to swap your hero with {from}? You get {fromHero} and you give them {toHero}.',
};
