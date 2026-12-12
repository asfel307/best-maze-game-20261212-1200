// Maze generation for Glowhedge: seeded, deterministic hedge mazes.
// A maze is a grid of cells; each cell knows which of its four sides still
// have a hedge wall. Generation carves a perfect maze with an iterative
// recursive backtracker, then knocks down a few extra walls ("braiding")
// so early levels offer forgiving loops and later levels stay mean.

export const DIRS = [
  { name: 'up', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'right', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'down', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'left', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name);
}

// Small fast seeded RNG (mulberry32). Same seed, same maze, every run:
// that is what makes screenshot staging and level retries reproducible.
export function makeSeededRng(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function insideMaze(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

// Generate one hedge maze. `braid` is the share of dead ends that get an
// extra opening punched through, turning them into loops.
export function generateMaze(cols, rows, seed, braid) {
  const rng = makeSeededRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const maze = { cols, rows, cells, seed };

  // Iterative recursive backtracker from the top-left cell.
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      return insideMaze(maze, nx, ny) && !cells[cellIndex(maze, nx, ny)].visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    const next = cells[cellIndex(maze, current.x + dir.dx, current.y + dir.dy)];
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  braidDeadEnds(maze, rng, braid);
  return maze;
}

// Punch extra openings through some dead ends. A dead end that gains a
// second exit stops being a trap for the player (and for sentries).
function braidDeadEnds(maze, rng, braid) {
  for (const cell of maze.cells) {
    const openCount = DIRS.filter((d) => !cell.walls[d.wall]).length;
    if (openCount !== 1 || rng() > braid) continue;
    const closed = DIRS.filter((d) => {
      const nx = cell.x + d.dx;
      const ny = cell.y + d.dy;
      return cell.walls[d.wall] && insideMaze(maze, nx, ny);
    });
    if (closed.length === 0) continue;
    const dir = closed[Math.floor(rng() * closed.length)];
    const neighbour = maze.cells[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)];
    cell.walls[dir.wall] = false;
    neighbour.walls[dir.opposite] = false;
  }
}

// Can an actor walk from (x, y) in direction `dir` without crossing a hedge?
export function canWalk(maze, x, y, dir) {
  if (!insideMaze(maze, x, y)) return false;
  const cell = maze.cells[cellIndex(maze, x, y)];
  if (cell.walls[dir.wall]) return false;
  return insideMaze(maze, x + dir.dx, y + dir.dy);
}

export function openNeighbours(maze, x, y) {
  return DIRS.filter((d) => canWalk(maze, x, y, d))
    .map((d) => ({ x: x + d.dx, y: y + d.dy, dir: d }));
}

// Breadth-first distances from one cell to every reachable cell.
// Used to place the exit and key far away, and to steer chasing sentries.
export function bfsDistances(maze, startX, startY) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: startX, y: startY }];
  dist[cellIndex(maze, startX, startY)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    for (const next of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (dist[i] === -1) {
        dist[i] = dist[cellIndex(maze, x, y)] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest walking path between two cells, as a list of cells (start first).
export function bfsPath(maze, fromX, fromY, toX, toY) {
  const cameFrom = new Map();
  const seen = new Set([cellIndex(maze, fromX, fromY)]);
  const queue = [{ x: fromX, y: fromY }];
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (x === toX && y === toY) break;
    for (const next of openNeighbours(maze, x, y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (!seen.has(i)) {
        seen.add(i);
        cameFrom.set(i, { x, y });
        queue.push(next);
      }
    }
  }
  const path = [{ x: toX, y: toY }];
  let cursor = { x: toX, y: toY };
  while (!(cursor.x === fromX && cursor.y === fromY)) {
    const prev = cameFrom.get(cellIndex(maze, cursor.x, cursor.y));
    if (!prev) return path; // unreachable (should not happen in a perfect maze)
    path.push(prev);
    cursor = prev;
  }
  return path.reverse();
}

// The cell farthest (by walking distance) from a start cell, optionally
// also required to be far from a second point. This is how the exit gate
// ends up in the least convenient corner and the key somewhere else again.
export function farthestCell(maze, startX, startY, avoidX = -99, avoidY = -99) {
  const dist = bfsDistances(maze, startX, startY);
  const avoidDist = avoidX >= 0 ? bfsDistances(maze, avoidX, avoidY) : null;
  let best = { x: startX, y: startY };
  let bestScore = -1;
  for (const cell of maze.cells) {
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    const a = avoidDist ? avoidDist[cellIndex(maze, cell.x, cell.y)] : 0;
    const score = d + a * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = { x: cell.x, y: cell.y };
    }
  }
  return best;
}
