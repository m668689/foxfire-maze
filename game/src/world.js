// The game state: one level's maze, the fox, the wisps, the timer and the move counter.
// The fox moves cell to cell with a short smooth slide; keyboard steps and click-to-move
// paths both feed the same step queue, so the two controls can never disagree.

import { LEVELS, MOVE_SECONDS } from './config.js';
import { createRandom } from './random.js';
import { generateMaze, findPath, isFloor, TILE_FLOOR } from './maze.js';

export const EVENT_WISP = 1;
export const EVENT_WIN = 2;
export const EVENT_BUMP = 4;

/** Build a fresh world for `levelIndex` (0-based) from `seed`. */
export function createWorld(seed) {
  const state = {
    seed,
    levelIndex: 0,
    maze: null,
    level: LEVELS[0],
    player: { x: 1, y: 1, px: 1, py: 1 },
    queue: [],
    moving: null,
    wisps: [],
    wispsGot: 0,
    moves: 0,
    time: 0,
    started: false,
    won: false,
    visited: new Set(),
    bump: 0,
  };

  function loadLevel(index) {
    const level = LEVELS[index];
    const random = createRandom((state.seed ^ Math.imul(index + 1, 2654435761)) >>> 0);
    const maze = generateMaze(level.cols, level.rows, random, level.wisps);
    state.levelIndex = index;
    state.level = level;
    state.maze = maze;
    state.player = { x: maze.start.x, y: maze.start.y, px: maze.start.x, py: maze.start.y };
    state.queue = [];
    state.moving = null;
    state.wisps = maze.wisps.map((w) => ({ ...w, got: false }));
    state.wispsGot = 0;
    state.moves = 0;
    state.time = 0;
    state.started = false;
    state.won = false;
    state.visited = new Set();
    state.bump = 0;
    revealAround(maze.start.x, maze.start.y);
  }

  /** Mark the cells the torch reaches from (x, y) as visited: the map fills as you go. */
  function revealAround(x, y) {
    const r = Math.ceil(state.level.torch);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dy * dy > state.level.torch * state.level.torch) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= state.maze.width || ny >= state.maze.height) continue;
        state.visited.add(`${nx},${ny}`);
      }
    }
  }

  /** Queue one step in (dx, dy); returns false when the step runs into a wall. */
  function queueStep(dx, dy) {
    const { grid, width } = state.maze;
    const nx = state.player.x + dx;
    const ny = state.player.y + dy;
    if (!isFloor(grid, width, nx, ny)) {
      state.bump = 0.18;
      return false;
    }
    state.queue.push({ dx, dy });
    return true;
  }

  /** Click-to-move: walk the shortest path to `tile`, replacing any queued steps. */
  function walkTo(tile) {
    const { grid, width, height } = state.maze;
    if (!isFloor(grid, width, tile.x, tile.y)) return false;
    const path = findPath(grid, width, height, state.player, tile);
    if (path === null || path.length === 0) return false;
    state.queue = path;
    return true;
  }

  function collectWisp() {
    for (const wisp of state.wisps) {
      if (!wisp.got && wisp.x === state.player.x && wisp.y === state.player.y) {
        wisp.got = true;
        state.wispsGot += 1;
        return true;
      }
    }
    return false;
  }

  /**
   * Advance the world by `dt` seconds. `titleMode` keeps the maze still for the title
   * backdrop (no timer, no movement). Returns an EVENT_* bitmask.
   */
  function step(dt, titleMode) {
    let events = 0;
    if (state.bump > 0) state.bump = Math.max(0, state.bump - dt);
    if (titleMode || state.won) return events;
    if (state.started) state.time += dt;
    if (state.moving === null && state.queue.length > 0) {
      const next = state.queue.shift();
      const nx = state.player.x + next.dx;
      const ny = state.player.y + next.dy;
      if (isFloor(state.maze.grid, state.maze.width, nx, ny)) {
        state.moving = { fromX: state.player.x, fromY: state.player.y, toX: nx, toY: ny, t: 0 };
        state.player.x = nx;
        state.player.y = ny;
        state.moves += 1;
        if (!state.started) state.started = true;
        revealAround(nx, ny);
      }
    }
    if (state.moving !== null) {
      state.moving.t += dt / MOVE_SECONDS;
      const t = Math.min(1, state.moving.t);
      // Ease out: quick to leave, soft to land.
      const e = 1 - (1 - t) * (1 - t);
      state.player.px = state.moving.fromX + (state.moving.toX - state.moving.fromX) * e;
      state.player.py = state.moving.fromY + (state.moving.toY - state.moving.fromY) * e;
      if (state.moving.t >= 1) {
        state.player.px = state.moving.toX;
        state.player.py = state.moving.toY;
        state.moving = null;
        if (collectWisp()) events |= EVENT_WISP;
        if (state.player.x === state.maze.exit.x && state.player.y === state.maze.exit.y) {
          state.won = true;
          events |= EVENT_WIN;
        }
      }
    }
    return events;
  }

  function reset() {
    loadLevel(state.levelIndex);
  }

  loadLevel(0);
  return {
    state,
    loadLevel,
    queueStep,
    walkTo,
    step,
    reset,
    revealAround,
  };
}

/** The fox's cell distance (BFS) to the exit: how far the run still has to go. */
export function distanceToExit(world) {
  const { grid, width, height } = world.state.maze;
  const path = findPath(grid, width, height, world.state.player, world.state.maze.exit);
  return path === null ? -1 : path.length;
}
