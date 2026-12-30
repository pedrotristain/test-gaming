# P2P Browser Game Framework

Real-time multiplayer browser games that run **peer-to-peer over WebRTC**, with built-in chat. It's plain HTML/JS with no build step and no game server.

## Run it

ES modules need to be served over HTTP (not `file://`). Use any static server, for example:

```sh
npx serve .            # or: python -m http.server 8080
```

1. Open the page, enter a name, pick a game, and click **Create room**.
2. Share the room code or the **Copy invite link** URL.
3. Other players open the link, which joins the room automatically using their saved name (or "Guest"). They can also type the code and click **Join**.

To play over the internet, host the folder on any static host (GitHub Pages, Netlify, Azure Static Web Apps, ...). HTTPS is required for WebRTC on non-localhost origins.

## How it works

| Layer | File | Responsibility |
| --- | --- | --- |
| Transport | [js/network.js](js/network.js) | PeerJS/WebRTC connections, JSON messages, heartbeats/timeouts |
| Engine | [js/engine.js](js/engine.js) | Host-authoritative simulation, snapshots, interpolation, input, actions, chat relay |
| UI | [js/main.js](js/main.js), [index.html](index.html), [css/style.css](css/style.css) | Lobby, player list, chat panel |
| Games | [games/](games/) | Pure game definitions (config + rules + rendering) |

- **Topology:** star. The host's browser owns the authoritative state, and the other peers connect directly to it. The public PeerJS broker is used only for the handshake.
- **Sync:** clients send input changes and discrete actions to the host. The host runs `tick()` at `config.tickRate` and broadcasts state snapshots, but only when the state changed. Clients render with `interpolate()` for smooth motion.
- **Chat:** messages are relayed through the host, rate-limited (5 per 4 s), limited to 300 characters, and rendered as text, so HTML can't be injected.
- **Late join:** new players receive the full current state and game ID, so they automatically load the game the host picked.

## Creating or modifying a game

Each game is a single module in `games/`. Register it in [games/index.js](games/index.js) to make it appear in the lobby. To tweak an existing game, edit its `config` object (speeds, sizes, colors, rules, controls).

```js
export default {
  id: 'my-game',                 // unique; sent to joining clients
  name: 'My Game',
  description: 'Shown in the lobby.',
  config: {
    tickRate: 20,                // host simulation + snapshot rate
    world: { width: 800, height: 500 }, // draw in these units; also the canvas's minimum on-screen size.
                                         // It stretches (same aspect) to fill free space; smaller windows scroll.
    playerColors: ['#4fc3f7', '#ff8a65'], // optional
    // ...any game-specific settings
  },

  // ----- Host-only (authoritative) -----
  createInitialState(config) { return { players: {} }; },      // must be JSON-serializable
  onPlayerJoin(state, player, ctx) {},   // player = { id, name, color, isHost }
  onPlayerLeave(state, playerId, ctx) {},
  tick(state, dt, inputs, ctx) {},       // inputs = { [playerId]: latest readInput() result }
  actions: {                             // discrete actions; ALWAYS validate payloads
    jump(state, playerId, payload, ctx) {},
  },
  // ctx = { config, getPlayer(id), event(type, data) }

  // ----- Every browser -----
  readInput({ keys, pointer }) { return {}; }, // continuous input; sent only when it changes
  keyActions: { Space: 'jump' },               // KeyboardEvent.code -> action name
  keyAction(code, { keys, local }) { return null; }, // dynamic key handling: action, array of actions, or null
  pointerAction(pointer, { phase, keys, local }) { return null; }, // phase: 'down' | 'move' | 'up' | 'cancel'; pointer.type: 'mouse' | 'touch' | 'pen'
  gestureAction({ fingers, dir }, { keys, local }) { return null; }, // multi-finger swipe (dir: 'up' | 'down' | 'left' | 'right')
  interpolate(prev, next, alpha) { return next; },                 // optional client smoothing
  onEvent(type, data, local) {},          // visual-only events from ctx.event()
  render(ctx2d, state, view) {},          // view = { me, config, local, pointer, keys, now }
};
```

Examples:
- [games/coin-arena.js](games/coin-arena.js): continuous movement, a dash action, collisions, scoring, rounds, interpolation, and particle events.
- [games/paint-board.js](games/paint-board.js): shared canvas driven by pointer actions and key actions.
- [games/cave-crawl.js](games/cave-crawl.js): "5 Min Cave Crawl", a real-time co-op card game for 1–5 players based on `games/5 min cave crawl/Assets/Rules.txt`.

`local` is per-browser scratch space for visual-only data such as effects or hover state. It is never synced.

On touch screens, a second finger sends a `cancel` phase for whatever the first finger started and then tracks the whole gesture. When every finger has lifted, `gestureAction` gets the finger count and the main swipe direction (moves under 60 px are ignored). On phones and tablets the canvas may shrink below its design size so that it fits the screen.

## 5 Min Cave Crawl

