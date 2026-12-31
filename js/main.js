import { Network, randomCode } from './network.js';
import { GameSession, cleanName } from './engine.js';
import { GAMES } from '../games/index.js';

const $ = (id) => document.getElementById(id);
const el = {
  lobby: $('lobby'),
  game: $('game'),
  name: $('name-input'),
  gameSelect: $('game-select'),
  gameDesc: $('game-description'),
  hostBtn: $('host-btn'),
  roomInput: $('room-input'),
  joinBtn: $('join-btn'),
  status: $('lobby-status'),
  title: $('game-title'),
  roomCode: $('room-code'),
  copyLink: $('copy-link-btn'),
  role: $('role-badge'),
  leave: $('leave-btn'),
  canvas: $('canvas'),
  terminal: $('terminal'),
  termLog: $('term-log'),
  termForm: $('term-form'),
  termInput: $('term-input'),
};

let session = null;
let roomCode = '';

// ---------- Lobby ----------

for (const g of Object.values(GAMES)) el.gameSelect.add(new Option(g.name, g.id));
const showDescription = () => (el.gameDesc.textContent = GAMES[el.gameSelect.value]?.description ?? '');
el.gameSelect.addEventListener('change', showDescription);
showDescription();

el.name.value = localStorage.getItem('p2pgf-name') || '';
el.roomInput.value = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
el.roomInput.addEventListener('input', () => (el.roomInput.value = el.roomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));

function playerName() {
  const name = cleanName(el.name.value);
  localStorage.setItem('p2pgf-name', name);
  return name;
}

function setBusy(busy, text = '') {
  el.hostBtn.disabled = el.joinBtn.disabled = busy;
  el.status.textContent = text;
}

function describeError(err) {
  switch (err?.type) {
    case 'peer-unavailable':
      return 'Room not found. Check the code and that the host is still online.';
    case 'timeout':
      return 'Connection timed out. The host may be offline or behind a strict firewall.';
    case 'ice-failed':
      return 'Found the room, but could not open a direct connection to the host. A firewall or strict NAT is blocking it; add a TURN server to ICE_SERVERS in js/network.js.';
    case 'network':
    case 'server-error':
    case 'socket-error':
      return 'Could not reach the signaling server. Check your internet connection.';
    case 'browser-incompatible':
      return 'Your browser does not support WebRTC.';
    default:
      return `Connection failed: ${err?.message || err}`;
  }
}

el.hostBtn.addEventListener('click', async () => {
  const name = playerName();
  const game = GAMES[el.gameSelect.value];
  setBusy(true, 'Creating room…');
  for (let attempt = 0; attempt < 3; attempt++) {
    const net = new Network();
    try {
      const code = await net.host(randomCode());
      enterGame(code, game, true);
      session = new GameSession({ game, net, canvas: el.canvas, name, ui });
      setBusy(false);
      return;
    } catch (err) {
      if (err?.type === 'unavailable-id') continue;
      setBusy(false, describeError(err));
      return;
    }
  }
  setBusy(false, 'Could not allocate a room code, please try again.');
});

el.joinBtn.addEventListener('click', () => {
  stopNamePrompt();
  // No name typed: the host hands out a random, unused one (see RANDOM_NAMES in js/engine.js).
  joinRoom(!el.name.value.trim());
});

async function joinRoom(autoName) {
  const code = el.roomInput.value.trim();
  if (!code) return (el.status.textContent = 'Enter a room code.');
  const name = autoName ? '' : playerName();
  setBusy(true, 'Connecting…');
  const net = new Network();
  try {
    await net.join(code);
    const welcome = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error('No response from host'), { type: 'timeout' })), 10000);
      const off = net.on('message', (_from, msg) => {
        if (msg.t !== 'welcome') return;
        clearTimeout(timer);
        off();
        resolve(msg);
      });
      net.sendToHost(autoName ? { t: 'hello', autoName: true } : { t: 'hello', name });
    });
    const game = GAMES[welcome.gameId];
    if (!game) throw new Error(`Host is running unknown game "${welcome.gameId}". Update your copy of the game.`);
    enterGame(code, game, false);
    session = new GameSession({ game, net, canvas: el.canvas, name: welcome.name || name, ui, welcome });
    setBusy(false);
  } catch (err) {
    net.destroy();
    setBusy(false, describeError(err));
  }
}

