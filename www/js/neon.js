// Neon megacity layer (after the rainy neon rooftop reference): dense Japanese/English neon signs,
// blade signs, LED screens, lit shopfronts, light spill and wet-street glow, fire escapes, rooftop
// clutter and sign scaffolds, cables with lanterns, a distant megatower skyline, haze and birds.
// Everything static is merged into a handful of draw calls by world.js mergeStatic().
import * as THREE from 'three';
import { G, rng } from './state.js';
import { radial } from './textures.js';

export const NEON = { t: 0, flicker: null, screens: [], tickers: [], birds: null, birdData: [], spill: [], pools: null };

const PAL = ['#ff3d8b', '#47e0ff', '#ffb020', '#ff3b3b', '#39ff9a', '#c46bff', '#9fd8ff', '#ff7a2d', '#ff5af0', '#ffe14a'];
const JP = '"Noto Sans JP","Noto Sans CJK JP","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","MS Gothic","Noto Sans CJK SC",sans-serif';
const H_SIGNS = ['ラーメン 一番', 'KARAOKE カラオケ', 'HOTEL ORBIT', '居酒屋 まつり', 'SUSHI 寿司', '薬局 PHARMACY', 'CYBER CAFE', 'ゲームセンター', 'NOODLES 24H', '焼肉 BBQ',
  'BAR NEON', '電気街', '中華料理', 'LIVE MUSIC', 'ARACHNE', '喫茶 COFFEE', 'シルク SILK', 'HALCYON 24', '餃子 GYOZA', 'カプセル HOTEL', '営業中 OPEN', 'ELECTRONICS', '本屋 BOOKS',
  'KESSLER', 'たこ焼き', '回転寿司', 'PORT HALCYON', 'RAMEN', 'ネオン横丁', 'CLUB 8', '焼鳥 YAKITORI', 'ARCADE'];
const V_SIGNS = ['ラーメン', 'カラオケ', '居酒屋', 'ホテル', '寿司', '焼肉', '薬', '喫茶', '電気', '営業中', 'バー', '書店', '中華', '酒', '麺', '占い',
  'ゲーム', 'HOTEL', 'BAR', '24時間', '整体', '美容室', '焼鳥', '餃子', '珈琲', '映画館', '劇場', '両替', 'CLUB', 'シルク', '蕎麦', 'OPEN'];

