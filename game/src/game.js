// Core game state and rules for Lumen Labyrinth: levels, the player orb,
// lumen shards, the sealed exit portal, chasing sentinels, hearts, the
// timed-and-counted run, and the explored map that fills as you go.
import { makeRng, clamp } from './rng.js';
import { generateMaze, canMove, openNeighbours, distanceField, findPath, farCells, dirByName } from './maze.js';
import { burst, confettiRain, addFloater, clearParticles } from './particles.js';
import * as sfx from './audio.js';

export const BOARD_W = 880;
export const BOARD_H = 800;
const PLAYER_SPEED = 5.4; // cells per second
const CONFETTI_COLORS = ['#ffc440', '#2ee6a8', '#7ef0c9', '#ff5d7a', '#9be7ff', '#c792ff'];

export function levelConfig(level) {
  return {
    cols: Math.min(13 + level * 2, 25),
    rows: Math.min(11 + level * 2, 19),
    shards: Math.min(2 + level, 8),
    sentinels: Math.min(1 + Math.floor((level - 1) * 0.8), 5),
    sentinelSpeed: Math.min(2.5 + level * 0.22, 4.1),
  };
}

export function createGame(baseSeed) {
  return {
    mode: 'title', // title | playing | paused | levelclear | gameover
    baseSeed,
    level: 1,
    score: 0,
    hearts: 3,
    steps: 0,
    runTime: 0,
    levelTime: 0,
    levelSteps: 0,
    maze: null,
    explored: new Set(),
    exit: { x: 0, y: 0, unlocked: false },
    shards: [],
    shardsTaken: 0,
    player: null,
    sentinels: [],
    trauma: 0,
    hitStop: 0,
    flash: 0,
    flashColor: '255,80,100',
    message: '',
    messageTimer: 0,
    lastBonus: 0,
    reducedMotion: false,
    events: [], // drained by main.js for banner/HUD reactions
  };
}

function makeWalker(x, y, speed) {
  return {
    cellX: x, cellY: y, // cell the walker is leaving / standing on
    toX: x, toY: y, // cell it is moving into
    x, y, // smooth position in cell coordinates
    progress: 1, // 1 = standing on a cell centre
    dirName: 'right',
    speed,
    squash: 0,
    trail: [],
  };
}

export function startLevel(game, level) {
  const config = levelConfig(level);
  const rng = makeRng(game.baseSeed + level * 7919);
  const maze = generateMaze(config.cols, config.rows, rng);
  game.level = level;
  game.maze = maze;
  game.levelTime = 0;
  game.levelSteps = 0;
  game.explored = new Set();
  game.shardsTaken = 0;
  game.trauma = 0;
  game.hitStop = 0;
  game.flash = 0;
  clearParticles();

  const start = { x: 0, y: maze.rows - 1 };
  const far = farCells(maze, start.x, start.y, 6, rng);
  const exitCell = far[0] || { x: maze.cols - 1, y: 0 };
  game.exit = { x: exitCell.x, y: exitCell.y, unlocked: false };

  // Shards sit in far corners and dead ends, spread away from each other.
  const dist = distanceField(maze, start.x, start.y);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (x === start.x && y === start.y) continue;
      if (x === exitCell.x && y === exitCell.y) continue;
      const d = dist[y * maze.cols + x];
      if (d < 5) continue;
      const deadEnd = openNeighbours(maze, x, y).length === 1;
      candidates.push({ x, y, d, score: d + (deadEnd ? 7 : 0) + rng() * 5 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  game.shards = [];
  for (const cell of candidates) {
    if (game.shards.length >= config.shards) break;
    const tooClose = game.shards.some((s) => Math.abs(s.x - cell.x) + Math.abs(s.y - cell.y) < 5);
    if (!tooClose) game.shards.push({ x: cell.x, y: cell.y, taken: false, phase: rng() * Math.PI * 2 });
  }

  game.player = makeWalker(start.x, start.y, PLAYER_SPEED);
  game.player.invulnerable = 0;
  game.player.heldDir = null;
  game.player.bufferedDir = null;
  game.player.pathQueue = [];
  game.player.bumpCooldown = 0;

  game.sentinels = [];
  const spawnPool = far.filter((c) => !(c.x === exitCell.x && c.y === exitCell.y));
  for (let i = 0; i < config.sentinels && i < spawnPool.length; i++) {
    const spot = spawnPool[Math.floor((i + 1) * spawnPool.length / (config.sentinels + 1))];
    const sentinel = makeWalker(spot.x, spot.y, config.sentinelSpeed * (0.92 + rng() * 0.16));
    sentinel.phase = rng() * Math.PI * 2;
    sentinel.stun = 0;
    sentinel.rng = makeRng(game.baseSeed + level * 104729 + i * 31);
    game.sentinels.push(sentinel);
  }

  markExplored(game, start.x, start.y);
  setMessage(game, 'Find ' + game.shards.length + ' lumen shards to unseal the exit!');
}

export function startRun(game) {
  game.score = 0;
  game.hearts = 3;
  game.steps = 0;
  game.runTime = 0;
  startLevel(game, 1);
  game.mode = 'playing';
}

export function setMessage(game, text) {
  game.message = text;
  game.messageTimer = 3.4;
}

export function markExplored(game, cx, cy) {
  const maze = game.maze;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x >= 0 && y >= 0 && x < maze.cols && y < maze.rows) {
        game.explored.add(y * maze.cols + x);
      }
    }
  }
}

