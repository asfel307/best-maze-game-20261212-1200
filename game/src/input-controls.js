// Input controls for Glowhedge: keyboard (arrows/WASD plus tool keys),
// mouse (clickable panel buttons and the card button, click the maze to
// pulse), and touch (swipe to walk, tap buttons, on-screen direction pad
// that appears after the first touch).

import { PANEL_BUTTONS, START_BUTTON } from './minimap-and-hud.js';
import { MAZE_FRAME, VIEW } from './render-maze.js';

const KEY_TO_DIR = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowRight: 'right', KeyD: 'right',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
};

// On-screen direction pad, bottom-right of the maze board (touch only).
export const TOUCH_PAD = [
  { dir: 'up', label: '\u25b2', x: MAZE_FRAME.x + MAZE_FRAME.w - 118, y: MAZE_FRAME.y + MAZE_FRAME.h - 132, w: 44, h: 44 },
  { dir: 'left', label: '\u25c0', x: MAZE_FRAME.x + MAZE_FRAME.w - 166, y: MAZE_FRAME.y + MAZE_FRAME.h - 84, w: 44, h: 44 },
  { dir: 'down', label: '\u25bc', x: MAZE_FRAME.x + MAZE_FRAME.w - 118, y: MAZE_FRAME.y + MAZE_FRAME.h - 84, w: 44, h: 44 },
  { dir: 'right', label: '\u25b6', x: MAZE_FRAME.x + MAZE_FRAME.w - 70, y: MAZE_FRAME.y + MAZE_FRAME.h - 84, w: 44, h: 44 },
];

function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

// Convert a browser pointer event to the game's 1280x480 logical space,
// accounting for the letterboxed canvas scaling done in main.js.
export function toLogicalPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height);
  const offsetX = (rect.width - VIEW.width * scale) / 2;
  const offsetY = (rect.height - VIEW.height * scale) / 2;
  return {
    x: (event.clientX - rect.left - offsetX) / scale,
    y: (event.clientY - rect.top - offsetY) / scale,
  };
}

// Wire all input. `handlers` is supplied by main.js:
//   onDirection(dir), onPulse(), onChalk(), onPauseToggle(),
//   onMuteToggle(), onConfirm(), onRestart(), heldDirRef {value}
export function attachInputControls(canvas, state, handlers) {
  const held = new Set();
  const refreshHeld = () => {
    handlers.heldDirRef.value = held.size > 0 ? [...held].at(-1) : null;
  };

  window.addEventListener('keydown', (event) => {
    const dir = KEY_TO_DIR[event.code];
    if (dir) {
      event.preventDefault();
      if (!event.repeat) {
        held.add(dir);
        refreshHeld();
        handlers.onDirection(dir);
      }
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Space') { event.preventDefault(); handlers.onPulse(); }
    else if (event.code === 'KeyC') handlers.onChalk();
    else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onPauseToggle();
    else if (event.code === 'KeyM') handlers.onMuteToggle();
    else if (event.code === 'Enter') handlers.onConfirm();
    else if (event.code === 'KeyR') handlers.onRestart();
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_TO_DIR[event.code];
    if (dir) {
      held.delete(dir);
      refreshHeld();
    }
  });
  window.addEventListener('blur', () => {
    held.clear();
    refreshHeld();
  });

  let swipeStart = null;
  canvas.addEventListener('pointerdown', (event) => {
    const p = toLogicalPoint(canvas, event);
    if (event.pointerType === 'touch') state.showTouchPad = true;
    swipeStart = { ...p, time: performance.now(), pointerType: event.pointerType };

    if (state.screen !== 'playing' && pointInRect(p.x, p.y, START_BUTTON)) {
      handlers.onConfirm();
      swipeStart = null;
      return;
    }
    for (const button of PANEL_BUTTONS) {
      if (pointInRect(p.x, p.y, button)) {
        if (button.id === 'pulse') handlers.onPulse();
        else if (button.id === 'chalk') handlers.onChalk();
        else if (button.id === 'pause') handlers.onPauseToggle();
        else if (button.id === 'sound') handlers.onMuteToggle();
        swipeStart = null;
        return;
      }
    }
    if (state.showTouchPad) {
      for (const pad of TOUCH_PAD) {
        if (pointInRect(p.x, p.y, pad)) {
          handlers.heldDirRef.value = pad.dir;
          handlers.onDirection(pad.dir);
          swipeStart = null;
          return;
        }
      }
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    handlers.heldDirRef.value = held.size > 0 ? [...held].at(-1) : null;
    if (!swipeStart) return;
    const p = toLogicalPoint(canvas, event);
    const dx = p.x - swipeStart.x;
    const dy = p.y - swipeStart.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 26) {
      // Swipe: walk the dominant direction.
      const dir = Math.abs(dx) > Math.abs(dy)
        ? (dx > 0 ? 'right' : 'left')
        : (dy > 0 ? 'down' : 'up');
      handlers.onDirection(dir);
    } else if (swipeStart.pointerType === 'mouse' && pointInRect(p.x, p.y, MAZE_FRAME)) {
      // Clicking the maze flares the lantern pulse.
      handlers.onPulse();
    }
    swipeStart = null;
  });
}

// Draw the touch direction pad when it has been summoned by a touch.
export function drawTouchPad(ctx, state) {
  if (!state.showTouchPad || state.screen !== 'playing') return;
  for (const pad of TOUCH_PAD) {
    ctx.fillStyle = 'rgba(255,249,234,0.82)';
    ctx.strokeStyle = 'rgba(47,107,61,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pad.x + pad.w / 2, pad.y + pad.h / 2, pad.w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2f6b3d';
    ctx.font = '700 18px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pad.label, pad.x + pad.w / 2, pad.y + pad.h / 2 + 1);
  }
  ctx.textAlign = 'left';
}
