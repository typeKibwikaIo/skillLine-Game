// The six-mission campaign (story: the Arachne Initiative), plus prologue and ending cards.
import * as THREE from 'three';
import { G, V3, diff, hdist } from './state.js';
import { PLACES, PYLONS, supportHeight } from './world.js';
import { Enemy, Mantis, Bulwark, NPC, Relay, SecurityCam, Runner, spawnProjectile } from './enemies.js';
import { say, toast, setObjective, setObjectiveSub } from './ui.js';
import { setBeacon, burst, shockwave, telegraph } from './fx.js';
import { sfx } from './audio.js';
import { CAM } from './camera.js';

// ---------- helpers ----------
const spawn = (kind, x, z, o = {}) => { const e = new Enemy(kind, V3(x, o.y ?? 200, z), o); G.enemies.push(e); return e; };
const npc = (kind, x, z, o = {}) => { const n = new NPC(kind, V3(x, 200, z), o); G.npcs.push(n); return n; };
export const wp = v => { G.waypoint = v || null; setBeacon(v || null); };
const near = (v, r) => hdist(G.player.pos, v) < r && Math.abs(G.player.pos.y - (v.y || 0)) < Math.max(4, r);
const aliveIn = tag => G.enemies.filter(e => e.targetable && !e.isBoss && (!tag || e.tag === tag)).length;
const T = s => s * (diff().timer || 1);
const L = (who, text) => [who, text];
const THEO = 'THEO', OSEI = 'DR. OSEI', WARDEN = 'WARDEN', DISPATCH = 'DISPATCH', KAEL = 'KAEL';
function roofNear(x, z, minH = 15, maxH = 90, exclude = []) {
  let best = null, bd = 1e9;
  for (const b of G.buildings) {
    if (!b.climb || b.minY > 0 || b.maxY < minH || b.maxY > maxH || exclude.includes(b)) continue;
    if ((b.maxX - b.minX) < 8) continue;
    const d = Math.hypot((b.minX + b.maxX) / 2 - x, (b.minZ + b.maxZ) / 2 - z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}
const roofTop = b => V3((b.minX + b.maxX) / 2, b.maxY, (b.minZ + b.maxZ) / 2);

function makeRing(pos, axisX, r) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.35, 8, 36), new THREE.MeshBasicMaterial({ color: 0xffb020 }));
  m.position.copy(pos); if (axisX) m.rotation.y = Math.PI / 2;
  G.scene.add(m);
  const ring = { mesh: m, pos, r, done: false };
  G.rings.push(ring); return ring;
}
export function clearRings() { for (const r of G.rings) { G.scene.remove(r.mesh); r.mesh.geometry.dispose(); } G.rings.length = 0; }
function makeSample(pos) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), new THREE.MeshBasicMaterial({ color: 0x47e0ff, transparent: true, opacity: 0 }));
  m.position.copy(pos); G.scene.add(m);
  const p = { mesh: m, pos, got: false }; G.pickups.push(p); return p;
}
export function clearPickups() { for (const p of G.pickups) G.scene.remove(p.mesh); G.pickups.length = 0; }
function tetherLine(from) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x47e0ff })); l.frustumCulled = false; G.scene.add(l); return l;
}
function ensureBulwark() {
  const H = PLACES.harbor;
  if (!G.boss) { G.boss = new Bulwark(V3(H.x, 0, H.z)); G.enemies.push(G.boss); }
  if (G.boss.state === 'dormant' || G.boss.state === 'forming') G.boss.awaken();
  return G.boss;
}
const fmt = s => `${Math.max(0, Math.ceil(s))}s`;

// ---------- extra helpers for the new campaign ----------
const OSEIc = 'DR. OSEI', DIRECTOR = 'DIRECTOR', WORKER = 'WORKER', CIV = 'CIVILIAN';
export function clearProps() { for (const p of G.props || []) G.scene.remove(p); G.props = []; }
function prop(obj) { (G.props ||= []).push(obj); G.scene.add(obj); return obj; }
function makeVan(x, z, ry = 0, burning = false) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.35, metalness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.05, metalness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.4, 6.2), white); body.position.y = 1.55; g.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.0, 1.4), dark); cab.position.set(0, 1.9, -2.6); g.add(cab);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.18, 4.4), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x47e0ff, emissiveIntensity: 2 })); stripe.position.set(0, 1.5, 0.6); g.add(stripe);
  for (const sx of [-1, 1]) for (const sz of [-2, 2]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14).rotateZ(Math.PI / 2), dark); w.position.set(sx * 1.1, 0.45, sz); g.add(w); }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 0.3), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2a2a, emissiveIntensity: 3 })); bar.position.set(0, 2.85, -1.6); g.add(bar);
  g.position.set(x, 0, z); g.rotation.y = ry; g.rotation.z = burning ? 0.08 : 0;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return prop(g);
}
function dropRock(at, delay = 1.2) {
  telegraph(at, 3, delay, 0xff7a1a);
  (G.timers ||= []).push({ t: delay - 0.6, fn: () => spawnProjectile({ kind: 'rock', owner: 'enemy', pos: V3(at.x, 20, at.z), vel: V3(0, -30, 0), radius: 1, dmg: 14, gravity: 20, life: 3, aoe: 3 }) });
}
function nearest(list, f = x => x.pos) { let best = null, bd = 1e9; for (const x of list) { const d = hdist(f(x), G.player.pos); if (d < bd) { bd = d; best = x; } } return best; }
function card(img, kicker, title, text, button) { return { img, kicker, title, text, button }; }

