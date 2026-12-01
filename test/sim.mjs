import { chromium } from 'playwright';
const shots = 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
const st = () => page.evaluate(() => { const P = G.player; return `${P.mode} pos=(${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)}) v=${P.vel.length().toFixed(1)} hp=${P.hp.toFixed(0)}`; });
const sim = (s, held, press) => page.evaluate(([s, h, p]) => G.simulate(s, h, p), [s, held || null, press || []]);
console.log('calls', await page.evaluate(() => { G.renderer.render(G.scene, G.camera); return G.renderer.info.render.calls; }));
// ---- swinging along the ring avenue
await page.evaluate(() => { G.actions.startMission(1); G.mission.goto(1); });
await sim(0.5, {});
await sim(0.1, { up: true }, ['jump']);
for (let i = 0; i < 12; i++) {
  await sim(0.5, { up: true, swing: i % 4 !== 3 });
  console.log('swing', await st(), 'rings', await page.evaluate(() => G.mission.data.rings.filter(r => r.done).length));
  if (i === 2) await page.screenshot({ path: shots + '/sim_swing.png' });
}
// ---- climbing
const climb = await page.evaluate(() => {
  const b = G.buildings.filter(b => b.minX > 36 && b.minX < 50 && b.minZ < -20 && b.maxZ > -20 && b.maxY > 15 && b.minY === 0)[0];
  G.player.reset(G.player.pos.clone().set(b.minX - 4, 0, -20), -Math.PI / 2); return { minX: b.minX, maxY: b.maxY };
});
await page.evaluate(async () => { (await import('./js/camera.js')).CAM.yaw = -Math.PI / 2; });
console.log('climb target', JSON.stringify(climb));
for (let i = 0; i < 10; i++) { await sim(1, { up: true }); console.log('climb', await st()); if (i === 2) await page.screenshot({ path: shots + '/sim_climb.png' }); }
// ---- combat
await page.evaluate(async () => {
  const { Enemy } = await import('./js/enemies.js');
  const P = G.player; for (const e of G.enemies) e.remove(); G.enemies.length = 0;
  P.reset(P.pos.clone().set(0, 0, 14), 0);
  for (const [dx, dz] of [[2, -6], [-3, -7], [0, -9]]) G.enemies.push(new Enemy('thug', P.pos.clone().set(dx, 0, 14 + dz)));
  (await import('./js/camera.js')).CAM.yaw = 0;
});
for (let i = 0; i < 30; i++) { await sim(0.3, {}, ['attack']); }
console.log('combat', await st(), await page.evaluate(() => G.enemies.map(e => e.state + ':' + e.hp).join(','))+ ' kos='+await page.evaluate(()=>G.stats.kos));
await page.evaluate(async () => {
  const { Enemy } = await import('./js/enemies.js');
  const P = G.player; G.enemies.push(new Enemy('thug', P.pos.clone().set(P.pos.x + 1, 0, P.pos.z - 12)));
});
await sim(0.8, {});
await page.screenshot({ path: shots + '/sim_combat.png' });
await sim(0.1, {}, ['web']); await sim(0.6, {});
console.log('web', await page.evaluate(() => G.enemies.map(e => e.state + ':' + e.hp).join(',')));
// let enemy hit us (no input) to verify damage
await sim(4, {});
console.log('afterHits', await st());
// ---- Mantis fight simulation: let the AI run for 15s while player dodges randomly
await page.evaluate(() => { G.actions.startMission(2); G.mission.goto(3); });
await sim(0.2, {}); await page.evaluate(() => G.actions.skipCutscene());
for (let i = 0; i < 15; i++) { await sim(1, { left: i % 2 === 0, up: true }, i % 3 === 0 ? ['dodge'] : ['attack']); }
await page.screenshot({ path: shots + '/sim_mantis.png' });
console.log('mantis', await st(), await page.evaluate(() => G.boss.state + ' hp=' + G.boss.hp.toFixed(1) + ' mode=' + G.mode));
// ---- Bulwark: run phases for 20s
await page.evaluate(() => { G.actions.startMission(5); G.mission.goto(1); });
await sim(0.3, {}); await page.evaluate(() => G.actions.skipCutscene());
await sim(0.2, {});
for (let i = 0; i < 20; i++) { await sim(1, { right: true, up: i % 4 < 2 }, i % 2 ? ['jump'] : ['dodge']); }
await page.evaluate(() => { G.player.hp = 100; });
await sim(0.5, {});
await page.screenshot({ path: shots + '/sim_bulwark.png' });
console.log('bulwark', await st(), await page.evaluate(() => G.boss.state + ' step=' + G.mission.stepIdx + ' mode=' + G.mode + ' dmg=' + G.stats.damage.toFixed(0)));
console.log(errs.join('\n'));
await browser.close();
