// Procedural city of Port Halcyon, the harbor yard and the lab, plus collision queries.
import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { G, rng, clamp, V3 } from './state.js';
import { ASSETS } from './assets.js';
import { buildNeon } from './neon.js';
import { facade, roofTex, asphalt, concreteTiles, corrugated, radial, labFloor, skyTexture } from './textures.js';

export const PITCH = 70, BLOCK = 50;
export const PLACES = {
  square:    V3(0, 0, 0),
  railyard:  V3(-140, 0, 70),
  warehouse: V3(175, 0, -70),
  harbor:    V3(0, 0, 360),
  lab:       V3(700, 0, 0),
  station:   V3(-700, 0, 0),
};
export const QUAY_Z = 445;
const OPEN_BLOCKS = new Set(['0,0', '-2,1']);
const LOW_BLOCKS = new Set(['2,-1', '3,-1']);

function addBox(b) {
  // b: {minX,maxX,minZ,maxZ,minY,maxY, climb, anchor, mesh}
  b.minY = b.minY ?? 0;
  b.climb = b.climb ?? true;
  b.anchor = b.anchor ?? true;
  G.buildings.push(b);
  return b;
}

// ---- static geometry batching: everything decorative is merged per material ----
const DECOR = [];
const _m4 = new THREE.Matrix4();
function decor(geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  _m4.compose(V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), ry), V3(sx, sy, sz));
  DECOR.push({ geo, mat, m: _m4.clone() });
}

function decorM(geo, mat, m) { DECOR.push({ geo, mat, m }); }

function scaledBox(w, h, d, T = 22, roofT = 8) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      let su = 1, sv = 1;
      if (f === 0 || f === 1) { su = d / T; sv = h / T; }
      else if (f === 4 || f === 5) { su = w / T; sv = h / T; }
      else { su = w / roofT; sv = d / roofT; }
      uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv);
    }
  }
  return geo;
}

const STYLES = ['glass', 'office', 'brick', 'stone', 'glassGreen'];
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const roof = new THREE.MeshStandardMaterial({ map: roofTex(), roughness: 0.95 });
  const sides = STYLES.map((st, i) => {
    const f = facade(st, 100 + i * 17);
    const glassy = st.startsWith('glass');
    return new THREE.MeshStandardMaterial({
      map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.42,
      roughnessMap: f.rm, metalnessMap: f.rm, roughness: 1, metalness: 1, envMapIntensity: glassy ? 1.2 : 0.6, color: glassy ? 0x8a8f99 : 0x6d6a70,
    });
  });
  MATS = {
    roof, sides,
    concrete: new THREE.MeshStandardMaterial({ map: concreteTiles(3, '#6a6c70', 2), roughness: 0.95 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x4a5260, roughness: 0.45, metalness: 0.8 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.5, metalness: 0.7 }),
    labWall: new THREE.MeshStandardMaterial({ color: 0xb9c3cc, roughness: 0.7, envMapIntensity: 0.4 }),
    bench: new THREE.MeshStandardMaterial({ color: 0x6a7886, roughness: 0.35, metalness: 0.6 }),
    tank: new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.9 }),
    redLight: new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: 4 }),
    lampHead: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc890, emissiveIntensity: 3.2 }),
  };
  return MATS;
}

const G_BOX = new THREE.BoxGeometry(1, 1, 1), G_CYL = new THREE.CylinderGeometry(1, 1, 1, 14), G_CONE = new THREE.ConeGeometry(1, 1, 14);
function roofDetails(cx, cz, w, d, top, r) {
  const M = mats();
  // parapet
  const t = 0.35, ph = 0.9;
  decor(G_BOX, M.concrete, cx, top + ph / 2, cz - d / 2 + t / 2, 0, w, ph, t);
  decor(G_BOX, M.concrete, cx, top + ph / 2, cz + d / 2 - t / 2, 0, w, ph, t);
  decor(G_BOX, M.concrete, cx - w / 2 + t / 2, top + ph / 2, cz, 0, t, ph, d);
  decor(G_BOX, M.concrete, cx + w / 2 - t / 2, top + ph / 2, cz, 0, t, ph, d);
  // AC units
  const n = 1 + ((r() * 3) | 0);
  for (let i = 0; i < n; i++) decor(G_BOX, M.steel, cx + (r() - 0.5) * (w - 4), top + 0.6, cz + (r() - 0.5) * (d - 4), 0, 1.6, 1.2, 1.1);
  // classic water tank on mid-rise roofs
  if (top < 60 && r() < 0.35) {
    const x = cx + (r() - 0.5) * (w - 6), z = cz + (r() - 0.5) * (d - 6);
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) decor(G_BOX, M.darkSteel, x + lx * 1.1, top + 1.2, z + lz * 1.1, 0, 0.18, 2.4, 0.18);
    decor(G_CYL, M.tank, x, top + 3.6, z, 0, 1.7, 2.6, 1.7);
    decor(G_CONE, M.darkSteel, x, top + 5.4, z, 0, 1.85, 1.1, 1.85);
  }
  // antenna with an aircraft warning light on the tall ones
  if (top > 70) {
    decor(G_CYL, M.darkSteel, cx, top + 6, cz, 0, 0.18, 12, 0.18);
    decor(new THREE.SphereGeometry(1, 8, 6), M.redLight, cx, top + 12.2, cz, 0, 0.35, 0.35, 0.35);
  }
}

