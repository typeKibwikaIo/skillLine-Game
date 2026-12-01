// Procedural low-poly character models (original designs) and a shared pose animator.
import * as THREE from 'three';
import { ASSETS, PEDS } from './assets.js';
import { makeRig, poseRig, attachToBone, attachFramed } from './rig.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 8);
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...extra });

// Builds a jointed humanoid facing -Z. Returns pivots for animation.
export function makeHumanoid(o) {
  const suit = std(o.suit), trim = std(o.trim), skin = std(o.head ?? o.suit);
  const g = new THREE.Group();
  const root = new THREE.Group(); g.add(root); // root tilts for climb/swing poses
  const hips = new THREE.Group(); hips.position.y = 0.95; root.add(hips);
  const torso = new THREE.Mesh(capsule(0.24, 0.32), suit); torso.position.y = 0.33; torso.scale.set(1.05, 1, 0.66); hips.add(torso);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12), trim); belt.position.y = 0.06; belt.scale.z = 0.7; hips.add(belt);
  const chest = new THREE.Group(); chest.position.y = 0.55; hips.add(chest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), skin); head.position.y = 0.26; chest.add(head);
  if (o.visor) {
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.08), new THREE.MeshBasicMaterial({ color: o.visor }));
    v.position.set(0, 0.29, -0.13); chest.add(v);
  }
  if (o.hood) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), trim);
    h.position.y = 0.28; h.rotation.x = 0.25; chest.add(h);
  }
  const mkLimb = (x, y, parent, r, l, mat, mat2) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0); parent.add(pivot);
    const upper = new THREE.Mesh(capsule(r, l * 0.5), mat); upper.position.y = -l * 0.3; pivot.add(upper);
    const knee = new THREE.Group(); knee.position.y = -l * 0.58; pivot.add(knee);
    const lower = new THREE.Mesh(capsule(r * 0.9, l * 0.45), mat2 || mat); lower.position.y = -l * 0.28; knee.add(lower);
    return { pivot, knee };
  };
  const armL = mkLimb(-0.3, 0.02, chest, 0.075, 0.62, suit, trim);
  const armR = mkLimb(0.3, 0.02, chest, 0.075, 0.62, suit, trim);
  const legL = mkLimb(-0.12, 0, hips, 0.095, 0.9, suit, trim);
  const legR = mkLimb(0.12, 0, hips, 0.095, 0.9, suit, trim);
  if (o.stripe) {
    const sm = new THREE.MeshBasicMaterial({ color: o.stripe });
    for (const arm of [armL, armR]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), sm); s.position.set(0, -0.2, -0.07); arm.pivot.add(s);
    }
    const cs = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.02), sm); cs.position.set(0, 0.33, -0.165); hips.add(cs);
  }
  if (o.armband) {
    const ab = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 8), new THREE.MeshBasicMaterial({ color: o.armband }));
    ab.position.y = -0.12; armL.pivot.add(ab);
  }
  g.scale.setScalar(o.scale || 1);
  const mats = [suit, trim, skin];
  return { group: g, root, hips, chest, head, armL, armR, legL, legR, mats, phase: 0 };
}

