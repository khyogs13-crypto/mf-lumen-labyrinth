// Canvas rendering for Lumen Labyrinth: the maze board with fogged
// unexplored cells, glowing walls, the exit portal, shards, sentinels and
// the player orb, plus the sidebar minimap that fills as you explore.
import { BOARD_W, BOARD_H, cellCentre } from './game.js';
import { drawParticles, drawFloaters } from './particles.js';
import { clamp, easeOutBack } from './rng.js';

const WALL_LIT = '#5b6ee1';
const WALL_LIT_EDGE = '#aebaff';
const WALL_DIM = '#232b57';
const WALL_DIM_EDGE = '#39477f';

// Ambient dust motes drifting over the board, alive before any input.
const motes = [];
for (let i = 0; i < 46; i++) {
  motes.push({
    x: Math.random() * BOARD_W,
    y: Math.random() * BOARD_H,
    r: 1 + Math.random() * 2.2,
    speed: 6 + Math.random() * 14,
    sway: Math.random() * Math.PI * 2,
  });
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop(ctx, time, dt) {
  const gradient = ctx.createRadialGradient(BOARD_W * 0.5, BOARD_H * 0.42, 80, BOARD_W * 0.5, BOARD_H * 0.5, BOARD_W * 0.75);
  gradient.addColorStop(0, '#18204c');
  gradient.addColorStop(0.6, '#10163a');
  gradient.addColorStop(1, '#090d28');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);
  for (const mote of motes) {
    mote.y -= mote.speed * dt;
    mote.sway += dt * 0.7;
    if (mote.y < -6) { mote.y = BOARD_H + 6; mote.x = Math.random() * BOARD_W; }
    const x = mote.x + Math.sin(mote.sway) * 12;
    ctx.globalAlpha = 0.16 + 0.13 * Math.sin(time * 1.6 + mote.sway * 3);
    ctx.fillStyle = '#cdd8ff';
    ctx.beginPath();
    ctx.arc(x, mote.y, mote.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloors(ctx, game, geometry) {
  const { cell, originX, originY } = geometry;
  const maze = game.maze;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const seen = game.explored.has(y * maze.cols + x);
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = seen
        ? (checker ? '#27306b' : '#232b61')
        : (checker ? '#0f1433' : '#0d1129');
      roundedRect(ctx, originX + x * cell + 1.5, originY + y * cell + 1.5, cell - 3, cell - 3, Math.min(9, cell * 0.18));
      ctx.fill();
      if (seen) {
        ctx.fillStyle = 'rgba(160,175,255,0.07)';
        roundedRect(ctx, originX + x * cell + 1.5, originY + y * cell + 1.5, cell - 3, (cell - 3) * 0.45, Math.min(9, cell * 0.18));
        ctx.fill();
      }
    }
  }
}

function drawWalls(ctx, game, geometry) {
  const { cell, originX, originY } = geometry;
  const maze = game.maze;
  const thickness = Math.max(5, cell * 0.17);
  ctx.lineCap = 'round';
  // Two passes: a soft shadow pass, then the lit wall with a bright rim.
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        const cellData = maze.at(x, y);
        const seen = game.explored.has(y * maze.cols + x);
        const px = originX + x * cell;
        const py = originY + y * cell;
        const segments = [];
        if (cellData.walls.n) segments.push([px, py, px + cell, py]);
        if (cellData.walls.w) segments.push([px, py, px, py + cell]);
        if (x === maze.cols - 1 && cellData.walls.e) segments.push([px + cell, py, px + cell, py + cell]);
        if (y === maze.rows - 1 && cellData.walls.s) segments.push([px, py + cell, px + cell, py + cell]);
        for (const [x1, y1, x2, y2] of segments) {
          if (pass === 0) {
            ctx.strokeStyle = 'rgba(4,6,20,0.55)';
            ctx.lineWidth = thickness + 4;
            ctx.beginPath();
            ctx.moveTo(x1, y1 + 3);
            ctx.lineTo(x2, y2 + 3);
            ctx.stroke();
          } else {
            ctx.strokeStyle = seen ? WALL_LIT : WALL_DIM;
            ctx.lineWidth = thickness;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.strokeStyle = seen ? WALL_LIT_EDGE : WALL_DIM_EDGE;
            ctx.lineWidth = Math.max(1.6, thickness * 0.3);
            ctx.beginPath();
            ctx.moveTo(x1, y1 - thickness * 0.22);
            ctx.lineTo(x2, y2 - thickness * 0.22);
            ctx.stroke();
          }
        }
      }
    }
  }
}

