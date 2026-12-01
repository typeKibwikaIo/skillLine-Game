// Boot, main loop, mission runner and top-level game flow.
import * as THREE from 'three';
import { G, loadSave, writeSave } from './state.js';
import { buildWorld } from './world.js';
import { initInput, pollInput, endFrame, I, releaseLock, clearInput } from './input.js';
import { initAudio, sfx } from './audio.js';
import { initFx, updateFx, clearFx } from './fx.js';
import { Player } from './player.js';
import { updateCamera, snapCamera, playShots, skipShot, CAM } from './camera.js';
import { updateActors, clearActors } from './enemies.js';
import { MISSIONS, PROLOGUE, clearRings, clearPickups, clearProps } from './missions.js';
import { initCrowd, startCrowd, stopCrowd, updateCrowd } from './crowd.js';
import { initWeather, setWeather, updateWeather } from './weather.js';
import { hush, pauseVoice } from './voice.js';
import * as UI from './ui.js';
import { updateNeon } from './neon.js';
import { poseHumanoid } from './models.js';
import { loadAssets } from './assets.js';
import { initRender, applyRenderQuality, resizeRender, render } from './render.js';

loadSave();
const canvas = document.getElementById('c');
G.renderer = new THREE.WebGLRenderer({ canvas, antialias: G.settings.quality === 'high', powerPreference: 'high-performance' });
G.renderer.outputColorSpace = THREE.SRGBColorSpace;
G.renderer.toneMapping = THREE.ACESFilmicToneMapping; G.renderer.toneMappingExposure = 1.05;
G.scene = new THREE.Scene();
G.camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 1500);
function applyQuality() {
  const hi = G.settings.quality === 'high';
  G.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, hi ? 2 : 1));
  G.camera.far = hi ? 1500 : 700; G.camera.updateProjectionMatrix();
  if (G.scene.fog) G.scene.fog.density = hi ? 0.0024 : 0.0034;
  applyRenderQuality();
  resize();
}
function resize() { G.renderer.setSize(innerWidth, innerHeight, false); G.camera.aspect = innerWidth / innerHeight; G.camera.updateProjectionMatrix(); resizeRender(innerWidth, innerHeight); }
addEventListener('resize', resize);

const loadEl = document.getElementById('loading');
await loadAssets(p => { loadEl.textContent = `LOADING PORT HALCYON… ${Math.round(p * 100)}%`; });
buildWorld();
initRender();
initFx();
initInput(canvas);
UI.initUI();
initWeather();
initCrowd();
G.player = new Player();
G.player.model.group.visible = false;
G.missionDefs = MISSIONS;
G.toast = UI.toast;
applyQuality();

// ---------------- mission runner ----------------
class MissionRun {
  constructor(index) { this.index = index; this.def = MISSIONS[index]; this.data = {}; this.stepIdx = -1; this.cp = null; }
  get bossInfo() { return this.def.bossInfo; }
  start() {
    const s = this.def.start();
    this.cp = { idx: 0, pos: s.pos.clone(), yaw: s.yaw };
    resetWorld();
    G.player.reset(s.pos, s.yaw); snapCamera(s.yaw);
    this.goto(0);
  }
  goto(i) {
    const prev = this.def.steps[this.stepIdx];
    if (prev && prev.exit) prev.exit(this);
    this.stepIdx = i;
    if (i >= this.def.steps.length) return completeMission(this);
    const st = this.step = this.def.steps[i];
    if (st.checkpoint) this.cp = { idx: i, pos: G.player.pos.clone(), yaw: CAM.yaw };
    if (st.talk) {
      G.mode = 'play';
      if (prev && prev.obj) { UI.setObjective('', ''); G.waypoint = null; clearFx(); }
      const lines = typeof st.talk === 'function' ? st.talk(this) : st.talk;
      UI.say(lines, () => { if (G.mission === this && this.stepIdx === i) this.goto(i + 1); });
      return;
    }
    if (st.cut) { startCut(st.cut(), st.during, () => { if (G.mission === this && this.stepIdx === i) this.goto(i + 1); }); return; }
    if (st.cards) {
      G.mode = 'story'; releaseLock(); UI.showHUD(false);
      UI.storyCards(st.cards, () => { if (G.mission !== this) return; G.mode = 'play'; UI.showHUD(true); this.goto(i + 1); });
      return;
    }
    if (st.choice) {
      G.mode = 'paused'; releaseLock();
      UI.choiceScreen(st.choice.prompt, st.choice.options, k => { st.after(this, k); G.mode = 'play'; this.goto(i + 1); });
      return;
    }
    G.mode = 'play';
    UI.setObjective(st.obj, '');
    st.enter && st.enter(this);
  }
  update(dt) {
    const st = this.step;
    if (st && st.update && G.mode === 'play' && st.obj) { if (st.update(this, dt)) { sfx('pickup'); this.goto(this.stepIdx + 1); } }
  }
  retry() {
    UI.clearDialog();
    resetWorld();
    G.player.reset(this.cp.pos, this.cp.yaw); snapCamera(this.cp.yaw);
    this.stepIdx = -1;
    this.goto(this.cp.idx);
  }
}