// Pose the humanoid. s = {state, speed, t, punch (0..1), side}
function poseProcedural(h, s, dt) {
  const k = 1 - Math.exp(-14 * dt);
  const set = (obj, prop, v) => { obj[prop] += (v - obj[prop]) * k; };
  let aL = 0, aR = 0, eL = 0, eR = 0, lL = 0, lR = 0, kL = 0, kR = 0, tilt = 0, hipY = 0.95, roll = 0, aLz = 0, aRz = 0;
  const st = s.state;
  if (st === 'run' || st === 'walk') {
    h.phase += dt * (4 + s.speed * 0.55);
    const sw = Math.sin(h.phase) * Math.min(1, s.speed / 10) * 0.9;
    lL = sw; lR = -sw; kL = Math.max(0, -Math.cos(h.phase)) * 1.1; kR = Math.max(0, Math.cos(h.phase)) * 1.1;
    aL = -sw * 0.8; aR = sw * 0.8; eL = eR = -0.6; tilt = -Math.min(0.35, s.speed * 0.018);
    hipY = 0.95 + Math.abs(Math.cos(h.phase)) * 0.05;
  } else if (st === 'air') {
    lL = -0.5; kL = 1.2; lR = 0.3; kR = 0.4; aL = -0.6; aR = -2.4; eL = -0.5; eR = -0.3; aLz = 0.5; aRz = -0.4; tilt = -0.15;
  } else if (st === 'swing') {
    aR = -3.0; eR = 0; aL = 0.4; eL = -0.8; aLz = 0.4; lL = 0.6; kL = 0.9; lR = -0.2; kR = 0.3; tilt = s.tilt || 0;
  } else if (st === 'climb') {
    h.phase += dt * s.speed * 2.2;
    const c = Math.sin(h.phase);
    aL = -2.6 + c * 0.5; aR = -2.6 - c * 0.5; eL = eR = -0.8; lL = -0.9 - c * 0.4; lR = -0.9 + c * 0.4; kL = kR = 1.4; aLz = 0.3; aRz = -0.3; tilt = 0;
  } else if (st === 'dodge') {
    lL = -1.3; lR = -1.1; kL = kR = 2; aL = aR = -1; tilt = -0.5; hipY = 0.6; roll = s.t * 12;
  } else if (st === 'hurt') {
    tilt = 0.4; aL = aR = -0.5; aLz = 0.6; aRz = -0.6;
  } else if (st === 'ko') {
    tilt = 1.45; hipY = 0.25; aL = aR = -2.8;
  } else if (st === 'stunned' || st === 'webbed') {
    aL = aR = 0.1; aLz = 0.15; aRz = -0.15; tilt = st === 'stunned' ? Math.sin(s.t * 6) * 0.1 : 0;
  } else if (st === 'windup') {
    aR = -2.4; eR = -1.4; aL = -0.5; tilt = 0.2; lL = 0.4; lR = -0.3;
  } else if (st === 'aim') {
    aR = -1.55; aL = -1.4; aLz = -0.3; eL = eR = 0;
  } else { // idle
    h.phase += dt * 2;
    aL = 0.1 + Math.sin(h.phase) * 0.04; aR = 0.1 - Math.sin(h.phase) * 0.04; eL = eR = -0.3; aLz = 0.12; aRz = -0.12;
  }
  if (s.punch > 0) { // overrides arms for a jab/hook
    const p = Math.sin(s.punch * Math.PI);
    if (s.side) { aR = -1.6 * p; eR = -0.3 + 0.3 * p; aRz = 0; } else { aL = -1.6 * p; eL = -0.3 + 0.3 * p; aLz = 0; }
    tilt = -0.2 * p;
  }
  if (s.webShot > 0) { aR = -1.6; eR = 0; aRz = 0; }
  set(h.armL.pivot.rotation, 'x', aL); set(h.armR.pivot.rotation, 'x', aR);
  set(h.armL.pivot.rotation, 'z', aLz); set(h.armR.pivot.rotation, 'z', aRz);
  set(h.armL.knee.rotation, 'x', eL); set(h.armR.knee.rotation, 'x', eR);
  set(h.legL.pivot.rotation, 'x', lL); set(h.legR.pivot.rotation, 'x', lR);
  set(h.legL.knee.rotation, 'x', kL); set(h.legR.knee.rotation, 'x', kR);
  set(h.root.rotation, 'x', tilt); set(h.hips.position, 'y', hipY);
  h.root.rotation.z = 0;
  if (roll) h.root.rotation.x = -roll;
}

function procHero() {
  return makeHumanoid({ suit: 0x17b3a3, trim: 0x1b2230, head: 0x1b2230, visor: 0xffb020, stripe: 0xd8f6ff });
}

