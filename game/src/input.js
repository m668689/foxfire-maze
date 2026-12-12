// Keyboard and pointer input. Held keys queue single steps; one-shot presses (start,
// pause, restart, mute, level select) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. A click on the maze
// is handed to the loop as a target tile for click-to-move.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas, toTile) {
  let actions = 0;
  let steps = [];
  let click = null;
  let levelPick = -1;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) steps.push({ dx: 0, dy: -1 });
    else if (DOWN.has(event.code)) steps.push({ dx: 0, dy: 1 });
    else if (LEFT.has(event.code)) steps.push({ dx: -1, dy: 0 });
    else if (RIGHT.has(event.code)) steps.push({ dx: 1, dy: 0 });
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (event.code === 'Digit1') levelPick = 0;
    else if (event.code === 'Digit2') levelPick = 1;
    else if (event.code === 'Digit3') levelPick = 2;
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', () => {
    // Held keys queue one step per press; nothing is held, so keyup needs no state.
  });
  // A key released while the tab is hidden never sends keyup: drop the queue on blur.
  window.addEventListener('blur', () => {
    steps = [];
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const tile = toTile(x, y);
    if (tile !== null) click = tile;
    else actions |= ACTION_CONFIRM;
  });

  return {
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The queued step directions since the last call. */
    takeSteps() {
      const taken = steps;
      steps = [];
      return taken;
    },
    /** A maze tile the player clicked since the last call, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
    /** A level number key pressed since the last call, or -1. */
    takeLevelPick() {
      const taken = levelPick;
      levelPick = -1;
      return taken;
    },
  };
}