export function makeBuilding(cx, cz, w, d, h, opts = {}) {
  const M = mats();
  const side = opts.material || M.sides[(opts.variant ?? 0) % M.sides.length];
  const geo = scaledBox(w, h, d, opts.T || 22);
  const mesh = new THREE.Mesh(geo, opts.material ? opts.material : [side, side, M.roof, M.roof, side, side]);
  mesh.position.set(cx, (opts.minY || 0) + h / 2, cz);
  G.scene.add(mesh);
  return addBox({
    minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2,
    minY: opts.minY || 0, maxY: (opts.minY || 0) + h,
    climb: opts.climb, anchor: opts.anchor, mesh, tag: opts.tag, variant: opts.material ? -1 : (opts.variant ?? 0),
  });
}

function sky() {
  G.scene.background = skyTexture();
  G.scene.fog = new THREE.FogExp2(0x1a1426, 0.0019);
  const r = rng(7), pts = [];
  for (let i = 0; i < 1400; i++) {
    const th = r() * Math.PI * 2, ph = Math.acos(r() * 0.85 + 0.15) * 0.92;
    pts.push(Math.sin(ph) * Math.cos(th) * 900, Math.cos(ph) * 900, Math.sin(ph) * Math.sin(th) * 900);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  G.scene.add(stars); G.stars = stars;
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff6e6, fog: false });
  moonMat.color.multiplyScalar(3); // over-bright so bloom gives it a halo
  const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 32, 16), moonMat);
  moon.position.set(-420, 480, -700); G.scene.add(moon); G.moon = moon;
}

function lights() {
  G.scene.add(new THREE.HemisphereLight(0x7f90c8, 0x2a2026, 0.55));
  const moon = new THREE.DirectionalLight(0xc4d2ff, 1.4);
  moon.position.set(-60, 90, -100);
  moon.shadow.mapSize.set(2048, 2048);
  const sc = moon.shadow.camera; sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 1; sc.far = 400;
  moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.04;
  G.scene.add(moon, moon.target); G.moonLight = moon;
  G.scene.add(new THREE.AmbientLight(0x2a2c40, 0.5));
}

function ground() {
  const size = 2400;
  const a = asphalt(PITCH);
  for (const t of [a.map, a.rm]) {
    t.repeat.set(size / PITCH, size / PITCH);
    const cz = QUAY_Z - size / 2;
    const fu = ((35 + size / 2) / PITCH) % 1, fv = ((cz + size / 2 - 35) / PITCH) % 1;
    t.offset.set(1 - fu, 1 - fv);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), G.groundMat = new THREE.MeshStandardMaterial({ map: a.map, roughnessMap: a.rm, roughness: 1, metalness: 0.05, envMapIntensity: 0.9 }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0, QUAY_Z - size / 2); m.receiveShadow = true;
  G.scene.add(m);
  // harbour water: reflective animated water on high quality, a cheaper sheet otherwise
  const geo = new THREE.PlaneGeometry(2400, 1400);
  const cheap = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0b1a2a, roughness: 0.12, metalness: 0.4, envMapIntensity: 1.2 }));
  cheap.rotation.x = -Math.PI / 2; cheap.position.set(0, -1.2, QUAY_Z + 700); G.scene.add(cheap);
  G.waterCheap = cheap;
  if (ASSETS.ok) {
    const w = new Water(geo, {
      textureWidth: 512, textureHeight: 512, waterNormals: ASSETS.tex.water,
      sunDirection: V3(-0.4, 0.6, -0.7).normalize(), sunColor: 0xb8c8ff, waterColor: 0x061626, distortionScale: 2.2, fog: true,
    });
    w.rotation.x = -Math.PI / 2; w.position.copy(cheap.position); w.material.uniforms.size.value = 4;
    G.scene.add(w); G.waterFancy = w;
  }
}

