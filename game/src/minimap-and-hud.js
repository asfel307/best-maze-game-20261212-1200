// Minimap and HUD for Glowhedge: the top status bar (level, clock, steps,
// score, key, hearts, lantern oil), the side panel with the fog-of-war
// minimap that fills in as you walk, the current objective, a legend,
// controls, clickable tool buttons, and the title / pause / finish cards.

import { cellIndex } from './maze-generation.js';
import { lanternRadius, PULSE_RADIUS } from './player-movement.js';
import { formatClock, LEVELS } from './level-progression.js';
import { MAZE_FRAME, PANEL_FRAME, PALETTE, roundRect, drawLabelPill } from './render-maze.js';

export const MINIMAP_RECT = { x: PANEL_FRAME.x + 16, y: PANEL_FRAME.y + 30, w: PANEL_FRAME.w - 32, h: 146 };

// Clickable panel buttons; input-controls.js hit-tests these rectangles.
export const PANEL_BUTTONS = [
  { id: 'pulse', label: '\u2726 Pulse', hint: 'Space', x: PANEL_FRAME.x + 16, y: PANEL_FRAME.y + 336, w: 74, h: 34 },
  { id: 'chalk', label: '\u2715 Chalk', hint: 'C', x: PANEL_FRAME.x + 98, y: PANEL_FRAME.y + 336, w: 74, h: 34 },
  { id: 'pause', label: '\u275a\u275a Pause', hint: 'P', x: PANEL_FRAME.x + 180, y: PANEL_FRAME.y + 336, w: 74, h: 34 },
  { id: 'sound', label: '\u266a Sound', hint: 'M', x: PANEL_FRAME.x + 262, y: PANEL_FRAME.y + 336, w: 66, h: 34 },
];

export const START_BUTTON = { x: MAZE_FRAME.x + MAZE_FRAME.w / 2 - 110, y: MAZE_FRAME.y + 268, w: 220, h: 48 };

// Reveal minimap cells around the keeper. Walking reveals permanently;
// a lantern pulse reveals a wide ring only while the flare lasts.
export function revealMinimapAroundPlayer(state, pulse = false) {
  const { maze } = state.level;
  const radius = pulse ? PULSE_RADIUS + 2 : Math.max(2.6, lanternRadius(state) * 0.82);
  const cx = state.player.x;
  const cy = state.player.y;
  const target = pulse ? state.pulseRevealed : state.revealed;
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.hypot(x - cx, y - cy) <= radius) target.add(cellIndex(maze, x, y));
    }
  }
}

function isCellKnown(state, x, y) {
  const i = cellIndex(state.level.maze, x, y);
  return state.revealed.has(i) || (state.pulseMs > 0 && state.pulseRevealed.has(i));
}

