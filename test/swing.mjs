import { chromium } from 'playwright';
const shots = 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForTimeout(1500);
await page.evaluate(() => { G.settings.difficulty = 'normal'; G.actions.startMission(1); G.mission.goto(1); G.simulate(0.3, {}); });
const out = await page.evaluate(async () => {
  const cam = await import('./js/camera.js');
  const log = []; let maxY = 0, swings = 0, lastMode = '';
  for (let i = 0; i < 300; i++) {
    const P = G.player;
    // steer camera toward next ring
    const nx = G.waypoint; if (nx) { const dx = nx.x - P.pos.x, dz = nx.z - P.pos.z; cam.CAM.yaw = Math.atan2(-dx, -dz); }
    let held = { up: true }, press = [];
    if (P.mode === 'ground') press = ['jump'];
    else if (P.mode === 'swing') { held.swing = !(P.vel.y > 3 && P.swingT > 0.5); }
    else if (P.mode === 'air') held.swing = P.vel.y < 0;
    else if (P.mode === 'wall') press = ['jump'];
    G.simulate(1 / 20, held, press);
    if (P.mode === 'swing' && lastMode !== 'swing') swings++;
    lastMode = P.mode; maxY = Math.max(maxY, P.pos.y);
    if (i % 20 === 0) log.push(`${P.mode} (${P.pos.x.toFixed(0)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(0)}) v=${P.vel.length().toFixed(0)}`);
    if (G.mission.stepIdx !== 1) break;
  }
  return { log, maxY, swings, rings: G.mission.data.rings ? G.mission.data.rings.filter(r => r.done).length : 'n/a', step: G.mission.stepIdx, t: G.mission.data.t };
});
console.log(out.log.join('\n')); console.log(JSON.stringify({ maxY: out.maxY, swings: out.swings, rings: out.rings, step: out.step, timeLeft: out.t }));
await page.evaluate(() => G.simulate(0.05, { up: true, swing: true }));
await page.screenshot({ path: shots + '/swing_bot.png' });
console.log(errs.join('\n'));
await browser.close();
