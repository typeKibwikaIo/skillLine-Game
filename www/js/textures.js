// Procedurally painted PBR texture sets (colour + emissive + roughness/metalness) for the city.
import * as THREE from 'three';
import { rng } from './state.js';
import { ASSETS } from './assets.js';

const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function tex(c, srgb = true, rep = true) {
  const t = new THREE.CanvasTexture(c);
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true;
  return t;
}
function noise(g, w, h, amt, alpha = 0.08, seed = 1) {
  const r = rng(seed);
  for (let i = 0; i < amt; i++) {
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}
const LIGHTS = ['#ffcf8a', '#ffd9a0', '#fff1d6', '#ffe6b8', '#d8ecff', '#bfe0ff', '#ffc070'];

// Draws one lit or dark window pane with an interior.
function pane(g, e, x, y, w, h, lit, r, style) {
  if (lit) {
    const col = r() < 0.04 ? '#7fb2ff' : LIGHTS[(r() * LIGHTS.length) | 0];
    for (const [ctx, k] of [[g, 0.55], [e, 1]]) {
      const grd = ctx.createLinearGradient(0, y, 0, y + h);
      grd.addColorStop(0, col); grd.addColorStop(1, shade(col, 0.55));
      ctx.globalAlpha = k; ctx.fillStyle = grd; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
      // interior detail: blinds, a lamp, furniture silhouettes
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      if (r() < 0.35) for (let i = 0; i < h; i += 3) ctx.fillRect(x, y + i, w, 1);
      if (r() < 0.5) ctx.fillRect(x + r() * w * 0.6, y + h * (0.55 + r() * 0.2), w * (0.2 + r() * 0.3), h * 0.45);
      if (r() < 0.25) { ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x, y, w * (0.2 + r() * 0.4), h); }
    }
  } else {
    const grd = g.createLinearGradient(0, y, 0, y + h);
    if (style === 'glass') { grd.addColorStop(0, '#2c3c55'); grd.addColorStop(1, '#0b1220'); }
    else { grd.addColorStop(0, '#1d2533'); grd.addColorStop(1, '#090c13'); }
    g.fillStyle = grd; g.fillRect(x, y, w, h);
    if (r() < 0.3) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x + w * 0.1, y, w * 0.2, h); }
  }
}
function shade(hex, k) {
  const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString();
}