function procThug(kind) {
  const look = {
    thug:   { suit: 0x4a4f5c, trim: 0x22252c, head: 0x6b5446, armband: 0xff6a1a, hood: true },
    gunner: { suit: 0x5a3f3a, trim: 0x22252c, head: 0x7a5a48, armband: 0xff6a1a, visor: 0xff3344 },
    brute:  { suit: 0x3a4250, trim: 0x15171c, head: 0x5a4636, armband: 0xff6a1a, scale: 1.35 },
  }[kind];
  return makeHumanoid(look);
}

function procCivilian(seed) {
  const cols = [0x3a6fc4, 0xc44a3a, 0xd6b03a, 0x6a3ac4, 0x3ac48a];
  return makeHumanoid({ suit: cols[seed % cols.length], trim: 0x2a2a2a, head: [0xc89f7c, 0x8a5a3c, 0x5a3a2a][seed % 3] });
}

function procWarden() {
  return makeHumanoid({ suit: 0x23262c, trim: 0x111215, head: 0x9a7a62, visor: 0xd9e1ea, scale: 1.08 });
}

function procScientist() {
  const h = makeHumanoid({ suit: 0xeef2f5, trim: 0x2d3540, head: 0x6a4630 });
  return h;
}

// Mantis: a blade-armed exo-rig mini-boss (original design)
function procMantis() {
  const h = makeHumanoid({ suit: 0x3b2a52, trim: 0x15111c, head: 0x15111c, visor: 0x55ffe0, scale: 1.55 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x9ff7ff, emissive: 0x2ad4e0, emissiveIntensity: 0.8, metalness: 0.8, roughness: 0.2 });
  for (const arm of [h.armL, h.armR]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 0.16), bladeMat);
    blade.position.set(0, -0.55, -0.12); blade.rotation.x = 0.35; arm.knee.add(blade);
  }
  // back rig with four jump-jets
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.2), new THREE.MeshStandardMaterial({ color: 0x241a33, metalness: 0.6 }));
  pack.position.set(0, 0.3, 0.2); h.hips.add(pack);
  const jetMat = new THREE.MeshBasicMaterial({ color: 0x55ffe0 });
  for (const x of [-0.14, 0.14]) {
    const j = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.3, 8), jetMat); j.position.set(x, 0.12, 0.32); h.hips.add(j);
  }
  return h;
}

