// Visual check of the neon megacity pass: title shot, rooftop vista, street level, hero close-up.
import { chromium } from 'playwright';
const shots = process.argv[2] || 'test/shots';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(300000);
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + e.stack));
page.on('console', m => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errs.push(m.text().slice(0, 200)); });
const t0 = Date.now();
await page.goto('http://localhost:8123/', { waitUntil: 'load' });
await page.waitForFunction(() => window.G && G.player, null, { timeout: 240000 });
console.log('loaded in', (Date.now() - t0) / 1000, 's; quality', await page.evaluate(() => G.settings.quality));
const snap = async (name, fn, wait = 3000, arg) => { if (fn) await page.evaluate(fn, arg); await page.waitForTimeout(wait); await page.screenshot({ path: `${shots}/${name}.png` }); };
await snap('n_title', null, 4000);
await snap('n_title_clean', () => { document.getElementById('menu').style.display = 'none'; }, 2500);
const view = async (name, pos, look) => snap(name, async ([pos, look]) => {
  const cam = await import('./js/camera.js');
  if (G.mode !== 'cutscene') { G.actions.startMission(0, { skipStory: true }); await new Promise(r => setTimeout(r, 300)); }
  document.getElementById('menu').style.display = 'none';
  G.mode = 'cutscene'; cam.CAM.cut = { shots: [{ from: pos, look, dur: 999 }], i: 0, t: 0, onDone: null };
}, 3500, [pos, look]);
await view('n_vista', [20, 62, 60], [-40, 30, -80]);
await view('n_street', [35, 2.2, 60], [35, 9, 0]);
await view('n_street2', [-35, 1.8, -20], [-35, 10, 40]);
await view('n_alley_up', [105, 1.8, 35], [80, 22, 30]);
const fps = await page.evaluate(() => new Promise(r => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 3000) requestAnimationFrame(f); else r(n / 3); }; requestAnimationFrame(f); }));
console.log('swiftshader fps', fps.toFixed(1), 'draw calls', await page.evaluate(() => G.renderer.info.render.calls), 'tris', await page.evaluate(() => G.renderer.info.render.triangles));
console.log(errs.slice(0, 10).join('\n') || 'no errors');
await browser.close();