// style: 'glass' | 'glassGreen' | 'office' | 'brick' | 'stone'
export function facade(style, seed) {
  const S = 512, N = 8, cell = S / N; // 8 floors x 8 bays per 22 m tile
  const r = rng(seed);
  const [mc, g] = canvas(S), [ec, e] = canvas(S), [rc, rm] = canvas(S);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  const RM = (x, y, w, h, rough, metal) => { rm.fillStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`; rm.fillRect(x, y, w, h); };
  const glassy = style === 'glass' || style === 'glassGreen';
  // wall base
  if (style === 'brick' && ASSETS.tex.brick) {
    const img = ASSETS.tex.brick.image;
    for (let y = 0; y < S; y += 128) for (let x = 0; x < S; x += 128) g.drawImage(img, x, y, 128, 128);
    g.fillStyle = 'rgba(60,30,20,0.25)'; g.fillRect(0, 0, S, S);
  } else {
    g.fillStyle = { glass: '#262f3d', glassGreen: '#2a3533', office: '#8a8c90', stone: '#a3937c', brick: '#7a3e2c' }[style];
    g.fillRect(0, 0, S, S);
    noise(g, S, S, 9000, 0.12, seed + 7);
  }
  RM(0, 0, S, S, glassy ? 0.45 : 0.9, glassy ? 0.8 : 0);
  for (let fy = 0; fy < N; fy++) {
    const floorLit = r() < (glassy ? 0.3 : 0.15); // whole office floors left on
    for (let bx = 0; bx < N; bx++) {
      const x0 = bx * cell, y0 = fy * cell;
      const lit = floorLit ? r() < 0.85 : r() < 0.28;
      let x, y, w, h;
      if (glassy) { x = x0 + 2; y = y0 + 3; w = cell - 4; h = cell - 6; }
      else if (style === 'office') { x = x0; y = y0 + cell * 0.32; w = cell; h = cell * 0.5; }
      else { x = x0 + cell * 0.22; y = y0 + cell * 0.2; w = cell * 0.56; h = cell * 0.6; }
      pane(g, e, x, y, w, h, lit, r, glassy ? 'glass' : style);
      RM(x, y, w, h, lit ? 0.3 : 0.06, glassy ? 0.95 : 0.6);
      if (!glassy) {
        // frames, sills and lintels
        g.fillStyle = style === 'office' ? '#3a3e45' : '#d9d2c4';
        g.fillRect(x - 2, y + h, w + 4, 4);
        if (style !== 'office') g.fillRect(x - 2, y - 4, w + 4, 4);
        g.fillStyle = 'rgba(20,22,26,0.9)'; g.fillRect(x + w / 2 - 1, y, 2, h);
        if (style === 'office') for (let i = 1; i < 4; i++) g.fillRect(x + (w * i) / 4, y, 1.5, h);
      }
    }
    // floor slab line / spandrel
    g.fillStyle = glassy ? '#8f99a6' : 'rgba(0,0,0,0.25)';
    g.fillRect(0, fy * cell, S, glassy ? 3 : 2);
    RM(0, fy * cell, S, 3, 0.5, glassy ? 0.9 : 0);
  }
  if (glassy) { g.fillStyle = '#8f99a6'; for (let bx = 0; bx < N; bx++) { g.fillRect(bx * cell, 0, 2, S); RM(bx * cell, 0, 2, S, 0.5, 0.9); } }
  // grime toward the bottom of each tile so tall towers don't look flat
  const dirt = g.createLinearGradient(0, 0, 0, S); dirt.addColorStop(0, 'rgba(0,0,0,0)'); dirt.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = dirt; g.fillRect(0, 0, S, S);
  if (style === 'glassGreen') { g.fillStyle = 'rgba(40,120,110,0.12)'; g.fillRect(0, 0, S, S); }
  return { map: tex(mc), emissiveMap: tex(ec), rm: tex(rc, false) };
}

export function roofTex() {
  const [c, g] = canvas(256); g.fillStyle = '#34363b'; g.fillRect(0, 0, 256, 256);
  noise(g, 256, 256, 6000, 0.25, 3);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); }
  return tex(c);
}

// Asphalt with lane markings; one texture tile = one city block pitch (70 m).
export function asphalt(pitch) {
  const S = 1024, px = S / pitch;
  const [c, g] = canvas(S), [rc, rm] = canvas(S);
  g.fillStyle = '#26282d'; g.fillRect(0, 0, S, S);
  noise(g, S, S, 60000, 0.18, 11);
  const r = rng(5);
  // patches, oil stains and cracks
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 10 : 60},${r() < 0.5 ? 12 : 60},${r() < 0.5 ? 16 : 62},${0.15 + r() * 0.2})`; g.beginPath(); g.ellipse(r() * S, r() * S, 10 + r() * 60, 6 + r() * 30, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1.2;
  for (let i = 0; i < 30; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  // roughness: mostly matte, with wet puddles that catch reflections
  rm.fillStyle = 'rgb(0,215,0)'; rm.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) { const grd = rm.createRadialGradient(0, 0, 0, 0, 0, 1); const x = r() * S, y = r() * S, s = 20 + r() * 80;
    rm.save(); rm.translate(x, y); rm.scale(s, s * (0.4 + r() * 0.6)); grd.addColorStop(0, 'rgb(0,40,0)'); grd.addColorStop(1, 'rgba(0,215,0,0)'); rm.fillStyle = grd; rm.beginPath(); rm.arc(0, 0, 1, 0, 7); rm.fill(); rm.restore(); }
  // markings drawn around tile edges (street centre-lines), wrapped
  const both = fn => { for (const o of [0, S]) fn(o); };
  g.fillStyle = '#d8b13a';
  both(o => { for (let i = 0; i < S; i += 48) { g.fillRect(o - 4, i, 3, 26); g.fillRect(o + 1, i, 3, 26); g.fillRect(i, o - 4, 26, 3); g.fillRect(i, o + 1, 26, 3); } });
  g.fillStyle = 'rgba(235,235,235,0.85)';
  const lane = 8.6 * px;
  both(o => { g.fillRect(o - lane, 0, 3, S); g.fillRect(o + lane - 3, 0, 3, S); g.fillRect(0, o - lane, S, 3); g.fillRect(0, o + lane - 3, S, 3); });
  // zebra crossings next to each intersection (tile corners)
  const cw = (cx, cy, horiz) => { for (let k = -8; k <= 8; k += 2) { if (horiz) g.fillRect(cx + k * px - 0.5 * px, cy, px, 3.2 * px); else g.fillRect(cx, cy + k * px - 0.5 * px, 3.2 * px, px); } };
  for (const ox of [0, S]) for (const oy of [0, S]) {
    for (const s of [-1, 1]) { cw(ox, oy + s * 11.5 * px - (s < 0 ? 3.2 * px : 0), true); cw(ox + s * 11.5 * px - (s < 0 ? 3.2 * px : 0), oy, false); }
  }
  return { map: tex(c), rm: tex(rc, false) };
}

export function concreteTiles(seed = 2, tint = '#5b5e63', seams = 4) {
  const S = 512; const [c, g] = canvas(S);
  g.fillStyle = tint; g.fillRect(0, 0, S, S); noise(g, S, S, 30000, 0.15, seed);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
  for (let i = 0; i <= S; i += S / seams) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.moveTo(0, i); g.lineTo(S, i); g.stroke(); }
  return tex(c);
}

export function corrugated() {
  const S = 256; const [c, g] = canvas(S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 8) { const grd = g.createLinearGradient(x, 0, x + 8, 0); grd.addColorStop(0, '#9a9a9a'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#8a8a8a'); g.fillStyle = grd; g.fillRect(x, 0, 8, S); }
  const r = rng(4);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(110,55,25,${0.08 + r() * 0.2})`; g.fillRect(r() * S, r() * S * 0.3 + (r() < 0.5 ? S * 0.8 : 0), 2 + r() * 14, 2 + r() * 30); }
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, S, 6); g.fillRect(0, S - 6, S, 6); g.fillRect(0, 0, 6, S); g.fillRect(S - 6, 0, 6, S);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = 'bold 18px monospace'; g.fillText('HLCU ' + (100000 + ((r() * 899999) | 0)), 18, 40);
  return tex(c);
}

export function radial(color = '255,200,140') {
  const [c, g] = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, `rgba(${color},0.55)`); grd.addColorStop(0.5, `rgba(${color},0.18)`); grd.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return tex(c, true, false);
}

export function labFloor() {
  const S = 512; const [c, g] = canvas(S);
  g.fillStyle = '#dfe4e8'; g.fillRect(0, 0, S, S); noise(g, S, S, 8000, 0.06, 9);
  g.fillStyle = '#b9c1c8'; for (let i = 0; i <= S; i += 64) { g.fillRect(i, 0, 2, S); g.fillRect(0, i, S, 2); }
  return tex(c);
}

export function skyTexture() {
  const [c, g] = canvas(8, 1024);
  const grd = g.createLinearGradient(0, 0, 0, 1024);
  grd.addColorStop(0, '#02030a'); grd.addColorStop(0.38, '#0a0f24'); grd.addColorStop(0.47, '#1a1f3d');
  grd.addColorStop(0.5, '#3a2c4a'); grd.addColorStop(0.52, '#6b3f4d'); grd.addColorStop(0.56, '#1c1822'); grd.addColorStop(1, '#0c0b10');
  g.fillStyle = grd; g.fillRect(0, 0, 8, 1024);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
