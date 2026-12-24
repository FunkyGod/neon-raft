#!/usr/bin/env node
// 自动玩家稳定性压测（可选）：node tests/bot3d.mjs [局数=2]
// 记录每次掉心时的前方实体 / 状态，便于调平衡与发现卡点。
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAMES = Math.max(1, Number(process.argv[2]) || 2);
const CHROME = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright/chromium-1255/chrome-win64/chrome.exe');
const { chromium } = await import('playwright-core');
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(path.join(ROOT, '霓虹疯流.html')).href + '?debug=1');
await page.waitForFunction(() => window.__NR && window.__NR.snapshot().sceneReady, null, { timeout: 12000 });

const results = [];
await page.evaluate(() => { window.__HITS = []; });
for (let g = 0; g < GAMES; g++) {
  await page.evaluate(() => window.__NR.restart());
  await page.waitForFunction(() => window.__NR.snapshot().state === 'playing', null, { timeout: 6000 });
  await page.evaluate(() => {
    window.__HITS = [];
    let lastHull = window.__NR.snapshot().hull;
    if (window.__NRBOT) clearInterval(window.__NRBOT);
    if (window.__NRBOTMON) clearInterval(window.__NRBOTMON);
    window.__NRBOTMON = setInterval(() => {
      const nr = window.__NR; const s = nr.snapshot();
      if (s.hull < lastHull) {
        const ents = nr.entities().filter((e) => Math.abs(e.worldD - s.dist) < 6);
        window.__HITS.push({ dist: +s.dist.toFixed(1), boosting: s.boosting, meter: +s.boostMeter.toFixed(0), speed: +s.speed.toFixed(1), playerX: +s.playerX.toFixed(0), ents: ents.map((e) => ({ kind: e.kind, dx: +(e.x - s.playerX).toFixed(0), ahead: +(e.worldD - s.dist).toFixed(1), wcr: e.wcr })) });
        lastHull = s.hull;
      }
      if (s.state !== 'playing') lastHull = 4;
    }, 30);
    window.__NRBOT = setInterval(() => {
      const nr = window.__NR; const s = nr.snapshot();
      if (s.state !== 'playing') return;
      if (!s.boosting && s.boostReady && s.boostMeter >= 20) nr.boost();
      const ents = nr.entities();
      const lanes = [0.2 * s.W, 0.5 * s.W, 0.8 * s.W];
      const unitPx = (s.W / 2) / s.riverHalf;
      const xToU = (x) => ((x - s.W / 2) / (s.W / 2)) * s.riverHalf;
      const curU = xToU(s.playerX);
      let best = lanes[1], bestScore = -1e9;
      for (const lx of lanes) {
        const laneU = xToU(lx);
        const a = Math.min(curU, laneU), b = Math.max(curU, laneU);
        let score = 0;
        for (const e of ents) {
          const ahead = e.worldD - s.dist;
          if (ahead < 0.25 || ahead > 64) continue;
          const ex = e.curX === undefined ? e.x : e.curX;
          const exU = xToU(ex);
          const dxU = Math.abs(exU - laneU);
          if (Math.abs(laneU - curU) > 0.3 && e.kind !== 'orb' && e.kind !== 'vortex' && ahead < 5.5) {
            const inner = exU > a + 0.18 && exU < b - 0.18;
            if (inner) score -= 1800 + (5.5 - ahead) * 140;
          }
          if (e.kind === 'vortex') {
            if (ahead > 0.35 && ahead < 46 && dxU < 2.6) score -= 420 + (46 - ahead) * 3;
          } else if (e.kind === 'orb') {
            if (ahead > 6 && ahead < 52 && dxU < 0.42) score += 6 - ahead * 0.05;
          } else {
            const R = s.boatR + (e.wcr || 0.34) + 0.44;
            if (ahead > 0.25 && ahead < 62) {
              const urgency = 62 - ahead;
              if (dxU < R) score -= 900 + urgency * 24;
              else if (dxU < R + 0.22) score -= 120 + urgency * 3;
            }
          }
        }
        score -= (Math.abs(laneU - curU)) * 2.2;
        if (score > bestScore) { bestScore = score; best = lx; }
      }
      nr.setTarget(best);
    }, 45);
  });
  const start = Date.now();
  let last = null;
  while (Date.now() - start < 68000) {
    await page.waitForTimeout(400);
    last = await page.evaluate(() => window.__NR.snapshot());
    if (last.state === 'result') break;
  }
  const hits = await page.evaluate(() => { clearInterval(window.__NRBOT); clearInterval(window.__NRBOTMON); return window.__HITS; });
  results.push({ game: g + 1, win: last && last.result ? last.result.win : false, title: last && last.result ? last.result.title : last.state, grade: last && last.result ? last.result.grade : '-', dist: last ? +last.dist.toFixed(0) : 0, timeLeft: last ? +last.timeLeft.toFixed(2) : 0, hits: last ? last.hits : 0, smash: last ? last.smash : 0, gems: last ? last.gems : 0, near: last ? last.near : 0, hitLog: hits });
  console.log('GAME', g + 1, JSON.stringify(results[results.length - 1]));
}
await browser.close();
if (results.some((r) => !r.win)) process.exit(1);
