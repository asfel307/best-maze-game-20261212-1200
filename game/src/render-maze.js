// Rendering the hedge maze itself for Glowhedge: cream gravel paths,
// deep-green hedge walls with leaf speckle, a glowing exit gate, the
// lantern keeper, thorn sentries, pickups, puddles, chalk marks, the
// footprint trail, lantern fog, particles and floating score text.
// Everything is drawn with canvas shapes; there are no image assets.

import { lanternRadius } from './player-movement.js';

export const VIEW = { width: 1280, height: 480 };
export const MAZE_FRAME = { x: 14, y: 68, w: 894, h: 398 };
export const PANEL_FRAME = { x: 922, y: 68, w: 344, h: 398 };

export const PALETTE = {
  paper: '#f6ecd4',
  panel: '#fff9ea',
  panelEdge: '#d8c08f',
  ink: '#33402c',
  softInk: '#6b7257',
  hedge: '#2f6b3d',
  hedgeTop: '#47945a',
  hedgeLeaf: '#5cab6d',
  floorA: '#faf2dd',
  floorB: '#f0e0ba',
  gold: '#e8a91c',
  goldBright: '#ffd34d',
  teal: '#0e7c7b',
  tealBright: '#17b3a6',
  rust: '#c1442e',
  violet: '#8b4fc4',
  puddle: '#7db8d9',
  chalk: '#e2703a',
};

// Fit the maze grid into its frame with square cells, centred.
export function computeMazeLayout(level) {
  const cell = Math.floor(Math.min(
    (MAZE_FRAME.w - 20) / level.maze.cols,
    (MAZE_FRAME.h - 20) / level.maze.rows,
  ));
  const w = cell * level.maze.cols;
  const h = cell * level.maze.rows;
  return {
    cell,
    ox: MAZE_FRAME.x + Math.round((MAZE_FRAME.w - w) / 2),
    oy: MAZE_FRAME.y + Math.round((MAZE_FRAME.h - h) / 2),
    w, h,
  };
}

