// Rigged, animated characters built from the Mixamo glTF assets.
// Locomotion comes from motion-capture clips; actions (swing, punch, climb, web) are
// layered on top by aiming arm bones in world space, so they work on any Mixamo rig.
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS } from './assets.js';

const HIP = 0.95;
export const G_JAW = { sign: 1, amp: 0.085 }; let JAW_AXIS = new THREE.Vector3(0, 0, 1);
export function setJawAxis(x, y, z, sign, amp) { JAW_AXIS = new THREE.Vector3(x, y, z); G_JAW.sign = sign; G_JAW.amp = amp; }
let _t = 0; const G_time = () => (_t = performance.now() / 1000); // pivot height for whole-body rolls and knock-downs
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qI = new THREE.Quaternion();

const BIPED = {
  Hips: 'Bip01_Pelvis', Spine: 'Bip01_Spine', Spine1: 'Bip01_Spine1', Spine2: 'Bip01_Spine2', Neck: 'Bip01_Neck', Head: 'Bip01_Head',
  LeftShoulder: 'Bip01_L_Clavicle', LeftArm: 'Bip01_L_UpperArm', LeftForeArm: 'Bip01_L_Forearm', LeftHand: 'Bip01_L_Hand',
  RightShoulder: 'Bip01_R_Clavicle', RightArm: 'Bip01_R_UpperArm', RightForeArm: 'Bip01_R_Forearm', RightHand: 'Bip01_R_Hand',
  LeftUpLeg: 'Bip01_L_Thigh', LeftLeg: 'Bip01_L_Calf', LeftFoot: 'Bip01_L_Foot', RightUpLeg: 'Bip01_R_Thigh', RightLeg: 'Bip01_R_Calf', RightFoot: 'Bip01_R_Foot',
};
export function makeRig(key, o = {}) {
  const src = ASSETS.chars[key];
  const model = skClone(src.scene);
  const mats = [];
  model.traverse(n => {
    if (!n.isMesh) return;
    n.castShadow = true; n.receiveShadow = false; n.frustumCulled = false;
    n.material = n.material.clone();
    if (o.tint) o.tint(n.material, n);
    mats.push(n.material);
  });
  const group = new THREE.Group(), root = new THREE.Group();
  root.position.y = HIP; group.add(root);
  const holder = new THREE.Group(); holder.position.y = -HIP; root.add(holder);
  holder.add(model);
  model.rotation.y = Math.PI; // Mixamo faces +Z; the game faces -Z
  const s = src.norm * (o.scale || 1);
  model.scale.multiplyScalar(s);
  if (o.scale) holder.position.y = -HIP; // feet stay on the ground at any scale
  const bones = {};
  model.traverse(n => { if (n.isBone) bones[n.name.replace(/^mixamorig:?/, '')] = n; });
  // Rocketbox (3ds Max Biped) skeletons: expose them under the Mixamo names the action layers use
  if (bones.Bip01_Pelvis) for (const [mx, bp] of Object.entries(BIPED)) if (bones[bp]) bones[mx] = bones[bp];

  const mixer = new THREE.AnimationMixer(model);
  const clips = ASSETS.clips[key] || ASSETS.clips.xbot;
  const actions = {};
  for (const name of ['idle', 'walk', 'run', 'talk', 'talk2']) if (clips[name]) actions[name] = mixer.clipAction(clips[name]);
  if (clips.run) {
    const pc = clips.run.clone(); pc.name = 'runPose';
    const pose = mixer.clipAction(pc); pose.play(); pose.paused = true; pose.time = clips.run.duration * 0.28; pose.setEffectiveWeight(0);
    actions.pose = pose;
  }
  actions.idle && actions.idle.play();
  const h = {
    key, rigged: true, group, root, model, mixer, actions, bones, mats, cur: 'idle', phase: 0,
    armR: { knee: bones.RightHand, pivot: bones.RightArm }, armL: { knee: bones.LeftHand, pivot: bones.LeftArm },
    hips: bones.Hips, head: bones.Head, chest: bones.Spine2, jaw: bones.Bip01_MJaw || null, people: !!src.people,
  };
  h.face = initFace(bones);
  group.updateMatrixWorld(true);
  return h;
}

