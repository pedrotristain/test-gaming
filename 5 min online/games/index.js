// Game registry: add your game module here to make it selectable in the lobby.
import coinArena from './coin-arena.js';
import paintBoard from './paint-board.js';
import caveCrawl from './cave-crawl.js';

export const GAMES = Object.fromEntries([caveCrawl, coinArena, paintBoard].map((g) => [g.id, g]));
