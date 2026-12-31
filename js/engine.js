// Game-agnostic session engine.
//
// Sync model (host-authoritative):
//  - The host owns the game state and runs `game.tick()` at `game.config.tickRate`.
//  - Clients send continuous input (`game.readInput`) and discrete actions (`keyActions`, `pointerAction`).
//  - The host broadcasts state snapshots; clients render them with optional `game.interpolate`.
//  - One-off events (`ctx.event`) are relayed through the host to everyone.

const MAX_NAME = 20;
const DEFAULT_COLORS = ['#4fc3f7', '#ff8a65', '#aed581', '#ba68c8', '#ffd54f', '#f06292', '#4db6ac', '#e57373', '#9575cd', '#fff176'];
const SWIPE_PX = 60; // screen pixels a multi-finger swipe must travel
// Smallest the canvas may shrink to (relative to config.world) before the stage starts to scroll.
const MIN_SCALE = 0.25;

export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || 'Player';

// Names the host hands out to guests who join without picking one (never two alike in the same room).
export const RANDOM_NAMES = ['Carrot Cake', 'Alfafa', 'Moon Moon', 'Petricor', "Ishnu Dal'dieb"];

export class GameSession {
  /**
   * @param {object} opts
   * @param {object} opts.game     Game definition (see games/*.js)
   * @param {import('./network.js').Network} opts.net
   * @param {HTMLCanvasElement} opts.canvas
   * @param {string} opts.name     Local player name
   * @param {object} opts.ui       { onDisconnected(reason), setPlayers?(list, myId) }
   * @param {object} [opts.welcome] Welcome message from host (clients only)
   */
  constructor({ game, net, canvas, name, ui, welcome }) {
    this.game = game;
    this.net = net;
    this.ui = ui;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = game.config;
    this.tickMs = 1000 / (this.config.tickRate || 20);
    this.isHost = net.isHost;
    this.local = {}; // per-browser scratch space for visual-only data (effects, hover, ...)
    this.keys = new Set();
    this.pointer = { x: 0, y: 0, down: false, button: 0, type: 'mouse' };
    this.lastInputJson = '';
    this.unsubs = [];
    this.destroyed = false;

    this.scale = 1;
    this._fit();

    if (this.isHost) this._initHost(name);
    else this._initClient(welcome);

    this._bindInput();
    if (canvas.parentElement && window.ResizeObserver) {
      const ro = new ResizeObserver(this._fit);
      ro.observe(canvas.parentElement);
      this.unsubs.push(() => ro.disconnect());
    }
    this.raf = requestAnimationFrame(this._frame);
  }

  // Optional: the default UI has no player list (games draw their own).
  _showPlayers(list, myId) {
    if (this.ui.setPlayers) this.ui.setPlayers(list, myId);
  }

  // ---------- Host ----------

  _initHost(name) {
    this.myId = this.net.id;
    this.roster = new Map();
    this.tickCount = 0;
    this.lastStateJson = '';
    this.state = this.game.createInitialState(this.config);
    this.hostCtx = {
      config: this.config,
      getPlayer: (id) => this.roster.get(id),
      event: (type, data) => this._event(type, data),
    };
    this._addPlayer(this.myId, name, true);
    this._showPlayers(this._rosterList(), this.myId);

    this.unsubs.push(
      this.net.on('message', (from, msg) => this._onClientMessage(from, msg)),
      this.net.on('disconnect', (id) => this._removePlayer(id))
    );
    this._startTicker();
  }

  // Worker-based timer keeps the simulation running when the host's tab is in the background.
  _startTicker() {
    const tick = () => this._tick();
    try {
      const src = `setInterval(() => postMessage(0), ${this.tickMs});`;
      this.workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.worker = new Worker(this.workerUrl);
      this.worker.onmessage = tick;
    } catch {
      this.interval = setInterval(tick, this.tickMs);
    }
  }

