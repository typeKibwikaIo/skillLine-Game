// Enemies, bosses, NPCs and projectiles.
import * as THREE from 'three';
import { G, V3, diff, hdist, angleLerp, clamp } from './state.js';
import { supportHeight, pushOut, pointInside, PYLONS } from './world.js';
import { makeThug, makeMantis, makeBulwark, makeCivilian, makeWarden, makeScientist, makeDirector, makePolice, makeTheo, makePerson, poseHumanoid, flash } from './models.js';
import { burst, telegraph, killTelegraph, shockwave } from './fx.js';
import { sfx } from './audio.js';
import { CAM } from './camera.js';

const _d = V3(), _t = V3();
let bangMat, barBg, barFg, cocoonGeo, cocoonMat;
function shared() {
  if (bangMat) return;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#ff3344'; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.fillText('!', 32, 54);
  bangMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false });
  barBg = new THREE.SpriteMaterial({ color: 0x111111, depthTest: false });
  barFg = new THREE.SpriteMaterial({ color: 0xff4455, depthTest: false });
  cocoonGeo = new THREE.CapsuleGeometry(0.42, 1.0, 4, 10);
  cocoonMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.9, transparent: true, opacity: 0.85 });
}

export function alertNear(pos, r) {
  for (const e of G.enemies) if (e.becomeAware && !e.aware && e.targetable && e.pos.distanceTo(pos) < r) e.becomeAware();
}
function attackers() { let n = 0; for (const e of G.enemies) if (e.state === 'windup' || e.state === 'attack') n++; return n; }

// ---------------- grunt enemies ----------------
const BASE = {
  thug:   { hp: 3, speed: 6.5, range: 1.9, dmg: 10, windup: 0.65, knock: 7 },
  gunner: { hp: 2, speed: 5, range: 24, dmg: 8, windup: 0.85, knock: 5 },
  brute:  { hp: 6, speed: 4.6, range: 2.6, dmg: 18, windup: 1.0, knock: 12 },
  warden: { hp: 16, speed: 7.2, range: 2.2, dmg: 12, windup: 0.6, knock: 10 },
};
export class Enemy {
  constructor(kind, pos, opts = {}) {
    shared();
    this.kind = kind; this.b = BASE[kind];
    this.pos = pos.clone(); this.pos.y = supportHeight(pos.x, pos.z, pos.y + 200);
    if (opts.y !== undefined) this.pos.y = opts.y;
    this.vel = V3(); this.yaw = opts.yaw || 0;
    this.maxHp = this.hp = Math.max(1, Math.round(this.b.hp * diff().enemyHp));
    this.aware = !opts.stealth; this.state = opts.stealth ? 'patrol' : 'chase';
    this.patrol = opts.patrol || null; this.pi = 0;
    this.timer = 0; this.cd = 0.8 + Math.random(); this.webT = 0; this.stunT = 0;
    this.radius = kind === 'brute' ? 0.7 : 0.5; this.height = kind === 'brute' ? 2.4 : 1.8;
    this.model = kind === 'warden' ? makeWarden() : makeThug(kind); G.scene.add(this.model.group);
    this.static = !!opts.static;
    if (kind === 'warden') { this.isBoss = true; this.name = 'THE WARDEN'; this.height = 1.95; }
    this.bang = new THREE.Sprite(bangMat); this.bang.scale.set(0.8, 0.8, 1); this.bang.visible = false; G.scene.add(this.bang);
    this.bar = new THREE.Group();
    const bg = new THREE.Sprite(barBg); bg.scale.set(1.2, 0.12, 1);
    this.fg = new THREE.Sprite(barFg); this.fg.center.set(0, 0.5); this.fg.position.x = -0.6; this.fg.scale.set(1.2, 0.09, 1);
    this.bar.add(bg, this.fg); this.bar.visible = false; G.scene.add(this.bar);
    this.cocoon = new THREE.Mesh(cocoonGeo, cocoonMat); this.cocoon.visible = false; G.scene.add(this.cocoon);
    this.koT = 0; this.byWarden = false; this.tele = null;
    this.tag = opts.tag;
  }
  get targetable() { return this.state !== 'ko'; }
  becomeAware() { if (this.aware) return; this.aware = true; this.state = 'alert'; this.timer = 0.45; }
  remove() { G.scene.remove(this.model.group, this.bang, this.bar, this.cocoon); killTelegraph(this.tele); }

  hit(dmg, dir, kind) {
    if (this.state === 'ko') return;
    alertNear(this.pos, 16);
    if (!this.aware && kind !== 'warden' && this.kind !== 'warden') { // stealth takedown
      this.hp = 0; G.stats.takedowns++; G.toast && G.toast(kind === 'web' ? 'Web takedown' : 'Silent takedown');
      this.knockOut(kind === 'web'); return;
    }
    const mult = this.webT > 0 ? 1.5 : 1;
    this.hp -= (kind === 'web' ? 0.5 : dmg) * mult;
    if (kind === 'web') { this.webT = 3.2; this.state = 'webbed'; killTelegraph(this.tele); }
    else {
      const k = kind === 'finisher' ? (this.kind === 'brute' ? 5 : 11) : (this.kind === 'brute' ? 0.5 : 3);
      if (dir) { this.vel.x = dir.x * k; this.vel.z = dir.z * k; }
      if ((this.state === 'windup' && this.kind !== 'brute') || kind === 'finisher') { this.state = 'stunned'; this.stunT = kind === 'finisher' ? 0.9 : 0.45; killTelegraph(this.tele); }
    }
    this.flash = 0.12;
    if (kind === 'warden' && this.hp <= 0) this.byWarden = true;
    if (this.hp <= 0) this.knockOut(this.webT > 0);
  }
  knockOut(webbed) {
    this.state = 'ko'; this.koT = 0; this.bang.visible = false; this.bar.visible = false;
    killTelegraph(this.tele);
    this.cocoon.visible = true; G.stats.kos++;
    sfx('ko'); burst(_t.copy(this.pos).setY(this.pos.y + 0.6), 0xeaf6ff, 10, 5);
    G.onEnemyKO && G.onEnemyKO(this);
    if (this.isBoss) G.onBossDefeated && G.onBossDefeated(this);
  }