function drawShard(ctx, shard, geometry, time) {
  if (shard.taken) return;
  const { px, py } = cellCentre(geometry, shard.x, shard.y);
  const bob = Math.sin(time * 2.6 + shard.phase) * geometry.cell * 0.07;
  const size = geometry.cell * 0.3;
  const glow = ctx.createRadialGradient(px, py + bob, 2, px, py + bob, geometry.cell * 0.75);
  glow.addColorStop(0, 'rgba(255,196,64,0.5)');
  glow.addColorStop(1, 'rgba(255,196,64,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - geometry.cell * 0.75, py + bob - geometry.cell * 0.75, geometry.cell * 1.5, geometry.cell * 1.5);
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.rotate(Math.sin(time * 1.8 + shard.phase) * 0.35);
  const gradient = ctx.createLinearGradient(0, -size, 0, size);
  gradient.addColorStop(0, '#fff3c4');
  gradient.addColorStop(0.5, '#ffc440');
  gradient.addColorStop(1, '#f08c00');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.62, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.62, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,196,0.95)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(-size * 0.18, -size * 0.3, size * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawExitPortal(ctx, game, geometry, time) {
  const { px, py } = cellCentre(geometry, game.exit.x, game.exit.y);
  const cell = geometry.cell;
  const unlocked = game.exit.unlocked;
  const pulse = 1 + Math.sin(time * (unlocked ? 5 : 2.2)) * 0.07;
  const radius = cell * 0.38 * pulse;
  const main = unlocked ? '#2ee6a8' : '#8a93c9';
  const glowColor = unlocked ? 'rgba(46,230,168,' : 'rgba(120,130,200,';
  const glow = ctx.createRadialGradient(px, py, 2, px, py, cell * (unlocked ? 1.5 : 0.95));
  glow.addColorStop(0, glowColor + (unlocked ? '0.55)' : '0.3)'));
  glow.addColorStop(1, glowColor + '0)');
  ctx.fillStyle = glow;
  const reach = cell * 1.6;
  ctx.fillRect(px - reach, py - reach, reach * 2, reach * 2);
  if (unlocked) {
    // A rising beam of light so the open exit reads from across the board.
    const beam = ctx.createLinearGradient(0, py - cell * 2.6, 0, py);
    beam.addColorStop(0, 'rgba(46,230,168,0)');
    beam.addColorStop(1, 'rgba(46,230,168,0.35)');
    ctx.fillStyle = beam;
    ctx.fillRect(px - cell * 0.2, py - cell * 2.6, cell * 0.4, cell * 2.6);
    for (let i = 0; i < 2; i++) {
      const ringT = ((time * 0.9 + i * 0.5) % 1);
      ctx.globalAlpha = (1 - ringT) * 0.7;
      ctx.strokeStyle = '#2ee6a8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, radius + ringT * cell * 0.55, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // Swirling portal disc.
  const disc = ctx.createRadialGradient(px, py, 1, px, py, radius);
  disc.addColorStop(0, unlocked ? '#eafff5' : '#cfd6ff');
  disc.addColorStop(0.45, unlocked ? '#2ee6a8' : '#5b6ee1');
  disc.addColorStop(1, unlocked ? '#0a7a55' : '#2c3568');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(px, py, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(time * (unlocked ? 2.4 : 0.7));
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(2, cell * 0.05);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * (0.45 + i * 0.2), i * 2.1, i * 2.1 + 1.5);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = main;
  ctx.lineWidth = Math.max(3, cell * 0.08);
  ctx.beginPath();
  ctx.arc(px, py, radius + cell * 0.05, 0, Math.PI * 2);
  ctx.stroke();
  if (!unlocked) {
    // Seal bars plus the shard count still needed, readable at a glance.
    ctx.strokeStyle = '#ff5d7a';
    ctx.lineWidth = Math.max(3, cell * 0.09);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - radius * 0.8, py - radius * 0.8);
    ctx.lineTo(px + radius * 0.8, py + radius * 0.8);
    ctx.moveTo(px + radius * 0.8, py - radius * 0.8);
    ctx.lineTo(px - radius * 0.8, py + radius * 0.8);
    ctx.stroke();
    const left = game.shards.length - game.shardsTaken;
    ctx.font = '800 ' + Math.round(cell * 0.34) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(8,10,30,0.9)';
    const label = '◆×' + left;
    ctx.strokeText(label, px, py - cell * 0.62);
    ctx.fillStyle = '#ffd76a';
    ctx.fillText(label, px, py - cell * 0.62);
  } else {
    ctx.font = '800 ' + Math.round(cell * 0.32) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(8,10,30,0.9)';
    ctx.strokeText('EXIT', px, py - cell * 0.64);
    ctx.fillStyle = '#2ee6a8';
    ctx.fillText('EXIT', px, py - cell * 0.64);
  }
}

function drawSentinel(ctx, sentinel, geometry, time, player) {
  const { px, py } = cellCentre(geometry, sentinel.x, sentinel.y);
  const cell = geometry.cell;
  const wobble = Math.sin(time * 6 + sentinel.phase) * 0.06;
  const radius = cell * 0.32 * (1 + wobble);
  ctx.save();
  ctx.translate(px, py);
  // Spiky shadow body.
  ctx.fillStyle = '#3d0f24';
  ctx.beginPath();
  const spikes = 9;
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2 + time * 1.4 + sentinel.phase;
    const r = i % 2 === 0 ? radius * 1.28 : radius * 0.92;
    const sx = Math.cos(angle) * r;
    const sy = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
  ctx.fill();
  const body = ctx.createRadialGradient(-radius * 0.3, -radius * 0.35, 2, 0, 0, radius * 1.15);
  body.addColorStop(0, '#ff8fa8');
  body.addColorStop(0.55, '#ff4d6d');
  body.addColorStop(1, '#b3123a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  // Eyes track the player.
  let lookX = 0;
  let lookY = 0;
  if (player) {
    const dx = player.x - sentinel.x;
    const dy = player.y - sentinel.y;
    const len = Math.hypot(dx, dy) || 1;
    lookX = (dx / len) * radius * 0.22;
    lookY = (dy / len) * radius * 0.22;
  }
  for (const side of [-1, 1]) {
    const ex = side * radius * 0.36 + lookX;
    const ey = -radius * 0.12 + lookY;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    if (sentinel.stun > 0) {
      // Spiral dizzy eyes while stunned after landing a hit.
      ctx.strokeStyle = '#2b0512';
      ctx.lineWidth = Math.max(1.6, cell * 0.035);
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.35) {
        const r = (a / (Math.PI * 5)) * radius * 0.24;
        const sx = ex + Math.cos(a + time * 9) * r;
        const sy = ey + Math.sin(a + time * 9) * r;
        if (a === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = '#2b0512';
      ctx.beginPath();
      ctx.arc(ex + lookX * 0.7, ey + lookY * 0.7, radius * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (sentinel.stun > 0) {
    ctx.fillStyle = '#ffd76a';
    ctx.font = '800 ' + Math.round(cell * 0.3) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦ ✦', 0, -radius * 1.45 + Math.sin(time * 7) * 2);
  }
  // Grumpy mouth.
  ctx.strokeStyle = '#5c0a22';
  ctx.lineWidth = Math.max(2, cell * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(lookX, radius * 0.52, radius * 0.34, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer(ctx, game, geometry, time) {
  const player = game.player;
  if (!player) return;
  const cell = geometry.cell;
  // Fading light trail.
  for (const mote of player.trail) {
    if (mote.life <= 0) continue;
    const { px, py } = cellCentre(geometry, mote.x, mote.y);
    ctx.globalAlpha = (mote.life / 0.34) * 0.3;
    ctx.fillStyle = '#ffc440';
    ctx.beginPath();
    ctx.arc(px, py, cell * 0.2 * (mote.life / 0.34), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const { px, py } = cellCentre(geometry, player.x, player.y);
  const blink = player.invulnerable > 0 && Math.floor(time * 14) % 2 === 0;
  if (blink) ctx.globalAlpha = 0.35;
  const glow = ctx.createRadialGradient(px, py, 2, px, py, cell * 1.15);
  glow.addColorStop(0, 'rgba(255,214,106,0.55)');
  glow.addColorStop(1, 'rgba(255,214,106,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - cell * 1.15, py - cell * 1.15, cell * 2.3, cell * 2.3);
  const squash = player.squash * 0.16;
  const moving = player.progress < 1;
  const bob = moving ? Math.abs(Math.sin(time * 16)) * cell * 0.05 : Math.sin(time * 3) * cell * 0.02;
  const radius = cell * 0.34;
  ctx.save();
  ctx.translate(px, py - bob);
  ctx.scale(1 + squash, 1 - squash);
  const body = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, 2, 0, 0, radius * 1.2);
  body.addColorStop(0, '#fff6d8');
  body.addColorStop(0.5, '#ffd76a');
  body.addColorStop(1, '#f59e0b');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,196,0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Little leaf sprout so the orb has a face of its own.
  ctx.fillStyle = '#2ee6a8';
  ctx.beginPath();
  ctx.ellipse(radius * 0.22, -radius * 1.02, radius * 0.34, radius * 0.17, -0.6, 0, Math.PI * 2);
  ctx.fill();
  const look = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[player.dirName] || [1, 0];
  for (const side of [-1, 1]) {
    const ex = side * radius * 0.34 + look[0] * radius * 0.16;
    const ey = -radius * 0.08 + look[1] * radius * 0.16;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex, ey, radius * 0.27, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2403';
    ctx.beginPath();
    ctx.arc(ex + look[0] * radius * 0.1, ey + look[1] * radius * 0.1, radius * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex + look[0] * radius * 0.1 - radius * 0.05, ey + look[1] * radius * 0.1 - radius * 0.05, radius * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,120,140,0.55)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * radius * 0.62, radius * 0.3, radius * 0.2, radius * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#7a4a03';
  ctx.lineWidth = Math.max(2, cell * 0.04);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(look[0] * radius * 0.14, radius * 0.18 + look[1] * radius * 0.1, radius * 0.3, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = 1;
}

function drawObjectiveRibbon(ctx, game, time) {
  if (game.mode !== 'playing' && game.mode !== 'paused') return;
  const left = game.shards.length - game.shardsTaken;
  const text = game.exit.unlocked
    ? 'EXIT OPEN — reach the green portal!'
    : 'Collect ' + left + ' more lumen shard' + (left === 1 ? '' : 's') + ' to unseal the exit';
  ctx.font = '700 19px "Segoe UI", system-ui, sans-serif';
  const width = ctx.measureText(text).width + 44;
  const x = (BOARD_W - width) / 2;
  const bounce = game.exit.unlocked ? Math.sin(time * 6) * 2 : 0;
  ctx.fillStyle = game.exit.unlocked ? 'rgba(6,60,42,0.88)' : 'rgba(10,14,42,0.85)';
  roundedRect(ctx, x, 10 + bounce, width, 36, 18);
  ctx.fill();
  ctx.strokeStyle = game.exit.unlocked ? '#2ee6a8' : 'rgba(255,196,64,0.75)';
  ctx.lineWidth = 1.6;
  roundedRect(ctx, x, 10 + bounce, width, 36, 18);
  ctx.stroke();
  ctx.fillStyle = game.exit.unlocked ? '#a7f3d0' : '#ffe9a3';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, BOARD_W / 2, 29 + bounce);
}

function drawMessage(ctx, game) {
  if (game.mode !== 'playing' || game.messageTimer <= 0 || !game.message) return;
  const alpha = clamp(game.messageTimer / 0.5, 0, 1);
  const pop = easeOutBack(clamp(1 - (game.messageTimer - 2.9) / 0.5, 0, 1));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(BOARD_W / 2, BOARD_H - 34);
  ctx.scale(Math.max(0.6, pop), Math.max(0.6, pop));
  ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
  const width = ctx.measureText(game.message).width + 40;
  ctx.fillStyle = 'rgba(10,14,42,0.88)';
  roundedRect(ctx, -width / 2, -20, width, 40, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,164,255,0.7)';
  ctx.lineWidth = 1.4;
  roundedRect(ctx, -width / 2, -20, width, 40, 20);
  ctx.stroke();
  ctx.fillStyle = '#e8ecff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(game.message, 0, 1);
  ctx.restore();
}

export function drawBoard(ctx, game, geometry, time, dt) {
  ctx.save();
  if (game.trauma > 0 && !game.reducedMotion) {
    const shake = game.trauma * game.trauma * 16;
    ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
  }
  drawBackdrop(ctx, time, dt);
  drawFloors(ctx, game, geometry);
  drawExitPortal(ctx, game, geometry, time);
  for (const shard of game.shards) drawShard(ctx, shard, geometry, time);
  for (const sentinel of game.sentinels) drawSentinel(ctx, sentinel, geometry, time, game.player);
  drawPlayer(ctx, game, geometry, time);
  drawWalls(ctx, game, geometry);
  // Warm light pool around the player; the maze stays readable everywhere.
  if (game.player) {
    const { px, py } = cellCentre(geometry, game.player.x, game.player.y);
    const light = ctx.createRadialGradient(px, py, geometry.cell, px, py, geometry.cell * 5.2);
    light.addColorStop(0, 'rgba(255,220,140,0.13)');
    light.addColorStop(0.55, 'rgba(255,220,140,0.04)');
    light.addColorStop(1, 'rgba(3,4,16,0.34)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
  }
  drawParticles(ctx);
  drawFloaters(ctx);
  ctx.restore();
  drawObjectiveRibbon(ctx, game, time);
  drawMessage(ctx, game);
  if (game.flash > 0 && !game.reducedMotion) {
    ctx.fillStyle = 'rgba(' + game.flashColor + ',' + (game.flash * 0.4).toFixed(3) + ')';
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
  }
}

export function drawMinimap(ctx, game, time) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#070a20';
  ctx.fillRect(0, 0, width, height);
  if (!game.maze) return;
  const maze = game.maze;
  const cell = Math.min((width - 12) / maze.cols, (height - 12) / maze.rows);
  const originX = (width - cell * maze.cols) / 2;
  const originY = (height - cell * maze.rows) / 2;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!game.explored.has(y * maze.cols + x)) continue;
      const px = originX + x * cell;
      const py = originY + y * cell;
      ctx.fillStyle = '#2b3577';
      ctx.fillRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
      const cellData = maze.at(x, y);
      ctx.strokeStyle = '#93a5ff';
      ctx.lineWidth = Math.max(1.2, cell * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (cellData.walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (cellData.walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (x === maze.cols - 1 && cellData.walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (y === maze.rows - 1 && cellData.walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      ctx.stroke();
    }
  }
  const dot = (cx, cy, color, radius) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(originX + (cx + 0.5) * cell, originY + (cy + 0.5) * cell, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const shard of game.shards) {
    if (!shard.taken && game.explored.has(shard.y * maze.cols + shard.x)) {
      dot(shard.x, shard.y, '#ffc440', Math.max(2.6, cell * 0.24));
    }
  }
  const exitSeen = game.explored.has(game.exit.y * maze.cols + game.exit.x);
  if (exitSeen || game.exit.unlocked) {
    const pulse = 1 + Math.sin(time * 5) * 0.25;
    dot(game.exit.x, game.exit.y, game.exit.unlocked ? '#2ee6a8' : '#7ef0c9', Math.max(3.4, cell * 0.32) * pulse);
    ctx.strokeStyle = '#eafff5';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(originX + (game.exit.x + 0.5) * cell, originY + (game.exit.y + 0.5) * cell, Math.max(5, cell * 0.45) * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const sentinel of game.sentinels) {
    if (game.explored.has(Math.round(sentinel.y) * maze.cols + Math.round(sentinel.x))) {
      dot(sentinel.x, sentinel.y, '#ff4d6d', Math.max(2.8, cell * 0.26));
    }
  }
  if (game.player) {
    const pulse = 1 + Math.sin(time * 6) * 0.18;
    dot(game.player.x, game.player.y, '#ffd76a', Math.max(3.6, cell * 0.34) * pulse);
    ctx.strokeStyle = '#fff6d8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(originX + (game.player.x + 0.5) * cell, originY + (game.player.y + 0.5) * cell, Math.max(5.4, cell * 0.48) * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }
}
