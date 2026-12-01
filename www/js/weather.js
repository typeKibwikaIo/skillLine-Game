// Rain, wet streets and lightning.
import * as THREE from 'three';
import { G } from './state.js';
import { sfx, rainSound } from './audio.js';
import { NEON } from './neon.js';

let rain = null, pos = null, vel = null, mode = 'clear', flashT = 0, nextBolt = 8;
const N = 2200, BOX = 46, H = 34;
let flashEl;

export function initWeather() {
  const g = new THREE.BufferGeometry();
  pos = new Float32Array(N * 6); vel = new Float32Array(N);
  for (let i = 0; i < N; i++) reset(i, true);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xa8bdd6, transparent: true, opacity: 0.32, depthWrite: false }));
  rain.frustumCulled = false; rain.visible = false; G.scene.add(rain);
  flashEl = document.getElementById('flash');
}
function reset(i, anywhere) {
  const c = G.camera ? G.camera.position : { x: 0, y: 0, z: 0 };
  const x = c.x + (Math.random() - 0.5) * BOX * 2, z = c.z + (Math.random() - 0.5) * BOX * 2;
  const y = c.y + (anywhere ? (Math.random() - 0.3) * H : H * 0.7);
  vel[i] = 28 + Math.random() * 10;
  pos.set([x, y, z, x + 0.15, y + 0.9, z + 0.1], i * 6);
}

// mode: 'clear' | 'rain' | 'storm'
export function setWeather(m) {
  mode = m || 'clear';
  const wet = mode !== 'clear';
  if (rain) rain.visible = wet;
  if (G.groundMat) { G.groundMat.roughness = wet ? 0.5 : 1; G.groundMat.envMapIntensity = wet ? 1.1 : 0.9; G.groundMat.color.setScalar(wet ? 0.42 : 0.7); }
  if (NEON.pools) NEON.pools.material.opacity = wet ? 0.8 : 0.5; // neon reflections on wet pavement
  rainSound(wet ? (mode === 'storm' ? 0.22 : 0.14) : 0);
  nextBolt = 6 + Math.random() * 8;
}

export function updateWeather(dt) {
  if (!rain || mode === 'clear') return;
  const c = G.camera.position;
  const indoor = G.indoor;
  rain.visible = !indoor;
  if (!indoor) {
    for (let i = 0; i < N; i++) {
      const k = i * 6, dy = vel[i] * dt;
      pos[k + 1] -= dy; pos[k + 4] -= dy; pos[k] -= dy * 0.08; pos[k + 3] -= dy * 0.08;
      if (pos[k + 1] < c.y - H * 0.4 || pos[k + 1] < -1 || Math.abs(pos[k] - c.x) > BOX || Math.abs(pos[k + 2] - c.z) > BOX) reset(i, false);
    }
    rain.geometry.attributes.position.needsUpdate = true;
  }
  if (mode === 'storm' && !indoor) {
    nextBolt -= dt;
    if (nextBolt <= 0) { flashT = 0.35; nextBolt = 7 + Math.random() * 12; setTimeout(() => sfx('thunder'), 400 + Math.random() * 900); }
  }
  if (flashT > 0) {
    flashT -= dt;
    const a = flashT > 0.25 ? 0.55 : flashT > 0.15 ? 0.1 : flashT > 0.05 ? 0.4 : 0;
    flashEl.style.opacity = a;
  } else if (flashEl) flashEl.style.opacity = 0;
}
