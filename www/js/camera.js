// Third-person orbit camera with simple building collision, plus cutscene control.
import * as THREE from 'three';
import { G, clamp, damp } from './state.js';
import { I } from './input.js';
import { pointInside } from './world.js';

export const CAM = { yaw: 0, pitch: 0.25, dist: 7, shake: 0, fov: 65, cut: null };
const target = new THREE.Vector3(), want = new THREE.Vector3(), tmp = new THREE.Vector3();

export function camForward(out = new THREE.Vector3()) { return out.set(-Math.sin(CAM.yaw), 0, -Math.cos(CAM.yaw)); }
export function camRight(out = new THREE.Vector3()) { return out.set(Math.cos(CAM.yaw), 0, -Math.sin(CAM.yaw)); }
export function camLookDir(out = new THREE.Vector3()) {
  return G.camera.getWorldDirection(out);
}

export function snapCamera(yaw) { CAM.yaw = yaw; CAM.pitch = 0.22; updateCamera(1, true); }

export function updateCamera(dt, snap = false) {
  const cam = G.camera, P = G.player;
  if (CAM.cut) return updateCut(dt);
  const s = 0.0026 * G.settings.sensitivity;
  CAM.yaw -= I.lookX * s;
  CAM.pitch += I.lookY * s * (G.settings.invertY ? -1 : 1);
  CAM.pitch = clamp(CAM.pitch, -0.6, 1.25);
  G.cameraYaw = CAM.yaw;

  const speed = P.vel.length();
  const swinging = P.mode === 'swing';
  const wantDist = (G.indoor ? 4.6 : swinging ? 9.5 : 6.5) + Math.min(4, speed * 0.05) + (G.boss && G.boss.big ? 4 : 0);
  CAM.dist = snap ? wantDist : damp(CAM.dist, wantDist, 3, dt);
  const wantFov = 65 + Math.min(18, Math.max(0, speed - 15) * 0.45);
  CAM.fov = damp(CAM.fov, wantFov, 3, dt);
  if (Math.abs(cam.fov - CAM.fov) > 0.05) { cam.fov = CAM.fov; cam.updateProjectionMatrix(); }

  const tgt = tmp.copy(P.pos); tgt.y += 1.6;
  if (snap) target.copy(tgt); else target.lerp(tgt, 1 - Math.exp(-18 * dt));
  const cp = Math.cos(CAM.pitch);
  want.set(Math.sin(CAM.yaw) * cp, Math.sin(CAM.pitch), Math.cos(CAM.yaw) * cp).multiplyScalar(CAM.dist).add(target);
  // collision: march from target toward the desired position
  const steps = 12; let ok = 1;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps;
    const p = new THREE.Vector3().lerpVectors(target, want, k);
    if (pointInside(p, 0.35) || p.y < 0.4) break;
    ok = k;
  }
  want.lerpVectors(target, want, ok);
  if (G.indoor) want.y = Math.min(want.y, 9.3);
  cam.position.copy(want);
  if (CAM.shake > 0) {
    CAM.shake = Math.max(0, CAM.shake - dt * 2.5);
    cam.position.x += (Math.random() - 0.5) * CAM.shake; cam.position.y += (Math.random() - 0.5) * CAM.shake;
  }
  cam.lookAt(target);
}

// ---- cutscenes: list of shots {from:[x,y,z], to:[x,y,z], look:[x,y,z], lookTo?, dur, onStart?}
export function playShots(shots, onDone) {
  CAM.cut = { shots, i: -1, t: 0, onDone };
  nextShot();
}
function nextShot() {
  const c = CAM.cut; c.i++; c.t = 0;
  if (c.i >= c.shots.length) { const d = c.onDone; CAM.cut = null; d && d(); return; }
  const s = c.shots[c.i]; s.onStart && s.onStart();
}
export function skipShot() { if (CAM.cut) { const c = CAM.cut; for (let i = c.i + 1; i < c.shots.length; i++) c.shots[i].onStart && c.shots[i].onStart(); c.i = c.shots.length - 1; nextShot(); } }
function updateCut(dt) {
  const c = CAM.cut, s = c.shots[c.i]; if (!s) return;
  c.t += dt;
  const k = Math.min(1, c.t / s.dur), e = k * k * (3 - 2 * k);
  const from = new THREE.Vector3(...s.from), to = new THREE.Vector3(...(s.to || s.from));
  const look = new THREE.Vector3(...s.look), lookTo = new THREE.Vector3(...(s.lookTo || s.look));
  G.camera.position.lerpVectors(from, to, e);
  G.camera.lookAt(look.lerp(lookTo, e));
  if (CAM.shake > 0) { CAM.shake = Math.max(0, CAM.shake - dt * 2); G.camera.position.y += (Math.random() - 0.5) * CAM.shake; }
  if (c.t >= s.dur) nextShot();
}