function city() {
  const r = rng(1337);
  const M = mats();
  const swTex = concreteTiles(5, '#5f6166', 18);
  const sidewalk = new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.9 });
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const cx = i * PITCH, cz = j * PITCH;
    const key = `${i},${j}`;
    decor(G_BOX, sidewalk, cx, 0.12, cz, 0, BLOCK + 4, 0.25, BLOCK + 4);
    if (OPEN_BLOCKS.has(key)) continue;
    const ring = Math.max(Math.abs(i), Math.abs(j));
    const tall = ring <= 1 ? 1.5 : ring === 2 ? 1.1 : 0.8;
    const add = (x, z, w, d, h, variant) => { const b = makeBuilding(x, z, w, d, h, { variant }); roofDetails(x, z, w, d, b.maxY, r); return b; };
    if (LOW_BLOCKS.has(key)) {
      add(cx - 12, cz, 22, 40, 8 + r() * 2, 2);
      add(cx + 13, cz - 10, 20, 20, 7 + r() * 2, 2);
      continue;
    }
    if (r() < 0.25) {
      const h = (50 + r() * 60) * tall;
      const w = 30 + r() * 12;
      const v = (r() * 4) | 0;
      makeBuilding(cx, cz, w, w, h, { variant: v });
      add(cx + (r() - 0.5) * 6, cz + (r() - 0.5) * 6, w * 0.55, w * 0.55, h + 12 + r() * 20, v === 0 ? 4 : 0);
    } else {
      for (const ox of [-12.5, 12.5]) for (const oz of [-12.5, 12.5]) {
        if (r() < 0.12) continue;
        const h = (18 + r() * 55) * tall;
        const w = 17 + r() * 6, d = 17 + r() * 6;
        const v = h > 60 ? (r() < 0.6 ? 0 : 4) : 1 + ((r() * 3) | 0);
        const b = add(cx + ox, cz + oz, w, d, h, v);
        if (r() < 0.5) {
          const s = 3 + r() * 2;
          makeBuilding(cx + ox + (r() - 0.5) * (w - s - 2), cz + oz + (r() - 0.5) * (d - s - 2), s, s, 2, { material: M.steel, minY: b.maxY });
        }
      }
    }
  }
  // street lamps with light pools on the pavement
  const lamps = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const cx = i * PITCH, cz = j * PITCH, e = BLOCK / 2 + 1;
    lamps.push([cx + e, cz + e, -Math.PI / 4], [cx - e, cz - e, (3 * Math.PI) / 4], [cx + e, cz - 2, -Math.PI / 2], [cx - e, cz + 2, Math.PI / 2]);
  }
  const pole = new THREE.CylinderGeometry(0.1, 0.14, 7.5, 8), arm = new THREE.BoxGeometry(0.12, 0.12, 2.4), head = new THREE.BoxGeometry(0.5, 0.18, 0.9);
  const pool = new THREE.MeshBasicMaterial({ map: radial(), color: 0x6e5c4a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const poolGeo = new THREE.PlaneGeometry(14, 14); poolGeo.rotateX(-Math.PI / 2);
  const poolMesh = new THREE.InstancedMesh(poolGeo, pool, lamps.length);
  const mtx = new THREE.Matrix4();
  lamps.forEach(([x, z, ry], k) => {
    const ax = x - Math.sin(ry) * 1.1, az = z - Math.cos(ry) * 1.1;
    decor(pole, M.darkSteel, x, 3.75, z);
    decor(arm, M.darkSteel, ax, 7.4, az, ry);
    decor(head, M.lampHead, x - Math.sin(ry) * 2.2, 7.3, z - Math.cos(ry) * 2.2, ry);
    mtx.makeTranslation(x - Math.sin(ry) * 2.2, 0.27, z - Math.cos(ry) * 2.2); poolMesh.setMatrixAt(k, mtx);
  });
  poolMesh.renderOrder = 2; G.scene.add(poolMesh);
  buildCars(r);
  // Halcyon Square: fountain + trees
  const f = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.5, 1.2, 32), M.concrete);
  f.position.set(0, 0.6, 0); f.receiveShadow = f.castShadow = true; G.scene.add(f);
  const fw = new THREE.Mesh(new THREE.CircleGeometry(5.6, 32), new THREE.MeshStandardMaterial({ color: 0x0d2233, roughness: 0.05, metalness: 0.6 }));
  fw.rotation.x = -Math.PI / 2; fw.position.set(0, 1.15, 0); G.scene.add(fw);
  addBox({ minX: -4.5, maxX: 4.5, minZ: -4.5, maxZ: 4.5, maxY: 1.2, anchor: false });
  const leafMats = [0x2c5a3e, 0x35663f, 0x284d37].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true }));
  const bark = new THREE.MeshStandardMaterial({ color: 0x3e2c22, roughness: 1 });
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (const [x, z] of [[-18, -18], [18, -18], [-18, 18], [18, 18], [-18, 0], [18, 0], [0, -18], [0, 18]]) {
    decor(G_CYL, bark, x, 1.8, z, 0, 0.25, 3.6, 0.25);
    addBox({ minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, maxY: 3.4, climb: false, anchor: false });
    for (let k = 0; k < 4; k++) decor(blob, leafMats[k % 3], x + (r() - 0.5) * 2.2, 4.6 + r() * 1.8, z + (r() - 0.5) * 2.2, r() * 3, 1.6 + r(), 1.4 + r() * 0.8, 1.6 + r());
  }
  // Rail yard props: freight cars + rails for the Mantis arena
  const ry = PLACES.railyard;
  const rail = new THREE.MeshStandardMaterial({ map: corrugated(), color: 0x7a3b2a, roughness: 0.75, metalness: 0.4 });
  for (const [dx, dz, len] of [[-14, -10, 14], [14, 12, 12]]) makeBuilding(ry.x + dx, ry.z + dz, 3.2, len, 3.4, { material: rail, T: 6 });
  for (const dx of [-14, 14]) for (const s of [-0.75, 0.75]) decor(G_BOX, M.steel, ry.x + dx + s, 0.08, ry.z, 0, 0.12, 0.16, 50);
}

