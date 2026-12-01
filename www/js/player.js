// The hero: movement, web-swinging, wall-climbing, combat and damage.
import * as THREE from 'three';
import { G, V3, clamp, diff, angleLerp, hdist } from './state.js';
import { I } from './input.js';
import { CAM, camForward, camRight, camLookDir } from './camera.js';
import { supportHeight, pushOut, findAnchor, isIndoor, QUAY_Z } from './world.js';
import { makeHero, poseHumanoid } from './models.js';
import { setWeb, burst, shockwave } from './fx.js';
import { sfx } from './audio.js';
import { spawnProjectile } from './enemies.js';

const GRAV = 30, RADIUS = 0.45, HEIGHT = 1.8;
const _f = V3(), _r = V3(), _d = V3(), _t = V3();

export class Player {
  constructor() {
    this.model = makeHero();
    G.scene.add(this.model.group);
    this.pos = V3(); this.vel = V3();
    this.reset(V3(0, 0, 20), 0);
  }
  reset(pos, yaw = 0) {
    this.pos.copy(pos); this.vel.set(0, 0, 0);
    this.yaw = yaw; this.mode = 'air'; this.onGround = false;
    this.hp = this.maxHp = 100; this.web = this.maxWeb = 10;
    this.inv = 0; this.lastHit = 99; this.hurtT = 0;
    this.anchor = null; this.ropeLen = 0; this.wall = null; this.wallCD = 0; this.airT = 0; this.swingCD = 0;
    this.attackCD = 0; this.attackBuf = 0; this.combo = 0; this.comboT = 0; this.lunge = null;
    this.dodgeT = 0; this.dodgeCD = 0; this.dodgeDir = V3(); this.senseCD = 0; this.webCD = 0;
    this.punchT = 0; this.punchSide = 0; this.webShotT = 0; this.warn = 0; this.warnFrom = null;
    this.safePos = pos.clone(); this.safeT = 0; this.landRoll = 0;
    setWeb(null);
  }
  get alive() { return this.hp > 0; }
  handPos(out = V3()) {
    this.model.armR.knee.getWorldPosition(out);
    return out;
  }

  senseAlert(fromPos) {
    if (this.warn <= 0) sfx('warn');
    this.warn = 0.6; this.warnFrom = fromPos.clone();
  }

  takeDamage(amount, fromPos, knock = 6) {
    if (!this.alive || this.inv > 0 || G.mode !== 'play') return false;
    if (this.dodgeT > 0) { this.perfectDodge = 0.8; return false; }
    amount *= diff().dmgTaken;
    this.hp -= amount; G.stats.damage += amount;
    this.inv = 0.7; this.lastHit = 0; this.hurtT = 0.35;
    if (fromPos) {
      _d.subVectors(this.pos, fromPos); _d.y = 0; _d.normalize();
      this.vel.x = _d.x * knock; this.vel.z = _d.z * knock; this.vel.y = Math.max(this.vel.y, knock * 0.6);
    }
    if (this.mode === 'swing') this.endSwing(false);
    if (this.mode === 'wall') this.mode = 'air';
    CAM.shake = Math.min(1.2, CAM.shake + 0.5);
    sfx('hurt');
    burst(_t.copy(this.pos).setY(this.pos.y + 1.2), 0xff4455, 8, 6);
    if (this.hp <= 0) { this.hp = 0; G.onPlayerDown && G.onPlayerDown(); }
    return true;
  }