// Attach a prop using offsets in the character's own frame (right, up, forward in metres) and an
// orientation in that frame. Works on any skeleton, whatever its bone axes. Call right after makeRig
// (character still in its bind pose, facing -Z at the origin).
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
export function attachFramed(h, bone, obj, off = [0, 0, 0], rot = [0, 0, 0]) {
  h.group.updateMatrixWorld(true);
  bone.getWorldPosition(_p);
  const g = h.group.position, s = h.model.scale.x;
  const world = new THREE.Vector3(_p.x + off[0], _p.y + off[1], _p.z - off[2]);
  const local = bone.worldToLocal(world.clone());
  bone.getWorldQuaternion(_q);
  const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  obj.quaternion.copy(_q.clone().invert().multiply(want));
  bone.getWorldScale(_s);
  obj.scale.multiplyScalar(1 / (_s.x || 1));
  obj.position.copy(local);
  bone.add(obj);
  return obj;
}
// Attach a prop to a bone using metres, regardless of the bone's own scale.
export function attachToBone(bone, obj, pos = [0, 0, 0], rot = [0, 0, 0]) {
  bone.updateMatrixWorld(true);
  const ws = bone.getWorldScale(new THREE.Vector3()).x || 1;
  obj.scale.multiplyScalar(1 / ws);
  obj.position.set(pos[0] / ws, pos[1] / ws, pos[2] / ws);
  obj.rotation.set(...rot);
  bone.add(obj);
  return obj;
}

function play(h, name, fade = 0.18) {
  if (h.cur === name) return;
  const next = h.actions[name], prev = h.actions[h.cur];
  if (!next) return;
  if (name === 'pose') { next.paused = true; next.setEffectiveWeight(1); next.enabled = true; }
  else { next.reset(); next.play(); }
  next.setEffectiveTimeScale(1);
  if (prev) next.crossFadeFrom(prev, fade, false);
  h.cur = name;
}

function aimBone(bone, child, dir, w) {
  if (!bone || !child || w <= 0) return;
  bone.getWorldPosition(v1); child.getWorldPosition(v2);
  v3.subVectors(v2, v1).normalize();
  q1.setFromUnitVectors(v3, dir);
  if (w < 1) q1.slerpQuaternions(qI, q1, w);
  bone.getWorldQuaternion(q2);
  q2.premultiply(q1);
  bone.parent.getWorldQuaternion(q3).invert();
  bone.quaternion.copy(q3.multiply(q2));
  bone.updateMatrixWorld(true);
}
function aimArm(h, side, dir, w) {
  const b = h.bones;
  const d = dir.clone().normalize();
  aimBone(b[side + 'Arm'], b[side + 'ForeArm'], d, w);
  aimBone(b[side + 'ForeArm'], b[side + 'Hand'], d, w);
}
function aimLeg(h, side, dir, w) {
  const b = h.bones;
  aimBone(b[side + 'UpLeg'], b[side + 'Leg'], dir.clone().normalize(), w);
}