function buildCars(r) {
  const spots = [];
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    for (let n = 0; n < 2; n++) {
      if (r() < 0.55) spots.push([i * PITCH + 35 + (r() < 0.5 ? -7.6 : 7.6), j * PITCH + (r() - 0.5) * 44, 0]);
      if (r() < 0.55) spots.push([i * PITCH + (r() - 0.5) * 44, j * PITCH + 35 + (r() < 0.5 ? -7.6 : 7.6), 1]);
    }
  }
  const n = spots.length;
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.86, 0.72, 4.5), new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.65, envMapIntensity: 1.4 }), n);
  const cabin = new THREE.InstancedMesh(new THREE.BoxGeometry(1.66, 0.62, 2.4), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.6 }), n);
  const wheels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }), n * 4);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff2dd, emissiveIntensity: 3 }), n * 2);
  const tail = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.12, 0.05), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1a1a, emissiveIntensity: 2 }), n * 2);
  const palette = [0x8a1c1c, 0x1d3f73, 0xd8d8d8, 0x151515, 0x6e6e72, 0x2f5a3e, 0xb08a2a, 0xe6e6e6];
  const base = new THREE.Matrix4(), part = new THREE.Matrix4(), out = new THREE.Matrix4(), col = new THREE.Color();
  spots.forEach(([x, z, rot], k) => {
    base.makeRotationY((rot ? Math.PI / 2 : 0) + (r() < 0.5 ? Math.PI : 0)).setPosition(x, 0, z);
    const put = (mesh, idx, px, py, pz) => { part.makeTranslation(px, py, pz); out.multiplyMatrices(base, part); mesh.setMatrixAt(idx, out); };
    put(body, k, 0, 0.62, 0); body.setColorAt(k, col.setHex(palette[(r() * palette.length) | 0]));
    put(cabin, k, 0, 1.28, 0.2);
    let w = 0; for (const wx of [-0.86, 0.86]) for (const wz of [-1.45, 1.45]) put(wheels, k * 4 + w++, wx, 0.36, wz);
    put(head, k * 2, -0.6, 0.7, -2.26); put(head, k * 2 + 1, 0.6, 0.7, -2.26);
    put(tail, k * 2, -0.62, 0.75, 2.26); put(tail, k * 2 + 1, 0.62, 0.75, 2.26);
  });
  for (const m of [body, cabin, wheels]) { m.castShadow = true; m.receiveShadow = true; }
  G.scene.add(body, cabin, wheels, head, tail);
}

export const PYLONS = [];
function harbor() {
  const M = mats();
  const h = PLACES.harbor;
  const padTex = concreteTiles(8, '#5d6066', 8); padTex.repeat.set(26, 19);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(260, 190), new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85 }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(h.x, 0.02, h.z - 10); pad.receiveShadow = true; G.scene.add(pad);
  const r = rng(99);
  const ct = corrugated();
  const cols = [0xb5462e, 0x2e6fb5, 0x2e9a6a, 0xd0a030, 0x7a4fb0, 0x8c8c8c].map(c => new THREE.MeshStandardMaterial({ map: ct, color: c, roughness: 0.6, metalness: 0.45 }));
  const stacks = [[-30, -40], [30, -40], [-60, 0], [60, 0], [-30, 40], [30, 40], [0, -62], [-75, -50], [75, 50]];
  for (const [dx, dz] of stacks) {
    const levels = 1 + ((r() * 2) | 0);
    for (let l = 0; l < levels; l++) {
      makeBuilding(h.x + dx, h.z + dz, 6.2, 2.6, 2.7, { minY: l * 2.7, tag: 'container', material: cols[(r() * cols.length) | 0], T: 6.2 });
    }
  }
  // Pylons with beacons
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x001018, emissive: 0x47e0ff, emissiveIntensity: 4 });
  for (const [dx, dz] of [[-48, -48], [48, -48], [48, 48], [-48, 48]]) {
    const b = makeBuilding(h.x + dx, h.z + dz, 3, 3, 26, { material: M.steel, tag: 'pylon' });
    for (let y = 4; y < 26; y += 5.5) decor(G_BOX, M.lampHead, h.x + dx, y, h.z + dz, 0, 3.08, 0.12, 3.08);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), beaconMat.clone());
    beacon.position.set(h.x + dx, 28, h.z + dz); G.scene.add(beacon);
    PYLONS.push({ b, beacon, pos: V3(h.x + dx, 26, h.z + dz), tethered: false, line: null });
  }
  // Gantry cranes: tall swing anchors
  const orange = new THREE.MeshStandardMaterial({ color: 0xc8892a, roughness: 0.55, metalness: 0.5 });
  for (const dx of [-90, 90]) {
    makeBuilding(h.x + dx, h.z - 20, 2, 2, 34, { material: orange });
    makeBuilding(h.x + dx, h.z + 30, 2, 2, 34, { material: orange });
    makeBuilding(h.x + dx, h.z + 5, 3, 56, 3, { material: orange, minY: 34 });
    for (let z = -18; z <= 28; z += 6) decor(G_BOX, orange, h.x + dx, 34 - 3, h.z + z, 0, 0.3, 6, 0.3);
  }
  // floodlight towers
  for (const [dx, dz] of [[-60, -20], [60, 40]]) {
    decor(G_CYL, M.darkSteel, h.x + dx, 20, h.z + dz, 0, 0.4, 40, 0.4);
    decor(G_BOX, M.lampHead, h.x + dx, 40.5, h.z + dz, 0, 4, 1.2, 0.6);
    const fl = new THREE.PointLight(0xfff0dc, 2600, 0, 2); fl.position.set(h.x + dx, 40, h.z + dz); G.scene.add(fl);
  }
  // quay edge + bollards
  decor(G_BOX, M.concrete, 0, -0.5, QUAY_Z + 1, 0, 2400, 1.6, 2);
  for (let x = -120; x <= 120; x += 12) decor(G_CYL, M.darkSteel, x, 0.45, QUAY_Z - 0.8, 0, 0.3, 0.9, 0.3);
}

