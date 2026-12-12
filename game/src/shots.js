// The screenshot scenes behind ?shot=start|play|near|end. Each one plays the real rules
// forward from a fresh level, steered by a simple autopilot (breadth-first search to the
// nearest uncollected wisp, then to the exit), so the frame is what a real game looks like
// and the same seed always gives the same frame.

import { STEP } from './config.js';
import { findPath } from './maze.js';
import { EVENT_WIN, distanceToExit } from './world.js';
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

/** One autopilot tick: if the fox is idle, queue the next step toward the target. */
function autopilotTick(world) {
  const { state } = world;
  if (state.moving !== null || state.queue.length > 0 || state.won) return;
  let target = null;
  let best = Infinity;
  for (const wisp of state.wisps) {
    if (wisp.got) continue;
    const path = findPath(state.maze.grid, state.maze.width, state.maze.height, state.player, wisp);
    if (path !== null && path.length < best) {
      best = path.length;
      target = path;
    }
  }
  if (target === null) {
    target = findPath(state.maze.grid, state.maze.width, state.maze.height, state.player, state.maze.exit);
  }
  if (target !== null && target.length > 0) world.queueStep(target[0].dx, target[0].dy);
}

/** Run the world forward until `stop` says so, or 20,000 steps pass (a safety cap). */
function runUntil(world, stop) {
  for (let i = 0; i < 20000; i += 1) {
    autopilotTick(world);
    const events = world.step(STEP, false);
    if (events & EVENT_WIN) return true;
    if (stop(world)) return false;
  }
  return false;
}

/**
 * Set `world` to the named scene (start, play, near or end; any other name is start) and
 * return the screen to draw over it. `now` is the frozen animation time for the frame.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'near' && name !== 'end') {
    // Title: the fox waits at the start, lantern lit, a few steps of ambience.
    for (let i = 0; i < 5 / STEP; i += 1) world.step(STEP, true);
    return { screen: SCREEN_TITLE, now: 6.0 };
  }
  const total = world.state.maze.solutionLength + world.state.wisps.length * 6;
  if (name === 'play') {
    // Mid-play: well into the run, fog revealed along the way, two wisps in
    // hand and the gate compass pointing on — a frame that looks played, not lost.
    runUntil(world, (w) => (w.state.moves >= Math.floor(total * 0.45) && w.state.wispsGot >= 2)
      || w.state.moves >= Math.floor(total * 0.95));
    return { screen: SCREEN_PLAY, now: 6.0 };
  }
  if (name === 'near') {
    // Two steps from the gate, the green glow in sight.
    runUntil(world, (w) => distanceToExit(w) <= 2);
    return { screen: SCREEN_PLAY, now: 6.0 };
  }
  // End: the whole run, wisps and all, to the win screen.
  runUntil(world, () => false);
  return { screen: world.state.won ? SCREEN_WIN : SCREEN_PLAY, now: 6.0 };
}