export function exploredPercent(game) {
  if (!game.maze) return 0;
  return Math.round((game.explored.size / (game.maze.cols * game.maze.rows)) * 100);
}

// Pixel geometry of the board for a maze: cell size and top-left origin.
export function boardGeometry(maze) {
  const margin = 26;
  const cell = Math.floor(Math.min((BOARD_W - margin * 2) / maze.cols, (BOARD_H - margin * 2) / maze.rows));
  const width = cell * maze.cols;
  const height = cell * maze.rows;
  return { cell, originX: (BOARD_W - width) / 2, originY: (BOARD_H - height) / 2, width, height };
}

export function cellCentre(geometry, x, y) {
  return {
    px: geometry.originX + (x + 0.5) * geometry.cell,
    py: geometry.originY + (y + 0.5) * geometry.cell,
  };
}

// Advance one walker toward its target cell; returns true on arrival.
function advanceWalker(walker, dt) {
  if (walker.progress >= 1) return false;
  walker.progress = Math.min(1, walker.progress + walker.speed * dt);
  const t = walker.progress;
  walker.x = walker.cellX + (walker.toX - walker.cellX) * t;
  walker.y = walker.cellY + (walker.toY - walker.cellY) * t;
  if (walker.progress >= 1) {
    walker.cellX = walker.toX;
    walker.cellY = walker.toY;
    walker.x = walker.cellX;
    walker.y = walker.cellY;
    return true;
  }
  return false;
}

function beginStep(walker, dir) {
  walker.dirName = dir.name;
  walker.toX = walker.cellX + dir.dx;
  walker.toY = walker.cellY + dir.dy;
  walker.progress = 0;
  walker.squash = 1;
}

function playerChooseDirection(game) {
  const player = game.player;
  const wanted = [player.bufferedDir, player.heldDir, player.pathQueue[0]];
  for (const name of wanted) {
    if (!name) continue;
    const dir = dirByName(name);
    if (dir && canMove(game.maze, player.cellX, player.cellY, dir)) {
      if (name === player.pathQueue[0] && name !== player.bufferedDir && name !== player.heldDir) {
        player.pathQueue.shift();
      }
      player.bufferedDir = null;
      return dir;
    }
  }
  return null;
}

function onPlayerArrive(game, geometry) {
  const player = game.player;
  game.steps += 1;
  game.levelSteps += 1;
  markExplored(game, player.cellX, player.cellY);
  sfx.soundStep();

  for (const shard of game.shards) {
    if (!shard.taken && shard.x === player.cellX && shard.y === player.cellY) {
      shard.taken = true;
      game.shardsTaken += 1;
      game.score += 150;
      const centre = cellCentre(geometry, shard.x, shard.y);
      burst(centre.px, centre.py, 26, '#ffc440', 150, 4, 0.7, 60);
      burst(centre.px, centre.py, 12, '#fff3c4', 90, 3, 0.55, 0);
      addFloater(centre.px, centre.py - geometry.cell * 0.5, '+150', '#ffd76a', 24);
      sfx.soundShard();
      const left = game.shards.length - game.shardsTaken;
      if (left > 0) setMessage(game, 'Shard ' + game.shardsTaken + ' of ' + game.shards.length + ' — ' + left + ' to go!');
      if (left === 0 && !game.exit.unlocked) unlockExit(game, geometry);
    }
  }

  if (game.exit.unlocked && player.cellX === game.exit.x && player.cellY === game.exit.y) {
    completeLevel(game, geometry);
  }
}