  _tick() {
    const inputs = {};
    for (const [id, p] of this.roster) inputs[id] = p.input || {};
    this.game.tick?.(this.state, this.tickMs / 1000, inputs, this.hostCtx);
    this._broadcastState();
  }

  _broadcastState() {
    this.tickCount++;
    const json = JSON.stringify(this.state);
    if (json !== this.lastStateJson) {
      this.lastStateJson = json;
      this.net.broadcast(`{"t":"state","tick":${this.tickCount},"state":${json}}`);
    }
  }

  // Host-only debug terminal. A game lists its commands in `commands`:
  //   commands: { name: { help: '/name <args> - what it does', run(state, args, ctx) { return 'reply'; } } }
  // `args` is everything after the command name; `run` throws an Error for bad input.
  // Returns { ok, text } with the reply to print.
  runCommand(line) {
    if (!this.isHost) return { ok: false, text: 'Only the host can run commands.' };
    const [word = '', ...rest] = line.trim().replace(/^\//, '').split(/\s+/);
    const cmds = this.game.commands || {};
    const name = word.toLowerCase();
    if (!name || name === 'help') {
      const lines = Object.values(cmds).flatMap((c) => [].concat(c.help || []));
      return { ok: true, text: lines.length ? ['/help - this list', ...lines].join('\n') : 'This game has no commands.' };
    }
    const cmd = cmds[name] || Object.values(cmds).find((c) => [].concat(c.aliases || []).includes(name));
    if (!cmd) return { ok: false, text: `Unknown command /${word}. Type /help for the list.` };
    try {
      const reply = cmd.run(this.state, rest.join(' '), this.hostCtx);
      this._broadcastState();
      return { ok: true, text: reply ?? 'OK' };
    } catch (err) {
      return { ok: false, text: err.message };
    }
  }

  _pickColor() {
    const palette = this.config.playerColors || DEFAULT_COLORS;
    const used = new Set([...this.roster.values()].map((p) => p.color));
    return palette.find((c) => !used.has(c)) || palette[this.roster.size % palette.length];
  }

  _addPlayer(id, name, isHost = false) {
    const player = { id, name: cleanName(name), color: this._pickColor(), isHost, input: {} };
    this.roster.set(id, player);
    this.game.onPlayerJoin?.(this.state, this._publicPlayer(player), this.hostCtx);
    return player;
  }

  // A random name from RANDOM_NAMES that nobody in the room has yet; numbered only if all are taken.
  _randomName() {
    const taken = new Set([...this.roster.values()].map((p) => p.name.toLowerCase()));
    const free = RANDOM_NAMES.filter((n) => !taken.has(n.toLowerCase()));
    if (free.length) return free[Math.floor(Math.random() * free.length)];
    for (let k = 2; ; k++) {
      const n = `${RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)]} ${k}`;
      if (!taken.has(n.toLowerCase())) return n;
    }
  }

  _removePlayer(id) {
    const p = this.roster.get(id);
    if (!p) return;
    this.roster.delete(id);
    this.game.onPlayerLeave?.(this.state, id, this.hostCtx);
    this._broadcastRoster();
  }

  _publicPlayer({ id, name, color, isHost }) {
    return { id, name, color, isHost };
  }

  _rosterList() {
    return [...this.roster.values()].map((p) => this._publicPlayer(p));
  }

  _broadcastRoster() {
    const players = this._rosterList();
    this.net.broadcast({ t: 'roster', players });
    this._showPlayers(players, this.myId);
  }

  _onClientMessage(from, msg) {
    const player = this.roster.get(from);
    if (msg.t === 'hello') {
      if (player) return;
      const p = this._addPlayer(from, msg.autoName ? this._randomName() : msg.name);
      this.net.send(from, { t: 'welcome', you: from, name: p.name, gameId: this.game.id, tick: this.tickCount, state: this.state, players: this._rosterList() });
      this._broadcastRoster();
      return;
    }
    if (!player) return;
    switch (msg.t) {
      case 'input':
        if (msg.input && typeof msg.input === 'object') player.input = msg.input;
        break;
      case 'action':
        this._applyAction(from, msg.name, msg.payload);
        break;
    }
  }

  _applyAction(playerId, name, payload) {
    const actions = this.game.actions || {};
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(actions, name)) return;
    actions[name](this.state, playerId, payload ?? {}, this.hostCtx);
  }