// s = {state, speed, t, punch (0..1), side, webShot, tilt, aim (world point), climbSpeed}
export function poseRig(h, s, dt) {
  const st = s.state, sp = s.speed || 0;
  let clip = 'idle', ts = 1;
  if (st === 'run' || st === 'walk') {
    if (sp < 0.6) clip = 'idle';
    else if (sp < 5.5 || st === 'walk') { clip = 'walk'; ts = Math.max(0.6, sp / 2.2); }
    else { clip = 'run'; ts = Math.min(1.7, Math.max(0.8, sp / 7)); }
  } else if (st === 'stroll') { clip = 'walk'; ts = s.rate || 1; }
  else if (st === 'talk') { clip = h.actions.talk ? ((s.seed | 0) % 2 && h.actions.talk2 ? 'talk2' : 'talk') : 'idle'; ts = 0.8; }
  else if (st === 'flee') { clip = 'run'; ts = 1.1; }
  else if (st === 'air' || st === 'swing' || st === 'dodge') clip = 'pose';
  else if (st === 'climb') { clip = 'run'; ts = (s.speed || 0) > 0.5 ? 0.55 : 0; }
  else if (st === 'ko') { clip = 'idle'; ts = 0; }
  else if (st === 'stunned') ts = 0.4;
  else if (st === 'webbed') ts = 0;
  play(h, clip);
  const a = h.actions[h.cur];
  if (a && h.cur !== 'pose') a.setEffectiveTimeScale(ts);
  h.mixer.update(dt);
  // lip movement while this character is speaking
  if (h.jaw) {
    h.mouth = (h.mouth || 0) + ((s.speaking ? 0.5 + 0.5 * Math.sin(G_time() * 22 + Math.sin(G_time() * 7) * 2) : 0) - (h.mouth || 0)) * Math.min(1, dt * 18);
    h.jawRest ||= h.jaw.quaternion.clone();
    h.jaw.quaternion.copy(h.jawRest);
    if (h.mouth > 0.01) h.jaw.rotateOnAxis(JAW_AXIS, (G_JAW.sign) * h.mouth * G_JAW.amp);
  }

  if (h.face) updateFace(h, s, dt);

  // whole-body attitude
  let rx = 0, ry = 0.95, rz = 0;
  if (st === 'swing') rx = -(s.tilt || 0) * 0.8 - 0.15;
  else if (st === 'air') rx = -0.12;
  else if (st === 'climb') rx = -0.12;
  else if (st === 'dodge') rx = -(s.t || 0) * 22;
  else if (st === 'hurt') rx = 0.35;
  else if (st === 'ko') { rx = -Math.PI / 2; ry = 0.22; }
  else if (st === 'windup') rx = 0.12;
  else if (st === 'stunned') rz = Math.sin((s.t || 0) * 6) * 0.08;
  const k = 1 - Math.exp(-14 * dt);
  if (st === 'dodge') h.root.rotation.x = rx; else h.root.rotation.x += (rx - h.root.rotation.x) * k;
  h.root.rotation.z += (rz - h.root.rotation.z) * k;
  h.root.position.y += (ry - h.root.position.y) * k;
  h.group.updateMatrixWorld(true);

  // arm/leg layers
  const yaw = h.group.rotation.y;
  const F = v1.set(-Math.sin(yaw), 0, -Math.cos(yaw)).clone();
  const R = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const UP = new THREE.Vector3(0, 1, 0);
  if (st === 'swing') {
    let d = UP.clone().addScaledVector(F, 0.3);
    if (s.aim) { h.armR.knee.getWorldPosition(v2); d = s.aim.clone().sub(h.bones.RightArm.getWorldPosition(v3)); }
    aimArm(h, 'Right', d, 1);
    aimArm(h, 'Left', F.clone().multiplyScalar(0.4).addScaledVector(R, -0.8).addScaledVector(UP, -0.3), 0.7);
    aimLeg(h, 'Left', F.clone().multiplyScalar(0.7).addScaledVector(UP, -1), 0.6);
    aimLeg(h, 'Right', F.clone().multiplyScalar(-0.3).addScaledVector(UP, -1), 0.6);
  } else if (st === 'climb') {
    h.phase += dt * (s.speed || 0) * 1.6;
    const c = Math.sin(h.phase) * 0.35;
    aimArm(h, 'Right', UP.clone().addScaledVector(F, 0.45).addScaledVector(R, 0.25 + c * 0.3).addScaledVector(UP, c), 0.85);
    aimArm(h, 'Left', UP.clone().addScaledVector(F, 0.45).addScaledVector(R, -0.25 + c * 0.3).addScaledVector(UP, -c), 0.85);
  } else if (st === 'air') {
    aimArm(h, 'Right', UP.clone().addScaledVector(R, 0.6).addScaledVector(F, 0.2), 0.5);
    aimArm(h, 'Left', R.clone().multiplyScalar(-1).addScaledVector(UP, -0.2), 0.5);
  } else if (st === 'windup') {
    aimArm(h, 'Right', UP.clone().addScaledVector(F, -0.6).addScaledVector(R, 0.3), 0.9);
  } else if (st === 'aim') {
    aimArm(h, 'Right', F.clone().addScaledVector(UP, 0.05), 1);
    aimArm(h, 'Left', F.clone().addScaledVector(R, 0.25).addScaledVector(UP, 0.05), 0.9);
  } else if (st === 'ko' || st === 'webbed') {
    aimArm(h, 'Right', UP.clone().multiplyScalar(-1).addScaledVector(R, 0.15), 0.9);
    aimArm(h, 'Left', UP.clone().multiplyScalar(-1).addScaledVector(R, -0.15), 0.9);
  } else if (st === 'talk') {
    // conversational hand gestures layered on the idle clip
    h.phase += dt;
    const g = Math.max(0, Math.sin(h.phase * 1.7 + (s.seed || 0)));
    aimArm(h, (s.seed | 0) % 2 ? 'Right' : 'Left', UP.clone().multiplyScalar(-0.6).addScaledVector(F, 0.8).addScaledVector(R, (s.seed | 0) % 2 ? 0.3 : -0.3), g * 0.55);
  } else if (st === 'hurt') {
    aimArm(h, 'Right', R.clone().addScaledVector(UP, 0.3), 0.5);
    aimArm(h, 'Left', R.clone().multiplyScalar(-1).addScaledVector(UP, 0.3), 0.5);
  }
  if (s.punch > 0) {
    const w = Math.sin(s.punch * Math.PI);
    aimArm(h, s.side ? 'Right' : 'Left', F.clone().addScaledVector(R, s.side ? -0.12 : 0.12).addScaledVector(UP, 0.05), w);
  }
  if (s.webShot > 0) {
    const d = s.aimDir ? s.aimDir.clone() : F.clone().addScaledVector(UP, 0.1);
    aimArm(h, 'Right', d, 1);
  }
}

