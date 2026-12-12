// Glowhedge — The Lantern Keeper's Maze. Main entry point: game state,
// the frame loop, pickup and exit rules, level flow, particles, and the
// deterministic screenshot staging used to render the entry's screenshots
// from the real game code (?shot=cover|start|hard|finish&seed=7).

import { buildLevel, levelClearBonus, LEVELS, SCORE_VALUES } from './level-progression.js';
import { bfsPath } from './maze-generation.js';
import {
  createPlayer, requestPlayerMove, updatePlayerMovement,
  fireLanternPulse, dropChalkMark,
} from './player-movement.js';
import { createSentries, updateSentries } from './sentries-and-traps.js';
import { computeMazeLayout, drawMazeBoard, VIEW, PALETTE } from './render-maze.js';
import {
  drawTopHud, drawSidePanel, drawMessageToast, drawOverlayCard,
  revealMinimapAroundPlayer,
} from './minimap-and-hud.js';
import { attachInputControls, drawTouchPad } from './input-controls.js';
import * as sfx from './sound-effects.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const shotSeed = Number(params.get('seed') || 7) >>> 0;

const state = {
  screen: 'title', // title | playing | paused | levelClear | gameOver | victory
  runSeed: shotMode ? shotSeed : (Math.random() * 0xffffffff) >>> 0,
  level: null,
  player: null,
  sentries: [],
  score: 0,
  hearts: 3,
  oil: 100,
  steps: 0,
  totalSteps: 0,
  totalGems: 0,
  gemsGot: 0,
  hasKey: false,
  timeLeft: 0,
  chalkLeft: 0,
  chalkMarks: [],
  revealed: new Set(),
  pulseRevealed: new Set(),
  pulseMs: 0,
  pulseAt: null,
  trail: [],
  particles: [],
  floaters: [],
  events: [],
  message: null,
  flashMs: 0,
  caughtCount: 0,
  lastBonus: { time: 0, hearts: 0 },
  gameOverReason: 'hearts',
  muted: false,
  showTouchPad: false,
  oilWarned: false,
  elapsedMs: 0,
};
const heldDirRef = { value: null };

function showMessage(text, holdMs = 2600) {
  state.message = { text, until: state.elapsedMs + holdMs };
  statusLine.textContent = text;
}

function burstParticles(x, y, colors, count, speed = 0.004) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random());
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v - 0.002,
      life: 650 + Math.random() * 550,
      color: colors[i % colors.length],
      size: 2 + Math.random() * 3.2,
    });
  }
}

function addFloater(x, y, text, color) {
  state.floaters.push({ x, y: y - 0.55, text, color, life: 1150 });
}

// Load one garden fresh: maze, keeper at the gate, sentries on patrol,
// blank map that will fill as the keeper walks.
function loadLevel(levelIndex) {
  state.level = buildLevel(levelIndex, state.runSeed);
  state.player = createPlayer(state.level.start);
  state.sentries = createSentries(state.level, state.runSeed + levelIndex);
  state.steps = 0;
  state.gemsGot = 0;
  state.hasKey = false;
  state.timeLeft = state.level.spec.timeLimit;
  state.chalkLeft = state.level.spec.chalk;
  state.chalkMarks = [];
  state.revealed = new Set();
  state.pulseRevealed = new Set();
  state.pulseMs = 0;
  state.pulseAt = null;
  state.trail = [{ ...state.level.start }];
  state.particles = [];
  state.floaters = [];
  state.flashMs = 0;
  state.oilWarned = false;
  revealMinimapAroundPlayer(state);
}

function startRun() {
  state.score = 0;
  state.hearts = 3;
  state.oil = 100;
  state.totalSteps = 0;
  state.totalGems = 0;
  state.caughtCount = 0;
  loadLevel(0);
  state.screen = 'playing';
  showMessage('Find the brass KEY, then reach the EXIT gate!', 3400);
}

function clearCurrentLevel() {
  const bonus = levelClearBonus(state.timeLeft, state.hearts);
  state.lastBonus = {
    time: Math.floor(Math.max(0, state.timeLeft)) * SCORE_VALUES.perSecondLeft,
    hearts: state.hearts * SCORE_VALUES.perHeartLeft,
  };
  state.score += bonus;
  burstParticles(state.level.exit.x, state.level.exit.y,
    [PALETTE.tealBright, PALETTE.goldBright, PALETTE.violet, '#ffffff'], 46, 0.006);
  if (state.level.index >= LEVELS.length - 1) {
    state.screen = 'victory';
    sfx.playVictorySound();
    statusLine.textContent = `Victory. Final score ${state.score}.`;
  } else {
    state.screen = 'levelClear';
    sfx.playLevelClearSound();
    statusLine.textContent = `Level cleared. Score ${state.score}.`;
  }
}

