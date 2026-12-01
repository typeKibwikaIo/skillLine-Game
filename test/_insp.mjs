import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('requestfailed', r => console.log('FAIL', r.url())); page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
await page.goto('http://localhost:8130/tools/inspect.html?n=' + (process.argv[2] || 'Male_Adult_01'));
await page.waitForFunction(() => window.RESULT, null, { timeout: 60000 });
console.log(JSON.stringify(await page.evaluate(() => window.RESULT), null, 1).slice(0, 4000));
await browser.close();