  canSee(P) {
    const d = this.pos.distanceTo(P.pos);
    if (d < 3.5) return true;
    if (d > 16) return false;
    _d.subVectors(P.pos, this.pos).setY(0).normalize();
    const f = V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return _d.dot(f) > 0.5;
  }

  update(dt) {
    const P = G.player, m = this.model;
    this.timer -= dt; this.cd -= dt;
    if (this.flash > 0) this.flash -= dt;
    const d = hdist(this.pos, P.pos), dy = P.pos.y - this.pos.y;
    const face = () => { this.yaw = angleLerp(this.yaw, Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z)), 1 - Math.exp(-10 * dt)); };
    let move = 0, moveDir = null, anim = 'idle';
    const slow = this.webT > 0;

    switch (this.state) {
      case 'patrol': {
        if (this.patrol) {
          const tgt = this.patrol[this.pi];
          if (hdist(this.pos, tgt) < 1) this.pi = (this.pi + 1) % this.patrol.length;
          moveDir = _t.subVectors(tgt, this.pos).setY(0).normalize(); move = 2;
          this.yaw = angleLerp(this.yaw, Math.atan2(-moveDir.x, -moveDir.z), 1 - Math.exp(-4 * dt));
          anim = 'walk';
        }
        if (this.canSee(P) && G.mode === 'play') this.becomeAware();
        break;
      }
      case 'alert': face(); if (this.timer <= 0) this.state = 'chase'; break;
      case 'chase': {
        face();
        const reachable = Math.abs(dy) < 2.2;
        if (this.kind === 'gunner') {
          if (d < 9) { moveDir = _t.subVectors(this.pos, P.pos).setY(0).normalize(); move = this.b.speed; anim = 'run'; }
          else if (d > 20) { moveDir = _t.subVectors(P.pos, this.pos).setY(0).normalize(); move = this.b.speed; anim = 'run'; }
          if (this.cd <= 0 && d < 30 && attackers() < (G.settings.difficulty === 'easy' ? 1 : 2)) this.startWindup();
        } else if (reachable) {
          if (d > this.b.range) { moveDir = _t.subVectors(P.pos, this.pos).setY(0).normalize(); move = this.b.speed; anim = 'run'; }
          else if (this.cd <= 0 && attackers() < (G.settings.difficulty === 'easy' ? 1 : 2)) this.startWindup();
        }
        break;
      }
      case 'windup': {
        face(); anim = this.kind === 'gunner' ? 'aim' : 'windup';
        if (this.timer <= 0) this.attack();
        break;
      }
      case 'recover': anim = 'idle'; if (this.timer <= 0) this.state = 'chase'; break;
      case 'stunned': anim = 'stunned'; this.stunT -= dt; if (this.stunT <= 0) { this.state = 'chase'; this.cd = Math.max(this.cd, 0.6); } break;
      case 'webbed': anim = 'webbed'; break;
      case 'ko': this.koT += dt; anim = 'ko'; break;
    }
    if (this.webT > 0) { this.webT -= dt; if (this.webT <= 0 && this.state === 'webbed') { this.state = 'chase'; this.cd = 0.8; } }

    // movement + collisions
    if (this.state !== 'ko') {
      if (this.static) moveDir = null;
      if (moveDir && !slow) { this.vel.x += (moveDir.x * move - this.vel.x) * Math.min(1, 8 * dt); this.vel.z += (moveDir.z * move - this.vel.z) * Math.min(1, 8 * dt); }
      else { this.vel.x *= Math.exp(-6 * dt); this.vel.z *= Math.exp(-6 * dt); }
      const ox = this.pos.x, oz = this.pos.z;
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      for (const o of G.enemies) {
        if (o === this || o.state === 'ko' || o.big) continue;
        const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = Math.hypot(dx, dz), min = this.radius + (o.radius || 0.5);
        if (dd < min && dd > 0.001) { this.pos.x += dx / dd * (min - dd) * 0.5; this.pos.z += dz / dd * (min - dd) * 0.5; }
      }
      pushOut(this.pos, this.radius, this.height);
      const sup = supportHeight(this.pos.x, this.pos.z, this.pos.y + 0.6);
      if (Math.abs(sup - this.pos.y) > 1.0) { this.pos.x = ox; this.pos.z = oz; this.vel.x = this.vel.z = 0; } // don't walk off ledges
      else this.pos.y = sup;
    }

    // visuals
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    poseHumanoid(m, { state: anim, speed: Math.hypot(this.vel.x, this.vel.z), t: G.time, punch: this.punchT > 0 ? 1 - this.punchT / 0.2 : 0, side: 1 }, dt);
    if (this.punchT > 0) this.punchT -= dt;
    const glow = this.flash > 0 ? 0xffffff : this.state === 'windup' && Math.floor(G.time * 12) % 2 ? 0xff2233 : G.senseActive > 0 ? 0xffa020 : 0x000000;
    flash(m, glow, glow === 0xffffff ? 0.6 : 0.3);
    this.bang.visible = this.state === 'windup' || this.state === 'alert';
    this.bang.position.set(this.pos.x, this.pos.y + this.height + 0.6, this.pos.z);
    this.bar.visible = this.state !== 'ko' && this.hp < this.maxHp;
    this.bar.position.set(this.pos.x, this.pos.y + this.height + 0.25, this.pos.z);
    this.fg.scale.x = 1.2 * Math.max(0, this.hp / this.maxHp);
    this.cocoon.visible = this.state === 'ko' || this.state === 'webbed';
    if (this.cocoon.visible) {
      if (this.state === 'ko') { this.cocoon.position.set(this.pos.x, this.pos.y + 0.45, this.pos.z); this.cocoon.rotation.set(Math.PI / 2, this.yaw, 0, 'YXZ'); }
      else { this.cocoon.position.set(this.pos.x, this.pos.y + 0.9, this.pos.z); this.cocoon.rotation.set(0, 0, 0); }
      this.cocoon.scale.setScalar(this.kind === 'brute' ? 1.3 : 1);
    }
  }
  startWindup() {
    this.state = 'windup'; this.timer = this.b.windup * diff().windup;
    if (this.kind !== 'gunner') this.tele = telegraph(this.pos, this.b.range + 0.4, this.timer, 0xff3344);
    if (hdist(this.pos, G.player.pos) < 26) G.player.senseAlert(this.pos);
  }
  attack() {
    const P = G.player;
    this.cd = 1.0 + Math.random() * 1.0;
    this.state = 'recover'; this.timer = 0.5;
    if (this.kind === 'gunner') {
      const from = V3(this.pos.x, this.pos.y + 1.4, this.pos.z);
      const to = V3(P.pos.x, P.pos.y + 1.0, P.pos.z).addScaledVector(P.vel, 0.25);
      spawnProjectile({ kind: 'bolt', owner: 'enemy', pos: from, vel: to.sub(from).normalize().multiplyScalar(26), radius: 0.35, dmg: this.b.dmg, life: 2.5 });
      sfx('shot');
    } else {
      this.punchT = 0.2;
      const d = hdist(this.pos, P.pos);
      if (d < this.b.range + 0.7 && Math.abs(P.pos.y - this.pos.y) < 2) P.takeDamage(this.b.dmg, this.pos, this.b.knock);
      else sfx('whiff');
    }
  }
}

