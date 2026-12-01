// Minimap (rotates with the camera) and a full labelled city map.
import { G } from './state.js';
import { PLACES, QUAY_Z } from './world.js';
import { CROWD } from './crowd.js';

// world rectangle drawn on the base map (metres); 1 px = 1 m
const X0 = -300, X1 = 300, Z0 = -300, Z1 = 480;
const W = X1 - X0, H = Z1 - Z0;
let base = null, mini, mctx, full, fctx;

const DISTRICTS = [
  ['DOWNTOWN', 70, -70], ['HALCYON SQUARE', 0, 0], ['FINANCIAL DISTRICT', -35, -160], ['INDUSTRIAL DISTRICT', 175, -70],
  ['WESTLINE RAIL YARD', -140, 70], ['SHIPPING YARD', 0, 360], ['UPTOWN', -150, -160], ['ARDEN STREET', 35, 70],
];

function buildBase() {
  base = document.createElement('canvas'); base.width = W; base.height = H;
  const g = base.getContext('2d');
  g.fillStyle = '#1a1d24'; g.fillRect(0, 0, W, H);
  // water
  g.fillStyle = '#0d2236'; g.fillRect(0, QUAY_Z - Z0, W, H);
  // harbour apron
  g.fillStyle = '#2a2e35'; g.fillRect(PLACES.harbor.x - 130 - X0, PLACES.harbor.z - 105 - Z0, 260, 190);
  // sidewalks/blocks
  g.fillStyle = '#272b33';
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) g.fillRect(i * 70 - 27 - X0, j * 70 - 27 - Z0, 54, 54);
  // buildings, shaded by height
  for (const b of G.buildings) {
    if (b.minY > 0 || b.tag === 'labwall' || b.maxX - b.minX < 1.5 && b.maxZ - b.minZ < 1.5) continue;
    if (b.minX > 400) continue;
    const l = Math.min(1, b.maxY / 120);
    g.fillStyle = b.tag === 'container' ? '#7a5a3a' : b.tag === 'pylon' ? '#47e0ff' : `rgb(${70 + l * 70},${78 + l * 72},${92 + l * 70})`;
    g.fillRect(b.minX - X0, b.minZ - Z0, b.maxX - b.minX, b.maxZ - b.minZ);
  }
}

export function initMap() {
  mini = document.getElementById('minimap'); mctx = mini.getContext('2d');
  full = document.getElementById('fullmap'); fctx = full.getContext('2d');
  mini.addEventListener('click', () => G.actions.toggleMap());
}

function marker(g, x, y, color, r = 3, shape = 'dot') {
  g.fillStyle = color;
  g.beginPath();
  if (shape === 'diamond') { g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); }
  else g.arc(x, y, r, 0, 7);
  g.fill();
}

// Collect what should show on the map this frame.
function points() {
  const out = [];
  for (const e of G.enemies) if (e.targetable && !e.isRelay && (e.aware !== false || G.senseActive > 0 || e.isBoss)) out.push([e.pos, e.isBoss ? '#ff3a4a' : '#ff5a5a', e.isBoss ? 6 : 2.6]);
  for (const n of G.npcs) if (!n.rescued && n.model && n.model.group.visible) out.push([n.pos, n.rescuable ? '#7dffb0' : n.kind === 'warden' ? '#8fb4ff' : '#cfd6e0', n.rescuable ? 3.4 : 2.6]);
  if (CROWD.on) for (const w of CROWD.walkers) if (w.model.group.visible) out.push([w.pos, 'rgba(200,205,215,.45)', 1.4]);
  return out;
}

export function drawMinimap() {
  if (!base) buildBase();
  const P = G.player.pos, S = mini.width, R = S / 2, scale = 0.62; // px per metre
  const g = mctx;
  g.save(); g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.clip();
  g.fillStyle = '#12141a'; g.fillRect(0, 0, S, S);
  g.translate(R, R);
  const yaw = G.cameraYaw || 0;
  g.rotate(yaw);
  g.scale(scale, scale);
  g.drawImage(base, X0 - P.x, Z0 - P.z);
  for (const [p, c, r] of points()) marker(g, p.x - P.x, p.z - P.z, c, r / scale * 0.9);
  g.restore();
  // waypoint, clamped to the rim
  const wp = G.waypoint;
  if (wp) {
    let dx = (wp.x - P.x) * scale, dz = (wp.z - P.z) * scale;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let x = dx * c - dz * s, y = dx * s + dz * c;
    const d = Math.hypot(x, y), lim = R - 8;
    if (d > lim) { x *= lim / d; y *= lim / d; }
    marker(g, R + x, R + y, '#ffb020', 6, 'diamond');
  }
  // player arrow (camera forward is always up)
  const rel = (G.player.yaw - yaw);
  g.save(); g.translate(R, R); g.rotate(-rel);
  g.fillStyle = '#39ffd0'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '700 10px sans-serif'; g.textAlign = 'center';
  // north marker
  g.fillText('N', R + (R - 9) * Math.sin(yaw), R - (R - 9) * Math.cos(yaw) + 4);
}

export function drawFullMap() {
  if (!base) buildBase();
  const cw = full.clientWidth, ch = full.clientHeight;
  full.width = cw * devicePixelRatio; full.height = ch * devicePixelRatio;
  const g = fctx; g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  g.fillStyle = '#0c0e13'; g.fillRect(0, 0, cw, ch);
  const s = Math.min(cw / W, ch / H) * 0.94, ox = (cw - W * s) / 2, oy = (ch - H * s) / 2;
  g.save(); g.translate(ox, oy); g.scale(s, s);
  g.drawImage(base, 0, 0);
  for (const [p, c, r] of points()) marker(g, p.x - X0, p.z - Z0, c, r * 1.6);
  if (G.waypoint) marker(g, G.waypoint.x - X0, G.waypoint.z - Z0, '#ffb020', 9, 'diamond');
  const P = G.player.pos;
  g.save(); g.translate(P.x - X0, P.z - Z0); g.rotate(-G.player.yaw);
  g.fillStyle = '#39ffd0'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 3); g.lineTo(-8, 8); g.closePath(); g.fill();
  g.restore();
  g.restore();
  g.font = '700 12px "Chakra Petch", sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(230,236,245,.85)';
  for (const [t, x, z] of DISTRICTS) g.fillText(t, ox + (x - X0) * s, oy + (z - Z0) * s);
  g.fillStyle = 'rgba(140,170,200,.7)'; g.fillText('HALCYON BAY', ox + W * s / 2, oy + (QUAY_Z + 25 - Z0) * s);
  if (G.indoor) { g.fillStyle = '#ffb020'; g.fillText('You are inside Dr. Osei\'s lab (east of the city)', cw / 2, 24); }
}
