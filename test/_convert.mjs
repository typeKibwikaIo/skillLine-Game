import { chromium } from 'playwright';
import { writeFileSync } from 'fs';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const jobs = process.argv.slice(2);
for (const job of jobs) {
  const [name, tint] = job.split(':');
  const page = await browser.newPage();
  page.on('pageerror', e => console.log('PAGEERROR', name, e.message));
  await page.goto(`http://localhost:8130/tools/convert.html?n=${name}${tint ? '&tint=' + encodeURIComponent('#' + tint) : ''}`);
  try {
    await page.waitForFunction(() => window.RESULT, null, { timeout: 180000 });
    const r = await page.evaluate(() => window.RESULT);
    writeFileSync(`/home/claude/rb/glb/${name}.glb`, Buffer.from(r.b64, 'base64'));
    console.log(name, 'OK', (r.b64.length * 0.75 / 1e6).toFixed(1) + 'MB', r.log.join(' | '));
  } catch (e) { console.log(name, 'FAILED', e.message); }
  await page.close();
}
await browser.close();