export function cellCenter(layout, cx, cy) {
  return {
    x: layout.ox + (cx + 0.5) * layout.cell,
    y: layout.oy + (cy + 0.5) * layout.cell,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export { roundRect };

// Deterministic speckle so hedges look leafy but never shimmer.
function speckleHash(a, b) {
  let h = (a * 374761393 + b * 668265263) ^ 0x5bf03635;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawFloorAndHedges(ctx, state, layout) {
  const { maze } = state.level;
  const { cell, ox, oy } = layout;
  for (const c of maze.cells) {
    ctx.fillStyle = (c.x + c.y) % 2 === 0 ? PALETTE.floorA : PALETTE.floorB;
    ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell + 1, cell + 1);
  }
  // Footprint trail: where the keeper has already walked.
  ctx.fillStyle = 'rgba(160,120,60,0.35)';
  for (const step of state.trail) {
    const p = cellCenter(layout, step.x, step.y);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.6, cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  // Hedge walls: thick rounded strokes along every closed side.
  const thick = Math.max(5, cell * 0.36);
  ctx.lineCap = 'round';
  const segments = [];
  for (const c of maze.cells) {
    const x0 = ox + c.x * cell;
    const y0 = oy + c.y * cell;
    if (c.walls.n) segments.push([x0, y0, x0 + cell, y0, c.x, c.y * 2]);
    if (c.walls.w) segments.push([x0, y0, x0, y0 + cell, c.x * 2, c.y]);
    if (c.x === maze.cols - 1 && c.walls.e) segments.push([x0 + cell, y0, x0 + cell, y0 + cell, c.x * 2 + 1, c.y]);
    if (c.y === maze.rows - 1 && c.walls.s) segments.push([x0, y0 + cell, x0 + cell, y0 + cell, c.x, c.y * 2 + 1]);
  }
  for (const [x1, y1, x2, y2] of segments) {
    ctx.strokeStyle = PALETTE.hedge;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  for (const [x1, y1, x2, y2, hx, hy] of segments) {
    ctx.strokeStyle = PALETTE.hedgeTop;
    ctx.lineWidth = thick * 0.55;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - thick * 0.14);
    ctx.lineTo(x2, y2 - thick * 0.14);
    ctx.stroke();
    ctx.fillStyle = PALETTE.hedgeLeaf;
    for (let i = 0; i < 3; i++) {
      const t = speckleHash(hx * 3 + i, hy * 5 + i);
      const lx = x1 + (x2 - x1) * t + (speckleHash(hy, i) - 0.5) * thick * 0.5;
      const ly = y1 + (y2 - y1) * t - thick * 0.16 + (speckleHash(hx, i) - 0.5) * thick * 0.4;
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(1.2, cell * 0.055), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawPuddle(ctx, layout, p, timeMs) {
  const c = cellCenter(layout, p.x, p.y);
  const r = layout.cell * 0.36;
  ctx.fillStyle = PALETTE.puddle;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + r * 0.15, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  const ripple = 0.35 + 0.3 * ((timeMs / 1400 + p.x * 0.37) % 1);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + r * 0.15, r * ripple, r * 0.62 * ripple, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawGem(ctx, layout, gem, timeMs) {
  const c = cellCenter(layout, gem.x, gem.y);
  const s = layout.cell * 0.3;
  const bob = Math.sin(timeMs / 420 + gem.x * 1.7 + gem.y) * layout.cell * 0.05;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.fillStyle = PALETTE.violet;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.72, -s * 0.15);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.72, -s * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.72, -s * 0.15);
  ctx.lineTo(0, -s * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFlask(ctx, layout, flask, timeMs) {
  const c = cellCenter(layout, flask.x, flask.y);
  const s = layout.cell;
  const bob = Math.sin(timeMs / 500 + flask.x) * s * 0.04;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.fillStyle = '#b97a1e';
  roundRect(ctx, -s * 0.16, -s * 0.05, s * 0.32, s * 0.38, s * 0.1);
  ctx.fill();
  ctx.fillStyle = PALETTE.goldBright;
  roundRect(ctx, -s * 0.12, s * 0.08, s * 0.24, s * 0.2, s * 0.07);
  ctx.fill();
  ctx.fillStyle = '#7a4d12';
  ctx.fillRect(-s * 0.07, -s * 0.22, s * 0.14, s * 0.18);
  ctx.restore();
}

// A small labelled pill above a point of interest, readable at a glance.
export function drawLabelPill(ctx, x, y, text, bg) {
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = bg;
  roundRect(ctx, x - w / 2, y - 9, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

function drawBrassKey(ctx, layout, key, timeMs) {
  const c = cellCenter(layout, key.x, key.y);
  const s = layout.cell;
  const bob = Math.sin(timeMs / 380) * s * 0.06;
  // Warm halo so the key reads as treasure, not clutter.
  const halo = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, s * 0.85);
  halo.addColorStop(0, 'rgba(255,211,77,0.55)');
  halo.addColorStop(1, 'rgba(255,211,77,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(c.x, c.y, s * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(-0.5);
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = Math.max(3, s * 0.13);
  ctx.beginPath();
  ctx.arc(-s * 0.2, 0, s * 0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(s * 0.42, 0);
  ctx.moveTo(s * 0.3, 0);
  ctx.lineTo(s * 0.3, s * 0.18);
  ctx.moveTo(s * 0.44, 0);
  ctx.lineTo(s * 0.44, s * 0.22);
  ctx.stroke();
  ctx.restore();
  drawLabelPill(ctx, c.x, c.y - s * 0.72, 'KEY', '#b97a1e');
}

function drawExitGate(ctx, state, layout, timeMs) {
  const { exit } = state.level;
  const c = cellCenter(layout, exit.x, exit.y);
  const s = layout.cell;
  const unlocked = state.hasKey;
  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 460);
  // Beacon glow: the way out is always worth finding, even in fog.
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, s * (1.5 + pulse * 0.35));
  glow.addColorStop(0, unlocked ? 'rgba(23,179,166,0.6)' : 'rgba(232,169,28,0.5)');
  glow.addColorStop(1, 'rgba(23,179,166,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c.x, c.y, s * 1.9, 0, Math.PI * 2);
  ctx.fill();
  // Stone arch with a door: barred gold while locked, open teal light once free.
  ctx.fillStyle = unlocked ? PALETTE.tealBright : '#8a6a35';
  roundRect(ctx, c.x - s * 0.48, c.y - s * 0.52, s * 0.96, s * 1.04, s * 0.4);
  ctx.fill();
  ctx.fillStyle = unlocked ? '#d8fff6' : '#5d451f';
  roundRect(ctx, c.x - s * 0.35, c.y - s * 0.4, s * 0.7, s * 0.92, s * 0.3);
  ctx.fill();
  if (!unlocked) {
    ctx.strokeStyle = PALETTE.goldBright;
    ctx.lineWidth = Math.max(2.4, s * 0.09);
    for (const off of [-0.16, 0, 0.16]) {
      ctx.beginPath();
      ctx.moveTo(c.x + off * s, c.y - s * 0.34);
      ctx.lineTo(c.x + off * s, c.y + s * 0.44);
      ctx.stroke();
    }
    // Padlock.
    ctx.fillStyle = PALETTE.gold;
    roundRect(ctx, c.x - s * 0.15, c.y - s * 0.02, s * 0.3, s * 0.26, s * 0.06);
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = Math.max(2.4, s * 0.08);
    ctx.beginPath();
    ctx.arc(c.x, c.y - s * 0.02, s * 0.11, Math.PI, 0);
    ctx.stroke();
  } else {
    ctx.fillStyle = PALETTE.teal;
    ctx.font = `800 ${Math.round(s * 0.62)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('\u2191', c.x, c.y + s * 0.04);
  }
  drawLabelPill(ctx, Math.max(MAZE_FRAME.x + 52, Math.min(MAZE_FRAME.x + MAZE_FRAME.w - 52, c.x)), Math.max(MAZE_FRAME.y + 24, c.y - s * 0.82), unlocked ? 'EXIT OPEN' : 'EXIT \u00b7 LOCKED',
    unlocked ? PALETTE.teal : '#8a6a35');
}

function drawChalkMarks(ctx, state, layout) {
  for (const mark of state.chalkMarks) {
    const c = cellCenter(layout, mark.x, mark.y);
    const r = layout.cell * 0.24;
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x - r, c.y - r);
    ctx.lineTo(c.x + r, c.y + r);
    ctx.moveTo(c.x + r, c.y - r);
    ctx.lineTo(c.x - r, c.y + r);
    ctx.stroke();
    ctx.fillStyle = PALETTE.chalk;
    ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(mark.n), c.x + r + 5, c.y - r);
  }
}

function drawSentry(ctx, layout, sentry, timeMs) {
  const c = cellCenter(layout, sentry.px, sentry.py);
  const s = layout.cell;
  const r = s * 0.34;
  const wobble = Math.sin(timeMs / 260 + sentry.seedPhase) * 0.08;
  if (sentry.mode === 'chase') {
    ctx.strokeStyle = 'rgba(193,68,46,0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.45, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Thorn ball: rust-red spikes around a dark core.
  ctx.fillStyle = PALETTE.rust;
  ctx.beginPath();
  const spikes = 9;
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2 + wobble;
    const rad = i % 2 === 0 ? r * 1.18 : r * 0.78;
    const px = c.x + Math.cos(angle) * rad;
    const py = c.y + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7e2a1a';
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * 0.68, 0, Math.PI * 2);
  ctx.fill();
  // Eyes.
  for (const off of [-0.22, 0.22]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(c.x + off * s, c.y - s * 0.05, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b140d';
    ctx.beginPath();
    ctx.arc(c.x + off * s, c.y - s * 0.03, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  if (sentry.mode === 'chase') {
    drawLabelPill(ctx, c.x, c.y - s * 0.72, '!', PALETTE.rust);
  }
}

function drawLanternKeeper(ctx, state, layout, timeMs) {
  const player = state.player;
  const c = cellCenter(layout, player.px, player.py);
  const s = layout.cell;
  let bumpX = 0;
  let bumpY = 0;
  if (player.bumpMs > 0 && player.bumpDir) {
    const k = Math.sin((player.bumpMs / 130) * Math.PI) * s * 0.12;
    if (player.bumpDir === 'left') bumpX = -k;
    if (player.bumpDir === 'right') bumpX = k;
    if (player.bumpDir === 'up') bumpY = -k;
    if (player.bumpDir === 'down') bumpY = k;
  }
  const bob = player.glideT < 1 ? Math.abs(Math.sin(timeMs / 70)) * s * 0.05 : 0;
  ctx.save();
  ctx.translate(c.x + bumpX, c.y + bumpY - bob);
  if (player.invulnerableMs > 0 && Math.floor(timeMs / 160) % 2 === 0) ctx.globalAlpha = 0.45;
  // Bright halo ring so the keeper is findable at a glance.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(14,124,123,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.52, 0, Math.PI * 2);
  ctx.stroke();
  // Soft shadow.
  ctx.fillStyle = 'rgba(70,60,30,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.36 + bob, s * 0.3, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Teal coat.
  ctx.fillStyle = PALETTE.teal;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.08);
  ctx.quadraticCurveTo(s * 0.34, s * 0.05, s * 0.3, s * 0.38);
  ctx.lineTo(-s * 0.3, s * 0.38);
  ctx.quadraticCurveTo(-s * 0.34, s * 0.05, 0, -s * 0.08);
  ctx.fill();
  ctx.fillStyle = PALETTE.goldBright;
  ctx.fillRect(-s * 0.3, s * 0.3, s * 0.6, s * 0.07);
  // Head and keeper's cap.
  ctx.fillStyle = '#f2c094';
  ctx.beginPath();
  ctx.arc(0, -s * 0.24, s * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b97a1e';
  ctx.beginPath();
  ctx.arc(0, -s * 0.3, s * 0.22, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-s * 0.27, -s * 0.32, s * 0.54, s * 0.07);
  // Eyes look toward facing.
  const look = { left: [-0.05, 0], right: [0.05, 0], up: [0, -0.04], down: [0, 0.04] }[player.facing] || [0, 0];
  ctx.fillStyle = '#26301f';
  for (const off of [-0.08, 0.08]) {
    ctx.beginPath();
    ctx.arc((off + look[0]) * s, (-0.22 + look[1]) * s, s * 0.032, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern, held out front, always lit.
  const lx = s * 0.4;
  const ly = s * 0.12;
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.55);
  flame.addColorStop(0, 'rgba(255,220,120,0.85)');
  flame.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, s * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6b4a16';
  roundRect(ctx, lx - s * 0.1, ly - s * 0.14, s * 0.2, s * 0.28, s * 0.05);
  ctx.fill();
  ctx.fillStyle = PALETTE.goldBright;
  roundRect(ctx, lx - s * 0.06, ly - s * 0.09, s * 0.12, s * 0.18, s * 0.04);
  ctx.fill();
  ctx.restore();
}

// Lantern fog: corridors far from the keeper sink into dusk-green shade,
// but hedges stay readable. The exit beacon and its label shine through.
function drawLanternFog(ctx, state, layout) {
  const { maze, exit } = state.level;
  const radius = lanternRadius(state);
  const { cell, ox, oy } = layout;
  for (const c of maze.cells) {
    const dx = c.x - state.player.px;
    const dy = c.y - state.player.py;
    const dist = Math.hypot(dx, dy);
    if (dist <= radius) continue;
    let alpha = Math.min(0.5, (dist - radius) * 0.14);
    if (c.x === exit.x && c.y === exit.y) alpha *= 0.25;
    ctx.fillStyle = `rgba(52,74,52,${alpha.toFixed(3)})`;
    ctx.fillRect(ox + c.x * cell - 1, oy + c.y * cell - 1, cell + 2, cell + 2);
  }
  // Warm pool of light around the keeper.
  const p = cellCenter(layout, state.player.px, state.player.py);
  const light = ctx.createRadialGradient(p.x, p.y, cell * 0.4, p.x, p.y, cell * radius);
  light.addColorStop(0, 'rgba(255,214,110,0.20)');
  light.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = light;
  ctx.fillRect(ox, oy, layout.w, layout.h);
}

function drawPulseRing(ctx, state, layout) {
  if (state.pulseMs <= 0 || !state.pulseAt) return;
  const c = cellCenter(layout, state.pulseAt.x, state.pulseAt.y);
  const progress = 1 - state.pulseMs / 2600;
  const r = layout.cell * (1 + progress * 7.5);
  ctx.strokeStyle = `rgba(232,169,28,${(0.75 * (1 - progress)).toFixed(3)})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,211,77,${(0.4 * (1 - progress)).toFixed(3)})`;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * 0.82, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawParticles(ctx, state, layout) {
  for (const p of state.particles) {
    const c = cellCenter(layout, p.x, p.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 600));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(c.x, c.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawFloatingTexts(ctx, state, layout) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of state.floaters) {
    const c = cellCenter(layout, f.x, f.y);
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 700));
    ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(255,249,234,0.9)';
    ctx.lineWidth = 4;
    ctx.strokeText(f.text, c.x, c.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.x, c.y);
  }
  ctx.globalAlpha = 1;
}

// The whole maze board, back to front.
export function drawMazeBoard(ctx, state, layout, timeMs) {
  // Frame.
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, MAZE_FRAME.x, MAZE_FRAME.y, MAZE_FRAME.w, MAZE_FRAME.h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  roundRect(ctx, layout.ox - 6, layout.oy - 6, layout.w + 12, layout.h + 12, 10);
  ctx.clip();
  drawFloorAndHedges(ctx, state, layout);
  for (const p of state.level.puddles) drawPuddle(ctx, layout, p, timeMs);
  drawChalkMarks(ctx, state, layout);
  for (const gem of state.level.gems) if (!gem.taken) drawGem(ctx, layout, gem, timeMs);
  for (const flask of state.level.flasks) if (!flask.taken) drawFlask(ctx, layout, flask, timeMs);
  if (!state.level.key.taken) drawBrassKey(ctx, layout, state.level.key, timeMs);
  drawExitGate(ctx, state, layout, timeMs);
  for (const sentry of state.sentries) drawSentry(ctx, layout, sentry, timeMs);
  drawLanternKeeper(ctx, state, layout, timeMs);
  drawLanternFog(ctx, state, layout);
  // Exit label redrawn over fog so the goal is always findable.
  const ec = cellCenter(layout, state.level.exit.x, state.level.exit.y);
  drawLabelPill(ctx, Math.max(MAZE_FRAME.x + 52, Math.min(MAZE_FRAME.x + MAZE_FRAME.w - 52, ec.x)),
    Math.max(MAZE_FRAME.y + 24, ec.y - layout.cell * 0.82),
    state.hasKey ? 'EXIT OPEN' : 'EXIT \u00b7 LOCKED',
    state.hasKey ? PALETTE.teal : '#8a6a35');
  const startC = cellCenter(layout, state.level.start.x, state.level.start.y);
  drawLabelPill(ctx, startC.x + layout.cell * 0.4, startC.y - layout.cell * 0.72, 'START', '#7a8455');
  drawPulseRing(ctx, state, layout);
  drawParticles(ctx, state, layout);
  drawFloatingTexts(ctx, state, layout);
  if (state.flashMs > 0) {
    ctx.fillStyle = `rgba(193,68,46,${(0.22 * state.flashMs / 450).toFixed(3)})`;
    ctx.fillRect(layout.ox - 6, layout.oy - 6, layout.w + 12, layout.h + 12);
  }
  ctx.restore();
}
