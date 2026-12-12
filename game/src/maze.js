// Seeded maze generation: recursive backtracker over a cell grid, then braiding (opening a
// share of dead ends into loops) so no level is a single corridor of dead ends. The grid is
// tiles: 1 is a wall, 0 is a floor. Cells sit at odd tile coordinates.
//
// Also the pathfinding the game and its autopilot share: breadth-first search over floor
// tiles, used for click-to-move, for the exit placement (farthest cell from the start) and
// for the wisps (far dead ends).

import { BRAID_SHARE } from './config.js';

export const TILE_WALL = 1;
export const TILE_FLOOR = 0;

export const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
  { dx: 1, dy: 0, name: 'right' },
];

/**
 * Generate a maze for `cols` x `rows` cells from `random`. Returns the tile grid, the start
 * cell, the exit cell (the farthest floor cell from the start), the wisp cells and the
 * solution length in cells, so the game can tell the player how far the exit lies.
 */
export function generateMaze(cols, rows, random, wispCount) {
  const w = cols * 2 + 1;
  const h = rows * 2 + 1;
  const grid = new Uint8Array(w * h).fill(TILE_WALL);
  const at = (x, y) => grid[y * w + x];
  const set = (x, y, v) => { grid[y * w + x] = v; };

  // Recursive backtracker, iterative so deep mazes never blow the stack.
  const visited = new Uint8Array(cols * rows);
  const stack = [{ cx: 0, cy: 0 }];
  visited[0] = 1;
  set(1, 1, TILE_FLOOR);
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const neighbours = [];
    for (const d of DIRS) {
      const nx = cur.cx + d.dx;
      const ny = cur.cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || visited[ny * cols + nx]) continue;
      neighbours.push({ cx: nx, cy: ny, d });
    }
    if (neighbours.length === 0) {
      stack.pop();
      continue;
    }
    const next = neighbours[Math.floor(random() * neighbours.length)];
    visited[next.cy * cols + next.cx] = 1;
    set(cur.cx * 2 + 1 + next.d.dx, cur.cy * 2 + 1 + next.d.dy, TILE_FLOOR);
    set(next.cx * 2 + 1, next.cy * 2 + 1, TILE_FLOOR);
    stack.push({ cx: next.cx, cy: next.cy });
  }

  // Braid: open one wall of a share of the dead ends, turning them into loops.
  const deadEnds = [];
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const open = DIRS.filter((d) => {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        return nx >= 0 && ny >= 0 && nx < cols && ny < rows && at(nx * 2 + 1, ny * 2 + 1) === TILE_FLOOR;
      });
      if (open.length === 1) deadEnds.push({ cx, cy, only: open[0] });
    }
  }
  for (const end of deadEnds) {
    if (random() > BRAID_SHARE) continue;
    const closed = DIRS.filter((d) => d !== end.only && !(end.cx + d.dx < 0 || end.cy + d.dy < 0 || end.cx + d.dx >= cols || end.cy + d.dy >= rows));
    if (closed.length === 0) continue;
    const pick = closed[Math.floor(random() * closed.length)];
    set(end.cx * 2 + 1 + pick.dx, end.cy * 2 + 1 + pick.dy, TILE_FLOOR);
  }

  const start = { x: 1, y: 1 };
  const dist = bfsDistances(grid, w, h, start);
  // Exit: the farthest floor tile from the start.
  let exit = { x: 1, y: 1 };
  let best = -1;
  for (let y = 1; y < h; y += 2) {
    for (let x = 1; x < w; x += 2) {
      const d = dist[y * w + x];
      if (d > best) {
        best = d;
        exit = { x, y };
      }
    }
  }
  // Wisps: the farthest dead ends from the start, spread out so no two sit side by side.
  const ends = [];
  for (let y = 1; y < h; y += 2) {
    for (let x = 1; x < w; x += 2) {
      if (x === start.x && y === start.y) continue;
      if (x === exit.x && y === exit.y) continue;
      const open = DIRS.filter((d) => at(x + d.dx, y + d.dy) === TILE_FLOOR);
      if (open.length === 1) ends.push({ x, y, d: dist[y * w + x] });
    }
  }
  ends.sort((a, b) => b.d - a.d);
  const wisps = [];
  // One early wisp, about 40% of the way out: an early reward, not only far ones.
  if (ends.length > 0) {
    const maxD = ends[0].d;
    let early = ends[0];
    let earlyGap = Infinity;
    for (const end of ends) {
      const gap = Math.abs(end.d - maxD * 0.4);
      if (gap < earlyGap) {
        earlyGap = gap;
        early = end;
      }
    }
    wisps.push({ x: early.x, y: early.y });
  }
  for (const end of ends) {
    if (wisps.length >= wispCount) break;
    if (wisps.some((p) => p.x === end.x && p.y === end.y)) continue;
    if (wisps.some((p) => Math.abs(p.x - end.x) + Math.abs(p.y - end.y) < 4)) continue;
    wisps.push({ x: end.x, y: end.y });
  }
  // A tiny maze may not hold enough far dead ends; fill the rest with far floor tiles.
  if (wisps.length < wispCount) {
    const far = [];
    for (let y = 1; y < h; y += 2) {
      for (let x = 1; x < w; x += 2) {
        if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
        if (wisps.some((p) => p.x === x && p.y === y)) continue;
        far.push({ x, y, d: dist[y * w + x] });
      }
    }
    far.sort((a, b) => b.d - a.d);
    for (const tile of far) {
      if (wisps.length >= wispCount) break;
      if (wisps.some((p) => Math.abs(p.x - tile.x) + Math.abs(p.y - tile.y) < 4)) continue;
      wisps.push({ x: tile.x, y: tile.y });
    }
  }

  return { grid, width: w, height: h, start, exit, wisps, solutionLength: best };
}

/** Breadth-first distances from `from` over floor tiles; -1 where unreachable. */
export function bfsDistances(grid, w, h, from) {
  const dist = new Int32Array(w * h).fill(-1);
  const queue = [from];
  dist[from.y * w + from.x] = 0;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    const d = dist[cur.y * w + cur.x];
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny * w + nx] !== TILE_FLOOR || dist[ny * w + nx] !== -1) continue;
      dist[ny * w + nx] = d + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Shortest path of directions from `from` to `to` over floor tiles, or null. */
export function findPath(grid, w, h, from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Int32Array(w * h).fill(-1);
  const queue = [from];
  prev[from.y * w + from.x] = from.y * w + from.x;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    if (cur.x === to.x && cur.y === to.y) break;
    for (const dir of DIRS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny * w + nx] !== TILE_FLOOR || prev[ny * w + nx] !== -1) continue;
      prev[ny * w + nx] = cur.y * w + cur.x;
      queue.push({ x: nx, y: ny });
    }
  }
  if (prev[to.y * w + to.x] === -1) return null;
  const path = [];
  let cur = to;
  while (!(cur.x === from.x && cur.y === from.y)) {
    const p = prev[cur.y * w + cur.x];
    const px = p % w;
    const py = Math.floor(p / w);
    path.push({ dx: cur.x - px, dy: cur.y - py });
    cur = { x: px, y: py };
  }
  path.reverse();
  return path;
}

/** True when the tile at (x, y) is floor. */
export function isFloor(grid, w, x, y) {
  return x >= 0 && y >= 0 && x < w && y < grid.length / w && grid[y * w + x] === TILE_FLOOR;
}