// Bulwark: a rubble titan held together by an overloading core (original design)
export function makeBulwark() {
  const g = new THREE.Group();
  const T = ASSETS.tex;
  const rock = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.8, metalness: 0.25, flatShading: true, envMapIntensity: 1.2 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.45, metalness: 0.8, flatShading: true });
  const hot = new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff6a1a, emissiveIntensity: 2.6, emissiveMap: T.lava || null });
  const chunk = (r, mat = rock) => new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
  const root = new THREE.Group(); g.add(root);
  const hips = new THREE.Group(); hips.position.y = 4.4; root.add(hips);
  const body = chunk(2.6); body.scale.set(1.3, 1.1, 0.9); body.position.y = 2.2; hips.add(body);
  const belly = chunk(1.8, steel); belly.position.y = 0.4; hips.add(belly);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 2), hot.clone()); core.position.set(0, 2.4, -2.1); hips.add(core);
  const chest = new THREE.Group(); chest.position.y = 3.6; hips.add(chest);
  const head = chunk(1.0, steel); head.position.set(0, 0.9, -0.5); chest.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x4cf2ff, emissiveIntensity: 5 });
  for (const x of [-0.32, 0.32]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), eyeMat); e.position.set(x, 0.95, -1.38); chest.add(e); }
  // jagged armour spikes on shoulders, head and back (after the reference art)
  const spike = (parent, x, y, z, s, rx = 0, rz = 0) => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.35 * s, 1.8 * s, 5), rock); c.position.set(x, y, z); c.rotation.set(rx, 0, rz); parent.add(c); };
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) spike(chest, side * (2.4 + k * 0.45), 0.9 + k * 0.15, (k - 1.5) * 0.5, 1.2 - k * 0.15, 0, -side * (0.5 + k * 0.15));
    spike(chest, side * 0.55, 1.7, -0.3, 0.9, -0.2, -side * 0.35);
  }
  for (let k = 0; k < 5; k++) spike(hips, (k - 2) * 0.7, 3.2 - Math.abs(k - 2) * 0.3, 1.9, 1.1, 1.0, 0);
  // floating rubble held by the field
  const debris = new THREE.Group(); hips.add(debris);
  for (let k = 0; k < 18; k++) {
    const d = chunk(0.25 + Math.random() * 0.45, k % 3 ? rock : steel); const a = Math.random() * 6.28, r = 3.6 + Math.random() * 2.5;
    d.position.set(Math.cos(a) * r, Math.random() * 6 - 1, Math.sin(a) * r); d.userData.spin = 0.5 + Math.random(); debris.add(d);
  }
  const mkLimb = (x, y, parent, r, len) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0); parent.add(pivot);
    const a = chunk(r); a.position.y = -len * 0.3; a.scale.y = 1.4; pivot.add(a);
    const knee = new THREE.Group(); knee.position.y = -len * 0.6; pivot.add(knee);
    const b = chunk(r * 1.15, steel); b.position.y = -len * 0.3; b.scale.y = 1.4; knee.add(b);
    const crack = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, len * 0.5, r * 0.3), hot); crack.position.set(0, -len * 0.3, -r * 0.8); knee.add(crack);
    return { pivot, knee };
  };
  const armL = mkLimb(-3.4, 0.4, chest, 1.1, 5.2), armR = mkLimb(3.4, 0.4, chest, 1.1, 5.2);
  const legL = mkLimb(-1.4, 0, hips, 1.2, 4.6), legR = mkLimb(1.4, 0, hips, 1.2, 4.6);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { group: g, root, hips, chest, head, armL, armR, legL, legR, core, debris, phase: 0, mats: [rock, steel] };
}

// ---------------- rigged (real asset) versions, with procedural fallback ----------------
// Flash/tint a character's materials without losing their own emissive parts (visors etc).
export function flash(h, hex, intensity = 0.6) {
  for (const m of h.mats) {
    if (!m.userData.e0) m.userData.e0 = { c: m.emissive.getHex(), i: m.emissiveIntensity };
    if (hex) { m.emissive.setHex(hex); m.emissiveIntensity = intensity; }
    else { m.emissive.setHex(m.userData.e0.c); m.emissiveIntensity = m.userData.e0.i; }
  }
}
export function poseHumanoid(h, s, dt) { return h.rigged ? poseRig(h, s, dt) : poseProcedural(h, s, dt); }

const glow = (color, intensity = 3) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, roughness: 0.3 });
const metal = (color, rough = 0.32, met = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: met, envMapIntensity: 1.3 });
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const add = (h, bone, mesh, pos, rot) => attachToBone(h.bones[bone], mesh, pos, rot);

