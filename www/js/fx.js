// Visual effects: particles, ground telegraphs, web lines, waypoint beacon.
import * as THREE from 'three';
import { G } from './state.js';

const parts = [];
let partGeo, beacon, webLine, webGeo;
const tele = [];

export function initFx() {
  partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  webGeo = new THREE.BufferGeometry();
  webGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
  webLine = new THREE.Line(webGeo, new THREE.LineBasicMaterial({ color: 0xe8fbff }));
  webLine.visible = false; webLine.frustumCulled = false; G.scene.add(webLine);
  beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 400, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beacon.visible = false; G.scene.add(beacon);
}

export function setWeb(a, b) {
  if (!a) { webLine.visible = false; return; }
  const p = webGeo.attributes.position;
  p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true;
  webLine.visible = true;
}

export function setBeacon(pos) {
  if (!pos) { beacon.visible = false; return; }
  beacon.visible = true; beacon.position.set(pos.x, 200 + (pos.y || 0), pos.z);
}

export function burst(pos, color = 0xffffff, n = 12, speed = 8, life = 0.6) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, mat);
    m.position.copy(pos);
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.2, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.6));
    G.scene.add(m);
    parts.push({ m, v, life, max: life });
  }
}

// Ground telegraph: a red disc that fills over `dur` seconds.
export function telegraph(pos, radius, dur, color = 0xff3344) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.92, radius, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  const fill = new THREE.Mesh(new THREE.CircleGeometry(radius, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = fill.rotation.x = -Math.PI / 2;
  g.add(ring, fill); g.position.set(pos.x, (pos.y || 0) + 0.08, pos.z);
  fill.scale.setScalar(0.01);
  G.scene.add(g);
  const t = { g, fill, t: 0, dur };
  tele.push(t);
  return t;
}
export function killTelegraph(t) { if (!t) return; t.t = t.dur + 1; }

// Expanding shockwave ring visual
export function shockwave(pos, maxR, dur, color = 0xff8a3a) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, (pos.y || 0) + 0.4, pos.z);
  G.scene.add(m);
  parts.push({ m, v: null, life: dur, max: dur, ring: maxR });
}

export function updateFx(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.ring) {
      const k = 1 - p.life / p.max; p.m.scale.setScalar(Math.max(0.01, k * p.ring)); p.m.material.opacity = 0.9 * (1 - k);
    } else {
      p.v.y -= 18 * dt; p.m.position.addScaledVector(p.v, dt);
      p.m.material.opacity = Math.max(0, p.life / p.max);
      p.m.rotation.x += dt * 8;
    }
    if (p.life <= 0) { G.scene.remove(p.m); if (p.ring) { p.m.geometry.dispose(); p.m.material.dispose(); } parts.splice(i, 1); }
  }
  for (let i = tele.length - 1; i >= 0; i--) {
    const t = tele[i]; t.t += dt;
    t.fill.scale.setScalar(Math.min(1, Math.max(0.01, t.t / t.dur)));
    if (t.t >= t.dur) {
      G.scene.remove(t.g); t.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      tele.splice(i, 1);
    }
  }
  if (beacon.visible) beacon.material.opacity = 0.2 + Math.sin(G.time * 4) * 0.08;
}

export function clearFx() {
  for (const p of parts) G.scene.remove(p.m);
  parts.length = 0;
  for (const t of tele) G.scene.remove(t.g);
  tele.length = 0;
  setWeb(null); setBeacon(null);
}
