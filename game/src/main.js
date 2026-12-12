// Lumen Labyrinth boot: fixed-timestep loop (1/60), HUD synchronisation,
// title / pause / level-clear / game-over banners, and screenshot staging
// via ?shot= so the maker can capture real states of the running game.
import {
  createGame, startRun, startLevel, nextLevel, updateGame, boardGeometry,
  cellCentre, exploredPercent, markExplored,
} from './game.js';
import { drawBoard, drawMinimap } from './render.js';
import { attachInput } from './input.js';
import { updateParticles, burst, addFloater } from './particles.js';
import { ensureAudio, setMuted, isMuted, soundClick } from './audio.js';
import { formatTime } from './rng.js';
import { findPath } from './maze.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const baseSeed = Number.isFinite(seedParam) ? seedParam : Math.floor(Math.random() * 1000000000);
const game = createGame(baseSeed);
game.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const board = document.getElementById('board');
const boardCtx = board.getContext('2d');
const minimapCtx = document.getElementById('minimap').getContext('2d');
const hud = {
  level: document.getElementById('hud-level'),
  time: document.getElementById('hud-time'),
  steps: document.getElementById('hud-steps'),
  score: document.getElementById('hud-score'),
  best: document.getElementById('hud-best'),
  shards: document.getElementById('hud-shards'),
  hearts: document.getElementById('hud-hearts'),
  explored: document.getElementById('hud-explored'),
  goalText: document.getElementById('goal-text'),
};
const banner = document.getElementById('banner');
const bannerTitle = document.getElementById('banner-title');
const bannerText = document.getElementById('banner-text');
const bannerButton = document.getElementById('banner-button');
const bannerHint = document.getElementById('banner-hint');
const pauseButton = document.getElementById('btn-pause');
const muteButton = document.getElementById('btn-mute');
const restartButton = document.getElementById('btn-restart');

let bestScore = 0;
try {
  bestScore = Number.parseInt(window.localStorage.getItem('lumen-labyrinth-best') || '0', 10) || 0;
} catch (err) {
  bestScore = 0;
}

function geometry() {
  return boardGeometry(game.maze);
}

function showBanner(title, text, buttonLabel, hint) {
  bannerTitle.textContent = title;
  bannerText.textContent = text;
  bannerButton.textContent = buttonLabel;
  bannerHint.textContent = hint || '';
  banner.classList.remove('hidden');
}

function hideBanner() {
  banner.classList.add('hidden');
}

function showTitle() {
  game.mode = 'title';
  showBanner(
    'Lumen Labyrinth',
    'You are a little orb of light lost in a shifting maze.\n' +
    'Gather every ◆ lumen shard to unseal the exit portal,\n' +
    'dodge the red sentinels, and escape against the clock.\n' +
    'Your map fills in as you explore — every run is timed and counted.',
    '▶ Start the run',
    'WASD / arrow keys move · click a corridor to walk there · P pause · M mute',
  );
}

function saveBest() {
  if (game.score > bestScore) {
    bestScore = game.score;
    try {
      window.localStorage.setItem('lumen-labyrinth-best', String(bestScore));
    } catch (err) {
      // Storage is a nicety, never a requirement.
    }
  }
}

function onLevelClear() {
  saveBest();
  showBanner(
    'Level ' + game.level + ' escaped!',
    'Time ' + formatTime(game.levelTime) + ' · ' + game.levelSteps + ' steps · ' +
    game.explored.size + ' cells mapped (' + exploredPercent(game) + '%)\n' +
    'Escape bonus +' + game.lastBonus + ' · Score ' + game.score + '\n' +
    'The next maze is bigger, with more shards and faster sentinels.',
    '▶ Level ' + (game.level + 1),
    'Press Enter for the next level · R restarts the whole run',
  );
}

