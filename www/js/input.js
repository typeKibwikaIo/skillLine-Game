// Unified input: keyboard + mouse, touch (virtual stick and buttons), gamepad.
import { G } from './state.js';

export const I = { mx: 0, my: 0, lookX: 0, lookY: 0, held: {}, pressed: {}, touch: false, locked: false, usedPad: false };

const KEYS = {
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  ArrowUp: 'lookU', ArrowDown: 'lookD', ArrowLeft: 'lookL', ArrowRight: 'lookR',
  Space: 'jump', ShiftLeft: 'swing', ShiftRight: 'swing',
  KeyJ: 'attack', KeyK: 'web', KeyF: 'web', KeyQ: 'dodge', KeyL: 'dodge', KeyE: 'sense',
  Escape: 'pause', KeyP: 'pause', Enter: 'confirm', KeyM: 'map',
};

function press(a) { if (!I.held[a]) I.pressed[a] = true; I.held[a] = true; }
function release(a) { I.held[a] = false; }

let canvas;
export function initInput(cv) {
  canvas = cv;
  addEventListener('keydown', e => {
    const a = KEYS[e.code]; if (!a) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    press(a);
  });
  addEventListener('keyup', e => { const a = KEYS[e.code]; if (a) release(a); });
  addEventListener('blur', () => { I.held = {}; });

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('mousedown', e => {
    if (G.mode !== 'play') return;
    if (!I.locked && canvas.requestPointerLock) {
      try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { I.lockFailed = true; }); } catch (err) { I.lockFailed = true; }
    }
    if (e.button === 0) press('attack');
    if (e.button === 2) press('web');
  });
  addEventListener('mouseup', e => { if (e.button === 0) release('attack'); if (e.button === 2) release('web'); });
  addEventListener('mousemove', e => {
    if (I.touch) return;
    if (I.locked || I.lockFailed || I.held.attack || I.held.web) {
      I.lookX += e.movementX || 0; I.lookY += e.movementY || 0;
    }
  });
  document.addEventListener('pointerlockerror', () => { I.lockFailed = true; });
  document.addEventListener('pointerlockchange', () => {
    const was = I.locked;
    I.locked = document.pointerLockElement === canvas;
    if (was && !I.locked && G.mode === 'play') G.onLockLost && G.onLockLost();
  });
  addEventListener('touchstart', () => { if (!I.touch) { I.touch = true; document.body.classList.add('touch'); } }, { passive: true });
  if (matchMedia('(pointer: coarse)').matches) { I.touch = true; document.body.classList.add('touch'); }
  initTouch();
}

export function releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); }

// ---- touch ----
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const look = { id: null, x: 0, y: 0 };
function initTouch() {
  const zone = document.getElementById('touch-zone');
  const knob = document.getElementById('stick-knob'), base = document.getElementById('stick-base');
  zone.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    I.touch = true; document.body.classList.add('touch');
    if (e.clientX < innerWidth * 0.42 && stick.id === null) {
      stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = stick.y = 0;
      base.style.left = (e.clientX - 60) + 'px'; base.style.top = (e.clientY - 60) + 'px'; base.classList.add('on');
    } else if (look.id === null) { look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; }
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId === stick.id) {
      let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const d = Math.hypot(dx, dy), m = 55;
      if (d > m) { dx *= m / d; dy *= m / d; }
      stick.x = dx / m; stick.y = -dy / m;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === look.id) {
      I.lookX += (e.clientX - look.x) * 1.6; I.lookY += (e.clientY - look.y) * 1.6;
      look.x = e.clientX; look.y = e.clientY;
    }
  });
  const end = e => {
    if (e.pointerId === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; base.classList.remove('on'); }
    if (e.pointerId === look.id) look.id = null;
  };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);

  document.querySelectorAll('[data-btn]').forEach(btn => {
    const a = btn.dataset.btn;
    btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press(a); btn.classList.add('down'); btn.setPointerCapture(e.pointerId); });
    const up = e => { release(a); btn.classList.remove('down'); };
    btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
  });
}

// ---- gamepad ----
const PAD = { 0: 'jump', 1: 'dodge', 2: 'attack', 3: 'web', 4: 'sense', 5: 'sense', 6: 'swing', 7: 'swing', 8: 'map', 9: 'pause' };
let padPrev = {};
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && [...pads].find(p => p && p.connected);
  if (!gp) return { x: 0, y: 0 };
  const now = {};
  for (const [i, a] of Object.entries(PAD)) {
    const b = gp.buttons[i]; const on = !!(b && (b.pressed || b.value > 0.4));
    now[a] = now[a] || on;
  }
  for (const a of new Set(Object.values(PAD))) {
    if (now[a] && !padPrev[a]) { press(a); I.usedPad = true; }
    if (!now[a] && padPrev[a]) release(a);
  }
  padPrev = now;
  const dz = v => Math.abs(v) < 0.18 ? 0 : v;
  I.lookX += dz(gp.axes[2] || 0) * 14; I.lookY += dz(gp.axes[3] || 0) * 10;
  return { x: dz(gp.axes[0] || 0), y: -dz(gp.axes[1] || 0) };
}

export function pollInput() {
  const pad = pollPad();
  let x = (I.held.right ? 1 : 0) - (I.held.left ? 1 : 0) + stick.x + pad.x;
  let y = (I.held.up ? 1 : 0) - (I.held.down ? 1 : 0) + stick.y + pad.y;
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  I.mx = x; I.my = y;
  if (I.held.lookL) I.lookX -= 9; if (I.held.lookR) I.lookX += 9;
  if (I.held.lookU) I.lookY -= 6; if (I.held.lookD) I.lookY += 6;
}

export function endFrame() { I.pressed = {}; I.lookX = 0; I.lookY = 0; }
export function clearInput() { I.held = {}; I.pressed = {}; stick.x = stick.y = 0; }