  // ---- main update ----
  update(dt) {
    const P = this.pos, V = this.vel;
    camForward(_f); camRight(_r);
    const inDir = V3().addScaledVector(_r, I.mx).addScaledVector(_f, I.my);
    const inMag = Math.min(1, inDir.length());
    if (inMag > 0.01) inDir.normalize();
    G.indoor = isIndoor(P);

    // timers
    for (const k of ['inv', 'wallCD', 'swingCD', 'attackCD', 'comboT', 'dodgeCD', 'senseCD', 'webCD', 'punchT', 'webShotT', 'warn', 'hurtT', 'landRoll', 'perfectDodge'])
      if (this[k] > 0) this[k] -= dt;
    this.lastHit += dt;
    if (this.lastHit > 4 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + 7 * diff().regen * dt);
    this.web = Math.min(this.maxWeb, this.web + 1.3 * dt);

    // actions available in most modes
    if (I.pressed.dodge && this.dodgeCD <= 0 && this.mode !== 'wall') this.startDodge(inMag > 0.1 ? inDir : _d.copy(_f).negate());
    if (I.pressed.sense && this.senseCD <= 0) this.sensePulse();
    if (I.pressed.attack) this.attackBuf = 0.25;
    if (this.attackBuf > 0) { this.attackBuf -= dt; if (this.attackCD <= 0 && this.mode !== 'wall' && !this.lunge) { this.attackBuf = 0; this.startAttack(); } }
    if (I.pressed.web && this.webCD <= 0 && this.web >= 1) this.shootWeb();

    if (this.dodgeT > 0) {
      this.dodgeT -= dt;
      V.x = this.dodgeDir.x * 24; V.z = this.dodgeDir.z * 24;
      V.y -= GRAV * dt;
    } else if (this.lunge) {
      this.updateLunge(dt);
    } else if (this.mode === 'ground') this.groundMove(dt, inDir, inMag);
    else if (this.mode === 'air') this.airMove(dt, inDir, inMag);
    else if (this.mode === 'swing') this.swingMove(dt, inDir, inMag);
    else if (this.mode === 'wall') this.wallMove(dt);

    if (this.mode !== 'wall') this.integrate(dt, inDir, inMag);

    // falling in the harbor or out of the world
    if (P.y < -3) {
      this.takeDamage(10, null);
      this.pos.copy(this.safePos); this.vel.set(0, 0, 0); this.mode = 'air';
      this.inv = 1;
    }
    if (this.onGround && P.y >= 0 && P.z < QUAY_Z - 2) { this.safeT += dt; if (this.safeT > 0.5) { this.safePos.copy(P); this.safeT = 0; } }
    P.x = clamp(P.x, -1000, 1000); P.z = clamp(P.z, -1000, 1000);

    this.animate(dt, inMag);
  }

  integrate(dt, inDir, inMag) {
    const P = this.pos, V = this.vel;
    const sp = V.length() * dt;
    const n = Math.min(10, Math.max(1, Math.ceil(sp / 0.35)));
    const h = dt / n;
    let hitWall = null;
    for (let i = 0; i < n; i++) {
      const prevY = P.y;
      P.addScaledVector(V, h);
      if (this.mode === 'swing') this.applyRope();
      const sup = supportHeight(P.x, P.z, prevY);
      if (P.y <= sup) {
        P.y = sup;
        if (V.y <= 0) {
          if (this.mode !== 'ground') this.land();
          V.y = 0;
        }
      }
      const w = pushOut(P, RADIUS, HEIGHT);
      if (w) {
        hitWall = w;
        const vn = V.x * w.nx + V.z * w.nz;
        if (vn < 0) { V.x -= w.nx * vn; V.z -= w.nz * vn; }
      }
    }
    // ground check
    if (this.mode === 'ground') {
      const sup = supportHeight(P.x, P.z, P.y + 0.05);
      if (P.y - sup > 0.4) { this.mode = 'air'; this.airT = 0; }
      else P.y = sup;
    }
    this.onGround = this.mode === 'ground';
    // wall attach
    if (hitWall && hitWall.b.climb && this.wallCD <= 0 && this.mode !== 'wall' && this.dodgeT <= 0) {
      const into = -(inDir.x * hitWall.nx + inDir.z * hitWall.nz) * inMag;
      const vInto = this.mode === 'swing';
      if (into > 0.35 || vInto) {
        if (P.y < hitWall.b.maxY - 1.2) this.startWall(hitWall);
      }
    }
  }

  land() {
    const fall = -this.vel.y;
    if (this.mode === 'swing') this.endSwing(false);
    this.mode = 'ground'; this.airT = 0;
    if (fall > 18) { this.landRoll = 0.4; sfx('land'); burst(this.pos.clone().setY(this.pos.y + 0.2), 0xaab4c8, 6, 4, 0.4); }
  }