function onGameOver() {
  saveBest();
  showBanner(
    'The light went out…',
    'You reached level ' + game.level + ' with score ' + game.score + '.\n' +
    'Run time ' + formatTime(game.runTime) + ' · ' + game.steps + ' steps taken.\n' +
    (bestScore > 0 ? 'Best score so far: ' + bestScore : 'The sentinels are guarding those shards well.'),
    '↻ Try again',
    'Press Enter to start a fresh run',
  );
}

const actions = {
  togglePause() {
    if (game.mode === 'playing') {
      game.mode = 'paused';
      showBanner('Paused', 'The maze waits for you.\nTime ' + formatTime(game.levelTime) +
        ' · ' + game.levelSteps + ' steps · ' + exploredPercent(game) + '% mapped.',
        '▶ Keep going', 'P or Esc resumes · R restarts the run');
    } else if (game.mode === 'paused') {
      game.mode = 'playing';
      hideBanner();
    }
    syncPauseButton();
  },
  toggleMute() {
    ensureAudio();
    setMuted(!isMuted());
    muteButton.textContent = isMuted() ? 'Sound: off' : 'Sound: on';
  },
  restart() {
    ensureAudio();
    soundClick();
    startRun(game);
    hideBanner();
    syncPauseButton();
  },
  confirm() {
    ensureAudio();
    if (game.mode === 'title' || game.mode === 'gameover') {
      startRun(game);
      hideBanner();
    } else if (game.mode === 'levelclear') {
      nextLevel(game);
      hideBanner();
    } else if (game.mode === 'paused') {
      actions.togglePause();
    }
    syncPauseButton();
  },
  onWalkTarget(cellX, cellY, steps) {
    const centre = cellCentre(geometry(), cellX, cellY);
    burst(centre.px, centre.py, 10, '#9be7ff', 80, 3, 0.45, 0);
    addFloater(centre.px, centre.py - 18, steps + ' steps', '#9be7ff', 16);
    soundClick();
  },
};

function syncPauseButton() {
  pauseButton.textContent = game.mode === 'paused' ? 'Resume' : 'Pause';
}

bannerButton.addEventListener('click', () => { ensureAudio(); soundClick(); actions.confirm(); });
pauseButton.addEventListener('click', () => { ensureAudio(); soundClick(); actions.togglePause(); });
muteButton.addEventListener('click', () => actions.toggleMute());
restartButton.addEventListener('click', () => actions.restart());

attachInput(game, board, geometry, actions);

// Screenshot staging: walk the player along real routes (collecting shards
// on the way) so captures show a genuine mid-run state, then hand control
// back. Used only when the page is opened with ?shot=.
function stageShot(kind) {
  const walkRoute = (targets, stopFraction) => {
    let budget = Infinity;
    const routes = [];
    let fromX = game.player.cellX;
    let fromY = game.player.cellY;
    for (const target of targets) {
      const path = findPath(game.maze, fromX, fromY, target.x, target.y);
      if (!path) continue;
      routes.push(path);
      fromX = target.x;
      fromY = target.y;
    }
    const totalSteps = routes.reduce((sum, path) => sum + path.length, 0);
    budget = Math.floor(totalSteps * stopFraction);
    const deltas = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
    let taken = 0;
    for (const path of routes) {
      for (const dirName of path) {
        if (taken >= budget) return;
        const [dx, dy] = deltas[dirName];
        game.player.cellX += dx;
        game.player.cellY += dy;
        game.player.toX = game.player.cellX;
        game.player.toY = game.player.cellY;
        game.player.x = game.player.cellX;
        game.player.y = game.player.cellY;
        game.player.dirName = dirName;
        game.steps += 1;
        game.levelSteps += 1;
        game.levelTime += 0.42;
        game.runTime += 0.42;
        taken += 1;
        markExplored(game, game.player.cellX, game.player.cellY);
        for (const shard of game.shards) {
          if (!shard.taken && shard.x === game.player.cellX && shard.y === game.player.cellY) {
            shard.taken = true;
            game.shardsTaken += 1;
            game.score += 150;
          }
        }
      }
    }
  };

  if (kind === 'cover') {
    startRun(game);
    const targets = [...game.shards].sort((a, b) => (a.y - b.y) || (a.x - b.x));
    walkRoute(targets, 0.55);
    if (game.shardsTaken >= game.shards.length) game.exit.unlocked = true;
    hideBanner();
  } else if (kind === 'deep') {
    startRun(game);
    game.score = 2350;
    game.hearts = 4;
    startLevel(game, 3);
    game.mode = 'playing';
    const targets = [...game.shards].sort((a, b) => (b.x - a.x) || (a.y - b.y));
    walkRoute(targets, 0.55);
    hideBanner();
  } else if (kind === 'win') {
    startRun(game);
    walkRoute([...game.shards, game.exit], 1);
    game.exit.unlocked = true;
    game.shardsTaken = game.shards.length;
    for (const shard of game.shards) shard.taken = true;
    game.lastBonus = 640;
    game.score += game.lastBonus;
    game.mode = 'levelclear';
    onLevelClear();
  } else if (kind === 'pause') {
    startRun(game);
    walkRoute([...game.shards], 0.8);
    actions.togglePause();
  }
  // The staged walk bypasses pickup messages; clear the stale greeting so
  // the objective ribbon alone describes the state.
  game.message = '';
  game.messageTimer = 0;
  syncPauseButton();
}

