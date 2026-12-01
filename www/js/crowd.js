// Living streets: pedestrians on the sidewalks and groups of people talking.
// Conversations follow the story, so the city reacts to what has happened so far.
import * as THREE from 'three';
import { G, V3, hdist, angleLerp, rng } from './state.js';
import { PITCH, BLOCK } from './world.js';
import { makeCivilian, poseHumanoid } from './models.js';
import { speak, voiceOn, speakingBusy } from './voice.js';
import { dialogBusy } from './ui.js';

const SIDE = BLOCK / 2 + 1.2;           // sidewalk line around each block
const CITY = 245;                       // walkers only live inside the downtown grid
const OPEN = new Set(['0,0', '-2,1']);  // open plazas: walk around the edge anyway

// ---------------- conversations ----------------
// stage = how far the campaign has progressed (index of the mission being played)
const TALKS = [
  { stage: [0, 1], lines: [['A', 'They\'re still saying the Arachne fire was an "equipment failure".'], ['B', 'Equipment doesn\'t lock every door on its way out.'], ['A', 'My cousin worked night security there. He won\'t talk about it.']] },
  { stage: [0, 1], lines: [['A', 'Did you see the video? Someone swinging between towers on Kessler Ave.'], ['B', 'Probably a stunt for some energy drink.'], ['A', 'In the rain? At two in the morning?']] },
  { stage: [0, 5], lines: [['A', 'Train\'s delayed again.'], ['B', 'Third time this week. They keep blaming "grid maintenance".'], ['A', 'Everything\'s grid maintenance now.']] },
  { stage: [0, 2], lines: [['A', 'The rent on Larkin Street went up again.'], ['B', 'Of course it did. They put a research campus two blocks away.'], ['A', 'And now the campus is a crater.']] },
  { stage: [1, 3], lines: [['A', 'The power came back on by itself last night. Nobody touched the breaker.'], ['B', 'Mine too. The lights just... hummed.'], ['A', 'That\'s not normal, right?']] },
  { stage: [1, 3], lines: [['A', 'I swear I saw a guy in teal pull a car door off for somebody.'], ['B', 'You mean the Silkline thing? My sister says he\'s real.'], ['A', 'Your sister also says the moon landing was filmed in Port Halcyon.']] },
  { stage: [2, 4], lines: [['A', 'They closed the docks early. Armed guards on every gate.'], ['B', 'For what, bananas?'], ['A', 'Guards with blades on their arms. Not for bananas.']] },
  { stage: [3, 5], lines: [['A', 'There\'s a man in black armour hitting warehouses downtown.'], ['B', 'The Warden. My uncle says he only goes after people who deserve it.'], ['A', 'Everybody thinks they decide who deserves it.']] },
  { stage: [3, 5], lines: [['A', 'Half the financial district lost power for an hour.'], ['B', 'The news said it was a substation.'], ['A', 'The news said the Arachne fire was a substation too.']] },
  { stage: [4, 5], lines: [['A', 'If the grid goes down tonight, where do we even go?'], ['B', 'Uptown. Somewhere high. Away from the harbour.'], ['A', 'Why the harbour?'], ['B', 'Because that\'s where all the sirens are heading.']] },
  { stage: [4, 5], lines: [['A', 'My phone keeps getting emergency alerts and then cancelling them.'], ['B', 'Same. It\'s like the city can\'t make up its mind.']] },
  { stage: [0, 5], lines: [['A', 'Coffee?'], ['B', 'It\'s eleven at night.'], ['A', 'That\'s a yes then.']] },
  { stage: [0, 5], lines: [['A', 'You heading home?'], ['B', 'Not in this rain. I\'ll wait it out under here.'], ['A', 'Smart. The 9 bus floods at Ferris Street anyway.']] },
];
const REACT = ['Is that Silkline?!', 'Whoa — did you see that?', 'Hey! Teal guy!', 'Thank you!', 'Get them, man!', 'Was that a person?', 'Careful up there!'];
const SCARED = ['Run!', 'Get out of the street!', 'What is that?!', 'Go, go, go!', 'Somebody call 911!'];

// ---------------- speech bubbles ----------------
let bubbleLayer;
const bubbles = [];
function bubble(npc, text, dur = 3.4, who = '') {
  const el = document.createElement('div'); el.className = 'bubble';
  el.innerHTML = (who ? `<b>${who}</b>` : '') + text;
  bubbleLayer.appendChild(el);
  bubbles.push({ el, npc, t: dur });
}
const _v = new THREE.Vector3();
function updateBubbles(dt) {
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i]; b.t -= dt;
    const p = b.npc.pos;
    _v.set(p.x, p.y + 2.25 * (b.npc.scale || 1), p.z).project(G.camera);
    const vis = _v.z < 1 && G.mode === 'play' && hdist(p, G.camera.position) < 45;
    b.el.style.display = vis ? 'block' : 'none';
    if (vis) { b.el.style.left = ((_v.x * 0.5 + 0.5) * innerWidth) + 'px'; b.el.style.top = ((-_v.y * 0.5 + 0.5) * innerHeight) + 'px'; }
    if (b.t <= 0) { b.el.remove(); bubbles.splice(i, 1); }
  }
}