  groundMove(dt, inDir, inMag) {
    const V = this.vel;
    const sprint = I.held.swing && inMag > 0.2;
    const speed = (sprint ? 21 : 11) * inMag;
    const k = 1 - Math.exp(-(inMag > 0.05 ? 10 : 14) * dt);
    V.x += (inDir.x * speed - V.x) * k; V.z += (inDir.z * speed - V.z) * k;
    V.y = 0;
    if (inMag > 0.05) this.yaw = angleLerp(this.yaw, Math.atan2(-inDir.x, -inDir.z), 1 - Math.exp(-14 * dt));
    if (I.pressed.jump) { V.y = 13; this.mode = 'air'; this.airT = 0; sfx('jump'); }
  }

  airMove(dt, inDir, inMag) {
    const V = this.vel;
    this.airT += dt;
    V.y -= GRAV * dt;
    V.x += inDir.x * 16 * inMag * dt; V.z += inDir.z * 16 * inMag * dt;
    const hs = Math.hypot(V.x, V.z);
    const lim = Math.max(12, hs - 4 * dt);
    if (hs > lim) { V.x *= lim / hs; V.z *= lim / hs; }
    if (hs > 2) this.yaw = angleLerp(this.yaw, Math.atan2(-V.x, -V.z), 1 - Math.exp(-6 * dt));
    V.y = Math.max(V.y, -55);
    const wantSwing = I.pressed.swing || I.pressed.jump && this.airT > 0.15 || (I.held.swing && this.airT > 0.25 && this.swingCD <= 0);
    if (wantSwing && !G.indoor && !G.flags.noSwing) this.startSwing();
  }

  startSwing() {
    const dir = camForward(V3());
    const hv = V3(this.vel.x, 0, this.vel.z);
    if (hv.length() > 5) dir.multiplyScalar(0.6).addScaledVector(hv.normalize(), 0.4).normalize();
    const a = findAnchor(this.pos, dir);
    if (!a) return;
    this.anchor = a; this.ropeLen = this.pos.distanceTo(a);
    // keep the bottom of the arc above the street: reel in toward a safe length
    const floor = supportHeight(this.pos.x, this.pos.z, this.pos.y + 0.1);
    this.ropeTarget = Math.max(8, Math.min(this.ropeLen, a.y - Math.max(floor, 0) - 3.5));
    if (this.pos.y - floor < 3 && this.vel.y < 8) this.vel.y = 8;
    this.mode = 'swing'; this.swingT = 0;
    sfx('web');
  }
  endSwing(boost = true) {
    if (this.mode !== 'swing') return;
    this.mode = 'air'; this.airT = 0.3; this.swingCD = 0.15;
    if (boost) {
      const hv = V3(this.vel.x, 0, this.vel.z);
      if (hv.length() > 1) { hv.normalize(); this.vel.addScaledVector(hv, 5); }
      if (this.vel.y > -6) this.vel.y += 9;
      sfx('swing');
    }
    this.anchor = null; setWeb(null);
  }
  swingMove(dt, inDir, inMag) {
    const V = this.vel, P = this.pos;
    this.swingT += dt;
    V.y -= GRAV * dt;
    // steer: input accelerates along the swing plane
    V.x += inDir.x * 15 * inMag * dt; V.z += inDir.z * 15 * inMag * dt;
    // gentle pull forward along camera direction keeps momentum through the arc
    V.addScaledVector(camForward(_t), 6 * dt);
    // pump: swings gain a little speed along the arc so chains build momentum
    const sp0 = V.length(); if (sp0 > 1 && sp0 < 45) V.addScaledVector(V, 9 * dt / sp0);
    const sp = V.length(); if (sp > 62) V.multiplyScalar(62 / sp);
    if (this.ropeLen > this.ropeTarget) this.ropeLen = Math.max(this.ropeTarget, this.ropeLen - 22 * dt);
    else this.ropeLen = Math.max(8, this.ropeLen - 2 * dt);
    this.yaw = angleLerp(this.yaw, Math.atan2(-V.x, -V.z), 1 - Math.exp(-8 * dt));
    const ground = supportHeight(P.x, P.z, P.y);
    if (!I.held.swing && !I.held.jump) this.endSwing(true);
    else if (P.y - ground < 1.0 && V.y < 0) { this.endSwing(false); }
    else if (P.y > this.anchor.y - 1.5) this.endSwing(true);
    else if (this.swingT > 6) this.endSwing(true);
    if (this.mode === 'swing') setWeb(this.handPos(_t), this.anchor);
  }
  applyRope() {
    const P = this.pos, V = this.vel;
    _d.subVectors(P, this.anchor);
    const L = _d.length();
    if (L > this.ropeLen) {
      _d.multiplyScalar(1 / L);
      P.copy(this.anchor).addScaledVector(_d, this.ropeLen);
      const vr = V.dot(_d);
      if (vr > 0) V.addScaledVector(_d, -vr);
    }
  }