// ---------------- Mantis mini-boss ----------------
export class Mantis {
  constructor(pos) {
    this.kind = 'mantis'; this.isBoss = true; this.name = 'MANTIS';
    this.pos = pos.clone(); this.vel = V3(); this.yaw = 0;
    this.maxHp = this.hp = Math.round(36 * diff().enemyHp);
    this.radius = 0.9; this.height = 2.8;
    this.model = makeMantis(); G.scene.add(this.model.group);
    this.state = 'idle'; this.timer = 1.2; this.slowT = 0; this.phase2 = false; this.hits = 0;
    this.leap = null; this.tele = null; this.cutCD = 4;
  }
  get targetable() { return this.state !== 'ko'; }
  remove() { G.scene.remove(this.model.group); killTelegraph(this.tele); }
  hit(dmg, dir, kind) {
    if (this.state === 'ko' || this.state === 'leap') return;
    if (kind === 'web') { this.slowT = 1.4; dmg = 0.5; }
    const vuln = this.state === 'landStun';
    this.hp -= dmg * (vuln ? 1.6 : 1);
    this.flash = 0.1;
    if (kind === 'finisher' && (this.state === 'idle' || this.state === 'approach')) { this.state = 'idle'; this.timer = 0.5; }
    if (!this.phase2 && this.hp < this.maxHp * 0.5) {
      this.phase2 = true; sfx('roar'); G.toast && G.toast('Mantis calls in backup!');
      const P = this.pos;
      G.enemies.push(new Enemy('thug', V3(P.x + 12, 0, P.z + 8)), new Enemy('thug', V3(P.x - 12, 0, P.z - 8)));
    }
    if (this.hp <= 0) { this.hp = 0; this.state = 'ko'; killTelegraph(this.tele); sfx('ko'); G.onBossDefeated && G.onBossDefeated(this); }
  }
  update(dt) {
    const P = G.player, m = this.model;
    const w = diff().windup * (this.slowT > 0 ? 1.3 : 1) * (this.phase2 ? 0.85 : 1);
    if (this.slowT > 0) this.slowT -= dt;
    if (this.flash > 0) this.flash -= dt;
    this.timer -= dt;
    const d = hdist(this.pos, P.pos);
    const face = (k = 10) => { this.yaw = angleLerp(this.yaw, Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z)), 1 - Math.exp(-k * dt)); };
    let anim = 'idle', move = 0;
    // Mantis studied Silkline: he cuts web lines mid-swing
    this.cutCD -= dt;
    if (this.cutCD <= 0 && P.mode === 'swing' && d < 38 && this.state !== 'ko' && this.state !== 'leap') {
      this.cutCD = this.phase2 ? 4 : 6.5;
      burst(P.anchor.clone(), 0x55ffe0, 10, 6); sfx('whiff');
      P.endSwing(false); G.toast && G.toast('Mantis cut your line — change it up!');
    }
    switch (this.state) {
      case 'idle': face(); if (this.timer <= 0) this.choose(d); break;
      case 'approach': face(); anim = 'run'; move = (this.phase2 ? 11 : 8.5) * (this.slowT > 0 ? 0.4 : 1);
        if (d < 3.2) this.begin('slashWind', 0.7 * w); else if (this.timer <= 0) this.choose(d); break;
      case 'slashWind': face(4); anim = 'windup'; if (this.timer <= 0) { this.begin('slash', 0.5); this.slashN = 0; } break;
      case 'slash': {
        anim = 'idle'; this.punchT = 0.25;
        const t = 0.5 - this.timer;
        if ((this.slashN === 0 && t > 0.02) || (this.slashN === 1 && t > 0.27)) {
          this.slashN++;
          _d.subVectors(P.pos, this.pos).setY(0); const dd = _d.length(); _d.normalize();
          const f = V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          if (dd < 4 && _d.dot(f) > 0.1 && Math.abs(P.pos.y - this.pos.y) < 2.5) P.takeDamage(14, this.pos, 9); else sfx('whiff');
          this.vel.addScaledVector(f, 6);
        }
        if (this.timer <= 0) this.begin('idle', this.phase2 ? 0.5 : 0.9);
        break;
      }
      case 'leapWind': anim = 'stunned'; face(); if (this.timer <= 0) this.startLeap(); break;
      case 'leap': {
        const L = this.leap; L.t += dt; const k = Math.min(1, L.t / L.dur);
        this.pos.lerpVectors(L.from, L.to, k); this.pos.y = L.from.y + Math.sin(k * Math.PI) * 9;
        anim = 'air';
        if (k >= 1) {
          this.pos.y = L.to.y; shockwave(this.pos, 5, 0.5, 0x55ffe0); sfx('slam'); CAM.shake = 0.8;
          if (hdist(P.pos, this.pos) < 4.6 && P.pos.y - this.pos.y < 1.5) P.takeDamage(20, this.pos, 12);
          this.begin('landStun', 1.7); G.toast && G.toast('Mantis is exposed — strike!');
        }
        break;
      }
      case 'landStun': anim = 'stunned'; if (this.timer <= 0) this.begin('idle', 0.4); break;
      case 'spitWind': face(); anim = 'aim'; if (this.timer <= 0) { this.spit(); this.begin('idle', 0.9); } break;
      case 'ko': anim = 'ko'; break;
    }
    if (move) { const f = V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); this.vel.x = f.x * move; this.vel.z = f.z * move; }
    else { this.vel.x *= Math.exp(-5 * dt); this.vel.z *= Math.exp(-5 * dt); }
    if (this.state !== 'leap') {
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      pushOut(this.pos, this.radius, this.height);
      this.pos.y = supportHeight(this.pos.x, this.pos.z, this.pos.y + 0.6);
    }
    if (this.punchT > 0) this.punchT -= dt;
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    poseHumanoid(m, { state: anim, speed: Math.hypot(this.vel.x, this.vel.z), t: G.time, punch: this.punchT > 0 ? 1 - this.punchT / 0.25 : 0, side: (this.slashN || 0) % 2 }, dt);
    const glow = this.flash > 0 ? 0xffffff : (this.state.endsWith('Wind') && Math.floor(G.time * 12) % 2) ? 0xff2233 : this.state === 'landStun' ? 0x55ffe0 : 0;
    flash(m, glow, glow === 0xffffff ? 0.5 : 0.3);
  }
  begin(s, t) { this.state = s; this.timer = t; if (s.endsWith('Wind') && hdist(this.pos, G.player.pos) < 30) G.player.senseAlert(this.pos); }
  choose(d) {
    const r = Math.random();
    if (d < 4.5) return this.begin('slashWind', 0.7 * diff().windup);
    if (r < 0.4) return this.begin('approach', 2.5);
    if (r < 0.72) {
      this.begin('leapWind', 0.55 * diff().windup);
      const P = G.player.pos;
      this.leapTarget = V3(P.x, supportHeight(P.x, P.z, P.y + 0.5), P.z);
      this.tele = telegraph(this.leapTarget, 4.6, 0.55 * diff().windup + 1.0, 0x55ffe0);
      return;
    }
    this.begin('spitWind', 0.6 * diff().windup);
  }
  startLeap() {
    this.state = 'leap';
    this.leap = { from: this.pos.clone(), to: this.leapTarget.clone(), t: 0, dur: 1.0 };
    sfx('jump');
  }
  spit() {
    const from = V3(this.pos.x, this.pos.y + 2.4, this.pos.z);
    const P = G.player;
    const base = V3(P.pos.x, P.pos.y + 1, P.pos.z).sub(from);
    const n = this.phase2 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * 0.2;
      const v = base.clone().applyAxisAngle(V3(0, 1, 0), a).normalize().multiplyScalar(24); v.y += 3;
      spawnProjectile({ kind: 'acid', owner: 'enemy', pos: from.clone(), vel: v, radius: 0.45, dmg: 10, gravity: 8, life: 3 });
    }
    sfx('shot');
  }
}