  _event(type, data) {
    this.net.broadcast({ t: 'event', type, data });
    this.game.onEvent?.(type, data, this.local);
  }

  // ---------- Client ----------

  _initClient(welcome) {
    this.myId = welcome.you;
    this.prev = null;
    this.curr = { state: welcome.state, at: performance.now() };
    this._showPlayers(welcome.players, this.myId);
    this.unsubs.push(
      this.net.on('message', (_from, msg) => this._onHostMessage(msg)),
      this.net.on('disconnect', () => this._disconnected('The host left the game.'))
    );
  }

  _onHostMessage(msg) {
    switch (msg.t) {
      case 'state':
        this.prev = this.curr;
        this.curr = { state: msg.state, at: performance.now() };
        break;
      case 'roster':
        this._showPlayers(msg.players, this.myId);
        break;
      case 'event':
        this.game.onEvent?.(msg.type, msg.data, this.local);
        break;
    }
  }

  _disconnected(reason) {
    if (this.destroyed) return;
    this.destroy();
    this.ui.onDisconnected(reason);
  }

  // ---------- Shared ----------

  get renderState() {
    if (this.isHost) return this.state;
    const { prev, curr } = this;
    if (!prev || !this.game.interpolate) return curr.state;
    const alpha = Math.min(1, (performance.now() - curr.at) / this.tickMs);
    return this.game.interpolate(prev.state, curr.state, alpha);
  }

  sendAction(name, payload) {
    if (this.isHost) this._applyAction(this.myId, name, payload);
    else this.net.sendToHost({ t: 'action', name, payload });
  }

  _pollInput() {
    const input = this.game.readInput?.({ keys: this.keys, pointer: this.pointer }) ?? {};
    const json = JSON.stringify(input);
    if (json === this.lastInputJson) return;
    this.lastInputJson = json;
    if (this.isHost) this.roster.get(this.myId).input = input;
    else this.net.sendToHost({ t: 'input', input });
  }

  // The canvas scales (keeping its aspect ratio) to fit its container exactly, growing or shrinking
  // so the stage never scrolls, and the backing store matches so it stays sharp.
  _fit = () => {
    const { width: ww, height: wh } = this.config.world;
    const box = this.canvas.parentElement;
    let k = 1;
    if (box) {
      const outer = (c) => {
        const cs = getComputedStyle(c);
        return c.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
      };
      const others = [...box.children].filter((c) => c !== this.canvas).reduce((h, c) => h + outer(c), 0);
      k = Math.max(MIN_SCALE, Math.min(box.clientWidth / ww, (box.clientHeight - others) / wh) || 1);
    }
    const cssW = Math.floor(ww * k);
    const cssH = Math.floor(wh * k);
    const px = k * (window.devicePixelRatio || 1);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(ww * px);
    this.canvas.height = Math.round(wh * px);
    this.scale = px;
  };

  _frame = () => {
    if (this.destroyed) return;
    this._pollInput();
    this.ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.game.render(this.ctx, this.renderState, {
      me: this.myId,
      config: this.config,
      local: this.local,
      pointer: this.pointer,
      keys: this.keys,
      now: performance.now(),
    });
    this.raf = requestAnimationFrame(this._frame);
  };