function resetWorld() {
  clearActors(); clearFx(); clearRings(); clearPickups(); clearProps(); hush();
  G.waypoint = null; G.senseActive = 0; G.onRescue = null; G.rescueUI = null; G.timers = []; G.onAlarm = null; G.flags.alarm = false;
  if (G.labCore) G.labCore.visible = true;
  CAM.cut = null; UI.cinema(false);
}

let cutDuring = null;
function startCut(shots, during, done) {
  G.mode = 'cutscene'; UI.cinema(true); cutDuring = during || null;
  releaseLock();
  playShots(shots, () => {
    UI.cinema(false); cutDuring = null; UI.clearDialog();
    G.mode = 'play'; snapCamera(CAM.yaw); UI.showHUD(true);
    done();
  });
}

function completeMission(M) {
  G.mode = 'results'; releaseLock(); UI.showHUD(false); UI.clearDialog();
  sfx('win');
  const s = G.stats;
  G.save.unlocked = Math.max(G.save.unlocked, Math.min(MISSIONS.length, M.index + 2));
  if (!G.save.completed.includes(M.index)) G.save.completed.push(M.index);
  G.save.totalKos = (G.save.totalKos || 0) + s.kos;
  writeSave();
  const dmg = Math.round(s.damage);
  const rank = dmg < 30 ? 'S' : dmg < 90 ? 'A' : dmg < 180 ? 'B' : 'C';
  const mm = Math.floor(s.time / 60), ss = Math.floor(s.time % 60);
  setTimeout(() => UI.resultsScreen({ index: M.index, title: M.def.title, time: `${mm}:${String(ss).padStart(2, '0')}`, kos: s.kos, takedowns: s.takedowns, damage: dmg, rank }), 600);
}

// ---------------- actions (menus call these) ----------------
G.actions = {
  newGame() { G.actions.startMission(0, { prologue: true }); },
  continueGame() {
    let i = 0; while (i < MISSIONS.length - 1 && G.save.completed.includes(i)) i++;
    G.actions.startMission(Math.min(i, G.save.unlocked - 1));
  },
  startMission(i, opts = {}) {
    initAudio(); UI.hideMenu(); clearInput(); UI.clearDialog(); UI.toast('', 0.01);
    G.stats = { kos: 0, damage: 0, time: 0, takedowns: 0 };
    G.player.model.group.visible = true;
    const run = G.mission = new MissionRun(i);
    const begin = () => {
      if (G.mission !== run) return;
      G.mode = 'play';
      UI.showHUD(true);
      run.start();
      G.actions.applyWeather();
      startCrowd();
      UI.showHUD(true);
    };
    const cards = [...(opts.prologue ? PROLOGUE : []), ...(run.def.brief ? [run.def.brief] : [])];
    if (cards.length && !opts.skipStory) { G.mode = 'story'; UI.showHUD(false); UI.storyCards(cards, begin); }
    else begin();
  },
  applyWeather() { setWeather(G.mission && G.settings.rain !== false ? G.mission.def.weather || 'clear' : 'clear'); },
  toggleMap() {
    if (G.mode === 'play') { G.mode = 'map'; releaseLock(); UI.showMap(true); }
    else if (G.mode === 'map') { G.mode = 'play'; UI.showMap(false); clearInput(); }
  },
  pause() { if (G.mode !== 'play') return; G.mode = 'paused'; releaseLock(); pauseVoice(true); UI.pauseScreen(); UI.showHUD(true); },
  resume() { UI.hideMenu(); clearInput(); pauseVoice(false); G.mode = 'play'; UI.showHUD(true); },
  retry() { UI.hideMenu(); clearInput(); pauseVoice(false); G.mode = 'play'; UI.showHUD(true); G.mission.retry(); },
  quit() {
    UI.hideMenu(); UI.clearDialog(); resetWorld(); releaseLock(); stopCrowd(); setWeather('rain'); UI.showMap(false);
    G.mission = null; G.mode = 'menu'; UI.showHUD(false); G.player.model.group.visible = false;
    UI.titleScreen();
  },
  skipCutscene() { if (G.mode === 'cutscene') { UI.clearDialog(); skipShot(); } },
  applyQuality,
};
G.onPlayerDown = () => {
  if (G.mode !== 'play') return;
  G.mode = 'dead'; sfx('lose'); releaseLock();
  setTimeout(() => { if (G.mode === 'dead') UI.deadScreen(); }, 1100);
};
G.onLockLost = () => G.actions.pause();

