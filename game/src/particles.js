// Pooled particles and floating score text. One fixed pool, no allocation
// during play; every effect here is cosmetic and never changes an outcome.

const MAX_PARTICLES = 420;
const pool = [];
for (let i = 0; i < MAX_PARTICLES; i++) {
  pool.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 3, color: '#fff', gravity: 0, drag: 1, shape: 'dot' });
}
let cursor = 0;
const floaters = [];

export function spawnParticle(x, y, vx, vy, life, size, color, gravity, shape) {
  const p = pool[cursor];
  cursor = (cursor + 1) % MAX_PARTICLES;
  p.alive = true;
  p.x = x; p.y = y; p.vx = vx; p.vy = vy;
  p.life = life; p.maxLife = life;
  p.size = size; p.color = color;
  p.gravity = gravity || 0;
  p.drag = 0.92;
  p.shape = shape || 'dot';
}

export function burst(x, y, count, color, speed, size, life, gravity) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = speed * (0.3 + Math.random() * 0.9);
    spawnParticle(
      x, y,
      Math.cos(angle) * velocity,
      Math.sin(angle) * velocity - speed * 0.25,
      life * (0.6 + Math.random() * 0.7),
      size * (0.6 + Math.random() * 0.8),
      color, gravity || 0, 'dot',
    );
  }
}

export function confettiRain(width, colors) {
  for (let i = 0; i < 90; i++) {
    spawnParticle(
      Math.random() * width, -12 - Math.random() * 160,
      (Math.random() - 0.5) * 60, 60 + Math.random() * 120,
      2.2 + Math.random() * 1.4, 4 + Math.random() * 5,
      colors[i % colors.length], 130, 'rect',
    );
  }
}

export function addFloater(x, y, text, color, size) {
  floaters.push({ x, y, text, color: color || '#ffd76a', size: size || 22, life: 1.15, maxLife: 1.15 });
  if (floaters.length > 24) floaters.shift();
}

export function updateParticles(dt) {
  for (const p of pool) {
    if (!p.alive) continue;
    p.life -= dt;
    if (p.life <= 0) { p.alive = false; continue; }
    p.vy += p.gravity * dt;
    const dragFactor = Math.pow(p.drag, dt * 60);
    p.vx *= dragFactor;
    p.vy *= p.gravity > 0 ? 1 : dragFactor;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= dt;
    f.y -= 44 * dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
}

export function drawParticles(ctx) {
  for (const p of pool) {
    if (!p.alive) continue;
    const alpha = Math.min(1, (p.life / p.maxLife) * 1.6);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    if (p.shape === 'rect') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.life * 6 + p.x * 0.01);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawFloaters(ctx) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of floaters) {
    const t = 1 - f.life / f.maxLife;
    const scale = t < 0.18 ? 0.6 + (t / 0.18) * 0.55 : 1.15 - Math.min(0.15, (t - 0.18) * 0.2);
    ctx.globalAlpha = Math.min(1, f.life / 0.45);
    ctx.font = '800 ' + Math.round(f.size * scale) + 'px "Segoe UI", system-ui, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(8,10,30,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

export function clearParticles() {
  for (const p of pool) p.alive = false;
  floaters.length = 0;
}
