// Player input: WASD/arrows with buffered turns, click a corridor to walk
// there along the shortest path, swipe on touch screens, and the on-screen
// direction pad. UI buttons are wired in main.js.
import { pressDirection, releaseDirection, walkToCell } from './game.js';
import { ensureAudio } from './audio.js';

const KEY_DIRECTIONS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowRight: 'right', KeyD: 'right',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
};

export function attachInput(game, boardCanvas, geometryOf, actions) {
  const heldKeys = new Set();

  window.addEventListener('keydown', (event) => {
    ensureAudio();
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) {
      event.preventDefault();
      if (!heldKeys.has(event.code)) {
        heldKeys.add(event.code);
        if (game.mode === 'playing') pressDirection(game, dir);
      }
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') actions.togglePause();
    else if (event.code === 'KeyM') actions.toggleMute();
    else if (event.code === 'KeyR') actions.restart();
    else if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      actions.confirm();
    }
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRECTIONS[event.code];
    if (!dir) return;
    heldKeys.delete(event.code);
    const stillHeld = [...heldKeys].some((code) => KEY_DIRECTIONS[code] === dir);
    if (!stillHeld) releaseDirection(game, dir);
  });

  window.addEventListener('blur', () => {
    heldKeys.clear();
    if (game.player) game.player.heldDir = null;
  });

  // Mouse: click any corridor cell and the orb walks the shortest route.
  boardCanvas.addEventListener('pointerdown', (event) => {
    ensureAudio();
    if (game.mode !== 'playing') return;
    const rect = boardCanvas.getBoundingClientRect();
    const scaleX = boardCanvas.width / rect.width;
    const scaleY = boardCanvas.height / rect.height;
    const px = (event.clientX - rect.left) * scaleX;
    const py = (event.clientY - rect.top) * scaleY;
    const geometry = geometryOf();
    const cellX = Math.floor((px - geometry.originX) / geometry.cell);
    const cellY = Math.floor((py - geometry.originY) / geometry.cell);
    if (cellX >= 0 && cellY >= 0 && cellX < game.maze.cols && cellY < game.maze.rows) {
      const steps = walkToCell(game, cellX, cellY);
      if (steps > 0) actions.onWalkTarget(cellX, cellY, steps);
    }
  });

  // Touch: swipe anywhere on the board to steer.
  let touchStart = null;
  boardCanvas.addEventListener('touchstart', (event) => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  boardCanvas.addEventListener('touchend', (event) => {
    if (!touchStart || game.mode !== 'playing') return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.hypot(dx, dy) < 24) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    pressDirection(game, dir);
    setTimeout(() => releaseDirection(game, dir), 320);
  }, { passive: true });

  // On-screen direction pad (mouse and touch friendly).
  document.querySelectorAll('#dpad button').forEach((button) => {
    const dir = button.dataset.dir;
    const press = (event) => {
      event.preventDefault();
      ensureAudio();
      if (game.mode === 'playing') pressDirection(game, dir);
    };
    const release = () => releaseDirection(game, dir);
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointerleave', release);
    button.addEventListener('pointercancel', release);
  });
}