// Shared interior shell (walls, floor, ceiling, light panels, benches).
function interior(L, o) {
  const M = mats();
  const W = 44, D = 34, H = 10;
  const wallMat = o.dark ? new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.85 }) : M.labWall;
  const wall = (cx, cz, w, d) => makeBuilding(cx, cz, w, d, H, { material: wallMat, climb: false, anchor: false, tag: 'labwall' });
  wall(L.x, L.z - D / 2, W + 2, 1); wall(L.x, L.z + D / 2, W + 2, 1);
  wall(L.x - W / 2, L.z, 1, D); wall(L.x + W / 2, L.z, 1, D);
  const ft = labFloor(); ft.repeat.set(W / 8, D / 8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: ft, color: o.dark ? 0x55585e : 0xffffff, roughness: o.dark ? 0.35 : 0.5, envMapIntensity: 0.4 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(L.x, 0.03, L.z); floor.receiveShadow = true; G.scene.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: o.dark ? 0x22252a : 0xaab3bd, side: THREE.DoubleSide }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(L.x, H, L.z); G.scene.add(ceil);
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: o.dark ? 0xff2a2a : 0xf2f7ff, emissiveIntensity: o.dark ? 1.6 : 1.1 });
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j += 2) {
    if (o.dark && (i + j) % 2) continue; // some panels dead in the abandoned station
    const p = new THREE.Mesh(new THREE.PlaneGeometry(o.dark ? 2 : 8, o.dark ? 0.6 : 1.5), panelMat);
    p.rotation.x = Math.PI / 2; p.position.set(L.x + i * 13, H - 0.05, L.z + j * 7); G.scene.add(p);
  }
  for (const [dx, dz, rot] of [[-10, -6, 0], [10, -6, 0], [-10, 6, o.dark ? 0.4 : 0], [10, 6, 0]]) {
    const b = makeBuilding(L.x + dx, L.z + dz, 8, 2.2, 1.1, { material: M.bench, climb: false, anchor: false });
    if (rot) b.tilt = rot;
  }
  const pl = new THREE.PointLight(o.dark ? 0xff5040 : 0xdff3ff, o.dark ? 14 : 22, 45, 1.6); pl.position.set(L.x, H - 1, L.z); G.scene.add(pl);
  return { W, D, H };
}

