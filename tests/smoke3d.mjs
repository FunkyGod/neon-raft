import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1255/chrome-win64/chrome.exe');
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({
  executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-gpu']
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push('[pageerror] ' + (e.stack || e)));
await page.goto(pathToFileURL(path.join(root, '霓虹疯流.html')).href + '?debug=1');
try {
  await page.waitForFunction(() => window.__NR && window.__NR.snapshot().sceneReady, null, { timeout: 8000 });
} catch (e) {
  logs.push('[wait] sceneReady timeout: ' + JSON.stringify(await page.evaluate(() => window.__NR ? window.__NR.snapshot() : null)));
}
await page.waitForTimeout(700);
console.log('TITLE SNAP', JSON.stringify(await page.evaluate(() => window.__NR ? { ...window.__NR.snapshot(), entities: undefined, result: undefined } : null)));
await page.screenshot({ path: path.join(root, 'shots', 'v3-title.png') });
await page.evaluate(() => window.__NR.start());
await page.waitForTimeout(2200);
console.log('PLAY SNAP', JSON.stringify(await page.evaluate(() => ({ snap: { ...window.__NR.snapshot(), entities: window.__NR.entities().slice(0, 4) }, perf: window.__NR.perf() }))));
await page.screenshot({ path: path.join(root, 'shots', 'v3-play.png') });
// let auto steer center/right for a few secs
for (let i = 0; i < 16; i++) {
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => window.__NR.snapshot());
  const ents = await page.evaluate(() => window.__NR.entities());
  // naive: pick x avoiding hazards and aiming at orbs
  const lanes = [s.W * 0.2, s.W * 0.5, s.W * 0.8];
  let best = lanes[1], bestScore = -1e9;
  for (const lx of lanes) {
    let score = 0;
    for (const e of ents) {
      const ahead = e.worldD - s.dist;
      if (ahead < 1 || ahead > 45) continue;
      const dx = Math.abs((e.curX ?? e.x) - lx);
      if (e.kind === 'orb') { if (dx < 45) score += 12 - ahead * 0.08; }
      else if (e.kind === 'vortex') { if (dx < 115) score -= 60; }
      else { if (dx < 75 + (e.cr || 20)) score -= 200; }
    }
    if (Math.abs(lx - s.playerX) < 30) score += 1;
    if (score > bestScore) { bestScore = score; best = lx; }
  }
  await page.evaluate((x) => window.__NR.setTarget(x), best);
}
console.log('LATE SNAP', JSON.stringify(await page.evaluate(() => ({ snap: { ...window.__NR.snapshot(), entities: window.__NR.entities().slice(0, 6) }, perf: window.__NR.perf() }))));
await page.screenshot({ path: path.join(root, 'shots', 'v3-play2.png') });
// boost screenshot
await page.evaluate(() => { const s = window.__NR.snapshot(); if (s.state === 'playing' && s.boostMeter >= 20) window.__NR.boost(); });
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(root, 'shots', 'v3-boost.png') });
console.log('BOOST SNAP', JSON.stringify(await page.evaluate(() => window.__NR.perf())));
console.log('LOGS', logs.slice(0, 20).join('\n') || '(none)');
await browser.close();