// Re-dye an avatar's clothing texture (keeps every fold, seam and stitch of the real garment).
// Optionally returns an emissive map that lights the garment's own seams (Sobel edges), for tech suits.
const _dyeCache = new Map();
function dyeTexture(tex, key, fn, seam = null) {
  if (!tex || !tex.image) return { map: tex, emissive: null };
  const k = key + ':' + tex.uuid;
  if (_dyeCache.has(k)) return _dyeCache.get(k);
  const img = tex.image, w = img.width, hgt = img.height;
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, hgt), p = d.data;
  const L = new Float32Array(w * hgt);
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    const l = (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255; L[j] = l;
    const o = fn(l, p[i] / 255, p[i + 1] / 255, p[i + 2] / 255);
    p[i] = o[0] * 255; p[i + 1] = o[1] * 255; p[i + 2] = o[2] * 255;
  }
  x.putImageData(d, 0, 0);
  const mk = cv => { const t = new THREE.CanvasTexture(cv); t.flipY = tex.flipY; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.anisotropy = 4; return t; };
  let em = null;
  if (seam) {
    const e = document.createElement('canvas'); e.width = w; e.height = hgt;
    const ex = e.getContext('2d'), ed = ex.createImageData(w, hgt), q = ed.data;
    for (let y = 1; y < hgt - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
      const i = y * w + xx;
      const gx = L[i - w + 1] + 2 * L[i + 1] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - 1] - L[i + w - 1];
      const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
      const g = Math.sqrt(gx * gx + gy * gy);
      const v = Math.max(0, Math.min(1, (g - seam.lo) / (seam.hi - seam.lo)));
      q[i * 4] = seam.color[0] * v * 255; q[i * 4 + 1] = seam.color[1] * v * 255; q[i * 4 + 2] = seam.color[2] * v * 255; q[i * 4 + 3] = 255;
    }
    ex.putImageData(ed, 0, 0);
    em = mk(e);
  }
  const res = { map: mk(c), emissive: em };
  _dyeCache.set(k, res);
  return res;
}
const fr = (h, bone, mesh, off, rot) => attachFramed(h, h.bones[bone], mesh, off, rot);
// Lay a mesh (built along +Y) along a limb from `bone` toward `child`, at fraction `at` of its length,
// pushed `out` metres sideways (away from the body centre). Keeps working in any pose.
function alongBone(h, bone, child, mesh, at = 0.5, out = 0, fwd = 0) {
  h.group.updateMatrixWorld(true);
  const a = h.bones[bone].getWorldPosition(new THREE.Vector3()), b = h.bones[child].getWorldPosition(new THREE.Vector3());
  const dir = b.clone().sub(a).normalize();
  const centre = h.bones.Spine2.getWorldPosition(new THREE.Vector3());
  const side = a.clone().sub(centre); side.y = 0; side.normalize();
  mesh.position.copy(a).lerp(b, at).addScaledVector(side, out).add(new THREE.Vector3(0, 0, -fwd));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  h.group.add(mesh); mesh.updateMatrixWorld(true);
  h.bones[bone].attach(mesh);
  return mesh;
}

// Theo Amari as Silkline: the real Theo (same face, hair and build) in a teal tactical suit whose
// seams glow silk-green, a compact back unit and forearm silk emitters (after reference image 1)
export function makeHero() {
  if (!ASSETS.ok || !ASSETS.chars.Male_Adult_04) return procHero();
  const h = makeRig('Male_Adult_04', {
    tint: m => {
      if (!/_body/.test(m.name)) return;
      const r = dyeTexture(m.map, 'silk', l => { const k = 0.2 + Math.pow(l, 0.75) * 1.05; return [0.09 * k, 0.5 * k, 0.52 * k]; },
        { lo: 0.55, hi: 1.4, color: [0.22, 1, 0.6] });
      m.map = r.map; m.emissiveMap = r.emissive; m.emissive = new THREE.Color(0xffffff); m.userData.e0 = null; m.emissiveIntensity = 0.9;
      m.roughness = 0.5; m.metalness = 0.2; m.envMapIntensity = 1.2;
    },
  });
  const dark = metal(0x151c20, 0.4, 0.7), line = glow(0x39ff9a, 1.1);
  // comms earpiece
  fr(h, 'Head', new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.016), line), [0.079, 0.035, 0.005]);
  // compact back unit with twin silk lines, snug to the shoulder blades
  const unit = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.24, 0.07, 3, 0.025), dark);
  fr(h, 'Spine2', unit, [0, 0.04, -0.15]);
  for (const x of [-0.05, 0.05]) fr(h, 'Spine2', new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 8), line), [x, 0.04, -0.188]);
  // slim silk emitters on the outside of each forearm
  for (const side of ['Left', 'Right']) {
    const em = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.13, 0.03, 2, 0.01), dark);
    alongBone(h, side + 'ForeArm', side + 'Hand', em, 0.7, 0.035);
    const ln = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.11, 0.008), line);
    alongBone(h, side + 'ForeArm', side + 'Hand', ln, 0.7, 0.055);
  }
  return h;
}

