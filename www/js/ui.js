// HUD, dialogue, toasts and menu screens.
import * as THREE from 'three';
import { G, DIFF, writeSave } from './state.js';
import { I } from './input.js';
import { sfx, setVolume } from './audio.js';
import { drawMinimap, drawFullMap, initMap } from './map.js';
import { speak, hush, voiceOn } from './voice.js';

const ART = new URL('../assets/art/', import.meta.url).href;
export const art = n => ART + 'img' + n + '.jpg';
// Speaker portraits (from the supplied character art)
const PORTRAIT = new URL('../assets/story/', import.meta.url).href;
const FACES = { THEO: 'theo', 'DR. OSEI': 'osei', WARDEN: 'warden', 'THE WARDEN': 'warden', KAEL: 'kael', MANTIS: 'mantis', SILKLINE: 'silkline' };

const $ = s => document.querySelector(s);
const el = {};
export function initUI() {
  for (const id of ['hud', 'hp', 'webs', 'sense', 'obj', 'boss', 'marker', 'warn', 'warnArrow', 'rescue', 'toast', 'dialog', 'letterbox', 'menu', 'skip', 'pauseBtn'])
    el[id] = document.getElementById(id);
  el.webs.innerHTML = '<b></b>'.repeat(10);
  el.face = el.dialog.querySelector('.face');
  initMap();
  el.story = document.getElementById('story'); el.mapview = document.getElementById('mapview');
  el.mapview.addEventListener('click', () => G.actions.toggleMap());
  document.getElementById('storyNext').addEventListener('click', () => storyNext());
  document.getElementById('storySkip').addEventListener('click', () => storyEnd());
  el.dialog.addEventListener('pointerdown', e => { e.stopPropagation(); advance(); });
  el.skip.addEventListener('click', () => G.actions.skipCutscene());
  el.pauseBtn.addEventListener('click', () => G.actions.pause());
  applyTextSize();
}
export function applyTextSize() { document.body.classList.toggle('large', G.settings.textSize === 'large'); }

// ---- HUD ----
export function showHUD(on) { el.hud.classList.toggle('hidden', !on); document.body.classList.toggle('playing', on && G.mode === 'play'); }
export function cinema(on) { document.body.classList.toggle('cine', on); if (on) document.body.classList.remove('playing'); el.letterbox.classList.toggle('hidden', !on); }
export function setObjective(t, s = '') {
  el.obj.querySelector('.m').textContent = G.mission ? `MISSION ${G.mission.index + 1} · ${G.mission.def.title.toUpperCase()}` : '';
  el.obj.querySelector('.t').textContent = t || '';
  el.obj.querySelector('.s').textContent = s || '';
}
export function setObjectiveSub(s) { el.obj.querySelector('.s').textContent = s || ''; }
let toastT = 0;
export function toast(t, dur = 2.2) { el.toast.textContent = t; el.toast.classList.add('on'); toastT = dur; }

const _v = new THREE.Vector3();
export function updateHUD(dt) {
  const P = G.player;
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) el.toast.classList.remove('on'); }
  updateDialog(dt);
  if (el.hud.classList.contains('hidden')) return;
  const hp = Math.max(0, P.hp / P.maxHp);
  el.hp.firstElementChild.style.width = (hp * 100) + '%';
  el.hp.classList.toggle('low', hp < 0.3);
  const wb = el.webs.children; for (let i = 0; i < wb.length; i++) wb[i].classList.toggle('on', i < Math.floor(P.web));
  const ready = P.senseCD <= 0;
  el.sense.classList.toggle('cool', !ready);
  el.sense.textContent = G.senseActive > 0 ? 'SENSE ACTIVE' : ready ? `SENSE READY · ${I.touch ? 'SENSE' : 'E'}` : `SENSE ${Math.ceil(P.senseCD)}s`;
  // boss
  const B = G.boss;
  if (B && B.state !== 'dormant' && G.mode === 'play') {
    el.boss.classList.remove('hidden');
    el.boss.querySelector('.n').textContent = B.name;
    let frac = B.hp / B.maxHp, sub = '';
    if (B.big) {
      const M = G.mission && G.mission.bossInfo ? G.mission.bossInfo() : null;
      if (M) { frac = M.frac; sub = M.text; }
    }
    el.boss.querySelector('i').style.width = (Math.max(0, frac) * 100) + '%';
    el.boss.querySelector('.p').textContent = sub;
  } else el.boss.classList.add('hidden');
  // waypoint marker
  const wp = G.waypoint;
  if (wp && G.mode === 'play') {
    _v.set(wp.x, (wp.y || 0) + 2, wp.z).project(G.camera);
    const behind = _v.z > 1;
    let x = (_v.x * 0.5 + 0.5) * innerWidth, y = (-_v.y * 0.5 + 0.5) * innerHeight;
    if (behind) { x = innerWidth - x; y = innerHeight - 40; }
    const m = 40;
    x = Math.max(m, Math.min(innerWidth - m, x)); y = Math.max(m + 60, Math.min(innerHeight - m - (I.touch ? 180 : 40), y));
    el.marker.style.left = x + 'px'; el.marker.style.top = y + 'px';
    el.marker.lastElementChild.textContent = Math.round(P.pos.distanceTo(_v.set(wp.x, wp.y || 0, wp.z))) + 'm';
    el.marker.classList.remove('hidden');
  } else el.marker.classList.add('hidden');
  // spider-sense style warning
  const warn = P.warn > 0 && G.mode === 'play';
  el.warn.classList.toggle('on', warn);
  el.warnArrow.classList.toggle('hidden', !warn || !P.warnFrom);
  if (warn && P.warnFrom) {
    const dx = P.warnFrom.x - G.camera.position.x, dz = P.warnFrom.z - G.camera.position.z;
    const camYaw = Math.atan2(-dx, -dz);
    const fwd = new THREE.Vector3(); G.camera.getWorldDirection(fwd);
    const cy = Math.atan2(-fwd.x, -fwd.z);
    el.warnArrow.style.transform = `rotate(${(cy - camYaw)}rad)`;
  }
  // rescue progress
  if (G.rescueUI) {
    el.rescue.classList.remove('hidden');
    el.rescue.querySelector('.lbl').textContent = G.rescueUI.label.toUpperCase();
    el.rescue.querySelector('i').style.width = (G.rescueUI.p * 100) + '%';
  } else el.rescue.classList.add('hidden');
  G.rescueUI = null;
  if (G.mode === 'play') drawMinimap();
}