// ---------------- Bulwark final boss ----------------
export class Bulwark {
  constructor(pos) {
    this.kind = 'bulwark'; this.isBoss = true; this.big = true; this.name = 'THE BULWARK';
    this.pos = pos.clone(); this.vel = V3(); this.yaw = 0;
    this.radius = 3.0; this.height = 9;
    this.model = makeBulwark(); G.scene.add(this.model.group);
    this.state = 'dormant'; this.timer = 0; this.phase = 1;
    this.tethers = 0; this.coreHits = 0; this.coreMax = 6; this.hp = 1; this.maxHp = 1;
    this.pending = []; this.wave = null; this.tele = null; this.shrugT = 0;
    this.model.group.scale.setScalar(0.01); this.model.group.position.copy(this.pos);
  }
  get targetable() { return this.state === 'bound'; }
  remove() { G.scene.remove(this.model.group); killTelegraph(this.tele); }
  hit(dmg, dir, kind) {
    if (this.state === 'bound' && kind !== 'web') {
      // resonance timing: only strikes in the teal window stabilise the core; orange kicks back
      if (!this.coreSafe()) { G.player.takeDamage(7, this.pos, 8); G.toast && G.toast('Wrong moment — wait for the core to turn teal'); return; }
      this.coreHits++; this.flash = 0.15; sfx('slam'); CAM.shake = 0.6;
      burst(this.model.core.getWorldPosition(V3()), 0xff8a3a, 16, 10);
      if (this.coreHits >= this.coreMax) { this.state = 'dying'; this.timer = 2; G.onBossDefeated && G.onBossDefeated(this); }
      return;
    }
    if (this.shrugT <= 0) { G.toast && G.toast(kind === 'web' ? 'The webbing just snaps — find another way' : 'It shrugs off the hit — survive and outsmart it'); this.shrugT = 4; }
  }
  awaken() { this.state = 'idle'; this.timer = 1.5; this.model.group.scale.setScalar(1); }
  speedMul() { return 1 - this.tethers * 0.15; }
  update(dt) {
    const P = G.player, m = this.model;
    if (this.shrugT > 0) this.shrugT -= dt;
    if (this.flash > 0) this.flash -= dt;
    this.timer -= dt;
    const d = hdist(this.pos, P.pos);
    const face = (k = 3) => { this.yaw = angleLerp(this.yaw, Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z)), 1 - Math.exp(-k * dt * this.speedMul())); };
    const W = diff().windup;
    let pose = { aL: 0.1, aR: 0.1, lean: 0, walk: 0 };
    const gap = this.phase === 2 ? 1.6 : 1.0;
    switch (this.state) {
      case 'dormant': case 'forming': break;
      case 'idle': face(); if (this.timer <= 0) this.choose(d); break;
      case 'walk': face(); pose.walk = 1;
        this.vel.x = -Math.sin(this.yaw) * 5 * this.speedMul(); this.vel.z = -Math.cos(this.yaw) * 5 * this.speedMul();
        if (d < 8 || this.timer <= 0) this.choose(d); break;
      case 'punchWind': face(2); pose.aR = -2.8; pose.lean = 0.15; if (this.timer <= 0) this.doPunch(); break;
      case 'punchRec': pose.aR = -1.2; pose.lean = -0.3; if (this.timer <= 0) this.set('idle', gap); break;
      case 'chargeWind': face(6); pose.lean = -0.45; pose.aL = pose.aR = 0.6; if (this.timer <= 0) this.startCharge(); break;
      case 'charge': {
        pose.lean = -0.5; pose.walk = 2.5;
        const sp = 30 * this.speedMul();
        this.vel.set(this.chargeDir.x * sp, 0, this.chargeDir.z * sp);
        if (hdist(P.pos, this.pos) < this.radius + 1.2 && P.pos.y - this.pos.y < 6) P.takeDamage(26, this.pos, 18);
        if (this.timer <= 0) this.set('idle', gap);
        break;
      }
      case 'stunned': pose.lean = 0.5; pose.aL = pose.aR = 0.8; if (this.timer <= 0) this.set('idle', 0.6); break;
      case 'slamWind': face(); pose.aL = pose.aR = -3.0; if (this.timer <= 0) this.doSlam(); break;
      case 'slamRec': pose.aL = pose.aR = -0.6; pose.lean = 0.35; if (this.timer <= 0) this.set('idle', gap); break;
      case 'throwWind': face(5); pose.aR = -3.1; if (this.timer <= 0) this.doThrow(); break;
      case 'bound': pose.lean = 0.55; pose.aL = pose.aR = 0.9; break;
      case 'dying': pose.lean = 0.7; this.model.group.scale.setScalar(Math.max(0.01, this.timer / 2)); break;
    }
    // shockwave ring from slams: must be jumped
    if (this.wave) {
      const wv = this.wave; wv.r += 20 * dt;
      const pd = hdist(P.pos, wv.c);
      if (!wv.hit && Math.abs(pd - wv.r) < 1.3 && P.pos.y - supportHeight(P.pos.x, P.pos.z, P.pos.y + 0.1) < 0.8 && P.pos.y < 1.5) { wv.hit = true; P.takeDamage(18, wv.c, 10); }
      if (wv.r > 28) this.wave = null;
    }
    // scheduled hazards (falling debris)
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]; p.t -= dt;
      if (p.t <= 0) { this.pending.splice(i, 1); p.fn(); }
    }
    // movement
    if (this.state !== 'charge' && this.state !== 'walk') { this.vel.x *= Math.exp(-4 * dt); this.vel.z *= Math.exp(-4 * dt); }
    if (this.state !== 'dormant' && this.state !== 'forming') {
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const w = pushOut(this.pos, this.radius, this.height);
      if (w && this.state === 'charge') {
        this.set('stunned', 3.2); this.vel.set(0, 0, 0); CAM.shake = 1.1; sfx('slam');
        shockwave(this.pos, 8, 0.5); G.toast && G.toast('It slammed into the stack — it\'s dazed!');
        G.onBulwarkStun && G.onBulwarkStun();
      }
      this.pos.x = clamp(this.pos.x, -95, 95); this.pos.z = clamp(this.pos.z, 285, 430);
    }
    // pose
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    m.phase += dt * (pose.walk ? 3 * pose.walk : 0);
    const s = Math.sin(m.phase) * (pose.walk ? 0.5 : 0);
    const k = 1 - Math.exp(-8 * dt);
    m.armL.pivot.rotation.x += (pose.aL - s - m.armL.pivot.rotation.x) * k;
    m.armR.pivot.rotation.x += (pose.aR + s - m.armR.pivot.rotation.x) * k;
    m.legL.pivot.rotation.x += (s - m.legL.pivot.rotation.x) * k;
    m.legR.pivot.rotation.x += (-s - m.legR.pivot.rotation.x) * k;
    m.root.rotation.x += (pose.lean - m.root.rotation.x) * k;
    if (m.debris) { m.debris.rotation.y += dt * (this.state === 'bound' ? 0.1 : 0.4); for (const d of m.debris.children) { d.rotation.x += dt * d.userData.spin; d.position.y += Math.sin(G.time * d.userData.spin + d.id) * dt * 0.4; } }
    const pulse = 1 + Math.sin(G.time * (this.state === 'bound' ? 10 : 4)) * 0.12;
    m.core.scale.setScalar(pulse * (this.state === 'bound' ? 1.8 : 1));
    if (m.core.material.emissive) m.core.material.emissive.setHex(this.state === 'bound' ? (this.coreSafe() ? 0x40f0ff : 0xff5a1a) : 0x40e8ff);
    for (const mt of m.mats) { mt.emissive = mt.emissive || new THREE.Color(); mt.emissive.setHex(this.flash > 0 ? 0xff8a3a : (this.state.endsWith('Wind') && Math.floor(G.time * 10) % 2) ? 0x661010 : 0); }
  }
  set(s, t) { this.state = s; this.timer = t; if (s.endsWith('Wind') && hdist(this.pos, G.player.pos) < 60) G.player.senseAlert(this.pos); }
  choose(d) {
    const P = G.player;
    const high = P.pos.y > 5;
    const W = diff().windup;
    const r = Math.random();
    if (this.phase === 3 || high) { if (r < 0.75) return this.set('throwWind', 1.0 * W); }
    if (d < 9) return r < 0.6 ? this.set('punchWind', 1.1 * W) : this.set('slamWind', 1.2 * W);
    if (r < 0.45) return this.set('chargeWind', 1.1 * W);
    if (r < 0.7) return this.set('slamWind', 1.2 * W);
    if (r < 0.85) return this.set('throwWind', 1.0 * W);
    this.set('walk', 2.5);
  }
  doPunch() {
    const P = G.player, f = V3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const c = this.pos.clone().addScaledVector(f, 6.5);
    shockwave(c, 4.5, 0.4); sfx('slam'); CAM.shake = 0.7;
    if (hdist(P.pos, c) < 4.5 && P.pos.y < 4) P.takeDamage(25, c, 14);
    this.set('punchRec', 0.6);
  }
  startCharge() {
    const P = G.player;
    this.chargeDir = V3(P.pos.x - this.pos.x, 0, P.pos.z - this.pos.z).normalize();
    this.yaw = Math.atan2(-this.chargeDir.x, -this.chargeDir.z);
    this.set('charge', 2.0); sfx('roar');
  }
  doSlam() {
    this.wave = { c: this.pos.clone(), r: this.radius, hit: false };
    shockwave(this.pos, 28, 1.3, 0xff7a1a); sfx('slam'); CAM.shake = 1.0;
    this.set('slamRec', 0.9);
    G.toast && G.toast('Jump the shockwave!');
  }
  doThrow() {
    const P = G.player;
    const from = V3(this.pos.x, this.pos.y + 10, this.pos.z);
    const to = P.pos.clone().addScaledVector(P.vel, 0.4);
    const T = 1.3;
    const v = V3((to.x - from.x) / T, (to.y - from.y + 0.5 * 20 * T * T) / T, (to.z - from.z) / T);
    spawnProjectile({ kind: 'rock', owner: 'enemy', pos: from, vel: v, radius: 1.0, dmg: 18, gravity: 20, life: 4, aoe: 3.2 });
    this.set('idle', this.phase === 3 ? 1.8 : 1.4);
  }
  dropDebris(at) {
    const tele = telegraph(at, 3, 1.4, 0xff7a1a);
    this.pending.push({ t: 0.8, fn: () => spawnProjectile({ kind: 'rock', owner: 'enemy', pos: V3(at.x, 22, at.z), vel: V3(0, -30, 0), radius: 1.0, dmg: 16, gravity: 20, life: 3, aoe: 3 }) });
    return tele;
  }
  coreSafe() { return Math.sin(G.time * 1.9) > -0.25; }
  bind() { this.state = 'bound'; this.timer = 999; this.vel.set(0, 0, 0); this.wave = null; sfx('roar'); }
}

