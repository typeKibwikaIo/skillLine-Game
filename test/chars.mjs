// Character lineup: hero, Mantis, Theo, Warden, Osei, a pedestrian. Full body + face close-ups.
import { chromium } from 'playwright';
const out = process.argv[2] || 'test/shots';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 600 } }); page.setDefaultTimeout(300000);
page.on('pageerror', e => console.log('PAGEERROR', e.message));
page.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 200)); });
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForFunction(() => window.G && G.player, null, { timeout: 240000 });
await page.evaluate(async () => {
  const M = await import('/js/models.js');
  G.mode = 'lineup'; document.getElementById('menu').style.display = 'none';
  const list = [M.makeHero(), M.makeMantis(), M.makeTheo(), M.makeWarden(), M.makeScientist(), M.makeCivilian(3)];
  const base = { x: 30, z: 40 }; window._base = base;
  window._lu = list;
  list.forEach((h, i) => { h.group.position.set(base.x - 3.75 + i * 1.5, 0, base.z); h.group.rotation.y = Math.PI; G.scene.add(h.group); });
  let t = 0;
  const step = () => { t += 1 / 30; list.forEach((h, i) => M.poseHumanoid(h, { state: 'talk', speed: 0, t, seed: i, speaking: i % 2 === 0 }, 1 / 30)); };
  for (let i = 0; i < 20; i++) step();
  window._luStep = step;
  // lighting rig like a street at night
  const THREE = await import('three');
  const k = new THREE.PointLight(0xffd2a8, 30, 12); k.position.set(base.x - 2, 3, base.z + 3); G.scene.add(k);
  const r = new THREE.PointLight(0x40e0ff, 25, 12); r.position.set(base.x + 3, 2.5, base.z - 2); G.scene.add(r);
});
const shot = async (name, pos, look, fov = 40) => {
  await page.evaluate(([p, l, f]) => { _luStep(); const b = _base; G.camera.fov = f; G.camera.updateProjectionMatrix(); G.camera.position.set(p[0] + b.x, p[1], p[2] + b.z - 5); G.camera.lookAt(l[0] + b.x, l[1], l[2] + b.z - 5); }, [pos, look, fov]);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}.png` });
};
await shot('chars_full', [0, 1.4, 11.5], [0, 1.0, 5], 40);
await shot('chars_faces_a', [-2.25, 1.65, 7.4], [-2.25, 1.6, 5], 30);
await shot('chars_faces_b', [2.25, 1.65, 7.4], [2.25, 1.6, 5], 30);
await shot('chars_hero', [-3.75, 1.5, 7.6], [-3.75, 1.2, 5], 30);
await shot('chars_mantis_side', [-6.5, 1.3, 5], [-2.25, 1.1, 5], 30);
await shot('chars_hero_back', [-3.75, 1.6, 2.4], [-3.75, 1.3, 5], 30);
await browser.close();
