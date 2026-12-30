// Thin peer-to-peer transport on top of PeerJS (WebRTC data channels).
// Star topology: the host accepts connections, clients connect to the host.
// The public PeerJS broker is only used for the initial handshake; game data flows directly between browsers.

const ROOM_PREFIX = 'p2pgf-room-';
const MAX_MESSAGE_SIZE = 64 * 1024;
const HEARTBEAT_MS = 2000;
const TIMEOUT_MS = 10000;
const LOCAL_KNOCK_MS = 600;

// ICE servers used to find a network path between players. PeerJS's built-in TURN relay is offline,
// so STUN is listed explicitly. Players behind strict NATs or firewalls need a TURN relay:
// add one here, e.g. { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'pass' }.
export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// A DataConnection look-alike over BroadcastChannel, so tabs in the same browser connect without WebRTC.
class LocalConn {
  constructor(name, peer) {
    this.peer = peer;
    this.open = false;
    this.handlers = {};
    this.ch = new BroadcastChannel(name);
    this.ch.onmessage = ({ data }) => {
      if (data?.k === 'd') this._emit('data', data.v);
      else if (data?.k === 'close') this._shut();
    };
  }

  on(event, fn) {
    (this.handlers[event] ??= []).push(fn);
  }

  _emit(event, ...args) {
    this.handlers[event]?.forEach((fn) => fn(...args));
  }

  start() {
    this.open = true;
    this._emit('open');
  }

  send(data) {
    if (this.open) this.ch.postMessage({ k: 'd', v: data });
  }

  close() {
    if (!this.open) return;
    this.ch.postMessage({ k: 'close' });
    this._shut();
  }

  _shut() {
    if (!this.open) return;
    this.open = false;
    this.ch.close();
    this._emit('close');
  }
}

export function randomCode(length = 5) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => alphabet[n % alphabet.length]).join('');
}

export class Network {
  constructor(peerOptions = {}) {
    this.peerOptions = { debug: 1, config: { iceServers: ICE_SERVERS }, ...peerOptions };
    this.lobby = null;
    this.peer = null;
    this.conns = new Map();
    this.lastSeen = new Map();
    this.handlers = {};
    this.isHost = false;
    this.heartbeat = null;
  }

  get id() {
    return this.peer ? this.peer.id : null;
  }

  on(event, fn) {
    (this.handlers[event] ??= new Set()).add(fn);
    return () => this.handlers[event]?.delete(fn);
  }

  _emit(event, ...args) {
    this.handlers[event]?.forEach((fn) => fn(...args));
  }

  host(code) {
    this.isHost = true;
    return new Promise((resolve, reject) => {
      const peer = (this.peer = new Peer(ROOM_PREFIX + code, this.peerOptions));
      let opened = false;
      peer.on('open', () => {
        opened = true;
        this._listenLocal(code);
        this._startHeartbeat();
        resolve(code);
      });
      peer.on('error', (err) => {
        if (opened) return this._emit('error', err);
        peer.destroy();
        reject(err);
      });
      peer.on('connection', (conn) => this._setupConn(conn, conn.peer));
      // Stay reachable on the broker so new players can still join.
      peer.on('disconnected', () => {
        if (!peer.destroyed) peer.reconnect();
      });
    });
  }

  // Same-browser guests knock on the room's BroadcastChannel; each gets a private channel to the host.
  _listenLocal(code) {
    if (typeof BroadcastChannel === 'undefined') return;
    this.lobby = new BroadcastChannel(ROOM_PREFIX + code);
    this.lobby.onmessage = ({ data }) => {
      if (data?.k !== 'knock' || typeof data.from !== 'string' || this.conns.has(data.from)) return;
      const conn = new LocalConn(`${ROOM_PREFIX}${code}:${data.from}`, data.from);
      this._setupConn(conn, data.from);
      this.lobby.postMessage({ k: 'answer', to: data.from });
      conn.start();
    };
  }