// ---------- prologue and ending (story cards built from the supplied art) ----------
export const PROLOGUE = [
  card(7, 'PROLOGUE', 'Port Halcyon', 'A coastal city of research towers, elevated railways and experimental clean energy. Beneath its progress runs a secret project: the Arachne Initiative.'),
  card(8, 'THE ARACHNE INITIATIVE', 'A network that thinks', 'Arachne\'s scientists built a synthetic energy system that could bind materials, store enormous power and respond to electrical and neurological signals. Theo Amari, a young materials engineer, warned that the network was becoming unstable. Nobody listened.'),
  card(11, 'THAT NIGHT', 'The chain reaction', 'An explosion tore through the laboratory. Security failed. Experimental energy spread through the building, and a chain reaction began to threaten the district around it.'),
  card(10, 'THE RESCUE', 'Something survived', 'Theo went back in for the trapped workers. In the dark he was soaked in a prototype silk compound built to conduct and redirect energy. He walked out alive, and the compound went with him, bonded to his nervous system.'),
  card(6, 'AFTERMATH', 'Silkline', 'The official report blamed an equipment failure. The company sealed the site and buried the evidence. Then people began to disappear near old research sites, and machines started switching on by themselves. Theo built a suit and took a name.'),
  card(1, 'TONIGHT', 'A rainy night', '"The accident wasn\'t an accident, Theo. And whatever came out of that laboratory wasn\'t the only thing that survived." — Dr. Osei', 'Begin ›'),
];
export const ENDING = [
  card(12, 'THE LAST THREAD', 'The Bulwark falls', 'The binding field collapses through the pylons. The industrial complex settles, and for the first time in days, Port Halcyon is quiet.'),
  card(5, 'ACCOUNTABILITY', 'The truth comes out', 'Director Vale is in custody. The surviving records expose the unauthorised experiments, the buried safety warnings and every decision that led to the disaster. Dr. Osei agrees to testify about his own part in it.'),
  card(4, 'THE WARDEN', 'Acceptable losses', 'The Warden admits that Theo\'s restraint saved people he would have written off. He doesn\'t say thank you. He doesn\'t need to.'),
  card(13, 'SILKLINE', 'Now we make sure this never happens again', 'The power comes back district by district. A faint strand of luminous silk catches the light between Theo\'s fingers. He knows what it is for now.\n\nSILKLINE WILL RETURN.', 'Finish ›'),
];

