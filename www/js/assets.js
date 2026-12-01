// Loads the real assets (rigged Mixamo characters, HDR environment, textures) with progress.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const ASSETS = { ok: false, chars: {}, clips: {}, tex: {}, env: null, people: {}, story: {} };
// Realistic Rocketbox avatars (MIT) with baked idle/walk/run/talk clips.
export const PEDS = ['Male_Adult_02', 'Male_Adult_05', 'Male_Adult_08', 'Male_Adult_10', 'Female_Adult_01', 'Female_Adult_03', 'Female_Adult_05', 'Female_Adult_08', 'Female_Adult_11', 'Business_Male_01', 'Business_Female_01'];
export const CAST = ['Male_Adult_04', 'Male_Adult_09', 'Medical_Male_01', 'Military_Male_01', 'Military_Male_02', 'Military_Male_03', 'Business_Male_02', 'Police_Male_01'];
export const assetUrl = f => BASE + f;

const BASE = new URL('../assets/', import.meta.url).href;
const FILES = {
  xbot: 'Xbot.glb',
  hdr: 'moonless_golf_1k.hdr', brick: 'brick_diffuse.jpg', brickRough: 'brick_roughness.jpg',
  lava: 'lavatile.jpg', water: 'waternormals.jpg',
};

// Height from feet to head-top bone, used to normalise every rig to the same scale.
function measure(scene) {
  scene.updateMatrixWorld(true);
  let top = null, minY = Infinity; const v = new THREE.Vector3();
  scene.traverse(o => {
    if (!o.isBone) return;
    o.getWorldPosition(v);
    if (/HeadTop_End$/.test(o.name)) top = v.y;
    if (/(Foot|ToeBase|Toe_End)$/.test(o.name)) minY = Math.min(minY, v.y);
  });
  if (top === null || !isFinite(minY)) { const b = new THREE.Box3().setFromObject(scene); return b.max.y - b.min.y; }
  return top - minY + 0.08;
}

// Clips from one Mixamo rig can drive the others (same bone names). Keep rotations only.
export function retarget(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter(t => t.name.endsWith('.quaternion') && !/Eye/.test(t.name));
  return c;
}

export function loadAssets(onProgress) {
  const manager = new THREE.LoadingManager();
  const total = Object.keys(FILES).length + PEDS.length + CAST.length; let done = 0;
  const tick = () => { done++; onProgress && onProgress(done / total); };
  const gltf = new GLTFLoader(manager); gltf.setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader(manager);
  const loadGLB = f => new Promise((res, rej) => gltf.load(BASE + f, g => { tick(); res(g); }, undefined, rej));
  const loadTex = f => new Promise((res, rej) => tl.load(BASE + f, t => { tick(); res(t); }, undefined, rej));
  const loadHDR = f => new Promise((res, rej) => new RGBELoader(manager).load(BASE + f, t => { tick(); res(t); }, undefined, rej));

  const people = Promise.all([...CAST, ...PEDS].map(n => loadGLB('people/' + n + '.glb').then(g => { ASSETS.people[n] = { scene: g.scene, animations: g.animations }; }).catch(e => console.warn('person failed', n, e))));
  return Promise.all([
    people, loadGLB(FILES.xbot), loadHDR(FILES.hdr),
    loadTex(FILES.brick), loadTex(FILES.brickRough), loadTex(FILES.lava), loadTex(FILES.water),
  ]).then(([, xbot, hdr, brick, brickRough, lava, water]) => {
    ASSETS.chars.xbot = { scene: xbot.scene, animations: xbot.animations, norm: 1.8 / measure(xbot.scene) };
    const byName = (list, n) => list.find(a => a.name.toLowerCase() === n);
    ASSETS.clips.xbot = { idle: byName(xbot.animations, 'idle'), walk: byName(xbot.animations, 'walk'), run: byName(xbot.animations, 'run') };
    // realistic people carry their own retargeted clips (idle, walk, run, talk, talk2)
    for (const [k, p] of Object.entries(ASSETS.people)) {
      ASSETS.chars[k] = { scene: p.scene, animations: p.animations, norm: 1, people: true };
      ASSETS.clips[k] = Object.fromEntries(p.animations.map(a => [a.name, a]));
    }
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    ASSETS.hdr = hdr;
    for (const t of [brick, brickRough, lava, water]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    brick.colorSpace = THREE.SRGBColorSpace; lava.colorSpace = THREE.SRGBColorSpace;
    Object.assign(ASSETS.tex, { brick, brickRough, lava, water });
    ASSETS.ok = true;
    return ASSETS;
  }).catch(err => { console.warn('Asset load failed, using procedural fallbacks', err); ASSETS.ok = false; return ASSETS; });
}
