// Procedural WebAudio sound effects: no audio files, every blip is
// synthesised, pitch randomised by about ten percent so repeats stay alive.

let context = null;
let master = null;
let muted = false;
let comboStep = 0;
let comboTimer = 0;

export function ensureAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return context;
  }
  const Factory = window.AudioContext || window.webkitAudioContext;
  if (!Factory) return null;
  context = new Factory();
  master = context.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(context.destination);
  return context;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

function tone(freq, duration, type, volume, slideTo, delay) {
  const ctx = ensureAudio();
  if (!ctx || muted) return;
  const start = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const jitter = 1 + (Math.random() * 0.2 - 0.1);
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq * jitter, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo * jitter), start + duration);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume || 0.2, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

export function soundStep() {
  tone(190 + Math.random() * 40, 0.05, 'triangle', 0.045);
}

export function soundBump() {
  tone(95, 0.09, 'square', 0.07, 60);
}

export function soundShard() {
  const now = performance.now();
  comboStep = now - comboTimer < 1600 ? Math.min(comboStep + 1, 8) : 0;
  comboTimer = now;
  const base = 660 * Math.pow(1.0595, comboStep * 2);
  tone(base, 0.16, 'sine', 0.22);
  tone(base * 1.5, 0.22, 'sine', 0.16, null, 0.05);
  tone(base * 2, 0.3, 'triangle', 0.1, null, 0.1);
}

export function soundUnlock() {
  [523, 659, 784, 1047].forEach((freq, i) => tone(freq, 0.24, 'triangle', 0.2, null, i * 0.09));
}

export function soundHurt() {
  tone(320, 0.28, 'sawtooth', 0.2, 90);
  tone(160, 0.34, 'square', 0.12, 55, 0.03);
}

export function soundWin() {
  [523, 659, 784, 1047, 784, 1047, 1319].forEach((freq, i) =>
    tone(freq, 0.32, 'triangle', 0.2, null, i * 0.11));
}

export function soundLose() {
  [392, 330, 262, 196].forEach((freq, i) => tone(freq, 0.36, 'triangle', 0.18, null, i * 0.16));
}

export function soundClick() {
  tone(840, 0.06, 'sine', 0.12, 620);
}

export function soundPortalHum() {
  tone(220, 0.5, 'sine', 0.05, 440);
}