// Holographic wall screens (canvas UI, after the reactor reference art)
function holoTex(seed, hue) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d'); const r = rng(seed);
  g.fillStyle = '#02101a'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 400; i++) { g.fillStyle = `hsla(${hue + r() * 30},90%,${55 + r() * 30}%,${r() * 0.8})`; g.fillRect(r() * 512, r() * 256, 1 + r() * 2, 1 + r() * 2); }
  g.strokeStyle = `hsla(${hue},90%,70%,.9)`; g.lineWidth = 2;
  g.beginPath(); g.arc(256, 128, 70, 0, 7); g.stroke(); g.beginPath(); g.arc(256, 128, 100, 0.3, 2.6); g.stroke();
  g.beginPath(); for (let x = 0; x < 512; x += 4) g.lineTo(x, 210 + Math.sin(x * 0.05 + seed) * 12 * r()); g.stroke();
  g.fillStyle = `hsla(${hue},90%,75%,.9)`; g.font = '600 16px monospace';
  g.fillText('ARACHNE // RESONANCE', 16, 26); g.fillText('FIELD ' + (r() * 99).toFixed(2) + ' kT', 360, 26);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function lab() {
  const M = mats();
  const L = PLACES.lab;
  const { H } = interior(L, {});
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0, emissive: 0x0c3040 });
  for (const dx of [-16, 16]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4, 24), glass);
    t.position.set(L.x + dx, 2, L.z - 13); G.scene.add(t);
    addBox({ minX: L.x + dx - 1.5, maxX: L.x + dx + 1.5, minZ: L.z - 14.5, maxZ: L.z - 11.5, maxY: 4, climb: false, anchor: false });
  }
  // the Kinetic Core reactor: a glowing sphere held in a ring frame
  const cradle = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 0.8, 40), M.steel);
  cradle.position.set(L.x, 0.4, L.z - 11); G.scene.add(cradle);
  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.08, 8, 64), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa040, emissiveIntensity: 3 }));
  glowRing.rotation.x = Math.PI / 2; glowRing.position.set(L.x, 0.82, L.z - 11); G.scene.add(glowRing);
  addBox({ minX: L.x - 3, maxX: L.x + 3, minZ: L.z - 14, maxZ: L.z - 8, maxY: 0.8, climb: false, anchor: false });
  const frameMat = metal(0x2f363e);
  for (const a of [0, Math.PI / 2]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.18, 10, 48), frameMat);
    ring.position.set(L.x, 3.6, L.z - 11); ring.rotation.y = a; G.scene.add(ring);
  }
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xffa040, emissiveIntensity: 3.2, emissiveMap: ASSETS.tex.lava || null });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 3), coreMat);
  core.position.set(L.x, 3.6, L.z - 11); G.scene.add(core); G.labCore = core;
  const coreLight = new THREE.PointLight(0xff9a40, 30, 30, 1.8); coreLight.position.copy(core.position); G.scene.add(coreLight); G.labCoreLight = coreLight;
  const consoleM = new THREE.Mesh(new THREE.BoxGeometry(5, 1.4, 1.4), M.bench);
  consoleM.position.set(L.x, 0.7, L.z + 14); G.scene.add(consoleM);
  addBox({ minX: L.x - 2.5, maxX: L.x + 2.5, minZ: L.z + 13.3, maxZ: L.z + 14.7, maxY: 1.4, climb: false, anchor: false });
  // wall-sized holo screens
  const screens = [[0, H * 0.5, 16.4, Math.PI, 9], [-21.4, H * 0.5, 0, Math.PI / 2, 12], [21.4, H * 0.5, 0, -Math.PI / 2, 12], [0, H * 0.55, -16.4, 0, 12]];
  screens.forEach(([dx, y, dz, ry, w], i) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: holoTex(30 + i, i % 2 ? 190 : 200), emissiveIntensity: 1.3 });
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.42), mat); sc.position.set(L.x + dx, y, L.z + dz); sc.rotation.y = ry; G.scene.add(sc);
  });
}

// Station 9: the abandoned Arachne research station under the industrial district (Mission 2)
function station() {
  const M = mats();
  const L = PLACES.station;
  interior(L, { dark: true });
  // dead equipment and a sealed exit hatch
  for (const [dx, dz] of [[-17, -12], [17, 12], [-17, 12]]) makeBuilding(L.x + dx, L.z + dz, 3, 3, 2.4, { material: M.darkSteel, climb: false, anchor: false });
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x47e0ff, emissiveIntensity: 0.6 }));
  hatch.position.set(L.x + 21.4, 1.6, L.z); hatch.rotation.y = -Math.PI / 2; G.scene.add(hatch); G.stationHatch = hatch;
  const screens = [[0, 5, 16.4, Math.PI], [0, 5, -16.4, 0]];
  screens.forEach(([dx, y, dz, ry], i) => {
    const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff5040, emissiveMap: holoTex(70 + i, 5), emissiveIntensity: 0.7 });
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(10, 4.2), mat); sc.position.set(L.x + dx, y, L.z + dz); sc.rotation.y = ry; G.scene.add(sc);
  });
}

// ---- neon signs and ad billboards (after the rainy neon city reference art) ----
const SIGNS = [['ARACHNE', '#47e0ff'], ['NOODLES 24H', '#ff3d8b'], ['HOTEL ORBIT', '#ffb020'], ['RAMEN', '#ff5a3d'], ['PHARMACY', '#39ff9a'], ['HALCYON TRANSIT', '#47e0ff'],
  ['LIVE MUSIC', '#c46bff'], ['CYBER CAFE', '#39ffd0'], ['OPEN', '#ff3d8b'], ['KESSLER TOWER', '#ffd060'], ['BAR', '#ff5a8a'], ['ELECTRONICS', '#5ab0ff'], ['LAUNDRY', '#9fe8ff'], ['PIZZA', '#ff8a3d'], ['KARAOKE', '#ff3dd8'], ['GYM 24/7', '#39ff9a']];
function signAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  SIGNS.forEach(([t, col], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
    g.save(); g.translate(x + 256, y + 64);
    g.strokeStyle = col; g.lineWidth = 5; g.shadowColor = col; g.shadowBlur = 18; g.strokeRect(-236, -48, 472, 96);
    g.fillStyle = col; g.font = `700 ${t.length > 10 ? 44 : 60}px "Chakra Petch", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t, 0, 4); g.fillStyle = '#fff'; g.globalAlpha = 0.6; g.font = `700 ${t.length > 10 ? 40 : 54}px "Chakra Petch", Arial, sans-serif`; g.fillText(t, 0, 4);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function signs(r) {
  const atlas = signAtlas();
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 1.6, transparent: false });
  let k = 0;
  if (!signs.legacy) {} else for (const b of [...G.buildings]) {
    if (b.minY > 0 || b.maxY < 14 || b.tag || b.maxX - b.minX < 10) continue;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    if (Math.abs(cx) > 250 || Math.abs(cz) > 250 || r() > 0.55) continue;
    const i = (k++ * 7 + ((r() * 16) | 0)) % SIGNS.length;
    const u0 = (i % 2) * 0.5, v1 = 1 - Math.floor(i / 2) * 0.125, v0 = v1 - 0.125;
    const vertical = r() < 0.35;
    const geo = new THREE.PlaneGeometry(vertical ? 1.8 : 7.2, vertical ? 7.2 : 1.8);
    const uv = geo.attributes.uv;
    for (let j = 0; j < uv.count; j++) {
      let u = uv.getX(j), v = uv.getY(j);
      if (vertical) { const t = u; u = 1 - v; v = t; }
      uv.setXY(j, u0 + u * 0.5, v0 + v * 0.125);
    }
    // put it on the face that looks at the nearest street
    const fx = ((cx % PITCH) + PITCH) % PITCH > PITCH / 2 ? 1 : -1, fz = ((cz % PITCH) + PITCH) % PITCH > PITCH / 2 ? 1 : -1;
    const onX = r() < 0.5, y = 5 + r() * 5;
    if (onX) decor(geo, mat, fx > 0 ? b.maxX + 0.06 : b.minX - 0.06, y, cz + (r() - 0.5) * 6, fx > 0 ? Math.PI / 2 : -Math.PI / 2);
    else decor(geo, mat, cx + (r() - 0.5) * 6, y, fz > 0 ? b.maxZ + 0.06 : b.minZ - 0.06, fz > 0 ? 0 : Math.PI);
  }
  // big rooftop billboards carrying Arachne Initiative ads (supplied art)
  const ads = [['img8', 'ARACHNE INITIATIVE', 'CLEAN ENERGY FOR HALCYON'], ['img11', 'THE KINETIC CORE', 'POWERING TOMORROW'], ['img13', 'HALCYON NEEDS HEROES', 'VOLUNTEER · DONATE · HELP']];
  const loader = new THREE.TextureLoader();
  const spots = G.buildings.filter(b => b.minY === 0 && b.maxY > 30 && b.maxY < 70 && !b.tag && b.maxX - b.minX > 15 && Math.abs(b.minX) < 220 && Math.abs(b.minZ) < 220).slice(0, 12);
  ads.forEach(([img, h1, h2], i) => {
    const b = spots[(i * 4 + 1) % spots.length]; if (!b) return;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const draw = im => {
      g.fillStyle = '#05070c'; g.fillRect(0, 0, 1024, 512);
      if (im) { const s = Math.max(1024 / im.width, 512 / im.height); g.drawImage(im, (1024 - im.width * s) / 2, (512 - im.height * s) / 2, im.width * s, im.height * s); }
      const grd = g.createLinearGradient(0, 300, 0, 512); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.85)'); g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
      g.fillStyle = '#fff'; g.font = '700 64px "Chakra Petch", Arial'; g.fillText(h1, 40, 430); g.fillStyle = '#47e0ff'; g.font = '700 30px "Chakra Petch", Arial'; g.fillText(h2, 44, 480);
      tex.needsUpdate = true;
    };
    draw(null);
    loader.load(new URL('../assets/art/' + img + '.jpg', import.meta.url).href, t => draw(t.image));
    const mat2 = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9 });
    const bw = Math.min(16, (b.maxX - b.minX) - 2), bh = bw / 2;
    const bb = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), mat2);
    bb.position.set((b.minX + b.maxX) / 2, b.maxY + bh / 2 + 1.5, b.maxZ - 0.5); G.scene.add(bb);
    const back = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.4, bh + 0.4, 0.3), mats().darkSteel); back.position.copy(bb.position); back.position.z -= 0.2; G.scene.add(back);
    for (const sx of [-bw / 3, bw / 3]) decor(G_BOX, mats().darkSteel, bb.position.x + sx, b.maxY + 0.75, b.maxZ - 0.8, 0, 0.25, 1.5, 0.25);
  });
}
const metal = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.85 });

export function buildWorld() {
  sky(); lights(); ground(); city(); harbor(); lab(); station();
  signs(rng(4242));
  buildNeon({ decorM, mats, scaledBox, PITCH });
  mergeStatic();
}

// Merge every static box and decoration into one mesh per material to keep draw calls low on phones.
function mergeStatic() {
  const buckets = new Map();
  const push = (geo, mat, matrix, start, count) => {
    let bk = buckets.get(mat); if (!bk) buckets.set(mat, bk = { p: [], n: [], u: [] });
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, idx = geo.index;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix), v = new THREE.Vector3();
    const end = idx ? start + count : start + count;
    for (let i = start; i < end; i++) {
      const k = idx ? idx.getX(i) : i;
      v.fromBufferAttribute(pos, k).applyMatrix4(matrix); bk.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); bk.n.push(v.x, v.y, v.z);
      bk.u.push(uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0);
    }
  };
  for (const b of G.buildings) {
    const m = b.mesh; if (!m) continue;
    m.updateMatrix();
    const geo = m.geometry, total = geo.index ? geo.index.count : geo.attributes.position.count;
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: total, materialIndex: 0 }];
    for (const g of groups) push(geo, Array.isArray(m.material) ? m.material[g.materialIndex] : m.material, m.matrix, g.start, g.count);
    G.scene.remove(m); geo.dispose(); b.mesh = null;
  }
  for (const d of DECOR) push(d.geo, d.mat, d.m, 0, d.geo.index ? d.geo.index.count : d.geo.attributes.position.count);
  DECOR.length = 0;
  for (const [mat, bk] of buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bk.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(bk.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bk.u, 2));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = !mat.transparent && !(mat.emissiveIntensity > 2); mesh.receiveShadow = true;
    G.scene.add(mesh);
  }
}

export function isIndoor(p) {
  for (const L of [PLACES.lab, PLACES.station]) if (Math.abs(p.x - L.x) < 24 && Math.abs(p.z - L.z) < 19) return true;
  return false;
}

// ---- collision queries ----
export function supportHeight(x, z, fromY, r = 0.25) {
  let s = (z > QUAY_Z && Math.abs(x) < 1200) ? -50 : 0;
  for (const b of G.buildings) {
    if (b.maxY > fromY + 0.05 || b.maxY <= s) continue;
    if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) s = b.maxY;
  }
  return s;
}

export function pushOut(p, r, h) {
  let wall = null;
  for (const b of G.buildings) {
    if (p.y >= b.maxY - 0.05 || p.y + h <= b.minY) continue;
    const cx = clamp(p.x, b.minX, b.maxX), cz = clamp(p.z, b.minZ, b.maxZ);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 > r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), push = r - d;
      p.x += (dx / d) * push; p.z += (dz / d) * push;
      // classify the face normal to an axis so wall-climb has a clean normal
      const ax = Math.abs(dx) > Math.abs(dz);
      wall = { b, nx: ax ? Math.sign(dx) : 0, nz: ax ? 0 : Math.sign(dz) };
    } else {
      const l = p.x - b.minX, rr = b.maxX - p.x, f = p.z - b.minZ, k = b.maxZ - p.z, m = Math.min(l, rr, f, k);
      if (m === l) { p.x = b.minX - r; wall = { b, nx: -1, nz: 0 }; }
      else if (m === rr) { p.x = b.maxX + r; wall = { b, nx: 1, nz: 0 }; }
      else if (m === f) { p.z = b.minZ - r; wall = { b, nx: 0, nz: -1 }; }
      else { p.z = b.maxZ + r; wall = { b, nx: 0, nz: 1 }; }
    }
  }
  return wall;
}

export function pointInside(p, pad = 0) {
  for (const b of G.buildings) {
    if (p.x > b.minX - pad && p.x < b.maxX + pad && p.z > b.minZ - pad && p.z < b.maxZ + pad && p.y > b.minY - pad && p.y < b.maxY + pad) return b;
  }
  return null;
}

const _q = new THREE.Vector3();
export function findAnchor(p, dir) {
  const desired = V3(p.x + dir.x * 20, p.y + 22, p.z + dir.z * 20);
  let best = null, bestScore = Infinity;
  for (const b of G.buildings) {
    if (!b.anchor) continue;
    _q.set(clamp(desired.x, b.minX, b.maxX), clamp(desired.y, b.minY, b.maxY), clamp(desired.z, b.minZ, b.maxZ));
    if (_q.y < p.y + 5) continue;
    const d = _q.distanceTo(p);
    if (d < 9 || d > 70) continue;
    const ahead = (_q.x - p.x) * dir.x + (_q.z - p.z) * dir.z;
    if (ahead < -2) continue;
    const score = _q.distanceTo(desired) - ahead * 0.15;
    if (score < bestScore) { bestScore = score; best = _q.clone(); }
  }
  if (!best && !G.indoor) best = desired; // open-sky fallback keeps traversal forgiving
  return best;
}
