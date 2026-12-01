import { chromium } from 'playwright';
const shots = 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.screenshot({ path: shots + '/mob_title.png' });
await page.tap('#new');
await page.waitForTimeout(600);
await page.evaluate(() => G.actions.skipCutscene());
await page.waitForTimeout(800);
await page.screenshot({ path: shots + '/mob_play.png' });
// tap the jump button and check
const before = await page.evaluate(() => G.player.pos.y);
await page.evaluate(() => G.simulate(0.5, {}));
console.log('touch class', await page.evaluate(() => document.body.className));
// death + retry
await page.evaluate(() => { G.mission.goto(3); G.simulate(0.2, {}); G.player.inv = 0; G.player.takeDamage(500, null); });
await page.waitForTimeout(1600);
await page.screenshot({ path: shots + '/mob_dead.png' });
console.log('dead mode', await page.evaluate(() => G.mode));
await page.tap('#cp');
await page.waitForTimeout(500);
console.log('after retry', await page.evaluate(() => `${G.mode} step=${G.mission.stepIdx} hp=${G.player.hp} enemies=${G.enemies.length}`));
// pause
await page.tap('#pauseBtn');
await page.waitForTimeout(300);
await page.screenshot({ path: shots + '/mob_pause.png' });
console.log('pause', await page.evaluate(() => G.mode));
await page.tap('#res');
console.log('resume', await page.evaluate(() => G.mode));
console.log(errs.join('\n'));
await browser.close();