// ---------------- walkers ----------------
class Walker {
  constructor(seed) {
    this.seed = seed; this.r = rng(seed * 97 + 3);
    this.model = makeCivilian(seed); G.scene.add(this.model.group);
    this.pos = V3(); this.yaw = 0; this.speed = 1.25 + this.r() * 0.35;
    this.state = 'stroll'; this.fleeT = 0; this.reactCD = 0; this.scale = 1;
    this.place(true);
  }
  place(anywhere) {
    const P = G.player.pos;
    for (let tries = 0; tries < 20; tries++) {
      const bi = Math.round(P.x / PITCH) + ((this.r() * 5) | 0) - 2, bj = Math.round(P.z / PITCH) + ((this.r() * 5) | 0) - 2;
      if (Math.abs(bi) > 3 || Math.abs(bj) > 3) continue;
      this.cx = bi * PITCH; this.cz = bj * PITCH;
      this.dir = this.r() < 0.5 ? 1 : -1;
      this.corner = (this.r() * 4) | 0;
      const c = this.cornerPos(this.corner), n = this.cornerPos(this.corner + this.dir);
      const t = this.r();
      this.pos.set(c.x + (n.x - c.x) * t, 0.25, c.z + (n.z - c.z) * t);
      if (anywhere || hdist(this.pos, P) > 45) return;
    }
  }
  cornerPos(i) { i = ((i % 4) + 4) % 4; const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i]; return V3(this.cx + s[0] * SIDE, 0.25, this.cz + s[1] * SIDE); }
  update(dt, danger) {
    const P = G.player.pos;
    const d = hdist(this.pos, P);
    if (d > 190) { this.place(false); return; }
    this.reactCD -= dt;
    if (danger && hdist(this.pos, danger) < 30 && this.state !== 'flee') {
      this.state = 'flee'; this.fleeT = 6 + this.r() * 3; this.fleeFrom = danger.clone();
      if (this.r() < 0.35) bubble(this, SCARED[(this.r() * SCARED.length) | 0], 1.8);
    }
    let anim = 'stroll', sp = this.speed;
    if (this.state === 'flee') {
      this.fleeT -= dt; anim = 'flee'; sp = 5.2;
      const ax = this.pos.x - this.fleeFrom.x, az = this.pos.z - this.fleeFrom.z;
      this.yaw = angleLerp(this.yaw, Math.atan2(-ax, -az), 1 - Math.exp(-6 * dt));
      this.pos.x += -Math.sin(this.yaw) * sp * dt; this.pos.z += -Math.cos(this.yaw) * sp * dt;
      if (this.fleeT <= 0) { this.state = 'stroll'; this.place(false); }
    } else {
      const tgt = this.cornerPos(this.corner + this.dir);
      const dx = tgt.x - this.pos.x, dz = tgt.z - this.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 0.5) this.corner += this.dir;
      else {
        // step aside for the player
        let ox = 0, oz = 0;
        if (d < 1.6) { ox = (this.pos.x - P.x) / d; oz = (this.pos.z - P.z) / d; }
        this.yaw = angleLerp(this.yaw, Math.atan2(-dx, -dz), 1 - Math.exp(-5 * dt));
        this.pos.x += (-Math.sin(this.yaw) * sp + ox * 1.5) * dt; this.pos.z += (-Math.cos(this.yaw) * sp + oz * 1.5) * dt;
      }
      // people notice the hero when he lands or swings past
      if (d < 7 && this.reactCD <= 0 && this.r() < 0.02) { bubble(this, REACT[(this.r() * REACT.length) | 0], 2); this.reactCD = 30; }
    }
    this.pos.x = Math.max(-CITY - 10, Math.min(CITY + 10, this.pos.x)); this.pos.z = Math.max(-CITY - 10, Math.min(CITY + 10, this.pos.z));
    const m = this.model;
    m.group.position.copy(this.pos); m.group.rotation.y = this.yaw;
    if (d < 110) poseHumanoid(m, { state: anim, speed: sp, t: G.time }, dt);
  }
  remove() { G.scene.remove(this.model.group); }
}