function unlockExit(game, geometry) {
  game.exit.unlocked = true;
  const centre = cellCentre(geometry, game.exit.x, game.exit.y);
  burst(centre.px, centre.py, 46, '#2ee6a8', 190, 4.5, 0.9, 40);
  burst(centre.px, centre.py, 24, '#ffe9a3', 120, 3.5, 0.8, 0);
  addFloater(centre.px, centre.py - geometry.cell * 0.7, 'EXIT OPEN!', '#2ee6a8', 30);
  setMessage(game, 'The exit portal is open — run for the green gate!');
  sfx.soundUnlock();
  if (!game.reducedMotion) game.trauma = Math.max(game.trauma, 0.22);
}

function completeLevel(game, geometry) {
  const timeBonus = Math.max(0, Math.round(700 - game.levelTime * 5));
  const heartBonus = game.hearts * 100;
  game.lastBonus = timeBonus + heartBonus;
  game.score += game.lastBonus;
  game.mode = 'levelclear';
  const centre = cellCentre(geometry, game.exit.x, game.exit.y);
  burst(centre.px, centre.py, 60, '#2ee6a8', 240, 5, 1, 90);
  confettiRain(BOARD_W, CONFETTI_COLORS);
  sfx.soundWin();
  game.events.push('levelclear');
}

function hurtPlayer(game, geometry, attacker) {
  const player = game.player;
  game.hearts -= 1;
  player.invulnerable = 2;
  // The sentinel that landed the hit is stunned, so it cannot camp on the
  // player and chain hits while they recover.
  if (attacker) attacker.stun = 2.5;
  // Keep any click-to-walk route: the player is invulnerable while
  // recovering, and stopping dead in sentinel territory would be unfair.
  const centre = cellCentre(geometry, player.x, player.y);
  burst(centre.px, centre.py, 30, '#ff4d6d', 200, 4.5, 0.7, 120);
  addFloater(centre.px, centre.py - geometry.cell * 0.6, '-1 ♥', '#ff5d7a', 28);
  sfx.soundHurt();
  if (!game.reducedMotion) {
    game.trauma = Math.min(1, game.trauma + 0.6);
    game.hitStop = 0.07;
    game.flash = 0.5;
    game.flashColor = '255,60,90';
  }
  if (game.hearts <= 0) {
    game.mode = 'gameover';
    sfx.soundLose();
    game.events.push('gameover');
  } else {
    setMessage(game, 'A sentinel caught you! ' + game.hearts + (game.hearts === 1 ? ' heart' : ' hearts') + ' left.');
  }
}

function sentinelChooseDirection(game, sentinel) {
  const player = game.player;
  const dist = distanceField(game.maze, player.cellX, player.cellY);
  const myDist = dist[sentinel.cellY * game.maze.cols + sentinel.cellX];
  const options = openNeighbours(game.maze, sentinel.cellX, sentinel.cellY);
  if (options.length === 0) return null;
  const chaseRange = 7;
  if (myDist > 0 && myDist <= chaseRange && game.mode === 'playing') {
    let best = null;
    let bestDist = Infinity;
    for (const option of options) {
      const d = dist[option.y * game.maze.cols + option.x];
      if (d >= 0 && d < bestDist) { bestDist = d; best = option; }
    }
    if (best) return best.dir;
  }
  // Wander, but prefer not to reverse straight back the way it came.
  const forward = options.filter((o) => !(o.x === sentinel.prevX && o.y === sentinel.prevY));
  const pool = forward.length > 0 ? forward : options;
  return pool[Math.floor(sentinel.rng() * pool.length)].dir;
}

