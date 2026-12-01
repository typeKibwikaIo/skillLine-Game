import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 400 } }); page.setDefaultTimeout(300000);
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForFunction(() => window.G && G.player, null, { timeout: 240000 });
console.log(await page.evaluate(async () => {
  G.settings.quality = 'low'; G.actions.applyQuality();
  G.actions.startMission(0, { skipStory: true }); G.mission.goto(1); G.simulate(0.2, {});
  const { NPC } = await import('./js/enemies.js');
  const P = G.player.pos; const n = new NPC('scientist', P.clone().set(P.x + 2, 200, P.z - 3), { speaker: 'DR. OSEI' }); G.npcs.push(n);
  window.N = n; G.simulate(0.3, {});
  const head = n.model.bones.Head; const q = head.getWorldQuaternion(new (head.quaternion.constructor)());
  const ax = k => { const v = new (head.position.constructor)(...k).applyQuaternion(q); return v.toArray().map(x => x.toFixed(2)).join(','); };
  return 'head local X->' + ax([1,0,0]) + ' Y->' + ax([0,1,0]) + ' Z->' + ax([0,0,1]) + ' | jaw=' + !!n.model.jaw;
}));
for (const [name, axis] of [['x', [1,0,0]], ['y', [0,1,0]], ['z', [0,0,1]], ['zneg', [0,0,-1]]]) {
  await page.evaluate(async ([axis]) => {
    const rig = await import('./js/rig.js'); rig.setJawAxis(axis[0], axis[1], axis[2], 1, 0.25);
    const cam = await import('./js/camera.js'); const n = window.N;
    G.speakingNow = 'DR. OSEI'; n.model.mouth = 1; G.simulate(0.05, {}); 
    G.mode = 'cutscene'; cam.CAM.cut = { shots: [{ from: [n.pos.x - 0.6 * Math.sin(n.yaw), n.pos.y + 1.66, n.pos.z - 0.6 * Math.cos(n.yaw)], look: [n.pos.x, n.pos.y + 1.6, n.pos.z], dur: 99 }], i: 0, t: 0 };
    n.model.mouth = 1;
  }, [axis]);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `/tmp/claude-0/shots/jaw_${name}.png` });
  await page.evaluate(() => { G.mode = 'play'; });
}
await browser.close();
