// Procedural maze generation (recursive backtracker with a few loops knocked
// through) plus breadth-first pathfinding used by sentinels and click-to-walk.
import { shuffleInPlace } from './rng.js';

export const DIRS = [
  { name: 'up', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'right', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'down', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'left', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name) || null;
}

export function generateMaze(cols, rows, rng) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);
  const stack = [at(0, 0)];
  stack[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const next = at(current.x + dir.dx, current.y + dir.dy);
      if (next && !next.visited) options.push({ dir, next });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const chosen = options[Math.floor(rng() * options.length)];
    current.walls[chosen.dir.wall] = false;
    chosen.next.walls[chosen.dir.opposite] = false;
    chosen.next.visited = true;
    stack.push(chosen.next);
  }
  // Knock a few extra walls down so the maze has loops: a wrong turn then
  // costs time instead of forcing a full backtrack every time.
  const loopCount = Math.floor(cols * rows * 0.045);
  for (let i = 0; i < loopCount; i++) {
    const cell = cells[Math.floor(rng() * cells.length)];
    const dir = DIRS[Math.floor(rng() * DIRS.length)];
    const next = at(cell.x + dir.dx, cell.y + dir.dy);
    if (next && cell.walls[dir.wall]) {
      cell.walls[dir.wall] = false;
      next.walls[dir.opposite] = false;
    }
  }
  return { cols, rows, cells, at };
}

export function canMove(maze, x, y, dir) {
  const cell = maze.at(x, y);
  if (!cell || cell.walls[dir.wall]) return false;
  return maze.at(x + dir.dx, y + dir.dy) !== null;
}

export function openNeighbours(maze, x, y) {
  const result = [];
  for (const dir of DIRS) {
    if (canMove(maze, x, y, dir)) result.push({ x: x + dir.dx, y: y + dir.dy, dir });
  }
  return result;
}

// Breadth-first distances from one cell to every reachable cell.
export function distanceField(maze, startX, startY) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: startX, y: startY }];
  dist[startY * maze.cols + startX] = 0;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const d = dist[current.y * maze.cols + current.x];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const index = next.y * maze.cols + next.x;
      if (dist[index] === -1) {
        dist[index] = d + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest path as a list of direction names, or null when unreachable.
export function findPath(maze, fromX, fromY, toX, toY) {
  if (fromX === toX && fromY === toY) return [];
  const prev = new Map();
  const seen = new Set([fromY * maze.cols + fromX]);
  const queue = [{ x: fromX, y: fromY }];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const key = next.y * maze.cols + next.x;
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, { fromKey: current.y * maze.cols + current.x, dirName: next.dir.name });
      if (next.x === toX && next.y === toY) {
        const path = [];
        let cursor = key;
        while (prev.has(cursor)) {
          path.unshift(prev.get(cursor).dirName);
          cursor = prev.get(cursor).fromKey;
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

// Cells at least `minDist` steps from the start, farthest first — good spots
// for the exit, shards and sentinel spawns.
export function farCells(maze, startX, startY, minDist, rng) {
  const dist = distanceField(maze, startX, startY);
  const list = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[y * maze.cols + x];
      if (d >= minDist) list.push({ x, y, d });
    }
  }
  shuffleInPlace(rng, list);
  list.sort((a, b) => b.d - a.d);
  return list;
}