// Kael's crew (the disbanded "Halberd Security" division): real soldiers with faces, dark kit, orange armbands
const CREW = { thug: { who: 'Military_Male_03', scale: 1 }, gunner: { who: 'Military_Male_01', scale: 1 }, brute: { who: 'Military_Male_01', scale: 1.22 } };
export function makeThug(kind) {
  if (!ASSETS.ok || !ASSETS.chars[CREW[kind].who]) return procThug(kind);
  const c = CREW[kind];
  const h = makeRig(c.who, { scale: c.scale, tint: m => { if (!/head/.test(m.name)) m.color.multiplyScalar(kind === 'brute' ? 0.55 : 0.75); } });
  const fr = (bone, mesh, off, rot) => attachFramed(h, h.bones[bone], mesh, off, rot);
  fr('LeftArm', new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.08, 10), glow(0xff6a1a, 0.9)), [-0.09, -0.1, 0], [0, 0, -0.75]);
  return h;
}

// Pedestrians with real faces (Microsoft Rocketbox avatars)
export function makeCivilian(seed) {
  if (!ASSETS.ok) return procCivilian(seed);
  const list = PEDS.filter(n => ASSETS.chars[n]);
  if (!list.length) return procCivilian(seed);
  return makeRig(list[seed % list.length], { scale: 0.96 + ((seed * 37) % 9) / 100 });
}
export function makePerson(who, o = {}) {
  if (!ASSETS.ok || !ASSETS.chars[who]) return procCivilian(o.seed || 0);
  return makeRig(who, o);
}

// The Warden: black tactical armour, half-face mask, batons on the back (after the reference art)
export function makeWarden() {
  if (!ASSETS.ok || !ASSETS.chars.Military_Male_02) return procWarden();
  const h = makeRig('Military_Male_02', { scale: 1.05, tint: m => { if (!/head/.test(m.name)) { m.color.setHex(0x2b2d31); m.roughness = 0.6; } } });
  const fr = (bone, mesh, off, rot) => attachFramed(h, h.bones[bone], mesh, off, rot);
  const plate = metal(0x18191c, 0.38, 0.7), steel = metal(0x55595f, 0.3, 0.9);
  // moulded half mask over mouth and jaw (front-lower quarter of a shell around the head)
  const mask = new THREE.Mesh(new THREE.SphereGeometry(0.108, 22, 12, Math.PI, Math.PI, Math.PI * 0.5, Math.PI * 0.42), metal(0x1b1d21, 0.35, 0.6));
  mask.material.side = THREE.DoubleSide; mask.scale.set(0.92, 1.0, 1.12);
  fr('Head', mask, [0, 0.03, 0.02]);
  for (const s of [-1, 1]) fr(s < 0 ? 'LeftArm' : 'RightArm', new THREE.Mesh(B(0.13, 0.05, 0.14), plate), [s * 0.02, 0.06, 0], [0, 0, -s * 0.35]);
  for (const x of [-0.09, 0.09]) fr('Spine2', new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.75, 8), steel), [x, 0.05, -0.16], [0, 0, x > 0 ? -0.35 : 0.35]);
  return h;
}