// ---- facial life: blinks, eye saccades, brows and smile while talking (Rocketbox face bones) ----
// Bone axes differ per skeleton, so everything here moves face bones by translation in their
// parent's space, or rotates the eyes around the head's own up/right axes.
function initFace(b) {
  if (!b.Bip01_LEyeBlinkTop || !b.Bip01_Head) return null;
  const rest = n => b[n] ? { bone: b[n], p: b[n].position.clone() } : null;
  const f = {
    lt: rest('Bip01_LEyeBlinkTop'), rt: rest('Bip01_REyeBlinkTop'), lb: rest('Bip01_LEyeBlinkBottom'), rb: rest('Bip01_REyeBlinkBottom'),
    brows: ['Bip01_LInnerEyebrow', 'Bip01_RInnerEyebrow', 'Bip01_LOuterEyebrow', 'Bip01_ROuterEyebrow', 'Bip01_MMiddleEyebrow'].map(rest).filter(Boolean),
    corners: ['Bip01_LMouthCorner', 'Bip01_RMouthCorner'].map(rest).filter(Boolean),
    eyes: [b.Bip01_LEye, b.Bip01_REye].filter(Boolean), eyeRest: [b.Bip01_LEye, b.Bip01_REye].filter(Boolean).map(e => e.quaternion.clone()),
    blink: 0, nextBlink: 1 + Math.random() * 3, gaze: [0, 0], gazeT: 0, gazeGoal: [0, 0], brow: 0, smile: 0, mood: Math.random(),
  };
  return f;
}
const _u = new THREE.Vector3(), _hq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _ws = new THREE.Vector3();
// world direction (unit) -> offset of `len` metres expressed in the bone parent's local space
function parentDir(bone, dir, len, out) {
  bone.parent.getWorldQuaternion(_pq).invert();
  bone.parent.getWorldScale(_ws);
  return out.copy(dir).applyQuaternion(_pq).multiplyScalar(len / (_ws.x || 1));
}
const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _ax = new THREE.Vector3(), _qa = new THREE.Quaternion();
function updateFace(h, s, dt) {
  const f = h.face;
  // skip the face for distant characters (cheap LOD)
  const cam = window.G && window.G.camera;
  if (cam && h.group.position.distanceToSquared(cam.position) > 900) return;
  const asleep = s.state === 'ko' || s.state === 'webbed';
  // blinks: quick close/open every 2-6 s, sometimes a double blink
  f.nextBlink -= dt;
  if (f.nextBlink <= 0) { f.blinkT = 0.16; f.nextBlink = 1.8 + Math.random() * 4.2; if (Math.random() < 0.15) f.nextBlink = 0.3; }
  if (f.blinkT > 0) { f.blinkT -= dt; f.blink = Math.sin(Math.max(0, f.blinkT) / 0.16 * Math.PI); } else f.blink = 0;
  if (asleep) f.blink = 1;
  // eyelids: move the top lid toward the bottom one
  for (const [t, b] of [[f.lt, f.lb], [f.rt, f.rb]]) {
    if (!t || !b) continue;
    t.bone.position.lerpVectors(t.p, b.p, 0.62 * f.blink);
    b.bone.position.lerpVectors(b.p, t.p, 0.18 * f.blink);
  }
  // talking: animated brows and a slight smile, scaled by the character's mood
  const talking = s.speaking || s.state === 'talk';
  const browGoal = talking ? (0.5 + 0.5 * Math.sin(performance.now() / 1000 * 2.3 + f.mood * 9)) * (s.speaking ? 1 : 0.5) : 0;
  f.brow += (browGoal - f.brow) * Math.min(1, dt * 6);
  const smileGoal = talking ? 0.35 + f.mood * 0.65 : 0.15 * f.mood;
  f.smile += (smileGoal - f.smile) * Math.min(1, dt * 3);
  h.head.getWorldQuaternion(_hq);
  const up = _d1.set(0, 1, 0).applyQuaternion(_hq);
  for (const br of f.brows) br.bone.position.copy(br.p).add(parentDir(br.bone, up, 0.0035 * f.brow, _u));
  const right = _d2.set(1, 0, 0).applyQuaternion(_hq);
  f.corners.forEach((c, i) => {
    const side = i === 0 ? 1 : -1; // left/right corner pull outward + up
    _ax.copy(right).multiplyScalar(side * 0.6).add(up).normalize();
    c.bone.position.copy(c.p).add(parentDir(c.bone, _ax, 0.0025 * f.smile, _u));
  });
  // eyes: small saccades, held for a moment
  f.gazeT -= dt;
  if (f.gazeT <= 0) { f.gazeT = 0.6 + Math.random() * 2; f.gazeGoal = talking ? [(Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.05] : [(Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.12]; }
  f.gaze[0] += (f.gazeGoal[0] - f.gaze[0]) * Math.min(1, dt * 25);
  f.gaze[1] += (f.gazeGoal[1] - f.gaze[1]) * Math.min(1, dt * 25);
  f.eyes.forEach((e, i) => {
    e.quaternion.copy(f.eyeRest[i]);
    e.getWorldQuaternion(_pq).invert();
    _ax.copy(up).applyQuaternion(_pq).normalize(); _qa.setFromAxisAngle(_ax, f.gaze[0]); e.quaternion.multiply(_qa);
    _ax.copy(right).applyQuaternion(_pq).normalize(); _qa.setFromAxisAngle(_ax, f.gaze[1]); e.quaternion.multiply(_qa);
  });
}
