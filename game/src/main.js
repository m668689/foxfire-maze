// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and win.
//
// ?seed=N fixes the mazes. ?shot=start|play|near|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
// ?selftest=1 plays a whole level with the autopilot in this page and reports the result
// in window.__selftest and the document title, so a headless browser can verify the game
// end to end (move, collect, reach the exit, win screen).

import { BEST_KEY_PREFIX, LEVELS, STEP } from './config.js';
import { createWorld, EVENT_WIN, EVENT_WISP, EVENT_LOCKED, EVENT_CAUGHT, distanceToExit } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { playBump, playGate, playWin, playWisp, toggleMute, unlockAudio } from './audio.js';
import { createRenderer, hitTest, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

function readBest(levelIndex) {
  try {
    const raw = window.localStorage.getItem(BEST_KEY_PREFIX + levelIndex);
    const value = Number.parseFloat(raw ?? '');
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function readBests() {
  return LEVELS.map((_, i) => readBest(i));
}

function saveBest(levelIndex, value) {
  try {
    window.localStorage.setItem(BEST_KEY_PREFIX + levelIndex, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  const bests = readBests();
  // Screenshot fix (Claude + ChatGPT P0): a staged win must write the best
  // time back before painting, or the win frame shows BEST --:-- next to a
  // "First clear" line. The win time IS this run's best.
  if (scene.screen === SCREEN_WIN && world.state.won) {
    const idx = world.state.levelIndex;
    const t = world.state.time;
    if (bests[idx] === null || t < bests[idx]) {
      bests[idx] = t;
      saveBest(idx, t);
    }
  }
  const best = bests[world.state.levelIndex];
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, bests, best, distanceToExit(world), false, scene.now);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => {
    const hit = hitTest(world.state, x, y);
    if (hit === null) return null;
    if (hit.type === 'level') {
      world.loadLevel(hit.index);
      return null;
    }
    return hit;
  });
  let screen = SCREEN_TITLE;
  let bests = readBests();
  let muted = false;
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function best() {
    return bests[world.state.levelIndex];
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Playing ${world.state.level.name}. Find the green gate.`);
  }

  function winGame() {
    screen = SCREEN_WIN;
    const t = world.state.time;
    if (best() === null || t < best()) {
      bests[world.state.levelIndex] = t;
      saveBest(world.state.levelIndex, t);
    }
    playGate();
    playWin();
    announce(`Level clear in ${t.toFixed(1)} seconds, ${world.state.moves} moves, ${world.state.wispsGot} wisps.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      muted = toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED || screen === SCREEN_WIN)) {
      world.reset();
      screen = SCREEN_PLAY;
      announce('Level restarted.');
      return;
    }
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) {
      unlockAudio();
      startGame();
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_WIN) {
      unlockAudio();
      if (world.state.levelIndex + 1 < LEVELS.length) {
        world.loadLevel(world.state.levelIndex + 1);
        bests = readBests();
        screen = SCREEN_PLAY;
        announce(`Playing ${world.state.level.name}.`);
      } else {
        startGame();
      }
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    const pick = input.takeLevelPick();
    if (pick >= 0 && pick < LEVELS.length) {
      world.loadLevel(pick);
      bests = readBests();
      if (screen === SCREEN_WIN || screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
      announce(`Level ${world.state.level.name} selected.`);
    }
    const click = input.takeClick();
    if (click !== null && screen === SCREEN_PLAY) {
      unlockAudio();
      world.walkTo(click);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, true);
      return;
    }
    for (const dir of input.takeSteps()) {
      if (screen !== SCREEN_PLAY) break;
      unlockAudio();
      if (!world.queueStep(dir.dx, dir.dy)) playBump();
    }
    const events = world.step(STEP, false);
    if (events & EVENT_WISP) playWisp();
    if (events & EVENT_LOCKED) playBump();
    if (events & EVENT_CAUGHT) { playBump(); announce('Caught by the shadow — back to the start, one wisp lost.'); }
    if (events & EVENT_WIN) winGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, bests, best(), distanceToExit(world), muted, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the timer run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Foxfire Maze. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (selftest) {
  // The self-test stages the end scene through the real autopilot and reports the outcome.
  const scene = stageShot('end', world);
  const { state } = world;
  const report = {
    screen: scene.screen,
    won: state.won,
    moves: state.moves,
    wispsGot: state.wispsGot,
    wispsTotal: state.wisps.length,
    time: Math.round(state.time * 100) / 100,
    level: state.level.name,
  };
  window.__selftest = report;
  document.title = `SELFTEST ${report.won ? 'PASS' : 'FAIL'} moves=${report.moves} wisps=${report.wispsGot}/${report.wispsTotal} time=${report.time}`;
  runShot('end');
} else if (shot) runShot(shot);
else runGame();
