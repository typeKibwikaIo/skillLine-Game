import { chromium } from 'playwright';
const shots = 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
// Mantis
await page.evaluate(() => { G.actions.startMission(2); G.mission.goto(3); G.simulate(0.1,{}); G.actions.skipCutscene(); G.simulate(0.1,{}); const R=G.boss.pos; G.player.pos.set(R.x, 0, R.z + 8); });
console.log('mantis idle 8s', await page.evaluate(() => { G.simulate(8, {}); return `hp=${G.player.hp.toFixed(0)} dmg=${G.stats.damage.toFixed(0)} boss=${G.boss.state}`; }));
await page.evaluate(() => { G.player.hp = 100; });
console.log('mantis punch', await page.evaluate(() => { for (let i=0;i<40;i++) G.simulate(0.25, {}, ['attack']); return `hp=${G.player.hp.toFixed(0)} boss=${G.boss.state} bossHp=${G.boss.hp.toFixed(1)} mode=${G.mode}`; }));
await page.evaluate(() => { G.player.hp = 100; G.mode='play'; G.simulate(0.4, {}); });
await page.screenshot({ path: shots + '/boss_mantis.png' });
// Bulwark
await page.evaluate(() => { G.actions.startMission(5); G.mission.goto(1); G.simulate(4, {}); });
await page.screenshot({ path: shots + '/boss_bulwark_cut.png' });
await page.evaluate(() => { G.actions.skipCutscene(); G.simulate(0.1,{}); G.player.pos.set(0, 0, 345); });
console.log('bulwark idle 10s', await page.evaluate(() => { G.simulate(10, {}); return `hp=${G.player.hp.toFixed(0)} dmg=${G.stats.damage.toFixed(0)} boss=${G.boss.state} mode=${G.mode}`; }));
await page.evaluate(() => { G.player.hp = 100; G.mode = 'play'; G.player.pos.set(0, 0, 340); G.simulate(1.2, {}); });
await page.screenshot({ path: shots + '/boss_bulwark.png' });
// phases: skip to phase 3, check tether and bind
console.log('phase3', await page.evaluate(() => { G.player.hp=100; G.mission.goto(4); G.simulate(0.5,{}); return G.mission.step.obj; }));
await page.evaluate(async () => { const { PYLONS } = await import('./js/world.js'); for (const p of PYLONS) { G.player.pos.set(p.pos.x+0.5, p.pos.y, p.pos.z+0.5); G.player.vel.set(0,0,0); G.player.hp = 100; G.simulate(0.3, {}); } });
console.log('after tethers', await page.evaluate(() => `${G.mission.step.obj} boss=${G.boss.state} tethers=${G.boss.tethers}`));
await page.evaluate(() => { const B=G.boss; G.player.pos.set(B.pos.x, 0, B.pos.z - 6); G.simulate(0.3, {}); });
await page.screenshot({ path: shots + '/boss_bound.png' });
console.log('core', await page.evaluate(() => { const B=G.boss,P=G.player; const o=[`boss ${B.pos.x.toFixed(1)},${B.pos.z.toFixed(1)} p ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)}`]; for (let i=0;i<30 && G.mode==='play';i++) { G.simulate(0.3, {}, ['attack']); if(i<5) o.push(`p ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} ${P.mode} lunge=${!!P.lunge} hits=${B.coreHits} tgt=${P.pickTarget(10,0.35)&&'y'}`);} o.push(`mode=${G.mode} boss=${G.boss && G.boss.state} step=${G.mission.stepIdx}`); return o.join('\n'); }));
await page.evaluate(() => G.simulate(3, {}));
await page.screenshot({ path: shots + '/boss_end.png' });
console.log(errs.join('\n'));
await browser.close();
