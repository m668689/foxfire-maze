// The renderer: one canvas, one fixed 1280x720 logical scene, scaled to the window. It
// paints the lantern-lit maze, the fog of war, the fox, the wisps, the glowing exit gate,
// the header HUD and the side panel with the minimap that fills as you go. Every animation
// phase comes from the `now` argument, so a screenshot scene can freeze it at a fixed time.

import { FIELD, HEADER, LEVELS, MAZE_AREA, PALETTE, PANEL, FONT } from './config.js';
import { cellShade } from './random.js';
import { TILE_FLOOR } from './maze.js';
import { badgeFor, compassArrow, distanceBand, effectiveTorch, gateLocked, parTime } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';

/** Pixel geometry of one level's maze inside the maze area. */
export function mazeGeometry(maze) {
  const cell = Math.floor(Math.min(MAZE_AREA.width / maze.width, MAZE_AREA.height / maze.height));
  const w = cell * maze.width;
  const h = cell * maze.height;
  const ox = MAZE_AREA.x + (MAZE_AREA.width - w) / 2;
  const oy = MAZE_AREA.y + (MAZE_AREA.height - h) / 2;
  return { cell, ox, oy, w, h };
}

function tileCenter(geo, x, y) {
  return { x: geo.ox + (x + 0.5) * geo.cell, y: geo.oy + (y + 0.5) * geo.cell };
}