// ---------------- textures ----------------
function fitFont(g, text, maxW, size, weight = 800) {
  let s = size;
  do { g.font = `${weight} ${s}px ${JP}`; s -= 2; } while (g.measureText(text).width > maxW && s > 10);
}
function signAtlas() {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const r = rng(77);
  const cells = { h: [], v: [] };
  // horizontal signs: 4 x 8 cells of 512 x 128
  H_SIGNS.forEach((t, i) => {
    const x = (i % 4) * 512, y = Math.floor(i / 4) * 128, col = PAL[(i * 3) % PAL.length], style = i % 3;
    g.save(); g.translate(x + 256, y + 64); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (style === 1) { // backlit box
      const grd = g.createLinearGradient(0, -52, 0, 52); grd.addColorStop(0, col); grd.addColorStop(1, '#222'); g.globalAlpha = 0.95;
      g.fillStyle = grd; g.fillRect(-244, -54, 488, 108); g.globalAlpha = 1;
      g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(-244, -54, 488, 108);
      fitFont(g, t, 440, 72); g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6; g.fillText(t, 0, 4);
    } else if (style === 2) { // two-tone: kanji block + tube text
      g.fillStyle = col; g.fillRect(-244, -54, 120, 108);
      g.fillStyle = '#000'; fitFont(g, t.slice(0, 1), 100, 84, 900); g.fillText(t.slice(0, 1), -184, 4);
      g.strokeStyle = col; g.lineWidth = 5; g.shadowColor = col; g.shadowBlur = 16; g.strokeRect(-244, -54, 488, 108);
      fitFont(g, t, 330, 64); g.fillStyle = col; g.fillText(t, 62, 4); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.7)'; g.fillText(t, 62, 4);
    } else { // neon tube outline
      g.strokeStyle = col; g.lineWidth = 6; g.shadowColor = col; g.shadowBlur = 22;
      g.beginPath(); g.roundRect(-240, -50, 480, 100, 22); g.stroke();
      fitFont(g, t, 430, 70); g.fillStyle = col; g.fillText(t, 0, 4); g.fillText(t, 0, 4);
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText(t, 0, 4);
    }
    g.restore();
    cells.h.push({ px: x, py: y, w: 512, h: 128, col });
  });
  // vertical blade signs: 16 x 2 cells of 128 x 512
  V_SIGNS.forEach((t, i) => {
    const x = (i % 16) * 128, y = 1024 + Math.floor(i / 16) * 512, col = PAL[(i * 7 + 1) % PAL.length], box = i % 2 === 0;
    g.save(); g.translate(x + 64, y);
    const chars = [...t]; const n = chars.length;
    if (box) { g.fillStyle = col; g.fillRect(8, 8, 112, 496); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(8, 8, 112, 496); g.translate(-64, 0); }
    else { g.strokeStyle = col; g.lineWidth = 5; g.shadowColor = col; g.shadowBlur = 18; g.beginPath(); g.roundRect(-56, 10, 112, 492, 14); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const step = Math.min(110, 470 / n), fs = Math.min(96, step * 0.92);
    chars.forEach((ch, k) => {
      const cy = 256 - (n - 1) * step / 2 + k * step;
      g.font = `900 ${fs}px ${JP}`;
      if (box) { g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 5; g.fillText(ch, 64, cy); }
      else { g.fillStyle = col; g.fillText(ch, 0, cy); g.fillText(ch, 0, cy); }
    });
    if (!box) { g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.7)'; chars.forEach((ch, k) => g.fillText(ch, 0, 256 - (n - 1) * step / 2 + k * step)); }
    g.restore();
    cells.v.push({ px: x, py: y, w: 128, h: 512, col });
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { tex: t, cells };
}

// lit shopfronts at street level (tiles horizontally every 8 m)
function storefrontTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const g = c.getContext('2d'); const r = rng(5);
  g.fillStyle = '#07080b'; g.fillRect(0, 0, 1024, 384);
  let x = 0;
  while (x < 1024) {
    const w = Math.min(1024 - x, 180 + r() * 220);
    const warm = ['#ffcf8a', '#ffe9c4', '#bfe6ff', '#ff9fc8', '#c8ffd8', '#fff3a0'][(r() * 6) | 0];
    const grd = g.createLinearGradient(0, 80, 0, 384); grd.addColorStop(0, warm); grd.addColorStop(1, '#3a2a20');
    g.fillStyle = grd; g.globalAlpha = 0.9; g.fillRect(x + 10, 96, w - 20, 270); g.globalAlpha = 1;
    // shelves, goods and people silhouettes inside
    g.fillStyle = 'rgba(20,14,12,.55)';
    for (let y = 150; y < 350; y += 46) g.fillRect(x + 14, y, w - 28, 5);
    for (let k = 0; k < 14; k++) { g.fillStyle = `hsla(${r() * 360},50%,${30 + r() * 30}%,.75)`; g.fillRect(x + 16 + r() * (w - 40), 120 + ((r() * 5) | 0) * 46, 8 + r() * 18, 22 + r() * 18); }
    if (r() < 0.6) { g.fillStyle = 'rgba(10,8,10,.8)'; const px = x + 30 + r() * (w - 80); g.beginPath(); g.arc(px, 250, 13, 0, 7); g.fill(); g.fillRect(px - 16, 262, 32, 104); }
    // awning / fascia strip
    g.fillStyle = PAL[(r() * PAL.length) | 0]; g.globalAlpha = 0.85; g.fillRect(x + 4, 40, w - 8, 44); g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.font = `800 28px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(['コンビニ', 'CAFE', '花屋', 'MARKET', '洋服', 'PHONES', 'たばこ', 'DELI', '靴', 'NAILS'][(r() * 10) | 0], x + w / 2, 63);
    g.fillStyle = '#111'; g.fillRect(x, 0, 6, 384);
    x += w;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

// big LED screens: 2x2 atlas of ads, cycled by texture offset
function screenTex(seed, imgs) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 576; const g = c.getContext('2d'); const r = rng(seed);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(0.5, 0.5);
  const heads = [['シルク・エナジー', 'ARACHNE · CLEAN POWER'], ['NIGHT MARKET', '毎晩 8PM—4AM'], ['HALCYON TRANSIT', '終電 01:12 · LINE 3'], ['ネオン・ライフ', 'NEW SEASON'],
    ['KINETIC CORE', '未来を動かす'], ['VOLUNTEER', 'HALCYON NEEDS HEROES'], ['ラーメン祭り', 'RAMEN FESTIVAL'], ['WEATHER', '雨 · RAIN 14°C']];
  const cell = (k, im) => {
    const x = (k % 2) * 512, y = Math.floor(k / 2) * 288;
    const [h1, h2] = heads[(seed * 3 + k) % heads.length];
    const a = PAL[(seed + k * 3) % PAL.length], b = PAL[(seed * 5 + k + 4) % PAL.length];
    const grd = g.createLinearGradient(x, y, x + 512, y + 288); grd.addColorStop(0, a); grd.addColorStop(1, '#0a0618');
    g.fillStyle = grd; g.fillRect(x, y, 512, 288);
    if (im) { const s = Math.max(512 / im.width, 288 / im.height); g.globalAlpha = 0.9; g.drawImage(im, x + (512 - im.width * s) / 2, y + (288 - im.height * s) / 2, im.width * s, im.height * s); g.globalAlpha = 1; }
    else for (let i = 0; i < 6; i++) { g.strokeStyle = b; g.globalAlpha = 0.35; g.lineWidth = 8; g.beginPath(); g.arc(x + 380, y + 120, 30 + i * 26, 0, 7); g.stroke(); g.globalAlpha = 1; }
    const sh = g.createLinearGradient(0, y + 160, 0, y + 288); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.85)'); g.fillStyle = sh; g.fillRect(x, y, 512, 288);
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff'; fitFont(g, h1, 470, 54, 900); g.fillText(h1, x + 22, y + 236);
    g.fillStyle = b; fitFont(g, h2, 470, 26, 800); g.fillText(h2, x + 24, y + 270);
    // LED pixel grid
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let yy = y; yy < y + 288; yy += 4) g.fillRect(x, yy, 512, 1);
    tex.needsUpdate = true;
  };
  for (let k = 0; k < 4; k++) cell(k, null);
  const loader = new THREE.TextureLoader();
  imgs.forEach((n, k) => { if (n) loader.load(new URL('../assets/art/' + n + '.jpg', import.meta.url).href, t => cell(k, t.image), undefined, () => {}); });
  return tex;
}

function tickerTex() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#020306'; g.fillRect(0, 0, 2048, 64);
  g.font = `800 40px ${JP}`; g.textBaseline = 'middle';
  const msg = '◆ ARACHNE INITIATIVE 株価 +2.4% ◆ 港湾地区 停電注意 ◆ HARBOUR DISTRICT POWER ADVISORY ◆ 今夜 雨 RAIN TONIGHT ◆ シルクライン目撃情報 SILKLINE SIGHTED ◆ ';
  let x = 0; let k = 0; while (x < 2048) { g.fillStyle = PAL[k++ % PAL.length]; g.fillText(msg, x, 34); x += g.measureText(msg).width; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

// ---------------- geometry helpers ----------------
function cellPlane(w, h, cell, S = 2048) {
  const geo = new THREE.PlaneGeometry(w, h); const uv = geo.attributes.uv;
  const u0 = cell.px / S, u1 = (cell.px + cell.w) / S, v1 = 1 - cell.py / S, v0 = 1 - (cell.py + cell.h) / S;
  for (let j = 0; j < uv.count; j++) uv.setXY(j, u0 + uv.getX(j) * (u1 - u0), v0 + uv.getY(j) * (v1 - v0));
  return geo;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function mtx(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, order = 'YXZ') {
  _e.set(rx, ry, rz, order); _q.setFromEuler(_e);
  return _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)).clone();
}

// ---------------- build ----------------
export function buildNeon(api) {
  const { decorM, mats, scaledBox, PITCH } = api;
  const M = mats();
  const r = rng(2026);
  const atlas = signAtlas();
  const signMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: atlas.tex, emissiveIntensity: 2.2, roughness: 0.4 });
  const flickMat = signMat.clone(); NEON.flicker = flickMat;
  const shopMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: storefrontTex(), emissiveIntensity: 1.15 });
  const tick = tickerTex(); const tickMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tick, emissiveIntensity: 1.8 });
  NEON.tickers.push(tick);
  const screenSets = [['img8', 'img11', null, 'img13'], [null, 'img5', 'img4', null], ['img12', null, 'img2', 'img9']];
  const screenMats = screenSets.map((imgs, i) => {
    const t = screenTex(11 + i * 7, imgs); NEON.screens.push({ tex: t, k: i, t: i * 2.3 });
    return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.25 });
  });
  const frame = M.darkSteel, steel = M.steel, conc = M.concrete;
  const doorLight = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffe2b0, emissiveIntensity: 1.1 });
  const box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const spill = []; // [x,y,z, nx,nz, size, color, ground?]
  const glowAt = (x, y, z, nx, nz, size, col) => { spill.push([x, y, z, nx, nz, size, col]); };
  const mod = v => ((v % PITCH) + PITCH) % PITCH;
  const isStreet = (x, z) => { const rx = mod(x), rz = mod(z); return (rx > 24.5 && rx < 45.5) || (rz > 24.5 && rz < 45.5); };
  const CORE = 250;
  const hazePts = [], hazeCols = [];

  const blds = G.buildings.filter(b => b.minY === 0 && !b.tag && b.maxY >= 9 && Math.abs((b.minX + b.maxX) / 2) < CORE && Math.abs((b.minZ + b.maxZ) / 2) < CORE && b.maxX - b.minX >= 8);
  for (const b of blds) {
    const h = b.maxY, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const faces = [
      { nx: 1, nz: 0, x: b.maxX, z: cz, len: b.maxZ - b.minZ },
      { nx: -1, nz: 0, x: b.minX, z: cz, len: b.maxZ - b.minZ },
      { nx: 0, nz: 1, x: cx, z: b.maxZ, len: b.maxX - b.minX },
      { nx: 0, nz: -1, x: cx, z: b.minZ, len: b.maxX - b.minX },
    ];
    for (const f of faces) {
      if (!isStreet(f.x + f.nx * 4, f.z + f.nz * 4) || G.buildings.some(o => o !== b && o.maxY > 6 && f.x + f.nx * 4 > o.minX && f.x + f.nx * 4 < o.maxX && f.z + f.nz * 4 > o.minZ && f.z + f.nz * 4 < o.maxZ)) continue;
      const tx = f.nz !== 0 ? 1 : 0, tz = f.nx !== 0 ? 1 : 0; // tangent along the face
      const ry = Math.atan2(f.nx, f.nz);
      const at = (s, y, out) => [f.x + f.nx * out + tx * s, y, f.z + f.nz * out + tz * s];
      const half = f.len / 2 - 1.2;
      // lit shopfronts along the ground floor
      if (r() < 0.75 && f.len > 6) {
        const geo = new THREE.PlaneGeometry(f.len - 1, 3.0); const uv = geo.attributes.uv;
        const off = r();
        for (let j = 0; j < uv.count; j++) uv.setX(j, off + uv.getX(j) * (f.len - 1) / 8);
        const [x, y, z] = at(0, 1.75, 0.07);
        decorM(geo, shopMat, mtx(x, y, z, 0, ry));
        // awning
        decorM(box, frame, mtx(...at(0, 3.35, 0.6), 0, ry, 0, f.len - 1, 0.12, 1.2));
        glowAt(...at(0, 0.3, 2.2), f.nx, f.nz, Math.min(14, f.len), '#ffd9a8');
      }
      // flush signs above the shops and on higher floors
      const nFlush = 1 + ((r() * (h > 30 ? 3 : 2)) | 0);
      for (let k = 0; k < nFlush; k++) {
        const cell = atlas.cells.h[(r() * atlas.cells.h.length) | 0];
        const w = Math.min(f.len - 2, 4.5 + r() * 5), hh = w / 4;
        const y = k === 0 ? 4.4 + hh / 2 : Math.min(h - hh, 7 + r() * Math.min(26, h - 8));
        const s = (r() - 0.5) * Math.max(0, f.len - w - 2);
        const [x, , z] = at(s, y, 0.12);
        decorM(cellPlane(w, hh, cell), r() < 0.1 ? flickMat : signMat, mtx(x, y, z, 0, ry));
        decorM(box, frame, mtx(...at(s, y, 0.04), 0, ry, 0, w + 0.3, hh + 0.3, 0.1));
        glowAt(...at(s, y, 0.1), f.nx, f.nz, w * 1.8, cell.col);
        if (y < 12) glowAt(...at(s, 0.31, 3), f.nx, f.nz, w * 1.4, cell.col);
      }
      // vertical blade signs sticking out over the pavement (readable from both directions)
      const nBlade = Math.min(5, Math.floor(f.len / 6));
      for (let k = 0; k < nBlade; k++) {
        if (r() < 0.15) continue;
        const cell = atlas.cells.v[(r() * atlas.cells.v.length) | 0];
        const bw = 1.4 + r() * 0.9, bh = Math.min(bw * 4, h - 6);
        if (bh < 3) continue;
        const y = Math.min(h - bh / 2 - 1, 4.5 + bh / 2 + r() * Math.max(0, Math.min(18, h - bh - 8)));
        const s = -half + (k + 0.5) * (2 * half / nBlade) + (r() - 0.5) * 1.5;
        const out = 0.45 + bw / 2;
        const [x, , z] = at(s, y, out);
        const bry = Math.atan2(tx, tz);
        const geo = cellPlane(bw, bh, cell);
        const mat = r() < 0.12 ? flickMat : signMat;
        decorM(geo, mat, mtx(x + tx * 0.04, y, z + tz * 0.04, 0, bry));
        decorM(geo, mat, mtx(x - tx * 0.04, y, z - tz * 0.04, 0, bry + Math.PI));
        decorM(box, frame, mtx(x, y, z, 0, bry, 0, 0.06, bh + 0.25, bw + 0.25));
        for (const dy of [-bh / 2 + 0.4, bh / 2 - 0.4]) decorM(box, steel, mtx(...at(s, y + dy, 0.25), 0, ry, 0, 0.08, 0.08, 0.5));
        glowAt(x, y, z, tx, tz, bh * 1.3, cell.col); glowAt(x, y, z, -tx, -tz, bh * 1.3, cell.col);
        glowAt(...at(s, y, 0.1), f.nx, f.nz, bh * 1.1, cell.col);
        if (y - bh / 2 < 10) glowAt(...at(s, 0.31, out + 1.5), f.nx, f.nz, bh * 1.2, cell.col);
        if (r() < 0.5) { hazePts.push(x + f.nx * 2, y, z + f.nz * 2); hazeCols.push(cell.col); }
      }
      // tenant directory: a column of small backlit signs stacked up the facade
      if (h > 16 && r() < 0.55) {
        const s = (r() < 0.5 ? -1 : 1) * (half - 1.6), top = Math.min(h - 2, 8 + r() * 22);
        for (let y = 4.6; y < top; y += 1.45) {
          const cell = atlas.cells.h[(r() * atlas.cells.h.length) | 0];
          const [x, , z] = at(s, y, 0.3);
          decorM(cellPlane(3.2, 0.8, cell), signMat, mtx(x, y, z, 0, ry));
          decorM(box, frame, mtx(...at(s, y, 0.2), 0, ry, 0, 3.4, 1.0, 0.2));
          if (r() < 0.4) glowAt(...at(s, y, 0.1), f.nx, f.nz, 4.5, cell.col);
        }
      }
      // big LED screens on tall faces
      if (f.len > 16 && h > 28 && r() < 0.3) {
        const sw = Math.min(f.len - 3, 10 + r() * 7), sh = sw * 9 / 16;
        const y = Math.min(h - sh / 2 - 2, 12 + r() * 14), s = (r() - 0.5) * (f.len - sw - 2);
        const k = (r() * 3) | 0; const geo = new THREE.PlaneGeometry(sw, sh);
        decorM(geo, screenMats[k], mtx(...at(s, y, 0.3), 0, ry));
        decorM(box, frame, mtx(...at(s, y, 0.12), 0, ry, 0, sw + 0.6, sh + 0.6, 0.35));
        glowAt(...at(s, y, 0.2), f.nx, f.nz, sw * 1.6, ['#7fb8ff', '#ff7ab8', '#9fffd0'][k]);
        hazePts.push(...at(s, y, 6)); hazeCols.push(['#5f8cff', '#ff5aa0', '#5fffc0'][k]);
      }
      // LED ticker band
      if (f.len > 14 && h > 20 && r() < 0.18) {
        const y = 6 + r() * 6; const geo = new THREE.PlaneGeometry(f.len - 1, 0.9); const uv = geo.attributes.uv;
        for (let j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) * (f.len - 1) / 22);
        decorM(geo, tickMat, mtx(...at(0, y, 0.15), 0, ry));
      }
      // fire escapes on brick / office mid-rises
      if ((b.variant === 2 || b.variant === 1) && h < 70 && f.len > 12 && r() < 0.5) {
        const s0 = (r() - 0.5) * (f.len - 7);
        for (let y = 4.5, i = 0; y < h - 2.5; y += 3.3, i++) {
          decorM(box, frame, mtx(...at(s0, y, 0.75), 0, ry, 0, 4.4, 0.07, 1.3));
          decorM(box, frame, mtx(...at(s0, y + 1.0, 1.38), 0, ry, 0, 4.4, 0.05, 0.05));
          decorM(box, frame, mtx(...at(s0, y + 0.5, 1.38), 0, ry, 0, 4.4, 0.03, 0.03));
          for (const px of [-2.15, 0, 2.15]) decorM(box, frame, mtx(...at(s0 + px, y + 0.5, 1.38), 0, ry, 0, 0.05, 1.0, 0.05));
          if (y + 3.3 < h - 2.5) { // diagonal stair to the next landing
            const dir = i % 2 ? 1 : -1, ang = Math.atan2(3.3, 3.2) * dir;
            const [x, , z] = at(s0, y + 1.65, 0.75);
            decorM(box, frame, mtx(x, y + 1.65, z, 0, ry, ang, 4.4, 0.06, 0.7, 'YXZ'));
          }
          // a lit window behind the landing
          if (r() < 0.25) decorM(box, doorLight, mtx(...at(s0 + (r() - 0.5) * 2, y + 1.2, 0.06), 0, ry, 0, 1.0, 1.4, 0.04));
        }
      }
    }
    // rooftop clutter: pipes, vents, stair sheds, dishes, sign scaffolds
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
    if (h < 160) {
      const nP = 1 + ((r() * 3) | 0);
      for (let k = 0; k < nP; k++) {
        const alongX = r() < 0.5, len = (alongX ? w : d) * (0.4 + r() * 0.5), rad = 0.12 + r() * 0.15;
        const px = cx + (alongX ? 0 : (r() - 0.5) * (w - 3)), pz = cz + (alongX ? (r() - 0.5) * (d - 3) : 0);
        decorM(cyl, r() < 0.5 ? steel : M.tank, mtx(px, h + 0.45 + rad, pz, alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0, rad, len, rad, 'XYZ'));
        for (let q = -len / 2 + 1; q < len / 2; q += 3) decorM(box, frame, mtx(px + (alongX ? q : 0), h + 0.25, pz + (alongX ? 0 : q), 0, 0, 0, 0.3, 0.5, 0.3));
      }
      if (r() < 0.6) { // stair shed with a lit door
        const sx = cx + (r() - 0.5) * (w - 6), sz = cz + (r() - 0.5) * (d - 6);
        decorM(box, conc, mtx(sx, h + 1.4, sz, 0, 0, 0, 3, 2.8, 3.2));
        decorM(box, doorLight, mtx(sx, h + 1.1, sz + 1.62, 0, 0, 0, 0.9, 2.0, 0.04));
        decorM(box, M.lampHead, mtx(sx, h + 2.45, sz + 1.75, 0, 0, 0, 0.3, 0.12, 0.2));
      }
      for (let k = 0; k < 2 + ((r() * 4) | 0); k++) decorM(box, r() < 0.5 ? steel : frame, mtx(cx + (r() - 0.5) * (w - 3), h + 0.5, cz + (r() - 0.5) * (d - 3), 0, r() * 3, 0, 0.8 + r(), 0.8 + r() * 0.8, 0.8 + r()));
      if (r() < 0.3) { // satellite dish
        const sx = cx + (r() - 0.5) * (w - 4), sz = cz + (r() - 0.5) * (d - 4);
        decorM(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, 0.9), steel, mtx(sx, h + 1.3, sz, -0.9, r() * 6, 0, 0.9, 0.35, 0.9));
        decorM(cyl, frame, mtx(sx, h + 0.6, sz, 0, 0, 0, 0.06, 1.2, 0.06));
      }
      // rooftop sign on a steel scaffold, facing the nearest street
      if (h < 70 && w > 12 && r() < 0.35) {
        const cell = atlas.cells.h[(r() * atlas.cells.h.length) | 0];
        const sw = Math.min(w - 2, 9 + r() * 5), shh = sw / 4;
        const toward = isStreet(cx, b.maxZ + 3) ? 1 : -1;
        const sz = toward > 0 ? b.maxZ - 1.5 : b.minZ + 1.5, ry = toward > 0 ? 0 : Math.PI, top = h + 2.2 + shh / 2;
        decorM(cellPlane(sw, shh, cell), signMat, mtx(cx, top, sz + toward * 0.08, 0, ry));
        decorM(box, frame, mtx(cx, top, sz, 0, ry, 0, sw + 0.4, shh + 0.4, 0.12));
        for (const lx of [-sw / 2 + 0.5, 0, sw / 2 - 0.5]) {
          decorM(box, steel, mtx(cx + lx, h + (2.2) / 2, sz, 0, 0, 0, 0.14, 2.2, 0.14));
          decorM(box, steel, mtx(cx + lx, h + 1.4, sz - toward * 0.8, 0.9 * toward, 0, 0, 0.1, 2.0, 0.1));
        }
        decorM(box, steel, mtx(cx, h + 1.1, sz, 0, 0, 0, sw, 0.1, 0.1));
        glowAt(cx, top, sz + toward * 0.2, 0, toward, sw * 1.5, cell.col);
        hazePts.push(cx, top + 2, sz + toward * 4); hazeCols.push(cell.col);
      }
    }
  }

  // ---- light spill: additive glow quads on walls/pavement in each sign's colour ----
  const rad = radial();
  const spillMat = new THREE.MeshBasicMaterial({ map: rad, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, fog: true });
  const sp = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), spillMat, spill.length);
  const col = new THREE.Color();
  spill.forEach(([x, y, z, nx, nz, size, c], k) => {
    const ground = y < 0.5;
    const m = ground ? mtx(x, 0.29, z, -Math.PI / 2, 0, 0, size, size * 0.7, 1, 'XYZ') : mtx(x, y, z, 0, Math.atan2(nx, nz), 0, size, size, 1);
    sp.setMatrixAt(k, m); sp.setColorAt(k, col.set(c).multiplyScalar(ground ? 0.6 : 0.45));
  });
  sp.renderOrder = 3; sp.frustumCulled = false; G.scene.add(sp); NEON.pools = sp;

  // ---- haze: soft coloured glow volumes around sign clusters ----
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hazePts, 3));
  const hc = []; for (const c of hazeCols) { col.set(c); hc.push(col.r, col.g, col.b); }
  hg.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3));
  const haze = new THREE.Points(hg, new THREE.PointsMaterial({ size: 22, map: rad, vertexColors: true, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  haze.renderOrder = 4; G.scene.add(haze); NEON.haze = haze;

  // ---- overhead cables between facing buildings, with paper lanterns ----
  const wire = [], lanterns = [];
  const inside = (x, y, z) => G.buildings.some(b => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && y > b.minY && y < b.maxY);
  for (const b of blds) {
    if (r() > 0.45) continue;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    for (const [nx, nz, x0, z0] of [[1, 0, b.maxX, cz], [0, 1, cx, b.maxZ]]) {
      if (!isStreet(x0 + nx * 3, z0 + nz * 3)) continue;
      const y = 6 + r() * Math.min(12, b.maxY - 7); if (y > b.maxY - 1) continue;
      const off = (r() - 0.5) * 10;
      const sx = x0 + (nz ? off : 0), sz = z0 + (nx ? off : 0);
      let hit = 0; for (let dd = 6; dd < 34; dd += 1) if (inside(sx + nx * dd, y, sz + nz * dd)) { hit = dd; break; }
      if (!hit) continue;
      const ex = sx + nx * hit + (nz ? (r() - 0.5) * 6 : 0), ez = sz + nz * hit + (nx ? (r() - 0.5) * 6 : 0), ey = y + (r() - 0.5) * 2, sag = 0.6 + r() * 1.4;
      const N = 10; let px = sx, py = y, pz = sz;
      for (let i = 1; i <= N; i++) {
        const t = i / N, qx = sx + (ex - sx) * t, qz = sz + (ez - sz) * t, qy = y + (ey - y) * t - Math.sin(t * Math.PI) * sag;
        wire.push(px, py, pz, qx, qy, qz); px = qx; py = qy; pz = qz;
        if (r() < 0.35 && i < N) lanterns.push(qx, qy - 0.45, qz);
      }
    }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  G.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0b0c10 })));
  if (lanterns.length) {
    const lm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff3a2a, emissiveIntensity: 2.4 }), lanterns.length / 3);
    for (let i = 0; i < lanterns.length / 3; i++) lm.setMatrixAt(i, mtx(lanterns[i * 3], lanterns[i * 3 + 1], lanterns[i * 3 + 2]));
    G.scene.add(lm);
  }

  // ---- distant megacity skyline (no collision) ----
  const strips = ['#47e0ff', '#ff3d8b', '#ffb020', '#c46bff'].map(c => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: 2.4, fog: true }));
  const beacon = M.redLight;
  const far = [PLACESAFE(700, 0), PLACESAFE(-700, 0)];
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2, R = 300 + r() * 420;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    if (z > 300) continue; // harbour side stays open water
    if (far.some(([fx, fz]) => Math.hypot(x - fx, z - fz) < 110)) continue;
    const mega = r() < 0.08;
    const hh = mega ? 260 + r() * 160 : 60 + r() * 170 * (1 - (R - 300) / 900), ww = mega ? 50 + r() * 20 : 22 + r() * 30, dd = 22 + r() * 30;
    const v = (r() * M.sides.length) | 0;
    decorM(scaledBox(ww, hh, dd), M.sides[v], mtx(x, hh / 2, z, 0, 0));
    decorM(box, M.roof, mtx(x, hh + 0.2, z, 0, 0, 0, ww, 0.4, dd));
    if (r() < 0.45 || mega) { // vertical neon edge strips
      const sm = strips[(r() * strips.length) | 0];
      for (const [ex, ez] of [[ww / 2, dd / 2], [-ww / 2, dd / 2], [ww / 2, -dd / 2], [-ww / 2, -dd / 2]]) if (r() < 0.6) decorM(box, sm, mtx(x + ex, hh * 0.5, z + ez, 0, 0, 0, 0.6, hh * (0.6 + r() * 0.4), 0.6));
      if (mega) for (let k = 0; k < 3; k++) decorM(box, sm, mtx(x, hh - 6 - k * 9, z, 0, 0, 0, ww + 0.8, 1.2, dd + 0.8));
    }
    decorM(new THREE.SphereGeometry(1, 6, 4), beacon, mtx(x, hh + 2, z, 0, 0, 0, 1.2, 1.2, 1.2));
    if (mega) decorM(cyl, M.darkSteel, mtx(x, hh + 20, z, 0, 0, 0, 0.6, 40, 0.6));
  }
  // across the bay: a far shoreline of towers
  for (let x = -900; x <= 900; x += 30 + r() * 30) {
    const hh = 40 + r() * 140, z = 1150 + r() * 120;
    decorM(scaledBox(28, hh, 28), M.sides[(r() * M.sides.length) | 0], mtx(x, hh / 2 - 2, z, 0, 0));
    if (r() < 0.35) decorM(box, strips[(r() * 4) | 0], mtx(x, hh * 0.5, z - 14.2, 0, 0, 0, 0.8, hh * 0.9, 0.4));
  }

  // ---- birds circling the rooftops ----
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, -0.9, 0.18, -0.1, 0, 0, -0.2, 0, 0, 0.25, 0, 0, -0.2, 0.9, 0.18, -0.1], 3));
  bg.computeVertexNormals();
  const NB = 40;
  const birds = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0x07080c, side: THREE.DoubleSide, fog: true }), NB);
  birds.frustumCulled = false; G.scene.add(birds); NEON.birds = birds;
  for (let i = 0; i < NB; i++) NEON.birdData.push({ a: r() * 6.28, rad: 30 + r() * 60, y: 60 + r() * 40, sp: 0.18 + r() * 0.12, ph: r() * 6, cx: -60 + r() * 40, cz: -80 + r() * 40, dy: r() * 6 });
}
function PLACESAFE(x, z) { return [x, z]; }

// ---------------- per-frame ----------------
const _bm = new THREE.Matrix4();
export function updateNeon(dt) {
  NEON.t += dt;
  const t = NEON.t;
  if (NEON.flicker) { // broken tubes: mostly on, occasional stutter
    const s = Math.sin(t * 1.7) + Math.sin(t * 3.1 + 1) * 0.6;
    NEON.flicker.emissiveIntensity = s > 1.2 ? (Math.random() < 0.5 ? 0.15 : 2.2) : 2.2;
  }
  for (const s of NEON.screens) { // ad rotation every ~6 s
    s.t += dt;
    const k = Math.floor(s.t / 6) % 4;
    s.tex.offset.set((k % 2) * 0.5, 0.5 - Math.floor(k / 2) * 0.5);
  }
  for (const tk of NEON.tickers) tk.offset.x = (tk.offset.x + dt * 0.05) % 1;
  if (NEON.birds) {
    NEON.birdData.forEach((b, i) => {
      b.a += b.sp * dt;
      const x = b.cx + Math.cos(b.a) * b.rad, z = b.cz + Math.sin(b.a) * b.rad, y = b.y + Math.sin(t * 0.5 + b.ph) * b.dy;
      const flap = 0.4 + Math.abs(Math.sin(t * 9 + b.ph)) * 1.1;
      _bm.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, -b.a, 0)), _s.set(1, flap, 1));
      NEON.birds.setMatrixAt(i, _bm);
    });
    NEON.birds.instanceMatrix.needsUpdate = true;
  }
}