// ---------------- title shot: Silkline on a rooftop ledge over a rainy neon street ----------------
let TITLE = null;
function titleShot(dt) {
  if (!TITLE) {
    const cand = G.buildings.filter(b => b.minY === 0 && !b.tag && b.maxY > 34 && b.maxY < 80 && b.maxX - b.minX > 14 && Math.abs(b.minX) < 160 && Math.abs(b.maxZ) < 160 && ((b.maxZ % 70) + 70) % 70 > 18 && ((b.maxZ % 70) + 70) % 70 < 30);
    const b = cand.sort((a, c) => c.maxY - a.maxY)[0] || G.buildings[0];
    TITLE = { b, t: 0, x: b.maxX - 1.2, y: b.maxY + 0.9, z: b.maxZ - 0.2 };
    setWeather('rain');
  }
  TITLE.t += dt;
  const T = TITLE, m = G.player.model;
  m.group.visible = true;
  m.group.position.set(T.x, T.y, T.z); m.group.rotation.y = Math.PI * 0.75;
  poseHumanoid(m, { state: 'run', speed: 0, t: G.time }, dt);
  const s = Math.sin(T.t * 0.07);
  G.camera.position.set(T.x - 2.2 + s * 0.5, T.y + 2.3 + s * 0.15, T.z - 1.6);
  G.camera.lookAt(T.x + 16 + s * 3, T.y - 22, T.z + 30);
  updateCrowd(dt); updateWeather(dt);
}

// ---------------- loop ----------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  G.dt = dt;
  pollInput();
  if (I.pressed.pause) {
    if (G.mode === 'play') G.actions.pause();
    else if (G.mode === 'paused' && document.querySelector('#menu #res')) G.actions.resume();
    else if (G.mode === 'cutscene') G.actions.skipCutscene();
    else if (G.mode === 'map') G.actions.toggleMap();
  }
  if (I.pressed.map && (G.mode === 'play' || G.mode === 'map')) G.actions.toggleMap();
  if (G.mode === 'story' && (I.pressed.confirm || I.pressed.jump)) UI.storyNext();
  if (G.mode === 'story' && I.pressed.pause) UI.storyEnd();
  tick(dt);
  render();
  endFrame();
}
function tick(dt) {
  if (G.mode === 'play') {
    G.time += dt; G.stats.time += dt;
    if (G.senseActive > 0) G.senseActive -= dt;
    G.player.update(dt);
    updateActors(dt);
    if (G.timers && G.timers.length) for (let k = G.timers.length - 1; k >= 0; k--) { const t = G.timers[k]; t.t -= dt; if (t.t <= 0) { G.timers.splice(k, 1); t.fn(); } }
    G.mission && G.mission.update(dt);
    updateCamera(dt);
    G.cameraYaw = CAM.yaw;
    updateCrowd(dt);
    updateWeather(dt);
  } else if (G.mode === 'cutscene') {
    G.time += dt;
    cutDuring && cutDuring(dt);
    G.player.animate(dt, 0);
    for (const e of G.enemies) if (e.model && !e.big) { e.model.group.position.copy(e.pos); }
    updateCamera(dt);
    updateCrowd(dt); updateWeather(dt);
  } else if (G.mode === 'dead') {
    G.time += dt * 0.3;
    updateActors(dt * 0.3);
    updateCamera(dt * 0.3);
  } else if (G.mode === 'menu') {
    G.time += dt;
    titleShot(dt);
  }
  updateFx(dt);
  updateNeon(dt);
  UI.updateHUD(dt);
}
// Test hook: advance the simulation without rendering. held = {action:true}, pressOnce = ['jump']
G.simulate = (seconds, held = null, pressOnce = []) => {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    if (held) { for (const k of Object.keys(I.held)) I.held[k] = false; Object.assign(I.held, held); }
    if (i === 0) for (const a of pressOnce) I.pressed[a] = true;
    pollInput(); tick(1 / 60); endFrame();
  }
  if (held) for (const k of Object.keys(I.held)) I.held[k] = false;
};

document.getElementById('loading').remove();
UI.titleScreen();
requestAnimationFrame(frame);
G.I = I; G.assets = (await import('./assets.js')).ASSETS; window.G = G; // handy for debugging and automated tests
