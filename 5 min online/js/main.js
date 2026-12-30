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

  players: $('player-list'),
  chatLog: $('chat-log'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),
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

el.joinBtn.addEventListener('click', async () => {
  const code = el.roomInput.value.trim();
  if (!code) return (el.status.textContent = 'Enter a room code.');
  const name = playerName();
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
      net.sendToHost({ t: 'hello', name });
    });
    const game = GAMES[welcome.gameId];
    if (!game) throw new Error(`Host is running unknown game "${welcome.gameId}". Update your copy of the game.`);
    enterGame(code, game, false);
    session = new GameSession({ game, net, canvas: el.canvas, name, ui, welcome });
    setBusy(false);
  } catch (err) {
    net.destroy();
    setBusy(false, describeError(err));
  }
});

// Invite links (?room=CODE) join that room right away, as if the Join form was submitted.
if (el.roomInput.value) el.joinBtn.click();

// ---------- In-game UI ----------

function enterGame(code, game, isHost) {
  roomCode = code;
  el.title.textContent = game.name;
  el.roomCode.textContent = code;
  el.role.textContent = isHost ? 'Host' : 'Guest';
  el.chatLog.replaceChildren();
  el.lobby.classList.add('hidden');
  el.game.classList.remove('hidden');
  history.replaceState(null, '', `?room=${code}`);
  el.canvas.focus();
}

function leaveGame(reason = '') {
  session?.destroy();
  session = null;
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

el.chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (text && session) session.sendChat(text);
  el.chatInput.value = '';
  el.chatInput.blur();
  el.canvas.focus();
});
el.chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') el.chatInput.blur(), el.canvas.focus();
});

function appendChatLine(children, className) {
  const atBottom = el.chatLog.scrollHeight - el.chatLog.scrollTop - el.chatLog.clientHeight < 30;
  const p = document.createElement('p');
  if (className) p.className = className;
  const time = document.createElement('span');
  time.className = 'time';
  time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  p.append(time, ...children);
  el.chatLog.append(p);
  while (el.chatLog.children.length > 200) el.chatLog.firstChild.remove();
  if (atBottom) el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

// All text goes through textContent / text nodes, so chat can't inject HTML.
const ui = {
  setPlayers(players, myId) {
    el.players.replaceChildren(
      ...players.map((p) => {
        const li = document.createElement('li');
        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.style.background = p.color;
        li.append(dot, `${p.name}${p.isHost ? ' (host)' : ''}${p.id === myId ? ' — you' : ''}`);
        return li;
      })
    );
  },
  addChat(msg) {
    const name = document.createElement('strong');
    name.style.color = msg.color;
    name.textContent = `${msg.name}: `;
    appendChatLine([name, String(msg.text)]);
  },
  addSystem(text) {
    appendChatLine([text], 'system');
  },
  focusChat() {
    el.chatInput.focus();
  },
  onDisconnected(reason) {
    leaveGame(reason);
  },
};
