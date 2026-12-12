// Level progression for Glowhedge: five hedge gardens, each bigger, less
// braided (fewer forgiving loops), with more sentries, more puddles, a
// tighter clock and a thirstier lantern. Difficulty grows for reasons the
// player can feel, not just bigger numbers.

import { generateMaze, farthestCell, bfsDistances, cellIndex, makeSeededRng } from './maze-generation.js';

export const LEVELS = [
  {
    name: 'Dawn Hedge', cols: 25, rows: 11, braid: 0.55, sentries: 1,
    puddles: 4, gems: 8, flasks: 2, timeLimit: 150, oilDrainPerStep: 0.22,
    sentryStepMs: 520, chaseRadius: 4, chalk: 6,
  },
  {
    name: 'Clover Court', cols: 29, rows: 13, braid: 0.42, sentries: 2,
    puddles: 7, gems: 10, flasks: 2, timeLimit: 190, oilDrainPerStep: 0.26,
    sentryStepMs: 480, chaseRadius: 5, chalk: 6,
  },
  {
    name: 'Lantern Rows', cols: 33, rows: 15, braid: 0.3, sentries: 2,
    puddles: 10, gems: 12, flasks: 3, timeLimit: 210, oilDrainPerStep: 0.3,
    sentryStepMs: 440, chaseRadius: 5, chalk: 5,
  },
  {
    name: 'Thorn Arcade', cols: 37, rows: 17, braid: 0.2, sentries: 3,
    puddles: 13, gems: 14, flasks: 3, timeLimit: 250, oilDrainPerStep: 0.34,
    sentryStepMs: 400, chaseRadius: 6, chalk: 5,
  },
  {
    name: 'The Keeper\u2019s Knot', cols: 41, rows: 19, braid: 0.12, sentries: 4,
    puddles: 16, gems: 16, flasks: 4, timeLimit: 310, oilDrainPerStep: 0.38,
    sentryStepMs: 365, chaseRadius: 6, chalk: 4,
  },
];

export const SCORE_VALUES = {
  gem: 50,
  key: 150,
  flask: 25,
  levelClear: 300,
  perSecondLeft: 5,
  perHeartLeft: 100,
};

// Build everything one level needs: maze, start, exit, key, pickups,
// puddles and sentry patrol posts, all placed by walking distance so the
// interesting things are never next to spawn.
export function buildLevel(levelIndex, runSeed) {
  const spec = LEVELS[levelIndex];
  const seed = (runSeed * 100003 + (levelIndex + 1) * 7919) >>> 0;
  const maze = generateMaze(spec.cols, spec.rows, seed, spec.braid);
  const rng = makeSeededRng(seed ^ 0x9e3779b9);

  const start = { x: 0, y: spec.rows - 1 };
  const exit = farthestCell(maze, start.x, start.y);
  const key = farthestCell(maze, start.x, start.y, exit.x, exit.y);
  const distFromStart = bfsDistances(maze, start.x, start.y);

  const taken = new Set([
    cellIndex(maze, start.x, start.y),
    cellIndex(maze, exit.x, exit.y),
    cellIndex(maze, key.x, key.y),
  ]);
  const spreadCells = (count, minDist) => {
    const pool = maze.cells
      .filter((c) => !taken.has(cellIndex(maze, c.x, c.y))
        && distFromStart[cellIndex(maze, c.x, c.y)] >= minDist)
      .sort(() => rng() - 0.5);
    const picked = [];
    for (const cell of pool) {
      if (picked.length >= count) break;
      if (picked.some((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < 3)) continue;
      picked.push({ x: cell.x, y: cell.y });
      taken.add(cellIndex(maze, cell.x, cell.y));
    }
    return picked;
  };

  const gems = spreadCells(spec.gems, 4).map((p) => ({ ...p, taken: false }));
  const flasks = spreadCells(spec.flasks, 8).map((p) => ({ ...p, taken: false }));
  const puddles = spreadCells(spec.puddles, 3);
  const sentryPosts = spreadCells(spec.sentries, Math.floor(spec.cols * 0.45));

  return {
    index: levelIndex,
    spec,
    maze,
    start,
    exit,
    key: { ...key, taken: false },
    gems,
    flasks,
    puddles,
    puddleSet: new Set(puddles.map((p) => cellIndex(maze, p.x, p.y))),
    sentryPosts,
  };
}

// Score for clearing a level: flat reward, time bonus, heart bonus.
export function levelClearBonus(secondsLeft, heartsLeft) {
  return SCORE_VALUES.levelClear
    + Math.max(0, Math.floor(secondsLeft)) * SCORE_VALUES.perSecondLeft
    + heartsLeft * SCORE_VALUES.perHeartLeft;
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
