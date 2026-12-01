import { chromium } from 'playwright';
const [names, clip, t, out, side] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 600 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto(`http://localhost:8130/tools/preview.html?n=${names}&clip=${clip}&t=${t}&side=${side||0}&zoom=${process.env.ZOOM||0}&zi=${process.env.ZI||0}`);
await page.waitForFunction(() => window.DONE, null, { timeout: 120000 });
await page.screenshot({ path: out });
await browser.close();