function drawMinimap(ctx, state) {
  const { maze, exit, key } = state.level;
  const rect = MINIMAP_RECT;
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MAP \u00b7 fills as you walk', rect.x, PANEL_FRAME.y + 16);
  const explored = Math.round((state.revealed.size / (maze.cols * maze.rows)) * 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.teal;
  ctx.fillText(`${explored}% explored`, rect.x + rect.w, PANEL_FRAME.y + 16);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#e7dbbc';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cw = rect.w / maze.cols;
  const ch = rect.h / maze.rows;
  const px = (x) => rect.x + x * cw;
  const py = (y) => rect.y + y * ch;

  // Revealed floor, then hedge walls of revealed cells.
  for (const c of maze.cells) {
    if (!isCellKnown(state, c.x, c.y)) continue;
    const pulseOnly = !state.revealed.has(cellIndex(maze, c.x, c.y));
    ctx.fillStyle = pulseOnly ? '#ffe9a8' : '#fdf6e0';
    ctx.fillRect(px(c.x), py(c.y), cw + 0.6, ch + 0.6);
  }
  ctx.strokeStyle = PALETTE.hedge;
  ctx.lineWidth = Math.max(1.4, cw * 0.24);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const c of maze.cells) {
    if (!isCellKnown(state, c.x, c.y)) continue;
    if (c.walls.n) { ctx.moveTo(px(c.x), py(c.y)); ctx.lineTo(px(c.x + 1), py(c.y)); }
    if (c.walls.w) { ctx.moveTo(px(c.x), py(c.y)); ctx.lineTo(px(c.x), py(c.y + 1)); }
    if (c.x === maze.cols - 1 && c.walls.e) { ctx.moveTo(px(c.x + 1), py(c.y)); ctx.lineTo(px(c.x + 1), py(c.y + 1)); }
    if (c.y === maze.rows - 1 && c.walls.s) { ctx.moveTo(px(c.x), py(c.y + 1)); ctx.lineTo(px(c.x + 1), py(c.y + 1)); }
  }
  ctx.stroke();

  // Footprints and chalk marks.
  ctx.fillStyle = 'rgba(160,120,60,0.55)';
  for (const step of state.trail) {
    ctx.beginPath();
    ctx.arc(px(step.x + 0.5), py(step.y + 0.5), 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.chalk;
  ctx.lineWidth = 2;
  for (const mark of state.chalkMarks) {
    const x = px(mark.x + 0.5);
    const y = py(mark.y + 0.5);
    ctx.beginPath();
    ctx.moveTo(x - 3.5, y - 3.5); ctx.lineTo(x + 3.5, y + 3.5);
    ctx.moveTo(x + 3.5, y - 3.5); ctx.lineTo(x - 3.5, y + 3.5);
    ctx.stroke();
  }

  // Points of interest: exit always marked (the goal), key and sentries
  // only once the map knows about them.
  if (!key.taken && isCellKnown(state, key.x, key.y)) {
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(px(key.x + 0.5), py(key.y + 0.5), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a5f10';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  for (const sentry of state.sentries) {
    if (!isCellKnown(state, sentry.x, sentry.y)) continue;
    ctx.fillStyle = PALETTE.rust;
    ctx.beginPath();
    ctx.arc(px(sentry.px + 0.5), py(sentry.py + 0.5), 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = state.hasKey ? PALETTE.tealBright : PALETTE.gold;
  roundRect(ctx, px(exit.x) + 1, py(exit.y) + 1, cw - 2, ch - 2, 2);
  ctx.fill();
  ctx.strokeStyle = state.hasKey ? PALETTE.teal : '#8a5f10';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  drawLabelPill(ctx, Math.max(rect.x + 24, Math.min(rect.x + rect.w - 24, px(exit.x + 0.5))), Math.max(rect.y + 11, py(exit.y) - 8), 'EXIT', state.hasKey ? PALETTE.teal : '#8a6a35');

  // The keeper.
  const kx = px(state.player.px + 0.5);
  const ky = py(state.player.py + 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(kx, ky, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.teal;
  ctx.beginPath();
  ctx.arc(kx, ky, 4.4, 0, Math.PI * 2);
  ctx.fill();
}

export function objectiveText(state) {
  if (state.screen === 'title') return 'Five hedge gardens. One lantern.';
  if (!state.hasKey) return 'Find the brass KEY, then reach EXIT.';
  return 'Key in hand! Reach the EXIT gate.';
}

function drawObjective(ctx, state) {
  const x = PANEL_FRAME.x + 16;
  const y = PANEL_FRAME.y + 188;
  const w = PANEL_FRAME.w - 32;
  ctx.fillStyle = '#eef6e4';
  roundRect(ctx, x, y, w, 46, 9);
  ctx.fill();
  ctx.strokeStyle = '#b9d29a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.hedge;
  ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('OBJECTIVE', x + 12, y + 12);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '700 14.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(objectiveText(state), x + 12, y + 31);
}

function legendDot(ctx, x, y, color, shape) {
  ctx.fillStyle = color;
  if (shape === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y);
    ctx.closePath(); ctx.fill();
  } else if (shape === 'square') {
    roundRect(ctx, x - 5, y - 5, 10, 10, 2); ctx.fill();
  } else if (shape === 'ellipse') {
    ctx.beginPath(); ctx.ellipse(x, y, 7, 4.4, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawLegend(ctx) {
  const x = PANEL_FRAME.x + 16;
  const y = PANEL_FRAME.y + 246;
  const items = [
    [PALETTE.gold, 'circle', 'Brass key'],
    [PALETTE.tealBright, 'square', 'Exit gate'],
    [PALETTE.rust, 'circle', 'Thorn sentry'],
    [PALETTE.puddle, 'ellipse', 'Puddle: slow'],
    [PALETTE.violet, 'diamond', 'Gem +50'],
    [PALETTE.goldBright, 'square', 'Oil flask'],
  ];
  ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  items.forEach(([color, shape, label], i) => {
    const colX = x + (i % 2) * 158;
    const rowY = y + Math.floor(i / 2) * 21;
    legendDot(ctx, colX + 7, rowY, color, shape);
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'left';
    ctx.fillText(label, colX + 20, rowY);
  });
}

function drawControlsAndButtons(ctx, state) {
  const x = PANEL_FRAME.x + 16;
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Arrows / WASD / swipe', x, PANEL_FRAME.y + 316);
  ctx.textAlign = 'right';
  ctx.fillText(`Chalk ${state.chalkLeft} \u00b7 Pulse = 9 oil`, x + PANEL_FRAME.w - 32, PANEL_FRAME.y + 316);
  ctx.textAlign = 'left';

  for (const button of PANEL_BUTTONS) {
    const active = (button.id === 'sound' && !state.muted)
      || (button.id === 'pause' && state.screen === 'paused')
      || (button.id === 'pulse' && state.pulseMs > 0);
    ctx.fillStyle = active ? '#e3f2e2' : '#fdf6e0';
    roundRect(ctx, button.x, button.y, button.w, button.h, 9);
    ctx.fill();
    ctx.strokeStyle = active ? PALETTE.hedgeTop : PALETTE.panelEdge;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const label = button.id === 'sound' && state.muted ? '\u266a Muted' : button.label;
    ctx.fillText(label, button.x + button.w / 2, button.y + 12);
    ctx.fillStyle = PALETTE.softInk;
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(button.hint, button.x + button.w / 2, button.y + 25);
  }
  ctx.textAlign = 'left';
}

export function drawSidePanel(ctx, state) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, PANEL_FRAME.x, PANEL_FRAME.y, PANEL_FRAME.w, PANEL_FRAME.h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawMinimap(ctx, state);
  drawObjective(ctx, state);
  drawLegend(ctx);
  drawControlsAndButtons(ctx, state);
  // Garden progress pips along the panel foot.
  const footY = PANEL_FRAME.y + 386;
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Gardens', PANEL_FRAME.x + 16, footY);
  for (let i = 0; i < LEVELS.length; i++) {
    ctx.fillStyle = i < state.level.index ? PALETTE.teal
      : i === state.level.index ? PALETTE.gold : '#d9cdb2';
    ctx.beginPath();
    ctx.arc(PANEL_FRAME.x + 86 + i * 24, footY, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.softInk;
  ctx.textAlign = 'right';
  ctx.fillText('R restart', PANEL_FRAME.x + PANEL_FRAME.w - 16, footY);
  ctx.textAlign = 'left';
}

function drawHeart(ctx, x, y, filled) {
  ctx.fillStyle = filled ? '#d94f5c' : '#d9cdb2';
  ctx.beginPath();
  ctx.moveTo(x, y + 7);
  ctx.bezierCurveTo(x - 11, y - 3, x - 6, y - 11, x, y - 4);
  ctx.bezierCurveTo(x + 6, y - 11, x + 11, y - 3, x, y + 7);
  ctx.fill();
}

function statChip(ctx, x, label, value, valueColor = PALETTE.ink) {
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, 16);
  ctx.fillStyle = valueColor;
  ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(value, x, 40);
  return x + Math.max(ctx.measureText(value).width, ctx.measureText(label).width) + 26;
}

// Top bar: the run is timed and counted, and it shows.
export function drawTopHud(ctx, state) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, 14, 8, 1252, 52, 13);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hedge;
  ctx.font = '900 23px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('GLOWHEDGE', 30, 27);
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`Level ${state.level.index + 1} of ${LEVELS.length} \u00b7 ${state.level.spec.name}`, 30, 47);

  let x = 252;
  x = statChip(ctx, x, 'TIME LEFT', formatClock(state.timeLeft),
    state.timeLeft <= 20 ? PALETTE.rust : PALETTE.ink);
  x = statChip(ctx, x, 'STEPS', String(state.steps));
  x = statChip(ctx, x, 'SCORE', state.score.toLocaleString('en-US'));
  x = statChip(ctx, x, 'GEMS', `${state.gemsGot}/${state.level.gems.length}`);

  // Key status.
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('KEY', x, 16);
  ctx.strokeStyle = state.hasKey ? PALETTE.gold : '#cbbd97';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(x + 9, 40, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 15, 40);
  ctx.lineTo(x + 34, 40);
  ctx.moveTo(x + 27, 40);
  ctx.lineTo(x + 27, 47);
  ctx.moveTo(x + 34, 40);
  ctx.lineTo(x + 34, 48);
  ctx.stroke();
  ctx.fillStyle = state.hasKey ? '#8a5f10' : PALETTE.softInk;
  ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(state.hasKey ? 'HELD' : 'find it', x + 42, 40);
  x += 118;

  // Hearts.
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('HEARTS', x, 16);
  for (let i = 0; i < 3; i++) drawHeart(ctx, x + 12 + i * 26, 40, i < state.hearts);
  x += 104;

  // Lantern oil bar: the resource wrong turns burn.
  ctx.fillStyle = PALETTE.softInk;
  ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LANTERN OIL', x, 16);
  const barW = 1246 - x;
  ctx.fillStyle = '#e7dbbc';
  roundRect(ctx, x, 31, barW, 17, 8);
  ctx.fill();
  const oilShare = Math.max(0, Math.min(1, state.oil / 100));
  ctx.fillStyle = oilShare < 0.22 ? PALETTE.rust : PALETTE.gold;
  if (oilShare > 0.01) {
    roundRect(ctx, x + 2, 33, (barW - 4) * oilShare, 13, 6);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.ink;
  ctx.font = '800 12.5px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(state.oil)}%`, x + barW / 2, 40);
  ctx.textAlign = 'left';
}

// Transient toast pill along the bottom of the maze board.
export function drawMessageToast(ctx, state, nowMs) {
  if (!state.message || nowMs > state.message.until) return;
  const text = state.message.text;
  ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 36;
  const x = MAZE_FRAME.x + (MAZE_FRAME.w - w) / 2;
  const y = MAZE_FRAME.y + MAZE_FRAME.h - 46;
  ctx.fillStyle = 'rgba(51,64,44,0.92)';
  roundRect(ctx, x, y, w, 34, 17);
  ctx.fill();
  ctx.fillStyle = '#fff9ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + 18);
  ctx.textAlign = 'left';
}

function drawCard(ctx, title, titleColor, lines, buttonText) {
  const cx = MAZE_FRAME.x + MAZE_FRAME.w / 2;
  ctx.fillStyle = 'rgba(246,236,212,0.62)';
  roundRect(ctx, MAZE_FRAME.x, MAZE_FRAME.y, MAZE_FRAME.w, MAZE_FRAME.h, 14);
  ctx.fill();
  const cardW = 560;
  const cardH = 302;
  const cardX = cx - cardW / 2;
  const cardY = MAZE_FRAME.y + 42;
  ctx.fillStyle = 'rgba(255,249,234,0.97)';
  roundRect(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = titleColor;
  ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, cx, cardY + 46);
  ctx.fillStyle = PALETTE.ink;
  lines.forEach((line, i) => {
    ctx.font = line.bold ? '800 17px "Segoe UI", system-ui, sans-serif' : '600 15.5px "Segoe UI", system-ui, sans-serif';
    if (line.color) ctx.fillStyle = line.color; else ctx.fillStyle = PALETTE.ink;
    ctx.fillText(line.text, cx, cardY + 84 + i * 25);
  });
  if (buttonText) {
    ctx.fillStyle = PALETTE.teal;
    roundRect(ctx, START_BUTTON.x, START_BUTTON.y, START_BUTTON.w, START_BUTTON.h, 13);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(buttonText, cx, START_BUTTON.y + START_BUTTON.h / 2 + 1);
  }
  ctx.textAlign = 'left';
}

export function drawOverlayCard(ctx, state) {
  if (state.screen === 'title') {
    drawCard(ctx, 'GLOWHEDGE', PALETTE.hedge, [
      { text: 'The Lantern Keeper\u2019s Maze', bold: true, color: PALETTE.teal },
      { text: 'Dusk is falling on five hedge gardens. Find each brass key,' },
      { text: 'slip past the thorn sentries, and reach the exit gate' },
      { text: 'before your lantern oil and the clock run out.' },
      { text: 'Arrows / WASD move \u00b7 Space pulse \u00b7 C chalk \u00b7 P pause', bold: true },
      { text: 'Wrong turns burn oil. Puddles slow you. Sentries cost hearts.' },
    ], 'START \u00b7 Enter');
  } else if (state.screen === 'paused') {
    drawCard(ctx, 'PAUSED', PALETTE.hedge, [
      { text: 'The lantern waits with you.', bold: true },
      { text: `Level ${state.level.index + 1} \u00b7 ${state.level.spec.name}` },
      { text: `Time left ${formatClock(state.timeLeft)} \u00b7 Steps ${state.steps} \u00b7 Score ${state.score.toLocaleString('en-US')}` },
      { text: 'Press P or tap Resume to keep walking.' },
    ], 'RESUME \u00b7 P');
  } else if (state.screen === 'levelClear') {
    drawCard(ctx, 'GATE REACHED!', PALETTE.teal, [
      { text: `${state.level.spec.name} cleared`, bold: true },
      { text: `Time bonus +${state.lastBonus.time} \u00b7 Hearts bonus +${state.lastBonus.hearts}` },
      { text: `Steps ${state.steps} \u00b7 Score ${state.score.toLocaleString('en-US')}`, bold: true },
      { text: 'The next hedge is bigger, and less forgiving\u2026' },
    ], 'NEXT GARDEN \u00b7 Enter');
  } else if (state.screen === 'gameOver') {
    drawCard(ctx, 'THE LANTERN FADES', PALETTE.rust, [
      { text: state.gameOverReason === 'time' ? 'The clock ran out in the hedge.' : 'The sentries caught you one time too many.', bold: true },
      { text: `Reached level ${state.level.index + 1} of ${LEVELS.length} \u00b7 ${state.level.spec.name}` },
      { text: `Steps ${state.steps} \u00b7 Gems ${state.totalGems} \u00b7 Score ${state.score.toLocaleString('en-US')}`, bold: true },
      { text: 'Chalk your junctions. Pulse before you commit.' },
    ], 'TRY AGAIN \u00b7 Enter');
  } else if (state.screen === 'victory') {
    drawCard(ctx, 'DAWN KEEPER!', PALETTE.teal, [
      { text: 'All five hedge gardens cleared before dark.', bold: true },
      { text: `Final score  ${state.score.toLocaleString('en-US')}`, bold: true, color: '#8a5f10' },
      { text: `Total steps ${state.totalSteps} \u00b7 Gems ${state.totalGems} \u00b7 Caught ${state.caughtCount} time${state.caughtCount === 1 ? '' : 's'}` },
      { text: `Hearts left ${state.hearts} \u00b7 Oil left ${Math.round(state.oil)}%` },
      { text: `Time to spare ${formatClock(state.timeLeft)} \u00b7 Gardens 5 of 5` },
      { text: 'The hedges sleep. The lanterns stay lit.' },
    ], 'PLAY AGAIN \u00b7 Enter');
  }
}
