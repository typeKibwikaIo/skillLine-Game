// Tiny Web Audio synth for sound effects (no external files needed).
import { G } from './state.js';

let ctx = null, master = null, noiseBuf = null;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = G.settings.volume; master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) { ctx = null; }
}
export function setVolume(v) { if (master) master.gain.value = v; }

// Looping rain bed (filtered noise). level 0 stops it.
let rainSrc = null, rainGain = null, rainWant = 0;
export function rainSound(level) {
  rainWant = level;
  if (!ctx) return;
  if (!rainSrc) {
    rainSrc = ctx.createBufferSource(); rainSrc.buffer = noiseBuf; rainSrc.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.4;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rainSrc.connect(f); f.connect(rainGain); rainGain.connect(master); rainSrc.start();
  }
  rainGain.gain.setTargetAtTime(level, ctx.currentTime, 0.8);
}
export function resumeRain() { if (rainWant) rainSound(rainWant); }

function tone(type, f0, f1, dur, vol = 0.3, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, fType, f0, f1, delay = 0) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = fType; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
}

export function sfx(name) {
  if (!ctx || ctx.state !== 'running') return;
  switch (name) {
    case 'web': noise(0.18, 0.35, 'bandpass', 3000, 900); tone('triangle', 900, 300, 0.12, 0.12); break;
    case 'swing': noise(0.4, 0.2, 'lowpass', 1200, 200); break;
    case 'punch': noise(0.08, 0.5, 'lowpass', 1500, 200); tone('sine', 140, 50, 0.12, 0.5); break;
    case 'whiff': noise(0.12, 0.15, 'highpass', 2000, 800); break;
    case 'hurt': tone('square', 220, 90, 0.2, 0.18); noise(0.12, 0.3, 'lowpass', 900, 200); break;
    case 'warn': tone('sine', 1320, 1320, 0.09, 0.18); tone('sine', 1760, 1760, 0.12, 0.14, 0.08); break;
    case 'jump': tone('sine', 300, 520, 0.12, 0.1); break;
    case 'land': noise(0.1, 0.25, 'lowpass', 600, 100); break;
    case 'dodge': noise(0.2, 0.2, 'bandpass', 600, 2400); break;
    case 'sense': tone('sine', 400, 1600, 0.6, 0.15); tone('sine', 600, 2400, 0.6, 0.08, 0.05); break;
    case 'ko': tone('triangle', 500, 120, 0.3, 0.2); break;
    case 'pickup': tone('sine', 880, 880, 0.08, 0.2); tone('sine', 1320, 1320, 0.15, 0.2, 0.08); break;
    case 'ring': tone('sine', 660, 990, 0.15, 0.2); break;
    case 'shot': tone('sawtooth', 700, 200, 0.18, 0.12); break;
    case 'thunder': noise(2.6, 0.55, 'lowpass', 300, 40); tone('sine', 50, 28, 2.2, 0.35); break;
    case 'page': noise(0.25, 0.12, 'highpass', 3000, 1200); break;
    case 'roar': tone('sawtooth', 90, 45, 1.2, 0.35); noise(1.0, 0.3, 'lowpass', 400, 80); break;
    case 'slam': tone('sine', 70, 30, 0.6, 0.6); noise(0.5, 0.5, 'lowpass', 800, 60); break;
    case 'tether': tone('triangle', 300, 1200, 0.4, 0.2); break;
    case 'ui': tone('sine', 700, 700, 0.05, 0.12); break;
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.5, 0.18, i * 0.12)); break;
    case 'lose': [392, 311, 262].forEach((f, i) => tone('triangle', f, f * 0.98, 0.45, 0.18, i * 0.18)); break;
  }
}