  startWall(w) {
    if (this.mode === 'swing') { this.anchor = null; setWeb(null); }
    this.mode = 'wall'; this.wall = w; this.vel.set(0, 0, 0);
    this.yaw = Math.atan2(w.nx, w.nz);
  }
  wallMove(dt) {
    const P = this.pos, w = this.wall, b = w.b;
    const climb = I.held.swing ? 17 : 11; // hold sprint to wall-run
    const rx = w.nz, rz = -w.nx; // screen-right along the wall when facing it
    // map input: forward = up; left/right relative to the wall
    const camSide = (_r.x * rx + _r.z * rz) >= 0 ? 1 : -1;
    const up = I.my * climb, side = I.mx * climb * 0.8 * camSide;
    P.y += up * dt;
    P.x += rx * side * dt; P.z += rz * side * dt;
    this.climbSpeed = Math.hypot(up, side);
    // stick to the wall
    P.x -= w.nx * 0.1; P.z -= w.nz * 0.1;
    const hit = pushOut(P, RADIUS, HEIGHT);
    const sup = supportHeight(P.x, P.z, P.y + 0.05);
    if (P.y <= sup) { P.y = sup; if (I.my < -0.2) { this.mode = 'ground'; this.wallCD = 0.5; return; } }
    if (P.y + 0.2 >= b.maxY) { // vault onto the roof
      P.y = b.maxY + 0.05; P.x -= w.nx * 1.2; P.z -= w.nz * 1.2;
      this.vel.set(-w.nx * 3, 4, -w.nz * 3); this.mode = 'air'; this.wallCD = 0.4; sfx('jump');
      return;
    }
    if (!hit || hit.b !== b && (hit.nx !== w.nx || hit.nz !== w.nz)) {
      if (hit && hit.b.climb) { this.wall = hit; this.yaw = Math.atan2(hit.nx, hit.nz); }
      else { this.mode = 'air'; this.wallCD = 0.3; this.vel.set(0, 0, 0); return; }
    }
    if (I.pressed.jump) {
      this.mode = 'air'; this.wallCD = 0.35; this.airT = 0;
      this.vel.set(w.nx * 11, 11, w.nz * 11);
      this.yaw = Math.atan2(-w.nx, -w.nz); sfx('jump');
    } else if (I.pressed.swing && !G.indoor) {
      this.mode = 'air'; this.wallCD = 0.4; this.vel.set(w.nx * 8, 6, w.nz * 8); this.startSwing();
    }
  }

  startDodge(dir) {
    if (this.mode === 'swing') this.endSwing(false);
    this.dodgeDir.set(dir.x, 0, dir.z).normalize();
    this.dodgeT = 0.28; this.dodgeCD = 0.55; this.inv = Math.max(this.inv, 0.32);
    if (this.mode === 'ground') this.vel.y = 0;
    sfx('dodge');
  }

  sensePulse() {
    G.senseActive = 6; this.senseCD = 7;
    shockwave(this.pos, 40, 0.9, 0xffb020);
    sfx('sense');
  }