// ---------------- NPCs ----------------
export class NPC {
  constructor(kind, pos, opts = {}) {
    this.kind = kind; this.pos = pos.clone(); this.yaw = opts.yaw || 0;
    if (opts.y === undefined) this.pos.y = supportHeight(pos.x, pos.z, pos.y + 200); else this.pos.y = opts.y;
    this.model = kind === 'warden' ? makeWarden() : kind === 'scientist' ? makeScientist() : kind === 'director' ? makeDirector()
      : kind === 'police' ? makePolice() : kind === 'theo' ? makeTheo() : kind === 'person' ? makePerson(opts.who, { seed: opts.seed }) : makeCivilian(opts.seed || 0);
    this.speaker = opts.speaker || null; this.seed = opts.seed || 0;
    if (this.speaker) (G.speakers ||= {})[this.speaker] = this;
    G.scene.add(this.model.group);
    this.rescuable = !!opts.rescue; this.rescued = false; this.progress = 0; this.fade = 0;
    this.label = opts.label; this.vel = V3(); this.attackCD = 0;
    this.anim = opts.anim || 'idle';
  }
  remove() { G.scene.remove(this.model.group); if (this.speaker && G.speakers && G.speakers[this.speaker] === this) delete G.speakers[this.speaker]; }
  update(dt) {
    const P = G.player, m = this.model;
    const speaking = this.speaker && G.speakingNow === this.speaker;
    let anim = this.anim, speed = 0;
    if (this.rescuable && !this.rescued) {
      anim = 'hurt';
      const near = hdist(P.pos, this.pos) < 2.8 && Math.abs(P.pos.y - this.pos.y) < 2.2;
      this.progress = near ? this.progress + dt / 0.9 : Math.max(0, this.progress - dt);
      if (near) G.rescueUI = { p: Math.min(1, this.progress), label: this.label || 'Rescuing' };
      if (this.progress >= 1) { this.rescued = true; sfx('pickup'); burst(_t.copy(this.pos).setY(this.pos.y + 1), 0x7dffb0, 12, 5); G.onRescue && G.onRescue(this); }
      this.yaw = angleLerp(this.yaw, Math.atan2(-(P.pos.x - this.pos.x), -(P.pos.z - this.pos.z)), 1 - Math.exp(-3 * dt));
    } else if (this.rescued) {
      this.fade += dt; anim = 'run'; speed = 6;
      this.pos.x += -Math.sin(this.yaw + Math.PI) * 4 * dt; this.pos.z += -Math.cos(this.yaw + Math.PI) * 4 * dt;
      if (this.fade > 2) m.group.visible = false;
    } else if (this.kind === 'warden') {
      this.wardenAI(dt); anim = this.wAnim; speed = this.wSpeed;
    }
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    if (speaking && anim === 'idle') anim = 'talk';
    if (this.faceTarget && !this.rescuable && this.kind !== 'warden') this.yaw = angleLerp(this.yaw, Math.atan2(-(this.faceTarget.x - this.pos.x), -(this.faceTarget.z - this.pos.z)), 1 - Math.exp(-4 * dt));
    poseHumanoid(m, { state: anim, speed, t: G.time, punch: this.punchT > 0 ? 1 - this.punchT / 0.25 : 0, side: 0, speaking, seed: this.seed }, dt);
    if (this.punchT > 0) this.punchT -= dt;
  }
  wardenAI(dt) {
    const P = G.player;
    this.attackCD -= dt; this.wAnim = 'idle'; this.wSpeed = 0;
    let target = null, best = 1e9;
    for (const e of G.enemies) {
      if (!e.targetable || e.isBoss || !e.aware || e.isRelay) continue;
      const d = hdist(e.pos, this.pos); if (d < best && d < 22 && Math.abs(e.pos.y - this.pos.y) < 2) { best = d; target = e; }
    }
    let goal = null;
    if (target) goal = target.pos; else if (hdist(P.pos, this.pos) > 6 && Math.abs(P.pos.y - this.pos.y) < 3) goal = P.pos;
    if (goal) {
      const d = hdist(goal, this.pos);
      this.yaw = angleLerp(this.yaw, Math.atan2(-(goal.x - this.pos.x), -(goal.z - this.pos.z)), 1 - Math.exp(-8 * dt));
      if (target && d < 1.8) {
        if (this.attackCD <= 0) { this.attackCD = 1.4; this.punchT = 0.25; target.hit(2, V3(target.pos.x - this.pos.x, 0, target.pos.z - this.pos.z).normalize(), 'warden'); sfx('punch'); }
      } else if (d > (target ? 1.5 : 5)) {
        const sp = 5.5; this.wSpeed = sp; this.wAnim = 'run';
        this.pos.x += -Math.sin(this.yaw) * sp * dt; this.pos.z += -Math.cos(this.yaw) * sp * dt;
        pushOut(this.pos, 0.5, 1.9);
        const sup = supportHeight(this.pos.x, this.pos.z, this.pos.y + 0.6); if (Math.abs(sup - this.pos.y) < 1.2) this.pos.y = sup;
      }
    }
  }
}