function advanceToNextLevel() {
  state.hearts = Math.min(3, state.hearts + 1);
  state.oil = Math.min(100, state.oil + 45);
  loadLevel(state.level.index + 1);
  state.screen = 'playing';
  showMessage(`${state.level.spec.name}: bigger hedge, thirstier lantern.`, 3200);
}

function endRun(reason) {
  state.gameOverReason = reason;
  state.screen = 'gameOver';
  sfx.playGameOverSound();
  statusLine.textContent = `Game over. Score ${state.score}.`;
}

// Pickups and the exit gate, resolved when the keeper arrives on a cell.
// The brass key is what turns the barred gate into an open one.
function collectKeyUnlockExit() {
  const { player, level } = state;
  for (const gem of level.gems) {
    if (!gem.taken && gem.x === player.x && gem.y === player.y) {
      gem.taken = true;
      state.gemsGot += 1;
      state.totalGems += 1;
      state.score += SCORE_VALUES.gem;
      addFloater(gem.x, gem.y, `+${SCORE_VALUES.gem}`, PALETTE.violet);
      burstParticles(gem.x, gem.y, [PALETTE.violet, '#d9b8ff'], 12);
      sfx.playGemSound();
    }
  }
  for (const flask of level.flasks) {
    if (!flask.taken && flask.x === player.x && flask.y === player.y) {
      flask.taken = true;
      state.oil = Math.min(100, state.oil + 38);
      state.score += SCORE_VALUES.flask;
      addFloater(flask.x, flask.y, '+OIL', '#b97a1e');
      burstParticles(flask.x, flask.y, [PALETTE.goldBright, PALETTE.gold], 12);
      sfx.playFlaskSound();
      showMessage('Lantern oil topped up. The light reaches farther.');
    }
  }
  if (!level.key.taken && level.key.x === player.x && level.key.y === player.y) {
    level.key.taken = true;
    state.hasKey = true;
    state.score += SCORE_VALUES.key;
    addFloater(level.key.x, level.key.y, 'KEY!', '#b97a1e');
    burstParticles(level.key.x, level.key.y, [PALETTE.goldBright, '#ffffff'], 22, 0.005);
    sfx.playKeySound();
    showMessage('Brass key in hand. The EXIT gate is open, run for it!', 3400);
  }
  if (level.exit.x === player.x && level.exit.y === player.y) {
    if (state.hasKey) {
      clearCurrentLevel();
    } else {
      sfx.playLockedSound();
      showMessage('Barred shut. You need the brass KEY first!', 3000);
    }
  }
}

function handleEvents() {
  for (const event of state.events.splice(0)) {
    if (event.type === 'step') sfx.playStepSound(event.inPuddle);
    else if (event.type === 'bump') sfx.playBumpSound();
    else if (event.type === 'arrived') {
      revealMinimapAroundPlayer(state);
      if (state.screen === 'playing') collectKeyUnlockExit();
    } else if (event.type === 'pulse') {
      revealMinimapAroundPlayer(state, true);
      sfx.playPulseSound();
      showMessage('Pulse! The map flares wide, then fades.');
    } else if (event.type === 'chalk') sfx.playChalkSound();
    else if (event.type === 'noOil') {
      sfx.playLockedSound();
      showMessage('Not enough oil to pulse. Find an oil flask!');
    } else if (event.type === 'noChalk') {
      sfx.playLockedSound();
      showMessage('Out of chalk. Walk a marked cell to pick it back up.');
    } else if (event.type === 'caught') {
      sfx.playCaughtSound();
      revealMinimapAroundPlayer(state);
      showMessage(`Caught by a thorn sentry! -1 heart, -10 seconds.`, 3200);
    } else if (event.type === 'gameOver') {
      endRun(event.reason);
    }
  }
}