1. **Choose heroes.** The dungeon title and instructions sit in one panel, and the hero stacks sit in a second panel below it, both centered. Both heroes of a color are one stack, with 3 stacks on the top row and 2 below. Hover a stack to see both mats, and click it to take the hero on top. The picked stack slides toward that player: to your hand spot and then to the left of your area if it's yours, or into the player list if it's someone else's. A **Players** box on the right lists everyone: an amber **?** means still picking, a circle in the hero's color means picked, and a darkened circle with a green ✓ means Ready. In your own area, your two heroes of that color are stacked. The top one is your hero. Click the bottom one, which peeks out above, to swap them with an animation. Each color can be played only once. Click another player in the Players box to ask to trade heroes. With 1–2 players, the extra colored decks slide out from under your hero mat once you have picked a hero. You can pick one after they have all landed. Then click **Ready**. The dungeon starts when everyone is ready.
2. **Flip the Dungeon.** Anyone can click the glowing Dungeon pile to flip the next card. The pile shows no card count, so nobody knows how many cards are left. Normally only one card is open at a time; an Ambush asks for extra flips. The timer keeps running while nobody flips, and after 5 seconds the pile shakes and glows orange. A flipped card takes half a second to land, and only counts played cards after that.
3. **Play cards.** Everyone plays at the same time, with no turns. Your hand is fanned along an arc at the bottom. The card under your mouse rises above the others. Click a card in your hand to throw it on the table. A Wild card asks which resource it counts as, unless only one resource type is still missing on the open cards; then it becomes that resource automatically. Playing is never blocked. A card that doesn't help (wrong symbol, nothing open, or the card is still flipping) is wasted, and everyone sees a "D'oh!" over your hand. Played cards pile up on the table until the dungeon ends. They never go to your Discard pile, so healing cards can't bring them back. Only discarded cards (from Events and ability costs) can be healed. A defeated Dungeon card (including the boss) breaks into 4 pieces that slide under the other cards on the table and fade out over 1 second. Events that are cancelled or resolved simply disappear.
4. **Draw cards.** In the dungeon your hero is a round portrait with its name on the left. Your Draw pile sits in a dashed slot between the portrait and your hand, and your Discard pile in a dashed slot to the right. Both are real card stacks with no counters. The Discard pile shows its last card face up. Click your Draw pile once to refill your hand and take any extra cards that action cards or abilities gave you (for example "draw 3"). It glows green whenever you can draw.
5. **Hero ability.** Right-click (or Shift+click) 3 hand cards. The ability fires as soon as the 3rd card is picked. Its description and your progress are shown under your hand. If you hold exactly 3 cards, press **Space** to spend your whole hand on the ability.
6. **Discards.** Discards are always done by hand. When an Event makes you discard, a red banner appears. Click the cards you want to throw away; they go once you have picked enough. When the Event asks for every card with a certain resource, the other cards are dimmed and only the matching ones can be picked. You can't draw or use your ability until then. If you owe your whole hand (for example Sudden Illness, or Yet More Spikes! aimed at you), press **Space** to discard it all.
7. **Targets and events.** Targeted cards ask you to click a player's mat. Event cards resolve after a short countdown unless they are cancelled.
8. **Winning and losing.** There are 5 dungeons. Beat every door and then the boss before the timer runs out. The last boss, The Dungeon Master, has 2 phases. After the first phase is defeated, flip the Dungeon pile once more to reveal its Final Form, which works like 1 extra card under the same timer. The boss phases are set in `finalForm` in `BOSSES`. You also lose if the party gets stuck. That happens when an open challenge is waiting on the players and nobody can make a move: no one can draw, no card in anyone's hand would help, and no hero ability would help. A card helps if it has a missing resource, defeats or cancels an open card, or lets someone draw, heal, or move a hand. After a win or a loss a summary shows how long each Dungeon card took, how many Dungeon cards were left (on a loss), total time, time stopped and the average resolution time per card, who played the most of each resource, who defeated the most Monsters, Persons, Obstacles and Mini-Bosses with actions or abilities, who had the most "D'oh!" moments, and a per-player table. Then you move on to the next boss (on a win) or retry the same boss (**Retry this dungeon**). All cards and mats cast soft drop shadows on the table.

Hover over a hero mat to see a larger image. The boss mat has no preview, so the boss's symbols stay hidden until it appears.

**Tablet controls.**
- **Tap a hand card** to flag it: it counts toward your hero ability, or toward a discard you owe.
- **Swipe a card up** toward the table to play it. The card follows your finger.
- **Swipe up with 4 fingers** anywhere to discard your whole hand. This works exactly like Space: you need to owe your whole hand, or hold exactly 3 cards to use your ability.
- **Tap a pile, button, mat or player** to use it, the same as a click.

Touch actions fire when your finger lifts, so starting a multi-finger gesture never plays a card by accident. On iPad, turn off **Settings → Multitasking & Gestures** (4-finger swipes) if the system grabs the 4-finger swipe first.

All content and rule numbers live in [games/cave-crawl-data.js](games/cave-crawl-data.js), so you can change cards there without touching the game logic. That includes:
- heroes, their abilities and where their face is on the mat (`face`, used for the round portrait)
- action cards, deck lists and door cards
- mini-bosses, events (with `**bold**` phrases) and bosses
- dungeon card looks: label, gradient colors and icon per card type (`DOOR_TYPES`)
- timer length, hand sizes, flip delay, animation length, idle-flip warning time, table pile size and prompt texts

Images are loaded from `games/5 min cave crawl/Assets/`.

Note: this is a prototype. Hands are part of the shared snapshot, so a curious player could read others' hands with dev tools.

## Notes and limits

- If the host leaves, the room ends and guests return to the lobby.
- The host is trusted. Validate everything that comes from clients inside `actions` and `tick`.
- Snapshots contain the whole state, so keep state compact for large worlds.
- Tabs in the same browser (for example, testing alone with two tabs) connect through a local `BroadcastChannel` instead of WebRTC, so they work regardless of the network.
- Players on different machines connect over WebRTC using the STUN servers in `ICE_SERVERS` in [js/network.js](js/network.js). PeerJS's old built-in TURN relay is offline. If a strict corporate or mobile NAT/firewall blocks the direct connection, the guest sees "could not open a direct connection to the host". Fix it by adding a TURN server (for example a free Metered or Cloudflare TURN account) to `ICE_SERVERS`.
