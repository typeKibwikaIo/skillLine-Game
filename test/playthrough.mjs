import { chromium } from 'playwright';
const shots = process.argv[2] || 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const only = process.argv[3] !== undefined ? +process.argv[3] : null;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errs.push(m.text()); });
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
page.setDefaultTimeout(240000);
await page.waitForFunction(() => window.G && G.player, null, { timeout: 120000 });
await page.evaluate(() => { G.settings.quality = 'low'; G.actions.applyQuality(); });
await page.evaluate(() => {
  window.autoStep = () => {
    const M = G.mission; if (!M) return 'none';
    if (G.mode === 'cutscene') { G.actions.skipCutscene(); return 'cut'; }
    if (G.mode === 'story') { document.getElementById('storySkip').click(); return 'story'; }
    if (G.mode === 'map') { G.actions.toggleMap(); return 'map'; }
    if (G.mode === 'paused') { const b = document.querySelector('#menu [data-i]'); if (b) b.click(); return 'choice'; }
    if (G.mode !== 'play') return G.mode;
    const st = M.step; const P = G.player;
    if (st.talk) { G.I.pressed.confirm = true; return 'talk'; }
    P.hp = P.maxHp;
    for (const e of G.enemies) if (e.targetable && !e.big && e.live !== false) e.hit(999, null, 'punch');
    if (M.data.surv > 0.2) M.data.surv = 0.1;
    const B = G.boss;
    if (B && B.state === 'bound') { if (B.coreSafe()) B.hit(1, null, 'punch'); return 'core'; }
    const pk = G.pickups.find(p => !p.got);
    if (pk) { G.senseActive = 5; P.pos.copy(pk.pos); P.pos.y = Math.max(0, pk.pos.y - 0.5); P.vel.set(0,0,0); return 'pickup'; }
    if (G.waypoint) { const w = G.waypoint; P.pos.set(w.x + 0.5, (w.y || 0), w.z + 0.5); P.vel.set(0,0,0); P.mode='air'; return 'tp ' + st.obj; }
    G.senseActive = 5;
    return 'wait ' + st.obj;
  };
});
const missions = only !== null ? [only] : [0,1,2,3,4,5];
for (const mi of missions) {
  await page.evaluate(i => G.actions.startMission(i), mi);
  let lastStep = -2, t0 = Date.now(), log = [];
  while (Date.now() - t0 < 420000) {
    const r = await page.evaluate(() => { const s = window.autoStep(); return { s, mode: G.mode, step: G.mission ? G.mission.stepIdx : -1 }; });
    if (r.step !== lastStep) {
      lastStep = r.step; log.push(`${r.step}:${r.s}`);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${shots}/m${mi+1}_s${r.step}.png` });
    }
    if (r.mode === 'results') break;
    await page.waitForTimeout(250);
  }
  const fin = await page.evaluate(() => ({ mode: G.mode, step: G.mission && G.mission.stepIdx, unlocked: G.save.unlocked }));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${shots}/m${mi+1}_results.png` });
  console.log(`M${mi+1}`, JSON.stringify(fin), log.join(' | '));
}
console.log('ERRORS:\n' + errs.slice(0, 20).join('\n'));
await browser.close();
