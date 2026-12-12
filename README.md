# foxfire-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/m668689/foxfire-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/m668689/foxfire-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Foxfire Maze** — a lantern-lit maze hunt. Guide the fox through seeded procedural mazes (recursive backtracker, braided with loops), collect **every** foxfire wisp to unlock the glowing green exit gate, and reach it. Your torch reveals the maze as you go; the map in the side panel fills in behind you. Three levels — Meadow, Grove, Deepwood — each with its own mechanic, timed and counted, with a best time kept per level.

| Level | Mechanic |
| --- | --- |
| Meadow | Tutorial — big torch, learn the ropes |
| Grove | Shadow patroller — touch sends the fox back to the start and drops a wisp |
| Deepwood | Lantern fades over time — beat the par time for a Gold badge |

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — no build step, no network, plain static files under `game/`.

Do **not** open `game/index.html` directly from disk (`file://`): ES modules are blocked by the browser's CORS rules on `file://` and the game will load to a black screen. Always serve it first (above), or `npx serve game`.

## How to play

- **Arrows / WASD** — move the fox, one cell at a time
- **Click a lit / visited tile** — the fox walks the shortest path there (dark tiles can't be clicked — explore first)
- **P** — pause · **R** — restart the level · **M** — sound on/off · **1 / 2 / 3** — pick a level
- Collect all wisps: the exit gate stays locked (amber) until the last one, then turns green — follow the compass arrow (panel + needle above the fox); the distance is given as a rough hint, never an exact step count
- The timer starts on your first step; your best time per level is saved in the browser; beating the par time earns a Gold / Silver / Bronze badge on the win screen

## What is in here

- `game/` — the game: `index.html` + ES modules under `src/` (maze generation, world, renderer, input, procedural WebAudio sounds, screenshot scenes). No libraries, no assets, no network requests.
- `main.ts` — the make.fun entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `screenshots/` — four real renders of the game's own code: title, mid-play, near the exit, win screen (`shots.json` lists the scene URLs).
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