// ---------------- projectiles ----------------
const PGEO = {};
export function spawnProjectile(o) {
  let mesh;
  if (o.kind === 'web') mesh = new THREE.Mesh(PGEO.web ||= new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf0fbff }));
  else if (o.kind === 'bolt') mesh = new THREE.Mesh(PGEO.bolt ||= new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3344 }));
  else if (o.kind === 'acid') mesh = new THREE.Mesh(PGEO.acid ||= new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0x55ffe0 }));
  else mesh = new THREE.Mesh(PGEO.rock ||= new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x6b625c, flatShading: true, emissive: 0x401a00 }));
  mesh.position.copy(o.pos); G.scene.add(mesh);
  const p = { ...o, mesh, age: 0, pos: o.pos.clone(), vel: o.vel.clone() };
  if (o.kind === 'web') {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    p.trail = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0.7 })); p.trail.frustumCulled = false;
    p.origin = o.pos.clone(); G.scene.add(p.trail);
  }
  G.projectiles.push(p);
  return p;
}
function killProj(i) {
  const p = G.projectiles[i];
  G.scene.remove(p.mesh); if (p.trail) G.scene.remove(p.trail);
  p.mesh.material.dispose(); G.projectiles.splice(i, 1);
}
export function updateProjectiles(dt) {
  const P = G.player;
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const p = G.projectiles[i];
    p.age += dt;
    if (p.homing && p.homing.targetable) {
      const t = V3(p.homing.pos.x, p.homing.pos.y + (p.homing.height || 1.8) * 0.55, p.homing.pos.z);
      const want = t.sub(p.pos).normalize().multiplyScalar(p.vel.length());
      p.vel.lerp(want, Math.min(1, 12 * dt));
    }
    if (p.gravity) p.vel.y -= p.gravity * dt;
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    if (p.kind === 'rock') { p.mesh.rotation.x += dt * 3; p.mesh.rotation.z += dt * 2; }
    if (p.trail) {
      const a = p.trail.geometry.attributes.position;
      const back = p.pos.clone().addScaledVector(p.vel.clone().normalize(), -3);
      a.setXYZ(0, back.x, back.y, back.z); a.setXYZ(1, p.pos.x, p.pos.y, p.pos.z); a.needsUpdate = true;
    }
    let dead = p.age > p.life;
    if (p.owner === 'player') {
      for (const e of G.enemies) {
        if (!e.targetable) continue;
        const cy = e.pos.y + (e.height || 1.8) * 0.5;
        if (hdist(p.pos, e.pos) < p.radius + (e.radius || 0.5) && Math.abs(p.pos.y - cy) < (e.height || 1.8) * 0.6 + p.radius) {
          e.hit(0.5, p.vel.clone().setY(0).normalize(), 'web'); burst(p.pos, 0xeaf6ff, 8, 4, 0.4); dead = true; break;
        }
      }
      if (!dead && G.boss && G.boss.big && !G.boss.targetable && hdist(p.pos, G.boss.pos) < G.boss.radius + 0.5 && p.pos.y < G.boss.pos.y + G.boss.height) { G.boss.hit(0, null, 'web'); dead = true; }
    } else if (P.alive) {
      if (p.pos.distanceTo(_t.set(P.pos.x, P.pos.y + 1, P.pos.z)) < p.radius + 0.55) {
        if (P.takeDamage(p.dmg, p.pos.clone().sub(p.vel), 6)) burst(p.pos, 0xff8866, 8, 5, 0.4);
        if (!p.aoe) dead = true;
      }
    }
    const ground = supportHeight(p.pos.x, p.pos.z, p.pos.y + 0.5);
    if (!dead && (p.pos.y <= ground || pointInside(p.pos))) {
      dead = true;
      if (p.aoe) {
        shockwave(V3(p.pos.x, ground, p.pos.z), p.aoe, 0.4, 0xff8a3a); sfx('slam'); CAM.shake = Math.min(1, CAM.shake + 0.4);
        if (hdist(P.pos, p.pos) < p.aoe && Math.abs(P.pos.y - ground) < 2.5) P.takeDamage(p.dmg, p.pos, 10);
      }
      burst(p.pos, p.kind === 'rock' ? 0x8a7a70 : p.kind === 'web' ? 0xeaf6ff : 0xff6655, p.kind === 'rock' ? 14 : 5, 6, 0.5);
    }
    if (dead) killProj(i);
  }
}

