# Glowhedge — The Lantern Keeper's Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/asfel307/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/asfel307/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Dusk is falling on five hedge gardens, and you are the lantern keeper.
Each garden is a procedurally grown hedge maze: find the brass key, slip
past the thorn sentries that patrol the corridors and hunt you when you
come close, and reach the glowing exit gate before the clock and your
lantern oil run out. Wrong turns burn oil, and a dry lantern barely
lights your boots, so every dead end costs you vision as well as time.

## How to play

- **Move:** arrow keys / WASD, swipe, or the on-screen pad on touch.
- **Lantern pulse (Space, or click the maze):** spend 9 oil to flare the
  light and reveal a wide ring of the minimap for a few seconds.
- **Chalk mark (C):** drop a numbered breadcrumb on a junction you have
  solved; walk over it again to pick it back up. Supply is limited.
- **Pause (P), mute (M), restart (R).** Panel buttons work with mouse
  and touch too.
- The minimap fills in as you walk: footprints, chalk, the key and
  sentries appear once you have seen them, and the exit is always marked.
- Gems are worth 50, the key 150, oil flasks refill the lantern, and
  clearing a garden pays a time and hearts bonus. Puddles slow you down.
  A sentry catch costs a heart and ten seconds.
- Five gardens, each bigger, less braided (fewer forgiving loops), with
  more sentries and a thirstier lantern: Dawn Hedge, Clover Court,
  Lantern Rows, Thorn Arcade, and The Keeper's Knot.

## Run it

The game is plain static files with no build step and no network
requests. Serve the `game/` folder with any static server and open it:

```sh
cd game
python3 -m http.server 8080
# then open http://localhost:8080
```

Opening `game/index.html` directly also works in most browsers, but a
static server is the reliable route for ES modules.

To produce the make.fun entry output (game, screenshots, dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game code, staged deterministically
with `?shot=cover|start|hard|finish&seed=7`.

## Source layout

- `game/src/maze-generation.js` — seeded RNG, backtracker maze, braiding, BFS
- `game/src/level-progression.js` — the five gardens and scoring
- `game/src/player-movement.js` — gliding movement, oil economy, pulse, chalk
- `game/src/sentries-and-traps.js` — sentry patrol, chase, and catches
- `game/src/render-maze.js` — drawing the hedge board, keeper, and gate
- `game/src/minimap-and-hud.js` — fog-of-war minimap, HUD, cards
- `game/src/input-controls.js` — keyboard, mouse, swipe, touch pad
- `game/src/sound-effects.js` — synthesised WebAudio chimes
- `game/src/main.js` — state, frame loop, rules, screenshot staging