export function updateGame(game, dt, geometry) {
  if (game.messageTimer > 0) game.messageTimer -= dt;
  game.trauma = Math.max(0, game.trauma - dt * 1.7);
  game.flash = Math.max(0, game.flash - dt * 1.8);
  if (game.hitStop > 0) {
    game.hitStop -= dt;
    return;
  }
  const player = game.player;
  if (player) {
    player.squash = Math.max(0, player.squash - dt * 6);
    if (player.invulnerable > 0) player.invulnerable -= dt;
    if (player.bumpCooldown > 0) player.bumpCooldown -= dt;
    // Trail of fading light motes behind the orb.
    player.trail.unshift({ x: player.x, y: player.y, life: 0.34 });
    if (player.trail.length > 22) player.trail.pop();
    for (const mote of player.trail) mote.life -= dt;
  }

  if (game.mode === 'playing') {
    game.runTime += dt;
    game.levelTime += dt;
    if (player.progress >= 1) {
      const dir = playerChooseDirection(game);
      if (dir) beginStep(player, dir);
      else if ((player.heldDir || player.bufferedDir) && player.bumpCooldown <= 0) {
        player.bumpCooldown = 0.28;
        player.squash = 0.7;
        sfx.soundBump();
        const wanted = dirByName(player.bufferedDir || player.heldDir);
        if (wanted) {
          const centre = cellCentre(geometry, player.cellX + wanted.dx * 0.5, player.cellY + wanted.dy * 0.5);
          burst(centre.px, centre.py, 5, '#8f9be0', 60, 2.5, 0.3, 0);
        }
      }
    }
    if (advanceWalker(player, dt)) onPlayerArrive(game, geometry);
  }

  // Sentinels patrol even behind the title banner, so the board is alive
  // before the first input; they only hunt while a run is playing.
  if (game.mode === 'playing' || game.mode === 'title') {
    for (const sentinel of game.sentinels) {
      sentinel.squash = Math.max(0, sentinel.squash - dt * 6);
      if (sentinel.stun > 0) {
        sentinel.stun -= dt;
        continue;
      }
      if (sentinel.progress >= 1) {
        const dir = sentinelChooseDirection(game, sentinel);
        if (dir) {
          sentinel.prevX = sentinel.cellX;
          sentinel.prevY = sentinel.cellY;
          beginStep(sentinel, dir);
        }
      }
      advanceWalker(sentinel, dt);
    }
  }

  if (game.mode === 'playing' && player.invulnerable <= 0) {
    for (const sentinel of game.sentinels) {
      const dx = sentinel.x - player.x;
      const dy = sentinel.y - player.y;
      if (dx * dx + dy * dy < 0.3) {
        hurtPlayer(game, geometry, sentinel);
        break;
      }
    }
  }
}

// Queue a click-to-walk path to a cell; returns the path length in steps.
export function walkToCell(game, targetX, targetY) {
  const player = game.player;
  const fromX = player.progress >= 1 ? player.cellX : player.toX;
  const fromY = player.progress >= 1 ? player.cellY : player.toY;
  const path = findPath(game.maze, fromX, fromY, targetX, targetY);
  if (!path) return 0;
  player.pathQueue = path;
  player.bufferedDir = null;
  return path.length;
}

export function pressDirection(game, dirName) {
  const player = game.player;
  if (!player) return;
  player.heldDir = dirName;
  player.bufferedDir = dirName;
  player.pathQueue = [];
  // Reverse instantly mid-step: responsive backtracking feels fair.
  if (player.progress < 1) {
    const dir = dirByName(dirName);
    if (dir && player.cellX === player.toX + dir.dx && player.cellY === player.toY + dir.dy) {
      const swapX = player.cellX;
      const swapY = player.cellY;
      player.cellX = player.toX;
      player.cellY = player.toY;
      player.toX = swapX;
      player.toY = swapY;
      player.progress = 1 - player.progress;
      player.dirName = dirName;
    }
  }
}

export function releaseDirection(game, dirName) {
  const player = game.player;
  if (player && player.heldDir === dirName) player.heldDir = null;
}

export function nextLevel(game) {
  game.hearts = Math.min(5, game.hearts + 1);
  startLevel(game, game.level + 1);
  game.mode = 'playing';
}

export function clampHearts(game) {
  game.hearts = clamp(game.hearts, 0, 5);
}