export function updateActors(dt) {
  for (const e of G.enemies) e.update(dt);
  for (const n of G.npcs) n.update(dt);
  updateProjectiles(dt);
}

export function clearActors() {
  for (const e of G.enemies) e.remove();
  for (const n of G.npcs) n.remove();
  for (let i = G.projectiles.length - 1; i >= 0; i--) killProj(i);
  G.enemies.length = 0; G.npcs.length = 0; G.boss = null;
  for (const p of PYLONS) { p.tethered = false; if (p.line) { G.scene.remove(p.line); p.line = null; } p.beacon.material.emissive.setHex(0x47e0ff); }
}

// ---------------- interactive targets: power relays, resonance nodes, security cameras ----------------
// They live in G.enemies so strikes and web shots can hit them, but never move or attack.
export class Relay {
  constructor(pos, opts = {}) {
    this.isRelay = true; this.pos = pos.clone(); this.radius = 0.8; this.height = 1.4; this.tag = opts.tag || 'relay';
    this.live = opts.live !== false; this.label = opts.label;
    this.done = false; this.aware = true;
    const mat = new THREE.MeshStandardMaterial({ color: 0x111418, emissive: 0xffb020, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.6 });
    this.mesh = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 0.7), new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.7, roughness: 0.4 }));
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.25, 0.75), mat); core.position.y = 0.3;
    box.position.y = 0.7; core.position.y = 1.05; this.mesh.add(box, core); this.mat = mat;
    this.mesh.position.copy(this.pos); G.scene.add(this.mesh);
  }
  get targetable() { return !this.done; }
  hit(dmg, dir, kind) {
    if (this.done) return;
    if (!this.live) {
      G.player.takeDamage(8, this.pos, 6); G.toast && G.toast(this.tag === 'node' ? 'Unstable node — it kicked back!' : 'Decoy relay — it was rigged to shock you');
      burst(this.pos.clone().setY(this.pos.y + 1), 0xff4455, 12, 6); return;
    }
    this.done = true; this.mat.emissive.setHex(0x223344); this.mat.emissiveIntensity = 0.3;
    burst(this.pos.clone().setY(this.pos.y + 1), 0x7ff6ff, 16, 7); sfx('tether');
    G.onRelay && G.onRelay(this);
  }
  update(dt) {
    if (this.done) return;
    const sensed = G.senseActive > 0;
    this.mat.emissive.setHex(sensed ? (this.live ? 0x47e0ff : 0xff3344) : 0xffb020);
    this.mat.emissiveIntensity = 1.2 + Math.sin(G.time * 6 + this.pos.x) * 0.4;
  }
  remove() { G.scene.remove(this.mesh); }
}

