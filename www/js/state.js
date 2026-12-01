// Shared game state, constants and small helpers.
import * as THREE from 'three';

export const G = {
  scene: null, camera: null, renderer: null,
  time: 0, dt: 0,
  player: null,
  enemies: [], projectiles: [], buildings: [], npcs: [], pickups: [], rings: [],
  boss: null,
  mission: null,
  mode: 'menu',          // menu | play | cutscene | dead | results | paused
  indoor: false,
  senseActive: 0,        // seconds of sense-pulse highlight remaining
  settings: { difficulty: 'normal', textSize: 'normal', sensitivity: 1, invertY: false, quality: 'high', volume: 0.7, voices: true, rain: true },
  save: { unlocked: 1, completed: [] },
  stats: { kos: 0, damage: 0, time: 0, takedowns: 0 },
  flags: {},
};

export const DIFF = {
  easy:   { label: 'Easy (ages 5+)', dmgTaken: 0.4, windup: 1.5, enemyHp: 0.7, regen: 2.2, timer: 0 },
  normal: { label: 'Normal',         dmgTaken: 1.0, windup: 1.0, enemyHp: 1.0, regen: 1.0, timer: 1 },
  hard:   { label: 'Hard',           dmgTaken: 1.45, windup: 0.8, enemyHp: 1.3, regen: 0.5, timer: 0.75 },
};
export const diff = () => DIFF[G.settings.difficulty] || DIFF.normal;

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
export function hdist(a, b) { const dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); }

export function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAVE_KEY = 'silkline-save-v1';
export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s.save) Object.assign(G.save, s.save);
    if (s.settings) Object.assign(G.settings, s.settings);
  } catch (e) { /* storage unavailable: play without saves */ }
}
export function writeSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ save: G.save, settings: G.settings })); } catch (e) { }
}