// Dr. Osei: grey-haired scientist in a lab coat, with glasses
export function makeScientist() {
  if (!ASSETS.ok || !ASSETS.chars.Medical_Male_01) return procScientist();
  const h = makeRig('Medical_Male_01');
  const frame = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.1, envMapIntensity: 0.3 });
  // place the lenses from the actual eye bones so they sit on the eyes on any head
  h.group.updateMatrixWorld(true);
  const hp = h.bones.Head.getWorldPosition(new THREE.Vector3());
  const eyes = [h.bones.Bip01_REye, h.bones.Bip01_LEye].filter(Boolean).map(e => e.getWorldPosition(new THREE.Vector3()));
  const ey = eyes.length ? eyes.reduce((a, e) => a + e.y, 0) / eyes.length - hp.y : 0.058;
  const ez = eyes.length ? -(eyes.reduce((a, e) => a + e.z, 0) / eyes.length - hp.z) + 0.022 : 0.098;
  const ex = eyes.length === 2 ? Math.abs(eyes[0].x - eyes[1].x) / 2 : 0.032;
  for (const x of [-ex, ex]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0215, 0.0021, 6, 24), frame); ring.scale.y = 0.78; attachFramed(h, h.bones.Head, ring, [x, ey - 0.002, ez]); }
  attachFramed(h, h.bones.Head, new THREE.Mesh(B(ex * 2 - 0.04, 0.004, 0.004), frame), [0, ey + 0.002, ez + 0.002]);
  for (const x of [-ex - 0.02, ex + 0.02]) attachFramed(h, h.bones.Head, new THREE.Mesh(B(0.004, 0.004, 0.09), frame), [x, ey, ez - 0.045]);
  return h;
}
// The director of the Arachne Initiative, emergency services, Theo out of costume
export function makeDirector() { return makePerson('Business_Male_02'); }
export function makePolice() { return makePerson('Police_Male_01'); }
export function makeTheo() { return makePerson('Male_Adult_04'); }

// The Mantis: Kael Varga, a real man in a black armoured bodysuit with cyan-lit seams, optic implants
// at the temples and silk-cutting blades along his forearms
export function makeMantis() {
  if (!ASSETS.ok || !ASSETS.chars.Male_Adult_09) return procMantis();
  const h = makeRig('Male_Adult_09', {
    scale: 1.12,
    tint: m => {
      if (!/_body/.test(m.name)) return;
      const r = dyeTexture(m.map, 'mantis', l => { const k = 0.1 + Math.pow(l, 1.1) * 0.55; return [0.75 * k, 0.85 * k, 1.0 * k]; },
        { lo: 0.6, hi: 1.5, color: [0.2, 0.9, 1] });
      m.map = r.map; m.emissiveMap = r.emissive; m.emissive = new THREE.Color(0xffffff); m.userData.e0 = null; m.emissiveIntensity = 0.8;
      m.roughness = 0.38; m.metalness = 0.5; m.envMapIntensity = 1.4;
    },
  });
  const cyan = glow(0x55ffe0, 3), armor = metal(0x23272d, 0.3, 0.85);
  for (const sd of [-1, 1]) {
    fr(h, 'Head', new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.01, 0.045), cyan), [sd * 0.073, 0.068, 0.035]);
    fr(h, 'Head', new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), cyan), [sd * 0.075, 0.068, 0.062]);
  }
  const blade = new THREE.MeshStandardMaterial({ color: 0x9ff7ff, emissive: 0x2ad4e0, emissiveIntensity: 1.6, metalness: 0.9, roughness: 0.15 });
  const bg = new THREE.BufferGeometry();
  // a thin curved-tip blade profile, extruded
  const sh = new THREE.Shape(); sh.moveTo(0, -0.22); sh.lineTo(0.035, -0.2); sh.lineTo(0.03, 0.3); sh.quadraticCurveTo(0.02, 0.42, -0.02, 0.48); sh.lineTo(0, 0.28); sh.lineTo(0, -0.22);
  const bladeGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false });
  for (const side of ['Left', 'Right']) {
    const guard = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.17, 0.045, 2, 0.012), armor);
    alongBone(h, side + 'ForeArm', side + 'Hand', guard, 0.55, 0.035);
    const b = new THREE.Mesh(bladeGeo, blade);
    alongBone(h, side + 'ForeArm', side + 'Hand', b, 0.2, 0.06);
  }
  return h;
}