// Invite links (?room=CODE): highlight the name field and give the player NAME_PROMPT_SEC to fill it in.
// Pressing Enter or Join goes right away; when time runs out they join (with a random name if the field is empty).
const NAME_PROMPT_SEC = 30;
let namePrompt = null;

function startNamePrompt() {
  let left = NAME_PROMPT_SEC;
  const show = () => {
    const typed = el.name.value.trim();
    el.status.textContent = `Enter your name and press Join to enter room ${el.roomInput.value}. Joining ${typed ? `as ${cleanName(typed)}` : 'with a random name'} in ${left}s…`;
  };
  el.name.classList.add('attention');
  el.name.focus();
  el.name.select();
  show();
  namePrompt = {
    timer: setInterval(() => {
      left--;
      if (left > 0) return show();
      el.joinBtn.click();
    }, 1000),
    onInput: show,
  };
  el.name.addEventListener('input', show);
}

function stopNamePrompt() {
  if (!namePrompt) return;
  clearInterval(namePrompt.timer);
  el.name.removeEventListener('input', namePrompt.onInput);
  el.name.classList.remove('attention');
  namePrompt = null;
}

el.name.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && namePrompt) el.joinBtn.click();
});
el.hostBtn.addEventListener('click', stopNamePrompt);

if (el.roomInput.value) startNamePrompt();

// ---------- In-game UI ----------

function enterGame(code, game, isHost) {
  roomCode = code;
  el.title.textContent = game.name;
  el.roomCode.textContent = code;
  el.role.textContent = isHost ? 'Host' : 'Guest';
  el.lobby.classList.add('hidden');
  el.game.classList.remove('hidden');
  history.replaceState(null, '', `?room=${code}`);
  el.canvas.focus();
}

function leaveGame(reason = '') {
  session?.destroy();
  session = null;
  toggleTerminal(false);
  el.game.classList.add('hidden');
  el.lobby.classList.remove('hidden');
  el.roomInput.value = roomCode;
  el.status.textContent = reason;
}

el.leave.addEventListener('click', () => leaveGame());
window.addEventListener('beforeunload', () => session?.destroy());

el.copyLink.addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?room=${roomCode}`;
  try {
    await navigator.clipboard.writeText(url);
    el.copyLink.textContent = 'Copied!';
  } catch {
    prompt('Share this link:', url);
  }
  setTimeout(() => (el.copyLink.textContent = 'Copy invite link'), 1500);
});

const ui = {
  onDisconnected(reason) {
    leaveGame(reason);
  },
};

// ---------- Host terminal (` toggles it; commands come from the game's `commands`) ----------

const termHistory = [];
let termAt = 0;

function termPrint(text, className) {
  const line = document.createElement('div');
  if (className) line.className = className;
  line.textContent = text;
  el.termLog.append(line);
  while (el.termLog.children.length > 300) el.termLog.firstChild.remove();
  el.termLog.scrollTop = el.termLog.scrollHeight;
}

function toggleTerminal(open = el.terminal.classList.contains('hidden')) {
  el.terminal.classList.toggle('hidden', !open);
  if (open) {
    if (!el.termLog.children.length) termPrint('Host terminal. Type /help for the commands.');
    el.termInput.focus();
  } else if (session) el.canvas.focus();
}

window.addEventListener('keydown', (e) => {
  const open = !el.terminal.classList.contains('hidden');
  if (open && e.key === 'Escape') return e.preventDefault(), toggleTerminal(false);
  if (e.key !== '`' && e.code !== 'Backquote') return;
  if (!session?.isHost || el.game.classList.contains('hidden')) return;
  // Let ` be typed in other text fields.
  if (e.target !== el.termInput && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  e.preventDefault();
  toggleTerminal();
});

el.termInput.addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault();
  termAt = Math.max(0, Math.min(termHistory.length, termAt + (e.key === 'ArrowUp' ? -1 : 1)));
  el.termInput.value = termHistory[termAt] ?? '';
});

el.termForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const line = el.termInput.value.trim();
  el.termInput.value = '';
  if (!line || !session) return;
  if (termHistory[termHistory.length - 1] !== line) termHistory.push(line);
  termAt = termHistory.length;
  termPrint(`> ${line}`, 'cmd');
  const reply = session.runCommand(line);
  termPrint(reply.text, reply.ok ? '' : 'err');
});