function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function fitCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return dpr;
  }

  function drawHeader(state, best, muted) {
    ctx.fillStyle = PALETTE.header;
    ctx.fillRect(0, 0, FIELD.width, HEADER);
    ctx.fillStyle = PALETTE.wallEdge;
    ctx.fillRect(0, HEADER - 2, FIELD.width, 2);
    // Little fox face as the logo.
    ctx.fillStyle = PALETTE.fox;
    ctx.beginPath();
    ctx.moveTo(28, 22);
    ctx.lineTo(36, 34);
    ctx.lineTo(20, 34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(52, 22);
    ctx.lineTo(60, 34);
    ctx.lineTo(44, 34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(40, 38, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.beginPath();
    ctx.arc(40, 43, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1206';
    ctx.beginPath();
    ctx.arc(35, 36, 2, 0, Math.PI * 2);
    ctx.arc(45, 36, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 26px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FOXFIRE MAZE', 72, 33);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`— ${state.level.name} · ${state.level.sub}`, 268, 34);

    const stats = [
      ['TIME', formatTime(state.time)],
      ['MOVES', String(state.moves)],
      ['WISPS', `${state.wispsGot}/${state.wisps.length}`],
      ['BEST', best === null ? '--:--' : formatTime(best)],
    ];
    let x = FIELD.width - 24;
    ctx.textAlign = 'right';
    for (let i = stats.length - 1; i >= 0; i -= 1) {
      const [label, value] = stats[i];
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 11px ${FONT}`;
      ctx.fillText(label, x, 22);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(value, x, 44);
      x -= 118;
    }
    if (muted) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `13px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText('muted (M)', FIELD.width - 118, 60);
    }
  }

  function brightnessAt(state, x, y) {
    const dx = x - state.player.x;
    const dy = y - state.player.y;
    const d2 = dx * dx + dy * dy;
    const torch = effectiveTorch(state);
    if (d2 <= torch * torch) return 1;
    if (state.visited.has(`${x},${y}`)) return 0.45;
    return 0.12;
  }

  function drawMaze(state, now) {
    const { maze } = state;
    const geo = mazeGeometry(maze);
    const { cell } = geo;
    // Floor and walls, lit by the torch, dim where visited, near-black where unseen.
    for (let y = 0; y < maze.height; y += 1) {
      for (let x = 0; x < maze.width; x += 1) {
        const px = geo.ox + x * cell;
        const py = geo.oy + y * cell;
        const bright = brightnessAt(state, x, y);
        if (maze.grid[y * maze.width + x] === TILE_FLOOR) {
          const v = 0.82 + cellShade(state.seed, x, y) * 0.36;
          ctx.fillStyle = shade(PALETTE.floor, bright * v);
          ctx.fillRect(px, py, cell, cell);
          if (bright > 0.2 && cell >= 10) {
            ctx.fillStyle = `rgba(255,190,90,${0.05 * bright})`;
            ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
          }
        } else {
          ctx.fillStyle = shade(PALETTE.wall, Math.max(0.12, bright));
          ctx.fillRect(px, py, cell, cell);
          if (bright >= 1 && y + 1 < maze.height && maze.grid[(y + 1) * maze.width + x] === TILE_FLOOR) {
            ctx.fillStyle = PALETTE.wallTop;
            ctx.fillRect(px, py + cell - Math.max(2, cell * 0.14), cell, Math.max(2, cell * 0.14));
          }
        }
      }
    }
    // The exit gate: a short stub of light, not a wall-high beam — the gate is
    // a place you walk to, and the compass (panel + fox needle) points the way.
    // Locked (wisps missing) the gate burns amber; open, it burns green.
    const locked = gateLocked(state);
    const exitC = tileCenter(geo, maze.exit.x, maze.exit.y);
    const exitBright = brightnessAt(state, maze.exit.x, maze.exit.y);
    const beamAlpha = exitBright >= 1 ? 0.32 : 0.08;
    const beamColor = locked ? '255,176,66' : '88,230,164';
    const beamTop = exitC.y - cell * 2.4;
    const beam = ctx.createLinearGradient(0, exitC.y, 0, beamTop);
    beam.addColorStop(0, `rgba(${beamColor},${beamAlpha})`);
    beam.addColorStop(1, `rgba(${beamColor},0)`);
    ctx.fillStyle = beam;
    ctx.fillRect(exitC.x - cell * 0.45, beamTop, cell * 0.9, exitC.y - beamTop);
    // Exit arch: two posts and a curved top over the portal.
    const pulse = 0.75 + 0.25 * Math.sin(now * 2.2);
    const pr = cell * (0.42 + 0.08 * Math.sin(now * 2.2));
    ctx.strokeStyle = shade(locked ? '#ffb347' : PALETTE.exit, Math.max(0.35, exitBright));
    ctx.lineWidth = Math.max(2, cell * 0.08);
    ctx.beginPath();
    ctx.arc(exitC.x, exitC.y, pr + cell * 0.28, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = shade(locked ? '#8a6428' : PALETTE.wallTop, Math.max(0.4, exitBright));
    ctx.fillRect(exitC.x - pr - cell * 0.3, exitC.y - cell * 0.1, cell * 0.14, cell * 0.6);
    ctx.fillRect(exitC.x + pr + cell * 0.16, exitC.y - cell * 0.1, cell * 0.14, cell * 0.6);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(exitC.x, exitC.y, 0, exitC.x, exitC.y, cell * 2.2);
    glow.addColorStop(0, `rgba(${beamColor},${0.4 * pulse * Math.max(0.3, exitBright)})`);
    glow.addColorStop(1, `rgba(${beamColor},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(exitC.x, exitC.y, cell * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = shade(locked ? '#ffb347' : PALETTE.exit, Math.max(0.25, exitBright));
    ctx.beginPath();
    ctx.arc(exitC.x, exitC.y, Math.max(3, pr), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = locked ? '#7a4d00' : PALETTE.exitCore;
    ctx.beginPath();
    ctx.arc(exitC.x, exitC.y, Math.max(2, pr * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(200,255,230,${0.65 * Math.max(0.3, exitBright)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(exitC.x, exitC.y, Math.max(4, pr + 5 + 3 * Math.sin(now * 2.2)), 0, Math.PI * 2);
    ctx.stroke();
    // Padlock on a locked gate: shackle + body above the portal.
    if (locked) {
      const lx = exitC.x;
      const ly = exitC.y - pr - cell * 0.55;
      ctx.strokeStyle = '#ffd88a';
      ctx.lineWidth = Math.max(1.5, cell * 0.06);
      ctx.beginPath();
      ctx.arc(lx, ly, cell * 0.16, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#ffb347';
      ctx.fillRect(lx - cell * 0.2, ly - cell * 0.02, cell * 0.4, cell * 0.32);
    }
    // Wisps: bobbing foxfire orbs, hidden until their cell is found.
    state.wisps.forEach((wisp, i) => {
      if (wisp.got) return;
      const bright = brightnessAt(state, wisp.x, wisp.y);
      if (bright < 0.4) return;
      const c = tileCenter(geo, wisp.x, wisp.y);
      const bob = Math.sin(now * 2 + i * 1.7) * cell * 0.08;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const wg = ctx.createRadialGradient(c.x, c.y + bob, 0, c.x, c.y + bob, cell * 1.1);
      wg.addColorStop(0, 'rgba(127,231,212,0.55)');
      wg.addColorStop(1, 'rgba(127,231,212,0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, cell * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = PALETTE.wisp;
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, Math.max(2.5, cell * 0.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, Math.max(1.2, cell * 0.08), 0, Math.PI * 2);
      ctx.fill();
    });
    // Grove patroller: a shadow that walks the solution path. Drawn as a dark
    // orb with two pale eyes, only when its cell is lit.
    if (state.patroller) {
      const p = state.patroller;
      const bright = brightnessAt(state, p.x, p.y);
      if (bright >= 0.4) {
        const c = tileCenter(geo, p.x, p.y);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pg = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, cell * 1.2);
        pg.addColorStop(0, 'rgba(150,80,220,0.45)');
        pg.addColorStop(1, 'rgba(150,80,220,0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(c.x, c.y, cell * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#2a1245';
        ctx.beginPath();
        ctx.arc(c.x, c.y, Math.max(3, cell * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8d5ff';
        ctx.beginPath();
        ctx.arc(c.x - cell * 0.11, c.y - cell * 0.06, Math.max(1.2, cell * 0.06), 0, Math.PI * 2);
        ctx.arc(c.x + cell * 0.11, c.y - cell * 0.06, Math.max(1.2, cell * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawPlayer(state, now) {
    const geo = mazeGeometry(state.maze);
    const { cell } = geo;
    const px = geo.ox + (state.player.px + 0.5) * cell;
    const py = geo.oy + (state.player.py + 0.5) * cell;
    const jitter = state.bump > 0 ? Math.sin(now * 90) * 2.5 * state.bump : 0;
    const bob = state.moving !== null ? Math.sin(now * 22) * cell * 0.03 : 0;
    const r = cell * 0.36;
    // Lantern light around the fox.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(px, py, 0, px, py, cell * state.level.torch * 0.62);
    glow.addColorStop(0, 'rgba(255,176,66,0.20)');
    glow.addColorStop(0.6, 'rgba(255,150,40,0.07)');
    glow.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, py, cell * state.level.torch * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Tail.
    ctx.fillStyle = PALETTE.foxDark;
    ctx.beginPath();
    ctx.moveTo(px - r * 0.6, py + r * 0.3 + bob);
    ctx.lineTo(px - r * 1.7, py - r * 0.4 + bob);
    ctx.lineTo(px - r * 1.2, py + r * 0.9 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.beginPath();
    ctx.moveTo(px - r * 1.7, py - r * 0.4 + bob);
    ctx.lineTo(px - r * 1.35, py - r * 0.1 + bob);
    ctx.lineTo(px - r * 1.5, py + r * 0.35 + bob);
    ctx.closePath();
    ctx.fill();
    // Ears.
    ctx.fillStyle = PALETTE.fox;
    ctx.beginPath();
    ctx.moveTo(px - r * 0.7, py - r * 0.5 + bob);
    ctx.lineTo(px - r * 0.95, py - r * 1.25 + bob);
    ctx.lineTo(px - r * 0.15, py - r * 0.85 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(px + r * 0.7, py - r * 0.5 + bob);
    ctx.lineTo(px + r * 0.95, py - r * 1.25 + bob);
    ctx.lineTo(px + r * 0.15, py - r * 0.85 + bob);
    ctx.closePath();
    ctx.fill();
    // Body and face.
    ctx.beginPath();
    ctx.arc(px + jitter, py + bob, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.beginPath();
    ctx.arc(px + jitter, py + r * 0.35 + bob, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1206';
    ctx.beginPath();
    ctx.arc(px - r * 0.38 + jitter, py - r * 0.1 + bob, Math.max(1.2, r * 0.11), 0, Math.PI * 2);
    ctx.arc(px + r * 0.38 + jitter, py - r * 0.1 + bob, Math.max(1.2, r * 0.11), 0, Math.PI * 2);
    ctx.fill();
    // Compass needle above the fox: points toward the exit gate.
    const { angle } = compassArrow(state);
    const nx = px + Math.cos(angle) * r * 1.9;
    const ny = py + Math.sin(angle) * r * 1.9 - r * 0.4;
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(angle);
    ctx.fillStyle = gateLocked(state) ? PALETTE.accent : PALETTE.exit;
    ctx.beginPath();
    ctx.moveTo(r * 0.55, 0);
    ctx.lineTo(-r * 0.35, -r * 0.28);
    ctx.lineTo(-r * 0.35, r * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPanel(state, best, distance, muted) {
    const { maze } = state;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(PANEL.x + 0.5, PANEL.y + 0.5, PANEL.width - 1, PANEL.height - 1);
    let y = PANEL.y + 14;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAP — FILLS AS YOU GO', PANEL.x + 14, y);
    y += 20;
    // Minimap.
    const mapCell = Math.min(9, Math.floor(264 / maze.width), Math.floor(264 / maze.height));
    const mapW = mapCell * maze.width;
    const mapH = mapCell * maze.height;
    const mapX = PANEL.x + (PANEL.width - mapW) / 2;
    const mapY = y;
    ctx.fillStyle = '#0d0903';
    ctx.fillRect(mapX - 4, mapY - 4, mapW + 8, mapH + 8);
    for (let ty = 0; ty < maze.height; ty += 1) {
      for (let tx = 0; tx < maze.width; tx += 1) {
        if (maze.grid[ty * maze.width + tx] !== TILE_FLOOR) continue;
        const key = `${tx},${ty}`;
        if (!state.visited.has(key)) continue;
        const bright = brightnessAt(state, tx, ty) >= 1 ? 1 : 0.5;
        ctx.fillStyle = bright >= 1 ? '#c98f3d' : '#6b5326';
        ctx.fillRect(mapX + tx * mapCell, mapY + ty * mapCell, mapCell - 0.5, mapCell - 0.5);
      }
    }
    const exitBright = brightnessAt(state, maze.exit.x, maze.exit.y);
    if (state.visited.has(`${maze.exit.x},${maze.exit.y}`) || exitBright >= 1) {
      ctx.fillStyle = PALETTE.exit;
      ctx.fillRect(mapX + maze.exit.x * mapCell - 1, mapY + maze.exit.y * mapCell - 1, mapCell + 2, mapCell + 2);
    }
    for (const wisp of state.wisps) {
      if (wisp.got || !state.visited.has(`${wisp.x},${wisp.y}`)) continue;
      ctx.fillStyle = PALETTE.wisp;
      ctx.fillRect(mapX + wisp.x * mapCell, mapY + wisp.y * mapCell, mapCell, mapCell);
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(mapX + (state.player.x + 0.5) * mapCell, mapY + (state.player.y + 0.5) * mapCell, Math.max(2.5, mapCell * 0.7), 0, Math.PI * 2);
    ctx.fill();
    y = mapY + mapH + 22;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(`${state.level.name} — ${state.level.cols}×${state.level.rows} maze`, PANEL.x + 14, y);
    y += 22;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(state.level.sub, PANEL.x + 14, y);
    y += 26;
    // Compass + fuzzy distance: no exact step count — the maze is explored, not read off a number.
    const { arrow } = compassArrow(state);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`Exit ${arrow} · ${distanceBand(state)}`, PANEL.x + 14, y);
    y += 22;
    const locked = gateLocked(state);
    ctx.fillStyle = locked ? PALETTE.accent : PALETTE.exit;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText(locked ? `Gate locked — ${state.wisps.length - state.wispsGot} wisps to go` : 'Gate open — go!', PANEL.x + 14, y);
    y += 24;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText(`Best time: ${best === null ? '—' : formatTime(best)}`, PANEL.x + 14, y);
    y += 30;
    // Wisps collected.
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText('WISPS', PANEL.x + 14, y);
    state.wisps.forEach((wisp, i) => {
      const cx = PANEL.x + 90 + i * 26;
      ctx.fillStyle = wisp.got ? PALETTE.wisp : '#3a2c17';
      ctx.beginPath();
      ctx.arc(cx, y, 8, 0, Math.PI * 2);
      ctx.fill();
      if (!wisp.got) {
        ctx.strokeStyle = PALETTE.muted;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
    y += 34;
    // Level buttons.
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillText('LEVEL', PANEL.x + 14, y);
    LEVELS.forEach((level, i) => {
      const bx = PANEL.x + 14 + i * 92;
      const by = y + 12;
      ctx.fillStyle = i === state.levelIndex ? '#4a3413' : '#241a0c';
      ctx.fillRect(bx, by, 84, 40);
      ctx.strokeStyle = i === state.levelIndex ? PALETTE.accent : PALETTE.panelEdge;
      ctx.lineWidth = i === state.levelIndex ? 2 : 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, 83, 39);
      ctx.fillStyle = i === state.levelIndex ? PALETTE.accent : PALETTE.text;
      ctx.font = `700 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1} · ${level.name}`, bx + 42, by + 20);
      ctx.textAlign = 'left';
    });
    y += 72;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    const help = [
      'Arrows / WASD — move',
      'Click a visited tile — walk there',
      'P — pause · R — restart',
      'M — sound ' + (muted ? 'off' : 'on'),
    ];
    help.forEach((line) => {
      ctx.fillText(line, PANEL.x + 14, y);
      y += 19;
    });
  }

  function overlayPanel(title, lines, foot) {
    const w = 560;
    const h = 150 + lines.length * 30;
    const x = (FIELD.width - w) / 2;
    const y = (FIELD.height - h) / 2;
    ctx.fillStyle = 'rgba(12,8,3,0.82)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = '#241a0c';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `700 34px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, FIELD.width / 2, y + 46);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `17px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, y + 92 + i * 30);
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(foot, FIELD.width / 2, y + h - 30);
    ctx.textAlign = 'left';
  }

  function drawTitle(state, bests, now) {
    // Lighter veil so the lit maze, the fox and the wisps show through behind the title.
    ctx.fillStyle = 'rgba(10,7,3,0.42)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const cx = FIELD.width / 2;
    // Warm glow behind the title + three wisp orbs circling it.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const tg = ctx.createRadialGradient(cx, 150, 0, cx, 150, 260);
    tg.addColorStop(0, 'rgba(255,176,66,0.22)');
    tg.addColorStop(1, 'rgba(255,176,66,0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(cx, 150, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (let i = 0; i < 3; i += 1) {
      const a = now * 0.9 + (i * Math.PI * 2) / 3;
      const wx = cx + Math.cos(a) * 330;
      const wy = 150 + Math.sin(a) * 26;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const wg = ctx.createRadialGradient(wx, wy, 0, wx, wy, 26);
      wg.addColorStop(0, 'rgba(127,231,212,0.7)');
      wg.addColorStop(1, 'rgba(127,231,212,0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(wx, wy, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = PALETTE.wisp;
      ctx.beginPath();
      ctx.arc(wx, wy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `700 64px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FOXFIRE MAZE', cx, 150);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('A lantern-lit maze hunt — collect every wisp to open the green gate.', cx, 196);
    // Level cards.
    const cardW = 250;
    const gap = 24;
    const total = cardW * 3 + gap * 2;
    const x0 = (FIELD.width - total) / 2;
    LEVELS.forEach((level, i) => {
      const x = x0 + i * (cardW + gap);
      const y = 250;
      ctx.fillStyle = i === state.levelIndex ? '#3a2a10' : '#241a0c';
      ctx.fillRect(x, y, cardW, 170);
      ctx.strokeStyle = i === state.levelIndex ? PALETTE.accent : PALETTE.panelEdge;
      ctx.lineWidth = i === state.levelIndex ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cardW - 1, 169);
      ctx.fillStyle = PALETTE.accent;
      ctx.font = `700 22px ${FONT}`;
      ctx.fillText(`${i + 1} · ${level.name}`, x + cardW / 2, y + 34);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `15px ${FONT}`;
      ctx.fillText(`${level.cols}×${level.rows} maze · ${level.wisps} wisps`, x + cardW / 2, y + 66);
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(level.sub, x + cardW / 2, y + 92);
      ctx.fillStyle = PALETTE.wisp;
      ctx.font = `13px ${FONT}`;
      ctx.fillText(level.mechanicNote, x + cardW / 2, y + 116);
      ctx.fillStyle = bests[i] === null ? PALETTE.muted : PALETTE.exit;
      ctx.font = `15px ${FONT}`;
      ctx.fillText(bests[i] === null ? 'not cleared yet' : `best ${formatTime(bests[i])}`, x + cardW / 2, y + 142);
    });
    const blink = 0.6 + 0.4 * Math.sin(now * 3);
    ctx.fillStyle = `rgba(245,232,200,${blink})`;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText('Press SPACE or click to begin', cx, 460);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText('Arrows / WASD to move · click a lit tile to walk there · 1 / 2 / 3 to pick a level', cx, 496);
    ctx.textAlign = 'left';
  }

  /** Paint one frame. `screen` is one of the SCREEN_* constants. */
  function draw(state, screen, bests, best, distance, muted, now) {
    const dpr = fitCanvas();
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    ctx.setTransform(scale, 0, 0, scale, (canvas.width - FIELD.width * scale) / 2, (canvas.height - FIELD.height * scale) / 2);
    void dpr;
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(-100, -100, FIELD.width + 200, FIELD.height + 200);
    drawMaze(state, now);
    drawPlayer(state, now);
    drawHeader(state, best, muted);
    drawPanel(state, best, distance, muted);
    // Soft vignette over the maze area only.
    const geo = mazeGeometry(state.maze);
    const vg = ctx.createRadialGradient(
      geo.ox + geo.w / 2, geo.oy + geo.h / 2, Math.min(geo.w, geo.h) * 0.42,
      geo.ox + geo.w / 2, geo.oy + geo.h / 2, Math.max(geo.w, geo.h) * 0.75,
    );
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(geo.ox, geo.oy, geo.w, geo.h);
    if (screen === SCREEN_TITLE) drawTitle(state, bests, now);
    else if (screen === SCREEN_PAUSED) {
      overlayPanel('PAUSED', ['The fox waits, lantern lit.'], 'P or click — carry on');
    } else if (screen === SCREEN_WIN) {
      const lines = [
        `Time ${formatTime(state.time)}   ·   Moves ${state.moves}   ·   Wisps ${state.wispsGot}/${state.wisps.length}`,
        best === null ? 'First clear of this level!' : state.time <= best ? 'A new best time for this level!' : `Best time ${formatTime(best)} — so close.`,
        `${badgeFor(state)} — par ${formatTime(parTime(state))}`,
      ];
      const next = state.levelIndex + 1 < LEVELS.length ? 'SPACE — next level' : 'SPACE — play again';
      overlayPanel('LEVEL CLEAR!', lines, `${next}   ·   R — replay this level`);
    }
  }

  return { draw };
}

/** Where a logical point lands: a maze tile, a level button, or null. */
export function hitTest(state, x, y) {
  // Level buttons in the side panel.
  const geo = mazeGeometry(state.maze);
  if (x >= geo.ox && x < geo.ox + geo.w && y >= geo.oy && y < geo.oy + geo.h) {
    const tx = Math.floor((x - geo.ox) / geo.cell);
    const ty = Math.floor((y - geo.oy) / geo.cell);
    if (tx >= 0 && ty >= 0 && tx < state.maze.width && ty < state.maze.height) {
      return { type: 'tile', x: tx, y: ty };
    }
  }
  // Level buttons: recompute their rects the same way drawPanel lays them out.
  const mapCell = Math.min(9, Math.floor(264 / state.maze.width), Math.floor(264 / state.maze.height));
  const mapH = mapCell * state.maze.height;
  const btnY = PANEL.y + 14 + 20 + mapH + 22 + 22 + 26 + 24 + 30 + 34 + 12;
  if (y >= btnY && y < btnY + 40 && x >= PANEL.x + 14 && x < PANEL.x + 14 + 3 * 92) {
    const index = Math.floor((x - (PANEL.x + 14)) / 92);
    if (index >= 0 && index < LEVELS.length) return { type: 'level', index };
  }
  return null;
}