const shotKind = params.get('shot');
if (shotKind) {
  stageShot(shotKind);
} else {
  startLevel(game, 1);
  showTitle();
}

function syncHud() {
  hud.level.textContent = String(game.level);
  hud.time.textContent = formatTime(game.levelTime);
  hud.steps.textContent = String(game.levelSteps);
  hud.score.textContent = String(game.score);
  hud.best.textContent = bestScore > 0 ? String(bestScore) : '—';
  hud.shards.textContent = game.shardsTaken + ' / ' + game.shards.length + ' shards';
  hud.hearts.textContent = '♥'.repeat(Math.max(0, game.hearts)) + '♡'.repeat(Math.max(0, 3 - game.hearts));
  hud.explored.textContent = exploredPercent(game) + '% mapped';
  hud.goalText.textContent = game.exit.unlocked
    ? 'The exit portal is OPEN — follow the green glow on your map!'
    : 'Gather every lumen shard to unseal the exit portal.';
}

const STEP = 1 / 60;
let accumulator = 0;
let lastTimestamp = performance.now();
let elapsed = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let frameTime = (now - lastTimestamp) / 1000;
  lastTimestamp = now;
  if (frameTime > 0.25) frameTime = 0.25;
  accumulator += frameTime;
  const geo = geometry();
  while (accumulator >= STEP) {
    if (game.mode !== 'paused') {
      updateGame(game, STEP, geo);
      updateParticles(STEP);
      elapsed += STEP;
    }
    accumulator -= STEP;
  }
  while (game.events.length > 0) {
    const event = game.events.shift();
    if (event === 'levelclear') onLevelClear();
    else if (event === 'gameover') onGameOver();
  }
  drawBoard(boardCtx, game, geo, elapsed, frameTime);
  drawMinimap(minimapCtx, game, elapsed);
  syncHud();
}
requestAnimationFrame(frame);

// Small handle for automated play-testing in a real browser.
window.__lumen = {
  game,
  start: () => actions.confirm(),
  snapshot: () => ({
    mode: game.mode,
    level: game.level,
    score: game.score,
    hearts: game.hearts,
    steps: game.levelSteps,
    time: Number(game.levelTime.toFixed(2)),
    shards: game.shardsTaken + '/' + game.shards.length,
    exitUnlocked: game.exit.unlocked,
    explored: exploredPercent(game),
    player: { x: game.player.cellX, y: game.player.cellY },
    exit: { x: game.exit.x, y: game.exit.y },
    shardCells: game.shards.map((s) => ({ x: s.x, y: s.y, taken: s.taken })),
  }),
};