  _bindInput() {
    const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    const listen = (target, type, fn) => {
      target.addEventListener(type, fn);
      this.unsubs.push(() => target.removeEventListener(type, fn));
    };
    const toWorld = (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - r.left) / r.width) * this.config.world.width;
      this.pointer.y = ((e.clientY - r.top) / r.height) * this.config.world.height;
    };
    const firePointer = (phase) => {
      const result = this.game.pointerAction?.(this.pointer, { phase, keys: this.keys, local: this.local, config: this.config });
      for (const a of [].concat(result || [])) this.sendAction(a.name, a.payload);
    };
    // Multi-finger swipes (e.g. 4 fingers up) are reported once to game.gestureAction({ fingers, dir }).
    // While 2+ fingers are down, single-pointer handling is cancelled so a gesture never plays a card.
    const touches = new Map();
    let gesture = null;
    const fireGesture = () => {
      const g = gesture;
      gesture = null;
      if (!g || g.fingers < 2) return;
      const pts = [...g.moves.values()];
      const dx = pts.reduce((t, m) => t + m.dx, 0) / pts.length;
      const dy = pts.reduce((t, m) => t + m.dy, 0) / pts.length;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
      const dir = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : dx < 0 ? 'left' : 'right';
      const result = this.game.gestureAction?.({ fingers: g.fingers, dir }, { keys: this.keys, local: this.local, config: this.config });
      for (const a of [].concat(result || [])) this.sendAction(a.name, a.payload);
    };

    listen(window, 'keydown', (e) => {
      if (isTyping(e.target)) return;
      const action = this.game.keyActions?.[e.code];
      if (action || /^(Arrow|Space)/.test(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this._pollInput();
      if (action && !e.repeat) this.sendAction(action, {});
      if (!e.repeat && this.game.keyAction) {
        const result = this.game.keyAction(e.code, { keys: this.keys, local: this.local, config: this.config });
        for (const a of [].concat(result || [])) this.sendAction(a.name, a.payload);
      }
    });
    listen(window, 'keyup', (e) => {
      this.keys.delete(e.code);
      this._pollInput();
    });
    listen(window, 'blur', () => {
      this.keys.clear();
      this._pollInput();
    });
    listen(this.canvas, 'contextmenu', (e) => e.preventDefault());
    listen(this.canvas, 'pointerdown', (e) => {
      document.activeElement?.blur?.();
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Pointer already gone (or synthetic); capture is only a nicety.
      }
      if (e.pointerType === 'touch') {
        touches.set(e.pointerId, { x0: e.clientX, y0: e.clientY });
        if (touches.size >= 2) {
          // A second finger turns this into a gesture: cancel whatever the first finger started.
          if (!gesture) {
            firePointer('cancel');
            this.pointer.down = false;
            gesture = { fingers: 0, moves: new Map() };
          }
          gesture.fingers = Math.max(gesture.fingers, touches.size);
          return;
        }
      }
      toWorld(e);
      this.pointer.type = e.pointerType;
      this.pointer.down = true;
      this.pointer.button = e.button;
      this._pollInput();
      firePointer('down');
    });
    listen(this.canvas, 'pointermove', (e) => {
      const t = touches.get(e.pointerId);
      if (t && gesture) {
        gesture.moves.set(e.pointerId, { dx: e.clientX - t.x0, dy: e.clientY - t.y0 });
        return;
      }
      toWorld(e);
      this._pollInput();
      if (this.pointer.down) firePointer('move');
    });
    const release = (e) => {
      const wasTouch = touches.delete(e.pointerId);
      if (gesture) {
        if (!touches.size) fireGesture();
        return;
      }
      if (!this.pointer.down) return;
      toWorld(e);
      this.pointer.down = false;
      firePointer(e.type === 'pointercancel' ? 'cancel' : 'up');
      // Fingers don't hover: park the pointer off-canvas so nothing stays highlighted after a tap.
      if (wasTouch) this.pointer.x = this.pointer.y = -10000;
      this._pollInput();
    };
    listen(this.canvas, 'pointerup', release);
    listen(this.canvas, 'pointercancel', release);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    clearInterval(this.interval);
    this.worker?.terminate();
    if (this.workerUrl) URL.revokeObjectURL(this.workerUrl);
    this.unsubs.forEach((off) => off());
    this.net.destroy();
  }
}