// ---- dialogue ----
let queue = [], cur = null, curT = 0, onEmpty = null;
export function say(lines, done) {
  queue.push(...lines);
  if (done) onEmpty = done;
  if (!cur) advance();
}
export function dialogBusy() { return !!cur; }
export function clearDialog() { queue = []; cur = null; onEmpty = null; el.dialog.classList.add('hidden'); hush(); }
function advance() {
  cur = queue.shift() || null;
  if (!cur) {
    el.dialog.classList.add('hidden');
    const d = onEmpty; onEmpty = null; d && d(); return;
  }
  const [who, text] = cur;
  el.dialog.querySelector('.who').textContent = who;
  if (FACES[who]) { el.face.src = PORTRAIT + 'p_' + FACES[who] + '.jpg'; el.face.style.display = ''; } else { el.face.removeAttribute('src'); el.face.style.display = 'none'; }
  el.dialog.querySelector('.say').textContent = text;
  el.dialog.classList.remove('hidden');
  curT = Math.max(2.4, text.length * 0.058) * (G.settings.textSize === 'large' ? 1.25 : 1);
  const line = cur;
  if (voiceOn() && speak(who, text, { onend: () => { if (cur === line) curT = Math.min(curT, 0.35); } })) curT = Math.max(curT, text.length * 0.085 + 3);
}
function updateDialog(dt) {
  if (!cur) return;
  if (G.mode === 'paused' || G.mode === 'menu') return;
  curT -= dt;
  if (I.pressed.confirm) curT = 0;
  if (curT <= 0) advance();
}

// ---- menus ----
function screen(html, clear = false) {
  el.menu.innerHTML = `<div class="card">${html}</div>`;
  el.menu.classList.remove('hidden'); el.menu.classList.toggle('clear', clear);
  el.menu.querySelectorAll('button').forEach(b => b.addEventListener('click', () => sfx('ui')));
  const first = el.menu.querySelector('button.primary') || el.menu.querySelector('button');
  if (first && !I.touch) first.focus({ preventScroll: true });
  return el.menu;
}
const on = (m, sel, fn) => { const b = m.querySelector(sel); if (b) b.addEventListener('click', fn); };
export function hideMenu() { el.menu.classList.add('hidden'); el.menu.innerHTML = ''; }

export function titleScreen() {
  const A = G.actions, has = G.save.unlocked > 1 || G.save.completed.length > 0;
  const m = screen(`
    <h1 class="logo">SILK<span>LINE</span></h1>
    <div class="tag">NIGHT SHIFT</div>
    <p>Port Halcyon never sleeps, and neither does Theo Amari. Swing the skyline, protect the streets, and stop what's coming before the city falls apart.</p>
    <div class="btns">
      ${has ? '<button class="b primary" id="cont">Continue</button>' : ''}
      <button class="b ${has ? '' : 'primary'}" id="new">New Game</button>
      <button class="b" id="mis">Missions</button>
      <button class="b" id="set">Settings</button>
      <button class="b" id="ctl">Controls</button>
    </div>
    <div class="note">An original fan-made action game. Difficulty: ${DIFF[G.settings.difficulty].label}</div>`);
  on(m, '#cont', A.continueGame); on(m, '#new', A.newGame);
  on(m, '#mis', () => missionScreen()); on(m, '#set', () => settingsScreen(titleScreen)); on(m, '#ctl', () => controlsScreen(titleScreen));
}