export class SecurityCam {
  constructor(pos, yaw, opts = {}) {
    this.isRelay = true; this.tag = 'camera'; this.pos = pos.clone(); this.yaw0 = yaw; this.yaw = yaw; this.radius = 0.6; this.height = 0.6;
    this.done = false; this.meter = 0; this.range = opts.range || 18; this.aware = true;
    this.mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.7), new THREE.MeshStandardMaterial({ color: 0xd8dde3, roughness: 0.5 }));
    this.led = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2030, emissiveIntensity: 3 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), this.led); led.position.set(0, 0, -0.36);
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(Math.tan(0.42) * this.range, this.range, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff5050, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
    this.cone.rotation.x = -Math.PI / 2; this.cone.position.z = -this.range / 2;
    this.head = new THREE.Group(); this.head.add(body, led, this.cone); this.head.rotation.x = -0.32;
    this.mesh.add(this.head); this.mesh.position.copy(this.pos); G.scene.add(this.mesh);
  }
  get targetable() { return !this.done; }
  hit() { if (this.done) return; this.done = true; this.cone.visible = false; this.led.emissiveIntensity = 0; sfx('tether'); burst(this.pos, 0xeaf6ff, 10, 5); G.toast && G.toast('Camera webbed'); }
  update(dt) {
    if (this.done) return;
    this.yaw = this.yaw0 + Math.sin(G.time * 0.6 + this.pos.x) * 0.7;
    this.mesh.rotation.y = this.yaw;
    const P = G.player.pos;
    const dx = P.x - this.pos.x, dz = P.z - this.pos.z, dy = P.y + 1 - this.pos.y, d = Math.hypot(dx, dz);
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const seen = d < this.range && (dx * f.x + dz * f.z) / Math.max(d, 0.01) > Math.cos(0.42) && dy < 1 && dy > -this.range * 0.6;
    this.meter = Math.max(0, Math.min(1.2, this.meter + (seen ? dt * 1.1 : -dt * 0.6)));
    this.cone.material.opacity = seen ? 0.22 : 0.08;
    if (seen) G.rescueUI = { p: Math.min(1, this.meter), label: 'Camera spotting you' };
    if (this.meter >= 1 && !G.flags.alarm) { G.flags.alarm = true; G.onAlarm && G.onAlarm(this); }
  }
  remove() { G.scene.remove(this.mesh); }
}

// ---------------- the courier: runs a set route through the streets (Mission 1 chase) ----------------
export class Runner {
  constructor(path, opts = {}) {
    this.kind = 'runner'; this.path = path; this.i = 1; this.pos = path[0].clone(); this.yaw = 0;
    this.speed = opts.speed || 8.4; this.radius = 0.5; this.height = 1.8; this.state = 'run'; this.webT = 0; this.aware = true;
    this.model = makeThug('gunner'); G.scene.add(this.model.group); this.tag = opts.tag || 'runner';
    this.maxHp = this.hp = 1;
  }
  get targetable() { return this.state !== 'ko'; }
  hit(dmg, dir, kind) {
    if (this.state === 'ko') return;
    if (kind === 'web' && this.webT <= 0) { this.webT = 2.6; sfx('web'); G.toast && G.toast('Webbed! Now strike'); return; }
    this.state = 'ko'; G.stats.kos++; sfx('ko'); burst(_t.copy(this.pos).setY(this.pos.y + 1), 0xeaf6ff, 12, 5);
    G.onEnemyKO && G.onEnemyKO(this);
  }
  update(dt) {
    const m = this.model;
    if (this.state !== 'ko') {
      if (this.webT > 0) this.webT -= dt;
      else {
        const d = hdist(this.pos, G.player.pos);
        const sp = this.speed * (d > 55 ? 0.55 : d < 7 ? 1.12 : 1);
        const tgt = this.path[this.i];
        const dx = tgt.x - this.pos.x, dz = tgt.z - this.pos.z, dd = Math.hypot(dx, dz);
        if (dd < 1.2) this.i = (this.i + 1) % this.path.length || 1;
        else { this.yaw = angleLerp(this.yaw, Math.atan2(-dx, -dz), 1 - Math.exp(-8 * dt)); this.pos.x += dx / dd * sp * dt; this.pos.z += dz / dd * sp * dt; }
        this.pos.y = supportHeight(this.pos.x, this.pos.z, this.pos.y + 1);
      }
    }
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    poseHumanoid(m, { state: this.state === 'ko' ? 'ko' : this.webT > 0 ? 'webbed' : 'run', speed: this.speed, t: G.time }, dt);
  }
  remove() { G.scene.remove(this.model.group); }
}
