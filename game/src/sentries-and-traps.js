// Sentries and traps for Glowhedge. Thorn sentries patrol between posts
// in the hedge; come within their notice radius and they abandon the
// patrol and hunt you along the corridors (breadth-first, so they take
// real maze routes, never through walls). Being caught costs a heart and
// ten seconds, and dumps you back at the garden gate.

import { bfsDistances, bfsPath, cellIndex, openNeighbours, makeSeededRng } from './maze-generation.js';

export const CATCH_TIME_PENALTY_SEC = 10;

export function createSentries(level, runSeed) {
  const rng = makeSeededRng(runSeed ^ 0x51ab3);
  return level.sentryPosts.map((post, i) => ({
    x: post.x, y: post.y,
    px: post.x, py: post.y,
    fromX: post.x, fromY: post.y,
    glideT: 1,
    home: post,
    patrolTarget: null,
    mode: 'patrol', // 'patrol' | 'chase'
    waitMs: i * 260,
    rng,
    seedPhase: rng() * Math.PI * 2,
  }));
}

function pickPatrolTarget(state, sentry) {
  const { maze } = state.level;
  const dist = bfsDistances(maze, sentry.home.x, sentry.home.y);
  const candidates = maze.cells.filter((c) => {
    const d = dist[cellIndex(maze, c.x, c.y)];
    return d >= 5 && d <= 11;
  });
  if (candidates.length === 0) return sentry.home;
  const pick = candidates[Math.floor(sentry.rng() * candidates.length)];
  return { x: pick.x, y: pick.y };
}

// One sentry decision: chase if the keeper is close enough to notice,
// otherwise walk the patrol. Returns the next cell to glide into.
export function sentryPatrolAndChase(state, sentry) {
  const { maze, spec } = state.level;
  const distToPlayer = bfsDistances(maze, state.player.x, state.player.y);
  const myDist = distToPlayer[cellIndex(maze, sentry.x, sentry.y)];
  const noticed = myDist >= 0 && myDist <= spec.chaseRadius;

  if (noticed) {
    sentry.mode = 'chase';
    // Step downhill on the distance field: the shortest corridor route.
    let best = null;
    for (const next of openNeighbours(maze, sentry.x, sentry.y)) {
      const d = distToPlayer[cellIndex(maze, next.x, next.y)];
      if (d >= 0 && (best === null || d < best.d)) best = { ...next, d };
    }
    return best;
  }

  sentry.mode = 'patrol';
  if (!sentry.patrolTarget
    || (sentry.x === sentry.patrolTarget.x && sentry.y === sentry.patrolTarget.y)) {
    sentry.patrolTarget = (sentry.x === sentry.home.x && sentry.y === sentry.home.y)
      ? pickPatrolTarget(state, sentry)
      : sentry.home;
  }
  const path = bfsPath(maze, sentry.x, sentry.y, sentry.patrolTarget.x, sentry.patrolTarget.y);
  return path.length > 1 ? path[1] : null;
}

export function updateSentries(state, dtMs) {
  const stepMs = state.level.spec.sentryStepMs;
  for (const sentry of state.sentries) {
    if (sentry.glideT < 1) {
      sentry.glideT = Math.min(1, sentry.glideT + dtMs / stepMs);
      const t = sentry.glideT;
      sentry.px = sentry.fromX + (sentry.x - sentry.fromX) * t;
      sentry.py = sentry.fromY + (sentry.y - sentry.fromY) * t;
      continue;
    }
    sentry.px = sentry.x;
    sentry.py = sentry.y;
    if (sentry.waitMs > 0) {
      sentry.waitMs -= dtMs;
      continue;
    }
    const next = sentryPatrolAndChase(state, sentry);
    if (next) {
      sentry.fromX = sentry.x;
      sentry.fromY = sentry.y;
      sentry.x = next.x;
      sentry.y = next.y;
      sentry.glideT = 0;
      // Chasing sentries hurry; patrolling ones amble.
      sentry.waitMs = sentry.mode === 'chase' ? 40 : 150;
    } else {
      sentry.waitMs = 300;
    }
  }
  checkSentryCatch(state);
}

// Caught: lose a heart and ten seconds, back to the gate with a brief
// grace period. Out of hearts (or out of time) ends the run.
export function checkSentryCatch(state) {
  if (state.screen !== 'playing' || state.player.invulnerableMs > 0) return;
  const caught = state.sentries.some((s) => {
    const dx = s.px - state.player.px;
    const dy = s.py - state.player.py;
    return dx * dx + dy * dy < 0.22;
  });
  if (!caught) return;
  state.hearts -= 1;
  state.timeLeft = Math.max(0, state.timeLeft - CATCH_TIME_PENALTY_SEC);
  state.caughtCount += 1;
  state.events.push({ type: 'caught' });
  const start = state.level.start;
  Object.assign(state.player, {
    x: start.x, y: start.y, px: start.x, py: start.y,
    fromX: start.x, fromY: start.y, glideT: 1, queuedDir: null,
    invulnerableMs: 2200,
  });
  state.flashMs = 450;
  if (state.hearts <= 0) state.events.push({ type: 'gameOver', reason: 'hearts' });
}