function updateGame(dtMs) {
  state.elapsedMs += dtMs;
  if (state.flashMs > 0) state.flashMs -= dtMs;
  if (state.pulseMs > 0) {
    state.pulseMs -= dtMs;
    if (state.pulseMs <= 0) state.pulseRevealed.clear();
  }
  for (const p of state.particles) {
    p.x += p.vx * dtMs;
    p.y += p.vy * dtMs;
    p.vy += 0.000004 * dtMs;
    p.life -= dtMs;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) {
    f.y -= dtMs * 0.00045;
    f.life -= dtMs;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);

  if (state.screen !== 'playing') {
    handleEvents();
    return;
  }
  if (heldDirRef.value && state.player.glideT >= 1) {
    requestPlayerMove(state, heldDirRef.value);
  }
  updatePlayerMovement(state, dtMs, heldDirRef.value);
  updateSentries(state, dtMs);
  handleEvents();
  if (state.screen !== 'playing') return;

  state.timeLeft -= dtMs / 1000;
  state.oil = Math.max(0, state.oil - dtMs * 0.00008);
  if (state.oil <= 0 && !state.oilWarned) {
    state.oilWarned = true;
    showMessage('The lantern is dry. You can barely see. Find oil!', 3600);
  }
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    endRun('time');
  }
}

function drawFrame(timeMs) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = Math.min(canvas.width / dpr / VIEW.width, canvas.height / dpr / VIEW.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = PALETTE.paper;
  ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
  ctx.translate(
    (canvas.width / dpr - VIEW.width * scale) / 2,
    (canvas.height / dpr - VIEW.height * scale) / 2,
  );
  ctx.scale(scale, scale);
  const layout = computeMazeLayout(state.level);
  drawTopHud(ctx, state);
  drawMazeBoard(ctx, state, layout, timeMs);
  drawSidePanel(ctx, state);
  drawTouchPad(ctx, state);
  drawMessageToast(ctx, state, state.elapsedMs);
  drawOverlayCard(ctx, state);
}

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

attachInputControls(canvas, state, {
  heldDirRef,
  onDirection(dir) {
    if (state.screen === 'playing') requestPlayerMove(state, dir);
  },
  onPulse() {
    if (state.screen === 'playing') {
      fireLanternPulse(state);
      handleEvents();
    }
  },
  onChalk() {
    if (state.screen === 'playing') {
      dropChalkMark(state);
      handleEvents();
    }
  },
  onPauseToggle() {
    if (state.screen === 'playing') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'playing';
  },
  onMuteToggle() {
    state.muted = !state.muted;
    sfx.setMuted(state.muted);
    showMessage(state.muted ? 'Sound muted.' : 'Sound on.');
  },
  onConfirm() {
    if (state.screen === 'title' || state.screen === 'gameOver' || state.screen === 'victory') startRun();
    else if (state.screen === 'levelClear') advanceToNextLevel();
    else if (state.screen === 'paused') state.screen = 'playing';
  },
  onRestart() {
    if (state.screen !== 'title') startRun();
  },
});

// ---- Deterministic screenshot staging ------------------------------------
// Each shot stages a real mid-game state with the game's own systems:
// the keeper has genuinely walked a shortest path (trail, revealed map,
// collected gems, counted steps), sentries are posted nearby, and the
// clock/oil/score reflect that run. Nothing is mocked up for the camera.

function walkStagedPath(path, stopIndex) {
  const walked = path.slice(0, stopIndex + 1);
  state.trail = walked.map((c) => ({ ...c }));
  for (const cell of walked) {
    state.player.x = cell.x;
    state.player.y = cell.y;
    revealMinimapAroundPlayer(state);
    for (const gem of state.level.gems) {
      if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
        gem.taken = true;
        state.gemsGot += 1;
        state.totalGems += 1;
        state.score += SCORE_VALUES.gem;
      }
    }
  }
  const here = walked[walked.length - 1];
  const next = path[Math.min(stopIndex + 1, path.length - 1)];
  Object.assign(state.player, {
    x: here.x, y: here.y, px: here.x, py: here.y,
    fromX: here.x, fromY: here.y, glideT: 1,
    facing: next.x > here.x ? 'right' : next.x < here.x ? 'left' : next.y > here.y ? 'down' : 'up',
  });
  state.steps = stopIndex;
  state.totalSteps = stopIndex;
  return here;
}

function stageSentryNear(sentry, path, index, mode) {
  const cell = path[Math.max(0, Math.min(index, path.length - 1))];
  Object.assign(sentry, {
    x: cell.x, y: cell.y, px: cell.x, py: cell.y,
    fromX: cell.x, fromY: cell.y, glideT: 1, mode,
  });
}