// ---------------- conversation groups ----------------
class Group {
  constructor(pos, yaw, seed) {
    this.pos = pos; this.people = [];
    for (let k = 0; k < 2; k++) {
      const m = makeCivilian(seed + k * 5);
      const a = yaw + k * Math.PI;
      const p = V3(pos.x + Math.sin(a) * 0.65, 0.25, pos.z + Math.cos(a) * 0.65);
      m.group.position.copy(p); m.group.rotation.y = a; G.scene.add(m.group);
      this.people.push({ model: m, pos: p, seed: seed + k, scale: 1 });
    }
    this.talk = null; this.cd = 0; this.idx = 0; this.lineT = 0; this.seed = seed;
  }
  update(dt, stage, danger) {
    const d = hdist(this.pos, G.player.pos);
    const visible = d < 200;
    for (const p of this.people) p.model.group.visible = visible && !this.fled;
    if (danger && hdist(this.pos, danger) < 30) this.fled = true;
    if (this.fled || !visible) return;
    this.cd -= dt;
    if (!this.talk && this.cd <= 0 && d < 16) {
      const pool = TALKS.filter(t => stage >= t.stage[0] && stage <= t.stage[1]);
      this.talk = pool[(this.seed + (G.convoCount = (G.convoCount || 0) + 1)) % pool.length]; this.idx = 0; this.lineT = 0;
    }
    if (this.talk) {
      this.lineT -= dt;
      if (this.lineT <= 0) {
        if (this.idx >= this.talk.lines.length) { this.talk = null; this.cd = 30; }
        else {
          const [who, text] = this.talk.lines[this.idx++];
          const p = this.people[who === 'A' ? 0 : 1];
          const dur = Math.max(2.6, text.length * 0.06);
          bubble(p, text, dur); this.lineT = dur + 0.3; this.speaker = p;
          // say it out loud when the hero is close enough to overhear
          if (d < 15 && voiceOn() && !dialogBusy() && !speakingBusy()) {
            const female = /Female/.test(p.model.key || '');
            if (speak('CIVILIAN', text, { gender: female ? 'f' : 'm', pick: p.seed, pitch: female ? 1.08 : 0.92, speakerKey: 'crowd' + p.seed, volume: 0.8, onend: () => { if (this.speaker === p) this.lineT = Math.min(this.lineT, 0.4); } })) this.lineT = Math.max(this.lineT, text.length * 0.08 + 1.5);
          }
        }
      }
    }
    if (d < 110) for (const p of this.people) poseHumanoid(p.model, { state: this.talk && this.speaker === p ? 'talk' : 'idle', speed: 0, t: G.time, seed: p.seed, speaking: G.speakingNow === 'crowd' + p.seed || (this.talk && this.speaker === p && this.lineT > 0.4 && !voiceOn()) }, dt);
  }
  remove() { for (const p of this.people) G.scene.remove(p.model.group); }
}

// ---------------- public API ----------------
export const CROWD = { walkers: [], groups: [], on: false };
const SPOTS = [[-27.5, -10], [27.5, 14], [-10, 27.5], [62, -27.5], [-78, 42.5], [97.5, 20], [-42.5, -62], [10, -97.5], [-97.5, -20], [42.5, 105]];

export function initCrowd() {
  bubbleLayer = document.getElementById('bubbles');
}
export function startCrowd() {
  stopCrowd();
  const n = G.settings.quality === 'high' ? 16 : 8;
  for (let i = 0; i < n; i++) CROWD.walkers.push(new Walker(i + 1));
  SPOTS.forEach(([x, z], i) => CROWD.groups.push(new Group(V3(x, 0.25, z), (i * 1.3) % 6.28, 20 + i * 3)));
  CROWD.on = true;
}
export function stopCrowd() {
  for (const w of CROWD.walkers) w.remove(); for (const g of CROWD.groups) g.remove();
  CROWD.walkers.length = 0; CROWD.groups.length = 0; CROWD.on = false;
  for (const b of bubbles) b.el.remove(); bubbles.length = 0;
}
export function crowdBubble(npc, text, dur) { bubble(npc, text, dur); }

function dangerPoint() {
  for (const e of G.enemies) {
    if (!e.targetable) continue;
    if (e.isBoss || e.aware || e.state === 'chase' || e.state === 'windup') return e.pos;
  }
  return null;
}
export function updateCrowd(dt) {
  if (!CROWD.on) { updateBubbles(dt); return; }
  const P = G.player.pos;
  const inCity = Math.abs(P.x) < CITY + 40 && Math.abs(P.z) < CITY + 40 && !G.indoor;
  const stage = G.mission ? G.mission.index : 0;
  const danger = dangerPoint();
  for (const w of CROWD.walkers) { w.model.group.visible = inCity; if (inCity) w.update(dt, danger); }
  for (const g of CROWD.groups) { if (inCity) g.update(dt, stage, danger); else for (const p of g.people) p.model.group.visible = false; }
  updateBubbles(dt);
}
