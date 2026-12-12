// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Logical canvas size. Screenshots are taken at 1280x800 (canvas letterboxed vertically). */
export const FIELD = { width: 1280, height: 720 };

/** Header bar height; maze area below it, side panel to its right. */
export const HEADER = 64;
export const MAZE_AREA = { x: 16, y: 76, width: 936, height: 628 };
export const PANEL = { x: 968, y: 76, width: 296, height: 628 };

/** One step between neighbouring cells takes this long, in seconds. */
export const MOVE_SECONDS = 0.14;

/** The three levels: name, maze size in cells, wisps, torch radius in cells.
 * Each level has its own mechanic (merged Claude + ChatGPT P0):
 *  Meadow — tutorial: big torch, no enemy, gate still needs all wisps.
 *  Grove — a shadow patroller walks the solution path; touch sends the fox
 *    back to the start and drops one collected wisp.
 *  Deepwood — the lantern fades over time (torch shrinks to 2.5) and the win
 *    screen awards a par-time badge (Gold/Silver/Bronze). */
export const LEVELS = [
  { name: 'Meadow', sub: 'Lanterns in the tall grass', mechanic: 'tutorial', mechanicNote: 'Big torch · learn the ropes', cols: 15, rows: 11, wisps: 3, torch: 5.0 },
  { name: 'Grove', sub: 'Old roots, deeper dark', mechanic: 'patroller', mechanicNote: 'Shadow patroller · touch = back to start', cols: 21, rows: 15, wisps: 5, torch: 4.5 },
  { name: 'Deepwood', sub: 'The foxfire burns blue', mechanic: 'fading', mechanicNote: 'Lantern fades · beat the par time', cols: 29, rows: 21, wisps: 7, torch: 4.0 },
];

/** How much of a dead end gets opened into a loop (braiding): keeps mazes from being corridors only. */
export const BRAID_SHARE = 0.42;

export const PALETTE = {
  backdrop: '#141009',
  header: '#1d150a',
  floor: '#3a2c17',
  floorShade: '#2e2212',
  wall: '#241a0c',
  wallTop: '#6b4d1f',
  wallEdge: '#8a6428',
  panel: '#1e160b',
  panelEdge: '#4a3413',
  text: '#f5e8c8',
  muted: '#b39b62',
  accent: '#ffb347',
  fox: '#e8823a',
  foxDark: '#b85c1e',
  wisp: '#7fe7d4',
  exit: '#58e6a4',
  exitCore: '#c8ffe6',
  danger: '#e5534b',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best time per level is kept between visits (this browser only). */
export const BEST_KEY_PREFIX = 'foxfire-maze.best.';
