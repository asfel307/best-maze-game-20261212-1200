// Player movement for Glowhedge: smooth cell-to-cell gliding (never a
// teleport), a one-deep input queue so fast fingers are not punished,
// puddles that slow the keeper down, and the lantern-oil economy that
// makes every wrong turn cost something real.

import { canWalk, cellIndex, dirByName } from './maze-generation.js';

export const STEP_MS = 138;
export const PUDDLE_STEP_MS = 330;
export const PULSE_OIL_COST = 9;
export const PULSE_RADIUS = 6;
export const LANTERN_RADIUS = 5.2;

export function createPlayer(start) {
  return {
    x: start.x, y: start.y,          // logical cell
    px: start.x, py: start.y,        // drawn position, in cell units
    fromX: start.x, fromY: start.y,  // glide origin
    glideT: 1,                       // 1 = standing still
    glideMs: STEP_MS,
    facing: 'right',
    queuedDir: null,
    invulnerableMs: 0,
    bumpMs: 0,
    bumpDir: null,
  };
}

export function isPlayerGliding(player) {
  return player.glideT < 1;
}

// Ask to move. If mid-glide, remember the wish and honour it on arrival;
// holding a key simply re-asks every frame, so movement flows.
export function requestPlayerMove(state, dirName) {
  const player = state.player;
  player.facing = dirName;
  if (isPlayerGliding(player)) {
    player.queuedDir = dirName;
    return;
  }
  tryStartGlide(state, dirName);
}

function tryStartGlide(state, dirName) {
  const { player, level } = state;
  const dir = dirByName(dirName);
  if (!canWalk(level.maze, player.x, player.y, dir)) {
    player.bumpMs = 130;
    player.bumpDir = dirName;
    state.events.push({ type: 'bump' });
    return false;
  }
  player.fromX = player.x;
  player.fromY = player.y;
  player.x += dir.dx;
  player.y += dir.dy;
  player.glideT = 0;
  const inPuddle = level.puddleSet.has(cellIndex(level.maze, player.x, player.y));
  player.glideMs = inPuddle ? PUDDLE_STEP_MS : STEP_MS;
  countStepsAndTime(state, inPuddle);
  return true;
}

// Every step is counted, burns lantern oil, and leaves a faint footprint
// trail on the minimap. Wrong turns are never free: that is the game.
function countStepsAndTime(state, inPuddle) {
  state.steps += 1;
  state.totalSteps += 1;
  state.oil = Math.max(0, state.oil - state.level.spec.oilDrainPerStep);
  state.trail.push({ x: state.player.x, y: state.player.y });
  if (state.trail.length > 400) state.trail.shift();
  state.events.push({ type: 'step', inPuddle });
}

// Advance the glide; on arrival, resolve whatever the keeper stepped on
// and immediately continue into a queued/held direction.
export function updatePlayerMovement(state, dtMs, heldDir) {
  const player = state.player;
  if (player.invulnerableMs > 0) player.invulnerableMs -= dtMs;
  if (player.bumpMs > 0) player.bumpMs -= dtMs;
  if (!isPlayerGliding(player)) {
    player.px = player.x;
    player.py = player.y;
    return;
  }
  player.glideT = Math.min(1, player.glideT + dtMs / player.glideMs);
  const eased = easeInOut(player.glideT);
  player.px = player.fromX + (player.x - player.fromX) * eased;
  player.py = player.fromY + (player.y - player.fromY) * eased;
  if (player.glideT >= 1) {
    player.px = player.x;
    player.py = player.y;
    state.events.push({ type: 'arrived' });
    const next = player.queuedDir || heldDir;
    player.queuedDir = null;
    if (next && state.screen === 'playing') {
      player.facing = next;
      tryStartGlide(state, next);
    }
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

// Lantern pulse: spend oil to flare the light, revealing a wide ring of
// the minimap for a few seconds. Changes routes: you scout before you walk.
export function fireLanternPulse(state) {
  if (state.screen !== 'playing' || state.pulseMs > 0) return false;
  if (state.oil < PULSE_OIL_COST) {
    state.events.push({ type: 'noOil' });
    return false;
  }
  state.oil -= PULSE_OIL_COST;
  state.pulseMs = 2600;
  state.pulseAt = { x: state.player.x, y: state.player.y };
  state.events.push({ type: 'pulse' });
  return true;
}

// Chalk mark: drop a numbered breadcrumb so a junction you have solved
// stays solved. Limited supply, refilled each level.
export function dropChalkMark(state) {
  if (state.screen !== 'playing') return false;
  const { x, y } = state.player;
  const existing = state.chalkMarks.findIndex((m) => m.x === x && m.y === y);
  if (existing >= 0) {
    state.chalkMarks.splice(existing, 1);
    state.chalkLeft += 1;
    state.events.push({ type: 'chalk' });
    return true;
  }
  if (state.chalkLeft <= 0) {
    state.events.push({ type: 'noChalk' });
    return false;
  }
  state.chalkLeft -= 1;
  state.chalkMarks.push({ x, y, n: state.chalkMarks.length + 1 });
  state.events.push({ type: 'chalk' });
  return true;
}

// How far the lantern light reaches right now. A full lantern sees far;
// a dry one barely lights the keeper's boots, so oil is vision.
export function lanternRadius(state) {
  if (state.pulseMs > 0) return PULSE_RADIUS + 2.5;
  const oilShare = state.oil / 100;
  return 2.1 + (LANTERN_RADIUS - 2.1) * Math.min(1, oilShare * 1.6);
}
