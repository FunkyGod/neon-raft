import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1255/chrome-win64/chrome.exe');
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({
  executablePath: chrome, headless: true,
  args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist']
});
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const logs = [];
page.on('console', m => { if (m.type() === 'error') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push('[pageerror] ' + (e.stack || e)));
await page.goto(pathToFileURL(path.join(root, '霓虹疯流.html')).href + '?debug=1');
await page.waitForFunction(() => window.__NR && window.__NR.snapshot().sceneReady, null, { timeout: 10000 });
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(root, 'shots', 'v3-title.png') });
console.log('title perf', JSON.stringify(await page.evaluate(() => window.__NR.perf())));

await page.evaluate(() => window.__NR.start());
await page.waitForTimeout(2300);
console.log('play start', JSON.stringify(await page.evaluate(() => window.__NR.perf())));
// steer & play for a while, collect some orbs
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(160);
  const s = await page.evaluate(() => window.__NR.snapshot());
  const ents = await page.evaluate(() => window.__NR.entities());
  const lanes = [s.W * 0.2, s.W * 0.5, s.W * 0.8];
  let best = lanes[1], bestScore = -1e9;
  for (const lx of lanes) {
    let score = 0;
    for (const e of ents) {
      const ahead = e.worldD - s.dist;
      if (ahead < 1 || ahead > 42) continue;
      const dx = Math.abs((e.curX ?? e.x) - lx);
      if (e.kind === 'orb') { if (dx < 46) score += 12 - ahead * 0.08; }
      else if (e.kind === 'vortex') { if (dx < 110) score -= 60; }
      else { if (dx < 64 + (e.cr || 30)) score -= 220; }
    }
    if (Math.abs(lx - s.playerX) < 30) score += 0.5;
    if (score > bestScore) { bestScore = score; best = lx; }
  }
  await page.evaluate((x) => window.__NR.setTarget(x), best);
}
await page.screenshot({ path: path.join(root, 'shots', 'v3-play.png') });
console.log('autoplay', JSON.stringify(await page.evaluate(() => ({ p: window.__NR.perf(), s: (({ dist, gems, near, hits, hull, timeLeft }) => ({ dist, gems, near, hits, hull, timeLeft }))(window.__NR.snapshot()) }))));

// demo close-up of hazards
await page.evaluate(() => {
  const nr = window.__NR;
  const s = nr.snapshot();
  nr.setTarget(0.32 * s.W);
  nr.warp(760);
  nr.demoEntity('orb', 8, 0.33);
  nr.demoEntity('orb', 12, 0.36);
  nr.demoEntity('jelly', 15, 0.66);
  nr.demoEntity('rock', 18, 0.5);
  nr.demoEntity('vortex', 27, 0.5);
});
await page.waitForTimeout(180);
await page.screenshot({ path: path.join(root, 'shots', 'v3-demo-entities.png') });

// gate approach
await page.evaluate(() => {
  const nr = window.__NR;
  const s = nr.snapshot();
  nr.setTarget(0.5 * s.W);
  nr.warp(2335);
});
await page.waitForTimeout(650);
await page.evaluate(() => {
  const nr = window.__NR;
  const s = nr.snapshot();
  nr.setTarget(0.5 * s.W);
});
await page.waitForTimeout(120);
await page.screenshot({ path: path.join(root, 'shots', 'v3-gate.png') });
console.log('at-gate', JSON.stringify(await page.evaluate(() => ({ p: window.__NR.perf(), d: window.__NR.snapshot().dist }))));

// boost screenshot
await page.evaluate(() => {
  const nr = window.__NR;
  nr.warp(1180);
  nr.setTarget(0.5 * nr.snapshot().W);
});
await page.waitForTimeout(100);
await page.evaluate(() => window.__NR.boost());
await page.waitForTimeout(360);
await page.screenshot({ path: path.join(root, 'shots', 'v3-boost.png') });

// result F
await page.evaluate(() => window.__NR.forceEnd('timeout', { dist: 180, gems: 1, near: 0, smash: 0, hits: 4, hull: 1, timeLeft: 0 }));
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(root, 'shots', 'v3-result-f.png') });
console.log('resultF', JSON.stringify(await page.evaluate(() => window.__NR.snapshot().result)));
// result S
await page.evaluate(() => window.__NR.start());
await page.waitForTimeout(2100);
await page.evaluate(() => window.__NR.forceEnd('win', { dist: 2400, timeLeft: 12.4, gems: 22, near: 6, smash: 3, hits: 0, hull: 4 }));
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(root, 'shots', 'v3-result-s.png') });
console.log('resultS', JSON.stringify(await page.evaluate(() => window.__NR.snapshot().result)));
console.log('LOGS', logs.join('\n') || '(none)');
await browser.close();