// ---------- missions ----------
export const MISSIONS = [
  // 1 ------------------------------------------------------------------
  {
    title: 'First Contact', blurb: 'Downtown: transport attack, rescue and rooftop chase', weather: 'storm',
    brief: card(13, 'MISSION 1 · DOWNTOWN', 'First Contact', 'An armed crew is hitting a research transport carrying what was recovered from the Arachne site. Your silk is still unpredictable. Learn fast.'),
    start() { const b = roofNear(35, 10, 15, 45); return { pos: b ? roofTop(b) : V3(35, 0, 10), yaw: Math.PI }; },
    steps: [
      { talk: [L(OSEIc, 'Theo, it\'s Osei. The accident wasn\'t an accident. And whatever came out of that lab wasn\'t the only thing that survived.'),
        L(THEO, 'Doctor? How did you get this channel?'), L(OSEIc, 'No time. A transport carrying recovered Arachne material is under attack on Arden Street. Right now.')] },
      { obj: 'Reach the research transport on Arden Street', checkpoint: true,
        enter(M) {
          wp(V3(35, 0, 66));
          say([L(THEO, 'WASD to move, mouse to look. Jump, then hold Shift to swing — or tap jump again in mid-air.'), L(THEO, 'Run into a wall to climb. I don\'t take fall damage, so the fastest way down is straight down.')]);
        },
        update() { return near(V3(35, 0, 66), 26); } },
      { obj: 'Stop the attackers', checkpoint: true,
        enter(M) {
          const c = V3(35, 0, 70); wp(null);
          M.data.van = makeVan(c.x, c.z, 0.3, true);
          for (const [dx, dz, k] of [[-3, -5, 'thug'], [3, -4, 'thug'], [4, 5, 'thug'], [-4, 6, 'gunner'], [0, -8, 'brute']]) spawn(k, c.x + dx, c.z + dz, { tag: 'm' });
          M.data.civs = [[-6, 2, 1], [6, 1, 4], [-1, 9, 7]].map(([dx, dz, s]) => npc('civ', c.x + dx, c.z + dz, { seed: s, anim: 'hurt' }));
          say([L(THEO, 'Left click strikes and lunges me to the nearest target. Right click fires silk to pin them. Q dodges.'), L(THEO, 'Amber flash at the edge of the screen means somebody\'s about to hit me.')]);
        },
        update() { const n = aliveIn('m'); setObjectiveSub(`${5 - n}/5 attackers webbed up`); return n === 0; } },
      { obj: 'The fuel cell is igniting — get the civilians clear', checkpoint: true,
        enter(M) {
          const c = V3(35, 0, 70);
          if (!M.data.van || !G.props.includes(M.data.van)) M.data.van = makeVan(c.x, c.z, 0.3, true);
          for (const n of G.npcs) n.remove(); G.npcs.length = 0;
          M.data.civs = [[-6, 2, 1], [6, 1, 4], [-1, 9, 7]].map(([dx, dz, s]) => npc('civ', c.x + dx, c.z + dz, { seed: s, rescue: true, label: 'Pulling them clear' }));
          M.data.t = T(45); M.data.fire = 0;
          say([L(OSEIc, 'The transport\'s cell is venting. When it goes, it takes the street with it!')]);
        },
        update(M, dt) {
          M.data.t -= dt; M.data.fire -= dt;
          if (M.data.fire <= 0) { M.data.fire = 0.25; burst(V3(35 + (Math.random() - 0.5) * 2, 2.2, 70 + (Math.random() - 0.5) * 5), Math.random() < 0.5 ? 0xff7a1a : 0xffc040, 4, 5, 0.7); }
          const left = M.data.civs.filter(c => !c.rescued);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${3 - left.length}/3 safe${diff().timer ? ' · ' + fmt(M.data.t) : ''}`);
          if (diff().timer && M.data.t <= 0) { toast('Too slow — try again'); M.retry(); return false; }
          return left.length === 0;
        } },
      { talk: [L(THEO, 'Everyone\'s clear. Wait — one of them got away with a case from the transport.'), L(OSEIc, 'That case is a data module. Stop him, Theo!')] },
      { obj: 'Chase the courier', checkpoint: true,
        enter(M) {
          wp(null);
          const route = [[35, 60], [35, 35], [105, 35], [105, -35], [175, -35], [175, -105], [105, -105], [35, -105], [35, -35], [35, 35]].map(([x, z]) => V3(x, 0, z));
          M.data.runner = new Runner(route, { speed: G.settings.difficulty === 'easy' ? 7 : 8.6 }); G.enemies.push(M.data.runner);
          M.data.lost = 0;
          say([L(THEO, 'He\'s fast. Swing to keep up, web him to stop him in his tracks, then strike.')]);
        },
        update(M, dt) {
          const R = M.data.runner; wp(V3(R.pos.x, R.pos.y, R.pos.z));
          const d = hdist(R.pos, G.player.pos);
          M.data.lost = d > 120 ? M.data.lost + dt : 0;
          setObjectiveSub(`${Math.round(d)} m away`);
          if (M.data.lost > 6) { toast('You lost him — try again'); M.retry(); return false; }
          return R.state === 'ko';
        } },
      { obj: 'Recover the data module',
        enter(M) {
          const R = M.data.runner; M.data.module = makeSample(V3(R.pos.x + 1, R.pos.y + 0.5, R.pos.z)); M.data.module.always = true;
          M.data.module.mesh.material.color.setHex(0xffb020); wp(M.data.module.pos);
        },
        update(M, dt) {
          const s = M.data.module; s.mesh.material.opacity = 1; s.mesh.rotation.y += dt * 2;
          if (G.player.pos.distanceTo(s.pos) < 2.2) { s.got = true; s.mesh.visible = false; sfx('pickup'); return true; }
          return false;
        } },
      { talk: [L(OSEIc, 'These markings on his gear: Halberd Security. They were disbanded after the fire. Officially.'),
        L(OSEIc, 'And the module... someone has been collecting fragments of the silk compound. Fragments like the ones inside you.'),
        L(THEO, 'Somebody\'s rebuilding it.'),
        L(OSEIc, 'There\'s a corrupted recording on here. Coordinates. An old Arachne research station under the industrial district — Station 9.'),
        L(THEO, 'Then that\'s where I\'m going next. This was only the beginning, wasn\'t it?')] },
    ],
  },
  // 2 ------------------------------------------------------------------
  {
    title: 'Ghosts in the Network', blurb: 'Station 9: stealth, research logs and a lockdown', weather: 'rain',
    brief: card(7, 'MISSION 2 · INDUSTRIAL DISTRICT', 'Ghosts in the Network', 'Station 9 was shut down after the fire. Its security system never got the memo. Find out what Arachne was really building.'),
    start() { return { pos: V3(PLACES.station.x - 18, 0, PLACES.station.z + 10), yaw: -Math.PI / 2 }; },
    steps: [
      { talk: [L(OSEIc, 'I\'m in your earpiece. Station 9 should be dark, but I\'m reading live security.'), L(THEO, 'Guards, too. Halberd armbands.'),
        L(OSEIc, 'Stay out of sight. Strike them from behind, or web them before they see you, and they go down quietly.')] },
      { obj: 'Download the research logs from the archive terminals', checkpoint: true,
        enter(M) {
          const L0 = PLACES.station; G.flags.alarm = false;
          const S = { stealth: true, tag: 'guard' };
          spawn('thug', L0.x - 8, L0.z, { ...S, patrol: [V3(L0.x - 8, 0, L0.z - 10), V3(L0.x - 8, 0, L0.z + 10)] });
          spawn('thug', L0.x + 6, L0.z - 10, { ...S, patrol: [V3(L0.x - 2, 0, L0.z - 12), V3(L0.x + 14, 0, L0.z - 12)] });
          spawn('gunner', L0.x + 15, L0.z + 4, { ...S, patrol: [V3(L0.x + 15, 0, L0.z + 10), V3(L0.x + 15, 0, L0.z - 4)] });
          G.enemies.push(new SecurityCam(V3(L0.x - 21, 6, L0.z - 15), -Math.PI * 0.75), new SecurityCam(V3(L0.x + 21, 6, L0.z + 15), Math.PI * 0.25));
          M.data.terms = [[-17, -14], [0, 14], [17, -14]].map(([dx, dz]) => { const r = new Relay(V3(L0.x + dx, 0, L0.z + dz), { tag: 'terminal' }); G.enemies.push(r); return r; });
          G.onAlarm = () => { toast('Alarm! They know you\'re here'); for (const e of G.enemies) e.becomeAware && e.becomeAware(); spawn('thug', L0.x + 20, L0.z, { tag: 'guard' }); };
          say([L(THEO, 'Cameras too. Web them to blind them — or stay out of the red cones.'), L(OSEIc, 'The terminals glow amber. Strike one or hit it with silk to pull its data.')]);
        },
        update(M) {
          const left = M.data.terms.filter(t => !t.done);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${3 - left.length}/3 logs · ${G.flags.alarm ? 'alarm raised' : 'undetected'}`);
          return left.length === 0;
        } },
      { talk: [L(OSEIc, 'These logs... the compound wasn\'t just a material. It was designed to link machines, energy sources and nervous systems into one responsive network.'),
        L(THEO, 'Infrastructure that thinks.'), L(OSEIc, 'And can be told what to think. Theo — the city\'s experimental grid is already feeding energy into a central system.'),
        L(THEO, 'Doctor? The lights just went red.')] },
      { obj: 'Lockdown! Cut the power relays to open the maintenance shaft', checkpoint: true,
        enter(M) {
          const L0 = PLACES.station;
          M.data.relays = [[-19, 4, true], [8, -15, true], [19, 9, true], [-6, 15, false]].map(([dx, dz, live]) => { const r = new Relay(V3(L0.x + dx, 0, L0.z + dz), { live }); G.enemies.push(r); return r; });
          for (const [dx, dz, k] of [[18, -8, 'thug'], [16, 0, 'gunner'], [-15, -6, 'thug']]) spawn(k, L0.x + dx, L0.z + dz, { tag: 'lock' });
          say([L(OSEIc, 'Four relays, but one of them is a decoy rigged to shock you. Pulse your sense — the live ones read teal.')]);
        },
        update(M) {
          const live = M.data.relays.filter(r => r.live && !r.done);
          if (live.length) wp(nearest(live).pos);
          setObjectiveSub(`${3 - live.length}/3 relays cut`);
          return live.length === 0;
        } },
      { obj: 'Escape through the maintenance shaft',
        enter() { const L0 = PLACES.station; wp(V3(L0.x + 20, 0, L0.z)); if (G.stationHatch) G.stationHatch.material.emissive.setHex(0x39ff9a); },
        update() { const L0 = PLACES.station; return near(V3(L0.x + 20, 0, L0.z), 3); },
        exit(M) { clearActorsSoft(); G.player.reset(V3(160, 0, -118), Math.PI); CAM.yaw = Math.PI; wp(null); M.data.warden = npc('warden', 162, -110, { speaker: 'WARDEN', yaw: Math.PI }); M.data.warden.anim = 'idle'; M.data.warden.kind = 'wardenStill'; M.data.warden.faceTarget = G.player.pos; } },
      { talk: [L('WARDEN', 'Station 9 was mine. You just set off every alarm in the building.'), L(THEO, 'Who are you?'),
        L('WARDEN', 'They call me the Warden. I hunt the people who made that station. When I find them, I\'m burning everything they built.'),
        L(THEO, 'Everything? There are people in those buildings who just work there.'),
        L('WARDEN', 'Then they picked the wrong job. Stay out of my way, kid.'),
        L(OSEIc, 'Theo, I\'ve decrypted the last file. Their next operation is a shipment of energy components through the docks. Tonight.')] },
    ],
  },
  // 3 ------------------------------------------------------------------
  {
    title: 'The Mantis Protocol', blurb: 'Shipping yard: the first boss and a hard choice', weather: 'rain',
    brief: card(3, 'MISSION 3 · SHIPPING YARD', 'The Mantis Protocol', 'A private military unit is guarding the shipment. Their commander has studied every move you make — and carries blades that cut silk.'),
    start() { return { pos: V3(0, 0, 296), yaw: Math.PI }; },
    steps: [
      { talk: [L(OSEIc, 'Containers, cranes, and at least a dozen armed guards. Their commander is called the Mantis.'), L(THEO, 'Of course he is.')] },
      { obj: 'Intercept the shipment — take out the guards', checkpoint: true,
        enter(M) {
          const H = PLACES.harbor; wp(V3(H.x, 0, H.z - 20));
          for (const [dx, dz, k] of [[-20, -30, 'thug'], [20, -32, 'thug'], [-35, -5, 'gunner'], [35, 0, 'gunner'], [0, -10, 'brute'], [10, 10, 'thug']]) spawn(k, H.x + dx, H.z + dz, { tag: 'ship' });
        },
        update() { const n = aliveIn('ship'); setObjectiveSub(`${n} guards left`); const a = G.enemies.filter(e => e.targetable && e.tag === 'ship'); if (a.length) wp(nearest(a).pos); return n === 0; } },
      { cut: () => {
        const H = PLACES.harbor;
        return [
          { from: [H.x + 20, 10, H.z - 10], to: [H.x + 12, 6, H.z - 4], look: [H.x, 2, H.z], dur: 3.5,
            onStart: () => { G.boss = new Mantis(V3(H.x, 0, H.z)); G.enemies.push(G.boss); G.boss.state = 'idle'; G.boss.timer = 99; say([L('KAEL', 'Silkline. I\'ve watched every second of footage of you. I know how you swing, and where you land.')]); } },
          { from: [H.x + 5, 2.5, H.z - 6], to: [H.x + 3.5, 3, H.z - 4.5], look: [H.x, 3, H.z], dur: 4,
            onStart: () => say([L(THEO, 'You were Arachne security.'), L('KAEL', 'I guarded that lab while careless scientists blew it apart. I\'m recovering what\'s left before it falls into worse hands.'), L(THEO, 'Worse than yours?')]) },
        ];
      } },
      { obj: 'Defeat the Mantis', checkpoint: true,
        enter(M) {
          const H = PLACES.harbor;
          if (!G.boss) { G.boss = new Mantis(V3(H.x, 0, H.z)); G.enemies.push(G.boss); }
          G.boss.state = 'idle'; G.boss.timer = 1.5; wp(null);
          say([L(THEO, 'He cuts my lines mid-swing. Stay unpredictable, get out of the teal circles, and hit him while he recovers.')]);
        },
        update() { return G.boss && G.boss.state === 'ko'; } },
      { talk: [L('KAEL', 'Not bad. But you have a choice to make.'), L(WORKER, 'The cargo locks! The containers are coming down on the night crew!'), L(OSEIc, 'He triggered an emergency release, Theo!')] },
      { choice: { prompt: 'The Mantis is getting away. The containers are falling.', options: ['Save the workers', 'Go after the Mantis'] },
        after(M, k) {
          M.data.chased = k === 1;
          if (G.boss) { G.boss.remove(); G.enemies.splice(G.enemies.indexOf(G.boss), 1); G.boss = null; }
        } },
      { obj: 'Save the dock workers', checkpoint: true,
        enter(M) {
          const H = PLACES.harbor;
          if (M.data.chased) say([L(OSEIc, 'Theo! The workers!'), L(THEO, '...Right. People first. He can run.')]);
          else say([L(THEO, 'He can run. People first.')]);
          M.data.civs = [[-40, -20, 2], [42, 15, 5], [-25, 45, 8]].map(([x, z, s]) => npc('civ', H.x + x, H.z + z, { seed: s, rescue: true, label: 'Pulling worker free' }));
          M.data.t = T(50); M.data.rock = 1;
        },
        update(M, dt) {
          M.data.t -= dt; M.data.rock -= dt;
          if (M.data.rock <= 0) { M.data.rock = G.settings.difficulty === 'easy' ? 3.5 : 2.2; const p = G.player.pos; dropRock(V3(p.x + (Math.random() - 0.5) * 10, 0, p.z + (Math.random() - 0.5) * 10)); }
          const left = M.data.civs.filter(c => !c.rescued);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${3 - left.length}/3 workers safe${diff().timer ? ' · ' + fmt(M.data.t) : ''}`);
          if (diff().timer && M.data.t <= 0) { toast('Too slow — try again'); M.retry(); return false; }
          return left.length === 0;
        } },
      { talk: [L(WORKER, 'You... you came back for us. Thank you.'), L(OSEIc, 'He escaped, but he dropped his orders. Theo, they\'re signed by Adrian Vale.'),
        L(THEO, 'The director of the Arachne Initiative. He disappeared after the fire.'), L(OSEIc, 'He didn\'t disappear. The director is alive.')] },
    ],
  },
  // 4 ------------------------------------------------------------------
  {
    title: 'No Clean Hands', blurb: 'The exchange, an uneasy alliance and a duel', weather: 'rain',
    brief: card(4, 'MISSION 4 · WAREHOUSE ROW', 'No Clean Hands', 'The Warden has found a black-market exchange moving stolen Arachne technology. You need each other. You do not agree on how this ends.'),
    start() { return { pos: V3(105, 0, -30), yaw: -Math.PI / 2 }; },
    steps: [
      { talk: [L('WARDEN', 'The exchange runs out of these warehouses. Records vault in the back. Cameras on every corner.'), L(THEO, 'We do this together, we do it quietly. Nobody dies.'),
        L('WARDEN', 'Quiet I can do. The rest we\'ll see.')] },
      { obj: 'Blind the exchange: web the security cameras', checkpoint: true,
        enter(M) {
          G.flags.alarm = false;
          M.data.warden = npc('warden', 112, -42, { speaker: 'WARDEN' });
          M.data.cams = [[129, 7, -48, 0], [176, 7, -45, Math.PI * 0.2], [205, 6, -92, Math.PI]].map(([x, y, z, ry]) => { const c = new SecurityCam(V3(x, y, z), ry); G.enemies.push(c); return c; });
          const S = { stealth: true, tag: 'crew' };
          spawn('thug', 175, -75, { ...S, patrol: [V3(175, 0, -90), V3(175, 0, -50)] });
          spawn('thug', 160, -50, { ...S, patrol: [V3(145, 0, -50), V3(165, 0, -52)] });
          spawn('gunner', 215, -45, { ...S, patrol: [V3(205, 0, -48), V3(235, 0, -48)] });
          spawn('thug', 140, -100, { ...S, patrol: [V3(120, 0, -100), V3(160, 0, -100)] });
          G.onAlarm = () => { toast('Alarm! The exchange knows you\'re here'); for (const e of G.enemies) e.becomeAware && e.becomeAware(); };
        },
        update(M) {
          const left = M.data.cams.filter(c => !c.done);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${3 - left.length}/3 cameras · ${G.flags.alarm ? 'alarm raised' : 'undetected'}`);
          return left.length === 0;
        } },
      { obj: 'Free the couriers being forced to carry the tech',
        enter(M) {
          M.data.couriers = [[153, -50, 3], [223, -50, 9]].map(([x, z, s]) => npc('civ', x, z, { seed: s, rescue: true, label: 'Freeing courier' }));
          say([L(THEO, 'These aren\'t soldiers. They\'re kids carrying crates for cash.'), L('WARDEN', 'They\'re carrying bombs for cash. But fine. Get them out.')]);
        },
        update(M) {
          const left = M.data.couriers.filter(c => !c.rescued);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${2 - left.length}/2 freed`);
          return left.length === 0;
        } },
      { talk: [L('WARDEN', 'You want to know why I do this? My brother worked the Kessler plant. Arachne ran a "pilot" there. Eleven people didn\'t come home.'),
        L('WARDEN', 'Nobody was charged. Nobody was even fired.'), L(THEO, 'I\'m sorry.'),
        L(OSEIc, 'Theo, the shipping manifests... they\'re assembling the network under the city. If it activates, it overloads hospitals, emergency services, the elevated transit lines.')] },
      { obj: 'Reach the records server',
        enter(M) { M.data.server = new Relay(V3(128, 0, -88), { tag: 'server' }); G.enemies.push(M.data.server); M.data.server.done = true; wp(M.data.server.pos); },
        update() { return near(V3(128, 0, -88), 5); } },
      { talk: [L('WARDEN', 'This is it. Everything they did, on one machine. Stand back — I\'m wiping it and torching the room.'),
        L(THEO, 'No! That server is the only proof of who\'s running this. Destroy it and they walk.'),
        L('WARDEN', 'Then I\'ll go through you.')] },
      { obj: 'Stop the Warden — without hurting him', checkpoint: true,
        enter(M) {
          for (const n of [...G.npcs]) if (n.kind === 'warden') { n.remove(); G.npcs.splice(G.npcs.indexOf(n), 1); }
          M.data.duel = spawn('warden', 132, -84, { tag: 'duel' }); G.boss = M.data.duel; wp(null);
          say([L(THEO, 'Dodge, web, strike. Wear him down. No finishers he can\'t walk away from.')]);
        },
        update(M) { return M.data.duel && M.data.duel.state === 'ko'; },
        exit(M) { G.boss = null; } },
      { choice: { prompt: 'The Warden is down. The server is still running.', options: ['Preserve the evidence', 'Let him wipe the server'] },
        after(M, k) {
          G.save.evidence = k === 0;
          M.data.lines = k === 0
            ? [L(THEO, 'We take it to people who can put Vale in a courtroom.'), L('WARDEN', '...You\'re not protecting them. You\'re protecting the chance to hold them accountable.'), L('WARDEN', 'Fine. Your way.')]
            : [L('WARDEN', 'You\'re letting me?'), L(THEO, 'I\'m copying what I can first. Then do what you have to.'), L('WARDEN', '...Half the proof is better than none. I\'ll remember this.')];
        } },
      { talk: M => M.data.lines },
      { obj: 'Security forces are storming the vault — hold them off', checkpoint: true,
        enter(M) {
          for (const n of [...G.npcs]) { n.remove(); } G.npcs.length = 0;
          M.data.warden = npc('warden', 130, -80, {});
          for (const [x, z, k] of [[150, -60, 'thug'], [160, -95, 'gunner'], [118, -60, 'thug'], [145, -110, 'brute'], [165, -70, 'thug']]) spawn(k, x, z, { tag: 'raid' });
        },
        update() { const n = aliveIn('raid'); setObjectiveSub(`${n} left`); const a = G.enemies.filter(e => e.targetable && e.tag === 'raid'); if (a.length) wp(nearest(a).pos); return n === 0; } },
      { talk: [L('WARDEN', 'They torched half the vault on their way in. But the schedule survived.'), L(THEO, 'The network goes live during the Harbor Lights festival. Tonight.'),
        L(OSEIc, 'Theo... it\'s already drawing power from the grid. We have less than one night before it becomes unstable.')] },
    ],
  },
  // 5 ------------------------------------------------------------------
  {
    title: 'Changing Silk', blurb: 'Osei\'s lab: resonance, a confession, a blackout', weather: 'rain',
    brief: card(11, 'MISSION 5 · OSEI LABS', 'Changing Silk', 'The network uses the same technology that lives in your body. Before you can stop it, you need to understand what you are.'),
    start() { return { pos: V3(PLACES.lab.x, 0, 8), yaw: 0 }; },
    steps: [
      { talk: [L(OSEIc, 'Come in, Theo. Mind the benches.'), L(THEO, 'What is it doing to me, Doctor? Honestly.'),
        L(OSEIc, 'The compound bonded with you because you were exposed to the energy and the material at the same moment. It\'s been adapting to your nervous system ever since. It responds to movement. To intention.'),
        L(OSEIc, 'But the network Vale is switching on uses the same technology. If you connect to it without understanding your own signal, you could destabilise yourself — or accelerate the collapse.'),
        L(OSEIc, 'I recovered four resonance samples from around the city. Pulse your sense and collect them.')] },
      { obj: 'Pulse your sense and collect the resonance samples', checkpoint: true,
        enter(M) {
          const L0 = PLACES.lab;
          M.data.osei = npc('scientist', L0.x + 4, L0.z + 12, { yaw: Math.PI, speaker: OSEIc }); M.data.osei.faceTarget = G.player.pos;
          clearPickups();
          M.data.samples = [[-19, 0.6, -15], [19, 0.6, 15], [-10, 1.5, 6], [15, 0.6, -3]].map(([x, y, z]) => makeSample(V3(L0.x + x, y, L0.z + z)));
        },
        update(M, dt) {
          let n = 0;
          for (const s of M.data.samples) {
            if (s.got) { n++; continue; }
            const vis = G.senseActive > 0;
            s.mesh.material.opacity += ((vis ? 1 : 0) - s.mesh.material.opacity) * Math.min(1, dt * 4);
            s.mesh.rotation.y += dt * 2; s.mesh.position.y = s.pos.y + Math.sin(G.time * 3) * 0.1;
            if (vis && G.player.pos.distanceTo(s.pos) < 1.9) { s.got = true; s.mesh.visible = false; sfx('pickup'); burst(s.pos, 0x47e0ff, 10, 4); }
          }
          setObjectiveSub(`${n}/4 samples · they only show while your sense is active`);
          return n === 4;
        } },
      { obj: 'Resonance test: strike only the stable nodes',
        enter(M) {
          const L0 = PLACES.lab;
          M.data.nodes = [[-8, -2, true], [8, -2, false], [0, 4, true], [-14, 10, false], [14, 10, true]].map(([dx, dz, live]) => { const r = new Relay(V3(L0.x + dx, 0, L0.z + dz), { live, tag: 'node' }); G.enemies.push(r); return r; });
          say([L(OSEIc, 'Five nodes. Two are unstable. Use your sense to tell them apart — teal is safe, red will throw you across the room.')]);
        },
        update(M) {
          const live = M.data.nodes.filter(r => r.live && !r.done);
          setObjectiveSub(`${3 - live.length}/3 stable connections`);
          return live.length === 0;
        } },
      { talk: [L(OSEIc, 'Look at that. You redirected the field instead of feeding it. That\'s the key, Theo — you can pull energy away from the network.'),
        L(THEO, 'Doctor, what if I\'m part of the problem? What if this thing in me is the same danger?'),
        L(OSEIc, '...Then you\'re in good company. I signed off on the Arachne program. I believed it would save lives. I saw the warnings and I trusted the people above me.'),
        L(OSEIc, 'I can\'t undo that. But I can help you make sure it doesn\'t happen again.')] },
      { obj: 'Meet the Warden at the lab entrance',
        enter(M) { const L0 = PLACES.lab; M.data.warden = npc('warden', L0.x - 14, L0.z + 12, { speaker: 'WARDEN' }); M.data.warden.kind = 'wardenStill'; M.data.warden.faceTarget = G.player.pos; wp(V3(L0.x - 14, 0, L0.z + 12)); },
        update() { const L0 = PLACES.lab; return near(V3(L0.x - 14, 0, L0.z + 12), 4); } },
      { talk: [L('WARDEN', 'Brought what survived the vault. And I\'ve got people ready to evacuate the harbour districts when it starts.'),
        L(OSEIc, 'The control system is inside the industrial power complex by the harbour — on a containment platform built to survive a catastrophic surge.'),
        L(THEO, 'And Vale switches it on tonight.'), L('WARDEN', 'Then tonight\'s when we stop him.')] },
      { cards: [card(9, 'THE BLACKOUT', 'The final crisis', 'The city loses power district by district. Emergency broadcasts report structural failures and people trapped in the dark. And at the harbour, something enormous rises out of the industrial complex, wrapped in collapsing machinery and rubble.', 'Continue ›')] },
    ],
  },
  // 6 ------------------------------------------------------------------
  {
    title: 'The Last Thread', blurb: 'Final boss: survive, save the city, break the core', weather: 'storm',
    brief: card(2, 'MISSION 6 · INDUSTRIAL POWER COMPLEX', 'The Last Thread', 'The Arachne network is live. A colossal construct of rubble and unstable energy is tearing the complex apart. It isn\'t evil. It is a consequence — and it has to be stopped.'),
    start() { return { pos: V3(0, 0, 296), yaw: Math.PI }; },
    bossInfo() {
      const M = G.mission, B = G.boss; if (!B || !B.big) return null;
      const ph = M.data.phase;
      if (ph === 1) return { frac: M.data.surv / M.data.survMax, text: `Phase 1 · Survive the collapse ${fmt(M.data.surv)}` };
      if (ph === 2) return { frac: 1 - M.data.rescued / 4, text: `Phase 2 · Save the city ${M.data.rescued}/4` };
      if (ph === 3) return { frac: 1 - B.tethers / 4, text: `Phase 3 · Tether the pylons ${B.tethers}/4` };
      return { frac: 1 - B.coreHits / B.coreMax, text: 'Final · Stabilise the core in the teal window' };
    },
    steps: [
      { cut: () => {
        const H = PLACES.harbor;
        return [
          { from: [H.x - 30, 14, H.z - 50], to: [H.x - 20, 10, H.z - 30], look: [H.x, 3, H.z], dur: 3.5,
            onStart: () => { G.boss = new Bulwark(V3(H.x, 0, H.z)); G.enemies.push(G.boss); G.boss.state = 'forming'; G.boss.formT = 0; say([L(OSEIc, 'The network is active! The containment field is failing — it\'s pulling the whole complex together!')]); } },
          { from: [H.x + 18, 4, H.z - 22], to: [H.x + 14, 9, H.z - 18], look: [H.x, 5, H.z], dur: 4,
            onStart: () => { sfx('roar'); CAM.shake = 1.5; shockwave(V3(H.x, 0, H.z), 30, 1.5); say([L(THEO, 'It\'s not attacking. It\'s reacting — to every energy signal around it.'), L('WARDEN', 'I\'ve got the workers\' exits. You keep that thing busy.')]); } },
          { from: [H.x, 3, H.z - 26], to: [H.x, 2, H.z - 20], look: [H.x, 8, H.z], dur: 3,
            onStart: () => say([L(THEO, 'Learn how it moves. Find what\'s holding it together.')]) },
        ];
      }, during(dt) { const B = G.boss; if (B && B.state === 'forming') { B.formT += dt; B.model.group.scale.setScalar(Math.min(1, 0.05 + B.formT / 7)); } } },
      { obj: 'Phase 1 — Survive the collapse', checkpoint: true,
        enter(M) {
          M.data.phase = 1; M.data.survMax = M.data.surv = G.settings.difficulty === 'easy' ? 30 : 40;
          const H = PLACES.harbor;
          ensureBulwark(); G.boss.awaken(); G.boss.pos.set(H.x, 0, H.z); G.boss.phase = 1; wp(null);
          CAM.yaw = Math.atan2(-(H.x - G.player.pos.x), -(H.z - G.player.pos.z));
          say([L(THEO, 'Watch the wind-ups. Dodge the fists, jump the shockwaves, never stand still.')]);
        },
        update(M, dt) { M.data.surv -= dt; setObjectiveSub(`Hold out: ${fmt(M.data.surv)}`); return M.data.surv <= 0; } },
      { obj: 'Phase 2 — Save the city: pull the trapped workers out', checkpoint: true,
        enter(M) {
          ensureBulwark();
          M.data.phase = 2; M.data.rescued = 0; G.boss.phase = 2;
          const H = PLACES.harbor;
          M.data.civs = [[-70, -30], [72, -28], [-62, 55], [66, 60]].map(([x, z], i) => npc('civ', H.x + x, H.z + z, { rescue: true, seed: i, label: 'Pulling worker free' }));
          M.data.warden = npc('warden', H.x - 10, H.z - 70, {});
          M.data.debrisT = 3;
          say([L('WARDEN', 'Night crew is trapped under the stacks. I can\'t reach the far side!'), L(THEO, 'I can. Red circles are falling debris — stay out of them.'),
            L(OSEIc, 'If it charges, put a container stack between you. Let it hit something that isn\'t you.')]);
          G.onRescue = () => { M.data.rescued = M.data.civs.filter(c => c.rescued).length; };
        },
        update(M, dt) {
          M.data.debrisT -= dt;
          if (M.data.debrisT <= 0) {
            M.data.debrisT = G.settings.difficulty === 'easy' ? 4.5 : 3;
            const p = G.player.pos; const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 6;
            G.boss.dropDebris(V3(p.x + Math.cos(a) * r, supportHeight(p.x, p.z, p.y + 0.5), p.z + Math.sin(a) * r));
          }
          const left = M.data.civs.filter(c => !c.rescued);
          if (left.length) wp(nearest(left).pos);
          setObjectiveSub(`${4 - left.length}/4 workers rescued`);
          return left.length === 0;
        },
        exit() { G.onRescue = null; } },
      { obj: 'Phase 3 — Tether the four field pylons', checkpoint: true,
        enter(M) {
          ensureBulwark(); M.data.phase = 3; G.boss.phase = 3; G.boss.tethers = 0;
          for (const p of PYLONS) { p.tethered = false; if (p.line) { G.scene.remove(p.line); p.line = null; } p.beacon.material.emissive.setHex(0x47e0ff); }
          say([L(OSEIc, 'The pylons! Reach the top of each one and your silk will link it to the core.'), L(THEO, 'Climb, swing, touch the light. Four times. While it throws things at me.')]);
        },
        update(M, dt) {
          const B = G.boss, P = G.player;
          let next = null;
          for (const p of PYLONS) {
            p.beacon.rotation.y += dt * 2;
            if (!p.tethered) {
              if (!next || hdist(p.pos, P.pos) < hdist(next.pos, P.pos)) next = p;
              if (P.pos.distanceTo(V3(p.pos.x, p.pos.y + 1, p.pos.z)) < 3.6) {
                p.tethered = true; B.tethers++; p.line = tetherLine(); p.beacon.material.emissive.setHex(0xffb020);
                sfx('tether'); burst(p.beacon.position, 0x47e0ff, 16, 8); toast(`Pylon linked ${B.tethers}/4`);
              }
            }
            if (p.line) {
              const a = p.line.geometry.attributes.position, c = B.model.core.getWorldPosition(V3());
              a.setXYZ(0, p.beacon.position.x, p.beacon.position.y, p.beacon.position.z); a.setXYZ(1, c.x, c.y, c.z); a.needsUpdate = true;
            }
          }
          wp(next ? V3(next.pos.x, next.pos.y, next.pos.z) : null);
          setObjectiveSub(`${B.tethers}/4 pylons linked`);
          return B.tethers >= 4;
        } },
      { obj: 'Stabilise the exposed core — strike only in the teal window',
        enter(M) {
          ensureBulwark(); M.data.phase = 4; G.boss.bind(); wp(G.boss.pos);
          say([L(OSEIc, 'Its armour is separating! Don\'t smash the core — that triggers another surge. Pulse it when it reads teal and push the energy into the pylons.')]);
        },
        update(M) {
          const B = G.boss; setObjectiveSub(`${B.coreHits}/${B.coreMax} pulses · core is ${B.coreSafe() ? 'TEAL — strike' : 'ORANGE — wait'}`);
          for (const p of PYLONS) if (p.line) { const a = p.line.geometry.attributes.position, c = B.model.core.getWorldPosition(V3()); a.setXYZ(1, c.x, c.y, c.z); a.needsUpdate = true; }
          return B.state === 'dying';
        } },
      { cut: () => {
        const H = G.boss.pos, P = G.player.pos;
        return [
          { from: [H.x + 16, 6, H.z - 16], to: [H.x + 10, 5, H.z - 12], look: [H.x, 4, H.z], dur: 3.5,
            onStart: () => { sfx('slam'); CAM.shake = 1.4; shockwave(V3(H.x, 0, H.z), 25, 1.2, 0x47e0ff); burst(V3(H.x, 6, H.z), 0x8a7a70, 40, 14, 1.2); say([L(OSEIc, 'The energy\'s dispersing through the pylons... the core is dormant. It\'s over.')]); } },
          { from: [H.x - 14, 3, H.z - 40], to: [H.x - 10, 2.5, H.z - 36], look: [H.x - 4, 1.4, H.z - 46], dur: 6,
            onStart: () => {
              const d = npc('director', H.x - 4, H.z - 46, { speaker: DIRECTOR, yaw: 0 }); d.anim = 'idle';
              const w = npc('warden', H.x - 2, H.z - 44, { speaker: 'WARDEN' }); w.kind = 'wardenStill'; w.faceTarget = d.pos;
              npc('police', H.x - 6, H.z - 48, { yaw: Math.PI * 0.2 }); makeVan(H.x - 9, H.z - 52, 0.5);
              say([L(DIRECTOR, 'You have no idea what you\'ve thrown away. That network would have powered this city for a century.'), L('WARDEN', 'Tell it to the judge, Vale.')]);
            } },
          { from: [P.x + 5, P.y + 3, P.z + 5], to: [P.x + 3, P.y + 2, P.z + 3.5], look: [P.x, P.y + 1.5, P.z], dur: 7,
            onStart: () => say([L(OSEIc, 'You could have destroyed everything connected to that network.'), L(THEO, 'And taken half the city with it.'), L(OSEIc, 'So what happens now?'), L(THEO, 'Now we make sure this never happens again.')]) },
          { from: [H.x - 80, 60, H.z - 120], to: [H.x - 60, 90, H.z - 200], look: [0, 20, 0], dur: 4 },
        ];
      } },
      { cards: ENDING },
    ],
  },
];

// remove enemies/npcs without touching the player (used when a mission changes location mid-way)
function clearActorsSoft() {
  for (const e of G.enemies) e.remove(); G.enemies.length = 0;
  for (const n of G.npcs) n.remove(); G.npcs.length = 0;
  G.boss = null;
}
export function startMissionDef(index) { return MISSIONS[index]; }