export function missionScreen(back = titleScreen) {
  const list = G.missionDefs.map((d, i) => {
    const locked = i + 1 > G.save.unlocked, done = G.save.completed.includes(i);
    return `<button class="b" data-i="${i}" ${locked ? 'disabled' : ''}><span>${i + 1}. ${d.title}</span><small>${locked ? 'Locked' : done ? 'Complete ✓' : d.blurb}</small></button>`;
  }).join('');
  const m = screen(`<h2>Missions</h2><p>Replay any mission you've unlocked.</p><div class="mis">${list}</div><div class="btns" style="margin-top:14px"><button class="b" id="back">Back</button></div>`);
  m.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => G.actions.startMission(+b.dataset.i)));
  on(m, '#back', back);
}

export function settingsScreen(back) {
  const S = G.settings;
  const seg = (key, opts) => `<div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${S[key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const m = screen(`<h2>Settings</h2>
    <div class="row"><span>Difficulty</span>${seg('difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']])}</div>
    <div class="row"><span>Dialogue text</span>${seg('textSize', [['normal', 'Normal'], ['large', 'Large']])}</div>
    <div class="row"><span>Graphics</span>${seg('quality', [['low', 'Battery saver'], ['high', 'High']])}</div>
    <div class="row"><span>Invert look Y</span>${seg('invertY', [[false, 'Off'], [true, 'On']])}</div>
    <div class="row"><span>Look sensitivity</span><input type="range" id="sens" min="0.3" max="2.5" step="0.1" value="${S.sensitivity}"></div>
    <div class="row"><span>Spoken dialogue</span>${seg('voices', [[true, 'On'], [false, 'Off']])}</div>
    <div class="row"><span>Rain</span>${seg('rain', [[true, 'On'], [false, 'Off']])}</div>
    <div class="row"><span>Volume</span><input type="range" id="vol" min="0" max="1" step="0.05" value="${S.volume}"></div>
    <p class="note">Easy is tuned for younger players: enemies hit softer, warnings last longer, and health recovers faster.</p>
    <div class="btns"><button class="b primary" id="back">Done</button></div>`, G.mode === 'paused');
  m.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    const k = sg.dataset.k; let v = b.dataset.v; if (v === 'true') v = true; if (v === 'false') v = false;
    S[k] = v; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (k === 'quality') G.actions.applyQuality(); if (k === 'textSize') applyTextSize(); if (k === 'voices' && !v) hush(); if (k === 'rain') G.actions.applyWeather && G.actions.applyWeather();
    writeSave();
  })));
  m.querySelector('#sens').addEventListener('input', e => { S.sensitivity = +e.target.value; writeSave(); });
  m.querySelector('#vol').addEventListener('input', e => { S.volume = +e.target.value; setVolume(S.volume); writeSave(); });
  on(m, '#back', back);
}

export function controlsScreen(back) {
  const m = screen(`<h2>Controls</h2>
    <div class="keys">
      <b>WASD</b><span>Move · climb when pressed into a wall</span>
      <b>MOUSE</b><span>Look (click the game to lock the mouse; arrow keys also look)</span>
      <b>SPACE</b><span>Jump · jump off walls · tap again mid-air to web-swing</span>
      <b>SHIFT</b><span>Hold mid-air to web-swing, release to launch · sprint on the ground</span>
      <b>LEFT CLICK / J</b><span>Strike (auto-lunges to nearby enemies, 3-hit combo)</span>
      <b>RIGHT CLICK / F</b><span>Web shot — pins enemies, takes down unaware ones</span>
      <b>Q</b><span>Dodge (brief invulnerability)</span>
      <b>E</b><span>Sense pulse — reveals enemies and hidden objects</span>
      <b>ENTER</b><span>Advance dialogue</span>
      <b>M</b><span>City map (tap the minimap on touch screens)</span>
      <b>ESC / P</b><span>Pause</span>
      <b>GAMEPAD</b><span>A jump · RT swing · X strike · Y web · B dodge · LB sense</span>
      <b>TOUCH</b><span>Left thumb moves, right side looks, buttons for the rest</span>
    </div>
    <p>When the screen edges flash amber, something is about to hit you — dodge or get clear.</p>
    <div class="btns"><button class="b primary" id="back">Back</button></div>`, G.mode === 'paused');
  on(m, '#back', back);
}

export function pauseScreen() {
  const A = G.actions;
  const m = screen(`<h2>Paused</h2><p>${G.mission ? `Mission ${G.mission.index + 1}: ${G.mission.def.title}` : ''}</p>
    <div class="btns"><button class="b primary" id="res">Resume</button><button class="b" id="cp">Restart from checkpoint</button>
    <button class="b" id="set">Settings</button><button class="b" id="ctl">Controls</button><button class="b" id="quit">Quit to title</button></div>`, true);
  on(m, '#res', A.resume); on(m, '#cp', A.retry); on(m, '#quit', A.quit);
  on(m, '#set', () => settingsScreen(pauseScreen)); on(m, '#ctl', () => controlsScreen(pauseScreen));
}

export function deadScreen() {
  const A = G.actions;
  const m = screen(`<h2>You're down</h2><p>Theo picks himself up. Try again from the last checkpoint — and watch for the amber warning.</p>
    <div class="btns"><button class="b primary" id="cp">Retry from checkpoint</button><button class="b" id="set">Change difficulty</button><button class="b" id="quit">Quit to title</button></div>`, true);
  on(m, '#cp', A.retry); on(m, '#quit', A.quit); on(m, '#set', () => settingsScreen(deadScreen));
}

export function resultsScreen(r) {
  const A = G.actions;
  const last = r.index === G.missionDefs.length - 1;
  const m = screen(`<div class="rank">${r.rank}</div><h2>Mission complete</h2><p>${r.title}</p>
    <div class="res">
      <div><b>${r.time}</b><span>Time</span></div><div><b>${r.kos}</b><span>Enemies webbed up</span></div>
      <div><b>${r.takedowns}</b><span>Silent takedowns</span></div><div><b>${r.damage}</b><span>Damage taken</span></div>
    </div>
    <div class="btns">${last ? '<button class="b primary" id="end">Finish</button>' : '<button class="b primary" id="next">Next mission</button>'}
    <button class="b" id="again">Replay mission</button><button class="b" id="quit">Title screen</button></div>`, true);
  on(m, '#next', () => A.startMission(r.index + 1)); on(m, '#again', () => A.startMission(r.index));
  on(m, '#quit', A.quit); on(m, '#end', () => endScreen());
}

export function endScreen() {
  const m = screen(`<h1 class="logo">SILK<span>LINE</span></h1><div class="tag">CAMPAIGN COMPLETE</div>
    <p>The Bulwark is rubble again, the core is safe, and Port Halcyon wakes up to an ordinary morning. Nobody knows who to thank. Theo prefers it that way.</p>
    <p>Total enemies webbed up: ${G.save.totalKos || 0}</p>
    <div class="btns"><button class="b primary" id="t">Back to title</button><button class="b" id="mis">Replay missions</button></div>`);
  on(m, '#t', G.actions.quit); on(m, '#mis', () => missionScreen());
}

export function choiceScreen(prompt, options, cb) {
  const m = screen(`<h2>${prompt}</h2><div class="btns">${options.map((o, i) => `<button class="b ${i ? '' : 'primary'}" data-i="${i}">${o}</button>`).join('')}</div>`, true);
  m.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { hideMenu(); cb(+b.dataset.i); }));
}

// ---------------- full map ----------------
export function showMap(on) {
  el.mapview.classList.toggle('hidden', !on);
  if (on) drawFullMap();
}

// ---------------- story cards (prologue, briefings, ending) ----------------
let cards = [], ci = 0, cardsDone = null;
export function storyCards(list, done) {
  cards = list; ci = -1; cardsDone = done;
  el.story.classList.remove('hidden');
  storyNext();
}
export function storyActive() { return !el.story.classList.contains('hidden'); }
export function storyNext() {
  ci++;
  if (ci >= cards.length) return storyEnd();
  const c = cards[ci];
  const img = el.story.querySelector('.img');
  img.style.backgroundImage = `url("${art(c.img)}")`;
  img.style.backgroundPosition = c.pos || 'center';
  img.classList.toggle('alt', ci % 2 === 1);
  img.style.animation = 'none'; void img.offsetWidth; img.style.animation = '';
  const cap = el.story.querySelector('.cap');
  cap.classList.remove('fade'); void cap.offsetWidth; cap.classList.add('fade');
  cap.querySelector('.kicker').textContent = c.kicker || '';
  cap.querySelector('h1').textContent = c.title || '';
  cap.querySelector('p').textContent = c.text || '';
  document.getElementById('storyNext').textContent = ci === cards.length - 1 ? (c.button || 'Begin ›') : 'Continue ›';
  sfx('page');
}
export function storyEnd() {
  el.story.classList.add('hidden');
  const d = cardsDone; cardsDone = null; cards = [];
  d && d();
}
