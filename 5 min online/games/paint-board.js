// Paint Board: turn-free collaborative canvas showing pointer-driven actions.

const config = {
  tickRate: 10,
  world: { width: 800, height: 500, background: '#1b1b1b' },
  grid: { cols: 40, rows: 25, lineColor: '#2a2a2a' },
};

const cellSize = { w: config.world.width / config.grid.cols, h: config.world.height / config.grid.rows };
const cellCount = config.grid.cols * config.grid.rows;

function cellAt(pointer) {
  const col = Math.floor(pointer.x / cellSize.w);
  const row = Math.floor(pointer.y / cellSize.h);
  if (col < 0 || row < 0 || col >= config.grid.cols || row >= config.grid.rows) return -1;
  return row * config.grid.cols + col;
}

const validCell = (i) => Number.isInteger(i) && i >= 0 && i < cellCount;

export default {
  id: 'paint-board',
  name: 'Paint Board',
  description: 'Click/drag to paint, right-click or Shift to erase, C clears the board.',
  config,

  createInitialState() {
    return { cells: Array(cellCount).fill('') };
  },

  keyActions: { KeyC: 'clear' },

  // May return one action, an array of actions, or null.
  pointerAction(pointer, { phase, keys, local }) {
    const i = cellAt(pointer);
    if (i < 0) return null;
    const erase = pointer.button === 2 || keys.has('ShiftLeft') || keys.has('ShiftRight');
    const name = erase ? 'erase' : 'paint';
    const col = i % config.grid.cols;
    const row = Math.floor(i / config.grid.cols);
    const last = phase === 'move' ? local.lastCell : null;
    local.lastCell = { col, row };
    if (!last) return { name, payload: { i } };
    if (last.col === col && last.row === row) return null;

    // Fill the cells between pointer samples so fast strokes have no gaps.
    const steps = Math.max(Math.abs(col - last.col), Math.abs(row - last.row));
    const actions = [];
    for (let s = 1; s <= steps; s++) {
      const c = Math.round(last.col + ((col - last.col) * s) / steps);
      const r = Math.round(last.row + ((row - last.row) * s) / steps);
      actions.push({ name, payload: { i: r * config.grid.cols + c } });
    }
    return actions;
  },

  actions: {
    paint(state, playerId, { i }, ctx) {
      const player = ctx.getPlayer(playerId);
      if (validCell(i) && player) state.cells[i] = player.color;
    },
    erase(state, _playerId, { i }) {
      if (validCell(i)) state.cells[i] = '';
    },
    clear(state, playerId, _payload, ctx) {
      state.cells.fill('');
      ctx.event('cleared', { by: ctx.getPlayer(playerId)?.name });
    },
  },

  onEvent(type, data, local) {
    if (type === 'cleared') local.flash = { at: performance.now(), by: data.by };
  },

  render(ctx, state, view) {
    const { width, height, background } = config.world;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    state.cells.forEach((color, i) => {
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect((i % config.grid.cols) * cellSize.w, Math.floor(i / config.grid.cols) * cellSize.h, cellSize.w, cellSize.h);
    });

    ctx.strokeStyle = config.grid.lineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < config.grid.cols; c++) ctx.moveTo(c * cellSize.w, 0), ctx.lineTo(c * cellSize.w, height);
    for (let r = 1; r < config.grid.rows; r++) ctx.moveTo(0, r * cellSize.h), ctx.lineTo(width, r * cellSize.h);
    ctx.stroke();

    const hover = cellAt(view.pointer);
    if (hover >= 0) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.strokeRect((hover % config.grid.cols) * cellSize.w, Math.floor(hover / config.grid.cols) * cellSize.h, cellSize.w, cellSize.h);
    }

    const flash = view.local.flash;
    if (flash && view.now - flash.at < 1500) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Board cleared by ${flash.by ?? 'someone'}`, width / 2, 30);
    }
  },
};
