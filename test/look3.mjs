import { chromium } from 'playwright';
const shots = process.argv[2] || 'test/shots';
import { mkdirSync } from 'fs'; mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.setDefaultTimeout(300000);
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForFunction(() => window.G && G.player, null, { timeout: 240000 });
const snap = async (name, fn, wait = 2500, arg) => { if (fn) await page.evaluate(fn, arg); await page.waitForTimeout(wait); await page.screenshot({ path: `${shots}/${name}.png` }); };
// close-up of a street conversation
await snap('l3_convo', async () => {
  G.actions.startMission(0, { skipStory: true }); G.mission.goto(1);
  G.player.pos.set(-27.5, 0.25, -4); G.simulate(6, {});
  const cam = (await import('./js/camera.js')).CAM; cam.yaw = 0; cam.pitch = 0.05; G.simulate(0.2, {});
}, 3000);
// close-ups of cast via a cutscene-style camera
const close = async (name, setup) => snap(name, async (setup) => {
  const { NPC } = await import('./js/enemies.js'); const cam = (await import('./js/camera.js'));
  for (const n of G.npcs) n.remove(); G.npcs.length = 0;
  const P = G.player.pos;
  const n = new NPC(setup.kind, P.clone().set(P.x + 6, 200, P.z - 8), { who: setup.who, speaker: setup.speaker, yaw: 0 }); G.npcs.push(n);
  n.yaw = Math.atan2(-(P.x - n.pos.x), -(P.z - n.pos.z)) + 0.0; n.faceTarget = P.clone().setY(0);
  G.speakingNow = setup.speaker; G.simulate(0.6, {});
  G.mode = 'cutscene'; cam.CAM.cut = { shots: [{ from: [n.pos.x - 0.9 * Math.sin(n.yaw), n.pos.y + 1.65, n.pos.z - 0.9 * Math.cos(n.yaw)], look: [n.pos.x, n.pos.y + 1.55, n.pos.z], dur: 99 }], i: 0, t: 0, onDone: null };
}, 2500, setup);
await close('l3_osei', { kind: 'scientist', speaker: 'DR. OSEI' });
await page.evaluate(() => { G.mode = 'play'; (window.__c = 0); });
await close('l3_warden', { kind: 'warden', speaker: 'WARDEN' });
await close('l3_director', { kind: 'director', speaker: 'DIRECTOR' });
await close('l3_civ', { kind: 'person', who: 'Female_Adult_05', speaker: 'X' });
console.log(errs.slice(0, 10).join('\n'));
await browser.close();