  _joinLocal(code) {
    if (typeof BroadcastChannel === 'undefined') return Promise.resolve(false);
    return new Promise((resolve) => {
      const from = `local-${randomCode(10)}`;
      const lobby = new BroadcastChannel(ROOM_PREFIX + code);
      const conn = new LocalConn(`${ROOM_PREFIX}${code}:${from}`, 'host');
      const done = (ok) => {
        clearTimeout(timer);
        lobby.close();
        if (!ok) conn.ch.close();
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), LOCAL_KNOCK_MS);
      lobby.onmessage = ({ data }) => {
        if (data?.k !== 'answer' || data.to !== from) return;
        this._setupConn(conn, 'host');
        conn.start();
        done(true);
      };
      lobby.postMessage({ k: 'knock', from });
    });
  }

  async join(code, timeoutMs = 15000) {
    this.isHost = false;
    if (await this._joinLocal(code)) return this._startHeartbeat();
    return new Promise((resolve, reject) => {
      const peer = (this.peer = new Peer(undefined, this.peerOptions));
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.destroy();
        reject(err);
      };
      const timer = setTimeout(() => fail(Object.assign(new Error('Connection timed out'), { type: 'timeout' })), timeoutMs);
      peer.on('error', (err) => (settled ? this._emit('error', err) : fail(err)));
      peer.on('open', () => {
        const conn = peer.connect(ROOM_PREFIX + code, { reliable: true, serialization: 'raw' });
        // Fail fast when no network path exists instead of waiting for the timeout.
        const watchIce = setInterval(() => {
          const state = conn.peerConnection?.iceConnectionState;
          if (settled) clearInterval(watchIce);
          else if (state === 'failed') {
            clearInterval(watchIce);
            fail(Object.assign(new Error('No network path to the host'), { type: 'ice-failed' }));
          }
        }, 500);
        this._setupConn(conn, 'host', () => {
          settled = true;
          clearTimeout(timer);
          this._startHeartbeat();
          resolve();
        });
      });
    });
  }

  _setupConn(conn, id, onOpen) {
    conn.on('open', () => {
      this.conns.set(id, conn);
      this.lastSeen.set(id, Date.now());
      onOpen?.();
      this._emit('connect', id);
    });
    conn.on('data', (data) => {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE_SIZE) return;
      this.lastSeen.set(id, Date.now());
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || msg.t === '_hb') return;
      this._emit('message', id, msg);
    });
    conn.on('close', () => this._drop(id, conn));
    conn.on('error', (err) => this._emit('error', err));
  }

  _drop(id, conn) {
    if (this.conns.get(id) !== conn) return;
    this.conns.delete(id);
    this.lastSeen.delete(id);
    try {
      conn.close();
    } catch {}
    this._emit('disconnect', id);
  }

  // WebRTC doesn't always report closed tabs promptly, so detect silent peers ourselves.
  _startHeartbeat() {
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => {
      const now = Date.now();
      for (const [id, conn] of this.conns) {
        if (now - (this.lastSeen.get(id) ?? now) > TIMEOUT_MS) this._drop(id, conn);
        else if (conn.open) conn.send('{"t":"_hb"}');
      }
    }, HEARTBEAT_MS);
  }

  send(id, msg) {
    const conn = this.conns.get(id);
    if (conn && conn.open) conn.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  sendToHost(msg) {
    this.send('host', msg);
  }

  broadcast(msg, exceptId) {
    const data = typeof msg === 'string' ? msg : JSON.stringify(msg);
    for (const [id, conn] of this.conns) if (id !== exceptId && conn.open) conn.send(data);
  }

  destroy() {
    clearInterval(this.heartbeat);
    this.handlers = {};
    for (const conn of this.conns.values()) {
      try {
        conn.close();
      } catch {}
    }
    this.conns.clear();
    this.lobby?.close();
    this.lobby = null;
    if (this.peer && !this.peer.destroyed) this.peer.destroy();
  }
}