  // ---- combat ----
  pickTarget(range, cone) {
    const look = camForward(V3());
    let best = null, bestScore = Infinity;
    for (const e of G.enemies) {
      if (!e.targetable) continue;
      const d = hdist(e.pos, this.pos);
      if (d > range + (e.radius || 0)) continue;
      if (Math.abs(e.pos.y - this.pos.y) > 4 + (e.height || 0)) continue;
      _d.subVectors(e.pos, this.pos).setY(0).normalize();
      const dot = _d.dot(look);
      if (d > 2.5 && dot < cone) continue;
      const score = d - dot * 3;
      if (score < bestScore) { bestScore = score; best = e; }
    }
    return best;
  }
  startAttack() {
    const t = this.pickTarget(10, 0.35);
    if (this.comboT <= 0) this.combo = 0;
    if (t) {
      const reach = 2.0 + (t.radius || 0);
      if (hdist(t.pos, this.pos) > reach) { this.lunge = { t, time: 0.35, reach }; return; }
      this.hit(t);
    } else {
      this.punchT = 0.25; this.punchSide = this.combo % 2; this.combo = (this.combo + 1) % 3; this.comboT = 0.6;
      this.attackCD = 0.25; sfx('whiff');
    }
  }
  updateLunge(dt) {
    const L = this.lunge; L.time -= dt;
    if (!L.t.targetable || L.time <= 0) { this.lunge = null; return; }
    _d.subVectors(L.t.pos, this.pos); _d.y = 0;
    const d = _d.length(); _d.normalize();
    this.yaw = Math.atan2(-_d.x, -_d.z);
    this.vel.x = _d.x * 26; this.vel.z = _d.z * 26;
    if (this.mode === 'ground') this.vel.y = 0;
    else { this.vel.y = (L.t.pos.y + 0.2 - this.pos.y) * 6; }
    if (d < L.reach) { this.lunge = null; this.vel.multiplyScalar(0.2); this.hit(L.t); }
  }
  hit(t) {
    _d.subVectors(t.pos, this.pos); _d.y = 0; _d.normalize();
    this.yaw = Math.atan2(-_d.x, -_d.z);
    const fin = this.combo === 2;
    const dmg = fin ? 2 : 1;
    t.hit(dmg, _d.clone(), fin ? 'finisher' : 'punch');
    this.punchT = 0.25; this.punchSide = this.combo % 2;
    this.combo = (this.combo + 1) % 3; this.comboT = 0.7;
    this.attackCD = fin ? 0.42 : 0.24;
    sfx('punch'); CAM.shake = Math.min(1, CAM.shake + (fin ? 0.35 : 0.12));
    burst(_t.copy(t.pos).setY(t.pos.y + (t.height || 1.8) * 0.6).addScaledVector(_d, -0.4), 0xfff1c0, fin ? 12 : 6, 7, 0.35);
  }
  shootWeb() {
    this.web -= 1; this.webCD = 0.28; this.webShotT = 0.2;
    const t = this.pickTarget(40, 0.82);
    const from = this.handPos(V3());
    let dir;
    if (t) { dir = V3(t.pos.x, t.pos.y + (t.height || 1.8) * 0.55, t.pos.z).sub(from).normalize(); this.yaw = Math.atan2(-dir.x, -dir.z); }
    else { dir = camLookDir(V3()); if (dir.y < -0.2) dir.y = -0.2; dir.normalize(); }
    this.webDir = dir.clone();
    spawnProjectile({ kind: 'web', owner: 'player', pos: from, vel: dir.multiplyScalar(70), radius: 0.5, life: 0.8, homing: t });
    sfx('web');
  }

  animate(dt, inMag) {
    const m = this.model;
    m.group.position.copy(this.pos);
    m.group.rotation.y = this.yaw;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    let state = 'idle';
    if (this.hurtT > 0) state = 'hurt';
    else if (this.dodgeT > 0 || this.landRoll > 0) state = 'dodge';
    else if (this.mode === 'swing') state = 'swing';
    else if (this.mode === 'wall') state = 'climb';
    else if (this.mode === 'air') state = 'air';
    else if (hs > 0.8) state = 'run';
    const tilt = this.mode === 'swing' ? clamp(-this.vel.y * 0.02, -0.6, 0.6) : 0;
    poseHumanoid(m, { state, speed: state === 'climb' ? (this.climbSpeed || 0) : hs, t: this.dodgeT > 0 ? 0.28 - this.dodgeT : 0.4 - this.landRoll, punch: this.punchT > 0 ? 1 - this.punchT / 0.25 : 0, side: this.punchSide, webShot: this.webShotT, tilt, aim: this.mode === 'swing' ? this.anchor : null, aimDir: this.webDir }, dt);
    if (state === 'climb' && !m.rigged) m.root.rotation.x = -0.15;
    // flicker while invulnerable after a hit
    m.group.visible = !(this.inv > 0 && this.hurtT <= 0 && this.dodgeT <= 0 && Math.floor(G.time * 20) % 2 === 0 && this.inv < 0.65);
  }
}