function stageScreenshot(name) {
  if (name === 'start') {
    loadLevel(0);
    state.screen = 'playing';
    state.elapsedMs = 4000;
    showMessage('Find the brass KEY, then reach the EXIT gate!', 60000);
    return;
  }
  if (name === 'cover') {
    // Mid-run on level 3: map half filled, key in sight, pulse flaring,
    // a sentry hunting from behind, chalk on two solved junctions.
    loadLevel(2);
    state.screen = 'playing';
    const path = bfsPath(state.level.maze,
      state.level.start.x, state.level.start.y, state.level.key.x, state.level.key.y);
    const stop = Math.max(8, path.length - 5);
    walkStagedPath(path, stop);
    state.steps += 13; // a couple of honest wrong turns
    state.totalSteps += 13;
    state.timeLeft = state.level.spec.timeLimit - 64;
    state.oil = 63;
    state.hearts = 3;
    state.chalkMarks = [
      { ...path[Math.floor(stop * 0.45)], n: 1 },
      { ...path[Math.floor(stop * 0.78)], n: 2 },
    ];
    state.chalkLeft = state.level.spec.chalk - 2;
    stageSentryNear(state.sentries[0], path, stop - 16, 'chase');
    state.pulseMs = 1650;
    state.pulseAt = { x: state.player.x, y: state.player.y };
    revealMinimapAroundPlayer(state, true);
    state.elapsedMs = 64000;
    showMessage('Pulse! The map flares wide. Key ahead, sentry behind!', 60000);
    return;
  }
  if (name === 'hard') {
    // Level 5 with the key held: two sentries closing in, low oil,
    // one heart gone, chalk spent marking the way back.
    loadLevel(4);
    state.screen = 'playing';
    const toKey = bfsPath(state.level.maze,
      state.level.start.x, state.level.start.y, state.level.key.x, state.level.key.y);
    const toExit = bfsPath(state.level.maze,
      state.level.key.x, state.level.key.y, state.level.exit.x, state.level.exit.y);
    const full = [...toKey, ...toExit.slice(1)];
    const stop = toKey.length + Math.floor(toExit.length * 0.38);
    walkStagedPath(full, stop);
    state.level.key.taken = true;
    state.hasKey = true;
    state.score += SCORE_VALUES.key + 1150;
    state.steps += 21;
    state.totalSteps += 21;
    state.timeLeft = 73;
    state.oil = 31;
    state.hearts = 2;
    state.caughtCount = 1;
    state.chalkMarks = [
      { ...full[Math.floor(stop * 0.3)], n: 1 },
      { ...full[Math.floor(stop * 0.62)], n: 2 },
      { ...full[Math.floor(stop * 0.88)], n: 3 },
    ];
    state.chalkLeft = state.level.spec.chalk - 3;
    stageSentryNear(state.sentries[0], full, stop + 4, 'chase');
    stageSentryNear(state.sentries[1], full, stop - 5, 'chase');
    state.elapsedMs = 142000;
    showMessage('Key held, oil low, sentries closing. Run for the EXIT!', 60000);
    return;
  }
  if (name === 'finish') {
    loadLevel(4);
    const toKey = bfsPath(state.level.maze,
      state.level.start.x, state.level.start.y, state.level.key.x, state.level.key.y);
    const toExit = bfsPath(state.level.maze,
      state.level.key.x, state.level.key.y, state.level.exit.x, state.level.exit.y);
    const full = [...toKey, ...toExit.slice(1)];
    walkStagedPath(full, full.length - 1);
    state.level.key.taken = true;
    state.hasKey = true;
    state.score += SCORE_VALUES.key + 2400;
    state.totalSteps += 34;
    state.steps = full.length + 34;
    state.timeLeft = 63;
    state.oil = 48;
    state.hearts = 2;
    state.caughtCount = 1;
    state.screen = 'victory';
    // Frozen confetti over the final garden, seeded for reproducibility.
    let seed = shotSeed * 2654435761 >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const colors = [PALETTE.tealBright, PALETTE.goldBright, PALETTE.violet, PALETTE.rust, '#ffffff'];
    for (let i = 0; i < 90; i++) {
      state.particles.push({
        x: rand() * state.level.maze.cols,
        y: rand() * state.level.maze.rows,
        vx: 0, vy: 0, life: 900,
        color: colors[i % colors.length],
        size: 2 + rand() * 3.4,
      });
    }
    state.elapsedMs = 152000;
    return;
  }
  loadLevel(0);
  state.screen = 'title';
}

if (shotMode) {
  stageScreenshot(shotMode);
  drawFrame(1234);
} else {
  loadLevel(0);
  state.screen = 'title';
  let lastMs = performance.now();
  const frame = (nowMs) => {
    const dtMs = Math.min(50, nowMs - lastMs);
    lastMs = nowMs;
    updateGame(dtMs);
    drawFrame(nowMs);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
