// Rendering pipeline: HDR environment, bloom post-processing, moonlight shadows, quality tiers.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Cinematic finish: slight lens chromatic fringe at the edges, vignette and fine film grain.
const FilmShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, amount: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float amount; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec2 off = d * r2 * 0.012 * amount;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      c *= mix(1.0, smoothstep(0.85, 0.18, r2 * 1.6), 0.55 * amount);
      c += (h(vUv * 1000.0 + time) - 0.5) * 0.035 * amount;
      c = mix(c, c * vec3(1.02, 0.98, 1.06), 0.5 * amount);
      gl_FragColor = vec4(c, 1.0);
    }`,
};
let film = null;
import { G } from './state.js';
import { ASSETS } from './assets.js';
import { NEON } from './neon.js';

let composer = null, bloom = null, hi = true;

export function initRender() {
  const R = G.renderer;
  R.shadowMap.type = THREE.PCFSoftShadowMap;
  if (ASSETS.hdr) {
    const pm = new THREE.PMREMGenerator(R);
    G.scene.environment = pm.fromEquirectangular(ASSETS.hdr).texture;
    pm.dispose();
  }
  const size = R.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(R, rt);
  composer.addPass(new RenderPass(G.scene, G.camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.62, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  film = new ShaderPass(FilmShader); composer.addPass(film);
}

export function applyRenderQuality() {
  hi = G.settings.quality === 'high';
  const R = G.renderer;
  R.shadowMap.enabled = hi;
  if (G.moonLight) G.moonLight.castShadow = hi;
  G.scene.traverse(o => { if (o.material && o.material.needsUpdate !== undefined && o.isMesh) o.material.needsUpdate = true; });
  if (G.waterFancy) { G.waterFancy.visible = hi; G.waterCheap.visible = !hi; }
  if (NEON.haze) NEON.haze.visible = hi; if (NEON.birds) NEON.birds.visible = hi;
}

export function resizeRender(w, h) {
  if (!composer) return;
  composer.setPixelRatio(G.renderer.getPixelRatio());
  composer.setSize(w, h);
}

// Shadow camera follows the player so a small, sharp shadow map covers the action.
export function render() {
  const L = G.moonLight, P = G.player;
  if (L && P && hi) {
    L.position.set(P.pos.x - 60, P.pos.y + 90, P.pos.z - 100);
    L.target.position.copy(P.pos); L.target.updateMatrixWorld();
  }
  if (film) film.uniforms.time.value = (performance.now() / 1000) % 100;
  if (hi && composer) composer.render(); else G.renderer.render(G.scene, G.camera);
}
