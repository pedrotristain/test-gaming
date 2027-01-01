// 5 min cave crawl: real-time co-op dungeon card game.
// Content (cards, heroes, bosses, decks, numbers, prompts) lives in cave-crawl-data.js.
import {
  ASSET_DIR, RESOURCES, COLORS, HEROES, ABILITY_COST, ACTIONS, DECKS, DOOR_TYPES,
  DOOR_CARDS, MINI_BOSSES, EVENTS, BOSSES, RULES, PROMPTS,
} from './cave-crawl-data.js';
import { latestLayouts, parseLayoutHistory, resourceCornerPalette } from './cave-crawl-layouts.js';

const W = 1280;
const H = 800;
const CARD = { w: 100, h: 200 };
const SYMS = Object.keys(RESOURCES);
const COLOR_KEYS = Object.keys(COLORS);
const HERO = Object.fromEntries(HEROES.map((h) => [h.id, h]));
let cardLayoutHistory = { version: 1, cards: {} };
async function loadCardLayouts() {
  const response = await fetch(new URL('./cave-crawl-layouts.json', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load card layouts: ${response.status}`);
  const source = await response.text();
  cardLayoutHistory = parseLayoutHistory(source);
  activeCardLayouts = latestLayouts(cardLayoutHistory);
}

// ---------- Content parsing (runs identically on every peer) ----------

const SYMBOL_NAMES = {};
for (const [code, r] of Object.entries(RESOURCES)) {
  for (const alias of [code, r.name, `${r.name}s`]) SYMBOL_NAMES[alias.toLowerCase()] = code;
}

function parseSymbols(text) {
  const out = [];
  for (const part of String(text).replace(/★/g, '').split(',')) {
    const m = part.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    const code = SYMBOL_NAMES[m[2].trim().toLowerCase()];
    if (!code) throw new Error(`cave-crawl: unknown symbol "${m[2]}"`);
    for (let i = 0; i < Number(m[1]); i++) out.push(code);
  }
  return out;
}

function parseLine(line) {
  const at = line.lastIndexOf(' - ');
  return { name: line.slice(0, at).trim(), symbols: parseSymbols(line.slice(at + 3)) };
}

// Dungeon cards are referenced in the state by their index in DUNGEON.
const DUNGEON = [];
const DOOR_IDS = [];
const CHALLENGE_IDS = [];
for (const [type, lines] of Object.entries(DOOR_CARDS)) {
  for (const line of lines) DOOR_IDS.push(DUNGEON.push({ type, ...parseLine(line) }) - 1);
}
for (const line of MINI_BOSSES) CHALLENGE_IDS.push(DUNGEON.push({ type: 'miniboss', ...parseLine(line) }) - 1);
for (const e of EVENTS) CHALLENGE_IDS.push(DUNGEON.push({ type: 'event', symbols: [], ...e }) - 1);
const CHALLENGE_SET = new Set(CHALLENGE_IDS);
const BOSS_LIST = BOSSES.map((b) => {
  const boss = { ...b, key: `boss:${b.name}`, type: 'boss', symbols: parseSymbols(b.symbols) };
  boss.phases = [boss];
  if (b.finalForm) boss.phases.push({ ...b.finalForm, key: `boss:${b.finalForm.name}`, type: 'boss', symbols: parseSymbols(b.finalForm.symbols) });
  return boss;
});
// Boss Dungeon entries use c = -1 for the first phase, -2 for the final form.
const bossCard = (bossIdx, c = -1) => {
  const phases = BOSS_LIST[bossIdx].phases;
  return phases[Math.min(-1 - c, phases.length - 1)];
};

// Player cards are referenced by their index in CARDS; copies share an index.
const CARDS = [];
const CARD_INDEX = {};
const DECK_LISTS = {};
for (const [color, counts] of Object.entries(DECKS)) {
  const list = (DECK_LISTS[color] = []);
  for (const [key, copies] of Object.entries(counts)) {
    if (!(key in CARD_INDEX)) {
      let card;
      if (RESOURCES[key]) card = { kind: 'res', symbols: [key], color: RESOURCES[key].deck };
      else if (key.includes('+')) {
        const symbols = key.split('+').map((s) => s.trim());
        card = { kind: 'res', symbols, color };
      } else if (ACTIONS[key]) card = { kind: 'action', color, ...ACTIONS[key] };
      const badSymbols = card?.kind === 'res' && !card.symbols.every((s) => RESOURCES[s]);
      if (!card || badSymbols) throw new Error(`cave-crawl: unknown card "${key}"`);
      CARD_INDEX[key] = CARDS.push({ key, ...card }) - 1;
    }
    for (let i = 0; i < copies; i++) list.push(CARD_INDEX[key]);
  }
}
const CARD_BACKS = Object.fromEntries(COLOR_KEYS.map((color) => [color, { key: `back:${color}`, kind: 'back', color }]));
const DUNGEON_BACKS = {
  door: { key: 'back:door', kind: 'dungeonBack', name: 'Dungeon card back', color: 'red', file: 'cards/backgrounds/door.png', border: '#9ad9f5' },
  challenge: { key: 'back:challenge', kind: 'dungeonBack', name: 'Challenge card back', color: 'red', file: 'cards/backgrounds/challenge.png', border: '#cfa3f5' },
};
// ---------- Host-side helpers ----------

const rand = (n) => Math.floor(Math.random() * n);
const pick = (list) => list[rand(list.length)];
const round1 = (n) => Math.round(n * 10) / 10;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const activeIds = (s) => s.order.filter((id) => s.players[id] && !s.players[id].spectator);
const heroColor = (p) => (p?.hero ? HERO[p.hero].color : null);
const inTrade = (s, id) => !!s.trade && (s.trade.from === id || s.trade.to === id);
const needsExtraDeck = (s) => RULES.extraDeckAtPlayers.includes(activeIds(s).length);
const entryCard = (s, e) => (e.c < 0 ? bossCard(s.dungeon.boss, e.c) : DUNGEON[e.c]);
const symbolList = (syms) => syms.map((c) => RESOURCES[c].name).join(', ');

function addLog(s, text) {
  s.log.push(text);
  while (s.log.length > RULES.logLines) s.log.shift();
}

function toast(ctx, to, text) {
  ctx.event('toast', { to, text });
}

function drawCards(p, n) {
  for (let k = 0; k < n && p.draw.length; k++) p.hand.push(p.draw.pop());
}

// Card effects that let players draw are collected by clicking the Draw pile (see the `draw` action).
function grantDraw(p, n) {
  p.bonus = (p.bonus || 0) + n;
}

const drawsAllowed = (s, p) => Math.max(0, s.dungeon.handSize - p.hand.length) + (p.bonus || 0);

function drawFromDiscard(p, n) {
  for (let k = 0; k < n && p.discard.length; k++) p.hand.push(p.discard.pop());
}

// "Draw from your discard pile" effects are collected by clicking the Discard pile (see the `salvage` action).
function grantSalvage(p, n) {
  p.salvage = Math.min((p.salvage || 0) + n, p.discard.length);
}

// "Draw, then discard": the discard is owed once the draw has been collected (or right away if there is nothing to draw).
function grantDrawThenDiscard(p, n) {
  if (!p.draw.length) return oweDiscard(p, n);
  grantDraw(p, n);
  p.oweAfter = (p.oweAfter || 0) + n;
}

const PILE_RESET = { owe: 0, oweSym: null, bonus: 0, salvage: 0, oweAfter: 0 };

// Moves hand cards (by hand index) to the discard pile and lets every browser animate it.
function discardCards(s, id, indices, ctx) {
  const p = s.players[id];
  const out = indices.map((i) => p.hand[i]);
  if (!out.length) return;
  p.hand = p.hand.filter((_, i) => !indices.includes(i));
  p.discard.push(...out);
  stat(s, id).disc += out.length;
  ctx.event('discard', { by: id, cards: out });
}

// Per-player numbers for the end-of-dungeon summary.
function stat(s, id) {
  const pl = s.dungeon.stats.pl;
  return (pl[id] ||= { res: {}, act: {}, doh: 0, disc: 0, ab: 0, def: {} });
}

// Events that make players discard let each player choose which cards (see the `discard` action).
// A full-hand discard is simply owing as many cards as are in hand (Space discards it all).
function oweDiscard(p, n) {
  p.oweSym = null;
  p.owe = Math.min((p.owe || 0) + n, p.hand.length);
}

const hasSym = (c, sym) => CARDS[c].kind === 'res' && CARDS[c].symbols.includes(sym);
// While oweSym is set, only cards with that resource count toward the discard.
const oweMatches = (p, c) => !p.oweSym || hasSym(c, p.oweSym);
const owedCount = (p) => p.hand.filter((c) => oweMatches(p, c)).length;

// "Discard every card with <resource>": the player picks those cards themselves.
function oweSymbolDiscard(p, sym) {
  const n = p.hand.filter((c) => hasSym(c, sym)).length;
  if (!n) return;
  // Already owing a different discard: just add to it so the player isn't stuck with two rules at once.
  if (p.owe > 0 && p.oweSym !== sym) return oweDiscard(p, n);
  p.oweSym = sym;
  p.owe = n;
}

function validPick(p, cards, keys, n) {
  return Array.isArray(cards) && Array.isArray(keys) && cards.length === n && new Set(cards).size === n && cards.every((i, k) => Number.isInteger(i) && p.hand[i] === keys[k]);
}

const cardName = (c) => (CARDS[c].kind === 'res' ? symbolList(CARDS[c].symbols) : CARDS[c].name);
const isLive = (e) => !(e.f > 0);

// Wasted cards still hit the table; everyone sees a "D'oh!" over that player's hand.
function doh(s, id, c, ctx) {
  stat(s, id).doh++;
  addLog(s, `D'oh! ${s.players[id].name} wasted ${cardName(c)}`);
  ctx.event('doh', { by: id });
}

// Played cards land in a messy pile beside the open Dungeon cards (drawn underneath them).
const PILE = { x: 975, y: 395, rx: 120, ry: 75 };
function throwCard(s, by, c) {
  const d = s.dungeon;
  const spread = () => Math.random() + Math.random() - 1;
  s.seq = (s.seq || 0) + 1;
  d.pile.push({ id: s.seq, c, by, x: Math.round(PILE.x + spread() * PILE.rx), y: Math.round(PILE.y + spread() * PILE.ry), r: Math.round(spread() * 90) / 100 });
  while (d.pile.length > RULES.tablePileMax) d.pile.shift();
}

function canChooseHero(s, id) {
  const p = s.players[id];
  return s.phase === 'heroes' && !!p && !p.spectator && p.swap === 'open' && !inTrade(s, id);
}

function extraDeckValid(s, id, color) {
  const p = s.players[id];
  if (!COLORS[color] || color === heroColor(p)) return false;
  return !activeIds(s).some((o) => o !== id && (heroColor(s.players[o]) === color || s.players[o].extra === color));
}

function clearExtraConflicts(s) {
  for (const id of activeIds(s)) {
    const p = s.players[id];
    if (p.extra && !extraDeckValid(s, id, p.extra)) p.extra = null;
  }
}

function readyProblem(s, id) {
  const p = s.players[id];
  if (!p.hero) return 'Pick a hero first.';
  if (inTrade(s, id)) return 'Finish the hero trade first.';
  if (needsExtraDeck(s) && !(p.extra && extraDeckValid(s, id, p.extra))) return 'Pick an extra deck first.';
  return null;
}

// won: true after beating a boss (players may swap heroes), false after a loss (heroes stay locked).
function toHeroSelect(s, won) {
  s.phase = 'heroes';
  s.trade = null;
  s.result = null;
  let seats = 0;
  for (const id of s.order) {
    const p = s.players[id];
    p.spectator = seats >= RULES.maxPlayers;
    if (p.spectator) continue;
    seats++;
    Object.assign(p, { ready: false, hand: [], draw: [], discard: [], ...PILE_RESET });
    p.swap = !p.hero ? 'open' : won ? 'open' : 'locked';
  }
  clearExtraConflicts(s);
}

function startIfReady(s) {
  const ids = activeIds(s);
  if (s.phase !== 'heroes' || ids.length < RULES.minPlayers || s.trade) return;
  if (!ids.every((id) => s.players[id].ready && !readyProblem(s, id))) return;
  setupDungeon(s);
}

// Fresh shuffled Draw pile (hero color + extra deck when allowed) and a starting hand.
function dealPlayer(s, p, handSize) {
  p.draw = shuffle([...DECK_LISTS[heroColor(p)], ...(needsExtraDeck(s) && p.extra ? DECK_LISTS[p.extra] : [])]);
  p.hand = [];
  p.discard = [];
  Object.assign(p, PILE_RESET);
  drawCards(p, handSize);
}

function setupDungeon(s) {
  const ids = activeIds(s);
  const boss = BOSS_LIST[s.bossIndex];
  const handSize = RULES.handSizes[ids.length] ?? 3;
  for (const id of ids) dealPlayer(s, s.players[id], handSize);
  const doorCount = Math.min(DOOR_IDS.length, Math.max(1, Math.round(boss.doors)));
  const doors = shuffle([...DOOR_IDS]).slice(0, doorCount);
  const challenges = shuffle([...CHALLENGE_IDS]).slice(0, RULES.challengesPerPlayer * ids.length);
  const backgrounds = Object.fromEntries(DUNGEON.map((card, index) => {
    const prefix = `background-${card.type}`;
    const variants = Object.entries(activeCardLayouts).filter(([key, layout]) =>
      key.startsWith(prefix) && /^[1-5]$/.test(key.slice(prefix.length)) &&
      layout.background && !layout.background.hidden);
    return [index, variants.length ? structuredClone(pick(variants)[1].background) : null];
  }));
  s.dungeon = {
    boss: s.bossIndex,
    deck: [-1, ...shuffle([...doors, ...challenges])],
    active: [],
    backgrounds,
    handSize,
    timeLeft: RULES.timeLimitSec,
    paused: false,
    total: doors.length + challenges.length + 1,
    cleared: 0,
    toFlip: 1, // cards players may flip right now (1 normally, more after an Ambush)
    idle: 0, // seconds a flip has been waiting
    pile: [],
    // t: seconds in the dungeon, stopped: seconds the timer was paused, cards: how long each Dungeon card took
    stats: { t: 0, stopped: 0, cards: [], pl: {} },
  };
  s.phase = 'dungeon';
  s.log = [];
  addLog(s, `Entering the dungeon of ${boss.name}! Click the Dungeon pile to flip the first card.`);
}

// Puts a Dungeon card (DUNGEON index) face up on the table; it counts after RULES.flipDelaySec.
function openEntry(s, c) {
  const d = s.dungeon;
  const card = DUNGEON[c];
  s.seq = (s.seq || 0) + 1;
  const entry = { id: s.seq, c, need: [...card.symbols], f: RULES.flipDelaySec,
    background: d.backgrounds?.[c] ?? null };
  // Events resolve by themselves once flipped; only those that need a pick wait (RULES.eventDelaySec) for it.
  if (card.type === 'event' && card.choose) entry.t = RULES.eventDelaySec;
  d.active.push(entry);
}

function revealBoss(s) {
  const d = s.dungeon;
  if (s.phase !== 'dungeon' || d.active.length || d.deck.length !== 1 || d.deck[0] >= 0) return false;
  const c = d.deck.pop();
  const boss = bossCard(d.boss, c);
  s.seq = (s.seq || 0) + 1;
  d.bossShown = c;
  d.active.push({ id: s.seq, c, need: [...boss.symbols], f: RULES.flipDelaySec });
  d.toFlip = 0;
  d.idle = 0;
  closeCardTime(d);
  d.stats.cards.push({ c, at: d.stats.t });
  addLog(s, c < -1 ? `${boss.name} rises!` : `The boss appears: ${boss.name}!`);
  return true;
}

// Flips the top Dungeon card. The boss is revealed separately when all other cards are resolved.
function flipOne(s) {
  const d = s.dungeon;
  if (!d.toFlip || !d.deck.length || d.deck[d.deck.length - 1] < 0) return false;
  openEntry(s, d.deck.pop());
  const ambush = d.active.find((e) => e.flips > 0);
  if (ambush) ambush.flips--;
  d.toFlip--;
  d.idle = 0;
  closeCardTime(d);
  d.stats.cards.push({ c: d.active[d.active.length - 1].c, at: d.stats.t });
  return true;
}

function closeCardTime(d) {
  const last = d.stats.cards[d.stats.cards.length - 1];
  if (last && last.sec == null) last.sec = Math.round((d.stats.t - last.at) * 10) / 10;
}

// Removes an open card without resolving it (defeated, or an Event that was cancelled).
function removeEntry(s, idx, ctx, how) {
  const d = s.dungeon;
  const [e] = d.active.splice(idx, 1);
  const card = entryCard(s, e);
  if (e.c < 0) ctx.event('bossDestroy', { e, k: idx, image: card.image, name: card.name });
  else if (card.type !== 'event') ctx.event('shatter', { e, k: idx });
  // A cancelled Event that already applied lets its players off the discards they still owed for it.
  else for (const id of e.wait || []) if (s.players[id]) Object.assign(s.players[id], { owe: 0, oweSym: null, oweAfter: 0 });
  if (e.c < 0 && -e.c < BOSS_LIST[d.boss].phases.length) {
    d.bossPhase = -e.c;
    d.deck.unshift(-1 - d.bossPhase);
    addLog(s, `${card.name} is defeated… but something stirs!`);
    revealBoss(s);
    return;
  }
  if (e.c < 0) return bossDefeated(s, ctx, how);
  d.cleared++;
  addLog(s, `${card.type === 'event' ? 'Cancelled' : 'Defeated'} ${card.name}${how ? ` (${how})` : ''}`);
  if (!d.active.length && !revealBoss(s)) d.toFlip = Math.max(d.toFlip, 1);
}

function bossDefeated(s, ctx, how) {
  const boss = bossCard(s.dungeon.boss, -1 - (s.dungeon.bossPhase || 0));
  closeCardTime(s.dungeon);
  addLog(s, `${boss.name} defeated${how ? ` (${how})` : ''}!`);
  s.bossIndex++;
  if (s.bossIndex >= BOSS_LIST.length) {
    s.phase = 'won';
    s.result = `${boss.name} is defeated. You conquered every dungeon!`;
  } else {
    s.phase = 'victory';
    s.result = `${boss.name} is defeated with ${Math.ceil(s.dungeon.timeLeft)}s to spare!`;
  }
  ctx.event('result', { win: true });
}

function lose(s, ctx, reason) {
  if (s.dungeon) closeCardTime(s.dungeon);
  s.phase = 'defeat';
  s.result = reason;
  addLog(s, reason);
  ctx.event('result', { win: false });
}

function findDoor(s, types) {
  const list = s.dungeon.active;
  const ok = (e, ts) => isLive(e) && ts.includes(entryCard(s, e).type);
  // Events resolve on a timer, so a card that can stop one targets it first.
  if (types.includes('event')) {
    const ev = list.findIndex((e) => ok(e, ['event']));
    if (ev >= 0) return ev;
  }
  return list.findIndex((e) => ok(e, types));
}

// Puts symbols on the first live open card that needs at least one of them.
function contribute(s, syms, ctx, who) {
  const d = s.dungeon;
  for (let k = 0; k < d.active.length; k++) {
    const e = d.active[k];
    if (!isLive(e) || entryCard(s, e).type === 'event' || !e.need.length) continue;
    let used = false;
    for (const sym of syms) {
      const j = e.need.indexOf(sym);
      if (j >= 0) e.need.splice(j, 1), (used = true);
    }
    if (used) {
      if (!e.need.length) removeEntry(s, k, ctx, who);
      return true;
    }
  }
  return false;
}

// Distinct resource types still missing on the live open cards.
function missingSyms(s) {
  const d = s.dungeon;
  if (!d) return [];
  const set = new Set();
  for (const e of d.active) if (isLive(e) && entryCard(s, e).type !== 'event') for (const sym of e.need || []) set.add(sym);
  return [...set];
}

// Would this effect do something useful right now? Mirrors applyEffect without changing anything.
// `spent` is how many cards the actor loses to use it (the played card, or an ability's cost).
function effectHelps(s, actorId, effect, spent) {
  const P = s.players;
  const ids = activeIds(s);
  const pool = effect.others || effect.type === 'othersDraw' ? ids.filter((id) => id !== actorId) : ids;
  const handOf = (id) => P[id].hand.length - (id === actorId ? spent : 0);
  const canDraw = (id) => P[id].draw.length > 0;
  switch (effect.type) {
    case 'symbols':
      return effect.symbols.some((sym) => missingSyms(s).includes(sym));
    case 'wild':
      return missingSyms(s).length > 0;
    case 'defeat':
      return findDoor(s, effect.doorTypes) >= 0;
    case 'cancelEvent':
      return findDoor(s, ['event']) >= 0;
    case 'heal':
    case 'allDrawFromDiscard':
    case 'targetsDrawFromDiscard':
      return pool.some((id) => P[id].discard.length > 0);
    case 'stopTime':
      return !!effect.allDraw && ids.some(canDraw);
    case 'targetsDraw':
    case 'othersDraw':
      return pool.some(canDraw);
    case 'selfDraw':
      return canDraw(actorId);
    case 'donation':
      return ids.length > 1 && ids.some((id) => handOf(id) > 0);
    case 'steal':
      return ids.some((id) => id !== actorId && P[id].hand.length > 0);
    default:
      return false;
  }
}

const cardHelps = (s, id, c) => (CARDS[c].kind === 'res' ? CARDS[c].symbols.some((sym) => missingSyms(s).includes(sym)) : effectHelps(s, id, CARDS[c].effect, 1));

// A player still has a move if they can draw, play a card that helps, or use their ability usefully.
function hasMove(s, id) {
  const p = s.players[id];
  if (p.draw.length) return true;
  if (p.salvage > 0 && p.discard.length) return true;
  if (p.hand.some((c) => cardHelps(s, id, c))) return true;
  return p.hand.length >= ABILITY_COST && effectHelps(s, id, HERO[p.hero].ability.effect, ABILITY_COST);
}

// Only judged while a challenge is fully revealed and waiting on the players (no flips, events or discards pending).
function partyStuck(s) {
  const d = s.dungeon;
  const ids = activeIds(s);
  if (d.toFlip > 0 || !d.active.length || !d.active.every(isLive)) return false;
  if (d.active.some((e) => e.t != null || e.wait)) return false;
  if (ids.some((id) => s.players[id].owe > 0)) return false;
  return ids.every((id) => !hasMove(s, id));
}

// Returns an error message, or null when the effect was applied.
function applyEffect(s, actorId, effect, payload, ctx, source) {
  const d = s.dungeon;
  const P = s.players;
  const ids = activeIds(s);
  const actor = P[actorId];
  const want = effect.targets || 0;
  const targets = want ? (Array.isArray(payload.targets) ? payload.targets.slice(0, want) : []) : [];
  if (want) {
    if (targets.length !== want || new Set(targets).size !== want || !targets.every((t) => ids.includes(t))) return 'Pick valid target players.';
    if (effect.others && targets.includes(actorId)) return 'You must pick another player.';
  }
  const T = targets.map((t) => P[t]);
  const by = `${actor.name}: ${source}`;
  switch (effect.type) {
    case 'defeat': {
      const idx = findDoor(s, effect.doorTypes);
      if (idx < 0) return `No open ${effect.doorTypes.map((t) => DOOR_TYPES[t].label).join('/')} card to defeat.`;
      const def = stat(s, actorId).def;
      const type = entryCard(s, d.active[idx]).type;
      def[type] = (def[type] || 0) + 1;
      removeEntry(s, idx, ctx, by);
      return null;
    }
    case 'cancelEvent': {
      const idx = findDoor(s, ['event']);
      if (idx < 0) return 'There is no Event to cancel.';
      removeEntry(s, idx, ctx, by);
      return null;
    }
    case 'heal':
      T[0].draw.push(...shuffle(T[0].discard));
      T[0].discard = [];
      break;
    case 'allDrawFromDiscard':
      ids.forEach((id) => grantSalvage(P[id], effect.count));
      break;
    case 'stopTime':
      d.paused = true;
      if (effect.allDraw) ids.forEach((id) => grantDraw(P[id], effect.allDraw));
      break;
    case 'targetsDraw':
      T.forEach((t) => grantDraw(t, effect.count));
      break;
    case 'othersDraw':
      ids.filter((id) => id !== actorId).forEach((id) => grantDraw(P[id], effect.count));
      break;
    case 'selfDraw':
      grantDraw(actor, effect.count);
      break;
    case 'targetsDrawFromDiscard':
      T.forEach((t) => grantSalvage(t, effect.count));
      break;
    case 'donation':
      T[1].hand.push(...T[0].hand);
      T[0].hand = [];
      break;
    case 'steal':
      actor.hand.push(...T[0].hand);
      T[0].hand = [];
      break;
    default:
      return 'That card has no effect here.';
  }
  addLog(s, `${by}${targets.length ? ` → ${T.map((t) => t.name).join(', ')}` : ''}`);
  return null;
}

// Applies an open Event's effect. The card stays on the table (blocking flips) until every affected player
// has drawn and discarded what it asks for; settleEvents then clears it.
function resolveEvent(s, idx, choice, ctx) {
  const d = s.dungeon;
  const P = s.players;
  const ids = activeIds(s);
  const e = d.active[idx];
  const card = DUNGEON[e.c];
  const ef = card.effect;
  delete e.t;
  e.wait = [];
  if (card.choose === 'player' && !ids.includes(choice)) choice = pick(ids);
  if (card.choose === 'resource' && !SYMS.includes(choice)) choice = pick(SYMS);
  const each = (fn) => ids.forEach((id) => fn(P[id], id));
  switch (ef.type) {
    case 'allDiscard':
      each((p) => oweDiscard(p, ef.count));
      e.wait = ids;
      break;
    case 'passHands': {
      const hands = ids.map((id) => P[id].hand);
      ids.forEach((id, i) => (P[id].hand = hands[(i - 1 + ids.length) % ids.length]));
      break;
    }
    case 'allDrawThenDiscard':
      each((p) => grantDrawThenDiscard(p, ef.count));
      e.wait = ids;
      break;
    case 'allDraw':
      each((p) => grantDraw(p, ef.count));
      e.wait = ids;
      break;
    case 'giveAllToTarget': {
      const all = ids.flatMap((id) => P[id].hand);
      each((p) => (p.hand = []));
      P[choice].hand = all;
      break;
    }
    case 'discardResource':
      each((p) => oweSymbolDiscard(p, choice));
      e.wait = ids;
      break;
    case 'allDiscardHand':
      each((p) => oweDiscard(p, p.hand.length));
      e.wait = ids;
      break;
    case 'targetDiscardHand':
      oweDiscard(P[choice], P[choice].hand.length);
      e.wait = [choice];
      break;
    case 'ambush':
      d.toFlip += ef.count;
      // Stays on the table until those cards have been flipped.
      e.flips = ef.count;
      break;
  }
  const chosen = card.choose === 'player' ? P[choice].name : card.choose === 'resource' ? RESOURCES[choice].name : '';
  addLog(s, `Event: ${card.name}${chosen ? ` → ${chosen}` : ''}`);
  if (ef.type === 'allDiscard') addLog(s, 'Everyone: pick the cards to discard.');
  if (ef.type === 'allDrawThenDiscard') addLog(s, 'Everyone: draw, then pick the cards to discard.');
  if (ef.type === 'allDraw') addLog(s, 'Everyone: click your Draw pile.');
  e.fresh = true;
  settleEvents(s);
  delete e.fresh;
}

// Still has a draw or discard to do (draws only count while the Draw pile has cards).
const pendingPlayer = (p) => p.owe > 0 || p.oweAfter > 0 || (p.bonus > 0 && p.draw.length > 0);

// Clears applied Events whose affected players have all finished drawing and discarding.
function settleEvents(s) {
  const d = s.dungeon;
  const ids = activeIds(s);
  for (let k = d.active.length - 1; k >= 0; k--) {
    const e = d.active[k];
    if (!e.wait) continue;
    if (!d.deck.some((c) => c >= 0)) e.flips = 0;
    e.wait = e.wait.filter((id) => ids.includes(id) && pendingPlayer(s.players[id]));
    if (e.wait.length || e.flips > 0) continue;
    d.active.splice(k, 1);
    d.cleared++;
    if (!e.fresh) addLog(s, `${DUNGEON[e.c].name} is resolved.`);
    if (!d.active.length && !revealBoss(s)) d.toFlip = Math.max(d.toFlip, 1);
  }
}

function dungeonPlayer(s, id) {
  const p = s.players[id];
  return s.phase === 'dungeon' && p && !p.spectator ? p : null;
}

function handIndex(p, i, c) {
  if (Number.isInteger(i) && p.hand[i] === c) return i;
  return p.hand.indexOf(c);
}

// ---------- Client-side drawing helpers ----------

const images = {};
function getImage(file) {
  if (!file || typeof Image === 'undefined') return null;
  let im = images[file];
  if (!im) {
    im = images[file] = new Image();
    im.src = new URL(ASSET_DIR + file, import.meta.url).href;
  }
  return im.complete && im.naturalWidth ? im : null;
}

const tintedImages = new Map();
function tintedImage(im, color) {
  const key = `${im.src}|${color}`;
  if (tintedImages.has(key)) return tintedImages.get(key);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 256 / Math.max(im.naturalWidth, im.naturalHeight));
  canvas.width = Math.max(1, Math.round(im.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(im.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
  if (tintedImages.size >= 128) tintedImages.delete(tintedImages.keys().next().value);
  tintedImages.set(key, canvas);
  return canvas;
}

const inRect = (p, x, y, w, h) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const act = (name, payload = {}) => ({ name, payload });

function rrect(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}

function box(g, x, y, w, h, r, fill, stroke, lw = 2) {
  rrect(g, x, y, w, h, r);
  if (fill) (g.fillStyle = fill), g.fill();
  if (stroke) (g.strokeStyle = stroke), (g.lineWidth = lw), g.stroke();
}

// Soft drop shadow under every card and mat; drawn first so the card covers the dark shape.
function cardShadow(g, x, y, w, h, r = 8) {
  const blur = clamp(Math.min(w, h) * 0.12, 4, 16);
  g.save();
  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = blur;
  g.shadowOffsetX = blur * 0.25;
  g.shadowOffsetY = blur * 0.45;
  box(g, x + 1, y + 1, w - 2, h - 2, r, '#000');
  g.restore();
}

const DEFAULT_FONT = 'system-ui, -apple-system, Segoe UI, sans-serif';

function font(g, size, weight = 600, italic = false) {
  g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${DEFAULT_FONT}`;
}

function text(g, s, x, y, size = 14, color = '#eee', align = 'left', weight = 600, maxW) {
  font(g, size, weight);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  if (maxW) g.fillText(s, x, y, maxW);
  else g.fillText(s, x, y);
}

function wrapLines(g, s, maxW) {
  const lines = [];
  let line = '';
  for (const word of String(s).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > maxW) lines.push(line), (line = word);
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function wrapText(g, s, x, y, maxW, size = 14, color = '#eee', align = 'center', weight = 500) {
  font(g, size, weight);
  const lines = wrapLines(g, s, maxW);
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  const lh = size * 1.25;
  lines.forEach((l, i) => g.fillText(l, x, y + i * lh));
  return lines.length * lh;
}

function fittedTextSize(g, s, maxW, maxH, size, weight = 500, lineHeight = 1.25) {
  while (size > 5) {
    font(g, size, weight);
    if (wrapLines(g, s.replace(/\*\*/g, ''), maxW).length * size * lineHeight <= maxH) break;
    size -= 0.5;
  }
  return size;
}

function image(g, file, x, y, w, h, fallback = '#333', label = '') {
  const im = getImage(file);
  if (im) return g.drawImage(im, x, y, w, h);
  box(g, x, y, w, h, 8, fallback);
  if (label) text(g, label, x + w / 2, y + h / 2, 14, '#fff', 'center', 700);
}

function cardBack(g, color, x, y, w, h) {
  drawCardBack(g, CARD_BACKS[color], x, y, w, h, activeCardLayouts[CARD_BACKS[color].key] || {});
}

function hit(L, x, y, w, h, onClick, extra = {}) {
  L.hits.push({ x, y, w, h, onClick, ...extra });
}

function topHit(L, p) {
  for (let i = (L.hits?.length ?? 0) - 1; i >= 0; i--) {
    const h = L.hits[i];
    if (h.test ? h.test(p) : inRect(p, h.x, h.y, h.w, h.h)) return h;
  }
  return null;
}

function button(g, view, x, y, w, h, label, onClick, { enabled = true, color = '#3565c9', size = 15 } = {}) {
  box(g, x, y, w, h, 8, enabled ? color : '#3a3d45', 'rgba(255,255,255,.25)', 1);
  if (enabled && inRect(view.pointer, x, y, w, h)) box(g, x, y, w, h, 8, 'rgba(255,255,255,.15)');
  text(g, label, x + w / 2, y + h / 2 + 1, size, enabled ? '#fff' : '#8a8f99', 'center', 700);
  if (enabled) hit(view.local, x, y, w, h, onClick);
}

// Blocks clicks on anything drawn before a modal.
function blocker(g, L, alpha = 0.55) {
  g.fillStyle = `rgba(0,0,0,${alpha})`;
  g.fillRect(0, 0, W, H);
  hit(L, 0, 0, W, H, () => null);
}

function drawSymbol(g, code, cx, cy, r, done = false, cardStyle = false, color, unframed = false) {
  const res = RESOURCES[code];
  const im = getImage(`icons/resources/circles/${code}.png`);
  g.save();
  if (unframed && im) {
    g.drawImage(color ? tintedImage(im, color) : im, cx - r, cy - r, r * 2, r * 2);
  } else {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    let ir = r;
    if (cardStyle) {
      g.fillStyle = '#24150c';
      g.fill();
      g.beginPath();
      g.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
      g.fillStyle = '#fbefd0';
      g.fill();
      ir = r * 0.76;
    } else if (!unframed) {
      g.fillStyle = '#fff';
      g.fill();
      ir = r * 0.86;
    }
    g.beginPath();
    g.arc(cx, cy, ir, 0, Math.PI * 2);
    g.fillStyle = color || res.color;
    g.fill();
    if (im) {
      g.clip();
      g.drawImage(color ? tintedImage(im, color) : im, cx - ir, cy - ir, ir * 2, ir * 2);
    } else text(g, res.name[0], cx, cy + 1, ir * 1.1, '#fff', 'center', 900);
  }
  g.restore();
  if (done) {
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0,0,0,.6)';
    g.fill();
    text(g, '✓', cx, cy + 1, r * 1.3, '#7dff8f', 'center', 900);
  }
}

// Marks which of a card's symbols are already covered, given the symbols still needed.
function doneFlags(all, need) {
  const left = {};
  const total = {};
  const seen = {};
  for (const s of need) left[s] = (left[s] || 0) + 1;
  for (const s of all) total[s] = (total[s] || 0) + 1;
  return all.map((s) => (seen[s] = (seen[s] || 0) + 1) <= total[s] - (left[s] || 0));
}

// Word wrap where `**phrase**` is drawn bold (event text, hero ability line).
function richWrap(g, s, cx, y, maxW, size, color, align = 'center') {
  const words = [];
  String(s).split('**').forEach((part, i) => part.split(/\s+/).filter(Boolean).forEach((t) => words.push({ t, b: i % 2 === 1 })));
  const width = (wd) => (font(g, size, wd.b ? 800 : 500), g.measureText(wd.t).width);
  font(g, size, 500);
  const space = g.measureText(' ').width;
  const lines = [[]];
  let lw = 0;
  for (const wd of words) {
    const ww = width(wd);
    if (lines.at(-1).length && lw + space + ww > maxW) lines.push([]), (lw = 0);
    lw += (lines.at(-1).length ? space : 0) + ww;
    lines.at(-1).push({ ...wd, w: ww });
  }
  const lh = size * 1.3;
  g.fillStyle = color;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    let x = align === 'left' ? cx : cx - (ln.reduce((a, wd) => a + wd.w, 0) + space * (ln.length - 1)) / 2;
    for (const wd of ln) font(g, size, wd.b ? 800 : 500), g.fillText(wd.t, x, y + i * lh), (x += wd.w + space);
  });
  return lines.length * lh;
}

function drawDungeonCard(g, card, entry, x, y, w, h, draft) {
  const k = w / CARD.w;
  const layout = card.type === 'boss' ? (draft || activeCardLayouts[card.key] || {})
    : draft || (entry?.background ? { background: entry.background } : {});
  const background = backgroundComponent(card, layout);
  if (card.type === 'boss') {
    if (background) drawBackgroundSurface(g, background, layout, x, y, w, h);
    box(g, x + 2 * k, y + 2 * k, w - 4 * k, h - 4 * k, 8 * k, null, '#dc3e36', 5 * k);
    drawDungeonSymbols(g, card, entry, x, w, y + h - 12 * k, k);
    return;
  }
  cardShadow(g, x, y, w, h, 8 * k);
  drawBackgroundSurface(g, background, layout, x, y, w, h);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  rrect(g, 0, 0, CARD.w, CARD.h, 8);
  g.clip();
  g.fillStyle = '#e9dcb6';
  g.beginPath();
  g.moveTo(6, 12); g.lineTo(16, 12); g.lineTo(16, 7); g.lineTo(84, 7);
  g.lineTo(84, 12); g.lineTo(94, 12); g.lineTo(88, 20); g.lineTo(94, 27);
  g.lineTo(6, 27); g.lineTo(12, 20); g.closePath(); g.fill();
  const titleSize = fittedTextSize(g, card.name.toUpperCase(), 70, 18, 8, 800);
  const titleLines = wrapLines(g, card.name.toUpperCase(), 70);
  wrapText(g, card.name.toUpperCase(), 50, 17 - (titleLines.length - 1) * titleSize * 0.625,
    70, titleSize, '#39212b', 'center', 800);
  if (card.type === 'event') {
    g.fillStyle = '#fff';
    g.fillRect(0, 132, 100, 68);
    const bodySize = fittedTextSize(g, card.text, 84, entry?.t != null ? 32 : 40, 10, 800, 1.3);
    richWrap(g, card.text, 50, entry?.t != null ? 148 : 145, 84, bodySize, '#1d1d1d');
    if (entry?.t != null) {
      text(g, `Choose in ${Math.max(0, Math.ceil(entry.t))}s`, 50, 138, 7, '#1d1d1d', 'center', 800);
    }
  } else {
    drawDungeonSymbols(g, card, entry, 0, 100, 181, 1);
  }
  if (card.type !== 'event') {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(13, 184); g.lineTo(89, 182); g.lineTo(85, 197); g.lineTo(10, 198); g.closePath(); g.fill();
  }
  const icons = { monster: 'wolf-black', person: 'person-black', obstacle: 'mountain-black' };
  const icon = icons[card.type] && getImage(`cards/actions/symbols/${icons[card.type]}.png`);
  if (icon) g.drawImage(icon, 14, 183, 12, 12);
  text(g, `${card.type === 'event' ? '★ ' : card.type === 'miniboss' ? '✦ ' : ''}${DOOR_TYPES[card.type].label.toUpperCase()}`,
    card.type === 'event' ? 50 : 56, 191, 8, '#39212b', 'center', 800, card.type === 'event' ? 80 : 65);
  g.restore();
}

function drawDungeonSymbols(g, card, entry, x, w, sy, k) {
  const syms = card.symbols;
  const flags = entry ? doneFlags(syms, entry.need) : syms.map(() => false);
  const perRow = 3;
  const r = 13 * k;
  const gap = 3 * k;
  const rows = Math.ceil(syms.length / perRow);
  syms.forEach((sym, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, syms.length - row * perRow);
    const col = i % perRow;
    const rowW = inRow * (2 * r + gap) - gap;
    const cy = sy - 6 * k - r - (rows - 1 - row) * (2 * r + gap);
    drawSymbol(g, sym, x + (w - rowW) / 2 + r + col * (2 * r + gap), cy, r, flags[i], true);
  });
}

let activeCardLayouts = latestLayouts(cardLayoutHistory);

function playerCardBorderColor(card) {
  return card.kind === 'res' && card.symbols.length === 1 && card.symbols[0] === 'blue'
    ? '#276e9f' : COLORS[card.color].hex;
}

function backgroundComponent(card, layout) {
  const background = layout.background;
  const file = background?.file || (card.kind === 'back' ? COLORS[card.color].back : card.kind === 'dungeonBack' ? card.file : null);
  if (!file || background?.hidden) return null;
  const im = getImage(file);
  const ratio = im ? im.naturalWidth / im.naturalHeight : CARD.w / CARD.h;
  const w = Math.max(CARD.w, CARD.h * ratio);
  return { id: 'background', kind: 'background', file, x: 50, y: 100, w, h: w / ratio, angle: 0 };
}

function playerCardComponents(card, layout = {}) {
  const background = backgroundComponent(card, layout);
  const corners = [];
  const symbols = [];
  const makeCorner = (id, code = 'blue') => {
    const corner = getImage(`cards/resources/corners/${code}.png`);
    const ch = corner ? 84 * corner.naturalHeight / corner.naturalWidth : 84;
    return id === 'corner0'
      ? { id, kind: 'corner', code, x: 45, y: 3 + ch / 2, w: 84, h: ch, angle: 0 }
      : { id, kind: 'corner', code, x: 55, y: 197 - ch / 2, w: 84, h: ch, angle: Math.PI };
  };
  const makeImage = (id, code, source) => {
    const symbol = getImage(`cards/${source === 'action' ? 'actions' : 'resources'}/symbols/${code}.png`);
    const ratio = symbol ? symbol.naturalWidth / symbol.naturalHeight : 1;
    const sw = Math.min(62, 76 * ratio);
    return { id, kind: 'image', code, source, x: 50, y: 100, w: sw, h: sw / ratio, angle: 0 };
  };
  const blueResource = card.kind === 'res' && card.symbols.length === 1 && card.symbols[0] === 'blue';
  if (blueResource) {
    corners.push(
      makeCorner('corner0', layout.corner0?.kind === 'corner' ? layout.corner0.code : 'blue'),
      makeCorner('corner1', layout.corner1?.kind === 'corner' ? layout.corner1.code : 'blue')
    );
    symbols.push(makeImage('symbol0', 'blue'));
  } else if (card.kind === 'res') {
    const single = card.symbols.length === 1;
    card.symbols.forEach((code, i) => symbols.push({
      id: `symbol${i}`, kind: 'circle', code, x: 50, y: single ? 100 : i ? 144 : 72,
      w: single ? 67.6 : 52, h: single ? 67.6 : 52, angle: 0,
    }));
  } else if (card.kind === 'action' && card.effect.type === 'symbols') {
    const perRow = 4;
    card.effect.symbols.forEach((code, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, card.effect.symbols.length - row * perRow);
      const rowW = inRow * 21 - 5;
      symbols.push({ id: `symbol${i}`, kind: 'circle', code, x: 6 + (88 - rowW) / 2 + 8 + (i % perRow) * 21,
        y: 163 + row * 21, w: 16, h: 16, angle: 0 });
    });
  }
  if (card.kind === 'action') {
    const bodyHeight = 200 - 62 - (card.effect.type === 'symbols' ? 50 : 12);
    symbols.push(
      { id: 'title', kind: 'text', text: card.name, bold: true, fontSize: 12, fit: true, x: 50, y: 30.5,
        w: layout.title?.width ?? 84, h: layout.title?.height ?? 35, angle: 0 },
      { id: 'body', kind: 'text', text: card.text, bold: false, fontSize: 10, fit: true, x: 50, y: 62 + bodyHeight / 2,
        w: layout.body?.width ?? 84, h: layout.body?.height ?? bodyHeight, angle: 0 }
    );
  }
  for (const [id, t] of Object.entries(layout)) {
    if (t.kind === 'corner' && !corners.some((c) => c.id === id)) corners.push(makeCorner(id, t.code));
    if ((t.kind === 'image' || t.kind === 'circle') && !symbols.some((c) => c.id === id)) {
      const component = t.kind === 'image' ? makeImage(id, t.code, t.source)
        : { id, kind: 'circle', code: t.code, x: 50, y: 100, w: 52, h: 52, angle: 0 };
      if (t.mate) Object.assign(component, { y: t.mirrored ? 150 : 50, angle: t.mirrored ? Math.PI : 0, paired: true });
      symbols.push(component);
    }
    if (t.kind === 'text' && !symbols.some((component) => component.id === id)) {
      symbols.push({ id, kind: 'text', x: 50, y: 100, w: t.width, h: t.height, angle: 0 });
    }
  }
  const components = [...(background ? [background] : []), ...corners, ...symbols.filter((component) => component.kind !== 'text'),
    ...symbols.filter((component) => component.kind === 'text'),
    { id: 'border', kind: 'border', x: 50, y: 100, w: 100, h: 200, angle: 0 }]
    .filter((component) => !layout[component.id]?.hidden);
  const cardCodes = card.kind === 'res' && new Set(card.symbols).size === 2 ? card.symbols : undefined;
  const palette = resourceCornerPalette(components, layout, cardCodes);
  if (palette) {
    if (layout.corner0?.reverseResourceColors) palette.reverse();
    for (const [i, id] of ['corner0', 'corner1'].entries()) {
      let component = components.find((item) => item.id === id);
      if (!component) {
        component = makeCorner(id, layout[id]?.kind === 'corner' ? layout[id].code : 'blue');
        components.splice((background ? 1 : 0) + i, 0, component);
      }
      component.cornerColor = palette[i].color;
      component.resourceCornerCode = palette[i].code;
    }
  }
  return components;
}

function componentTransform(layout, component) {
  return layout?.[component.id] || { x: 0, y: 0, scale: 1, rotation: 0 };
}

function inlineTextRuns(value) {
  const markers = { '**': 'bold', '__': 'underline', '##': 'italic', '~~': 'strike' };
  const matches = [...value.matchAll(/\*\*|__|##|~~/g)];
  const paired = new Set();
  const stack = [];
  matches.forEach((match, index) => {
    if (stack.length && matches[stack.at(-1)][0] === match[0]) {
      paired.add(stack.pop());
      paired.add(index);
    } else stack.push(index);
  });
  const runs = [];
  const style = { bold: false, underline: false, italic: false, strike: false };
  const add = (text) => { if (text) runs.push({ text, ...style }); };
  let position = 0;
  matches.forEach((match, index) => {
    add(value.slice(position, match.index));
    if (paired.has(index)) style[markers[match[0]]] = !style[markers[match[0]]];
    else add(match[0]);
    position = match.index + 2;
  });
  add(value.slice(position));
  return runs;
}

const inlineTextLayouts = new WeakMap();

function layoutInlineText(g, value, maxWidth, size, baseBold) {
  let cache = inlineTextLayouts.get(g);
  if (!cache) { cache = new Map(); inlineTextLayouts.set(g, cache); }
  const key = JSON.stringify([value, maxWidth, size, baseBold]);
  if (cache.has(key)) return cache.get(key);
  const lines = [{ runs: [], width: 0 }];
  const setFont = (run) => font(g, size, baseBold || run.bold ? 800 : 500, run.italic);
  const widthOf = (run) => { setFont(run); return g.measureText(run.text).width; };
  const append = (run, width) => {
    const line = lines.at(-1);
    line.runs.push({ ...run, width });
    line.width += width;
  };
  let word = [];
  let space = null;
  const flushWord = () => {
    if (!word.length) return;
    const widths = word.map(widthOf);
    const wordWidth = widths.reduce((sum, width) => sum + width, 0);
    let line = lines.at(-1);
    const spaceWidth = space && line.runs.length ? widthOf(space) : 0;
    if (line.runs.length && line.width + spaceWidth + wordWidth > maxWidth) {
      lines.push({ runs: [], width: 0 });
      line = lines.at(-1);
    } else if (spaceWidth) append(space, spaceWidth);
    if (wordWidth <= maxWidth) {
      word.forEach((run, i) => append(run, widths[i]));
    } else {
      for (const run of word) {
        for (const character of Array.from(run.text)) {
          const part = { ...run, text: character };
          const width = widthOf(part);
          line = lines.at(-1);
          if (line.runs.length && line.width + width > maxWidth) lines.push({ runs: [], width: 0 });
          append(part, width);
        }
      }
    }
    word = [];
    space = null;
  };
  for (const run of inlineTextRuns(value)) {
    for (const token of run.text.match(/\r?\n|[^\S\r\n]+|[^\s]+/g) || []) {
      if (token === '\n' || token === '\r\n') {
        flushWord();
        lines.push({ runs: [], width: 0 });
        space = null;
      } else if (/^\s+$/.test(token)) {
        flushWord();
        space = { ...run, text: ' ' };
      } else word.push({ ...run, text: token });
    }
  }
  flushWord();
  if (cache.size >= 512) cache.delete(cache.keys().next().value);
  cache.set(key, lines);
  return lines;
}

function drawInlineText(g, value, component, transform) {
  const baseBold = transform.bold ?? component.bold ?? false;
  let size = transform.fontSize ?? component.fontSize ?? 10;
  let lines = layoutInlineText(g, value, component.w, size, baseBold);
  if (component.fit && transform.fontSize === undefined) {
    while (size > 5 && lines.length * size * 1.25 > component.h) {
      size -= 0.5;
      lines = layoutInlineText(g, value, component.w, size, baseBold);
    }
  }
  g.fillStyle = transform.color || '#1d1d1d';
  g.strokeStyle = g.fillStyle;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  lines.forEach((line, i) => {
    let x = -line.width / 2;
    const y = -component.h / 2 + i * size * 1.25;
    for (const run of line.runs) {
      font(g, size, baseBold || run.bold ? 800 : 500, run.italic);
      g.fillText(run.text, x, y);
      if (run.underline || run.strike) {
        g.lineWidth = Math.max(0.5, size / 16);
        g.beginPath();
        if (run.underline) { g.moveTo(x, y + size); g.lineTo(x + run.width, y + size); }
        if (run.strike) { g.moveTo(x, y + size * 0.55); g.lineTo(x + run.width, y + size * 0.55); }
        g.stroke();
      }
      x += run.width;
    }
  });
}

function drawPlayerComponent(g, component, layout, color) {
  const t = componentTransform(layout, component);
  g.save();
  g.translate(component.x + t.x, component.y + t.y);
  g.rotate(component.angle + t.rotation);
  g.scale(t.scale, t.scale);
  if (component.kind === 'border') {
    box(g, -47.5, -97.5, 95, 195, t.roundness ?? 8, null, t.color || color, 5);
  } else if (component.kind === 'background') {
    const im = getImage(component.file);
    if (im) g.drawImage(im, -component.w / 2, -component.h / 2, component.w, component.h);
  } else if (component.kind === 'circle') {
    drawSymbol(g, component.code, 0, 0, component.w / 2, false, false, t.color, true);
  } else if (component.kind === 'text') {
    g.beginPath();
    g.rect(-component.w / 2, -component.h / 2, component.w, component.h);
    g.clip();
    drawInlineText(g, t.text ?? component.text, component, t);
  } else {
    const file = component.kind === 'corner' ? `cards/resources/corners/${component.resourceCornerCode || component.code}.png`
      : `cards/${component.source === 'action' ? 'actions' : 'resources'}/symbols/${component.code}.png`;
    const im = getImage(file);
    const tint = component.resourceCornerCode
      ? (component.cornerColor.toLowerCase() === RESOURCES[component.resourceCornerCode].color.toLowerCase() ? null : component.cornerColor)
      : t.color;
    if (im) g.drawImage(tint ? tintedImage(im, tint) : im, -component.w / 2, -component.h / 2, component.w, component.h);
    else if (component.kind === 'image' && component.source !== 'action') drawSymbol(g, component.code, 0, 0, 33.8, false, false, t.color);
  }
  g.restore();
}

function drawBackgroundSurface(g, background, layout, x, y, w, h) {
  g.save();
  g.translate(x, y);
  g.scale(w / CARD.w, h / CARD.h);
  rrect(g, 0, 0, CARD.w, CARD.h, 8);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, CARD.w, CARD.h);
  if (background) drawPlayerComponent(g, background, layout);
  g.restore();
}

function drawCardBack(g, card, x, y, w, h, layout) {
  g.save();
  g.translate(x, y);
  g.scale(w / CARD.w, w / CARD.w);
  rrect(g, 0, 0, CARD.w, CARD.h, 8);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, CARD.w, CARD.h);
  for (const component of playerCardComponents(card, layout)) {
    drawPlayerComponent(g, component, layout, COLORS[card.color].hex);
  }
  g.restore();
}

function drawPlayerCard(g, card, x, y, w, h, draft) {
  if (card.kind === 'back') {
    cardShadow(g, x, y, w, h, 8 * w / CARD.w);
    drawCardBack(g, card, x, y, w, h, draft || activeCardLayouts[card.key] || {});
    return;
  }
  const k = w / CARD.w;
  const color = playerCardBorderColor(card);
  const layout = draft || activeCardLayouts[card.key] || {};
  const components = playerCardComponents(card, layout);
  cardShadow(g, x, y, w, h, 8 * k);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  rrect(g, 0, 0, CARD.w, CARD.h, 8);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, CARD.w, CARD.h);
  for (const component of components) {
    if (component.kind !== 'border' && component.kind !== 'text') drawPlayerComponent(g, component, layout, color);
  }
  for (const component of components) if (component.kind === 'text') drawPlayerComponent(g, component, layout, color);
  const border = components.find((component) => component.kind === 'border');
  if (border) drawPlayerComponent(g, border, layout, color);
  g.restore();
}

function drawHeroMat(g, hero, x, y, w, h) {
  cardShadow(g, x, y, w, h, 6);
  image(g, hero.image, x, y, w, h, COLORS[hero.color].hex, hero.name);
}

// Seats around the table: you are always at the bottom, the next player in turn order to your left.
function seatPositions(s, me) {
  const ids = activeIds(s);
  const at = ids.indexOf(me);
  const ring = at >= 0 ? [...ids.slice(at), ...ids.slice(0, at)] : [me, ...ids];
  const out = [];
  for (let r = 1; r < ring.length; r++) {
    const a = ((90 + (r * 360) / ring.length) * Math.PI) / 180;
    out.push({ id: ring[r], x: clamp(640 + 540 * Math.cos(a), 120, 1160), y: clamp(330 + 290 * Math.sin(a), 78, 455) });
  }
  return out;
}

// ---------- Client-side interaction (per-browser `local` state) ----------

function startTargeting(L, title, effect, finish) {
  L.mode = { kind: 'targets', title, count: effect.targets, others: !!effect.others, picked: [], finish };
  return null;
}

function canPick(mode, id, me) {
  return !(mode.others && id === me) && !mode.picked.includes(id);
}

function pickTarget(L, id) {
  const m = L.mode;
  m.picked.push(id);
  if (m.picked.length < m.count) return null;
  L.mode = null;
  return m.finish(m.picked);
}

function clickHandCard(s, L, me, i, c, button, keys) {
  const toggle = (max) => (L.sel = L.sel.includes(i) ? L.sel.filter((k) => k !== i) : [...L.sel, i].slice(-max));
  const picked = () => {
    const cards = [...L.sel].sort((a, b) => a - b);
    L.sel = [];
    return { cards, keys: cards.map((k) => me.hand[k]) };
  };
  // An Event asked for a discard: every click picks a card, and the discard is sent once enough are picked.
  if (me.owe > 0) {
    if (!oweMatches(me, c)) return null;
    toggle(me.owe);
    return L.sel.length < me.owe ? null : act('discard', picked());
  }
  if (button === 2 || keys.has('ShiftLeft') || keys.has('ShiftRight')) {
    toggle(ABILITY_COST);
    return L.sel.length === ABILITY_COST ? useAbility(L, me) : null;
  }
  return playCard(s, L, i, c);
}

// Plays a hand card, asking for a Wild's resource or an action's targets first when needed.
function playCard(s, L, i, c) {
  const card = CARDS[c];
  if (card.kind === 'action' && card.effect.type === 'wild') {
    // Only one resource type left to beat: the Wild becomes it without asking.
    const miss = missingSyms(s);
    if (miss.length === 1) return act('play', { i, c, wild: miss[0] });
    L.mode = { kind: 'wild', i, c };
    return null;
  }
  if (card.kind === 'action' && card.effect.targets) {
    return startTargeting(L, `${card.name}: ${card.text}`, card.effect, (targets) => act('play', { i, c, targets }));
  }
  return act('play', { i, c });
}

// Touch input acts when the finger lifts, so a multi-finger gesture can still cancel it.
// A short tap activates whatever is under the finger (piles, buttons, mats); hand cards also support swiping.
const TOUCH = { tapSlop: 24, swipe: 60 };
function touchAction(pointer, phase, L) {
  L.touchUI = true;
  if (phase === 'down') {
    const h = topHit(L, pointer);
    L.touch = h ? { h, card: h.card || null, x0: pointer.x, y0: pointer.y, x: pointer.x, y: pointer.y } : null;
    return null;
  }
  const t = L.touch;
  if (!t) return null;
  if (phase === 'move') {
    t.x = pointer.x;
    t.y = pointer.y;
    return null;
  }
  L.touch = null;
  if (phase !== 'up') return null;
  const dx = pointer.x - t.x0;
  const dy = pointer.y - t.y0;
  // Toward the table = upward, since your hand is at the bottom of the screen.
  if (t.h.swipe && -dy >= TOUCH.swipe && -dy > Math.abs(dx)) return t.h.swipe(pointer) ?? null;
  if (Math.hypot(dx, dy) > TOUCH.tapSlop) return null;
  if (t.h.tap) return t.h.tap() ?? null;
  return t.h.onClick ? t.h.onClick(0, new Set()) ?? null : null;
}

function useAbility(L, me) {
  const hero = HERO[me.hero];
  const cards = [...L.sel].sort((a, b) => a - b);
  const keys = cards.map((i) => me.hand[i]);
  const effect = hero.ability.effect;
  L.sel = [];
  if (effect.targets) return startTargeting(L, `${hero.ability.name}: ${hero.ability.text}`, effect, (targets) => act('ability', { cards, keys, targets }));
  return act('ability', { cards, keys });
}

// ---------- Card animations (each browser animates on its own clock) ----------

const ANIM_MS = RULES.animSec * 1000;
const THROW_MS = ANIM_MS;
const ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const lerp = (a, b, t) => a + (b - a) * t;
// Top of the dungeon row (boss mat and flipped Dungeon cards).
const ROW_Y = 220;
const DECK = { x: 523, y: ROW_Y + 18, w: CARD.w, h: CARD.h };
// Your hand arc: centre (x, y), arc radius R, card size, and half the widest spread of card centres.
const HAND = { x: 640, y: 625, R: 2600, w: CARD.w, h: CARD.h, half: 290 };

// Where a player's Draw and Discard piles sit on this screen (yours beside your hand; for others, cards are
// drawn from their hero icon and discarded onto the Discard section of their frame).
function pileSlots(L, id) {
  if (id === L.me) return { draw: { x: 200, y: HAND.y }, discard: { x: 1080, y: HAND.y }, scale: 1 };
  const f = seatFrame(L.seatPos?.[id] || { x: 640, y: 760 });
  return { draw: f.icon, discard: f.discard, scale: SEAT.cardScale };
}

// Another player's spot: hero portrait in the middle, hand size on the left, last discard on the right,
// and a divider with the player and hero names below. No box around it.
const SEAT = { w: 210, h: 150, iconR: 42, cardScale: 0.32 };
function seatFrame(seat) {
  const cx = seat.x;
  const cy = seat.y - 20;
  return {
    x: seat.x - SEAT.w / 2, y: cy - SEAT.iconR - 4,
    icon: { x: cx, y: cy },
    count: { x: cx - 76, y: cy - 22 },
    hand: { x: cx - 76, y: cy + 18 },
    discard: { x: cx + 76, y: cy - 20 },
    pile: { x: cx + 76, y: cy + 22 },
    line: cy + SEAT.iconR + 10,
  };
}

// A face-down stack; no count is shown. Thickness hints at how many cards are left.
function drawDrawStack(g, p, cx, cy, scale) {
  const w = CARD.w * scale;
  const h = CARD.h * scale;
  const n = p.draw.length;
  if (!n) {
    g.save();
    g.setLineDash([5, 4]);
    box(g, cx - w / 2, cy - h / 2, w, h, 6, 'rgba(0,0,0,.25)', 'rgba(255,255,255,.35)', 1.5);
    g.restore();
    return;
  }
  const col = CARDS[p.draw[n - 1]].color;
  const layers = Math.min(n, 5);
  for (let i = 0; i < layers; i++) {
    const o = (layers - 1 - i) * 0.9;
    if (!i) cardShadow(g, cx - w / 2 + o, cy - h / 2 + o, w, h, 6);
    box(g, cx - w / 2 + o - 0.5, cy - h / 2 + o - 0.5, w + 1, h + 1, 6, 'rgba(0,0,0,.45)');
    cardBack(g, col, cx - w / 2 + o, cy - h / 2 + o, w, h);
  }
}

// Each discarded card keeps a small fixed tilt (±2° at most) so the cards underneath peek out without being readable.
const discardTilt = (i) => ((((i * 37) % 9) - 4) / 2) * (Math.PI / 180);

function drawDiscardStack(g, p, cx, cy, scale) {
  const n = p.discard.length;
  if (!n) {
    const w = CARD.w * scale;
    const h = CARD.h * scale;
    g.save();
    g.setLineDash([5, 4]);
    box(g, cx - w / 2, cy - h / 2, w, h, 6, 'rgba(0,0,0,.25)', 'rgba(255,255,255,.35)', 1.5);
    g.restore();
    return;
  }
  for (let i = Math.max(0, n - 5); i < n; i++) drawCardAt(g, p.discard[i], cx, cy, discardTilt(i), scale);
}

// Records when this browser first saw each table/flipped card so animations start on arrival.
// Cards already on the table when you join are shown settled.
function trackSeen(L, d, now) {
  const boot = !L.seen;
  const prev = L.seen || {};
  const next = {};
  for (const p of d.pile) next[p.id] = prev[p.id] ?? (boot ? 0 : now);
  for (const e of d.active) next[e.id] = prev[e.id] ?? now - (RULES.flipDelaySec - (e.f || 0)) * 1000;
  L.seen = next;
}

// Where a player's hand is on this screen: yours at the bottom, others' on the hand icon of their frame.
function handAnchor(L, id) {
  if (id === L.me) return { x: HAND.x, y: HAND.y - 20 };
  const seat = L.seatPos?.[id];
  return seat ? seatFrame(seat).hand : { x: 640, y: 760 };
}

function drawCardAt(g, c, x, y, r, scale, alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  g.translate(x, y);
  g.rotate(r);
  g.scale(scale, scale);
  drawPlayerCard(g, CARDS[c], -CARD.w / 2, -CARD.h / 2, CARD.w, CARD.h);
  g.restore();
}

// The messy pile of played cards. Settled cards go under the Dungeon cards, flying ones over everything.
function drawPile(g, d, L, now, flying) {
  for (const p of d.pile) {
    const t = (now - (L.seen[p.id] ?? 0)) / THROW_MS;
    if (t >= 1) {
      if (!flying) drawCardAt(g, p.c, p.x, p.y, p.r, 0.72);
      continue;
    }
    if (!flying) continue;
    const from = p.by === L.me && L.lastPlay && now - L.lastPlay.at < 1500 ? L.lastPlay : handAnchor(L, p.by);
    const k = ease(t);
    drawCardAt(g, p.c, lerp(from.x, p.x, k), lerp(from.y, p.y, k) - Math.sin(Math.PI * k) * 70, p.r + (1 - k) * 5, 0.72 + (1 - k) * 0.35);
  }
}

function dungeonBack(c) {
  return c >= 0 && CHALLENGE_SET.has(c) ? DUNGEON_BACKS.challenge : DUNGEON_BACKS.door;
}

function drawDungeonBack(g, card, x, y, w, h, draft) {
  const layout = draft || activeCardLayouts[card.key] || {};
  drawBackgroundSurface(g, backgroundComponent(card, layout), layout, x, y, w, h);
  box(g, x + w * 0.025, y + w * 0.025, w * 0.95, h - w * 0.05, w * 0.08, null, card.border, w * 0.05);
}

// Dungeon cards fly to the table and turn over.
function drawFlipping(g, s, e, t, x, y, w, h) {
  const k = ease(t);
  const fw = lerp(DECK.w, w, k);
  const fh = lerp(DECK.h, h, k);
  g.save();
  const lift = Math.sin(Math.PI * k) * 30;
  g.translate(lerp(DECK.x, x, k) + fw / 2, lerp(DECK.y, y, k) + fh / 2 - lift);
  g.scale(Math.max(0.02, Math.abs(Math.cos(Math.PI * t))), 1);
  if (t < 0.5) {
    cardShadow(g, -fw / 2, -fh / 2, fw, fh, 8);
    drawDungeonBack(g, dungeonBack(e.c), -fw / 2, -fh / 2, fw, fh);
  } else drawDungeonCard(g, entryCard(s, e), e, -fw / 2, -fh / 2, fw, fh);
  g.restore();
}

// Highlights the Dungeon pile while a flip is due; after RULES.flipNagSec it shakes and glows harder.
function drawDeck(g, s, view) {
  const L = view.local;
  const d = s.dungeon;
  const now = view.now;
  const due = s.phase === 'dungeon' && d.toFlip > 0 && d.deck.some((c) => c >= 0);
  const nag = due && d.idle >= RULES.flipNagSec;
  const burst = nag ? Math.max(0, Math.sin(now / 180)) : 0;
  const x = DECK.x + Math.sin(now / 25) * 5 * burst;
  const y = DECK.y + Math.cos(now / 31) * 2 * burst;
  if (due) {
    const pulse = 0.5 + 0.5 * Math.sin(now / (nag ? 120 : 260));
    g.save();
    g.shadowColor = nag ? '#ff8c1a' : '#ffe066';
    g.shadowBlur = nag ? 30 + 25 * pulse : 12 + 10 * pulse;
    g.globalAlpha = nag ? 0.75 + 0.25 * pulse : 0.45 + 0.4 * pulse;
    box(g, x - 5, y - 5, DECK.w + 10, DECK.h + 10, 12, null, nag ? '#ff8c1a' : '#ffe066', nag ? 8 : 4);
    g.restore();
  }
  if (d.deck.length && d.deck[d.deck.length - 1] >= 0) {
    g.save();
    g.translate(x + DECK.w / 2, y + DECK.h / 2);
    g.rotate(Math.sin(now / 40) * 0.05 * burst);
    cardShadow(g, -DECK.w / 2, -DECK.h / 2, DECK.w, DECK.h, 8);
    const c = d.deck[d.deck.length - 1];
    drawDungeonBack(g, dungeonBack(c), -DECK.w / 2, -DECK.h / 2, DECK.w, DECK.h);
    g.restore();
  }
  if (!due) return;
  const label = d.toFlip > 1 ? `Flip ${d.toFlip} cards!` : nag ? 'Click to flip!' : 'Flip';
  font(g, nag ? 17 : 13, 800);
  const lw = g.measureText(label).width + 22;
  box(g, x + DECK.w / 2 - lw / 2, y + DECK.h - 34, lw, nag ? 28 : 22, 11, nag ? '#ff8c1a' : 'rgba(0,0,0,.8)');
  text(g, label, x + DECK.w / 2, y + DECK.h - (nag ? 20 : 23), nag ? 17 : 13, nag ? '#1a0d00' : '#ffe066', 'center', 800);
  if (dungeonPlayer(s, view.me) && !L.mode) hit(L, DECK.x - 6, DECK.y - 6, DECK.w + 12, DECK.h + 12, () => act('flip'));
}

// Floating effects broadcast by the host: "D'oh!", discards flying to the Discard pile, and draws.
function drawFx(g, s, view) {
  const L = view.local;
  const now = view.now;
  L.fx = (L.fx || []).filter((f) => now - f.at < 2500 && s.players[f.by]);
  for (const f of L.fx) {
    const t = now - f.at;
    const mine = f.by === L.me;
    const seat = handAnchor(L, f.by);
    if (f.type === 'doh') {
      if (t > ANIM_MS) continue;
      const pop = t < 160 ? lerp(0.4, 1.25, t / 160) : t < 280 ? lerp(1.25, 1, (t - 160) / 120) : 1;
      g.save();
      g.globalAlpha = clamp((ANIM_MS - t) / 250, 0, 1);
      g.translate(seat.x, (mine ? 610 : seat.y - 20) - ease(t / ANIM_MS) * 50);
      g.rotate(Math.sin(t / 70) * 0.12);
      g.scale(pop, pop);
      font(g, mine ? 54 : 40, 900);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 7;
      g.strokeStyle = '#2a0f00';
      g.strokeText("D'oh!", 0, 0);
      g.fillStyle = '#ffb02e';
      g.fillText("D'oh!", 0, 0);
      g.restore();
    } else if (f.type === 'discard') {
      const slot = pileSlots(L, f.by);
      const to = slot.discard;
      const base = s.players[f.by].discard.length - f.cards.length;
      f.cards.forEach((c, k) => {
        const p = (t - k * 90) / ANIM_MS;
        if (p < 0 || p >= 1) return;
        const from = (mine && f.from?.[k]) || { x: seat.x - 20 + k * 12, y: seat.y };
        const e = ease(p);
        drawCardAt(g, c, lerp(from.x, to.x, e), lerp(from.y, to.y, e) - Math.sin(Math.PI * e) * 60, lerp(0.5 - 0.15 * k, mine ? discardTilt(base + k) : 0, e), lerp(mine ? 1 : 0.5, slot.scale, e));
      });
    } else if (f.type === 'draw') {
      const hero = HERO[s.players[f.by].hero];
      if (!hero) continue;
      const slot = pileSlots(L, f.by);
      const from = f.from === 'discard' ? slot.discard : slot.draw;
      const to = mine ? { x: HAND.x, y: HAND.y } : seat;
      for (let k = 0; k < (f.n || 1); k++) {
        const p = (t - k * 90) / ANIM_MS;
        if (p < 0 || p >= 1) continue;
        const e = ease(p);
        const sc = lerp(slot.scale, mine ? 1 : 0.4, e);
        const w = CARD.w * sc;
        const h = CARD.h * sc;
        g.save();
        g.globalAlpha = p > 0.85 ? (1 - p) / 0.15 : 1;
        g.translate(lerp(from.x, to.x + (mine ? (k - (f.n - 1) / 2) * 40 : 0), e), lerp(from.y, to.y, e) - Math.sin(Math.PI * e) * 50);
        g.rotate((1 - e) * -0.6);
        cardShadow(g, -w / 2, -h / 2, w, h, 6);
        cardBack(g, hero.color, -w / 2, -h / 2, w, h);
        g.restore();
      }
    }
  }
}

// Discards still flying for a player, so the pile only shows them once they land.
function flyingDiscards(L, id, now) {
  let n = 0;
  for (const f of L.fx || []) if (f.type === 'discard' && f.by === id) f.cards.forEach((_, k) => (n += now - f.at - k * 90 < ANIM_MS ? 1 : 0));
  return n;
}

function drawPlayerPiles(g, s, L, id, now) {
  const p = s.players[id];
  const slot = pileSlots(L, id);
  drawDrawStack(g, p, slot.draw.x, slot.draw.y, slot.scale);
  const hide = flyingDiscards(L, id, now);
  drawDiscardStack(g, hide ? { discard: p.discard.slice(0, p.discard.length - hide) } : p, slot.discard.x, slot.discard.y, slot.scale);
}

// ---------- Rendering ----------

function drawSeat(g, s, view, seat) {
  const L = view.local;
  const p = s.players[seat.id];
  const hero = p.hero && HERO[p.hero];
  const f = seatFrame(seat);
  const targeting = L.mode?.kind === 'targets' && canPick(L.mode, seat.id, view.me);
  const serif = (size, weight = 400) => `${weight} ${size}px Georgia, 'Times New Roman', serif`;

  // Hero portrait (glows when you can target this player).
  if (hero) drawHeroIcon(g, hero, f.icon.x, f.icon.y, SEAT.iconR, targeting);
  else {
    g.beginPath();
    g.arc(f.icon.x, f.icon.y, SEAT.iconR, 0, Math.PI * 2);
    g.fillStyle = 'rgba(20,24,32,.8)';
    g.fill();
    g.lineWidth = targeting ? 5 : 3;
    g.strokeStyle = targeting ? '#ffe066' : '#555';
    g.stroke();
    text(g, '?', f.icon.x, f.icon.y + 2, 40, '#ffbf00', 'center', 900);
  }

  // Divider, player name (white) and hero name (hero color).
  g.save();
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(f.icon.x - 62, f.line);
  g.lineTo(f.icon.x + 62, f.line);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.85)';
  g.shadowBlur = 4;
  g.font = serif(17);
  g.fillStyle = '#fff';
  g.fillText(p.name, f.icon.x, f.line + 14, SEAT.w);
  g.font = serif(15, 700);
  g.fillStyle = hero ? COLORS[hero.color].hex : '#8a8f99';
  g.fillText(hero ? hero.name : 'No hero', f.icon.x, f.line + 32, SEAT.w);
  g.restore();

  // Hand size: the count above a fan of cards.
  g.save();
  g.font = serif(30, 700);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 5;
  g.strokeStyle = '#111';
  g.strokeText(String(p.hand.length), f.count.x, f.count.y);
  g.fillStyle = '#fff';
  g.fillText(String(p.hand.length), f.count.x, f.count.y);
  g.restore();
  drawMiniCards(g, f.hand.x, f.hand.y, HAND_FAN);

  // Discard: their last discarded card above a messy pile.
  drawMiniCards(g, f.pile.x, f.pile.y, DISCARD_HEAP);
  const cw = CARD.w * SEAT.cardScale;
  const ch = CARD.h * SEAT.cardScale;
  const shown = p.discard.length - flyingDiscards(L, seat.id, view.now);
  if (shown > 0) {
    cardShadow(g, f.discard.x - cw / 2, f.discard.y - ch / 2, cw, ch, 4);
    drawCardAt(g, p.discard[shown - 1], f.discard.x, f.discard.y, 0, SEAT.cardScale);
  } else {
    g.save();
    g.setLineDash([4, 3]);
    box(g, f.discard.x - cw / 2, f.discard.y - ch / 2, cw, ch, 5, 'rgba(0,0,0,.25)', 'rgba(255,255,255,.35)', 1.5);
    g.restore();
  }

  if (targeting) hit(L, f.x, f.y, SEAT.w, SEAT.h, () => pickTarget(L, seat.id));
  else {
    if (hero) hit(L, f.icon.x - SEAT.iconR, f.icon.y - SEAT.iconR, SEAT.iconR * 2, SEAT.iconR * 2, null, { preview: hero.image });
    if (shown > 0) hit(L, f.discard.x - cw / 2, f.discard.y - ch / 2, cw, ch, null, { previewCard: p.discard[shown - 1] });
  }
}

// Little solid cards with thick black outlines: [color, dx, dy, angle in degrees], drawn in order.
const HAND_FAN = [['blue', -12, 2, -24], ['purple', -6, 0, -12], ['green', 0, 0, 0], ['red', 7, 2, 12]];
const DISCARD_HEAP = [['purple', 10, -2, 20], ['red', -9, -4, -18], ['green', -4, 6, -8], ['yellow', 6, 2, 14]];
function drawMiniCards(g, cx, cy, cards) {
  const w = 20;
  const h = 28;
  for (const [color, dx, dy, deg] of cards) {
    g.save();
    g.translate(cx + dx, cy + dy);
    g.rotate((deg * Math.PI) / 180);
    rrect(g, -w / 2, -h / 2, w, h, 3);
    g.fillStyle = COLORS[color]?.hex || '#888';
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = '#111';
    g.stroke();
    g.restore();
  }
}

// Hero select layout: a text holder and a mats holder centered on screen, the player list on the right.
const HS = {
  text: { x: 280, y: 52, w: 720, h: 118 },
  mats: { x: 205, y: 180, w: 870, pad: 14 },
  list: { x: 1086, y: 52, w: 184 },
  mw: 240,
  mh: 160, // hero mats are 3:2
  off: { x: 14, y: 20 }, // how much of the bottom mat peeks out
  gap: 10,
  rowGap: 8,
  perRow: 3, // 3 stacks on the top row, the rest below
};
// My own hero stack during hero select, and where it passes through (the hand spot) after being picked.
const MY = { x: 170, y: 612, w: 240, h: 160, bx: 40, by: -26 };
const MY_HAND = { ...MY, x: 640 - MY.w / 2 };
const EXTRA = { x: 520, y: 642, w: 64.5, h: 129, step: 93, stagger: 110, lift: 14 };

function holder(g, r) {
  box(g, r.x, r.y, r.w, r.h, 14, 'rgba(10,14,20,.55)', 'rgba(255,224,102,.25)', 1.5);
}

// Detects heroes taken from the center since the last frame and starts their slide animation.
function trackHeroPicks(L, s, ids, me, now) {
  const seen = L.heroSeen;
  const slots = L.matSlots || {};
  L.heroSeen = {};
  for (const id of ids) {
    const h = s.players[id].hero;
    L.heroSeen[id] = h;
    if (!seen || !h || seen[id] === h) continue;
    const color = HERO[h].color;
    const from = slots[color];
    // Only stacks that were on the table slide (a trade or a same-color swap does not).
    if (!from || (seen[id] && HERO[seen[id]]?.color === color)) continue;
    if (id === me) L.myPick = { at: now, from };
    else (L.flyHeroes = L.flyHeroes || []).push({ id, hero: h, at: now, from });
  }
}

function drawStackAt(g, hero, r) {
  const other = HEROES.find((h) => h.color === hero.color && h.id !== hero.id);
  if (other) drawHeroMat(g, other, r.x + r.bx, r.y + r.by, r.w, r.h);
  drawHeroMat(g, hero, r.x, r.y, r.w, r.h);
}

const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const mixRect = (a, b, k) => Object.fromEntries(['x', 'y', 'w', 'h', 'bx', 'by'].map((key) => [key, lerp(a[key], b[key], k)]));

// My picked stack: center -> my hand spot -> left side. Returns null once it has settled.
function myPickPose(L, now) {
  const P = L.myPick;
  if (!P) return null;
  const t = now - P.at;
  if (t >= 2 * ANIM_MS) return null;
  return t < ANIM_MS ? mixRect(P.from, MY_HAND, easeInOut(t / ANIM_MS)) : mixRect(MY_HAND, MY, easeInOut((t - ANIM_MS) / ANIM_MS));
}

function decksStartAt(L) {
  return L.myPick ? L.myPick.at + 2 * ANIM_MS : -Infinity;
}

function decksSettled(L, now) {
  return now >= decksStartAt(L) + (COLOR_KEYS.length - 1) * EXTRA.stagger + ANIM_MS;
}

// Amber "?" until a hero is picked, then a hero-colored circle (a gradient to the extra deck's color when
// the player also picked one); darkened with a green check when Ready.
function drawPickIcon(g, p, cx, cy, r, pending, extra) {
  const hero = !pending && p.hero && HERO[p.hero];
  if (!hero) return text(g, '?', cx, cy + 1, r * 1.7, '#ffbf00', 'center', 900);
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  if (extra && COLORS[extra]) {
    const grad = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grad.addColorStop(0, COLORS[hero.color].hex);
    grad.addColorStop(1, COLORS[extra].hex);
    g.fillStyle = grad;
  } else g.fillStyle = COLORS[hero.color].hex;
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = '#000';
  g.stroke();
  if (!p.ready) return;
  g.beginPath();
  g.arc(cx, cy, r - 1, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,.55)';
  g.fill();
  text(g, '✓', cx, cy + 1, r * 1.5, '#3ddc68', 'center', 900);
}

function drawPlayerList(g, s, view, ids) {
  const L = view.local;
  const P = s.players;
  const r = HS.list;
  const rowH = 44;
  const h = 40 + ids.length * rowH;
  holder(g, { ...r, h });
  text(g, 'Players', r.x + r.w / 2, r.y + 20, 15, '#ffd76a', 'center', 800);
  const canTrade = canChooseHero(s, view.me);
  L.listPos = {};
  ids.forEach((id, i) => {
    const p = P[id];
    const y = r.y + 40 + i * rowH + rowH / 2;
    const cx = r.x + 24;
    L.listPos[id] = { x: cx, y };
    const flying = (L.flyHeroes || []).some((f) => f.id === id && view.now - f.at < ANIM_MS);
    drawPickIcon(g, p, cx, y, 13, flying, needsExtraDeck(s) && p.extra);
    const hero = p.hero && HERO[p.hero];
    const status = inTrade(s, id) ? 'Trading…' : p.ready ? 'Ready' : hero && !flying ? hero.name : 'Picking a hero…';
    text(g, id === view.me ? `${p.name} (you)` : p.name, cx + 22, y - 8, 13, '#fff', 'left', 700, r.w - 56);
    text(g, status, cx + 22, y + 9, 11, p.ready ? '#7dff8f' : hero ? COLORS[hero.color].hex : '#c9ccd4', 'left', 600, r.w - 56);
    if (!hero) return;
    const tradable = canTrade && id !== view.me;
    if (tradable && inRect(view.pointer, r.x + 4, y - rowH / 2, r.w - 8, rowH)) box(g, r.x + 4, y - rowH / 2 + 2, r.w - 8, rowH - 4, 8, null, '#ffe066', 2);
    hit(L, r.x + 4, y - rowH / 2, r.w - 8, rowH, tradable ? () => act('heroClick', { hero: hero.id }) : null, { preview: hero.image });
  });
}

function drawHeroSelect(g, s, view) {
  const L = view.local;
  const me = s.players[view.me];
  const boss = BOSS_LIST[s.bossIndex];
  const P = s.players;
  const ids = activeIds(s);
  trackHeroPicks(L, s, ids, view.me, view.now);

  const T = HS.text;
  holder(g, T);
  text(g, `Dungeon ${s.bossIndex + 1} of ${BOSS_LIST.length}: ${boss.name}`, 640, T.y + 20, 20, '#ffd76a', 'center', 800);
  wrapText(g, me?.swap === 'locked' ? 'Heroes are locked until a dungeon is completed. Press Ready to try again!' : PROMPTS.selectHero, 640, T.y + 44, T.w - 40, 15, '#e8e8e8');
  const waiting = ids.filter((id) => !P[id].ready).map((id) => P[id].name);
  const status = ids.length < RULES.minPlayers ? `Waiting for at least ${RULES.minPlayers} players…` : waiting.length ? `Waiting for: ${waiting.join(', ')}` : 'Starting…';
  text(g, status, 640, T.y + 86, 14, '#c9ccd4', 'center', 600, T.w - 30);
  const t = s.trade;
  if (t && t.from !== view.me && t.to !== view.me) text(g, `${P[t.from].name} offered ${P[t.to].name} a hero trade…`, 640, T.y + 104, 13, '#c9ccd4', 'center');
  else if (needsExtraDeck(s)) text(g, `With ${ids.length} player${ids.length > 1 ? 's' : ''}, everyone also picks an extra colored deck.`, 640, T.y + 104, 13, '#ffd76a', 'center');

  const M = HS.mats;
  const { mw, mh, off, gap, perRow } = HS;
  const free = COLOR_KEYS.filter((c) => !ids.some((id) => heroColor(P[id]) === c));
  const rows = Math.max(1, Math.ceil(free.length / perRow));
  holder(g, { ...M, h: M.pad * 2 + rows * (mh + off.y) + (rows - 1) * HS.rowGap });
  const clickable = canChooseHero(s, view.me);
  L.matSlots = {};
  // Both heroes of a color are one stacked object; clicking it picks the hero on top.
  free.forEach((color, i) => {
    const [top, bottom] = HEROES.filter((h) => h.color === color);
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, free.length - row * perRow);
    const x0 = 640 - (inRow * (mw + off.x + gap) - gap) / 2;
    const x = x0 + (i % perRow) * (mw + off.x + gap);
    const y = M.y + M.pad + row * (mh + off.y + HS.rowGap);
    L.matSlots[color] = { x, y, w: mw, h: mh, bx: off.x, by: off.y };
    if (bottom) drawHeroMat(g, bottom, x + off.x, y + off.y, mw, mh);
    drawHeroMat(g, top, x, y, mw, mh);
    const sw = mw + (bottom ? off.x : 0);
    const sh = mh + (bottom ? off.y : 0);
    if (clickable && inRect(view.pointer, x, y, sw, sh)) box(g, x, y, mw, mh, 6, null, '#ffe066', 3);
    hit(L, x, y, sw, sh, clickable ? () => act('heroClick', { hero: top.id }) : null, { preview: bottom ? [top.image, bottom.image] : top.image });
  });
  if (!free.length) text(g, 'All hero colors are taken.', 640, M.y + M.pad + (mh + off.y) / 2, 15, '#c9ccd4', 'center');

  drawPlayerList(g, s, view, ids);

  // Other players' picks slide from the center into their spot in the player list.
  L.flyHeroes = (L.flyHeroes || []).filter((f) => view.now - f.at < ANIM_MS && HERO[f.hero]);
  for (const f of L.flyHeroes) {
    const to = L.listPos?.[f.id];
    if (!to) continue;
    const k = (view.now - f.at) / ANIM_MS;
    const end = { x: to.x - 20, y: to.y - 10, w: 40, h: 20, bx: 2, by: 3 };
    g.save();
    g.globalAlpha = 1 - clamp((k - 0.75) / 0.25, 0, 1);
    drawStackAt(g, HERO[f.hero], mixRect(f.from, end, easeInOut(k)));
    g.restore();
  }
}

// A defeated card breaks into 4 jagged pieces that fly apart under the other table cards, then fade out over 1 second.
const SHATTER = { w: CARD.w, h: CARD.h, restMs: 0, fadeMs: 1000 };
function shatterFrags() {
  const { w, h } = SHATTER;
  const j = (v, a) => v + (Math.random() * 2 - 1) * a;
  const P = { x: j(w / 2, w * 0.12), y: j(h / 2, h * 0.12) };
  const T = { x: j(w / 2, w * 0.2), y: 0 };
  const R = { x: w, y: j(h / 2, h * 0.2) };
  const Bm = { x: j(w / 2, w * 0.2), y: h };
  const Lm = { x: 0, y: j(h / 2, h * 0.2) };
  const polys = [
    [{ x: 0, y: 0 }, T, P, Lm],
    [T, { x: w, y: 0 }, R, P],
    [P, R, { x: w, y: h }, Bm],
    [Lm, P, Bm, { x: 0, y: h }],
  ];
  const dirs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  return polys.map((poly, i) => {
    const cx = poly.reduce((a, p) => a + p.x, 0) / 4;
    const cy = poly.reduce((a, p) => a + p.y, 0) / 4;
    const dist = 80 + Math.random() * 60;
    const ang = Math.atan2(dirs[i][1], dirs[i][0]) + (Math.random() - 0.5) * 0.6;
    return { poly, cx, cy, dx: Math.cos(ang) * dist, dy: Math.sin(ang) * dist * 0.6, rot: (Math.random() - 0.5) * 1.4 };
  });
}

const BOSS_DESTROY_MS = 5000;
const BOSS_EXPLODE_MS = 500;

function bossDestroyFrags(w, h) {
  const cols = 4;
  const rows = 2;
  const cw = w / cols;
  const ch = h / rows;
  const frags = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const y = row * ch;
      const jitter = 12;
      const poly = [
        { x: x + (Math.random() - 0.5) * jitter, y: y + (Math.random() - 0.5) * jitter },
        { x: x + cw + (Math.random() - 0.5) * jitter, y: y + (Math.random() - 0.5) * jitter },
        { x: x + cw + (Math.random() - 0.5) * jitter, y: y + ch + (Math.random() - 0.5) * jitter },
        { x: x + (Math.random() - 0.5) * jitter, y: y + ch + (Math.random() - 0.5) * jitter },
      ];
      const cx = x + cw / 2;
      const cy = y + ch / 2;
      const angle = Math.atan2(cy - h / 2, cx - w / 2);
      frags.push({
        poly,
        cx,
        cy,
        dx: Math.cos(angle) * (90 + Math.random() * 70),
        dy: Math.sin(angle) * (60 + Math.random() * 50),
        rot: (Math.random() - 0.5) * 2,
      });
    }
  }
  return frags;
}

function drawBossDestroy(g, L, now, x, y, w, h) {
  const destroy = L.bossDestroy;
  if (!destroy) return false;
  const t = now - destroy.at;
  if (t < 0) return false;
  if (t >= BOSS_DESTROY_MS) return true;

  if (t < BOSS_DESTROY_MS - BOSS_EXPLODE_MS) {
    const k = clamp(t / (BOSS_DESTROY_MS - BOSS_EXPLODE_MS), 0, 1);
    const amp = 2 + k * k * 12;
    const shake = Math.pow(k, 2);
    g.save();
    g.translate(x + w / 2 + Math.sin(t / (90 - shake * 42)) * amp, y + h / 2 + Math.sin(t / (110 - shake * 48)) * amp * 0.65);
    g.rotate(Math.sin(t / (75 - shake * 35)) * 0.006 * (1 + shake * 3));
    g.translate(-w / 2, -h / 2);
    cardShadow(g, 0, 0, w, h, 6);
    image(g, destroy.image, 0, 0, w, h, '#2a2a2a', destroy.name);
    g.restore();
    return true;
  }

  const k = clamp((t - (BOSS_DESTROY_MS - BOSS_EXPLODE_MS)) / BOSS_EXPLODE_MS, 0, 1);
  const e = 1 - Math.pow(1 - k, 3);
  g.save();
  g.globalAlpha = 1 - clamp((k - 0.8) / 0.2, 0, 1);
  for (const f of destroy.frags) {
    g.save();
    g.translate(x + f.dx * e, y + f.dy * e);
    g.translate(f.cx, f.cy);
    g.rotate(f.rot * e);
    g.translate(-f.cx, -f.cy);
    g.beginPath();
    f.poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.clip();
    image(g, destroy.image, 0, 0, w, h, '#2a2a2a', destroy.name);
    g.restore();
  }
  g.restore();
  return true;
}

function drawShatters(g, s, L, now, onMat = false) {
  if (!L.shatters?.length) return;
  const life = ANIM_MS + SHATTER.restMs + SHATTER.fadeMs;
  L.shatters = L.shatters.filter((sh) => now - sh.at < life);
  for (const sh of L.shatters) {
    if ((sh.e.c < 0) !== onMat) continue;
    const card = entryCard(s, sh.e);
    if (!card) continue;
    const t = now - sh.at;
    const k = clamp(t / ANIM_MS, 0, 1);
    const e = 1 - Math.pow(1 - k, 3);
    const alpha = 1 - clamp((t - ANIM_MS - SHATTER.restMs) / SHATTER.fadeMs, 0, 1);
    g.save();
    g.translate(sh.x, sh.y);
    g.scale(sh.sx ?? sh.s ?? 1, sh.sy ?? sh.s ?? 1);
    for (const f of sh.frags) {
      g.save();
      g.globalAlpha = alpha;
      g.translate(f.cx + f.dx * e, f.cy + f.dy * e);
      g.rotate(f.rot * e);
      g.translate(-f.cx, -f.cy);
      g.beginPath();
      f.poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      if (card.type !== 'boss') {
        g.save();
        g.shadowColor = 'rgba(0,0,0,.55)';
        g.shadowBlur = 10;
        g.shadowOffsetX = 3;
        g.shadowOffsetY = 5;
        g.fillStyle = '#000';
        g.fill();
        g.restore();
      }
      g.clip();
      drawDungeonCard(g, card, { ...sh.e, need: [] }, 0, 0, SHATTER.w, SHATTER.h);
      g.restore();
    }
    g.restore();
  }
}

function drawDungeon(g, s, view) {
  const L = view.local;
  const d = s.dungeon;
  const boss = bossCard(d.boss, d.bossShown || -1);
  const secs = Math.ceil(d.timeLeft);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  text(g, d.paused ? `⏸ ${clock}` : clock, 990, 190, 34, d.paused ? '#7fc8ff' : secs <= 60 ? '#ff6b5b' : '#fff', 'right', 800);
  if (d.paused) text(g, 'Time stopped. Play a card to resume.', 990, 214, 12, '#7fc8ff', 'right', 600);

  const bx = 300;
  const by = ROW_Y;
  const bw = 340;
  const bh = 246;
  // Broken cards sit below everything else, so their pieces slide under the mat, decks and played cards.
  drawShatters(g, s, L, view.now);
  if (L.bossDestroy && L.bossDestroy.image !== boss.image) L.bossDestroy = null;
  if (!drawBossDestroy(g, L, view.now, bx, by, bw, bh)) {
    cardShadow(g, bx, by, bw, bh, 6);
    image(g, boss.image, bx, by, bw, bh, '#2a2a2a', boss.name);
  }
  if (s.phase === 'dungeon') {
    g.save();
    g.setLineDash([6, 5]);
    box(g, DECK.x - 6, DECK.y - 6, DECK.w + 12, DECK.h + 12, 8, null, 'rgba(255,255,255,.8)', 2);
    g.restore();
    if (d.deck.some((c) => c >= 0)) {
      text(g, 'Click the Dungeon Pile to flip a card', bx + bw / 2, 180, 13, '#fff', 'center', 700, bw);
      const ax = DECK.x + DECK.w / 2;
      const tip = DECK.y - 8;
      g.save();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(ax, 192);
      g.lineTo(ax, tip);
      g.moveTo(ax - 6, tip - 7);
      g.lineTo(ax, tip);
      g.lineTo(ax + 6, tip - 7);
      g.stroke();
      g.restore();
    }
  }
  drawShatters(g, s, L, view.now, true);
  drawDeck(g, s, view);
  drawPile(g, d, L, view.now, false);
  L.cardPos = {};

  // More than 2 open cards (e.g. Ambush! plus its flips) shrink to stay clear of the right-hand seat.
  const sc = Math.min(1, 395 / (d.active.length * 110));
  const cw = CARD.w * sc;
  const chh = CARD.h * sc;
  d.active.forEach((e, k) => {
    const card = entryCard(s, e);
    const isBoss = e.c < 0;
    const x = isBoss ? DECK.x : 660 + k * 110 * sc;
    const y = isBoss ? DECK.y : ROW_Y;
    const w = isBoss ? DECK.w : cw;
    const h = isBoss ? DECK.h : chh;
    L.cardPos[e.id] = isBoss ? { x, y, sx: w / SHATTER.w, sy: h / SHATTER.h } : { x, y, s: sc };
    const t = (view.now - (L.seen[e.id] ?? 0)) / (RULES.flipDelaySec * 1000);
    if (t < 1 && !isBoss) return drawFlipping(g, s, e, t, x, y, w, h);
    if (isBoss && t < 1) {
      g.save();
      g.globalAlpha = clamp(t, 0, 1);
      drawDungeonCard(g, card, e, x, y, w, h);
      g.restore();
      return;
    }
    drawDungeonCard(g, card, e, x, y, w, h);
    if (card.type !== 'event' || !isLive(e)) return;
    const bx2 = x;
    let yy = ROW_Y + chh + 8;
    if (e.wait) {
      // Applied: show who still has to draw or discard before the card clears.
      const names = e.wait.map((id) => s.players[id]?.name).filter(Boolean);
      if (e.flips > 0) text(g, `Flip ${e.flips} more card${e.flips > 1 ? 's' : ''}`, x + cw / 2, yy + 10, 12, '#f5d76e', 'center', 700, cw + 2);
      else if (names.length) text(g, `Waiting on ${names.join(', ')}`, x + cw / 2, yy + 10, 12, '#f5d76e', 'center', 700, cw + 2);
    } else if (card.choose === 'player') {
      // Two columns when there are many players, so the buttons stay above your hand.
      const list = activeIds(s);
      const cols = list.length > 3 ? 2 : 1;
      const bw2 = cols === 2 ? cw / 2 - 2 : cw;
      // Raise the buttons onto the card's bottom strip if they would otherwise reach the hand hint.
      yy = Math.min(yy, HAND.y - HAND.h / 2 - 22 - Math.ceil(list.length / cols) * 25);
      list.forEach((id, k) => {
        button(g, view, bx2 + (k % cols) * (bw2 + 4), yy + Math.floor(k / cols) * 25, bw2, 22, s.players[id].name, () => act('eventChoice', { c: e.c, choice: id }), { size: 12, color: '#8a4a17' });
      });
    } else if (card.choose === 'resource') {
      SYMS.forEach((sym, i) => {
        const size = cw / SYMS.length;
        const sx = bx2 + i * size;
        drawSymbol(g, sym, sx + size / 2, yy + size / 2, size * 0.45);
        hit(L, sx, yy, size, size, () => act('eventChoice', { c: e.c, choice: sym }));
      });
    }
  });
  drawPile(g, d, L, view.now, true);
}

function drawMyArea(g, s, view) {
  const L = view.local;
  const me = s.players[view.me];
  if (!me) return;
  if (me.spectator) {
    text(g, 'You are spectating. You will join at the next hero selection (max 5 heroes).', W / 2, 695, 18, '#c9ccd4', 'center');
    return;
  }
  const hero = me.hero && HERO[me.hero];
  const targetSelf = L.mode?.kind === 'targets' && canPick(L.mode, view.me, view.me);
  if (s.phase === 'heroes' || !s.dungeon) {
    const { x: mx, y: my, w: mw, h: mh } = MY;
    if (!hero) L.myPick = null;
    if (hero && s.phase === 'heroes') drawExtraDecks(g, s, view, me);
    const pose = hero && myPickPose(L, view.now);
    if (pose) {
      L.prevHero = hero.id;
      drawStackAt(g, hero, pose);
    } else if (hero) {
      drawMyHeroStack(g, s, view, me, hero, mx, my, mw, mh);
      drawAbilityText(g, s, view, me, hero, mx, 756, 290, 'left');
    } else {
      box(g, mx, my, mw, mh, 8, '#262a35');
      text(g, 'Pick a hero from the table', mx + mw / 2, my + mh / 2, 15, '#c9ccd4', 'center');
    }
    if (!pose) {
      box(g, mx, my - 2, Math.min(mw, 24 + me.name.length * 9), 22, 6, 'rgba(0,0,0,.7)');
      text(g, me.name, mx + 8, my + 9, 13, '#fff', 'left', 700);
    }
    if (s.phase === 'heroes') drawMyHeroSelect(g, s, view, me);
    return;
  }

  // Dungeon layout, left to right: hero icon, Draw pile, hand (arc), Discard pile.
  if (hero) {
    drawHeroIcon(g, hero, ICON.x, ICON.y, ICON.r, targetSelf);
    text(g, hero.name, ICON.x, ICON.y + ICON.r + 16, 15, COLORS[hero.color].hex, 'center', 800);
    hit(L, ICON.x - ICON.r, ICON.y - ICON.r, ICON.r * 2, ICON.r * 2, targetSelf ? () => pickTarget(L, view.me) : null, { preview: hero.image });
    drawAbilityText(g, s, view, me, hero, HAND.x, 777, 640, 'center');
  }

  const owe = me.owe > 0 ? me.owe : 0;
  const canDraw = s.phase === 'dungeon' && !owe && me.draw.length > 0 && drawsAllowed(s, me) > 0;
  const canSalvage = s.phase === 'dungeon' && !owe && me.salvage > 0 && me.discard.length > 0;
  // Draws that a card gave you nag (flash orange) when left waiting too long; a plain hand refill only glows.
  const granted = canDraw && (me.bonus > 0 || me.oweAfter > 0);
  const wait = (L.drawWait ||= {});
  wait.draw = granted ? wait.draw ?? view.now : null;
  wait.salvage = canSalvage ? wait.salvage ?? view.now : null;
  const nagMs = (RULES.drawNagSec ?? 5) * 1000;
  const slot = pileSlots(L, view.me);
  const sw = CARD.w * slot.scale;
  const sh = CARD.h * slot.scale;
  for (const p of [slot.draw, slot.discard]) {
    g.save();
    g.setLineDash([7, 5]);
    box(g, p.x - sw / 2 - 6, p.y - sh / 2 - 6, sw + 12, sh + 12, 10, null, 'rgba(255,255,255,.4)', 2);
    g.restore();
  }
  text(g, 'Draw', slot.draw.x, slot.draw.y + sh / 2 + 18, 12, '#c9ccd4', 'center', 700);
  text(g, 'Discard', slot.discard.x, slot.discard.y + sh / 2 + 18, 12, '#c9ccd4', 'center', 700);
  const glow = (p, since) => {
    const nag = since != null && view.now - since >= nagMs;
    const pulse = 0.5 + 0.5 * Math.sin(view.now / (nag ? 110 : 220));
    const col = nag ? '255,140,26' : '125,255,143';
    g.save();
    g.shadowColor = `rgb(${col})`;
    g.shadowBlur = nag ? 24 + 26 * pulse : 10 + 14 * pulse;
    box(g, p.x - sw / 2 - 6, p.y - sh / 2 - 6, sw + 12, sh + 12, 10, nag ? `rgba(${col},${0.35 * pulse})` : null, `rgba(${col},${0.5 + 0.5 * pulse})`, nag ? 6 : 4);
    g.restore();
  };
  if (canDraw) glow(slot.draw, wait.draw);
  if (canSalvage) glow(slot.discard, wait.salvage);
  drawPlayerPiles(g, s, L, view.me, view.now);
  if (canSalvage) {
    box(g, slot.discard.x - 34, slot.discard.y - sh / 2 - 22, 68, 20, 10, 'rgba(20,90,40,.95)', '#7dff8f', 1.5);
    text(g, `Take ${Math.min(me.salvage, me.discard.length)}`, slot.discard.x, slot.discard.y - sh / 2 - 12, 12, '#fff', 'center', 800);
  }
  if (s.phase === 'dungeon' && !L.mode) {
    hit(L, slot.draw.x - sw / 2 - 6, slot.draw.y - sh / 2 - 6, sw + 12, sh + 12, () => act('draw'));
    if (canSalvage) hit(L, slot.discard.x - sw / 2 - 6, slot.discard.y - sh / 2 - 6, sw + 12, sh + 12, () => act('salvage'));
  }

  // Hand: cards fanned along a wide arc, overlapping slightly, as if held.
  const n = me.hand.length;
  const { w: cw, h: ch, R } = HAND;
  const spacing = n > 1 ? Math.min(78, (2 * HAND.half) / (n - 1)) : 0;
  const geo = me.hand.map((_, i) => {
    const a = ((i - (n - 1) / 2) * spacing) / R;
    return { a, x: HAND.x + R * Math.sin(a), y: HAND.y + R - R * Math.cos(a), sin: Math.sin(a), cos: Math.cos(a) };
  });
  // Point-in-card test in the card's rotated frame; `lift` extends the top so a raised card stays clickable.
  const inCard = (p, q, lift) => {
    const dx = p.x - q.x;
    const dy = p.y - q.y;
    const lx = dx * q.cos + dy * q.sin;
    const ly = -dx * q.sin + dy * q.cos;
    return Math.abs(lx) <= cw / 2 && ly >= -ch / 2 - lift && ly <= ch / 2;
  };
  // The hovered card rises above all others; it stays on top while the pointer is still over it.
  let hover = -1;
  const prev = L.hoverCard;
  if (prev && me.hand[prev.i] === prev.c && geo[prev.i] && inCard(view.pointer, geo[prev.i], 24)) hover = prev.i;
  for (let i = n - 1; i >= 0 && hover < 0; i--) {
    if (inCard(view.pointer, geo[i], L.sel.includes(i) ? 24 : 0)) hover = i;
  }
  L.hoverCard = hover >= 0 ? { i: hover, c: me.hand[hover] } : null;
  const order = me.hand.map((_, i) => i).filter((i) => i !== hover);
  if (hover >= 0) order.push(hover);
  L.handPos = me.hand.map(() => null);
  order.forEach((i) => {
    const c = me.hand[i];
    const q = geo[i];
    const sel = L.sel.includes(i);
    const lift = sel ? 24 : hover === i && s.phase === 'dungeon' ? 12 : 0;
    // A card being swiped follows the finger.
    const drag = L.touch?.card && L.touch.card.i === i && L.touch.card.c === c ? L.touch : null;
    const x = q.x + q.sin * lift + (drag ? drag.x - drag.x0 : 0);
    const y = q.y - q.cos * lift + (drag ? Math.min(0, drag.y - drag.y0) : 0);
    L.handPos[i] = { c, x, y };
    g.save();
    g.translate(x, y);
    g.rotate(q.a);
    drawPlayerCard(g, CARDS[c], -cw / 2, -ch / 2, cw, ch);
    if (owe && !oweMatches(me, c)) box(g, -cw / 2, -ch / 2, cw, ch, 8, 'rgba(0,0,0,.55)');
    if (sel) box(g, -cw / 2 - 2, -ch / 2 - 2, cw + 4, ch + 4, 10, null, owe ? '#ff6b5b' : '#ffe066', 4);
    g.restore();
    if (s.phase === 'dungeon' && !L.mode) {
      hit(
        L,
        q.x - cw / 2,
        q.y - ch / 2 - 24,
        cw,
        ch + 24,
        (btn, keys) => {
          L.lastPlay = { x, y, at: view.now };
          return clickHandCard(s, L, me, i, c, btn, keys);
        },
        {
          test: (p) => inCard(p, q, 24),
          card: { i, c },
          // Touch: a tap flags the card for discarding (or pays an owed discard), a swipe toward the table plays it.
          tap: () => clickHandCard(s, L, me, i, c, 2, new Set()),
          swipe: (p) => {
            L.lastPlay = { x: p.x, y: p.y, at: performance.now() };
            L.sel = [];
            return playCard(s, L, i, c);
          },
        },
      );
    }
  });
  if (!n) text(g, 'No cards in hand', HAND.x, HAND.y, 16, '#8a8f99', 'center');
  if (s.phase !== 'dungeon') return;

  // Space discards the whole hand, but only when that is owed or exactly pays for the hero ability.
  const all = me.hand.map((_, i) => i);
  if (!L.mode && n && owe >= n) L.onSpace = () => act('discard', { cards: all, keys: me.hand.slice() });
  else if (!L.mode && hero && !owe && !me.oweAfter && n === ABILITY_COST) {
    L.onSpace = () => {
      L.sel = all;
      return useAbility(L, me);
    };
  }
  const ty = HAND.y - ch / 2 - 12;
  const spaceHint = L.touchUI ? 'swipe up with 4 fingers' : 'press Space';
  const tapWord = L.touchUI ? 'tap' : 'click';
  const banner = (msg, fill) => {
    box(g, HAND.x - 290, ty - 12, 580, 24, 12, fill);
    text(g, msg, HAND.x, ty, 13, '#fff', 'center', 700, 570);
  };
  L.spaceAlert = owe && n && owe >= n && L.onSpace ? (L.touchUI ? 'Swipe up with 4 fingers to discard your whole hand' : 'Press SPACE to discard your whole hand') : null;
  if (owe) {
    const what = me.oweSym ? `your ${RESOURCES[me.oweSym].name} card${owe > 1 ? 's' : ''}` : owe >= n ? 'your whole hand' : `${owe} card${owe > 1 ? 's' : ''}`;
    banner(`Discard ${what}: ${tapWord} ${owe > 1 ? 'them' : 'it'} to throw away (${L.sel.length}/${owe})${L.onSpace ? ` or ${spaceHint}` : ''}`, 'rgba(176,64,47,.95)');
  } else if (me.oweAfter > 0 && canDraw) {
    banner(`${tapWord[0].toUpperCase()}${tapWord.slice(1)} your Draw pile to draw, then discard ${me.oweAfter} card${me.oweAfter > 1 ? 's' : ''}.`, 'rgba(176,64,47,.95)');
  } else if (canSalvage || (me.bonus > 0 && canDraw)) {
    const parts = [];
    if (me.bonus > 0 && canDraw) parts.push(`your Draw pile to draw ${me.bonus} extra card${me.bonus > 1 ? 's' : ''}`);
    if (canSalvage) parts.push(`your Discard pile to take back ${Math.min(me.salvage, me.discard.length)} card${me.salvage > 1 ? 's' : ''}`);
    banner(`${tapWord[0].toUpperCase()}${tapWord.slice(1)} ${parts.join(' and ')}.`, 'rgba(30,110,55,.95)');
  } else {
    const hint = L.touchUI ? 'Tap cards to discard, swipe a card up to play it. Swipe up with 4 fingers to discard your hand.' : 'Press Space to discard your hand.';
    text(g, hint, HAND.x, ty, 13, L.onSpace ? '#ffe066' : '#6f7682', 'center', L.onSpace ? 800 : 600, 600);
  }
}

// Flashing reminder over the table while an Event wants your whole hand (see L.spaceAlert in drawMyArea).
function drawSpaceAlert(g, view) {
  const msg = view.local.spaceAlert;
  if (!msg) return;
  const pulse = 0.5 + 0.5 * Math.sin(view.now / 140);
  const w = 560;
  const h = 64;
  const x = W / 2 - w / 2;
  const y = 448;
  g.save();
  g.globalAlpha = 0.6 + 0.4 * pulse;
  g.shadowColor = '#ff6b5b';
  g.shadowBlur = 18 + 22 * pulse;
  box(g, x, y, w, h, 14, 'rgba(120,24,16,.94)', '#ffd76a', 3);
  g.restore();
  g.save();
  g.globalAlpha = 0.75 + 0.25 * pulse;
  text(g, msg, W / 2, y + h / 2, 24, '#fff', 'center', 900, w - 30);
  g.restore();
}

// Round portrait from the hero's icon image (HEROES[].icon).
const ICON = { x: 70, y: 660, r: 48 };
function drawHeroIcon(g, hero, cx, cy, r, glow) {
  const col = COLORS[hero.color].hex;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = 12;
  g.shadowOffsetX = 3;
  g.shadowOffsetY = 5;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = col;
  g.fill();
  g.restore();
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  const im = hero.icon && getImage(hero.icon);
  if (im) g.drawImage(im, cx - r, cy - r, r * 2, r * 2);
  else text(g, hero.name[0], cx, cy + 1, r, '#fff', 'center', 900);
  g.restore();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.lineWidth = glow ? 5 : 4;
  g.strokeStyle = glow ? '#ffe066' : col;
  g.stroke();
}

// "<Ability> - Discard 3 cards to: <text>." plus the selection progress.
function drawAbilityText(g, s, view, me, hero, x, y, maxW, align) {
  const ab = hero.ability;
  const lh = richWrap(g, `**${ab.name}** - Discard ${ABILITY_COST} cards to: ${ab.text.replace(/\.?$/, '.')}`, x, y, maxW, 12, '#e2c4ff', align);
  if (s.phase !== 'dungeon') return;
  const owe = me.owe > 0 ? me.owe : 0;
  const line = owe ? `Discard ${owe} card${owe > 1 ? 's' : ''} first.` : `Discard ${ABILITY_COST} cards to use (${view.local.sel.length}/${ABILITY_COST}).`;
  text(g, line, x, y + lh + 2, 12, owe ? '#ff9b8f' : '#c9ccd4', align, 600);
}

// My two same-color heroes stacked: the top one is selected; clicking the peeking bottom one swaps them.
function drawMyHeroStack(g, s, view, me, hero, mx, my, mw, mh) {
  const L = view.local;
  const other = HEROES.find((h) => h.color === hero.color && h.id !== hero.id);
  const canChoose = canChooseHero(s, view.me);
  const T = { x: mx, y: my };
  const B = { x: mx + 40, y: my - 26 };
  if (L.prevHero && L.prevHero !== hero.id && HERO[L.prevHero]?.color === hero.color) L.swapAt = view.now;
  L.prevHero = hero.id;
  const k = L.swapAt ? clamp((view.now - L.swapAt) / ANIM_MS, 0, 1) : 1;
  const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const arc = Math.sin(Math.PI * k);
  const lerp = (a, b) => ({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e });
  const pNew = lerp(B, T);
  const pOld = lerp(T, B);
  pNew.x += arc * (mw * 0.6);
  pOld.x -= arc * 24;
  const settled = k >= 1;
  const overBottom = settled && inRect(view.pointer, B.x, B.y, mw, mh) && !inRect(view.pointer, T.x, T.y, mw, mh);
  const drawNew = () => drawHeroMat(g, hero, pNew.x, pNew.y, mw, mh);
  const drawOld = () => {
    drawHeroMat(g, other, pOld.x, pOld.y, mw, mh);
    if (!canChoose) box(g, pOld.x, pOld.y, mw, mh, 6, 'rgba(0,0,0,.45)');
    else if (overBottom) box(g, B.x, B.y, mw, mh, 6, null, '#ffe066', 3);
  };
  if (k < 0.5) drawNew(), drawOld();
  else drawOld(), drawNew();
  if (settled && canChoose) text(g, 'Click to swap ⇄', B.x + mw - 6, B.y + 12, 11, '#ffe066', 'right', 800);
  hit(L, B.x, B.y, mw, mh, canChoose ? () => act('heroClick', { hero: other.id }) : null, { preview: [other.image, hero.image] });
  hit(L, T.x, T.y, mw, mh, null, { preview: [hero.image, other.image] });
}

// Extra decks appear only once I have a hero; after my pick they slide out from under my hero mat.
// They can be picked only after every deck has landed.
function drawExtraDecks(g, s, view, me) {
  if (!needsExtraDeck(s)) return;
  const L = view.local;
  const t0 = decksStartAt(L);
  if (view.now < t0) return;
  const settled = decksSettled(L, view.now);
  const { w: dw, h: dh } = EXTRA;
  if (settled) text(g, 'Extra deck:', EXTRA.x, EXTRA.y - 14, 13, '#c9ccd4', 'left', 700);
  // Hovered decks ease up by EXTRA.lift and settle back down when the mouse leaves.
  const dt = clamp(view.now - (L.deckLiftAt ?? view.now), 0, 100);
  L.deckLiftAt = view.now;
  L.deckLift = L.deckLift || {};
  COLOR_KEYS.forEach((color, i) => {
    const k = ease((view.now - t0 - i * EXTRA.stagger) / ANIM_MS);
    const x = lerp(MY.x + MY.w / 2 - dw / 2, EXTRA.x + i * EXTRA.step, k);
    const by = lerp(MY.y + MY.h - dh, EXTRA.y, k);
    // The hover area covers the base spot plus the lifted spot so the deck doesn't flicker.
    const over = settled && inRect(view.pointer, x, by - EXTRA.lift, dw, dh + EXTRA.lift);
    const cur = L.deckLift[color] || 0;
    L.deckLift[color] = cur + ((over ? EXTRA.lift : 0) - cur) * Math.min(1, dt / 70);
    const y = by - L.deckLift[color];
    const mine = me.extra === color;
    const ok = mine || extraDeckValid(s, view.me, color);
    cardShadow(g, x, y, dw, dh, 7);
    cardBack(g, color, x, y, dw, dh);
    if (!settled) return;
    if (!ok) box(g, x, y, dw, dh, 7, 'rgba(0,0,0,.65)');
    if (mine) box(g, x - 2, y - 2, dw + 4, dh + 4, 8, null, '#ffe066', 4);
    text(g, COLORS[color].name, x + dw / 2, by + dh + 14, 12, ok ? '#fff' : '#666', 'center');
    if (ok) hit(L, x, by - EXTRA.lift, dw, dh + EXTRA.lift, () => act('pickExtraDeck', { color }));
  });
}

function drawMyHeroSelect(g, s, view, me) {
  const problem = readyProblem(s, view.me);
  button(g, view, 1060, 640, 200, 64, me.ready ? 'Ready ✓' : 'Ready', () => act('ready', { ready: !me.ready }), {
    enabled: !problem || me.ready,
    color: me.ready ? '#2f8a46' : '#3565c9',
    size: 18,
  });
  text(g, me.ready ? 'Click again to cancel' : problem || 'Click when you are set', 1160, 722, 12, '#c9ccd4', 'center');
}

function drawModals(g, s, view) {
  const L = view.local;
  const me = s.players[view.me];
  const P = s.players;

  if (s.phase === 'victory' || s.phase === 'won' || s.phase === 'defeat') {
    blocker(g, L);
    drawSummary(g, s, view);
    return;
  }

  if (s.phase === 'heroes' && me && !me.spectator) {
    const t = s.trade;
    if (t && t.to === view.me) {
      blocker(g, L);
      const from = P[t.from];
      const msg = PROMPTS.tradeHero
        .replace('{from}', from.name)
        .replace('{fromHero}', from.hero ? HERO[from.hero].name : 'No Hero')
        .replace('{toHero}', HERO[me.hero]?.name ?? 'No Hero');
      box(g, 340, 270, 600, 200, 16, '#161a24', '#ffd76a', 3);
      wrapText(g, msg, 640, 315, 540, 17, '#fff');
      button(g, view, 420, 400, 200, 46, 'Accept trade', () => act('tradeAnswer', { accept: true }), { color: '#2f8a46' });
      button(g, view, 660, 400, 200, 46, 'Decline', () => act('tradeAnswer', { accept: false }), { color: '#b0402f' });
      return;
    }
    if (t && t.from === view.me) {
      box(g, 390, 505, 500, 50, 10, '#161a24', '#ffd76a', 2);
      text(g, `Waiting for ${P[t.to]?.name} to answer your trade…`, 410, 530, 14, '#fff', 'left');
      button(g, view, 780, 515, 96, 30, 'Cancel', () => act('tradeAnswer', { accept: false }), { size: 13, color: '#b0402f' });
    }
  }

  if (L.mode?.kind === 'wild') {
    box(g, 420, 520, 440, 62, 12, '#161a24', '#ffe066', 2);
    text(g, 'Life Stream counts as:', 436, 551, 14, '#fff', 'left', 700);
    SYMS.forEach((sym, i) => {
      const x = 556 + i * 38;
      drawSymbol(g, sym, x + 16, 551, 16);
      hit(L, x, 535, 32, 32, () => {
        const { i: idx, c } = L.mode;
        L.mode = null;
        return act('play', { i: idx, c, wild: sym });
      });
    });
    button(g, view, 760, 536, 86, 30, 'Cancel', () => (L.mode = null), { size: 13, color: '#555' });
  } else if (L.mode?.kind === 'targets') {
    const m = L.mode;
    box(g, 330, 520, 620, 62, 12, '#161a24', '#ffe066', 2);
    text(g, m.title, 346, 540, 14, '#fff', 'left', 700);
    text(g, `Click a player (${m.picked.length + 1} of ${m.count})${m.others ? ', not yourself' : ', your own mat counts too'}`, 346, 562, 13, '#ffe066', 'left', 600);
    button(g, view, 846, 536, 90, 30, 'Cancel', () => (L.mode = null), { size: 13, color: '#555' });
  }
}

function drawToasts(g, view) {
  const L = view.local;
  L.toasts = (L.toasts || []).filter((t) => view.now - t.at < 3000);
  L.toasts.slice(-3).forEach((t, i, list) => {
    const y = 160 - (list.length - 1 - i) * 30;
    font(g, 14, 600);
    const w = g.measureText(t.text).width + 30;
    g.globalAlpha = Math.min(1, (3000 - (view.now - t.at)) / 400);
    box(g, 640 - w / 2, y - 13, w, 26, 13, 'rgba(176,64,47,.95)');
    text(g, t.text, 640, y, 14, '#fff', 'center');
    g.globalAlpha = 1;
  });
}

// End-of-dungeon summary built from s.dungeon.stats (captured by the host while playing).
function drawSummary(g, s, view) {
  const me = s.players[view.me];
  const st = s.dungeon?.stats || { t: 0, stopped: 0, cards: [], pl: {} };
  const name = (id) => s.players[id]?.name || 'Someone who left';
  const fmt = (sec) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s` : `${Math.round(sec * 10) / 10}s`);
  // Player(s) with the highest value; ties are listed together.
  const best = (fn) => {
    const rows = Object.keys(st.pl).map((id) => [id, fn(st.pl[id])]);
    const max = Math.max(0, ...rows.map((r) => r[1]));
    return max ? `${rows.filter((r) => r[1] === max).map((r) => name(r[0])).join(' & ')} (${max})` : '—';
  };

  const lost = s.phase === 'defeat';
  const accent = lost ? '#ff6b5b' : '#ffd76a';
  box(g, 140, 46, 1000, 712, 16, 'rgba(22,26,36,.75)', accent, 3);
  text(g, s.phase === 'won' ? 'VICTORY! The dungeons are conquered!' : lost ? 'Defeat!' : 'Dungeon cleared!', 640, 80, 28, accent, 'center', 800);
  text(g, s.result || '', 640, 112, 15, '#e8e8e8', 'center', 500);

  // Left: how long each Dungeon card took.
  text(g, 'Dungeon cards', 170, 146, 16, '#ffd76a', 'left', 800);
  const cards = st.cards;
  const rows = Math.max(1, cards.length <= 24 ? cards.length : Math.ceil(cards.length / 2));
  const rh = Math.min(18, 420 / rows);
  const size = Math.min(12, rh - 3);
  cards.forEach((r, k) => {
    const x = 170 + Math.floor(k / rows) * 225;
    const y = 170 + (k % rows) * rh;
    const card = r.c < 0 ? bossCard(s.dungeon.boss, r.c) : DUNGEON[r.c];
    const type = r.c < 0 ? 'boss' : card.type;
    g.fillStyle = (DOOR_TYPES[type] || DOOR_TYPES.monster).gradient[0];
    g.fillRect(x, y - size / 2, 4, size);
    text(g, card.name, x + 9, y, size, '#e8e8e8', 'left', 500, 160);
    text(g, r.sec == null ? '—' : fmt(r.sec), x + 215, y, size, '#c9ccd4', 'right', 700);
  });
  if (!cards.length) text(g, 'No cards were flipped.', 170, 170, 12, '#8a8f99', 'left');
  text(g, `Total time: ${fmt(st.t)}`, 170, 636, 14, '#fff', 'left', 700);
  text(g, `Time stopped: ${fmt(st.stopped)}`, 170, 658, 14, '#7fc8ff', 'left', 700);
  // Only cards that were actually finished count toward the average.
  const done = cards.filter((r) => r.sec != null);
  const avg = done.length ? fmt(done.reduce((t, r) => t + r.sec, 0) / done.length) : '—';
  text(g, `Average resolution time: ${avg}`, 170, 680, 14, '#b6f0a8', 'left', 700);
  if (lost && s.dungeon) {
    const left = s.dungeon.deck.filter((c) => c >= 0).length + s.dungeon.active.filter((e) => e.c >= 0).length;
    text(g, `Dungeon cards left: ${left} + the boss`, 170, 614, 14, '#ff9b8f', 'left', 700);
  }

  // Right: top players.
  const rx = 640;
  let y = 146;
  text(g, 'Most resources played', rx, y, 16, '#ffd76a', 'left', 800);
  y += 26;
  for (const sym of SYMS) {
    drawSymbol(g, sym, rx + 11, y, 10);
    text(g, `${RESOURCES[sym].name}: ${best((p) => p.res[sym] || 0)}`, rx + 28, y, 13, '#e8e8e8', 'left', 500, 440);
    y += 24;
  }
  y += 8;
  text(g, 'Most Door cards defeated with actions & abilities', rx, y, 16, '#ffd76a', 'left', 800);
  y += 24;
  for (const type of Object.keys(DOOR_TYPES).filter((t) => t !== 'event' && t !== 'boss')) {
    text(g, `${DOOR_TYPES[type].label}: ${best((p) => p.def[type] || 0)}`, rx, y, 13, '#e8e8e8', 'left', 500, 470);
    y += 21;
  }
  y += 8;
  text(g, `Most "D'oh!" moments: ${best((p) => p.doh)}`, rx, y, 15, '#ffb02e', 'left', 800, 470);

  // Per-player totals.
  y = 520;
  const cols = [['Player', 0], ['Resources', 150], ['Actions', 225], ["D'oh!", 290], ['Discards', 345], ['Abilities', 415]];
  cols.forEach(([h, dx]) => text(g, h, rx + dx, y, 12, '#8a8f99', 'left', 700));
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  Object.keys(st.pl).slice(0, 6).forEach((id, k) => {
    const p = st.pl[id];
    const yy = y + 22 + k * 20;
    const vals = [name(id), sum(p.res), sum(p.act), p.doh, p.disc, p.ab];
    cols.forEach(([, dx], i) => text(g, String(vals[i]), rx + dx, yy, 13, i ? '#e8e8e8' : '#fff', 'left', i ? 500 : 700, i ? 70 : 140));
  });

  const label = s.phase === 'won' ? 'Play again from Boss #1' : lost ? 'Retry this dungeon' : 'Continue to hero selection';
  if (me && !me.spectator) button(g, view, 490, 690, 300, 46, label, () => act('continue'), { color: lost ? '#b0402f' : '#2f8a46' });
}

function drawPreview(g, view) {
  if (view.local.mode) return;
  const h = topHit(view.local, view.pointer);
  if (h?.previewCard != null) {
    // A player card drawn large, so it stays sharp.
    const top = 8;
    const ch = Math.min(420, H - top - 8);
    const cw = (ch * CARD.w) / CARD.h;
    const x = clamp(view.pointer.x + 24, 8, W - cw - 8);
    const y = clamp(view.pointer.y - ch / 2, top, H - ch - 8);
    g.save();
    g.translate(x, y);
    g.scale(cw / CARD.w, cw / CARD.w);
    drawPlayerCard(g, CARDS[h.previewCard], 0, 0, CARD.w, CARD.h);
    g.restore();
    return;
  }
  if (!h?.preview) return;
  // `preview` is one image or a list of images shown stacked.
  const ims = [].concat(h.preview).map(getImage);
  if (!ims.every(Boolean)) return;
  const pw = 440;
  const gap = 8;
  const hs = ims.map((im) => (pw * im.naturalHeight) / im.naturalWidth);
  const ph = hs.reduce((a, b) => a + b, 0) + gap * (ims.length - 1);
  const x = clamp(view.pointer.x + 24, 8, W - pw - 8);
  let y = clamp(view.pointer.y - ph - 24, 8, H - ph - 8);
  g.shadowColor = 'rgba(0,0,0,.7)';
  g.shadowBlur = 20;
  ims.forEach((im, k) => {
    g.drawImage(im, x, y, pw, hs[k]);
    y += hs[k] + gap;
  });
  g.shadowBlur = 0;
}

// ---------- Game module ----------

export default {
  id: 'cave-crawl',
  name: '5 Min Cave Crawl',
  description: 'Co-op real-time dungeon crawl for 1-5 players: pick heroes, then play resource cards together to beat every door and the boss before the timer runs out.',
  config: { tickRate: 10, world: { width: W, height: H } },
  prepare: loadCardLayouts,

  createInitialState() {
    return { phase: 'heroes', bossIndex: 0, order: [], players: {}, trade: null, dungeon: null, log: [], result: null };
  },

  onPlayerJoin(s, player) {
    const seat = s.phase === 'heroes' && activeIds(s).length < RULES.maxPlayers;
    s.players[player.id] = { name: player.name, hero: null, spectator: !seat, ready: false, swap: 'open', extra: null, hand: [], draw: [], discard: [], ...PILE_RESET };
    s.order.push(player.id);
  },

  onPlayerLeave(s, id) {
    if (inTrade(s, id)) s.trade = null;
    delete s.players[id];
    s.order = s.order.filter((o) => o !== id);
    if (!activeIds(s).length && s.phase !== 'heroes') {
      s.bossIndex = Math.min(s.bossIndex, BOSS_LIST.length - 1);
      toHeroSelect(s, false);
    }
    if (s.phase === 'heroes') {
      // Promote a spectator into the freed seat.
      const waiting = s.order.find((o) => s.players[o].spectator);
      if (waiting && activeIds(s).length < RULES.maxPlayers) Object.assign(s.players[waiting], { spectator: false, swap: 'open' });
      clearExtraConflicts(s);
      startIfReady(s);
    }
  },

  tick(s, dt, _inputs, ctx) {
    if (s.phase !== 'dungeon') return;
    const d = s.dungeon;
    const ids = activeIds(s);
    for (const id of ids) {
      const p = s.players[id];
      p.owe = Math.min(p.owe || 0, owedCount(p));
      if (!p.owe) p.oweSym = null;
    }
    if (!d.deck.some((c) => c >= 0)) d.toFlip = 0;
    else if (!d.active.length) d.toFlip = Math.max(d.toFlip, 1);
    d.idle = d.toFlip > 0 ? round1(d.idle + dt) : 0;
    if (!d.paused) d.timeLeft = Math.max(0, round1(d.timeLeft - dt));
    d.stats.t = round1(d.stats.t + dt);
    if (d.paused) d.stats.stopped = round1(d.stats.stopped + dt);
    for (const e of d.active) {
      if (e.f > 0) e.f = Math.max(0, round1(e.f - dt));
      else if (e.t != null) e.t = round1(e.t - dt);
    }
    // Events apply as soon as they are face up; a pick nobody made in time is chosen at random.
    for (const e of [...d.active]) {
      if (s.phase !== 'dungeon' || e.c < 0 || e.wait || !isLive(e) || DUNGEON[e.c].type !== 'event') continue;
      if (!DUNGEON[e.c].choose || e.t <= 0) resolveEvent(s, d.active.indexOf(e), null, ctx);
    }
    settleEvents(s);
    revealBoss(s);
    if (s.phase !== 'dungeon') return;
    if (d.timeLeft <= 0) lose(s, ctx, `Time ran out! ${bossCard(d.boss, d.bossShown || -1).name} wins this time.`);
    else if (ids.every((id) => !s.players[id].hand.length && !s.players[id].draw.length)) lose(s, ctx, 'The party ran out of cards!');
    else if (partyStuck(s)) lose(s, ctx, 'No one has a card or action left that can help!');
  },

  actions: {
    heroClick(s, id, { hero }, ctx) {
      const h = HERO[hero];
      const p = s.players[id];
      if (!h || !canChooseHero(s, id) || p.hero === hero) return;
      const owner = activeIds(s).find((o) => s.players[o].hero === hero);
      if (owner) {
        const o = s.players[owner];
        if (inTrade(s, owner)) return toast(ctx, id, `${o.name} is busy with another trade.`);
        if (o.swap === 'locked') return toast(ctx, id, `${o.name}'s hero is locked until a dungeon is completed.`);
        s.trade = { from: id, to: owner };
        p.ready = o.ready = false;
        return;
      }
      const colorOwner = activeIds(s).find((o) => o !== id && heroColor(s.players[o]) === h.color);
      if (colorOwner) return toast(ctx, id, `${COLORS[h.color].name} is already played by ${s.players[colorOwner].name}.`);
      p.hero = hero;
      p.ready = false;
      clearExtraConflicts(s);
    },

    tradeAnswer(s, id, { accept }, ctx) {
      const t = s.trade;
      if (!t || (id !== t.to && id !== t.from)) return;
      s.trade = null;
      const a = s.players[t.from];
      const b = s.players[t.to];
      if (!a || !b) return;
      if (id === t.from) return toast(ctx, t.to, `${a.name} cancelled the trade.`);
      if (!accept) return toast(ctx, t.from, `${b.name} declined the trade.`);
      [a.hero, b.hero] = [b.hero, a.hero];
      a.ready = b.ready = false;
      if (!b.hero) b.swap = 'open';
      clearExtraConflicts(s);
      addLog(s, `${a.name} and ${b.name} traded heroes.`);
    },

    pickExtraDeck(s, id, { color }) {
      const p = s.players[id];
      if (s.phase !== 'heroes' || !p || p.spectator || !needsExtraDeck(s)) return;
      if (p.extra === color) p.extra = null;
      else if (extraDeckValid(s, id, color)) p.extra = color;
      p.ready = false;
    },

    ready(s, id, { ready }, ctx) {
      const p = s.players[id];
      if (s.phase !== 'heroes' || !p || p.spectator) return;
      if (ready) {
        const problem = readyProblem(s, id);
        if (problem) return toast(ctx, id, problem);
      }
      p.ready = !!ready;
      startIfReady(s);
    },

    play(s, id, payload, ctx) {
      const p = dungeonPlayer(s, id);
      if (!p) return;
      const i = handIndex(p, payload.i, payload.c);
      if (i < 0) return;
      const card = CARDS[p.hand[i]];
      const d = s.dungeon;
      const [c] = p.hand.splice(i, 1);
      // Played cards stay on the table; only discarded cards reach the discard pile (and can be healed back).
      throwCard(s, id, c);
      // Played cards only count while an open Dungeon card has finished flipping.
      let ok = d.active.some(isLive);
      if (ok) {
        const wasPaused = d.paused;
        d.paused = false;
        let syms = null;
        if (card.kind === 'res') syms = card.symbols;
        else if (card.effect.type === 'symbols') syms = card.effect.symbols;
        else if (card.effect.type === 'wild') syms = SYMS.includes(payload.wild) ? [payload.wild] : [];
        ok = syms ? syms.length > 0 && contribute(s, syms, ctx, p.name) : !applyEffect(s, id, card.effect, payload, ctx, card.name);
        if (!ok) d.paused = wasPaused;
      }
      if (!ok) return doh(s, id, c, ctx);
      const st = stat(s, id);
      if (card.kind === 'res') for (const sym of card.symbols) st.res[sym] = (st.res[sym] || 0) + 1;
      else st.act[card.name] = (st.act[card.name] || 0) + 1;
    },

    flip(s, id) {
      if (!dungeonPlayer(s, id)) return;
      flipOne(s);
    },

    // One click fills the hand back to the hand size, plus any draws granted by played cards.
    draw(s, id, _payload, ctx) {
      const p = dungeonPlayer(s, id);
      if (!p) return;
      if (p.owe > 0) return toast(ctx, id, `Discard ${p.owe} card${p.owe > 1 ? 's' : ''} first.`);
      const want = drawsAllowed(s, p);
      if (!want) return toast(ctx, id, 'Your hand is full.');
      if (!p.draw.length) return toast(ctx, id, 'Your Draw pile is empty.');
      const n = Math.min(want, p.draw.length);
      drawCards(p, n);
      p.bonus = 0;
      ctx.event('draw', { by: id, n });
      if (p.oweAfter) {
        oweDiscard(p, p.oweAfter);
        p.oweAfter = 0;
      }
    },

    // Collects the cards a "draw from your discard pile" effect gave you.
    salvage(s, id, _payload, ctx) {
      const p = dungeonPlayer(s, id);
      if (!p) return;
      if (p.owe > 0) return toast(ctx, id, `Discard ${p.owe} card${p.owe > 1 ? 's' : ''} first.`);
      const n = Math.min(p.salvage || 0, p.discard.length);
      p.salvage = 0;
      if (!n) return toast(ctx, id, 'Nothing to take from your Discard pile.');
      drawFromDiscard(p, n);
      ctx.event('draw', { by: id, n, from: 'discard' });
    },

    discard(s, id, { cards, keys }, ctx) {
      const p = dungeonPlayer(s, id);
      if (!p || !(p.owe > 0)) return;
      if (!validPick(p, cards, keys, p.owe)) return toast(ctx, id, `Pick ${p.owe} card${p.owe > 1 ? 's' : ''} to discard.`);
      if (!keys.every((c) => oweMatches(p, c))) return toast(ctx, id, `Discard only cards with ${RESOURCES[p.oweSym].name}.`);
      p.owe = 0;
      p.oweSym = null;
      discardCards(s, id, cards, ctx);
    },

    ability(s, id, payload, ctx) {
      const p = dungeonPlayer(s, id);
      if (!p) return;
      if (p.owe > 0) return toast(ctx, id, `Discard ${p.owe} card${p.owe > 1 ? 's' : ''} first.`);
      if (p.oweAfter > 0) return toast(ctx, id, 'Draw your cards and discard first.');
      const { cards, keys } = payload;
      if (!validPick(p, cards, keys, ABILITY_COST)) return toast(ctx, id, `Select ${ABILITY_COST} cards in your hand first.`);
      const hand = p.hand.slice();
      const spent = cards.map((i) => p.hand[i]);
      p.hand = p.hand.filter((_, i) => !cards.includes(i));
      const hero = HERO[p.hero];
      const err = applyEffect(s, id, hero.ability.effect, payload, ctx, hero.ability.name);
      if (err) {
        p.hand = hand;
        return toast(ctx, id, err);
      }
      // Discarded after the effect, so a healing ability doesn't pick its own cost back up.
      p.discard.push(...spent);
      const st = stat(s, id);
      st.ab++;
      st.disc += spent.length;
      ctx.event('discard', { by: id, cards: spent });
    },

    eventChoice(s, id, { c, choice }, ctx) {
      if (!dungeonPlayer(s, id)) return;
      const idx = s.dungeon.active.findIndex((e) => e.c === c && e.c >= 0 && isLive(e) && !e.wait && DUNGEON[e.c].type === 'event' && DUNGEON[e.c].choose);
      if (idx < 0) return;
      const card = DUNGEON[c];
      if (card.choose === 'player' && !activeIds(s).includes(choice)) return;
      if (card.choose === 'resource' && !SYMS.includes(choice)) return;
      resolveEvent(s, idx, choice, ctx);
    },

    continue(s, id) {
      const p = s.players[id];
      if (!p || p.spectator) return;
      if (s.phase === 'won') {
        s.bossIndex = 0;
        toHeroSelect(s, true);
      } else if (s.phase === 'victory') toHeroSelect(s, true);
      else if (s.phase === 'defeat') toHeroSelect(s, false);
    },
  },

  pointerAction(pointer, { phase, keys, local }) {
    if (pointer.type === 'touch') return touchAction(pointer, phase, local);
    if (phase !== 'down') return null;
    local.touchUI = false;
    const h = topHit(local, pointer);
    return h?.onClick ? h.onClick(pointer.button, keys) ?? null : null;
  },

  // Tablets: swiping up with 4 fingers anywhere does what Space does.
  gestureAction({ fingers, dir }, { local }) {
    local.touch = null;
    return fingers >= 4 && dir === 'up' && local.onSpace ? local.onSpace() ?? null : null;
  },

  keyAction(code, { local }) {
    return code === 'Space' && local.onSpace ? local.onSpace() ?? null : null;
  },

  onEvent(type, data, local) {
    const now = performance.now();
    if (type === 'toast' && (!data.to || data.to === local.me)) (local.toasts ||= []).push({ text: data.text, at: now });
    if (type === 'bossDestroy') {
      local.bossDestroy = { at: now, image: data.image, name: data.name, frags: bossDestroyFrags(340, 246) };
    }
    if (type === 'shatter') {
      const pos = local.cardPos?.[data.e.id];
      const fallback = data.e.c < 0
        ? { x: DECK.x, y: DECK.y, sx: DECK.w / SHATTER.w, sy: DECK.h / SHATTER.h }
        : { x: 660 + data.k * 110, y: ROW_Y, s: 1 };
      (local.shatters ||= []).push({ ...data, ...(pos || fallback), at: now, frags: shatterFrags() });
    }
    if (type === 'doh' || type === 'discard' || type === 'draw') {
      const fx = { type, ...data, at: now };
      // Your own discards start from where those cards were in your hand.
      if (type === 'discard' && data.by === local.me && local.handPos) {
        const used = new Set();
        fx.from = data.cards.map((c) => {
          const k = local.handPos.findIndex((h, i) => h.c === c && !used.has(i));
          if (k < 0) return null;
          used.add(k);
          return local.handPos[k];
        });
      }
      (local.fx ||= []).push(fx);
    }
  },

  render(g, s, view) {
    const L = view.local;
    L.me = view.me;
    L.hits = [];
    L.onSpace = null;
    L.spaceAlert = null;
    L.sel ||= [];
    const me = s.players[view.me];
    const sig = `${s.phase}|${me ? `${me.hand.join(',')}|${me.owe || 0}` : ''}`;
    if (sig !== L.sig) {
      L.sig = sig;
      L.sel = [];
      L.mode = null;
    }

    const bg = g.createRadialGradient(W / 2, 360, 80, W / 2, 360, 760);
    bg.addColorStop(0, '#20302a');
    bg.addColorStop(1, '#0b0f14');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.beginPath();
    g.ellipse(W / 2, 360, 610, 330, 0, 0, Math.PI * 2);
    g.fillStyle = '#1d3a2b';
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#4a2f1a';
    g.stroke();

    text(g, `Dungeons cleared: ${Math.min(s.bossIndex, BOSS_LIST.length)}/${BOSS_LIST.length}`, 12, 16, 13, '#c9ccd4', 'left', 600);
    const spectators = s.order.filter((id) => s.players[id].spectator).map((id) => s.players[id].name);
    if (spectators.length) text(g, `Spectating: ${spectators.join(', ')}`, 12, 36, 12, '#8a8f99', 'left', 500);

    const seats = seatPositions(s, view.me);
    L.seatPos = Object.fromEntries(seats.map((seat) => [seat.id, seat]));
    if (s.phase === 'heroes') drawHeroSelect(g, s, view);
    else if (s.dungeon) {
      trackSeen(L, s.dungeon, view.now);
      drawDungeon(g, s, view);
    }
    if (s.phase !== 'heroes') for (const seat of seats) drawSeat(g, s, view, seat);
    drawMyArea(g, s, view);
    drawFx(g, s, view);
    drawSpaceAlert(g, view);
    drawModals(g, s, view);
    drawToasts(g, view);
    drawPreview(g, view);
  },
};
