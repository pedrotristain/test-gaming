// Coin Arena: real-time movement example.
// Tweak anything in `config`; all game rules live in this file.

const config = {
  tickRate: 20, // host simulation/snapshot rate (per second)
  world: { width: 800, height: 500, background: '#0f1522', gridColor: '#18213a', gridSize: 40 },
  playerColors: ['#4fc3f7', '#ff8a65', '#aed581', '#ba68c8', '#ffd54f', '#f06292', '#4db6ac', '#e57373'],
  player: {
    radius: 16,
    speed: 220, // px/s
    dash: { speed: 650, duration: 0.18, cooldown: 1.5 },
  },
  coin: { count: 8, radius: 8, value: 1, color: '#ffd54a' },
  rules: { winScore: 15, resetDelay: 4 },
  controls: {
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
  },
};

const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const round1 = (v) => Math.round(v * 10) / 10;
const pressed = (keys, codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);

function randomPosition(margin = 30) {
  return { x: round1(rand(margin, config.world.width - margin)), y: round1(rand(margin, config.world.height - margin)) };
}

export default {
  id: 'coin-arena',
  name: 'Coin Arena',
  description: 'Move with WASD / arrows, Space to dash. First to collect 15 coins wins.',
  config,

  createInitialState() {
    return {
      players: {},
      coins: Array.from({ length: config.coin.count }, () => randomPosition()),
      winner: null,
      resetIn: 0,
    };
  },

  onPlayerJoin(state, player) {
    state.players[player.id] = { ...player, ...randomPosition(60), score: 0, dashTime: 0, cooldown: 0 };
  },

  onPlayerLeave(state, playerId) {
    delete state.players[playerId];
  },

  // Runs every frame on each browser; only changes are sent to the host.
  readInput({ keys }) {
    const c = config.controls;
    return { x: pressed(keys, c.right) - pressed(keys, c.left), y: pressed(keys, c.down) - pressed(keys, c.up) };
  },

  keyActions: { Space: 'dash' },

  // Discrete actions, executed on the host only. Always validate payloads.
  actions: {
    dash(state, playerId) {
      const p = state.players[playerId];
      if (!p || p.cooldown > 0 || state.winner) return;
      p.dashTime = config.player.dash.duration;
      p.cooldown = config.player.dash.cooldown;
    },
  },

  tick(state, dt, inputs, ctx) {
    if (state.winner) {
      state.resetIn = Math.max(0, state.resetIn - dt);
      if (state.resetIn === 0) {
        state.winner = null;
        for (const p of Object.values(state.players)) p.score = 0;
      }
      return;
    }

    const { radius, speed, dash } = config.player;
    const { width, height } = config.world;

    for (const p of Object.values(state.players)) {
      const input = inputs[p.id] || {};
      let dx = clamp(Number(input.x) || 0, -1, 1);
      let dy = clamp(Number(input.y) || 0, -1, 1);
      const len = Math.hypot(dx, dy);
      if (len > 1) (dx /= len), (dy /= len);

      const v = p.dashTime > 0 ? dash.speed : speed;
      p.dashTime = Math.max(0, round1(p.dashTime - dt) || 0);
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.x = round1(clamp(p.x + dx * v * dt, radius, width - radius));
      p.y = round1(clamp(p.y + dy * v * dt, radius, height - radius));

      state.coins.forEach((coin, i) => {
        if (state.winner || Math.hypot(coin.x - p.x, coin.y - p.y) > radius + config.coin.radius) return;
        p.score += config.coin.value;
        ctx.event('collect', { x: coin.x, y: coin.y, color: p.color });
        state.coins[i] = randomPosition();
        if (p.score >= config.rules.winScore) {
          state.winner = p.name;
          state.resetIn = config.rules.resetDelay;
        }
      });
    }
  },

  // Smooths movement between host snapshots on clients.
  interpolate(prev, next, alpha) {
    const players = {};
    for (const [id, p] of Object.entries(next.players)) {
      const q = prev.players[id];
      players[id] = q ? { ...p, x: q.x + (p.x - q.x) * alpha, y: q.y + (p.y - q.y) * alpha } : p;
    }
    return { ...next, players };
  },

  // Visual-only events (not part of synced state).
  onEvent(type, data, local) {
    if (type === 'collect') (local.effects ??= []).push({ ...data, at: performance.now() });
  },

  render(ctx, state, view) {
    const { width, height, background, gridColor, gridSize } = config.world;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = gridSize; x < width; x += gridSize) ctx.moveTo(x, 0), ctx.lineTo(x, height);
    for (let y = gridSize; y < height; y += gridSize) ctx.moveTo(0, y), ctx.lineTo(width, y);
    ctx.stroke();

    ctx.fillStyle = config.coin.color;
    for (const c of state.coins) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, config.coin.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    view.local.effects = (view.local.effects || []).filter((e) => view.now - e.at < 400);
    for (const e of view.local.effects) {
      const t = (view.now - e.at) / 400;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = e.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, config.coin.radius + t * 25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.font = '12px system-ui, sans-serif';
    for (const p of Object.values(state.players)) {
      if (p.dashTime > 0) {
        ctx.fillStyle = p.color + '55';
        ctx.beginPath();
        ctx.arc(p.x, p.y, config.player.radius + 8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, config.player.radius, 0, Math.PI * 2);
      ctx.fill();
      if (p.id === view.me) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.fillText(`${p.name} (${p.score})`, p.x, p.y - config.player.radius - 6);
    }

    ctx.textAlign = 'left';
    ctx.font = 'bold 14px system-ui, sans-serif';
    Object.values(state.players)
      .sort((a, b) => b.score - a.score)
      .forEach((p, i) => {
        ctx.fillStyle = p.color;
        ctx.fillText(`${i + 1}. ${p.name}: ${p.score}`, 10, 20 + i * 18);
      });

    if (state.winner) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, height / 2 - 40, width, 80);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 28px system-ui, sans-serif';
      ctx.fillText(`${state.winner} wins!`, width / 2, height / 2 + 2);
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText(`New round in ${Math.ceil(state.resetIn)}s`, width / 2, height / 2 + 26);
    }
  },
};
