// The game state: one level's maze, the fox, the wisps, the timer and the move counter.
// The fox moves cell to cell with a short smooth slide; keyboard steps and click-to-move
// paths both feed the same step queue, so the two controls can never disagree.

import { LEVELS, MOVE_SECONDS } from './config.js';
import { createRandom } from './random.js';
import { generateMaze, findPath, isFloor, TILE_FLOOR } from './maze.js';

export const EVENT_WISP = 1;
export const EVENT_WIN = 2;
export const EVENT_BUMP = 4;
export const EVENT_LOCKED = 8;
export const EVENT_CAUGHT = 16;

/** The exit gate is locked until every wisp is collected (merged P0). */
export function gateLocked(state) {
  return state.wispsGot < state.wisps.length;
}

/** Effective torch radius: Deepwood's lantern fades over time, floor 2.5. */
export function effectiveTorch(state) {
  if (state.level.mechanic === 'fading') {
    return Math.max(2.5, state.level.torch - state.time * 0.008);
  }
  return state.level.torch;
}

/** Par time for the timed badge: optimal route + wisp detours, with slack. */
export function parTime(state) {
  return (state.maze.solutionLength + state.wisps.length * 24) * MOVE_SECONDS * 1.4;
}

export function badgeFor(state) {
  const par = parTime(state);
  if (state.time <= par) return '★ Gold';
  if (state.time <= par * 1.5) return '★ Silver';
  return '★ Bronze';
}

/** Compass arrow toward the exit (8 directions), for the panel + fox needle. */
export function compassArrow(state) {
  const dx = state.maze.exit.x - state.player.x;
  const dy = state.maze.exit.y - state.player.y;
  const angle = Math.atan2(dy, dx); // 0 = east, +y = south (screen coords)
  const northBased = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
  return { arrow: northBased[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8], angle };
}

export function distanceBand(state) {
  const d = distanceToExit({ state });
  if (d < 0) return 'somewhere in the dark';
  if (d <= 6) return 'very close';
  if (d <= 20) return 'getting closer';
  if (d <= 50) return 'far';
  return 'very far';
}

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
    lockedBump: 0,
    patroller: null,
    caught: 0,
  };

  /** Grove patroller: ping-pong along the solution path, one tile per 0.65 s. */
  function buildPatroller(maze) {
    const path = findPath(maze.grid, maze.width, maze.height, maze.start, maze.exit);
    if (!path || path.length < 8) return null;
    const tiles = [{ ...maze.start }];
    let x = maze.start.x;
    let y = maze.start.y;
    for (let i = 0; i < path.length; i += 1) {
      x += path[i].dx;
      y += path[i].dy;
      if (i % 3 === 2 || i === path.length - 1) tiles.push({ x, y });
    }
    const mid = Math.floor(tiles.length / 2);
    return { tiles, idx: mid, dir: 1, timer: 0, x: tiles[mid].x, y: tiles[mid].y };
  }

  function dropOneWisp() {
    for (let i = state.wisps.length - 1; i >= 0; i -= 1) {
      if (state.wisps[i].got) {
        state.wisps[i].got = false;
        state.wispsGot -= 1;
        return true;
      }
    }
    return false;
  }

  function caughtByPatroller() {
    state.player = { x: state.maze.start.x, y: state.maze.start.y, px: state.maze.start.x, py: state.maze.start.y };
    state.queue = [];
    state.moving = null;
    state.bump = 0.3;
    state.caught += 1;
    dropOneWisp();
    revealAround(state.player.x, state.player.y);
  }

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
    state.lockedBump = 0;
    state.caught = 0;
    state.patroller = level.mechanic === 'patroller' ? buildPatroller(maze) : null;
    revealAround(maze.start.x, maze.start.y);
  }

  /** Mark the cells the torch reaches from (x, y) as visited: the map fills as you go. */
  function revealAround(x, y) {
    const torch = effectiveTorch(state);
    const r = Math.ceil(torch);
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (dx * dx + dy * dy > torch * torch) continue;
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

  /** Click-to-move: only to a tile the fox has already seen (visited) or that
   * the torch lights right now. Clicking the dark does nothing — the maze
   * must be explored, not auto-solved from the title screen. */
  function walkTo(tile) {
    const { grid, width, height } = state.maze;
    if (!isFloor(grid, width, tile.x, tile.y)) return false;
    const seen = state.visited.has(`${tile.x},${tile.y}`);
    const dx = tile.x - state.player.x;
    const dy = tile.y - state.player.y;
    const torch = effectiveTorch(state);
    if (!seen && dx * dx + dy * dy > torch * torch) return false;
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
    if (state.lockedBump > 0) state.lockedBump = Math.max(0, state.lockedBump - dt);
    if (titleMode || state.won) return events;
    if (state.started) state.time += dt;
    // Grove patroller advances on its own clock, even while the fox stands still.
    if (state.patroller !== null) {
      const p = state.patroller;
      p.timer += dt;
      if (p.timer >= 0.65) {
        p.timer = 0;
        p.idx += p.dir;
        if (p.idx >= p.tiles.length - 1) { p.idx = p.tiles.length - 1; p.dir = -1; }
        else if (p.idx <= 0) { p.idx = 0; p.dir = 1; }
        p.x = p.tiles[p.idx].x;
        p.y = p.tiles[p.idx].y;
        if (p.x === state.player.x && p.y === state.player.y) {
          caughtByPatroller();
          events |= EVENT_CAUGHT;
        }
      }
    }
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
        // Caught by the patroller the moment the fox steps onto its tile.
        if (state.patroller !== null && state.patroller.x === state.player.x && state.patroller.y === state.player.y) {
          caughtByPatroller();
          events |= EVENT_CAUGHT;
        } else if (state.player.x === state.maze.exit.x && state.player.y === state.maze.exit.y) {
          if (gateLocked(state)) {
            // The gate is locked: all wisps first. No win, just a rattle.
            state.lockedBump = 0.5;
            events |= EVENT_LOCKED;
          } else {
            state.won = true;
            events |= EVENT_WIN;
          }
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
